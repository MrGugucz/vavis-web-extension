/**
 * Převzato z motionclaude/vavis-loading/vavis-splash.js; přidány volby signal a onLive.
 * Zvuk v aplikaci nehraje syntezátor, ale znělka splash-gong.wav (viz Splash.tsx).
 *
 * VAVIS Web Extension: úvodní animace, přesně 3,00 s.
 *
 *   import { playSplash } from './vavis-splash.js';
 *   playSplash().then(() => { ... });   // dashboard už musí být vykreslený pod překryvem
 *
 * Volby:
 *   freezeAt: number   zastaví obraz na daném čase (kontrola proti storyboardu), bez zvuku a bez konce
 *   sound: boolean     výchozí true; v Electronu povolte autoplayPolicy 'no-user-gesture-required'
 *   parent: Element    kam překryv vložit, výchozí document.body
 *
 * Časy podle zadání (nesmí se měnit):
 *   0,05 G4 levé rameno | 0,55 E4 pravé rameno + pulz | 1,05 C4 + C5 kruh, zdvih, VAVIS
 *   1,17 Web Extension | 1,50–2,35 progress linka | 2,35–3,00 scale 1,00 → 1,03 a zprůhlednění,
 *   uvnitř průlet kamery otvorem V. Ve 3,00 s je překryv odstraněn a dashboard přijímá vstup.
 */
import * as THREE from 'three';

const DURATION = 3.0;
const FOV = 30;
const CAM_Z = 6;
// Storyboard kreslený na 960 × 600 px; 1 jednotka scény = PX storyboardových pixelů.
const PX = 600 / (2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
const sx = (px) => (px - 480) / PX;
const sy = (py) => (300 - py) / PX;

const V_L = new THREE.Vector2(sx(404), sy(156));
const V_B = new THREE.Vector2(sx(480), sy(286));
const V_R = new THREE.Vector2(sx(556), sy(156));
const V_LIFT = 40 / PX;
const RING_C = new THREE.Vector2(0, sy(221));
const PORTAL_AIM = sy(205);

const WORD = { text: 'VAVIS', size: 68, weight: 700, gap: 10, baseline: 372, color: [0.957, 0.973, 1.0] };
const SUB = { text: 'Web Extension', size: 22, weight: 500, gap: 0.88, baseline: 423, color: [0.663, 0.741, 0.859] };
const LINE_Y = sy(462);
const LINE_W = 280 / PX;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const bell = (t, c, w) => Math.exp(-(((t - c) / w) ** 2));
const ease = {
  inOutCubic: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  outQuart: (x) => 1 - Math.pow(1 - x, 4),
  outCubic: (x) => 1 - Math.pow(1 - x, 3),
  outExpo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
  inCubic: (x) => x * x * x,
  inQuad: (x) => x * x,
  inOutSine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
};

const PREMUL = {
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};
const ADD = {
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
};
const LAYER = { transparent: true, depthTest: false, depthWrite: false };

const GLSL_COMMON = /* glsl */ `
  const vec3 AZURE = vec3(0.0, 0.627, 0.890);
  const vec3 MID = vec3(0.133, 0.525, 0.925);
  const vec3 INDIGO = vec3(0.357, 0.373, 0.937);
  const vec3 LAVENDER = vec3(0.604, 0.616, 1.0);
  const vec3 ICE = vec3(0.894, 0.957, 1.0);
  vec3 brand(float g) { return g < 0.5 ? mix(AZURE, MID, g * 2.0) : mix(MID, INDIGO, g * 2.0 - 1.0); }
  vec4 lightOut(vec3 rgb) { float a = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 1.0); return vec4(min(rgb, vec3(1.0)), a); }
`;

const VERT_LOCAL = /* glsl */ `
  varying vec2 vP;
  void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

function skyMaterial() {
  return new THREE.ShaderMaterial({
    ...LAYER, blending: THREE.NoBlending,
    uniforms: {
      uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uPortal: { value: 0 },
      uT0: { value: new THREE.Vector2() }, uT1: { value: new THREE.Vector2() }, uT2: { value: new THREE.Vector2() },
    },
    vertexShader: /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec2 uRes, uT0, uT1, uT2; uniform float uTime, uPortal;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float edge(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return (d.x * (p.y - a.y) - d.y * (p.x - a.x)) / max(length(d), 1e-4); }
      void main() {
        vec2 uv = gl_FragCoord.xy / uRes;
        vec2 q = (uv - vec2(0.5, 0.58)) * vec2(uRes.x / uRes.y, 1.0);
        float r = clamp(length(q) / 0.95, 0.0, 1.0);
        vec3 c0 = vec3(0.075, 0.149, 0.318), c1 = vec3(0.039, 0.082, 0.188), c2 = vec3(0.020, 0.039, 0.094);
        vec3 col = r < 0.55 ? mix(c0, c1, r / 0.55) : mix(c1, c2, (r - 0.55) / 0.45);
        col += (hash(gl_FragCoord.xy + fract(uTime * 7.0) * 113.0) - 0.5) * 0.03;
        float s = sign(edge(uT2, uT0, uT1));
        float e = min(min(edge(gl_FragCoord.xy, uT0, uT1) * s, edge(gl_FragCoord.xy, uT1, uT2) * s), edge(gl_FragCoord.xy, uT2, uT0) * s);
        float inside = smoothstep(-1.5, 1.5, e);
        float a = 1.0 - inside * uPortal;
        gl_FragColor = vec4(max(col, 0.0) * a, a);
      }`,
  });
}

