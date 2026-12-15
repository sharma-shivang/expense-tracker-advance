/**
 * Liquid Glass — real WebGL refraction engine.
 *
 * A fixed, full-viewport WebGL canvas renders the ambient "coastal tide"
 * scene. Every glass surface in the DOM is mirrored by a lens pass drawn at
 * its exact screen rect: the fragment shader computes the rounded-rect SDF,
 * derives the bevel normal, bends the scene lookup through the bevel
 * (with a touch of liquid wobble + chromatic dispersion) and composites
 * specular rim light + tint. The glass panels themselves are nearly clear,
 * so what you see through them is genuinely displaced background, not blur.
 *
 * No CSS backdrop-filter / blur is used anywhere in the glass path.
 * Falls back to the CSS tint + rim + sheen material if WebGL is missing,
 * or if the user prefers reduced transparency.
 */

import { attachScrollMotionToFrame, stepScrollMotion } from "./scrollMotion";

const MAX_LENSES = 48;

const VERT_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const COMMON_SRC = `
precision highp float;

uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uScroll;
uniform vec2 uPointer;

uniform vec3 uBgA;
uniform vec3 uBgB;
uniform vec3 uAccent;
uniform vec3 uCaustic;
uniform vec3 uRim;
uniform float uDark;

uniform vec4 uOrb1;
uniform vec4 uOrb2;
uniform vec4 uOrb3;
uniform vec4 uOrb4;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    v += amp * vnoise(p);
    p = p * 2.03 + vec2(17.3, 9.1);
    amp *= 0.5;
  }
  return v;
}

float blobMask(vec2 q, vec2 c, float r) {
  vec2 d = (q - c) * vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  float m = smoothstep(r, r * 0.12, length(d));
  return m * m * (3.0 - 2.0 * m);
}

vec3 scene(vec2 frag) {
  vec2 q = frag / uRes;
  float t = uTime;
  float par = uScroll * 0.00022;

  // Base canvas gradient
  vec3 col = mix(uBgA, uBgB, smoothstep(-0.1, 1.1, q.y));

  // Slow drifting colour fields (theme orb palette)
  vec2 c1 = vec2(0.16 + 0.08 * sin(t * 0.10 + 0.4), 0.24 + 0.10 * cos(t * 0.08) - par);
  vec2 c2 = vec2(0.84 + 0.07 * cos(t * 0.09 + 1.2), 0.20 + 0.11 * sin(t * 0.07 + 0.6) - par * 1.25);
  vec2 c3 = vec2(0.22 + 0.10 * sin(t * 0.06 + 2.1), 0.88 + 0.08 * cos(t * 0.11) - par * 0.6);
  vec2 c4 = vec2(0.86 + 0.08 * cos(t * 0.08 + 0.9), 0.80 + 0.09 * sin(t * 0.06 + 1.7) - par * 0.9);

  col = mix(col, uOrb1.rgb, clamp(uOrb1.a * 1.35, 0.0, 1.0) * blobMask(q, c1, 0.62));
  col = mix(col, uOrb2.rgb, clamp(uOrb2.a * 1.35, 0.0, 1.0) * blobMask(q, c2, 0.60));
  col = mix(col, uOrb3.rgb, clamp(uOrb3.a * 1.35, 0.0, 1.0) * blobMask(q, c3, 0.64));
  col = mix(col, uOrb4.rgb, clamp(uOrb4.a * 1.35, 0.0, 1.0) * blobMask(q, c4, 0.58));

  // Liquid caustics: thin, crisp domain-warped filaments. The high frequency
  // detail is what makes refraction through the glass edges unmistakable.
  float warpA = fbm(q * vec2(2.2, 1.8) + vec2(t * 0.045, -t * 0.035) + par * 1.6);
  float n1 = fbm(q * vec2(6.0, 4.4) + warpA * 1.35 + vec2(-t * 0.022, t * 0.03));
  float thin = smoothstep(0.485, 0.515, n1) * (1.0 - smoothstep(0.515, 0.548, n1));

  float warpB = fbm(q * vec2(3.1, 2.5) - vec2(t * 0.03, -t * 0.024) + par * 2.1);
  float n2 = fbm(q * vec2(9.5, 7.2) + warpB * 1.8 + vec2(3.1, 1.7));
  float thin2 = smoothstep(0.497, 0.521, n2) * (1.0 - smoothstep(0.521, 0.552, n2));

  col += uCaustic * (thin * 0.15 + thin2 * 0.09);

  // Fine shimmering ripples
  float ripple = sin(q.y * 30.0 + warpA * 7.0 - t * 0.55);
  col += uCaustic * pow(max(ripple, 0.0), 10.0) * 0.03;

  // Faint fixed mesh — the glass bevel visibly bends these dots
  vec2 dp = mod(frag, 30.0) - 15.0;
  float dots = smoothstep(1.55, 0.0, length(dp));
  col += mix(uCaustic, uRim, 0.45) * dots * (uDark > 0.5 ? 0.05 : 0.04);

  // Pointer glow
  vec2 pg = uPointer / uRes;
  float glow = smoothstep(0.55, 0.0, length((q - pg) * vec2(uRes.x / max(uRes.y, 1.0), 1.0)));
  col += uAccent * glow * 0.055;

  // Vignette + grain
  vec2 vq = q - 0.5;
  col *= 1.0 - dot(vq, vq) * (uDark > 0.5 ? 0.85 : 0.42);
  col += (hash21(frag + fract(t) * 173.0) - 0.5) * 0.013;

  return col;
}
`;

