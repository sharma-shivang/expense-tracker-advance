import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { prefersReducedMotion } from "../lib/useInView";
import { haptic } from "../lib/motionEngine";

interface ModalProps {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

type DragState = {
  pointerId: number;
  startY: number;
  lastY: number;
  startTime: number;
  dy: number;
  active: boolean;
};

export default function Modal({ title, onClose, children }: ModalProps) {
  const [closing, setClosing] = useState(false);
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const closingRef = useRef(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const drag = useRef<DragState | null>(null);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    const finish = () => closeRef.current();
    if (prefersReducedMotion) {
      finish();
      return;
    }
    closeTimer.current = window.setTimeout(finish, 230);
  }, []);

  useEffect(() => {
    return () => window.clearTimeout(closeTimer.current);
  }, []);

  // Escape closes, Tab is trapped inside the dialog, and body scroll locks.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
        return;
      }
      if (e.key !== "Tab") return;
      const modal = modalRef.current;
      if (!modal) return;
      const focusables = Array.from(
        modal.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.getClientRects().length > 0);
      if (focusables.length === 0) {
        e.preventDefault();
        modal.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement;
      if (!e.shiftKey && (current === last || current === modal || !modal.contains(current))) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (current === first || current === modal || !modal.contains(current))) {
        e.preventDefault();
        last.focus();
      }
    };
    document.addEventListener("keydown", onKey);

    const body = document.body;
    const prevOverflow = body.style.overflow;
    const prevPad = body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    document.documentElement.classList.add("modal-open");

    return () => {
      document.removeEventListener("keydown", onKey);
      body.style.overflow = prevOverflow;
      body.style.paddingRight = prevPad;
      document.documentElement.classList.remove("modal-open");
    };
  }, [requestClose]);

  // Move focus into the dialog and restore it on unmount.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    modalRef.current?.focus({ preventScroll: true });
    return () => {
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  const onOverlayClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) requestClose();
  };

  // Cancel buttons inside modal actions animate out instead of blinking away.
  const onModalClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as Element | null;
    const btn = target?.closest<HTMLButtonElement>(".modal-actions button");
    if (!btn) return;
    if (
      btn.type === "submit" ||
      btn.classList.contains("btn-primary") ||
      btn.classList.contains("btn-danger")
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    requestClose();
  };

  // ---- Bottom-sheet drag (mobile) ----
  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    if (!window.matchMedia("(max-width: 768px)").matches) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const modal = modalRef.current;
    if (!modal || modal.scrollTop > 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      startTime: performance.now(),
      dy: 0,
      active: true,
    };
    modal.classList.add("is-dragging");
    overlayRef.current?.classList.add("is-dragging");
    haptic(5);
  };

  const moveDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dy = Math.max(0, e.clientY - d.startY);
    d.dy = dy;
    d.lastY = e.clientY;
    const modal = modalRef.current;
    if (modal) modal.style.setProperty("--sheet-drag", `${dy.toFixed(1)}px`);
    overlayRef.current?.style.setProperty(
      "--overlay-alpha",
      `${Math.max(0.15, 1 - dy / 420).toFixed(3)}`
    );
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    const modal = modalRef.current;
    const overlay = overlayRef.current;
    const elapsed = Math.max(1, performance.now() - d.startTime);
    const velocity = d.dy / elapsed;
    const shouldClose = d.dy > 104 || (d.dy > 28 && velocity > 0.55);
    if (shouldClose) {
      requestClose();
      return;
    }
    modal?.classList.remove("is-dragging");
    overlay?.classList.remove("is-dragging");
    modal?.style.setProperty("--sheet-drag", "0px");
    overlay?.style.setProperty("--overlay-alpha", "1");
  };

  const overlay = (
    <div
      ref={overlayRef}
      className={`modal-overlay${closing ? " is-closing" : ""}`}
      onClick={onOverlayClick}
    >
      <div
        ref={modalRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClickCapture={onModalClickCapture}
      >
        <div
          className="modal-sheet-handle"
          aria-hidden="true"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span />
        </div>
        <button
          type="button"
          className="modal-close icon-btn"
          onClick={requestClose}
          aria-label="Close dialog"
        >
          <X className="lucide-icon" />
        </button>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(overlay, document.body) : overlay;
}