function vMaterial() {
  return new THREE.ShaderMaterial({
    ...LAYER, ...ADD,
    uniforms: {
      uL: { value: V_L }, uB: { value: V_B }, uR: { value: V_R },
      uDrawL: { value: 0 }, uDrawR: { value: 0 }, uGlow: { value: 0.8 },
      uPulse: { value: 0 }, uPulseAmp: { value: 0 }, uFlash: { value: 0 },
      uHeadL: { value: 0 }, uHeadR: { value: 0 }, uRadius: { value: 7 / PX },
    },
    vertexShader: VERT_LOCAL,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec2 uL, uB, uR;
      uniform float uDrawL, uDrawR, uGlow, uPulse, uPulseAmp, uFlash, uHeadL, uHeadR, uRadius;
      varying vec2 vP;
      float sd(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0); return length(pa - ba * h); }
      float g(float d, float s) { return exp(-d * d / (2.0 * s * s)); }
      void main() {
        vec2 p = vP;
        vec2 hl = mix(uL, uB, uDrawL);
        vec2 hr = mix(uB, uR, uDrawR);
        float dL = uDrawL > 0.0 ? sd(p, uL, hl) : 1e3;
        float dR = uDrawR > 0.0 ? sd(p, uB, hr) : 1e3;
        float d = min(dL, dR);
        float aa = fwidth(d) + 1e-5;
        float body = 1.0 - smoothstep(uRadius - aa, uRadius + aa, d);
        float core = 1.0 - smoothstep(uRadius * 0.25 - aa, uRadius * 0.25 + aa, d);
        vec3 col = brand(clamp((p.x - uL.x) / (uR.x - uL.x), 0.0, 1.0));
        vec3 rgb = col * body * 0.95 + ICE * core * 0.5;
        rgb += col * (g(d, 0.055) * 0.55 + g(d, 0.16) * 0.22) * uGlow;
        vec2 ab = uR - uB;
        float s = clamp(dot(p - uB, ab) / dot(ab, ab), 0.0, 1.0);
        float k = (s - uPulse) / 0.075;
        float pulse = exp(-k * k) * uPulseAmp * g(dR, 0.05);
        rgb += mix(LAVENDER, vec3(1.0), 0.35) * pulse * 1.4;
        float rl = length(p - hl), rr = length(p - hr), rf = length(p - uR);
        rgb += (vec3(0.33, 0.776, 0.969) * g(rl, 0.06) * 0.9 + vec3(1.0) * g(rl, 0.013)) * uHeadL;
        rgb += (mix(AZURE, INDIGO, uDrawR) * g(rr, 0.06) * 0.9 + vec3(1.0) * g(rr, 0.013)) * uHeadR;
        rgb += (LAVENDER * g(rf, 0.09) * 0.9 + vec3(1.0) * g(rf, 0.02)) * uFlash;
        gl_FragColor = lightOut(rgb);
      }`,
  });
}

function ringMaterial() {
  return new THREE.ShaderMaterial({
    ...LAYER, ...ADD,
    uniforms: { uR: { value: 0 }, uOp: { value: 0 } },
    vertexShader: VERT_LOCAL,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uR, uOp; varying vec2 vP;
      void main() {
        float d = abs(length(vP) - uR);
        float line = exp(-d * d / (2.0 * 0.004 * 0.004)) * 0.55 + exp(-d * d / (2.0 * 0.035 * 0.035)) * 0.22;
        gl_FragColor = lightOut(mix(vec3(0.33, 0.776, 0.969), vec3(1.0), 0.3) * line * uOp);
      }`,
  });
}