const BG_FRAG_SRC = `
${COMMON_SRC}
void main() {
  vec2 frag = gl_FragCoord.xy / uDpr;
  gl_FragColor = vec4(scene(frag), 1.0);
}
`;

const LENS_FRAG_SRC = `
${COMMON_SRC}

uniform vec4 uLens;      // left, bottom, width, height in CSS px (GL origin)
uniform float uRadius;   // corner radius in CSS px
uniform float uStrength; // edge refraction strength in CSS px
uniform vec4 uLensTint;

float sdRBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 px = gl_FragCoord.xy / uDpr;
  vec2 hs = uLens.zw * 0.5;
  vec2 p = px - (uLens.xy + hs);

  float d = sdRBox(p, hs, uRadius);
  if (d > 0.0) discard;

  float depth = -d;
  float band = clamp(min(hs.x, hs.y) * 0.34, 8.0, 36.0);
  float bevel = 1.0 - smoothstep(0.0, band, depth);
  bevel = pow(bevel, 1.45);

  // Outward surface normal of the rounded-rect bevel
  float eps = 1.0;
  float dx = sdRBox(p + vec2(eps, 0.0), hs, uRadius) - sdRBox(p - vec2(eps, 0.0), hs, uRadius);
  float dy = sdRBox(p + vec2(0.0, eps), hs, uRadius) - sdRBox(p - vec2(0.0, eps), hs, uRadius);
  vec2 nrm = normalize(vec2(dx, dy) + 1e-5);

  // Liquid wobble: slow breathing plus slight response to scroll
  float wob = sin(p.x * 0.055 + uTime * 0.85) * cos(p.y * 0.045 - uTime * 0.7);
  float flow = wob * 0.5 + 0.9;

  // Refraction: pull the scene outward through the bevel + a whisper of
  // thick-glass magnification in the flat centre.
  vec2 disp = nrm * bevel * uStrength * flow;
  disp += p * 0.007;
  disp += nrm * bevel * wob * 2.2;

  vec3 refr = scene(px + disp);

  // Chromatic dispersion only along the bevel band
  if (bevel > 0.03) {
    vec3 cr = scene(px + disp * 1.045);
    vec3 cb = scene(px + disp * 0.955);
    refr.r = cr.r;
    refr.b = cb.b;
  }

  // Glass body tint (the DOM panel adds its own veil on top)
  refr = mix(refr, uLensTint.rgb, uLensTint.a);

  // Specular rim light on the top / left bevel, shadow on the underside
  vec3 ldir = normalize(vec3(-0.5, 0.8, 0.55));
  vec3 n3 = normalize(vec3(nrm, max(0.2, 1.0 - bevel)));
  float spec = pow(max(dot(n3, ldir), 0.0), 3.0) * bevel;
  refr += uRim * spec * 0.62;

  // Inner caustic glow + bottom thickness shadow
  refr += uAccent * bevel * bevel * 0.05;
  float under = max(dot(nrm, vec2(0.0, -1.0)), 0.0);
  refr *= 1.0 - bevel * under * 0.16;

  float aa = clamp(-d, 0.0, 1.0);
  gl_FragColor = vec4(refr, aa);
}
`;

