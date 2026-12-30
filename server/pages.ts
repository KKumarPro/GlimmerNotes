import type { Express } from "express";
import { PUBLIC_PAGES, pageInfo } from "@shared/pages";
import { env } from "./env";

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const PLACEHOLDER = "<title>Glimmer</title>";

/** Fills in what search engines and chat apps read, because they often don't run the app itself. */
export function withPageInfo(html: string, path: string): string {
  if (!html.includes(PLACEHOLDER)) throw new Error(`index.html needs ${PLACEHOLDER}`);
  const { title, description, hidden } = pageInfo(path);
  const image = `${env.publicUrl}/preview.jpg`;
  const property = (name: string, content: string) => `<meta property="${name}" content="${escape(content)}" />`;
  const named = (name: string, content: string) => `<meta name="${name}" content="${escape(content)}" />`;
  const head = [
    `<title>${escape(title)}</title>`,
    named("description", description),
    hidden ? named("robots", "noindex") : `<link rel="canonical" href="${escape(env.publicUrl + path)}" />`,
    property("og:type", "website"),
    property("og:site_name", "Glimmer"),
    property("og:title", title),
    property("og:description", description),
    // The address of an invitation is private, so it isn't repeated here.
    ...(hidden ? [] : [property("og:url", env.publicUrl + path)]),
    property("og:image", image),
    property("og:image:width", "1200"),
    property("og:image:height", "630"),
    property("og:image:alt", "A Nuvari, the pet that two people raise together in Glimmer"),
    named("twitter:card", "summary_large_image"),
  ];
  return html.replace(PLACEHOLDER, () => head.join("\n    "));
}

/** The files that tell search engines where to look. */
export function registerPageFiles(app: Express) {
  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send(`User-agent: *\nDisallow: /api/\n\nSitemap: ${env.publicUrl}/sitemap.xml\n`);
  });
  app.get("/sitemap.xml", (_req, res) => {
    // "/" leads to the login page for anyone without an account, so "/try" is the better entrance.
    const pages = Object.keys(PUBLIC_PAGES).filter((path) => path !== "/auth");
    const urls = pages.map((path) => `  <url><loc>${escape(env.publicUrl + path)}</loc></url>`).join("\n");
    res.type("application/xml").send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  });
}
