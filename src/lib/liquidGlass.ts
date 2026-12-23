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

import {
  attachScrollMotionToFrame,
  isScrollMotionActive,
  stepScrollMotion,
} from "./scrollMotion";
import {
  getDollarSpinState,
  initDollarSpin,
  isDollarSpinActive,
  subscribeDollarSpin,
  type DollarSpinState,
} from "./dollarSpin";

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

uniform float uSpin;
uniform float uLoading;
uniform sampler2D uDollarTex;
uniform sampler2D uDoodleTex;
uniform float uDoodleOn;

const float DOODLE_TILE = 440.0;

// Hand-drawn doodle wallpaper sampled from the live DoodleBackground SVG.
// Drawn before the dollar so the coin sits above the doodles.
vec3 drawDoodle(vec3 base, vec2 frag) {
  if (uDoodleOn < 0.5) return base;
  vec4 d = texture2D(uDoodleTex, frag / DOODLE_TILE);
  return base * (1.0 - d.a) + d.rgb;
}

// The 3D dollar is rendered once per frame into a small off-screen FBO (see
// DOLLAR_FRAG_SRC below) and sampled here, so the per-pixel refraction/scene
// work stays a single cheap texture lookup.
vec3 drawDollar(vec3 base, vec2 frag) {
  vec2 center = vec2(0.5 * uRes.x, 0.5 * uRes.y);
  float size = min(uRes.y * 0.145, uRes.x * 0.26);
  vec2 p = (frag - center) / size;

  // Soft green halo behind the coin.
  float halo = smoothstep(1.15, 0.10, length(p * vec2(0.82, 0.95)));
  vec3 glowCol = mix(vec3(0.07, 0.62, 0.38), vec3(0.38, 0.95, 0.66), 0.5 + 0.5 * sin(uSpin * 0.5));
  base += glowCol * halo * halo * (0.05 + 0.07 * uLoading);

  if (abs(p.x) > 0.95 || abs(p.y) > 0.88) return base;

  vec2 uv = p * 0.5 + 0.5;
  vec4 icon = texture2D(uDollarTex, uv);
  float a = clamp(icon.a, 0.0, 1.0) * 0.88;
  base = base * (1.0 - a) + icon.rgb * 0.88;
  return base;
}

