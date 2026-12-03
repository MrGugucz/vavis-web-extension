/**
 * VAVIS Web Extension: úvodní animace „brána nad tratí“ (paleta Gugu), přesně 3,00 s.
 * Převzato z gugu-intro/project/VAVIS-intro-3D.dc.html (finální verze), three.js z balíčku.
 * Zvuk v aplikaci nehraje syntezátor, ale znělka splash-gong.wav se stejnými časy (viz Splash.tsx).
 *
 *   import { playSplash } from './splash3d.js';
 *   playSplash({ signal, onLive }).then(() => { ... });  // dashboard už musí být vykreslený pod překryvem
 *
 * Volby:
 *   freezeAt: number   zastaví obraz na daném čase (kontrola proti návrhu), bez konce
 *   parent: Element    kam překryv vložit, výchozí document.body
 *   signal: AbortSignal  předčasné ukončení (zavření okna, React úklid)
 *   onLive: () => void   první vykreslený snímek (pak jde schovat náhradní pozadí)
 *
 * Časy podle zadání (nesmí se měnit):
 *   0,05 G4 levé rameno | 0,55 E4 pravé rameno + pulz | 1,05 C4 + C5 kruh, zdvih V, VAVIS po písmenech,
 *   trať přijede zleva | 1,17 Web Extension | 1,50–2,35 progress linka rozsvěcí pražce |
 *   2,35–3,00 scale 1,00 → 1,03 a zprůhlednění, kamera projede po trati otvorem V.
 *   Ve 3,00 s je překryv odstraněn a dashboard přijímá vstup. Klik nebo klávesa úvod přeskočí.
 */
import * as THREE from 'three';

const DURATION = 3.0;
const SUBTITLE = 'Web Extension';
// paleta Gugu (Noc)
const P = { bg: '#1d1c1a', c0: '#2a2825', c1: '#1d1c1a', c2: '#121110', a: '#22c3e6', b: '#f26b1d', text: '#edeae5', sub: '#a8a29c', dim: '#7a756f' };

