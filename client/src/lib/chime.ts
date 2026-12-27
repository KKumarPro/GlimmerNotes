const MUTE_KEY = "glimmer-mute";

export const isMuted = () => {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
};
export const setMuted = (muted: boolean) => {
  try { muted ? localStorage.setItem(MUTE_KEY, "1") : localStorage.removeItem(MUTE_KEY); } catch { /* private window */ }
};

let context: AudioContext | undefined;

/** Two soft bell notes. Browsers stay silent until someone has clicked somewhere. */
export function chime() {
  if (isMuted()) return;
  try {
    context ??= new AudioContext();
    const { currentTime: now } = context;
    if (context.state === "suspended") void context.resume();
    [[880, 0], [1318.5, 0.12]].forEach(([frequency, delay]) => {
      const [tone, volume] = [context!.createOscillator(), context!.createGain()];
      tone.type = "sine";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, now + delay);
      volume.gain.linearRampToValueAtTime(0.12, now + delay + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.7);
      tone.connect(volume).connect(context!.destination);
      tone.start(now + delay);
      tone.stop(now + delay + 0.75);
    });
  } catch { /* No sound is better than an error. */ }
}