function lineMaterial() {
  return new THREE.ShaderMaterial({
    ...LAYER, ...ADD,
    uniforms: { uFill: { value: 0 }, uTrack: { value: 0 }, uHead: { value: 0 }, uOp: { value: 1 }, uW: { value: LINE_W }, uH: { value: 1 / PX } },
    vertexShader: VERT_LOCAL,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uFill, uTrack, uHead, uOp, uW, uH; varying vec2 vP;
      void main() {
        float x = vP.x / uW + 0.5;
        float dy = abs(vP.y);
        float aa = fwidth(dy) + 1e-6;
        float m = (1.0 - smoothstep(uH - aa, uH + aa, dy)) * step(0.0, x) * step(x, 1.0);
        float fill = m * step(x, uFill);
        vec3 rgb = vec3(0.1) * m * uTrack * (1.0 - fill) + brand(x) * fill;
        float r = length(vec2((x - uFill) * uW, vP.y));
        rgb += (vec3(0.31, 0.545, 0.949) * exp(-r * r / (2.0 * 0.045 * 0.045)) * 0.8 + vec3(1.0) * exp(-r * r / (2.0 * 0.01 * 0.01))) * uHead;
        gl_FragColor = lightOut(rgb * uOp);
      }`,
  });
}

function particleMaterial(heightPx) {
  return new THREE.ShaderMaterial({
    ...LAYER, ...ADD,
    uniforms: { uScale: { value: heightPx }, uTime: { value: 0 }, uOp: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aAlpha; attribute float aPhase;
      uniform float uScale, uTime; varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float z = -mv.z;
        vA = aAlpha * (0.75 + 0.25 * sin(uTime * 2.3 + aPhase)) * smoothstep(0.15, 1.2, z);
        gl_PointSize = min(aSize * uScale / max(z, 0.01), 28.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOp; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA * uOp;
        gl_FragColor = vec4(vec3(0.498, 0.827, 1.0) * a, a);
      }`,
  });
}