const STYLE = `
.vavis-splash{position:fixed;inset:0;z-index:2147483000;background:${P.bg};transform-origin:50% 50%;will-change:transform,opacity;contain:strict;cursor:pointer}
.vavis-splash.is-live{background:transparent}
.vavis-splash canvas{display:block;width:100%;height:100%}
.vavis-splash .vavis-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.vavis-splash .vavis-skip{position:absolute;right:24px;bottom:24px;font:600 13px/1 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;height:36px;padding:0 16px;border-radius:10px;border:1px solid #7a756f;background:#2e2c29;color:#edeae5;cursor:pointer;transition:background 120ms cubic-bezier(.2,.8,.2,1)}
.vavis-splash .vavis-skip:hover{background:#38352f}
.vavis-splash .vavis-skip:focus-visible{outline:2px solid #ff8a47;outline-offset:2px}
`;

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
const hex = (h) => {
  const n = parseInt(h.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** Stav animace v čase t (s) – pevné časy zadání. */
function stateAt(t) {
  const drawL = ease.inOutCubic(seg(t, 0.05, 0.5));
  const drawR = ease.outQuart(seg(t, 0.55, 1.0));
  let glow = 0.8 + 0.6 * bell(t, 0.98, 0.07) + 0.3 * bell(t, 1.05, 0.1);
  if (t > 1.5) glow *= 1 + 0.05 * Math.sin((2 * Math.PI * (t - 1.5)) / 1.6);
  const rp = seg(t, 1.05, 1.65);
  const fill = ease.inOutSine(seg(t, 1.5, 2.35));
  return {
    drawL,
    drawR,
    headL: t < 0.05 ? 0 : t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.3),
    headR: t < 0.55 ? 0 : t < 1.0 ? 1 : Math.max(0, 1 - (t - 1.0) / 0.15),
    pulse: ease.inOutSine(seg(t, 0.62, 0.98)),
    pulseAmp: t > 0.6 && t < 1.05 ? Math.sin(Math.PI * seg(t, 0.6, 1.05)) : 0,
    flash: bell(t, 0.98, 0.06),
    glow,
    lift: ease.outCubic(seg(t, 1.05, 1.5)),
    ringR: ease.outCubic(rp) * 1.05,
    ringOp: rp > 0 && rp < 1 ? 0.5 * (1 - rp) : 0,
    exitQ: ease.inCubic(seg(t, 2.35, 2.6)),
    fill,
    track: seg(t, 1.4, 1.5),
    head: fill > 0 && fill < 1 ? 1 : 0,
    lineOp: 1 - seg(t, 2.35, 2.5),
    trackIntro: ease.outCubic(seg(t, 1.05, 1.6)),
    portal: ease.inOutSine(seg(t, 2.42, 2.8)),
    overlay: seg(t, 2.35, 3.0),
  };
}

export function playSplash(opts = {}) {
  const { freezeAt = null, parent = document.body, signal = null, onLive = null } = opts;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  // omezený pohyb: rovnou dashboard
  if (reduced && freezeAt == null) {
    onLive?.();
    return Promise.resolve();
  }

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
  const skipBtn = document.createElement('button');
  skipBtn.type = 'button';
  skipBtn.className = 'vavis-skip';
  skipBtn.textContent = 'Přeskočit';
  parent.appendChild(root);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  root.appendChild(renderer.domElement);
  root.appendChild(skipBtn);

  const COL = { a: hex(P.a), b: hex(P.b), text: hex(P.text), sub: hex(P.sub), dim: hex(P.dim), c0: hex(P.c0), c1: hex(P.c1), c2: hex(P.c2) };

  // ---------- rozměry: 1 px návrhu 1280 × 720 v rovině loga ----------
  const FOV = 30;
  const CAM_D = 6;
  const K = (2 * CAM_D * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / 720;
  const pxv = (x, y) => new THREE.Vector2((x - 640) * K, (360 - y) * K);
  const V_L = pxv(560, 200), V_B = pxv(640, 330), V_R = pxv(720, 200);
  const RING_C = pxv(640, 243);
  const LIFT = 26 * K;
  const WORD_Y = (360 - 394) * K;
  const SUB_Y = (360 - 448) * K;
  const LINE_Y = (360 - 494) * K;
  const LINE_W = 240 * K;
  const GROUND_Y = -2.2;
  const AIM_Y = RING_C.y;

  const LAYER = { transparent: true, depthTest: false, depthWrite: false };
  const ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
  const PREMUL = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
  const LIGHT_OUT = 'vec4 lightOut(vec3 rgb){ float a = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 1.0); return vec4(min(rgb, vec3(1.0)), a); }';
  const VERT_LOCAL = 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1280 / 720, 0.02, 80);
  camera.position.set(0, AIM_Y, CAM_D);

  // ---------- obloha s otvorem brány (portál odkryje dashboard) ----------
  const sky = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)),
    new THREE.ShaderMaterial({
      ...LAYER,
      blending: THREE.NoBlending,
      uniforms: {
        uRes: { value: new THREE.Vector2(1, 1) },
        uPortal: { value: 0 },
        uGlow: { value: 0 },
        uT0: { value: new THREE.Vector2() },
        uT1: { value: new THREE.Vector2() },
        uT2: { value: new THREE.Vector2() },
        uHalo: { value: new THREE.Vector2() },
        uC0: { value: COL.c0 },
        uC1: { value: COL.c1 },
        uC2: { value: COL.c2 },
        uA: { value: COL.a },
      },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: [
        'uniform vec2 uRes, uT0, uT1, uT2, uHalo; uniform float uPortal, uGlow; uniform vec3 uC0, uC1, uC2, uA;',
        'float edge(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return (d.x * (p.y - a.y) - d.y * (p.x - a.x)) / max(length(d), 1e-4); }',
        'void main(){',
        '  vec2 uv = gl_FragCoord.xy / uRes;',
        '  vec2 q = (uv - vec2(0.5, 0.62)) * vec2(uRes.x / uRes.y, 1.0);',
        '  float r = clamp(length(q) / 0.95, 0.0, 1.0);',
        '  vec3 col = r < 0.55 ? mix(uC0, uC1, r / 0.55) : mix(uC1, uC2, (r - 0.55) / 0.45);',
        '  vec2 h = (gl_FragCoord.xy - uHalo) / uRes.y;',
        '  col += uA * exp(-dot(h, h) / (2.0 * 0.11 * 0.11)) * 0.09 * uGlow;',
        '  float s = sign(edge(uT2, uT0, uT1));',
        '  float e = min(min(edge(gl_FragCoord.xy, uT0, uT1) * s, edge(gl_FragCoord.xy, uT1, uT2) * s), edge(gl_FragCoord.xy, uT2, uT0) * s);',
        '  float a = 1.0 - smoothstep(-1.5, 1.5, e) * uPortal;',
        '  gl_FragColor = vec4(max(col, 0.0) * a, a);',
        '}',
      ].join('\n'),
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 0;
  scene.add(sky);

  // ---------- trať: koleje a pražce, které rozsvítí progress ----------
  const trackGeo = new THREE.PlaneGeometry(1.4, 30);
  trackGeo.rotateX(-Math.PI / 2);
  const track = new THREE.Mesh(
    trackGeo,
    new THREE.ShaderMaterial({
      ...LAYER,
      ...ADD,
      uniforms: {
        uProg: { value: 0 },
        uIntro: { value: 0 },
        uHead: { value: 0 },
        uA: { value: COL.a },
        uBc: { value: COL.b },
        uDim: { value: COL.dim },
        uCam: { value: new THREE.Vector3() },
      },
      vertexShader: 'varying vec3 vW; varying float vX; void main(){ vX = position.x; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: [
        'uniform float uProg, uIntro, uHead; uniform vec3 uA, uBc, uDim, uCam; varying vec3 vW; varying float vX;',
        LIGHT_OUT,
        'float ln(float d, float w){ float aa = fwidth(d) + 1e-5; return 1.0 - smoothstep(w - aa, w + aa, d); }',
        'void main(){',
        '  float dist = length(vW - uCam);',
        '  float fog = exp(-max(dist - 5.0, 0.0) * 0.11);',
        '  float rails = ln(abs(abs(vX) - 0.34), 0.012);',
        '  float zz = (-2.0 - vW.z) / 0.55;',
        '  float idx = floor(zz);',
        '  float f = fract(zz);',
        '  float n = 28.0;',
        '  float sl = ln(abs(f - 0.5) * 0.55, 0.03) * (1.0 - step(0.56, abs(vX))) * step(0.0, zz) * step(idx, n - 1.0);',
        '  float lit = clamp(uProg * n - idx, 0.0, 1.0);',
        '  vec3 scol = mix(uA, uBc, clamp(idx / n, 0.0, 1.0));',
        '  float headZ = -2.0 - uProg * n * 0.55;',
        '  float bz = (vW.z - headZ) / 0.7;',
        '  float bump = exp(-bz * bz) * uHead;',
        '  vec3 rgb = rails * (uDim * 0.3 + uA * bump * 1.3) + sl * (uDim * 0.1 + scol * lit * 0.8);',
        '  gl_FragColor = lightOut(rgb * fog * uIntro);',
        '}',
      ].join('\n'),
    }),
  );
  track.position.set(0, GROUND_Y, -10);
  track.renderOrder = 1;
  track.frustumCulled = false;
  scene.add(track);

  // ---------- logo: kruh a V se třemi vrstvami hloubky ----------
  const logo = new THREE.Group();
  scene.add(logo);

  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 2.8),
    new THREE.ShaderMaterial({
      ...LAYER,
      ...ADD,
      uniforms: { uR: { value: 0 }, uOp: { value: 0 }, uA: { value: COL.a } },
      vertexShader: VERT_LOCAL,
      fragmentShader: [
        'uniform float uR, uOp; uniform vec3 uA; varying vec2 vP;',
        LIGHT_OUT,
        'void main(){',
        '  float d = abs(length(vP) - uR);',
        '  float line = exp(-d * d / (2.0 * 0.004 * 0.004)) * 0.55 + exp(-d * d / (2.0 * 0.03 * 0.03)) * 0.22;',
        '  gl_FragColor = lightOut(mix(uA, vec3(1.0), 0.3) * line * uOp);',
        '}',
      ].join('\n'),
    }),
  );
  ring.position.set(RING_C.x, RING_C.y, -0.01);
  ring.renderOrder = 2;
  ring.frustumCulled = false;
  logo.add(ring);

  const vGeo = new THREE.PlaneGeometry(2.2, 2.0);
  vGeo.translate(0, (V_L.y + V_B.y) / 2, 0);
  const vMat = (solid, shade) =>
    new THREE.ShaderMaterial({
      ...LAYER,
      ...(solid ? PREMUL : ADD),
      uniforms: {
        uL: { value: V_L },
        uB: { value: V_B },
        uR: { value: V_R },
        uDrawL: { value: 0 },
        uDrawR: { value: 0 },
        uGlow: { value: 0.8 },
        uPulse: { value: 0 },
        uPulseAmp: { value: 0 },
        uFlash: { value: 0 },
        uHeadL: { value: 0 },
        uHeadR: { value: 0 },
        uRadius: { value: 8 * K },
        uSolid: { value: solid ? 1 : 0 },
        uShade: { value: shade },
        uOp: { value: 1 },
        uA: { value: COL.a },
        uBc: { value: COL.b },
      },
      vertexShader: VERT_LOCAL,
      fragmentShader: [
        'uniform vec2 uL, uB, uR;',
        'uniform float uDrawL, uDrawR, uGlow, uPulse, uPulseAmp, uFlash, uHeadL, uHeadR, uRadius, uSolid, uShade, uOp;',
        'uniform vec3 uA, uBc; varying vec2 vP;',
        'float sd(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0); return length(pa - ba * h); }',
        'float g(float d, float s){ return exp(-d * d / (2.0 * s * s)); }',
        'void main(){',
        '  vec2 p = vP;',
        '  vec2 hl = mix(uL, uB, uDrawL);',
        '  vec2 hr = mix(uB, uR, uDrawR);',
        '  float dL = uDrawL > 0.0 ? sd(p, uL, hl) : 1e3;',
        '  float dR = uDrawR > 0.0 ? sd(p, uB, hr) : 1e3;',
        '  float d = min(dL, dR);',
        '  float aa = fwidth(d) + 1e-5;',
        '  float body = 1.0 - smoothstep(uRadius - aa, uRadius + aa, d);',
        '  vec2 ab = uR - uB;',
        '  float s = clamp(dot(p - uB, ab) / dot(ab, ab), 0.0, 1.0);',
        '  float behind = smoothstep(uPulse + 0.06, uPulse - 0.06, s);',
        '  vec3 colR = mix(uA, mix(uA, uBc, s), behind);',
        '  vec3 col = dL <= dR ? uA : colR;',
        '  if (uSolid > 0.5) { float m = body * uOp; gl_FragColor = vec4(col * uShade * m, m); return; }',
        '  float core = 1.0 - smoothstep(uRadius * 0.28 - aa, uRadius * 0.28 + aa, d);',
        '  vec3 rgb = col * body * 0.95 + vec3(0.9, 0.96, 1.0) * core * 0.45;',
        '  rgb += col * (g(d, 0.048) * 0.5 + g(d, 0.14) * 0.2) * uGlow;',
        '  float k = (s - uPulse) / 0.07;',
        '  rgb += mix(uBc, vec3(1.0), 0.4) * exp(-k * k) * uPulseAmp * g(dR, 0.045) * 1.4;',
        '  float rl = length(p - hl), rr = length(p - hr), rf = length(p - uR);',
        '  rgb += (uA * g(rl, 0.055) * 0.9 + vec3(1.0) * g(rl, 0.012)) * uHeadL;',
        '  rgb += (uA * g(rr, 0.055) * 0.9 + vec3(1.0) * g(rr, 0.012)) * uHeadR;',
        '  rgb += (mix(uBc, vec3(1.0), 0.3) * g(rf, 0.08) * 0.9 + vec3(1.0) * g(rf, 0.018)) * uFlash;',
        '  rgb *= uOp;',
        '  gl_FragColor = vec4(min(rgb, vec3(1.0)), clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 1.0));',
        '}',
      ].join('\n'),
    });
  const vLayers = [
    { mesh: new THREE.Mesh(vGeo, vMat(true, 0.22)), z: -0.12, order: 3 },
    { mesh: new THREE.Mesh(vGeo, vMat(true, 0.45)), z: -0.06, order: 4 },
    { mesh: new THREE.Mesh(vGeo, vMat(false, 1)), z: 0, order: 5 },
  ];
  vLayers.forEach((l) => {
    l.mesh.position.z = l.z;
    l.mesh.renderOrder = l.order;
    l.mesh.frustumCulled = false;
    logo.add(l.mesh);
  });

  // ---------- progress linka ----------
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(LINE_W + 0.3, 0.12),
    new THREE.ShaderMaterial({
      ...LAYER,
      ...ADD,
      uniforms: { uFill: { value: 0 }, uTrack: { value: 0 }, uHead: { value: 0 }, uOp: { value: 1 }, uW: { value: LINE_W }, uH: { value: 1.5 * K }, uA: { value: COL.a }, uBc: { value: COL.b } },
      vertexShader: VERT_LOCAL,
      fragmentShader: [
        'uniform float uFill, uTrack, uHead, uOp, uW, uH; uniform vec3 uA, uBc; varying vec2 vP;',
        LIGHT_OUT,
        'void main(){',
        '  float x = vP.x / uW + 0.5;',
        '  float dy = abs(vP.y);',
        '  float aa = fwidth(dy) + 1e-6;',
        '  float m = (1.0 - smoothstep(uH - aa, uH + aa, dy)) * step(0.0, x) * step(x, 1.0);',
        '  float fill = m * step(x, uFill);',
        '  vec3 rgb = vec3(0.16) * m * uTrack * (1.0 - fill) + mix(uA, uBc, x) * fill;',
        '  float r = length(vec2((x - uFill) * uW, vP.y));',
        '  rgb += (mix(uA, uBc, uFill) * exp(-r * r / (2.0 * 0.04 * 0.04)) * 0.8 + vec3(1.0) * exp(-r * r / (2.0 * 0.009 * 0.009))) * uHead;',
        '  gl_FragColor = lightOut(rgb * uOp);',
        '}',
      ].join('\n'),
    }),
  );
  line.position.set(0, LINE_Y, 0);
  line.renderOrder = 6;
  line.frustumCulled = false;
  scene.add(line);

  // ---------- písmo: VAVIS po písmenech (Nunito 900), podtitulek ----------
  const glyphMat = (tex, color) =>
    new THREE.ShaderMaterial({
      ...LAYER,
      ...PREMUL,
      uniforms: { uMap: { value: tex }, uColor: { value: color }, uOp: { value: 0 }, uBlur: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D uMap; uniform vec3 uColor; uniform float uOp, uBlur; varying vec2 vUv; void main(){ float a = texture2D(uMap, vUv, uBlur).a * uOp; gl_FragColor = vec4(uColor * a, a); }',
    });
  const makeTex = (text, size, weight, spacing) => {
    const S = 4;
    const font = weight + ' ' + size * S + 'px Nunito, "Segoe UI", system-ui, sans-serif';
    const c = document.createElement('canvas');
    let ctx = c.getContext('2d');
    ctx.font = font;
    if ('letterSpacing' in ctx) ctx.letterSpacing = spacing * S + 'px';
    const adv = ctx.measureText(text).width / S;
    c.width = Math.max(4, Math.ceil((adv + size * 0.6) * S));
    c.height = Math.ceil(size * 1.4 * S);
    ctx = c.getContext('2d');
    ctx.font = font;
    if ('letterSpacing' in ctx) ctx.letterSpacing = spacing * S + 'px';
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, size * 0.3 * S, size * 1.05 * S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return { tex, adv, w: c.width / S, h: c.height / S };
  };
  let letters = null;
  let sub = null;
  let disposed = false;
  const buildText = () => {
    if (disposed) return;
    const word = 'VAVIS'.split('').map((ch) => makeTex(ch, 64, 900, 0));
    const gap = 7;
    const total = word.reduce((s, g) => s + g.adv, 0) + gap * (word.length - 1);
    let cursor = -total / 2;
    letters = word.map((g) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(g.w * K, g.h * K), glyphMat(g.tex, COL.text));
      mesh.renderOrder = 7;
      mesh.frustumCulled = false;
      mesh.visible = false;
      const cx = (cursor + g.adv / 2) * K;
      cursor += g.adv + gap;
      scene.add(mesh);
      return { mesh, cx };
    });
    const sg = makeTex(SUBTITLE, 17, 700, 1.4);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(sg.w * K, sg.h * K), glyphMat(sg.tex, COL.sub));
    sm.renderOrder = 7;
    sm.frustumCulled = false;
    sm.visible = false;
    scene.add(sm);
    sub = { mesh: sm };
  };
  const fontsReady = document.fonts?.load
    ? Promise.race([Promise.all([document.fonts.load('900 64px Nunito'), document.fonts.load('700 17px Nunito')]), new Promise((r) => setTimeout(r, 700))])
    : Promise.resolve();
  fontsReady.then(buildText, buildText);

  const v3 = new THREE.Vector3();
  const buf = new THREE.Vector2();
  const project = (x, y, out) => {
    v3.set(x, y, 0).project(camera);
    out.set((v3.x * 0.5 + 0.5) * buf.x, (v3.y * 0.5 + 0.5) * buf.y);
  };

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(buf);
    sky.material.uniforms.uRes.value.copy(buf);
  }
  resize();
  window.addEventListener('resize', resize);

  function apply(t) {
    const s = stateAt(t);
    // kamera: natočení (yaw −0,3 rad), které se do 1,5 s srovná, pak průlet po trati bránou V
    const settle = ease.outCubic(seg(t, 0, 1.5));
    const fly = seg(t, 2.4, 2.95);
    const flyA = ease.inOutCubic(seg(t, 2.35, 2.7));
    const yaw = -0.3 * (1 - settle) * (1 - flyA);
    const pitch = 0.1 * (1 - settle);
    const dist = fly > 0 ? 5.9 * Math.pow(0.18 / 5.9, ease.inQuad(fly)) : CAM_D - 0.1 * seg(t, 0, 2.35);
    camera.position.set(dist * Math.sin(yaw) * Math.cos(pitch), AIM_Y + dist * Math.sin(pitch), dist * Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(0, AIM_Y, 0);
    camera.updateMatrixWorld();

    logo.position.y = -LIFT * (1 - s.lift);
    ring.material.uniforms.uR.value = s.ringR;
    ring.material.uniforms.uOp.value = s.ringOp;
    vLayers.forEach((l) => {
      const u = l.mesh.material.uniforms;
      u.uDrawL.value = s.drawL;
      u.uDrawR.value = s.drawR;
      u.uHeadL.value = s.headL;
      u.uHeadR.value = s.headR;
      u.uPulse.value = s.pulse;
      u.uPulseAmp.value = s.pulseAmp;
      u.uFlash.value = s.flash;
      u.uGlow.value = s.glow;
    });

    const lu = line.material.uniforms;
    lu.uFill.value = s.fill;
    lu.uTrack.value = s.track;
    lu.uHead.value = s.head;
    lu.uOp.value = s.lineOp;

    const tu = track.material.uniforms;
    tu.uProg.value = s.fill;
    tu.uIntro.value = s.trackIntro;
    tu.uHead.value = s.head;
    tu.uCam.value.copy(camera.position);
    track.position.x = -2.4 * (1 - ease.outCubic(seg(t, 1.05, 1.6)));

    if (letters) {
      letters.forEach((g, i) => {
        const st = 1.05 + 0.04 * i;
        const p = seg(t, st, st + 0.38);
        const e = ease.outExpo(p);
        const dir = i - 2;
        g.mesh.position.set(g.cx + dir * 0.02 * (1 - e) + dir * 0.28 * s.exitQ, WORD_Y - 0.08 * (1 - e), -1.4 * (1 - e) + (0.6 + 0.3 * Math.abs(dir)) * s.exitQ);
        const op = clamp01(p * 3) * (1 - s.exitQ);
        g.mesh.material.uniforms.uOp.value = op;
        g.mesh.material.uniforms.uBlur.value = (1 - e) * 2 + s.exitQ * 3;
        g.mesh.visible = op > 0.001;
      });
    }
    if (sub) {
      const p = seg(t, 1.17, 1.47);
      const op = p * (1 - seg(t, 2.35, 2.5));
      sub.mesh.position.set(0, SUB_Y - 0.035 * (1 - ease.outCubic(p)), 0);
      sub.mesh.material.uniforms.uOp.value = op;
      sub.mesh.material.uniforms.uBlur.value = (1 - p) * 3;
      sub.mesh.visible = op > 0.001;
    }

    const su = sky.material.uniforms;
    su.uPortal.value = s.portal;
    su.uGlow.value = s.glow * Math.max(s.drawL, 0.0001);
    const ly = logo.position.y;
    project(V_L.x, V_L.y + ly, su.uT0.value);
    project(V_R.x, V_R.y + ly, su.uT1.value);
    project(V_B.x, V_B.y + ly, su.uT2.value);
    project(RING_C.x, RING_C.y + ly, su.uHalo.value);

    const o = s.overlay;
    root.style.transform = `scale(${1 + 0.03 * ease.outCubic(o)})`;
    root.style.opacity = String(1 - o * o);
  }

  let raf = 0;
  let timer = 0;

  return new Promise((resolve) => {
    function finish() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey, true);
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
    // přeskočení klikem nebo klávesou (ne při kontrole snímku)
    function onKey(e) {
      if (e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      finish();
    }
    if (freezeAt == null) {
      root.addEventListener('click', (e) => {
        e.stopPropagation();
        finish();
      });
      window.addEventListener('keydown', onKey, true);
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
      apply(Math.max(0, t));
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
