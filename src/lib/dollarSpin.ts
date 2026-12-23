import { prefersReducedMotion } from "./useInView";

export interface DollarSpinState {
  /** Current rotation around the Y axis, in radians. */
  angle: number;
  /** True while a page spinner / loading screen is visible. */
  loading: boolean;
  /** Current angular velocity in rad/s (used by the WebGL loop / tests). */
  speed: number;
}

type Listener = (state: DollarSpinState) => void;

const MAX_SCROLL_SPEED = 18;
const LOADING_SPEED = 24;
const SCROLL_IMPULSE = 0.05;
const DAMPING = 4.4;

let initialized = false;
let reduced = prefersReducedMotion;
let angle = 0.32;
let velocity = 0;
let loading = false;
let raf = 0;
let last = 0;
let lastY = 0;
let checkTimer = 0;
const listeners = new Set<Listener>();

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function emit() {
  const state: DollarSpinState = { angle, loading, speed: velocity };
  listeners.forEach((listener) => listener(state));
}

function isLoadingNow(): boolean {
  if (typeof document === "undefined") return false;
  if (document.readyState !== "complete") return true;
  return !!document.querySelector(".spinner, .loading-screen");
}

function wake() {
  if (reduced || raf || typeof document === "undefined" || document.hidden) return;
  last = 0;
  raf = requestAnimationFrame(frame);
}

function frame(now: number) {
  raf = 0;
  if (document.hidden) return;

  const dt = last ? clamp((now - last) / 1000, 0.001, 0.05) : 0.016;
  last = now;

  if (loading) {
    // Spin very fast while content is loading, easing into the target speed.
    velocity += (LOADING_SPEED - velocity) * Math.min(1, dt * 8);
  } else {
    velocity *= Math.exp(-DAMPING * dt);
    if (Math.abs(velocity) < 0.02) velocity = 0;
  }

  velocity = clamp(velocity, -MAX_SCROLL_SPEED, MAX_SCROLL_SPEED);
  angle += velocity * dt;
  if (angle > Math.PI * 2) angle %= Math.PI * 2;
  else if (angle < -Math.PI * 2) angle %= Math.PI * 2;

  emit();

  if (loading || Math.abs(velocity) > 0.02) {
    raf = requestAnimationFrame(frame);
  } else {
    last = 0;
  }
}

function setLoading(next: boolean) {
  if (loading === next) return;
  loading = next;
  if (loading && !reduced) wake();
  else emit();
}

function syncLoading() {
  setLoading(isLoadingNow());
}

function scheduleLoadingCheck() {
  if (checkTimer) return;
  checkTimer = window.setTimeout(() => {
    checkTimer = 0;
    syncLoading();
  }, 50);
}

function onScroll() {
  if (reduced) return;
  const y = window.scrollY || 0;
  const delta = y - lastY;
  lastY = y;
  if (!delta) return;
  // Scrolling kicks the dollar's angular velocity; it coasts smoothly after.
  velocity = clamp(
    velocity + clamp(delta * SCROLL_IMPULSE, -8, 8),
    -MAX_SCROLL_SPEED,
    MAX_SCROLL_SPEED
  );
  wake();
}

function onVisibility() {
  if (document.hidden) return;
  syncLoading();
  if (loading || Math.abs(velocity) > 0.02) wake();
}

function onWindowLoad() {
  // The browser's initial page load finished.
  scheduleLoadingCheck();
}

export function initDollarSpin() {
  if (initialized || typeof window === "undefined" || typeof document === "undefined") return;
  initialized = true;
  reduced = prefersReducedMotion;
  lastY = window.scrollY || 0;

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("load", onWindowLoad, { once: true });
  document.addEventListener("visibilitychange", onVisibility);

  const observer = new MutationObserver(scheduleLoadingCheck);
  const observeBody = () => {
    if (!document.body) return;
    observer.observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) observeBody();
  else document.addEventListener("DOMContentLoaded", observeBody, { once: true });

  syncLoading();
  if (loading && !reduced) wake();
}

export function subscribeDollarSpin(listener: Listener): () => void {
  listeners.add(listener);
  listener({ angle, loading, speed: velocity });
  return () => listeners.delete(listener);
}

export function getDollarSpinState(): DollarSpinState {
  return { angle, loading, speed: velocity };
}

export function isDollarSpinActive(): boolean {
  return !reduced && (loading || raf !== 0 || Math.abs(velocity) > 0.02);
}
