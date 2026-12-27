import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

export interface EffectSettings {
  /** Size of the picture before it is scaled up, from 0 to 1. */
  scale: number;
  samples: number;
  rays: boolean;
  motionBlur: boolean;
}

export interface Grade {
  /** Added to the dark parts and multiplied into the bright parts. */
  shadows: THREE.Color;
  highlights: THREE.Color;
  saturation: number;
  contrast: number;
}

const VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const GLOW_LEVELS = 4;

/** What a camera adds to a picture: glow, light shafts, motion blur and a colour grade. */
export function createEffects(renderer: THREE.WebGLRenderer, grade: Grade) {
  const quad = new FullScreenQuad();
  const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, options: THREE.ShaderMaterialParameters = {}) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...options });
  const target = (samples = 0, depthBuffer = false) =>
    new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthBuffer });

  let main = target(4, true);
  let history = target();
  let blended = target();
  const glow = Array.from({ length: GLOW_LEVELS }, () => target());
  const shafts = target();
  let settings: EffectSettings = { scale: 1, samples: 4, rays: true, motionBlur: true };
  let [width, height] = [1, 1];
  let hasHistory = false;

  const shrink = pass({ tInput: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 } }, /* glsl */ `
    varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uTexel; uniform float uThreshold;
    vec3 at(float x, float y) { return min(texture2D(tInput, vUv + vec2(x, y) * uTexel).rgb, 40.0); }
    void main() {
      vec3 c = at(0.0, 0.0) * 0.25 + (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) * 0.125
        + (at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0)) * 0.0625;
      float bright = max(c.r, max(c.g, c.b));
      if (uThreshold > 0.0) c *= smoothstep(uThreshold * 0.7, uThreshold * 1.6, bright);
      gl_FragColor = vec4(c, 1.0);
    }`);
  const grow = pass({ tInput: { value: null }, uTexel: { value: new THREE.Vector2() } }, /* glsl */ `
    varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uTexel;
    void main() {
      vec3 c = texture2D(tInput, vUv).rgb * 4.0;
      for (int i = 0; i < 4; i++) {
        vec2 o = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1);
        c += texture2D(tInput, vUv + o * uTexel).rgb * 2.0;
        c += texture2D(tInput, vUv + (o + o.yx * vec2(1, -1)) * uTexel).rgb;
      }
      gl_FragColor = vec4(c / 16.0, 1.0);
    }`, { blending: THREE.AdditiveBlending, transparent: true });
  // Light that travels from the star towards the camera is blocked by what is in
  // front of it. Adding up the light along that way leaves visible shafts.
  const rays = pass({ tInput: { value: null }, uSun: { value: new THREE.Vector2() }, uTime: { value: 0 } }, /* glsl */ `
    varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uSun; uniform float uTime;
    void main() {
      vec2 stepUv = (uSun - vUv) / 28.0 * 0.92;
      vec2 uv = vUv + stepUv * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      vec3 sum = vec3(0.0);
      float weight = 1.0;
      for (int i = 0; i < 28; i++) {
        sum += min(texture2D(tInput, uv).rgb, 6.0) * weight;
        weight *= 0.955;
        uv += stepUv;
      }
      vec2 away = vUv - uSun;
      float angle = atan(away.y, away.x);
      float dust = 0.7 + 0.3 * sin(angle * 9.0 + uTime * 0.15) * sin(angle * 23.0 - uTime * 0.1);
      gl_FragColor = vec4(sum / 28.0 * dust, 1.0);
    }`);
  const blend = pass({ tInput: { value: null }, tHistory: { value: null }, uAmount: { value: 0 } }, /* glsl */ `
    varying vec2 vUv; uniform sampler2D tInput, tHistory; uniform float uAmount;
    void main() { gl_FragColor = vec4(mix(min(texture2D(tInput, vUv).rgb, 60.0), texture2D(tHistory, vUv).rgb, uAmount), 1.0); }`);
  const develop = pass({
    tInput: { value: null }, tGlow: { value: glow[0].texture }, tShafts: { value: shafts.texture },
    uRays: { value: 0 }, uTime: { value: 0 },
    uShadows: { value: grade.shadows }, uHighlights: { value: grade.highlights },
    uSaturation: { value: grade.saturation }, uContrast: { value: grade.contrast },
  }, /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tInput, tGlow, tShafts;
    uniform vec3 uShadows, uHighlights;
    uniform float uRays, uTime, uSaturation, uContrast;
    void main() {
      vec2 fromCenter = vUv - 0.5;
      vec2 fringe = fromCenter * dot(fromCenter, fromCenter) * 0.006;
      vec3 c = vec3(texture2D(tInput, vUv - fringe).r, texture2D(tInput, vUv).g, texture2D(tInput, vUv + fringe).b);
      c += texture2D(tGlow, vUv).rgb * 0.32 + texture2D(tShafts, vUv).rgb * uRays;
      float light = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c + uShadows * (1.0 - smoothstep(0.0, 0.35, light)), c * uHighlights, smoothstep(0.05, 0.9, light));
      gl_FragColor = vec4(max(c, 0.0), 1.0);
      #include <tonemapping_fragment>
      c = gl_FragColor.rgb;
      c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSaturation);
      c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
      c *= 1.0 - smoothstep(0.35, 0.95, length(fromCenter * vec2(1.05, 1.0))) * 0.55;
      gl_FragColor = vec4(max(c, 0.0), 1.0);
      #include <colorspace_fragment>
      // Film grain, which also hides steps in smooth gradients.
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018;
    }`, { toneMapped: true });

  const draw = (material: THREE.Material, to: THREE.WebGLRenderTarget | null, clear = true) => {
    quad.material = material;
    renderer.setRenderTarget(to);
    const autoClear = renderer.autoClear;
    renderer.autoClear = clear;
    quad.render(renderer);
    renderer.autoClear = autoClear;
  };

  const resize = () => {
    const size = (divide: number) => [
      Math.max(1, Math.round(width * settings.scale / divide)), Math.max(1, Math.round(height * settings.scale / divide)),
    ] as const;
    main.setSize(...size(1));
    history.setSize(...size(1));
    blended.setSize(...size(1));
    glow.forEach((level, i) => level.setSize(...size(4 << i)));
    shafts.setSize(...size(4));
    hasHistory = false;
  };

  return {
    setSize(newWidth: number, newHeight: number) {
      [width, height] = [newWidth, newHeight];
      resize();
    },

    configure(next: EffectSettings) {
      if (next.samples !== settings.samples) {
        main.dispose();
        main = target(next.samples, true);
      }
      settings = next;
      resize();
    },

    /** `sun` is where the star is on the picture (0 to 1), and `blur` how fast things move (0 to 1). */
    render(scene: THREE.Scene, camera: THREE.Camera, time: number, delta: number, sun: THREE.Vector2 | null, blur: number) {
      renderer.setRenderTarget(main);
      renderer.clear();
      renderer.render(scene, camera);

      let picture = main.texture;
      if (settings.motionBlur && blur > 0.02) {
        blend.uniforms.tInput.value = main.texture;
        blend.uniforms.tHistory.value = history.texture;
        // The same trail at 30 and at 120 frames a second.
        blend.uniforms.uAmount.value = hasHistory ? Math.pow(Math.min(blur, 1) * 0.62, Math.max(delta * 60, 0.25)) : 0;
        draw(blend, blended);
        [history, blended] = [blended, history];
        hasHistory = true;
        picture = history.texture;
      } else {
        hasHistory = false;
      }

      shrink.uniforms.uThreshold.value = 0.95;
      let from: { texture: THREE.Texture; width: number; height: number } = { texture: picture, width: main.width, height: main.height };
      for (const level of glow) {
        shrink.uniforms.tInput.value = from.texture;
        shrink.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
        draw(shrink, level);
        shrink.uniforms.uThreshold.value = 0;
        from = level;
      }
      const showRays = settings.rays && sun !== null;
      if (showRays) {
        rays.uniforms.tInput.value = glow[0].texture;
        rays.uniforms.uSun.value.copy(sun);
        rays.uniforms.uTime.value = time;
        draw(rays, shafts);
      }
      for (let i = GLOW_LEVELS - 1; i > 0; i--) {
        grow.uniforms.tInput.value = glow[i].texture;
        grow.uniforms.uTexel.value.set(1 / glow[i].width, 1 / glow[i].height);
        draw(grow, glow[i - 1], false);
      }

      develop.uniforms.tInput.value = picture;
      develop.uniforms.uRays.value = showRays ? 0.6 : 0;
      develop.uniforms.uTime.value = time;
      draw(develop, null);
    },

    dispose() {
      [main, history, blended, shafts, ...glow].forEach((t) => t.dispose());
      [shrink, grow, rays, blend, develop].forEach((m) => m.dispose());
      quad.dispose();
    },
  };
}
