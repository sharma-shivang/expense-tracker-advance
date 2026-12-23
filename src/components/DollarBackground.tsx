import { useEffect, useRef } from "react";
import { initDollarSpin, subscribeDollarSpin } from "../lib/dollarSpin";

const LAYERS = 22;

/**
 * Lightweight fallback background (used when WebGL is unavailable or reduced
 * transparency is requested). The WebGL scene renders the same spinning green
 * 3D dollar while glass refraction is active.
 */
export function DollarBackground() {
  const iconRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    initDollarSpin();
    const el = iconRef.current;
    if (!el) return;
    let lastLoading: boolean | null = null;
    return subscribeDollarSpin(({ angle, loading }) => {
      el.style.setProperty("--dollar-angle", `${(angle * 180) / Math.PI}deg`);
      if (loading !== lastLoading) {
        lastLoading = loading;
        el.dataset.loading = loading ? "true" : "false";
      }
    });
  }, []);

  return (
    <div className="dollar-bg" aria-hidden="true">
      <div className="dollar-bg-grid" />
      <div className="dollar-bg-glow" />
      <div className="dollar-3d-stage">
        <div className="dollar-3d" ref={iconRef}>
          {Array.from({ length: LAYERS }, (_, index) => {
            const t = index / (LAYERS - 1);
            const z = -7 + index * 0.65;
            const isFront = index === LAYERS - 1;
            return (
              <span
                key={index}
                className={`dollar-layer${isFront ? " dollar-layer-face" : ""}`}
                style={{
                  transform: `translateZ(${z.toFixed(2)}px)`,
                  ...(isFront
                    ? undefined
                    : {
                        color: `rgb(${Math.round(8 + t * 16)}, ${Math.round(54 + t * 92)}, ${Math.round(
                          40 + t * 58
                        )})`,
                      }),
                }}
              >
                $
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
