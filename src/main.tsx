import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initLiquidGlass } from "./lib/liquidGlass";
import { initScrollMotion } from "./lib/scrollMotion";
import { initMotionEngine } from "./lib/motionEngine";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Real WebGL liquid-glass refraction + scroll-velocity spring motion.
requestAnimationFrame(() => {
  initLiquidGlass();
  initScrollMotion();
  initMotionEngine();
});


if (import.meta.env.PROD) {
  import("virtual:pwa-register").then(({ registerSW }) => {
    registerSW({ immediate: true });
  });
}