type RGB = [number, number, number];
type RGBA = [number, number, number, number];

type Palette = {
  bgA: RGB;
  bgB: RGB;
  accent: RGB;
  caustic: RGB;
  rim: RGB;
  orb1: RGBA;
  orb2: RGBA;
  orb3: RGBA;
  orb4: RGBA;
  tint: RGBA;
  dark: boolean;
};

function mixPalette(a: Palette, b: Palette, t: number): Palette {
  const m3 = (x: RGB, y: RGB): RGB => [
    x[0] + (y[0] - x[0]) * t,
    x[1] + (y[1] - x[1]) * t,
    x[2] + (y[2] - x[2]) * t,
  ];
  const m4 = (x: RGBA, y: RGBA): RGBA => [
    x[0] + (y[0] - x[0]) * t,
    x[1] + (y[1] - x[1]) * t,
    x[2] + (y[2] - x[2]) * t,
    x[3] + (y[3] - x[3]) * t,
  ];
  return {
    bgA: m3(a.bgA, b.bgA),
    bgB: m3(a.bgB, b.bgB),
    accent: m3(a.accent, b.accent),
    caustic: m3(a.caustic, b.caustic),
    rim: m3(a.rim, b.rim),
    orb1: m4(a.orb1, b.orb1),
    orb2: m4(a.orb2, b.orb2),
    orb3: m4(a.orb3, b.orb3),
    orb4: m4(a.orb4, b.orb4),
    tint: m4(a.tint, b.tint),
    dark: t > 0.5 ? b.dark : a.dark,
  };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function hexToRgb(hex: string): RGB | null {
  const h = hex.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{3,8}$/.test(h)) return null;
  if (h.length === 3) {
    return [
      parseInt(h[0] + h[0], 16) / 255,
      parseInt(h[1] + h[1], 16) / 255,
      parseInt(h[2] + h[2], 16) / 255,
    ];
  }
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ];
}

