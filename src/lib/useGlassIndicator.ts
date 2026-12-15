/**
 * A single travelling glass "material" that lives underneath the active item
 * of a navigation rail / segmented control.
 *
 * The indicator is one persistent element. On selection it springs from the
 * previous item's rect to the new one, while width/height spring with a
 * slightly softer response — so changing between differently sized items reads
 * as the material stretching and settling instead of a new box appearing.
 *
 * Works with reduced motion (snaps instantly) and while a container is
 * hidden (the indicator fades out until it can be measured again).
 */

import { useEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "./useInView";

type Geo = { x: number; y: number; w: number; h: number };
type Spring = { value: number; velocity: number };

const X_SPRING = { stiffness: 420, damping: 30 };
const SIZE_SPRING = { stiffness: 330, damping: 26 };

function subStep(
  spring: Spring,
  target: number,
  stiffness: number,
  damping: number,
  dt: number
) {
  const accel = stiffness * (target - spring.value) - damping * spring.velocity;
  spring.velocity += accel * dt;
  spring.value += spring.velocity * dt;
}

export function useGlassIndicator<T extends HTMLElement>(
  containerRef: RefObject<T>,
  indicatorRef: RefObject<HTMLElement>,
  getActive: () => HTMLElement | null,
  deps: unknown[],
  maxRadius = 16
) {
  const getActiveRef = useRef(getActive);
  getActiveRef.current = getActive;

  const syncRef = useRef<(instant?: boolean) => void>(() => {});

  // Persistent controller (created once per mounted container)
  useEffect(() => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;

    container.classList.add("has-glass-indicator");
    indicator.classList.add("glass-nav-indicator");

    let cur: Geo | null = null;
    let target: Geo | null = null;
    const springs = {
      x: { value: 0, velocity: 0 } as Spring,
      y: { value: 0, velocity: 0 } as Spring,
      w: { value: 0, velocity: 0 } as Spring,
      h: { value: 0, velocity: 0 } as Spring,
    };
    let raf = 0;
    let last = 0;
    let lastVisible = false;

    const measure = (): Geo | null => {
      const active = getActiveRef.current();
      if (!active || !container.contains(active)) return null;

      const w = active.offsetWidth;
      const h = active.offsetHeight;
      const c = container.getBoundingClientRect();
      if (w < 2 || h < 2 || c.width < 2) return null;

      // Use painted centers (so subpixel flex spacing is exact, and a pressed
      // item's own scale around its center does not shift the target), compensated
      // for effective zoom/transform scale so values stay in local CSS pixels.
      const r = active.getBoundingClientRect();
      const scaleX = container.offsetWidth ? c.width / container.offsetWidth : 1;
      const scaleY = container.offsetHeight ? c.height / container.offsetHeight : 1;
      if (!scaleX || !scaleY) return null;

      const cs = getComputedStyle(container);
      const borderL = parseFloat(cs.borderLeftWidth) || 0;
      const borderT = parseFloat(cs.borderTopWidth) || 0;
      return {
        x: (r.left + r.width / 2 - c.left) / scaleX - borderL - w / 2,
        y: (r.top + r.height / 2 - c.top) / scaleY - borderT - h / 2,
        w,
        h,
      };
    };

    const paint = (g: Geo, moving: boolean) => {
      indicator.style.transform = `translate3d(${g.x.toFixed(2)}px, ${g.y.toFixed(2)}px, 0)`;
      indicator.style.width = `${g.w.toFixed(2)}px`;
      indicator.style.height = `${g.h.toFixed(2)}px`;
      indicator.style.borderRadius = `${Math.min(maxRadius, g.h / 2).toFixed(1)}px`;
      indicator.classList.toggle("is-moving", moving);
    };

    const show = () => {
      if (lastVisible) return;
      lastVisible = true;
      indicator.classList.add("is-visible");
    };

    const hide = () => {
      if (!lastVisible) return;
      lastVisible = false;
      indicator.classList.remove("is-visible", "is-moving");
    };

    const setInstant = (g: Geo | null) => {
      if (!g) {
        hide();
        cur = null;
        target = null;
        return;
      }
      show();
      cur = g;
      target = g;
      springs.x.value = g.x;
      springs.y.value = g.y;
      springs.w.value = g.w;
      springs.h.value = g.h;
      springs.x.velocity = springs.y.velocity = springs.w.velocity = springs.h.velocity = 0;
      paint(g, false);
    };

    const tick = (now: number) => {
      raf = 0;
      if (!cur || !target) return;
      const dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.032);
      last = now;

      let moving = false;
      const steps = 2;
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        subStep(springs.x, target.x, X_SPRING.stiffness, X_SPRING.damping, h);
        subStep(springs.y, target.y, X_SPRING.stiffness, X_SPRING.damping, h);
        subStep(springs.w, target.w, SIZE_SPRING.stiffness, SIZE_SPRING.damping, h);
        subStep(springs.h, target.h, SIZE_SPRING.stiffness, SIZE_SPRING.damping, h);
      }

      for (const key of ["x", "y", "w", "h"] as const) {
        const s = springs[key];
        const t = target[key];
        if (Math.abs(s.value - t) > 0.08 || Math.abs(s.velocity) > 0.08) moving = true;
      }

      cur = {
        x: springs.x.value,
        y: springs.y.value,
        w: springs.w.value,
        h: springs.h.value,
      };
      paint(cur, moving);

      if (moving) {
        raf = requestAnimationFrame(tick);
      } else {
        setInstant(target);
      }
    };

    const sync = (instant = false) => {
      const next = measure();
      if (!next) {
        hide();
        target = null;
        cur = null;
        return;
      }
      show();
      if (instant || !cur || prefersReducedMotion) {
        setInstant(next);
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        return;
      }

      target = next;
      if (Math.abs(next.x - cur.x) < 0.5 && Math.abs(next.y - cur.y) < 0.5 &&
          Math.abs(next.w - cur.w) < 0.5 && Math.abs(next.h - cur.h) < 0.5) {
        setInstant(next);
        return;
      }

      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    syncRef.current = sync;

    const ro = new ResizeObserver(() => sync(true));
    ro.observe(container);
    const observed = new WeakSet<Element>();
    let activeEl: HTMLElement | null = null;
    const retarget = () => {
      const next = getActiveRef.current();
      if (next && next !== activeEl && !observed.has(next)) {
        ro.observe(next);
        observed.add(next);
      }
      activeEl = next;
    };

    const onResize = () => {
      retarget();
      sync(true);
    };

    window.addEventListener("resize", onResize, { passive: true });
    document.fonts?.ready.then(() => sync(true)).catch(() => {});
    const themeObserver = new MutationObserver(() => sync(true));
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-font-scale", "data-theme"],
    });

    // First paint: place instantly, then let the CSS scale-in play.
    retarget();
    sync(true);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      themeObserver.disconnect();
      container.classList.remove("has-glass-indicator");
      indicator.classList.remove("is-visible", "is-moving");
      syncRef.current = () => {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Selection changed → spring to the new active item.
  useEffect(() => {
    syncRef.current(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return {
    refresh: () => syncRef.current(true),
  };
}
