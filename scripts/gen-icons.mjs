/**
 * Generates the PWA / touch icons from public/favicon-dark.svg using a local
 * headless Chrome/Chromium (set CHROME_BIN if it is not auto-detected).
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const root = process.cwd();
const masterPath = join(root, "public", "favicon-dark.svg");
const outDir = join(root, "public", "icons");
mkdirSync(outDir, { recursive: true });

function fullBleedSvg(src, scale) {
  const start = src.indexOf("  <!-- warm bone tile -->");
  const innerStart = src.indexOf("  <!-- sketchy shadow under the dollar -->");
  const end = src.indexOf("</svg>");
  if (start < 0 || innerStart < 0 || end < 0) throw new Error("Unexpected favicon-dark.svg structure");
  const head = src.slice(0, start);
  const inner = src.slice(innerStart, end);
  const tile = [
    "  <!-- full-bleed tile for maskable / touch icons -->",
    '  <rect x="0" y="0" width="512" height="512" fill="url(#bone)"/>',
    '  <rect x="0" y="0" width="512" height="512" fill="url(#wash)"/>',
    '  <rect x="38" y="38" width="436" height="436" rx="99" fill="none" stroke="#1f6f5f" stroke-opacity="0.2" stroke-width="8"/>',
    "",
  ].join("\n");
  return `${head}${tile}  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">\n${inner}  </g>\n</svg>\n`;
}

function findFile(dir, names, depth = 0) {
  if (depth > 4 || !existsSync(dir)) return null;
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.isFile() && names.includes(e.name)) return join(dir, e.name);
  }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const found = findFile(join(dir, e.name), names, depth + 1);
    if (found) return found;
  }
  return null;
}

function findChrome() {
  const direct = [
    process.env.CHROME_BIN,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const p of direct) if (existsSync(p)) return p;
  const caches = [
    join(homedir(), "Library", "Caches", "ms-playwright"),
    join(homedir(), ".cache", "ms-playwright"),
  ];
  for (const cache of caches) {
    if (!existsSync(cache)) continue;
    for (const dir of readdirSync(cache)) {
      if (!dir.startsWith("chromium")) continue;
      const hit = findFile(join(cache, dir), ["chrome-headless-shell", "chrome", "Chromium"]);
      if (hit) return hit;
    }
    const hit = findFile(cache, ["chrome-headless-shell", "chrome", "Chromium"]);
    if (hit) return hit;
  }
  throw new Error("No Chrome/Chromium found. Set CHROME_BIN to a Chrome executable.");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const master = readFileSync(masterPath, "utf8");
const jobs = [
  ["icon-192-dark.png", 192, master],
  ["icon-512-dark.png", 512, master],
  ["icon-maskable-512-dark.png", 512, fullBleedSvg(master, 0.88)],
  ["apple-touch-icon-180-dark.png", 180, fullBleedSvg(master, 0.94)],
];

const chromeBin = findChrome();
const port = 9400 + Math.floor(Math.random() * 1500);
const profile = mkdtempSync(join(tmpdir(), "expense-icons-"));
const chrome = spawn(
  chromeBin,
  [
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ],
  { stdio: "ignore" }
);

let ws;
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // keep waiting for Chrome to open the debugging port
    }
    await sleep(100);
  }
  if (!ready) throw new Error("Chrome did not start its debugging port");

  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  let seq = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message || "CDP error"));
    else resolve(msg.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.value;

  await send("Page.enable");
  await send("Runtime.enable");
  const frameId = (await send("Page.getFrameTree")).frameTree.frame.id;

  for (const [name, size, svg] of jobs) {
    const dataUri = "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
    await send("Emulation.setDeviceMetricsOverride", {
      width: size,
      height: size,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send("Emulation.setDefaultBackgroundColorOverride", {
      color: { r: 0, g: 0, b: 0, a: 0 },
    });
    await send("Page.setDocumentContent", {
      frameId,
      html:
        '<!doctype html><html><head><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden;width:100%;height:100%}img{display:block;width:100vw;height:100vh}</style></head>' +
        `<body><img src="${dataUri}"></body></html>`,
    });
    for (let i = 0; i < 60; i++) {
      const loaded = await evaluate(
        "!!(document.images[0] && document.images[0].complete && document.images[0].naturalWidth > 0)"
      );
      if (loaded) break;
      await sleep(100);
    }
    await sleep(150);
    const { data } = await send("Page.captureScreenshot", {
      format: "png",
      omitBackground: true,
      clip: { x: 0, y: 0, width: size, height: size, scale: 1 },
    });
    writeFileSync(join(outDir, name), Buffer.from(data, "base64"));
    console.log("wrote", name, `${size}x${size}`);
  }
} finally {
  try {
    ws?.close();
  } catch {
    // ignore
  }
  chrome.kill();
  await sleep(250);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // Chrome may still be releasing profile files; temp dir is harmless.
  }
}

console.log("done →", outDir);
