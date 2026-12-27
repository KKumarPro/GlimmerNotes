import * as THREE from "three";

interface MotesOptions {
  count: number;
  /** Size of the box that they float in, and its middle. */
  box: THREE.Vector3;
  center?: THREE.Vector3;
  colors: string[];
  size: number;
  /** Units a second. */
  rise?: number;
  brightness?: number;
}

/** Floating specks of light. The graphics card moves them, so thousands cost very little. */
export function createMotes({ count, box, center, colors, size, rise = 0.12, brightness = 1.6 }: MotesOptions) {
  const palette = colors.map((hex) => new THREE.Color(hex));
  const positions = new Float32Array(count * 3);
  const tints = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions.set([Math.random() * box.x, Math.random() * box.y, Math.random() * box.z], i * 3);
    palette[i % palette.length].toArray(tints, i * 3);
    seeds[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aTint", new THREE.BufferAttribute(tints, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uBox: { value: box }, uRise: { value: rise }, uSize: { value: size },
      uHeight: { value: 1 }, uBrightness: { value: brightness },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aTint;
      attribute float aSeed;
      uniform vec3 uBox;
      uniform float uTime, uRise, uSize, uHeight;
      varying vec3 vTint;
      varying float vSoft;
      void main() {
        float phase = aSeed * 6.2832;
        vec3 p = position;
        p.y = mod(p.y + uTime * uRise * (0.4 + aSeed), uBox.y);
        p.x += sin(uTime * 0.35 + phase * 3.0) * 0.35 + sin(uTime * 0.13 + phase) * 0.5;
        p.z += cos(uTime * 0.28 + phase * 2.0) * 0.35;
        // Fades at the top and bottom, where they start again.
        float shown = sin(3.1416 * p.y / uBox.y) * (0.45 + 0.55 * sin(uTime * (0.8 + aSeed * 2.0) + phase * 5.0));
        vec4 view = modelViewMatrix * vec4(p - uBox * 0.5, 1.0);
        gl_Position = projectionMatrix * view;
        // A few are close to the lens and out of focus.
        float near = step(0.965, aSeed);
        float pixels = uSize * (0.5 + aSeed) * mix(1.0, 3.6, near) * projectionMatrix[1][1] * uHeight * 0.5 / max(-view.z, 0.1);
        gl_PointSize = max(pixels, 1.5);
        vSoft = near;
        vTint = aTint * max(shown, 0.0) * mix(1.0, 0.12, near) * min(pixels / 1.5, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBrightness;
      varying vec3 vTint;
      varying float vSoft;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float light = mix(exp(-r * r * 7.0) * smoothstep(1.0, 0.7, r), smoothstep(1.0, 0.75, r), vSoft);
        gl_FragColor = vec4(vTint * light * uBrightness, 1.0);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  if (center) points.position.copy(center);
  points.onBeforeRender = (renderer) => {
    material.uniforms.uHeight.value = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
    material.uniformsNeedUpdate = true;
  };
  return {
    object: points,
    configure: (share: number) => geometry.setDrawRange(0, Math.round(count * share)),
    update: (delta: number) => { material.uniforms.uTime.value += delta; },
  };
}
