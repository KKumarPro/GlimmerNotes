import * as THREE from "three";

// Everything is painted here, so the pet needs no image files.

function paint(size: number, draw: (c: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A soft round glow. */
export const glowTexture = () => paint(128, (c, s) => {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.45)");
  g.addColorStop(0.6, "rgba(255,255,255,0.1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
});

/** A four-pointed sparkle. */
export const sparkleTexture = () => paint(128, (c, s) => {
  const m = s / 2;
  c.fillStyle = "white";
  c.shadowColor = "white";
  c.shadowBlur = 12;
  c.beginPath();
  c.moveTo(m, 8);
  for (const [x, y] of [[s - 8, m], [m, s - 8], [8, m], [m, 8]]) c.quadraticCurveTo(m, m, x, y);
  c.fill();
});

export const sleepTexture = () => paint(128, (c, s) => {
  c.fillStyle = "white";
  c.font = "bold 92px system-ui, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("z", s / 2, s / 2);
});

/** An eye like a night sky, with a star-shaped light in it. */
export const eyeTexture = (iris: string, glow: string, random: () => number) => paint(512, (c, s) => {
  const m = s / 2;
  c.fillStyle = "#120a30";
  c.fillRect(0, 0, s, s);

  // The iris lights up from below, as if from the galaxy in the belly.
  const g = c.createRadialGradient(m, s * 0.74, 10, m, s * 0.6, s * 0.42);
  g.addColorStop(0, glow);
  g.addColorStop(0.3, iris);
  g.addColorStop(0.75, "rgba(70,40,150,0.55)");
  g.addColorStop(1, "rgba(18,10,48,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);

  const pupil = c.createRadialGradient(m, m * 0.98, 20, m, m * 0.98, 120);
  pupil.addColorStop(0, "rgba(10,5,30,1)");
  pupil.addColorStop(0.7, "rgba(10,5,30,0.85)");
  pupil.addColorStop(1, "rgba(10,5,30,0)");
  c.fillStyle = pupil;
  c.fillRect(0, 0, s, s);

  c.fillStyle = "white";
  for (let i = 0; i < 26; i++) {
    const angle = random() * Math.PI * 2;
    const r = 60 + random() * 120;
    c.globalAlpha = 0.35 + random() * 0.6;
    c.beginPath();
    c.arc(m + Math.cos(angle) * r, m + Math.sin(angle) * r, 1.5 + random() * 3, 0, Math.PI * 2);
    c.fill();
  }

  c.globalAlpha = 1;
  c.beginPath();
  c.ellipse(m - 62, m - 84, 46, 56, -0.4, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = 0.9;
  const [x, y, r] = [m + 72, m + 66, 34];
  c.beginPath();
  c.moveTo(x, y - r);
  for (const [px, py] of [[x + r, y], [x, y + r], [x - r, y], [x, y - r]]) c.quadraticCurveTo(x, y, px, py);
  c.fill();
});

/** Bands of dust, for the ring. The texture runs from the inner to the outer edge. */
export const ringTexture = () => {
  const texture = paint(256, (c, s) => {
    const g = c.createLinearGradient(0, 0, s, 0);
    const bands = [[0, 0], [0.12, 0.5], [0.3, 0.75], [0.42, 0.15], [0.5, 0.65], [0.72, 0.9], [0.86, 0.3], [1, 0]];
    for (const [at, alpha] of bands) g.addColorStop(at, `rgba(255,255,255,${alpha})`);
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
  });
  return texture;
};

/** Night moss, brighter towards the middle, with tiny lights in it. */
export const mossTexture = (accent: string, glow: string, random: () => number) => paint(512, (c, s) => {
  const g = c.createRadialGradient(s / 2, s / 2, 20, s / 2, s / 2, s / 2);
  g.addColorStop(0, "#6f58d8");
  g.addColorStop(0.6, "#4a37a8");
  g.addColorStop(1, "#2f2278");
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
  for (let i = 0; i < 900; i++) {
    c.globalAlpha = 0.12 + random() * 0.2;
    c.fillStyle = random() < 0.5 ? "#8f7bf0" : "#251a63";
    c.beginPath();
    c.ellipse(random() * s, random() * s, 3 + random() * 11, 2 + random() * 5, random() * 3, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 90; i++) {
    c.globalAlpha = 0.5 + random() * 0.5;
    c.fillStyle = random() < 0.5 ? accent : glow;
    c.beginPath();
    c.arc(random() * s, random() * s, 1 + random() * 2.4, 0, Math.PI * 2);
    c.fill();
  }
});
