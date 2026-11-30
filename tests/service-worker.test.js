import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("service worker serves the versioned app shell when navigation is offline", async () => {
  const scope = "https://contractshield.test/";
  const assets = new Map();
  const listeners = new Map();
  const cache = {
    addAll: async (urls) => {
      urls.forEach((url) => assets.set(url, new Response(`cached:${url}`)));
    },
    put: async (url, response) => assets.set(url, response),
  };
  const caches = {
    open: async () => cache,
    match: async (request) => assets.get(typeof request === "string" ? request : request.url) || null,
    keys: async () => ["contractshield-shell-v14"],
    delete: async () => true,
  };
  const self = {
    registration: { scope },
    location: { origin: new URL(scope).origin },
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
    addEventListener: (name, listener) => listeners.set(name, listener),
  };
  const source = await readFile(new URL("../service-worker.js", import.meta.url), "utf8");
  vm.runInNewContext(source, {
    self,
    caches,
    URL,
    Response,
    fetch: async () => { throw new Error("offline"); },
  });

  let installTask;
  listeners.get("install")({ waitUntil: (promise) => { installTask = promise; } });
  await installTask;

  const versionedStyle = new URL("./src/styles.css?v=14", scope).href;
  const versionedScript = new URL("./src/app.js?v=11", scope).href;
  assert.ok(assets.has(versionedStyle));
  assert.ok(assets.has(versionedScript));

  let navigationTask;
  listeners.get("fetch")({
    request: { method: "GET", mode: "navigate", url: scope },
    respondWith: (promise) => { navigationTask = promise; },
  });
  const response = await navigationTask;
  assert.equal(response.status, 200);
  assert.equal(await response.text(), `cached:${new URL("./index.html", scope).href}`);

  let styleTask;
  listeners.get("fetch")({
    request: { method: "GET", mode: "cors", url: versionedStyle },
    respondWith: (promise) => { styleTask = promise; },
  });
  assert.equal(await (await styleTask).text(), `cached:${versionedStyle}`);
});
