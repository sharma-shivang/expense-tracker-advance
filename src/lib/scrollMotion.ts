/**
 * Scroll-linked bouncy motion.
 *
 * While the page scrolls, every content surface is driven by a spring whose
 * target is the current scroll velocity (alternating direction per element,
 * so cards rock in and out in waves). When scrolling stops the target drops
 * to zero and the spring overshoots and settles — a soft bounce that comes
 * to rest exactly where the element lives. Scrolling back reverses the motion.
 *
 * Translation + a very gentle scale only (never rotation or layout-size
 * changes) so the WebGL glass lens can track the exact card rectangle and
 * stay pixel-aligned while moving. Large containers (for example a long
 * mobile table) are skipped so the list itself feels stable.
 *
 * Respects prefers-reduced-motion. Only elements intersecting the viewport
 * (plus a margin) are simulated.
 */

import { prefersReducedMotion } from "./useInView";

type Node = {
  el: HTMLElement;
  dir: number;
  amp: number;
  stiffness: number;
  damping: number;
  s: number; // spring displacement (px)
  v: number; // spring velocity
  visible: boolean;
};

const SELECTOR = [
  ".tilt",
  ".card",
  ".stat-card",
  ".budget-card",
  ".rec-card",
  ".page-header",
  ".dash-row",
  ".settings-section",
  ".chart-container",
].join(",");

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

let started = false;
let externalDriver = false;
let scrollMotionActive = false;
let wakeForExternal = () => {};
let stepImpl: (now: number) => void = () => {};

/**
 * Called by the WebGL render loop so scroll springs update *before* the lens
 * rects are read and painted, keeping card and reflection in the same frame.
 */
export function attachScrollMotionToFrame(onWake?: () => void) {
  externalDriver = true;
  if (onWake) wakeForExternal = onWake;
}

export function initScrollMotion() {
  if (started || prefersReducedMotion) return;
  if (typeof window === "undefined") return;
  started = true;

  const nodes = new Map<HTMLElement, Node>();
  let raf = 0;
  let lastFrame = 0;
  let lastY = window.scrollY;
  let drive = 0; // smoothed scroll velocity, roughly -1.5..1.5
  let hasMotion = false;

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const node = nodes.get(entry.target as HTMLElement);
        if (!node) continue;
        node.visible = entry.isIntersecting;
        if (!entry.isIntersecting) {
          // settle instantly when out of sight
          node.s = 0;
          node.v = 0;
          writeNode(node);
        }
      }
      if (!externalDriver) wake();
    },
    { rootMargin: "160px 0px 160px 0px", threshold: 0 }
  );

  function writeNode(node: Node) {
    const s = node.s;
    node.el.style.setProperty("--sm-x", `${(s * 0.22).toFixed(2)}px`);
    node.el.style.setProperty("--sm-y", `${s.toFixed(2)}px`);
    node.el.style.setProperty("--sm-s", `${(1 + s * 0.0011).toFixed(4)}`);
  }

  let counter = 0;
  function scan() {
    const found = document.querySelectorAll<HTMLElement>(SELECTOR);
    const maxHeight = Math.max(window.innerHeight * 1.4, 760);
    found.forEach((el) => {
      if (nodes.has(el)) return;
      // Skip nested targets so motion doesn't compound
      const parentTarget = el.parentElement?.closest(SELECTOR);
      if (parentTarget && found.length && (parentTarget as HTMLElement).matches(SELECTOR)) return;
      // Never spring-transform a container taller than the screen (e.g. a
      // long transaction table) — it would swing the whole list around.
      if (el.offsetHeight > maxHeight || el.offsetWidth > window.innerWidth * 2) return;

      const i = counter++;
      const dir = i % 4 < 2 ? 1 : -1;
      const amp = 7 + (i % 4) * 3; // 7–16px
      const node: Node = {
        el,
        dir,
        amp,
        stiffness: 110 + (i % 3) * 16,
        damping: 12 + (i % 2) * 1.5,
        s: 0,
        v: 0,
        visible: false,
      };
      el.setAttribute("data-scroll-motion", "");
      nodes.set(el, node);
      io.observe(el);
    });

    nodes.forEach((_, el) => {
      if (!el.isConnected) {
        io.unobserve(el);
        nodes.delete(el);
      }
    });
  }

  function step(now: number) {
    if (!started) return;
    const y = window.scrollY;
    const delta = y - lastY;
    if (delta === 0 && drive === 0 && !hasMotion) {
      lastFrame = now;
      scrollMotionActive = false;
      return;
    }

    const dt = lastFrame ? Math.min(Math.max((now - lastFrame) / 1000, 0.001), 0.032) : 0.016;
    lastFrame = now;
    lastY = y;

    // Raw velocity normalised to "screen-ish" units per frame
    const raw = clamp(delta / 42, -1.6, 1.6);
    drive += (raw - drive) * Math.min(1, dt * 16);

    let active = Math.abs(drive) > 0.002;
    if (Math.abs(drive) <= 0.002) drive = 0;

    nodes.forEach((node) => {
      if (!node.visible) return;
      const target = drive * node.amp * node.dir;
      const accel = node.stiffness * (target - node.s) - node.damping * node.v;
      node.v += accel * dt;
      node.s += node.v * dt;

      if (Math.abs(node.s) < 0.06 && Math.abs(node.v) < 0.06 && target === 0) {
        if (node.s !== 0 || node.v !== 0) {
          node.s = 0;
          node.v = 0;
          writeNode(node);
        }
        return;
      }
      active = true;
      writeNode(node);
    });

    hasMotion = active;
    scrollMotionActive = active || Math.abs(drive) > 0.002;
  }

  // Advance the scroll springs. Called by the WebGL loop when attached.
  stepImpl = step;

  function frame(now: number) {
    raf = 0;
    step(now);
    if (hasMotion) raf = requestAnimationFrame(frame);
  }

  function wake() {
    if (externalDriver) {
      wakeForExternal();
      return;
    }
    if (raf) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }

  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", () => {
    lastY = window.scrollY;
    scan();
  }, { passive: true });

  // Scan for new cards after route changes / data loads
  let scanTimer = 0;
  const observer = new MutationObserver(() => {
    if (scanTimer) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = 0;
      scan();
    }, 80);
  });

  const begin = () => {
    observer.observe(document.body, { childList: true, subtree: true });
    scan();
    // Safety net for auth transitions that swap out the whole layout
    window.setInterval(scan, 1600);
  };
  if (document.body) begin();
  else window.addEventListener("DOMContentLoaded", begin, { once: true });
}

// Exported step hook used by liquidGlass's single rAF loop.
export function stepScrollMotion(now: number) {
  stepImpl(now);
}

/** True while any card spring is still moving/coasting. */
export function isScrollMotionActive() {
  return scrollMotionActive;
}
