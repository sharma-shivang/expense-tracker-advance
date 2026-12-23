/**
 * Hand-drawn finance doodle wallpaper.
 *
 * A single fixed SVG pattern sits above the WebGL ambient scene (and above
 * the DOM dollar fallback) but below the app shell, so it shows across every
 * page, auth screen and glass panel. Colours come from theme-aware CSS
 * variables, keeping the warm bone / jade / brass palette in both themes.
 */
export function DoodleBackground() {
  return (
    <div className="doodle-bg" aria-hidden="true">
      <svg width="100%" height="100%" focusable="false">
        <defs>
          {/* ---------- Doodle icons ---------- */}
          <g id="dd-coin">
            <path
              className="doodle-ink"
              d="M 20 -5 C 32 -9 45 1 47 14 C 49 28 38 42 25 46 C 12 50 -2 43 -7 31 C -12 18 -5 2 8 -4 C 12 -6 16 -6 20 -5 Z"
            />
            <path
              className="doodle-cool"
              d="M -14 -15 C -23 -5 -22 11 -11 21 C 0 31 18 29 27 19 C 34 11 35 -1 29 -11"
            />
            <path className="doodle-brass" d="M 1 -21 L 1 21" />
            <path
              className="doodle-brass"
              d="M 12 -8 C 5 -13 -9 -10 -7 -1 C -5 7 13 4 13 14 C 13 23 -3 24 -12 17"
            />
          </g>

          <g id="dd-receipt">
            <path
              className="doodle-ink"
              d="M -19 -24 C -7 -27 8 -22 19 -25 L 20 22 L 13 16 L 6 23 L -1 17 L -8 23 L -15 17 L -20 24 Z"
            />
            <path className="doodle-cool" d="M -10 -12 C -2 -13 4 -11 11 -12" />
            <path className="doodle-cool" d="M -10 -3 C -4 -4 3 -2 11 -3" />
            <path className="doodle-brass" d="M -10 6 C -5 5 0 7 6 6" />
            <path className="doodle-brass" d="M -1 13 L -1 18 M -4 14 C -6 11 -1 10 0 12" />
          </g>

          <g id="dd-wallet">
            <path
              className="doodle-ink"
              d="M -27 -10 C -26 -18 -19 -21 -10 -20 L 18 -18 C 27 -17 30 -11 29 -4 L 27 15 C 26 23 20 26 12 26 L -18 24 C -25 23 -29 18 -28 11 Z"
            />
            <path
              className="doodle-cool"
              d="M -11 1 L 25 2 C 32 2 35 7 34 12 C 33 17 29 19 24 18 L -4 16 C -9 15 -12 11 -11 7 Z"
            />
            <path className="doodle-brass" d="M 20 9 L 24 9" />
            <path className="doodle-brass" d="M 18 -18 C 22 -12 22 -6 27 0" />
          </g>

          <g id="dd-note">
            <path
              className="doodle-ink"
              d="M -30 -15 C -12 -17 12 -13 30 -15 C 32 -5 32 7 29 16 C 12 18 -11 14 -30 16 C -32 5 -32 -5 -30 -15 Z"
            />
            <path className="doodle-cool" d="M -24 -10 C -20 -9 -18 -6 -18 -2" />
            <path className="doodle-cool" d="M 24 11 C 20 10 18 7 18 3" />
            <path className="doodle-brass" d="M 4 -9 C 10 -8 13 -3 12 3 C 11 9 6 12 0 11 C -5 10 -9 6 -8 0 C -7 -6 -2 -10 4 -9 Z" />
            <path className="doodle-brass" d="M 1 -5 C -5 -8 -9 -4 -3 0 C 3 4 -1 9 -6 6" />
          </g>

          <g id="dd-pie">
            <path
              className="doodle-wash"
              d="M 3 -3 L 3 -27 C 18 -27 32 -14 32 2 Z"
            />
            <path
              className="doodle-ink"
              d="M 3 -27 C 20 -27 33 -13 32 3 C 31 20 17 33 0 32 C -16 31 -29 17 -28 1 C -27 -15 -13 -27 3 -27 Z"
            />
            <path className="doodle-cool" d="M 3 -3 L 3 -26" />
            <path className="doodle-cool" d="M 3 -3 L 30 0" />
            <path className="doodle-brass" d="M -8 -10 C -16 -11 -21 -5 -20 3" />
          </g>

          <g id="dd-pig">
            <path
              className="doodle-ink"
              d="M -28 3 C -29 -10 -18 -20 -4 -20 C 10 -21 22 -13 27 -2 C 29 3 28 8 25 11 L 25 20 L 18 20 L 17 12 C 8 17 -5 18 -14 15 L -16 24 L -23 24 L -24 12 C -27 10 -28 7 -28 3 Z"
            />
            <path className="doodle-cool" d="M -13 -19 L -8 -29 L 0 -21" />
            <path className="doodle-cool" d="M 26 -2 C 34 -5 41 -1 41 4 C 40 9 33 11 26 8" />
            <path className="doodle-brass" d="M -12 -17 C -6 -20 0 -20 7 -18" />
            <path className="doodle-brass" d="M 13 -6 L 15 -6" />
            <path className="doodle-cool" d="M -28 1 C -36 -2 -36 -9 -31 -10" />
          </g>

          <g id="dd-calc">
            <path
              className="doodle-ink"
              d="M -18 -27 C -10 -29 9 -29 18 -27 C 22 -26 23 -22 23 -17 L 22 20 C 22 26 18 29 12 29 L -13 28 C -19 27 -22 24 -22 18 L -21 -19 C -21 -24 -21 -26 -18 -27 Z"
            />
            <path className="doodle-cool" d="M -14 -20 L 15 -20 L 14 -8 L -14 -8 Z" />
            <path className="doodle-brass" d="M -10 -14 L 9 -14" />
            <path className="doodle-ink" d="M -10 1 L -5 1 M 0 1 L 5 1 M 10 1 L 12 1" />
            <path className="doodle-cool" d="M -10 11 L -5 11 M 0 11 L 5 11 M 10 11 L 12 11" />
            <path className="doodle-brass" d="M -10 20 L -5 20 M 0 20 L 5 20 M 10 20 L 12 20" />
          </g>

          <g id="dd-percent">
            <path
              className="doodle-ink"
              d="M -8 -18 C -1 -18 4 -13 4 -6 C 4 1 -1 6 -8 6 C -15 6 -20 1 -20 -6 C -20 -13 -15 -18 -8 -18 Z"
            />
            <path
              className="doodle-cool"
              d="M 9 6 C 16 6 21 11 21 18 C 21 25 16 30 9 30 C 2 30 -3 25 -3 18 C -3 11 2 6 9 6 Z"
            />
            <path className="doodle-brass" d="M 18 -23 C 10 -19 0 -7 -12 12 C -16 18 -19 22 -24 26" />
          </g>

          <g id="dd-tag">
            <path
              className="doodle-ink"
              d="M -28 -15 C -20 -17 -8 -16 2 -16 C 5 -16 8 -14 11 -11 L 26 -2 C 30 1 30 5 26 8 L 10 17 C 7 19 4 20 0 19 C -10 18 -20 17 -28 16 C -31 15 -32 12 -32 8 L -31 -7 C -31 -11 -30 -14 -28 -15 Z"
            />
            <path
              className="doodle-cool"
              d="M 15 -2 C 11 0 11 4 15 5"
            />
            <path className="doodle-brass" d="M 20 5 C 25 11 20 17 26 21" />
            <path className="doodle-brass" d="M -14 -6 L -2 2 M -2 -6 L -14 2" />
          </g>

          <g id="dd-bag">
            <path
              className="doodle-ink"
              d="M -20 -8 L 20 -9 L 24 25 C 16 28 -15 28 -24 25 Z"
            />
            <path className="doodle-cool" d="M -11 -8 C -12 -23 11 -23 10 -8" />
            <path className="doodle-brass" d="M 2 -1 C -4 -4 -8 0 -3 4 C 3 8 -1 13 -6 10" />
            <path className="doodle-brass" d="M -1 -4 L -1 14" />
          </g>

          <g id="dd-stack">
            <path
              className="doodle-ink"
              d="M -23 -10 C -23 -18 23 -18 23 -10 L 23 14 C 23 22 -23 22 -23 14 Z"
            />
            <path className="doodle-cool" d="M -23 -10 C -23 -2 23 -2 23 -10" />
            <path className="doodle-cool" d="M -23 2 C -12 9 12 9 23 2" />
            <path className="doodle-brass" d="M 0 -15 L 0 -6 M 4 -13 C 1 -15 -4 -12 -1 -10 C 3 -8 -1 -5 -4 -7" />
          </g>

          <g id="dd-target">
            <path
              className="doodle-ink"
              d="M 0 -26 C 15 -26 27 -14 27 1 C 27 16 15 28 0 28 C -15 28 -27 16 -27 1 C -27 -14 -15 -26 0 -26 Z"
            />
            <path
              className="doodle-cool"
              d="M 0 -16 C 9 -16 17 -8 17 1 C 17 10 9 18 0 18 C -9 18 -17 10 -17 1 C -17 -8 -9 -16 0 -16 Z"
            />
            <path className="doodle-brass" d="M 29 -30 L 4 -5" />
            <path className="doodle-brass" d="M 20 -29 L 29 -29 L 29 -20" />
            <path className="doodle-brass" d="M 0 -3 L 0 5 M -4 1 L 4 1" />
          </g>

          <g id="dd-card">
            <path
              className="doodle-ink"
              d="M -30 -18 C -12 -21 12 -16 30 -18 C 32 -8 32 5 29 17 C 12 20 -11 15 -30 17 C -32 6 -32 -7 -30 -18 Z"
            />
            <path className="doodle-cool" d="M -30 -9 C -12 -11 12 -7 30 -9" />
            <path className="doodle-brass" d="M -22 1 L -10 1 L -10 10 L -22 10 Z" />
            <path className="doodle-brass" d="M -16 1 L -16 10" />
            <path className="doodle-cool" d="M 2 8 L 20 8 M 8 13 L 20 13" />
          </g>

          <g id="dd-trend">
            <path className="doodle-ink" d="M -27 -21 L -27 23 L 28 23" />
            <path
              className="doodle-brass"
              d="M -20 13 L -9 2 L 1 9 L 14 -7 L 24 -14"
            />
            <path className="doodle-brass" d="M 16 -14 L 25 -15 L 24 -6" />
            <path className="doodle-cool" d="M -19 20 L -4 20 M 3 20 L 21 20" />
          </g>

          <g id="dd-mail">
            <path
              className="doodle-ink"
              d="M -28 -18 C -10 -17 10 -20 28 -18 C 30 -7 30 8 28 19 C 10 17 -10 21 -28 19 C -30 8 -30 -7 -28 -18 Z"
            />
            <path className="doodle-cool" d="M -26 -15 L 0 4 L 26 -16" />
            <path className="doodle-brass" d="M -26 16 L -7 0 M 26 16 L 7 0" />
          </g>

          <g id="dd-calendar">
            <path
              className="doodle-ink"
              d="M -22 -19 C -8 -21 8 -17 22 -19 L 23 23 C 8 21 -8 25 -23 22 Z"
            />
            <path className="doodle-cool" d="M -12 -27 L -12 -14 M 12 -27 L 12 -14" />
            <path className="doodle-cool" d="M -22 -9 C -8 -11 8 -7 22 -9" />
            <path className="doodle-brass" d="M -10 4 L -3 11 L 12 0" />
          </g>

          <g id="dd-bulb">
            <path
              className="doodle-ink"
              d="M -10 12 C -19 6 -22 -5 -16 -15 C -10 -25 4 -28 14 -21 C 24 -13 23 1 14 9 C 11 12 9 14 9 19 L -8 20 C -8 16 -9 14 -10 12 Z"
            />
            <path className="doodle-cool" d="M -8 20 L 8 20 M -6 25 L 7 25" />
            <path className="doodle-brass" d="M -28 -14 L -22 -11 M 0 -32 L 0 -27 M 24 -12 L 29 -16" />
            <path className="doodle-brass" d="M -4 3 C -8 -5 0 -9 4 -3 C 7 2 0 8 -3 3" />
          </g>

          {/* ---------- Filler marks ---------- */}
          <g id="dd-spark">
            <path className="doodle-brass" d="M 0 -10 C 1 -4 3 -2 9 -1 C 3 0 1 2 0 8 C -1 2 -3 0 -9 -1 C -3 -2 -1 -4 0 -10 Z" />
          </g>
          <g id="dd-plus">
            <path className="doodle-cool" d="M -7 0 L 7 1 M 0 -7 L 1 7" />
          </g>
          <g id="dd-squiggle">
            <path className="doodle-cool" d="M -18 2 C -12 -8 -6 8 0 0 C 6 -8 12 8 18 0" />
          </g>
          <g id="dd-loop">
            <path className="doodle-brass" d="M -14 2 C -10 -9 1 -10 4 -2 C 6 5 -3 9 -7 4 C -10 0 -3 -5 3 -3 C 9 -1 11 5 16 4" />
          </g>
          <g id="dd-dots">
            <path className="doodle-ink" d="M -16 0 L -15 0 M -6 3 L -5 3 M 4 -2 L 5 -2 M 14 2 L 15 2" />
          </g>
          <g id="dd-squiggle-wide">
            <path className="doodle-cool" d="M -24 0 C -17 -10 -9 10 -1 0 C 7 -10 15 10 24 0" />
          </g>

          {/* ---------- Tile ---------- */}
          <pattern
            id="dd-tile"
            width="440"
            height="440"
            patternUnits="userSpaceOnUse"
          >
            {/* Row 1 */}
            <use href="#dd-coin" transform="translate(58 64) rotate(-8) scale(1.02)" />
            <use href="#dd-receipt" transform="translate(168 60) rotate(6) scale(0.98)" />
            <use href="#dd-wallet" transform="translate(280 68) rotate(-4) scale(0.98)" />
            <use href="#dd-note" transform="translate(392 64) rotate(7) scale(0.9)" />

            {/* Row 2 */}
            <use href="#dd-pie" transform="translate(54 162) rotate(-6) scale(0.98)" />
            <use href="#dd-pig" transform="translate(158 162) rotate(3) scale(0.92)" />
            <use href="#dd-calc" transform="translate(268 158) rotate(8) scale(0.96)" />
            <use href="#dd-percent" transform="translate(382 168) rotate(-7) scale(0.88)" />

            {/* Row 3 */}
            <use href="#dd-tag" transform="translate(64 262) rotate(8) scale(0.9)" />
            <use href="#dd-bag" transform="translate(170 260) rotate(-5) scale(0.98)" />
            <use href="#dd-stack" transform="translate(278 266) rotate(4) scale(0.94)" />
            <use href="#dd-target" transform="translate(386 262) rotate(-4) scale(0.88)" />

            {/* Row 4 */}
            <use href="#dd-card" transform="translate(62 364) rotate(-7) scale(0.98)" />
            <use href="#dd-trend" transform="translate(168 368) rotate(0) scale(0.98)" />
            <use href="#dd-mail" transform="translate(276 358) rotate(6) scale(0.96)" />
            <use href="#dd-calendar" transform="translate(382 370) rotate(-5) scale(0.94)" />

            {/* Hand-drawn filler between the icons */}
            <use href="#dd-spark" transform="translate(112 112) rotate(12) scale(0.82)" />
            <use href="#dd-squiggle" transform="translate(222 108) rotate(-8) scale(0.9)" />
            <use href="#dd-plus" transform="translate(336 112) rotate(12) scale(0.9)" />
            <use href="#dd-dots" transform="translate(112 216) rotate(-10) scale(0.9)" />
            <use href="#dd-spark" transform="translate(222 212) rotate(-15) scale(0.62)" />
            <use href="#dd-squiggle" transform="translate(332 212) rotate(9) scale(0.86)" />
            <use href="#dd-plus" transform="translate(60 314) rotate(-8) scale(0.82)" />
            <use href="#dd-loop" transform="translate(112 316) rotate(8) scale(0.86)" />
            <use href="#dd-squiggle-wide" transform="translate(222 314) rotate(-6) scale(0.88)" />
            <use href="#dd-spark" transform="translate(334 316) rotate(10) scale(0.74)" />
            <use href="#dd-dots" transform="translate(58 418) rotate(8) scale(0.86)" />
            <use href="#dd-squiggle" transform="translate(114 416) rotate(-8) scale(0.82)" />
            <use href="#dd-loop" transform="translate(222 420) rotate(-10) scale(0.78)" />
            <use href="#dd-plus" transform="translate(330 418) rotate(20) scale(0.82)" />
            <use href="#dd-spark" transform="translate(420 318) rotate(-12) scale(0.7)" />
            <use href="#dd-spark" transform="translate(38 110) rotate(-18) scale(0.66)" />
            <use href="#dd-dots" transform="translate(420 112) rotate(8) scale(0.78)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#dd-tile)" />
      </svg>
    </div>
  );
}
