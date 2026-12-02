import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import worker from "../workers/layout-ai.mjs";

const origin = "https://i-eat-birbs-and-u-cant-stop-me.github.io";
const css = "body[data-theme] { --bg-1: #332211; --text: #fff0dd; }\n.module-grid { gap: 12px; }";
let store;
let env;

function request(path, method = "GET", body, requestOrigin = origin) {
  return new Request(`https://worker.example${path}`, {
    method,
    headers: {
      Origin: requestOrigin,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.1"
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

beforeEach(() => {
  store = new Map();
  env = {
    ALLOWED_ORIGIN: origin,
    LAYOUT_AI_LIMITER: { limit: async () => ({ success: true }) },
    PUBLIC_THEMES: {
      list: async ({ prefix, limit }) => ({
        keys: [...store.keys()].filter((key) => key.startsWith(prefix)).sort().slice(0, limit).map((name) => ({ name }))
      }),
      get: async (key) => JSON.parse(store.get(key) || "null"),
      put: async (key, value) => store.set(key, value)
    }
  };
});

test("publishes sanitized CSS and returns it in the public gallery", async () => {
  const saved = await worker.fetch(request("/themes", "POST", { name: "Warm paper", css }), env);
  assert.equal(saved.status, 201);
  const response = await worker.fetch(request("/themes"), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.deepEqual((await response.json()).themes, [{ name: "Warm paper", css: globalThis.PRISMThemeCss.sanitize(css) }]);
});

test("rejects unsafe CSS, invalid names, foreign origins, and excessive requests", async () => {
  assert.equal((await worker.fetch(request("/themes", "POST", { name: "bad", css: "body { --text: url(https://example.com); }" }), env)).status, 400);
  assert.equal((await worker.fetch(request("/themes", "POST", { name: "x".repeat(41), css }), env)).status, 400);
  assert.equal((await worker.fetch(request("/themes", "GET", undefined, "https://example.com"), env)).status, 403);
  env.LAYOUT_AI_LIMITER.limit = async () => ({ success: false });
  assert.equal((await worker.fetch(request("/themes", "POST", { name: "Warm", css }), env)).status, 429);
  assert.equal(store.size, 0);
});

test("handles gallery storage failures and retains teacher API routing", async () => {
  env.PUBLIC_THEMES.list = async () => { throw new Error("storage unavailable"); };
  assert.equal((await worker.fetch(request("/themes"), env)).status, 503);
  const teacher = await worker.fetch(request("/teacher/status", "POST", {}), env);
  assert.equal(teacher.status, 503);
  assert.match((await teacher.json()).error, /Teacher permissions/);
});

test("supports preflight and surfaces missing storage configuration", async () => {
  const preflight = await worker.fetch(request("/themes", "OPTIONS"), env);
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("Access-Control-Allow-Methods"), /GET/);
  delete env.PUBLIC_THEMES;
  assert.equal((await worker.fetch(request("/themes"), env)).status, 503);
});

test("keeps the existing AI generation route working", async (context) => {
  env.GROQ_API_KEY = "test-key";
  context.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.equal(options.headers.Authorization, "Bearer test-key");
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ css }) } }]
    }), { status: 200 });
  });
  const response = await worker.fetch(request("/generate", "POST", { request: "A warm paper theme" }), env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).css, css);
});

test("keeps valid model output when extra rules have unsupported declarations", () => {
  const generated = "body { --text: #fff0dd; } .panel { background: var(--panel); } .module-grid { grid-template-columns: repeat(2,1fr); gap: 12px; }";
  assert.equal(globalThis.PRISMThemeCss.sanitize(generated),
    "body[data-theme] { --text: #fff0dd; }\n.module-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }");
  assert.throws(() => globalThis.PRISMThemeCss.sanitize(".panel { background: var(--panel); }"));
});

test("theme variables override preset specificity and preserve safe visual styling", () => {
  const generated = "body { --bg-1: #f5e9d3; --text: #4b2e2e; font-size: 16px; } .panel { border-radius: 20px; text-transform: none; }";
  assert.equal(globalThis.PRISMThemeCss.sanitize(generated),
    "body[data-theme] { --bg-1: #f5e9d3; --text: #4b2e2e; }\nbody { font-size: 16px; }\n.panel { border-radius: 20px; text-transform: none; }");
  assert.throws(() => globalThis.PRISMThemeCss.sanitize(".panel { border-radius: 900px; }"));
  assert.throws(() => globalThis.PRISMThemeCss.sanitize("body { --bg-1: url(https://example.com); }"));
});
