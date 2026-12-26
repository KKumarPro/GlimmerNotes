import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { parseLines } from "../server/ai";
import { createLlm, type Model } from "../server/llm";
import { percentile } from "../server/metrics";

/** Stands in for the AI services: the model name decides the answer. */
const calls: string[] = [];
const service = createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => { body += chunk; });
  req.on("end", () => {
    const { model } = JSON.parse(body);
    calls.push(model);
    if (model === "limited") return void res.writeHead(429, { "retry-after": "120" }).end("slow down");
    if (model === "broken") return void res.writeHead(500).end("oops");
    const content = model === "empty" ? "" : `hello from ${model}`;
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
});
let url = "";
before(async () => {
  await new Promise<void>((resolve) => service.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(service.address() as AddressInfo).port}`;
});
after(() => service.close());

const llm = (...names: string[]) =>
  createLlm(names.map((name): Model => ({ name, model: name, url, apiKey: "test" })));
const prompt = { system: "s", messages: [{ role: "user" as const, content: "hi" }], maxTokens: 10 };
const callsDuring = async (run: () => Promise<unknown>) => {
  calls.length = 0;
  await run();
  return [...calls];
};

test("AI: the next model answers, and one over its limit is left alone", async () => {
  const ask = llm("limited", "empty", "good");
  assert.equal(await ask(prompt), "hello from good");
  assert.deepEqual(await callsDuring(() => ask(prompt)), ["empty", "good"]);
});

test("AI: a model that keeps failing is paused, and no answer is null", async () => {
  const ask = llm("broken");
  for (let i = 0; i < 3; i++) assert.equal(await ask(prompt), null);
  assert.deepEqual(await callsDuring(() => ask(prompt)), []);
  assert.equal(await llm()(prompt), null);
});

test("AI: pet reactions are read from the answer, whatever surrounds them", () => {
  assert.deepEqual(parseLines('Sure! ["a", 1, "", "b"] Enjoy'), ["a", "b"]);
  assert.deepEqual(parseLines("no list [here"), []);
  assert.deepEqual(parseLines("[broken]"), []);
  assert.deepEqual(parseLines(null), []);
});

test("latency percentiles", () => {
  const times = Array.from({ length: 100 }, (_, i) => 100 - i);
  assert.equal(percentile(times, 0.5), 50);
  assert.equal(percentile(times, 0.95), 95);
  assert.equal(percentile([7], 0.95), 7);
  assert.equal(percentile([], 0.95), 0);
});
