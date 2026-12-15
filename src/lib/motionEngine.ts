/**
 * Global Liquid Glass motion engine.
 *
 * One delegated layer gives every interactive element the same tactile
 * language: a quick compress + glass highlight on press, a springy release,
 * light haptics where supported, and small state-change pops for toggles and
 * selects. No per-component wiring needed.
 *
 * Also catches modals that are unmounted abruptly (e.g. right after a save)
 * and plays a short exit ghost so overlays never blink out of existence.
 */

import { prefersReducedMotion } from "./useInView";

const PRESSABLE = [
  "button",
  "a[href]",
  "[role='button']",
  "summary",
  "label.switch",
  ".seg-btn",
  ".icon-option",
  ".bottom-nav-item",
  ".more-menu-item",
  ".sidebar nav a",
  ".action-btn",
  ".icon-btn",
  ".theme-toggle",
  "a.alert-banner",
  ".split-me",
].join(",");

const SELECTABLE = [
  "select",
  "input[type='checkbox']",
  "input[type='radio']",
].join(",");

export function haptic(ms = 8) {
  if (prefersReducedMotion) return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
    }
  } catch {
    /* haptics unavailable */
  }
}

let started = false;

export function initMotionEngine() {
  if (started || typeof window === "undefined") return;
  started = true;

  let pressed: HTMLElement | null = null;
  let pressedPointer: number | null = null;
  let releaseTimer = 0;

  const isDisabled = (el: HTMLElement) =>
    (el as HTMLButtonElement).disabled === true ||
    el.getAttribute("aria-disabled") === "true";

  const findPressable = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof Element)) return null;
    const el = target.closest<HTMLElement>(PRESSABLE);
    if (!el || isDisabled(el)) return null;
    return el;
  };

  const setPressOrigin = (el: HTMLElement, clientX: number, clientY: number) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty("--press-x", `${(clientX - r.left).toFixed(1)}px`);
    el.style.setProperty("--press-y", `${(clientY - r.top).toFixed(1)}px`);
  };

  const press = (el: HTMLElement, x: number, y: number) => {
    window.clearTimeout(releaseTimer);
    setPressOrigin(el, x, y);
    el.classList.remove("lg-released");
    el.classList.add("lg-pressed");
  };

  const release = (el: HTMLElement | null) => {
    if (!el) return;
    el.classList.remove("lg-pressed");
    el.classList.add("lg-released");
    window.setTimeout(() => el.classList.remove("lg-released"), 420);
  };

  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const el = findPressable(e.target);
      if (!el) return;
      // Text inputs, selects, switches etc. handle their own state animations.
      if (e.target instanceof Element && e.target.closest("input, select, textarea")) {
        if (!el.matches("label.switch")) return;
      }
      if (pressed && pressed !== el) {
        pressed.classList.remove("lg-pressed");
      }
      pressed = el;
      pressedPointer = e.pointerId;
      press(el, e.clientX, e.clientY);
      haptic(6);
    },
    { passive: true }
  );

  window.addEventListener(
    "pointermove",
    (e) => {
      if (!pressed || pressedPointer !== e.pointerId) return;
      setPressOrigin(pressed, e.clientX, e.clientY);
    },
    { passive: true }
  );

  const endPointerPress = (e: PointerEvent) => {
    if (!pressed || (pressedPointer !== null && e.pointerId !== pressedPointer)) return;
    const el = pressed;
    pressed = null;
    pressedPointer = null;
    release(el);
  };
  window.addEventListener("pointerup", endPointerPress, { passive: true });
  window.addEventListener("pointercancel", endPointerPress, { passive: true });
  window.addEventListener("blur", () => {
    if (pressed) {
      release(pressed);
      pressed = null;
      pressedPointer = null;
    }
  });

  // Keyboard press parity for buttons/links/segments.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.repeat) return;
    const el = findPressable(e.target);
    if (!el) return;
    if (el.matches("input, select, textarea")) return;
    const r = el.getBoundingClientRect();
    press(el, r.left + r.width / 2, r.top + r.height / 2);
  });
  window.addEventListener("keyup", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const el = findPressable(e.target);
    if (el && el.classList.contains("lg-pressed")) {
      release(el);
      haptic(8);
    }
  });

  // Selection pops + haptics for selects, switches, checkboxes, segmented
  // controls and navigation selection.
  window.addEventListener(
    "change",
    (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.matches("select")) {
        target.classList.remove("lg-value-changed");
        // restart the pop animation
        void target.offsetWidth;
        target.classList.add("lg-value-changed");
        window.setTimeout(() => target.classList.remove("lg-value-changed"), 420);
        haptic(10);
      } else if (target.matches(SELECTABLE)) {
        const host = target.closest(".switch, .split-me") || target;
        host.classList.remove("lg-check-pop");
        void (host as HTMLElement).offsetWidth;
        host.classList.add("lg-check-pop");
        window.setTimeout(() => host.classList.remove("lg-check-pop"), 420);
        haptic(10);
      }
    },
    true
  );

  window.addEventListener(
    "click",
    (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      const selection = target.closest(
        ".seg-btn, .icon-option, .sidebar nav a, .bottom-nav-item, .more-menu-item, .theme-toggle"
      );
      if (selection) haptic(9);
    },
    { passive: true }
  );

  // If an overlay is removed directly by React (for example right after a
  // successful save), replay its exit on a short-lived frozen clone.
  if (typeof MutationObserver !== "undefined") {
    const ghostObserver = new MutationObserver((records) => {
      if (prefersReducedMotion) return;
      for (const rec of records) {
        for (const node of Array.from(rec.removedNodes)) {
          if (!(node instanceof HTMLElement)) continue;
          const overlays = node.matches(".modal-overlay")
            ? [node as HTMLElement]
            : Array.from(node.querySelectorAll<HTMLElement>(".modal-overlay"));
          for (const ov of overlays) {
            if (!ov.isConnected) {
              // already detached; still eligible unless it played its own exit
            }
            if (ov.classList.contains("is-closing") || ov.classList.contains("lg-modal-ghost")) {
              continue;
            }
            if (!ov.querySelector(".modal")) continue;

            const ghost = ov.cloneNode(true) as HTMLElement;
            ghost.classList.add("lg-modal-ghost");
            ghost.setAttribute("aria-hidden", "true");
            ghost.querySelectorAll("input, select, textarea, button, a").forEach((el) => {
              el.setAttribute("tabindex", "-1");
              if (el instanceof HTMLButtonElement) el.disabled = true;
            });
            document.body.appendChild(ghost);
            window.setTimeout(() => ghost.remove(), 260);
          }
        }
      }
    });
    ghostObserver.observe(document.body, { childList: true, subtree: true });
  }

  document.documentElement.classList.add("lg-motion");
}