vec3 scene(vec2 frag) {
  vec2 q = frag / uRes;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 a = vec2(aspect, 1.0);

  vec3 col = mix(uBgA, uBgB, smoothstep(0.0, 1.0, q.y));

  // Cheap soft colour washes — no noise / fbm loops.
  float par = uScroll * 0.00008;
  vec2 c1 = vec2(0.16, 0.24 - par);
  vec2 c2 = vec2(0.86, 0.20 - par * 1.2);
  vec2 c3 = vec2(0.22, 0.86 - par * 0.6);
  vec2 c4 = vec2(0.84, 0.82 - par * 0.9);

  col = mix(col, uOrb1.rgb, clamp(uOrb1.a * 1.2, 0.0, 1.0) * smoothstep(0.56, 0.0, length((q - c1) * a)));
  col = mix(col, uOrb2.rgb, clamp(uOrb2.a * 1.2, 0.0, 1.0) * smoothstep(0.55, 0.0, length((q - c2) * a)));
  col = mix(col, uOrb3.rgb, clamp(uOrb3.a * 1.2, 0.0, 1.0) * smoothstep(0.58, 0.0, length((q - c3) * a)));
  col = mix(col, uOrb4.rgb, clamp(uOrb4.a * 1.2, 0.0, 1.0) * smoothstep(0.54, 0.0, length((q - c4) * a)));

  col = drawDoodle(col, frag);

  vec2 pg = uPointer / uRes;
  float glow = smoothstep(0.5, 0.0, length((q - pg) * a));
  col += uAccent * glow * 0.045;

  col = drawDollar(col, frag);

  vec2 vq = q - 0.5;
  col *= 1.0 - dot(vq, vq) * (uDark > 0.5 ? 0.78 : 0.3);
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

// Renders the spinning extruded green dollar into an off-screen RGBA texture.
// The glyph is a signed-distance field; the fragment shader sphere-traces the
// extruded shape under a pure Y-axis rotation and shades it like an emerald
// metal coin (front/back faces + lit side walls, no banding).
const DOLLAR_FRAG_SRC = `
precision highp float;

uniform sampler2D uDollarSdf;
uniform vec2 uIconRes;
uniform float uSpin;
uniform float uLoading;

const float SDF_RANGE = 0.3125;
const float THICK = 0.085;

float sdf2(vec2 p) {
  // Negative inside the glyph, positive outside.
  if (p.x < -0.99 || p.x > 0.99 || p.y < -0.99 || p.y > 0.99) return SDF_RANGE;
  float v = texture2D(uDollarSdf, p * 0.5 + 0.5).r;
  return (0.5 - v) * 2.0 * SDF_RANGE;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uIconRes) / (0.5 * uIconRes.y);
  if (abs(p.x) > 0.92 || abs(p.y) > 0.84) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float ca = cos(uSpin);
  float sa = sin(uSpin);

  float wz = 0.92;
  float bestSdf = 10.0;
  float bestWz = 0.0;
  vec3 hitLocal = vec3(0.0);
  bool hit = false;

  for (int i = 0; i < 64; i++) {
    float lx = p.x * ca - wz * sa;
    float lz = p.x * sa + wz * ca;
    float d2 = sdf2(vec2(lx, p.y));
    float d = max(d2, abs(lz) - THICK);
    if (d < bestSdf) {
      bestSdf = d;
      bestWz = wz;
    }
    if (d < 0.0015) {
      hit = true;
      hitLocal = vec3(lx, p.y, lz);
      break;
    }
    wz -= max(d * 0.8, 0.004);
    if (wz < -0.92) break;
  }

  if (bestSdf > 0.007) {
    gl_FragColor = vec4(0.0);
    return;
  }

  if (!hit) {
    hitLocal = vec3(p.x * ca - bestWz * sa, p.y, p.x * sa + bestWz * ca);
  }

  float alpha = smoothstep(0.007, 0.0015, bestSdf);

  // Surface normal: 2D SDF gradient on the extruded walls, +/-Z on the faces,
  // blended across the rim so the edge catches a soft bevel highlight.
  float eps = 0.014;
  vec2 g = vec2(
    sdf2(hitLocal.xy + vec2(eps, 0.0)) - sdf2(hitLocal.xy - vec2(eps, 0.0)),
    sdf2(hitLocal.xy + vec2(0.0, eps)) - sdf2(hitLocal.xy - vec2(0.0, eps))
  );
  float glen = length(g);
  vec2 gxy = glen > 1e-5 ? g / glen : vec2(0.0);

  float faceDist = abs(hitLocal.z) - THICK;
  float faceMix = smoothstep(-0.018, 0.002, faceDist);
  vec3 nFace = vec3(0.0, 0.0, hitLocal.z >= 0.0 ? 1.0 : -1.0);
  vec3 nSide = vec3(gxy, 0.0);
  vec3 nLocal = normalize(mix(nSide, nFace, faceMix) + vec3(0.0, 0.0, 1e-4));
  vec3 n = normalize(vec3(
    nLocal.x * ca + nLocal.z * sa,
    nLocal.y,
    -nLocal.x * sa + nLocal.z * ca
  ));

  vec3 L = normalize(vec3(-0.45, 0.68, 0.58));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);

  float diff = max(dot(n, L), 0.0);
  float spec = pow(max(dot(n, H), 0.0), 42.0);
  float specSoft = pow(max(dot(n, H), 0.0), 9.0);
  float fres = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.6);

  // Face: brushed emerald with a top-lit vertical ramp and a diagonal sheen.
  float y = clamp(hitLocal.y * 1.3 + 0.5, 0.0, 1.0);
  vec3 deep = vec3(0.014, 0.21, 0.115);
  vec3 mid = vec3(0.04, 0.55, 0.30);
  vec3 bright = vec3(0.30, 0.93, 0.58);
  vec3 mint = vec3(0.84, 1.0, 0.90);

  vec3 faceCol = mix(deep, mid, smoothstep(0.04, 0.62, y));
  faceCol = mix(faceCol, bright, smoothstep(0.42, 1.0, y) * 0.82);
  float band = smoothstep(0.20, 0.0, abs(hitLocal.y * 0.95 + hitLocal.x * 0.55 - 0.06));
  faceCol = mix(faceCol, mint, band * 0.30);
  faceCol *= 0.72 + 0.36 * diff;

  // Side walls: darker green metal, strongly directional.
  vec3 sideCol = mix(vec3(0.008, 0.10, 0.06), vec3(0.065, 0.44, 0.25), 0.30 + 0.70 * diff);
  sideCol *= 0.78 + 0.32 * smoothstep(-0.45, 0.45, hitLocal.y + gxy.x * 0.18);
  sideCol += vec3(0.25, 0.85, 0.55) * pow(max(dot(n, H), 0.0), 16.0) * 0.32;

  vec3 col = mix(sideCol, faceCol, faceMix);
  col += vec3(0.80, 1.0, 0.90) * spec * (0.55 + 0.45 * faceMix);
  col += vec3(0.28, 0.88, 0.60) * specSoft * 0.15;
  col += vec3(0.16, 0.78, 0.50) * fres * 0.34;
  col += vec3(0.18, 0.85, 0.52) * uLoading * 0.12 * faceMix;

  col = clamp(col, 0.0, 1.2);
  // Premultiplied so linear filtering in the scene pass leaves no dark fringe.
  gl_FragColor = vec4(col * alpha, alpha);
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
  // The app is dark-only.
  const dark = true;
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
  "uSpin",
  "uLoading",
  "uDollarTex",
  "uDoodleTex",
  "uDoodleOn",
  "uLens",
  "uRadius",
  "uStrength",
  "uLensTint",
];

type Uni = Record<string, WebGLUniformLocation | null>;

function getUnis(gl: WebGLRenderingContext, prog: WebGLProgram, names: string[] = UNIFORM_NAMES): Uni {
  const out: Uni = {};
  for (const name of names) out[name] = gl.getUniformLocation(prog, name);
  return out;
}

function applyCommon(gl: WebGLRenderingContext, u: Uni, p: Palette, w: number, h: number, dpr: number, time: number, scroll: number, pointer: [number, number], spin: DollarSpinState, doodleOn: boolean) {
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
  gl.uniform1f(u.uSpin, spin.angle);
  gl.uniform1f(u.uLoading, spin.loading ? 1 : 0);
  gl.uniform1i(u.uDollarTex, 0);
  gl.uniform1i(u.uDoodleTex, 2);
  gl.uniform1f(u.uDoodleOn, doodleOn ? 1 : 0);
}

const DOLLAR_FBO_SIZE = 512;

function createDollarSdfTexture(gl: WebGLRenderingContext): WebGLTexture | null {
  const N = 256;
  const SRC = 384;
  const src = document.createElement("canvas");
  src.width = SRC;
  src.height = SRC;
  const sctx = src.getContext("2d", { willReadFrequently: true });
  if (!sctx) return null;
  sctx.clearRect(0, 0, SRC, SRC);
  sctx.fillStyle = "#ffffff";
  sctx.textAlign = "center";
  sctx.textBaseline = "middle";
  sctx.font = '900 300px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  sctx.fillText("$", SRC / 2, SRC / 2 + 6);

  const srcData = sctx.getImageData(0, 0, SRC, SRC).data;
  let minX = SRC, minY = SRC, maxX = -1, maxY = -1;
  for (let y = 0; y < SRC; y++) {
    for (let x = 0; x < SRC; x++) {
      if (srcData[(y * SRC + x) * 4 + 3] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const scale = 196 / Math.max(bw, bh);
  const dw = bw * scale;
  const dh = bh * scale;

  const target = document.createElement("canvas");
  target.width = N;
  target.height = N;
  const tctx = target.getContext("2d", { willReadFrequently: true });
  if (!tctx) return null;
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = "high";
  tctx.drawImage(src, minX, minY, bw, bh, (N - dw) / 2, (N - dh) / 2, dw, dh);

  const alpha = tctx.getImageData(0, 0, N, N).data;
  const inside = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) inside[i] = alpha[i * 4 + 3] > 110 ? 1 : 0;

  // Inner/outer edge pixels around the glyph outline; exact Euclidean
  // distance transforms give a smooth field for ray marching + normals.
  const innerSeed = new Uint8Array(N * N);
  const outerSeed = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (inside[i]) {
        if (
          x === 0 || y === 0 || x === N - 1 || y === N - 1 ||
          !inside[i - 1] || !inside[i + 1] || !inside[i - N] || !inside[i + N]
        ) {
          innerSeed[i] = 1;
        }
      } else if (
        (x > 0 && inside[i - 1]) || (x < N - 1 && inside[i + 1]) ||
        (y > 0 && inside[i - N]) || (y < N - 1 && inside[i + N])
      ) {
        outerSeed[i] = 1;
      }
    }
  }

  function edt1d(f: Float32Array, d: Float32Array, v: Int32Array, z: Float32Array) {
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < N; q++) {
      let s = 0;
      for (;;) {
        const p = v[k];
        s = (f[q] + q * q - (f[p] + p * p)) / (2 * (q - p));
        if (s <= z[k] && k > 0) k--;
        else break;
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < N; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      const diff = q - p;
      d[q] = diff * diff + f[p];
    }
  }

  function edt2d(seed: Uint8Array): Float32Array {
    const INF = 1e12;
    const grid = new Float32Array(N * N);
    const tmp = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) grid[i] = seed[i] ? 0 : INF;
    const f = new Float32Array(N);
    const d = new Float32Array(N);
    const v = new Int32Array(N);
    const z = new Float32Array(N + 1);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) f[x] = grid[y * N + x];
      edt1d(f, d, v, z);
      for (let x = 0; x < N; x++) tmp[y * N + x] = d[x];
    }
    for (let x = 0; x < N; x++) {
      for (let y = 0; y < N; y++) f[y] = tmp[y * N + x];
      edt1d(f, d, v, z);
      for (let y = 0; y < N; y++) grid[y * N + x] = d[y];
    }
    return grid;
  }

  const distToOuter = edt2d(outerSeed);
  const distToInner = edt2d(innerSeed);

  const MAX_DIST = 40;
  const out = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const here = inside[i] === 1;
      const sq = here ? distToOuter[i] : distToInner[i];
      let dist = sq < 1e8 ? Math.sqrt(sq) : MAX_DIST;
      if (dist > MAX_DIST) dist = MAX_DIST;
      const sd = here ? dist : -dist;
      const enc = Math.round(255 * clamp(0.5 + sd / (MAX_DIST * 2), 0, 1));
      // Flip rows so texture V increases upward (matches icon local +Y).
      const row = N - 1 - y;
      const idx = (row * N + x) * 4;
      out[idx] = enc;
      out[idx + 1] = enc;
      out[idx + 2] = enc;
      out[idx + 3] = 255;
    }
  }

  const tex = gl.createTexture();
  if (!tex) return null;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function prefers(query: string): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

// Only viewport-pinned chrome is mirrored by the WebGL lens. Anything that
// scrolls (cards, tables, sidebar, mobile header) paints its glass material
// directly in the DOM, so the reflection can never drift away from it while
// the page scrolls.
const SELECTOR = [
  ".bottom-nav",
  ".more-menu",
  ".modal",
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
  const dollarProg = makeProgram(glc, DOLLAR_FRAG_SRC);
  if (!bgProg || !lensProg || !dollarProg) {
    glc.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
    return;
  }
  const dollarSdfTex = createDollarSdfTexture(glc);
  if (!dollarSdfTex) {
    glc.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
    return;
  }
  const dollarFbo = glc.createFramebuffer();
  const dollarTex = glc.createTexture();
  if (!dollarFbo || !dollarTex) {
    glc.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
    return;
  }
  glc.activeTexture(glc.TEXTURE0);
  glc.bindTexture(glc.TEXTURE_2D, dollarTex);
  glc.texParameteri(glc.TEXTURE_2D, glc.TEXTURE_MIN_FILTER, glc.LINEAR);
  glc.texParameteri(glc.TEXTURE_2D, glc.TEXTURE_MAG_FILTER, glc.LINEAR);
  glc.texParameteri(glc.TEXTURE_2D, glc.TEXTURE_WRAP_S, glc.CLAMP_TO_EDGE);
  glc.texParameteri(glc.TEXTURE_2D, glc.TEXTURE_WRAP_T, glc.CLAMP_TO_EDGE);
  glc.texImage2D(
    glc.TEXTURE_2D, 0, glc.RGBA, DOLLAR_FBO_SIZE, DOLLAR_FBO_SIZE, 0,
    glc.RGBA, glc.UNSIGNED_BYTE, null
  );
  glc.bindFramebuffer(glc.FRAMEBUFFER, dollarFbo);
  glc.framebufferTexture2D(
    glc.FRAMEBUFFER, glc.COLOR_ATTACHMENT0, glc.TEXTURE_2D, dollarTex, 0
  );
  const fboStatus = glc.checkFramebufferStatus(glc.FRAMEBUFFER);
  glc.bindFramebuffer(glc.FRAMEBUFFER, null);
  glc.bindTexture(glc.TEXTURE_2D, null);
  if (fboStatus !== glc.FRAMEBUFFER_COMPLETE) {
    glc.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
    return;
  }
  initDollarSpin();

  // Doodle wallpaper texture (rendered from the live SVG tile, sampled before
  // the dollar in the scene shader). Until the texture is ready the DOM
  // DoodleBackground stays visible as a fallback.
  const DOODLE_TEX_SIZE = 1024;
  const doodleTex = glc.createTexture();
  let doodleReady = false;
  let doodleLoadId = 0;

  function paintDoodleTexture() {
    if (!doodleTex) return;
    const svg = document.querySelector<SVGSVGElement>(".doodle-bg svg");
    if (!svg) return;
    const loadId = ++doodleLoadId;
    const cs = getComputedStyle(document.documentElement);
    const read = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    const ink = read("--doodle-jade", "rgba(31, 111, 95, 0.3)");
    const cool = read("--doodle-cool", "rgba(63, 111, 143, 0.24)");
    const brass = read("--doodle-brass", "rgba(183, 121, 47, 0.3)");
    const wash = read("--doodle-wash", "rgba(47, 143, 120, 0.1)");

    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(DOODLE_TEX_SIZE));
    clone.setAttribute("height", String(DOODLE_TEX_SIZE));
    clone.setAttribute("viewBox", "0 0 440 440");
    const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
    style.textContent =
      `.doodle-ink,.doodle-cool,.doodle-brass{fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}` +
      `.doodle-ink{stroke:${ink}}.doodle-cool{stroke:${cool};stroke-width:1.9}` +
      `.doodle-brass{stroke:${brass};stroke-width:1.9}` +
      `.doodle-wash{fill:${wash};stroke:none}`;
    clone.insertBefore(style, clone.firstChild);

    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      if (loadId !== doodleLoadId) return;
      const tile = document.createElement("canvas");
      tile.width = DOODLE_TEX_SIZE;
      tile.height = DOODLE_TEX_SIZE;
      const ctx = tile.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, DOODLE_TEX_SIZE, DOODLE_TEX_SIZE);
      ctx.drawImage(img, 0, 0, DOODLE_TEX_SIZE, DOODLE_TEX_SIZE);

      glc.activeTexture(glc.TEXTURE2);
      glc.bindTexture(glc.TEXTURE_2D, doodleTex);
      glc.pixelStorei(glc.UNPACK_FLIP_Y_WEBGL, true);
      glc.pixelStorei(glc.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      glc.texImage2D(
        glc.TEXTURE_2D, 0, glc.RGBA, glc.RGBA, glc.UNSIGNED_BYTE, tile
      );
      glc.texParameteri(glc.TEXTURE_2D, glc.TEXTURE_MIN_FILTER, glc.LINEAR_MIPMAP_LINEAR);
      glc.texParameteri(glc.TEXTURE_2D, glc.TEXTURE_MAG_FILTER, glc.LINEAR);
      glc.texParameteri(glc.TEXTURE_2D, glc.TEXTURE_WRAP_S, glc.REPEAT);
      glc.texParameteri(glc.TEXTURE_2D, glc.TEXTURE_WRAP_T, glc.REPEAT);
      glc.generateMipmap(glc.TEXTURE_2D);
      glc.pixelStorei(glc.UNPACK_FLIP_Y_WEBGL, false);
      glc.pixelStorei(glc.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      glc.activeTexture(glc.TEXTURE0);
      glc.bindTexture(glc.TEXTURE_2D, dollarTex);

      doodleReady = true;
      document.documentElement.classList.add("lg-doodle-gl");
      requestRender();
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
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
  const dollarU = getUnis(glc, dollarProg, ["uDollarSdf", "uIconRes", "uSpin", "uLoading"]);

  let lastDollarAngle = NaN;
  let lastDollarLoading: boolean | null = null;
  function renderDollarIcon(spin: DollarSpinState) {
    if (spin.angle === lastDollarAngle && spin.loading === lastDollarLoading) return;
    lastDollarAngle = spin.angle;
    lastDollarLoading = spin.loading;

    glc.bindFramebuffer(glc.FRAMEBUFFER, dollarFbo!);
    glc.viewport(0, 0, DOLLAR_FBO_SIZE, DOLLAR_FBO_SIZE);
    glc.disable(glc.SCISSOR_TEST);
    glc.disable(glc.BLEND);
    glc.clearColor(0, 0, 0, 0);
    glc.clear(glc.COLOR_BUFFER_BIT);
    glc.useProgram(dollarProg!);
    bindAttrib(dollarProg!);
    glc.activeTexture(glc.TEXTURE1);
    glc.bindTexture(glc.TEXTURE_2D, dollarSdfTex!);
    glc.uniform1i(dollarU.uDollarSdf, 1);
    glc.uniform2f(dollarU.uIconRes, DOLLAR_FBO_SIZE, DOLLAR_FBO_SIZE);
    glc.uniform1f(dollarU.uSpin, spin.angle);
    glc.uniform1f(dollarU.uLoading, spin.loading ? 1 : 0);
    glc.drawArrays(glc.TRIANGLES, 0, 3);

    glc.bindFramebuffer(glc.FRAMEBUFFER, null);
    glc.viewport(0, 0, canvas!.width, canvas!.height);
    glc.activeTexture(glc.TEXTURE0);
    glc.bindTexture(glc.TEXTURE_2D, dollarTex!);
  }

  document.body.appendChild(canvas);
  document.documentElement.classList.add("lg-webgl");
  // Keep the DOM aurora off while WebGL paints the scene (avoid double paint).
  document.documentElement.classList.add("lg-scene");
  paintDoodleTexture();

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
      requestRender();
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
    requestRender();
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

  function candidate(el: HTMLElement): boolean {
    // Scrolling table rows must never become WebGL lenses.
    if (el.matches(".responsive-table tr")) return false;
    return true;
  }

  function scan(recheckEligibility = false) {
    tracked.forEach((_, el) => {
      if (!el.isConnected || !candidate(el) || (recheckEligibility && !eligible(el))) {
        visibility.unobserve(el);
        tracked.delete(el);
      }
    });
    document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
      if (!el.isConnected || tracked.has(el)) return;
      if (!candidate(el) || !eligible(el)) return;
      const cs = getComputedStyle(el);
      const entry: LensEntry = { radius: parseFloat(cs.borderTopLeftRadius) || 0, visible: true };
      tracked.set(el, entry);
      visibility.observe(el);
    });
    requestRender();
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
    const spin = getDollarSpinState();

    renderDollarIcon(spin);
    glc.disable(glc.SCISSOR_TEST);
    glc.disable(glc.BLEND);
    glc.useProgram(bgProg!);
    bindAttrib(bgProg!);
    applyCommon(glc, bgU, palette, vw, vh, dpr, time, scroll, pointer, spin, doodleReady);
    glc.drawArrays(glc.TRIANGLES, 0, 3);

    const lenses = collectLenses();
    if (lenses.length > 0) {
      glc.useProgram(lensProg!);
      bindAttrib(lensProg!);
      applyCommon(glc, lensU, palette, vw, vh, dpr, time, scroll, pointer, spin, doodleReady);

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

  function needsContinuousFrame() {
    if (reducedMotion) return false;
    if (themeT < 1) return true;
    if (isScrollMotionActive()) return true;
    if (isDollarSpinActive()) return true;
    if (
      Math.abs(pointerTarget[0] - pointer[0]) > 0.12 ||
      Math.abs(pointerTarget[1] - pointer[1]) > 0.12
    ) {
      return true;
    }
    return false;
  }

  function loop(now: number) {
    raf = 0;
    if (document.hidden) return;
    // Update scroll-spring transforms first so the lens rects below are read
    // from the exact same frame that the DOM cards are painted in.
    stepScrollMotion(now);
    draw(now);
    if (needsContinuousFrame()) {
      raf = requestAnimationFrame(loop);
    } else {
      lastDraw = 0;
    }
  }

  function wakeLoop() {
    if (reducedMotion || raf || document.hidden) return;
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

  function requestRender() {
    if (reducedMotion) scheduleRender();
    else wakeLoop();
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
    requestRender();
  }, { passive: true });

  const onPointer = (e: PointerEvent) => {
    pointerTarget[0] = e.clientX;
    pointerTarget[1] = vh - e.clientY;
    wakeLoop();
  };
  window.addEventListener("pointermove", onPointer, { passive: true });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopLoop();
    else {
      palette = readPalette();
      themeTarget = palette;
      themeT = 1;
      if (reducedMotion) scheduleRender();
      else wakeLoop();
    }
  });

  // Theme switches — ease the shader palette across ~0.6s instead of snapping.
  const themeObserver = new MutationObserver(() => {
    const next = readPalette();
    paintDoodleTexture();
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
    wakeLoop();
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
    doodleReady = false;
    document.documentElement.classList.remove("lg-webgl", "lg-scene", "lg-doodle-gl");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    document.documentElement.classList.add("lg-webgl", "lg-scene");
    palette = readPalette();
    themeTarget = palette;
    themeT = 1;
    paintDoodleTexture();
    resize();
    if (!reducedMotion) wakeLoop();
  });

  resize();
  scan();
  refreshRadii();
  draw(performance.now());
  if (!reducedMotion) {
    attachScrollMotionToFrame(wakeLoop);
    subscribeDollarSpin(() => wakeLoop());
    wakeLoop();
  }
}
