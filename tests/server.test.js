import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

async function availablePort() {
  const socket = createServer();
  await new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", resolve);
  });
  const { port } = socket.address();
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  return port;
}

test("static server serves the demo with a restrictive CSP and rejects writes", async (t) => {
  const port = await availablePort();
  const serverPath = fileURLToPath(new URL("../server.mjs", import.meta.url));
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore",
  });
  t.after(async () => {
    if (child.exitCode !== null) return;
    const exited = once(child, "exit");
    child.kill();
    await exited;
  });

  let response;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      response = await fetch(`http://127.0.0.1:${port}/`);
      break;
    } catch {
      await delay(100);
    }
  }
  assert.ok(response, "server should start and accept HTTP requests");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy"), /default-src 'self'/);
  const page = await response.text();
  assert.match(page, /Synthetic demo/);
  assert.match(page, /id="install-app"/);
  assert.match(page, /install-guide/);
  assert.match(page, /renewal-timeline/);
  assert.match(page, /data-view="kanban"/);
  assert.match(page, /category-filter/);
  assert.match(page, /risk-filter-chips/);
  assert.match(page, /toast-progress/);
  assert.match(page, /id="scroll-progress"/);
  assert.match(page, /id="back-to-top"/);
  assert.match(page, /data-reveal-stagger/);
  assert.match(page, /empty-illustration/);
  assert.match(page, /theme-toggle/);
  assert.match(page, /data-open-upload/);
  assert.match(page, /id="global-search-form"/);
  assert.match(page, /id="profile-trigger"/);
  assert.match(page, /viewport-fit=cover/);
  assert.match(page, /class="checkbox-hit-area"/);
  assert.match(page, /aria-modal="true" role="dialog" tabindex="-1"/);
  assert.match(page, /src\/styles\.css\?v=14/);
  assert.match(page, /src\/app\.js\?v=11/);
  assert.equal([...page.matchAll(/class="stat-card glass accent-/g)].length, 4);

  const manifestResponse = await fetch(`http://127.0.0.1:${port}/manifest.webmanifest`);
  assert.equal(manifestResponse.status, 200);
  assert.equal(manifestResponse.headers.get("content-type").split(";")[0], "application/manifest+json");
  const manifest = await manifestResponse.json();
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some((icon) => icon.purpose.includes("maskable")));

  const workerResponse = await fetch(`http://127.0.0.1:${port}/service-worker.js`);
  assert.equal(workerResponse.status, 200);
  const worker = await workerResponse.text();
  assert.match(worker, /contractshield-shell-v14/);
  assert.match(worker, /src\/styles\.css\?v=14/);
  assert.match(worker, /src\/app\.js\?v=11/);
  assert.match(worker, /skipWaiting/);

  const iconResponse = await fetch(`http://127.0.0.1:${port}/icons/icon-192.png`);
  assert.equal(iconResponse.status, 200);
  assert.equal(iconResponse.headers.get("content-type"), "image/png");
  assert.deepEqual([...new Uint8Array(await iconResponse.arrayBuffer()).slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);

  const moduleResponse = await fetch(`http://127.0.0.1:${port}/src/app.js`);
  assert.equal(moduleResponse.status, 200);
  const appScript = await moduleResponse.text();
  assert.match(appScript, /renderDashboard/);
  assert.match(appScript, /beforeinstallprompt/);
  assert.match(appScript, /showInstallGuide/);
  assert.match(appScript, /function renderTimeline/);
  assert.match(appScript, /function applyRolePermissions/);
  assert.match(appScript, /function countUp/);
  assert.match(appScript, /pointermove/);
  assert.match(appScript, /updateScrollEffects/);
  assert.match(appScript, /function deadlineProgress/);
  assert.match(appScript, /function closeWithAnimation/);
  assert.match(appScript, /toast\.dataset\.variant/);
  assert.match(appScript, /validation-shake/);
  assert.match(appScript, /document\.documentElement\.classList\.add\("js"\)/);
  assert.match(appScript, /threshold: 0\.15/);
  assert.match(appScript, /scrollEffectsFrame/);
  assert.match(appScript, /data-exposure-scale/);
  assert.match(appScript, /magneticCTA/);
  assert.match(appScript, /button-ripple/);
  assert.match(appScript, /tiltX/);
  assert.match(appScript, /const profileMenuOpen/);
  assert.match(appScript, /#detail-drawer/);
  assert.match(appScript, /restoreFocusAfterClose/);
  assert.match(appScript, /getClientRects\(\)\.length > 0/);
  assert.match(appScript, /Analyzing contract/);
  assert.match(appScript, /canPerformAction/);
  assert.doesNotMatch(appScript, /\bstyle\s*=/);
  const stylesResponse = await fetch(`http://127.0.0.1:${port}/src/styles.css`);
  assert.equal(stylesResponse.status, 200);
  const styles = await stylesResponse.text();
  assert.match(styles, /reveal-on-scroll\.is-visible/);
  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
  assert.match(styles, /risk-gauge\.score-100/);
  assert.match(styles, /data-theme="light"/);
  assert.match(styles, /\.topbar\.is-scrolled/);
  assert.match(styles, /gradient-word-glow/);
  assert.match(styles, /translateY\(-4px\)/);
  assert.match(styles, /tbody tr:hover/);
  assert.match(styles, /risk-glow/);
  assert.match(styles, /deadline-grow/);
  assert.match(styles, /modal-leave/);
  assert.match(styles, /drawer-leave/);
  assert.match(styles, /toast-countdown/);
  assert.match(styles, /skeleton-shimmer/);
  assert.match(styles, /data-reveal="scale-in"/);
  assert.match(styles, /animation-timeline:\s*view\(\)/);
  assert.match(styles, /animation-timeline:\s*scroll\(root block\)/);
  assert.match(styles, /back-to-top\.is-visible/);
  assert.match(styles, /scroll-progress-fill/);
  assert.match(styles, /\.button-primary:hover::after/);
  assert.match(styles, /button-ripple 360ms/);
  assert.match(styles, /featured-stat/);
  assert.match(styles, /--specular-light/);
  assert.match(styles, /page-entering \.stats-grid/);
  assert.match(styles, /@media \(max-width: 820px\)/);
  assert.match(styles, /@media \(max-width: 740px\)[\s\S]*inset: auto 0 0/);
  assert.match(styles, /\.page-heading > div:first-child \{\s*width: 100%; min-width: 0;\s*\}/);
  assert.match(styles, /safe-area-inset-bottom/);
  assert.match(styles, /\.table-wrap tbody tr[\s\S]*display: grid/);
  assert.match(styles, /@media \(hover: none\)/);
  assert.match(styles, /@media \(hover: none\)[\s\S]*min-width: 2\.75rem/);
  assert.match(styles, /--shadow-button/);

  const missingResponse = await fetch(`http://127.0.0.1:${port}/missing-file`);
  assert.equal(missingResponse.status, 404);
  const malformedResponse = await fetch(`http://127.0.0.1:${port}/%E0%A4%A`);
  assert.equal(malformedResponse.status, 400);
  const writeResponse = await fetch(`http://127.0.0.1:${port}/`, { method: "POST" });
  assert.equal(writeResponse.status, 405);
  assert.equal(writeResponse.headers.get("allow"), "GET");
});