function parseColor(input: string): RGBA | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (trimmed.startsWith("#")) {
    const rgb = hexToRgb(trimmed);
    return rgb ? [...rgb, 1] : null;
  }
  const m = trimmed.match(/rgba?\(([^)]+)\)/i);
  if (!m) return null;
  const parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
  return [
    clamp(parts[0] / 255, 0, 1),
    clamp(parts[1] / 255, 0, 1),
    clamp(parts[2] / 255, 0, 1),
    parts.length > 3 ? clamp(parts[3], 0, 1) : 1,
  ];
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  const get = (name: string) => cs.getPropertyValue(name).trim();

  const bg = parseColor(get("--bg")) ?? (dark ? [0.05, 0.094, 0.086, 1] : [0.914, 0.906, 0.874, 1]);
  const accentRgba = parseColor(get("--primary")) ?? [0.12, 0.43, 0.37, 1];
  const accent: RGB = [accentRgba[0], accentRgba[1], accentRgba[2]];
  const bgA: RGB = [bg[0], bg[1], bg[2]];
  const bgB = mixRgb(bgA, accent, dark ? 0.16 : 0.07);

  const orb = (name: string, fallback: RGBA): RGBA => parseColor(get(name)) ?? fallback;
  const orb1 = orb("--orb-1", dark ? [0.12, 0.43, 0.37, 0.42] : [0.59, 0.75, 0.65, 0.55]);
  const orb2 = orb("--orb-2", dark ? [0.15, 0.33, 0.38, 0.38] : [0.59, 0.75, 0.82, 0.5]);
  const orb3 = orb("--orb-3", dark ? [0.47, 0.35, 0.16, 0.32] : [0.91, 0.77, 0.6, 0.48]);
  const orb4 = orb("--orb-4", dark ? [0.43, 0.22, 0.26, 0.3] : [0.8, 0.63, 0.65, 0.42]);

  const causticBase: RGB = dark
    ? mixRgb(accent, [0.85, 1.0, 0.94], 0.5)
    : mixRgb([1.0, 0.985, 0.94], accent, 0.22);
  const causticScale = dark ? 1.15 : 0.5;
  const caustic: RGB = causticBase.map((c) => clamp(c * causticScale, 0, 1)) as RGB;
  const rim: RGB = dark ? [0.82, 1.0, 0.95] : [1.0, 1.0, 0.98];
  const tint: RGBA = dark ? [0.03, 0.075, 0.065, 0.1] : [1, 1, 1, 0.04];

  // Keep light orbs soft and dark orbs a touch richer while preserving hue
  const orbScale = dark ? 1.25 : 0.9;
  const scaleOrb = (o: RGBA): RGBA => [o[0], o[1], o[2], clamp(o[3] * orbScale, 0, 1)];

  return {
    bgA,
    bgB,
    accent,
    caustic,
    rim,
    orb1: scaleOrb(orb1),
    orb2: scaleOrb(orb2),
    orb3: scaleOrb(orb3),
    orb4: scaleOrb(orb4),
    tint,
    dark,
  };
}

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("[liquidGlass] shader compile failed:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function makeProgram(gl: WebGLRenderingContext, fragSrc: string): WebGLProgram | null {
  const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("[liquidGlass] program link failed:", gl.getProgramInfoLog(prog));
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

const UNIFORM_NAMES = [
  "uRes",
  "uDpr",
  "uTime",
  "uScroll",
  "uPointer",
  "uBgA",
  "uBgB",
  "uAccent",
  "uCaustic",
  "uRim",
  "uDark",
  "uOrb1",
  "uOrb2",
  "uOrb3",
  "uOrb4",
  "uLens",
  "uRadius",
  "uStrength",
  "uLensTint",
];

type Uni = Record<string, WebGLUniformLocation | null>;

function getUnis(gl: WebGLRenderingContext, prog: WebGLProgram): Uni {
  const out: Uni = {};
  for (const name of UNIFORM_NAMES) out[name] = gl.getUniformLocation(prog, name);
  return out;
}

function applyCommon(gl: WebGLRenderingContext, u: Uni, p: Palette, w: number, h: number, dpr: number, time: number, scroll: number, pointer: [number, number]) {
  gl.uniform2f(u.uRes, w, h);
  gl.uniform1f(u.uDpr, dpr);
  gl.uniform1f(u.uTime, time);
  gl.uniform1f(u.uScroll, scroll);
  gl.uniform2f(u.uPointer, pointer[0], pointer[1]);
  gl.uniform3f(u.uBgA, p.bgA[0], p.bgA[1], p.bgA[2]);
  gl.uniform3f(u.uBgB, p.bgB[0], p.bgB[1], p.bgB[2]);
  gl.uniform3f(u.uAccent, p.accent[0], p.accent[1], p.accent[2]);
  gl.uniform3f(u.uCaustic, p.caustic[0], p.caustic[1], p.caustic[2]);
  gl.uniform3f(u.uRim, p.rim[0], p.rim[1], p.rim[2]);
  gl.uniform1f(u.uDark, p.dark ? 1 : 0);
  gl.uniform4f(u.uOrb1, p.orb1[0], p.orb1[1], p.orb1[2], p.orb1[3]);
  gl.uniform4f(u.uOrb2, p.orb2[0], p.orb2[1], p.orb2[2], p.orb2[3]);
  gl.uniform4f(u.uOrb3, p.orb3[0], p.orb3[1], p.orb3[2], p.orb3[3]);
  gl.uniform4f(u.uOrb4, p.orb4[0], p.orb4[1], p.orb4[2], p.orb4[3]);
}

function prefers(query: string): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

const SELECTOR = [
  ".sidebar",
  ".mobile-header",
  ".bottom-nav",
  ".more-menu",
  ".modal",
  ".auth-card",
  ".card",
  ".stat-card",
  ".budget-card",
  ".rec-card",
  ".table-wrap",
  ".responsive-table tr",
  ".email-card",
].join(",");

type LensEntry = {
  radius: number;
  visible: boolean;
};

let started = false;

export function initLiquidGlass() {
  if (started) return;
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (prefers("(prefers-reduced-transparency: reduce)")) return;

  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGLRenderingContext | null = null;
  try {
    canvas = document.createElement("canvas");
    canvas.className = "liquid-canvas";
    canvas.setAttribute("aria-hidden", "true");
    const attrs: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    };
    gl =
      (canvas.getContext("webgl", attrs) as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl", attrs) as WebGLRenderingContext | null);
  } catch {
    gl = null;
  }

  if (!canvas || !gl) {
    canvas?.remove();
    return;
  }

  const glc = gl;
  const bgProg = makeProgram(glc, BG_FRAG_SRC);
  const lensProg = makeProgram(glc, LENS_FRAG_SRC);
  if (!bgProg || !lensProg) {
    glc.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
    return;
  }

  started = true;

  // Fullscreen triangle
  const buffer = glc.createBuffer();
  glc.bindBuffer(glc.ARRAY_BUFFER, buffer);
  glc.bufferData(glc.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), glc.STATIC_DRAW);

  const bindAttrib = (prog: WebGLProgram) => {
    const loc = glc.getAttribLocation(prog, "aPos");
    glc.enableVertexAttribArray(loc);
    glc.vertexAttribPointer(loc, 2, glc.FLOAT, false, 0, 0);
  };

  const bgU = getUnis(glc, bgProg);
  const lensU = getUnis(glc, lensProg);

  document.body.appendChild(canvas);
  document.documentElement.classList.add("lg-webgl");
  // Keep the DOM aurora off while WebGL paints the scene (avoid double paint).
  document.documentElement.classList.add("lg-scene");

  const reducedMotion = prefers("(prefers-reduced-motion: reduce)");
  const isMobile = window.innerWidth <= 768;
  let dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.6);
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let palette = readPalette();
  let themeFrom = palette;
  let themeTarget = palette;
  let themeT = 1;

  const tracked = new Map<HTMLElement, LensEntry>();
  const visibility = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const lens = tracked.get(entry.target as HTMLElement);
        if (lens) lens.visible = entry.isIntersecting;
      }
      if (reducedMotion) scheduleRender();
    },
    { rootMargin: "180px 0px" }
  );
  const pointerTarget: [number, number] = [vw * 0.7, vh * 0.3];
  const pointer: [number, number] = [vw * 0.7, vh * 0.3];

  function resize() {
    // Match the actual visible viewport (mobile browser toolbars resize this
    // dynamically) instead of CSS 100vh, which is the *largest* viewport.
    const vv = window.visualViewport;
    const viewW = vv ? vv.width : window.innerWidth;
    const viewH = vv ? vv.height : window.innerHeight;
    vw = viewW;
    vh = viewH;
    const isMobileNow = window.innerWidth <= 768;
    dpr = Math.min(window.devicePixelRatio || 1, isMobileNow ? 1.25 : 1.6);

    // CSS zoom on <html> (font scale) scales every CSS px, including the
    // canvas. Divide by the zoom factor so its on-screen box is exactly the
    // viewport in the same coordinate space as getBoundingClientRect(), while
    // the shader keeps mapping 1:1 to CSS pixels.
    const rootZoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    const zoom = rootZoom > 0 ? rootZoom : 1;
    canvas!.style.width = `${viewW / zoom}px`;
    canvas!.style.height = `${viewH / zoom}px`;
    canvas!.width = Math.max(1, Math.round(vw * dpr));
    canvas!.height = Math.max(1, Math.round(vh * dpr));
    glc.viewport(0, 0, canvas!.width, canvas!.height);
    if (reducedMotion) scheduleRender();
  }

  function refreshRadii() {
    tracked.forEach((entry, el) => {
      if (!el.isConnected) return;
      const cs = getComputedStyle(el);
      const r = parseFloat(cs.borderTopLeftRadius) || 0;
      entry.radius = r;
    });
  }

  function eligible(el: HTMLElement): boolean {
    const cs = getComputedStyle(el);
    if (cs.display === "none") return false;
    const bg = cs.backgroundColor;
    const image = cs.backgroundImage;
    if ((bg === "rgba(0, 0, 0, 0)" || bg === "transparent") && (image === "none" || !image)) {
      return false;
    }
    return true;
  }

  function candidate(el: HTMLElement, mobile: boolean): boolean {
    // Desktop tables are a single glass panel; individual rows only become
    // glass cards (and lenses) in the mobile card layout, and never when
    // nested inside an already-glass card.
    if (el.matches(".responsive-table tr")) {
      if (!mobile || el.closest(".card")) return false;
    }
    if (el.matches(".table-wrap") && el.closest(".card")) return false;
    return true;
  }

  function scan(recheckEligibility = false) {
    const mobile = window.matchMedia("(max-width: 768px)").matches;
    tracked.forEach((_, el) => {
      if (!el.isConnected || !candidate(el, mobile) || (recheckEligibility && !eligible(el))) {
        visibility.unobserve(el);
        tracked.delete(el);
      }
    });
    document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
      if (!el.isConnected || tracked.has(el)) return;
      if (!candidate(el, mobile) || !eligible(el)) return;
      const cs = getComputedStyle(el);
      const entry: LensEntry = { radius: parseFloat(cs.borderTopLeftRadius) || 0, visible: true };
      tracked.set(el, entry);
      visibility.observe(el);
    });
    if (reducedMotion) scheduleRender();
  }

  type DrawLens = { x: number; y: number; w: number; h: number; r: number };
  const lensList: DrawLens[] = [];

  function collectLenses(): DrawLens[] {
    lensList.length = 0;
    tracked.forEach((entry, el) => {
      if (!el.isConnected || !entry.visible) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      if (rect.bottom < -6 || rect.top > vh + 6 || rect.right < -6 || rect.left > vw + 6) return;
      const w = rect.width;
      const h = rect.height;
      const x = rect.left;
      const yGL = vh - rect.bottom; // GL origin bottom-left
      // Match the painted corner radius under CSS zoom (font scale) and the
      // subtle scroll-motion scale.
      const scale = el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1;
      lensList.push({ x, y: yGL, w, h, r: clamp(entry.radius * scale, 0, Math.min(w, h) / 2) });
    });
    // Draw biggest first so nested smaller surfaces sit on top
    lensList.sort((a, b) => b.w * b.h - a.w * a.h);
    if (lensList.length > MAX_LENSES) lensList.length = MAX_LENSES;
    return lensList;
  }

  const startTime = performance.now();
  let raf = 0;
  let pending = 0;
  let lastDraw = 0;

  function draw(now: number) {
    if (document.hidden) return;
    const dt = lastDraw ? Math.min(Math.max((now - lastDraw) / 1000, 0.001), 0.05) : 0.016;
    lastDraw = now;
    if (themeT < 1) {
      themeT = Math.min(1, themeT + dt / 0.62);
      const eased = themeT * themeT * (3 - 2 * themeT);
      palette = mixPalette(themeFrom, themeTarget, eased);
      if (themeT >= 1) palette = themeTarget;
    }
    const time = reducedMotion ? 0 : (now - startTime) / 1000;

    if (!reducedMotion) {
      pointer[0] += (pointerTarget[0] - pointer[0]) * 0.1;
      pointer[1] += (pointerTarget[1] - pointer[1]) * 0.1;
    }

    const scroll = window.scrollY || 0;

    glc.disable(glc.SCISSOR_TEST);
    glc.disable(glc.BLEND);
    glc.useProgram(bgProg!);
    bindAttrib(bgProg!);
    applyCommon(glc, bgU, palette, vw, vh, dpr, time, scroll, pointer);
    glc.drawArrays(glc.TRIANGLES, 0, 3);

    const lenses = collectLenses();
    if (lenses.length > 0) {
      glc.useProgram(lensProg!);
      bindAttrib(lensProg!);
      applyCommon(glc, lensU, palette, vw, vh, dpr, time, scroll, pointer);

      glc.enable(glc.SCISSOR_TEST);
      glc.enable(glc.BLEND);
      glc.blendFunc(glc.SRC_ALPHA, glc.ONE_MINUS_SRC_ALPHA);

      glc.uniform4f(lensU.uLensTint, palette.tint[0], palette.tint[1], palette.tint[2], palette.tint[3]);

      for (const lens of lenses) {
        const sx = Math.max(0, Math.floor(lens.x * dpr) - 2);
        const sy = Math.max(0, Math.floor(lens.y * dpr) - 2);
        const sw = Math.min(canvas!.width - sx, Math.ceil(lens.w * dpr) + 4);
        const sh = Math.min(canvas!.height - sy, Math.ceil(lens.h * dpr) + 4);
        if (sw <= 0 || sh <= 0) continue;

        const minSide = Math.min(lens.w, lens.h);
        const strength = clamp(minSide * 0.22, 12, 44);

        glc.scissor(sx, sy, sw, sh);
        glc.uniform4f(lensU.uLens, lens.x, lens.y, lens.w, lens.h);
        glc.uniform1f(lensU.uRadius, lens.r);
        glc.uniform1f(lensU.uStrength, strength);
        glc.drawArrays(glc.TRIANGLES, 0, 3);
      }
      glc.disable(glc.SCISSOR_TEST);
      glc.disable(glc.BLEND);
    }
  }

  function loop(now: number) {
    raf = 0;
    if (document.hidden) return;
    // Update scroll-spring transforms first so the lens rects below are read
    // from the exact same frame that the DOM cards are painted in.
    stepScrollMotion(now);
    draw(now);
    raf = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (raf || reducedMotion) return;
    raf = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function scheduleRender() {
    if (pending) return;
    pending = requestAnimationFrame((now) => {
      pending = 0;
      draw(now);
    });
  }

  // ---- Events ----
  let resizeScanTimer = 0;
  const onResize = () => {
    resize();
    // Lay out/eligibility changes across the mobile breakpoint (e.g. rows
    // gaining or losing their glass card material) need a fresh scan.
    if (resizeScanTimer) clearTimeout(resizeScanTimer);
    resizeScanTimer = window.setTimeout(() => {
      resizeScanTimer = 0;
      refreshRadii();
      scan(true);
    }, 140);
  };
  window.addEventListener("resize", onResize, { passive: true });
  window.visualViewport?.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("scroll", () => {
    if (reducedMotion) scheduleRender();
  }, { passive: true });

  const onPointer = (e: PointerEvent) => {
    pointerTarget[0] = e.clientX;
    pointerTarget[1] = vh - e.clientY;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopLoop();
    else {
      palette = readPalette();
      themeTarget = palette;
      themeT = 1;
      if (reducedMotion) scheduleRender();
      else startLoop();
    }
  });

  // Theme switches — ease the shader palette across ~0.6s instead of snapping.
  const themeObserver = new MutationObserver(() => {
    const next = readPalette();
    if (reducedMotion) {
      palette = next;
      themeTarget = next;
      themeT = 1;
      scheduleRender();
      return;
    }
    themeFrom = palette;
    themeTarget = next;
    themeT = 0;
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // Font scale changes CSS zoom on <html>; remeasure the viewport right away
  // so the canvas box doesn't stretch away from the DOM cards.
  const scaleObserver = new MutationObserver(() => {
    onResize();
  });
  scaleObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-font-scale"],
  });

  // DOM changes (modals, route swaps, menus)
  let scanTimer = 0;
  const mutationObserver = new MutationObserver(() => {
    if (scanTimer) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = 0;
      scan();
    }, 120);
  });
  mutationObserver.observe(document.body, { childList: true, subtree: true });

  // Context loss safety
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    stopLoop();
    document.documentElement.classList.remove("lg-webgl", "lg-scene");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    document.documentElement.classList.add("lg-webgl", "lg-scene");
    palette = readPalette();
    themeTarget = palette;
    themeT = 1;
    resize();
    if (!reducedMotion) startLoop();
  });

  resize();
  scan();
  refreshRadii();
  draw(performance.now());
  if (!reducedMotion) {
    attachScrollMotionToFrame();
    startLoop();
  }
}