function glyphMaterial(tex, color) {
  return new THREE.ShaderMaterial({
    ...LAYER, ...PREMUL,
    uniforms: { uMap: { value: tex }, uColor: { value: new THREE.Vector3(...color) }, uOp: { value: 0 }, uBlur: { value: 0 }, uClipY: { value: -1e3 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vWY;
      void main() { vUv = uv; vWY = (modelMatrix * vec4(position, 1.0)).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uColor; uniform float uOp, uBlur, uClipY;
      varying vec2 vUv; varying float vWY;
      void main() {
        if (vWY < uClipY) discard;
        float a = texture2D(uMap, vUv, uBlur).a * uOp;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}

/** Vykreslí jeden znak do textury; vrací rozměry v px storyboardu. */
function makeGlyph(ch, spec, renderer) {
  const S = 4;
  const size = spec.size;
  const font = `${spec.weight} ${size * S}px Barlow, "Segoe UI", system-ui, sans-serif`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font;
  const adv = probe.measureText(ch).width / S;
  const cw = Math.ceil((adv + size * 0.6) * S);
  const chh = Math.ceil(size * 1.4 * S);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(cw, 4);
  canvas.height = chh;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(ch, size * 0.3 * S, size * 1.05 * S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return { tex, adv, w: canvas.width / S, h: canvas.height / S };
}

function buildText(spec, renderer, scene, renderOrder) {
  const chars = spec.text.split('');
  const glyphs = chars.map((ch) => makeGlyph(ch, spec, renderer));
  const total = glyphs.reduce((s, g) => s + g.adv, 0) + spec.gap * (chars.length - 1);
  let cursor = -total / 2;
  return glyphs.map((g) => {
    const mat = glyphMaterial(g.tex, spec.color);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(g.w / PX, g.h / PX), mat);
    mesh.renderOrder = renderOrder;
    mesh.frustumCulled = false;
    const cx = cursor + g.adv / 2;
    cursor += g.adv + spec.gap;
    scene.add(mesh);
    return { mesh, mat, tex: g.tex, cx };
  });
}

function placeGlyph(item, spec, dxPx, dyPx, z, scale) {
  item.mesh.position.set((item.cx + dxPx) / PX, sy(spec.baseline + dyPx) + (0.35 * spec.size) / PX, z);
  item.mesh.scale.setScalar(scale);
}

/** Stav scény v čase t (sekundy). Jediný zdroj pravdy pro obraz. */
function stateAt(t, reduced) {
  if (reduced) {
    const fade = seg(t, 2.7, 3.0);
    return {
      drawL: 1, drawR: 1, headL: 0, headR: 0, pulse: 0, pulseAmp: 0, flash: 0, glow: 0.8, lift: 1,
      ringR: 0, ringOp: 0, letters: WORD.text.split('').map(() => ({ dx: 0, dy: 0, z: 0, s: 1, op: 1, blur: 0 })),
      clip: false, sub: SUB.text.split('').map(() => ({ dy: 0, op: 1, blur: 0 })),
      track: 1, fill: 1, head: 0, lineOp: 1, camZ: CAM_Z, camY: 0, rotY: 0, portal: 0,
      overlayScale: 1, overlayOp: 1 - fade, particleOp: 1,
    };
  }
  const drawL = ease.inOutCubic(seg(t, 0.05, 0.5));
  const drawR = ease.outQuart(seg(t, 0.55, 1.0));
  const headL = t < 0.05 ? 0 : t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.3);
  const headR = t < 0.55 ? 0 : t < 1.0 ? 1 : Math.max(0, 1 - (t - 1.0) / 0.15);
  const pulseAmp = t > 0.6 && t < 1.05 ? Math.sin(Math.PI * seg(t, 0.6, 1.05)) : 0;
  let glow = 0.8 + 0.6 * bell(t, 0.98, 0.07);
  if (t > 1.5) glow *= 1 + 0.06 * Math.sin((2 * Math.PI * (t - 1.5)) / 1.6);
  glow += 0.4 * bell(t, 2.85, 0.08);

  const rp = seg(t, 1.05, 1.65);
  const exitQ = ease.inCubic(seg(t, 2.35, 2.6));
  const letters = WORD.text.split('').map((_, i) => {
    const st = 1.05 + 0.04 * i;
    const p = seg(t, st, st + 0.38);
    const e = ease.outExpo(p);
    const dir = i - 2;
    return {
      dx: dir * 11 * (1 - e) + dir * 90 * exitQ,
      dy: 56 * (1 - e) - (10 + (dir === 0 ? 14 : Math.abs(dir) * 3)) * exitQ,
      z: 1.6 * exitQ,
      s: 1,
      op: (p > 0 ? 1 : 0) * (1 - exitQ),
      blur: (1 - e) * 1.5 + exitQ * 4,
    };
  });
  const subFade = 1 - seg(t, 2.35, 2.5);
  const sub = SUB.text.split('').map((_, i) => {
    const st = 1.17 + 0.014 * i;
    const p = seg(t, st, st + 0.3);
    return { dy: 8 * (1 - ease.outCubic(p)), op: p * subFade, blur: (1 - p) * 3 };
  });
  const fill = ease.inOutSine(seg(t, 1.5, 2.35));
  const lineOp = 1 - seg(t, 2.35, 2.5);
  const fly = seg(t, 2.4, 2.95);
  const camZ = fly > 0 ? 5.9 * Math.pow(0.25 / 5.9, ease.inQuad(fly)) : CAM_Z - 0.1 * seg(t, 0, 2.35);
  const o = seg(t, 2.35, 3.0);
  return {
    drawL, drawR, headL, headR,
    pulse: ease.inOutSine(seg(t, 0.62, 0.98)), pulseAmp,
    flash: bell(t, 0.98, 0.06), glow,
    lift: ease.outCubic(seg(t, 1.05, 1.5)),
    ringR: ease.outCubic(rp) * (255 / PX), ringOp: rp > 0 && rp < 1 ? 0.5 * (1 - rp) : 0,
    letters, clip: t < 2.35, sub,
    track: seg(t, 1.4, 1.5), fill, head: fill > 0 && fill < 1 ? 1 : 0, lineOp,
    camZ, camY: PORTAL_AIM * ease.inOutCubic(seg(t, 2.38, 2.78)),
    rotY: THREE.MathUtils.degToRad(0.6) * (seg(t, 0, 2.35) - 0.5) * (1 - seg(t, 2.35, 2.6)),
    portal: ease.inOutSine(seg(t, 2.42, 2.8)),
    overlayScale: 1 + 0.03 * ease.outCubic(o), overlayOp: 1 - o * o * o * o,
    particleOp: 1,
  };
}

function startAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  const notes = [
    { t: 0.05, f: 392.0, peak: 0.2, attack: 0.006, decay: 0.55, pan: 0.35 },
    { t: 0.55, f: 329.63, peak: 0.2, attack: 0.006, decay: 0.55, pan: 0.65 },
    { t: 1.05, f: 261.63, peak: 0.2, attack: 0.01, decay: 1.2, pan: 0.5 },
    { t: 1.05, f: 523.25, peak: 0.04, attack: 0.01, decay: 1.2, pan: 0.5 },
  ];
  const play = (n, when) => {
    const env = ctx.createGain();
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(n.peak, when + n.attack);
    env.gain.exponentialRampToValueAtTime(0.0001, when + n.attack + n.decay);
    const sine = ctx.createOscillator();
    sine.type = 'sine';
    sine.frequency.value = n.f;
    const tri = ctx.createOscillator();
    tri.type = 'triangle';
    tri.frequency.value = n.f;
    const triGain = ctx.createGain();
    triGain.gain.value = 0.08;
    sine.connect(env);
    tri.connect(triGain).connect(env);
    if (panner) {
      panner.pan.value = (n.pan - 0.5) * 2 * 0.6;
      env.connect(panner).connect(master);
    } else env.connect(master);
    const end = when + n.attack + n.decay + 0.05;
    sine.start(when); tri.start(when); sine.stop(end); tri.stop(end);
  };
  const tryResume = () => { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); };
  tryResume();
  window.addEventListener('pointerdown', tryResume, { once: true, capture: true });
  window.addEventListener('keydown', tryResume, { once: true, capture: true });
  return {
    // Plánuje tóny s předstihem podle času animace; tón zmeškaný o víc než 30 ms se vynechá.
    tick(t) {
      if (ctx.state !== 'running') return;
      for (const n of notes) {
        if (n.done) continue;
        const lead = n.t - t;
        if (lead < -0.03) { n.done = true; continue; }
        if (lead <= 0.12) { play(n, ctx.currentTime + Math.max(0, lead)); n.done = true; }
      }
    },
    close() {
      window.removeEventListener('pointerdown', tryResume, true);
      window.removeEventListener('keydown', tryResume, true);
      setTimeout(() => ctx.close().catch(() => {}), 400);
    },
  };
}

const STYLE = `
.vavis-splash{position:fixed;inset:0;z-index:2147483000;background:#070E20;transform-origin:50% 50%;will-change:transform,opacity;contain:strict}
.vavis-splash.is-live{background:transparent}
.vavis-splash canvas{display:block;width:100%;height:100%}
.vavis-splash .vavis-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`;

export function playSplash(opts = {}) {
  // signal: AbortSignal – předčasné ukončení (zavření okna, React úklid)
  // onLive: zavolá se s prvním vykresleným snímkem (pak jde schovat náhradní tmavé pozadí)
  const { freezeAt = null, sound = true, parent = document.body, signal = null, onLive = null } = opts;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  if (!document.getElementById('vavis-splash-style')) {
    const st = document.createElement('style');
    st.id = 'vavis-splash-style';
    st.textContent = STYLE;
    document.head.appendChild(st);
  }

  const root = document.createElement('div');
  root.className = 'vavis-splash';
  root.setAttribute('role', 'status');
  root.innerHTML = '<span class="vavis-sr">Načítání VAVIS Web Extension</span>';
  parent.appendChild(root);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  root.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 60);
  camera.position.set(0, 0, CAM_Z);

  const sky = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), skyMaterial());
  sky.frustumCulled = false;
  sky.renderOrder = 0;
  scene.add(sky);

  const N = 150;
  const pPos = new Float32Array(N * 3), pSize = new Float32Array(N), pAlpha = new Float32Array(N), pPhase = new Float32Array(N);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) {
    pPos.set([(rnd() - 0.5) * 7, (rnd() - 0.45) * 4.6, -4 + rnd() * 7.5], i * 3);
    pSize[i] = 0.006 + rnd() * 0.008;
    pAlpha[i] = 0.18 + rnd() * 0.3;
    pPhase[i] = rnd() * 6.28;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
  pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1));
  pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));
  const particles = new THREE.Points(pGeo, particleMaterial(1));
  particles.renderOrder = 1;
  particles.frustumCulled = false;
  scene.add(particles);

  const ring = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), ringMaterial());
  ring.position.set(RING_C.x, RING_C.y, -0.01);
  ring.renderOrder = 2;
  scene.add(ring);

  const vGeo = new THREE.PlaneGeometry(2.2, 2.0);
  vGeo.translate(0, (V_L.y + V_B.y) / 2, 0);
  const vMesh = new THREE.Mesh(vGeo, vMaterial());
  vMesh.renderOrder = 3;
  vMesh.frustumCulled = false;
  scene.add(vMesh);

  const line = new THREE.Mesh(new THREE.PlaneGeometry(LINE_W + 0.3, 0.12), lineMaterial());
  line.position.set(0, LINE_Y, 0);
  line.renderOrder = 4;
  scene.add(line);

  let word = null, sub = null;
  const fontsReady = document.fonts
    ? Promise.race([
        Promise.all([document.fonts.load(`700 ${WORD.size}px Barlow`), document.fonts.load(`500 ${SUB.size}px Barlow`)]),
        new Promise((r) => setTimeout(r, 900)),
      ])
    : Promise.resolve();
  fontsReady.then(() => {
    if (disposed) return;
    word = buildText(WORD, renderer, scene, 5);
    sub = buildText(SUB, renderer, scene, 5);
  });

  const v3 = new THREE.Vector3();
  const buf = new THREE.Vector2();
  const project = (x, y, out) => {
    v3.set(x, y, 0).project(camera);
    out.set((v3.x * 0.5 + 0.5) * buf.x, (v3.y * 0.5 + 0.5) * buf.y);
  };

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(buf);
    sky.material.uniforms.uRes.value.copy(buf);
    particles.material.uniforms.uScale.value = buf.y / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  }
  resize();
  window.addEventListener('resize', resize);

  function apply(t) {
    const s = stateAt(t, reduced);
    const vu = vMesh.material.uniforms;
    vu.uDrawL.value = s.drawL; vu.uDrawR.value = s.drawR;
    vu.uHeadL.value = s.headL; vu.uHeadR.value = s.headR;
    vu.uPulse.value = s.pulse; vu.uPulseAmp.value = s.pulseAmp;
    vu.uFlash.value = s.flash; vu.uGlow.value = s.glow;
    vMesh.position.y = -V_LIFT * (1 - s.lift);

    ring.material.uniforms.uR.value = s.ringR;
    ring.material.uniforms.uOp.value = s.ringOp;

    const lu = line.material.uniforms;
    lu.uFill.value = s.fill; lu.uTrack.value = s.track; lu.uHead.value = s.head; lu.uOp.value = s.lineOp;

    if (word) {
      const clipY = s.clip ? sy(WORD.baseline + 2) : -1e3;
      word.forEach((g, i) => {
        const l = s.letters[i];
        placeGlyph(g, WORD, l.dx, l.dy, l.z, l.s);
        g.mat.uniforms.uOp.value = l.op;
        g.mat.uniforms.uBlur.value = l.blur;
        g.mat.uniforms.uClipY.value = clipY;
        g.mesh.visible = l.op > 0.001;
      });
      sub.forEach((g, i) => {
        const c = s.sub[i];
        placeGlyph(g, SUB, 0, c.dy, 0, 1);
        g.mat.uniforms.uOp.value = c.op;
        g.mat.uniforms.uBlur.value = c.blur;
        g.mesh.visible = c.op > 0.001;
      });
    }

    camera.position.set(0, s.camY, s.camZ);
    camera.rotation.set(0, s.rotY, 0);
    camera.updateMatrixWorld();

    const su = sky.material.uniforms;
    su.uTime.value = t;
    su.uPortal.value = s.portal;
    const ly = vMesh.position.y;
    project(V_L.x, V_L.y + ly, su.uT0.value);
    project(V_R.x, V_R.y + ly, su.uT1.value);
    project(V_B.x, V_B.y + ly, su.uT2.value);

    particles.material.uniforms.uTime.value = t;
    root.style.transform = `scale(${s.overlayScale})`;
    root.style.opacity = String(s.overlayOp);
  }

  let disposed = false;
  let raf = 0;
  let timer = 0;
  const audio = sound && freezeAt == null ? startAudio() : null;

  return new Promise((resolve) => {
    function finish() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener('resize', resize);
      audio?.close();
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) {
          o.material.uniforms?.uMap?.value?.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      root.remove();
      document.querySelectorAll('[data-vavis-splash-boot]').forEach((el) => el.remove());
      window.dispatchEvent(new CustomEvent('vavis:splash-done'));
      resolve();
    }

    if (signal) {
      if (signal.aborted) return finish();
      signal.addEventListener('abort', finish, { once: true });
    }

    let t0 = 0;
    function frame(now) {
      if (disposed) return;
      if (!t0) t0 = now;
      const t = freezeAt != null ? freezeAt : (now - t0) / 1000;
      if (freezeAt == null && t >= DURATION) return finish();
      audio?.tick(t);
      apply(t);
      renderer.render(scene, camera);
      if (!root.classList.contains('is-live')) {
        root.classList.add('is-live');
        document.querySelectorAll('[data-vavis-splash-boot]').forEach((el) => el.remove());
        onLive?.();
        if (freezeAt == null) timer = setTimeout(finish, DURATION * 1000 - (now - t0));
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  });
}
