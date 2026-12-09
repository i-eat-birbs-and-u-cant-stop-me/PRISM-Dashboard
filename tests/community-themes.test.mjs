import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import worker from "../workers/layout-ai.mjs";
import "../basic-themes.js";

const origin = "https://i-eat-birbs-and-u-cant-stop-me.github.io";
const css = "body[data-theme] { --bg-1: #332211; --text: #fff0dd; }\n.module-grid { gap: 12px; }";
const artwork = {
  shapes: [
    { type: "polygon", points: [[10, 40], [20, 5], [40, 35]], fill: "#cc8844" },
    { type: "circle", cx: 50, cy: 50, r: 35, fill: "#cc8844" },
    { type: "ellipse", cx: 40, cy: 48, rx: 4, ry: 6, fill: "#111111" }
  ],
  pawNumbers: true
};
const imageArtwork = { image: "/9j/2Q==", pawNumbers: true };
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
  assert.deepEqual((await response.json()).themes, [{ name: "Warm paper", css: globalThis.PRISMThemeCss.sanitize(css), artwork: null }]);
});

test("shares artwork and reads old CSS-only themes", async () => {
  store.set("theme:old", JSON.stringify({ name: "Old", css }));
  const saved = await worker.fetch(request("/themes", "POST", { name: "Cat", css, artwork }), env);
  assert.equal(saved.status, 201);
  const { themes } = await (await worker.fetch(request("/themes"), env)).json();
  assert.deepEqual(themes.find((theme) => theme.name === "Cat").artwork, artwork);
  assert.equal(themes.find((theme) => theme.name === "Old").artwork, null);
});

test("validates artwork and removes unrecognized attributes", async () => {
  const sanitize = globalThis.PRISMThemeCss.sanitizeArtwork;
  assert.equal(sanitize(null), null);
  assert.deepEqual(sanitize({ ...artwork, shapes: [{ ...artwork.shapes[1], onload: "alert(1)" }] }).shapes[0], artwork.shapes[1]);
  for (const bad of [
    { ...artwork, shapes: [{ type: "image", href: "https://example.com", fill: "#ffffff" }] },
    { ...artwork, shapes: [{ type: "circle", cx: 101, cy: 0, r: 1, fill: "#ffffff" }] },
    { ...artwork, shapes: [{ type: "circle", cx: 0, cy: 0, r: 1, fill: "url(https://example.com)" }] },
    { ...artwork, shapes: Array(41).fill(artwork.shapes[0]) },
    { ...artwork, shapes: [{ type: "polygon", points: [[0, 0], [1, 1], ["2", 2]], fill: "#ffffff" }] },
    { ...artwork, pawNumbers: "true" }
  ]) {
    assert.throws(() => sanitize(bad));
    assert.equal((await worker.fetch(request("/themes", "POST", { name: "Unsafe", css, artwork: bad }), env)).status, 400);
  }
  store.set("theme:unsafe", JSON.stringify({ name: "Unsafe", css, artwork: { ...artwork, shapes: [] } }));
  assert.deepEqual((await (await worker.fetch(request("/themes"), env)).json()).themes, []);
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

test("returns generated artwork and rejects unsafe model output", async (context) => {
  env.GROQ_API_KEY = "test-key";
  let generated = { css, artwork };
  context.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(generated) } }]
  }), { status: 200 }));
  let response = await worker.fetch(request("/generate", "POST", { request: "cat theme with paws" }), env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).artwork, artwork);
  generated = { css, artwork: { ...artwork, shapes: [{ type: "script", fill: "#ffffff" }] } };
  response = await worker.fetch(request("/generate", "POST", { request: "cat theme" }), env);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /invalid artwork/i);
});

test("generates image graphics only for illustrated requests", async (context) => {
  env.GROQ_API_KEY = "test-key";
  let generated = { css, imagePrompt: "A ginger cat", pawNumbers: true };
  let calls = 0;
  env.AI = { run: async (model, options) => {
    calls++;
    assert.equal(model, "@cf/black-forest-labs/flux-1-schnell");
    assert.match(options.prompt, /ginger cat/i);
    return { image: imageArtwork.image };
  } };
  context.mock.method(globalThis, "fetch", async (_url, options) => {
    const prompt = JSON.parse(options.body).messages[0].content;
    assert.match(prompt, /imagePrompt/);
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(generated) } }] }));
  });
  const body = { request: "cat theme", artworkFormat: "image" };
  let response = await worker.fetch(request("/generate", "POST", body), env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).artwork, imageArtwork);
  generated = { css, imagePrompt: null, pawNumbers: false };
  response = await worker.fetch(request("/generate", "POST", body), env);
  assert.equal((await response.json()).artwork, null);
  assert.equal(calls, 1);
  generated = { css, imagePrompt: "A ginger cat", pawNumbers: true };
  env.AI.run = async () => { throw new Error("unavailable"); };
  response = await worker.fetch(request("/generate", "POST", body), env);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Could not generate the theme image/);
});

test("shares images on demand and validates image data", async () => {
  const saved = await worker.fetch(request("/themes", "POST", { name: "Cat graphic", css, artwork: imageArtwork }), env);
  assert.equal(saved.status, 201);
  const { themes } = await (await worker.fetch(request("/themes"), env)).json();
  assert.equal(themes[0].artwork, null);
  assert.match(themes[0].id, /^theme:/);
  const detail = await worker.fetch(request(`/themes?id=${encodeURIComponent(themes[0].id)}`), env);
  assert.deepEqual((await detail.json()).theme.artwork, imageArtwork);
  assert.equal((await worker.fetch(request("/themes?id=bad"), env)).status, 400);
  for (const image of ["data:image/svg+xml,<svg/>", "/9j/AAAA", "/9j/" + "A".repeat(1000000)]) {
    const response = await worker.fetch(request("/themes", "POST", { name: "Bad", css, artwork: { image, pawNumbers: true } }), env);
    assert.equal(response.status, 400);
  }
});

test("generates three distinct requested decorations and handles image failures", async (context) => {
  env.GROQ_API_KEY = "test-key";
  let generated = { css, imagePrompts: ["Christmas lights", "Wrapped gifts", "Christmas tree"], pawNumbers: false };
  const prompts = [];
  env.AI = { run: async (_model, options) => {
    prompts.push(options.prompt);
    return { image: imageArtwork.image };
  } };
  context.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(generated) } }]
  })));
  const body = { request: "Christmas theme", artworkFormat: "images" };
  let response = await worker.fetch(request("/generate", "POST", body), env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).artwork, { images: Array(3).fill(imageArtwork.image), pawNumbers: false });
  assert.equal(prompts.length, 3);
  assert.match(prompts[0], /lights/i);
  assert.match(prompts[1], /gifts/i);
  assert.match(prompts[2], /tree/i);
  generated = { css, imagePrompts: null, pawNumbers: false };
  response = await worker.fetch(request("/generate", "POST", body), env);
  assert.equal((await response.json()).artwork, null);
  assert.equal(prompts.length, 3);
  generated = { css, imagePrompts: ["one"], pawNumbers: false };
  assert.equal((await worker.fetch(request("/generate", "POST", body), env)).status, 502);
  generated = { css, imagePrompts: ["one", "two", "three"], pawNumbers: false };
  env.AI.run = async () => { throw new Error("unavailable"); };
  assert.equal((await worker.fetch(request("/generate", "POST", body), env)).status, 502);
});

test("shares image collections on demand and rejects invalid collections", async () => {
  const collection = { images: Array(3).fill(imageArtwork.image), pawNumbers: false };
  assert.equal((await worker.fetch(request("/themes", "POST", { name: "Christmas", css, artwork: collection }), env)).status, 201);
  const { themes } = await (await worker.fetch(request("/themes"), env)).json();
  assert.equal(themes[0].artwork, null);
  assert.deepEqual((await (await worker.fetch(request(`/themes?id=${encodeURIComponent(themes[0].id)}`), env)).json()).theme.artwork, collection);
  for (const images of [[], [imageArtwork.image], [imageArtwork.image, imageArtwork.image, "bad"]]) {
    assert.equal((await worker.fetch(request("/themes", "POST", { name: "Bad", css, artwork: { images, pawNumbers: false } }), env)).status, 400);
  }
});

test("generates and shares validated animation choices", async (context) => {
  env.GROQ_API_KEY = "test-key";
  let generated = {
    css, imagePrompts: ["lights", "presents", "tree"],
    pawNumbers: false, animations: ["twinkle", "none", "sway"]
  };
  env.AI = { run: async () => ({ image: imageArtwork.image }) };
  context.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(generated) } }]
  })));
  const body = { request: "Christmas with twinkling lights", artworkFormat: "animated-images" };
  let response = await worker.fetch(request("/generate", "POST", body), env);
  assert.equal(response.status, 200);
  const { artwork: animated } = await response.json();
  assert.deepEqual(animated.animations, ["twinkle", "none", "sway"]);
  assert.equal((await worker.fetch(request("/themes", "POST", { name: "Animated", css, artwork: animated }), env)).status, 201);
  const { themes } = await (await worker.fetch(request("/themes"), env)).json();
  const detail = await worker.fetch(request(`/themes?id=${encodeURIComponent(themes[0].id)}`), env);
  assert.deepEqual((await detail.json()).theme.artwork.animations, animated.animations);
  generated = { ...generated, animations: ["twinkle", "url(evil)", "sway"] };
  response = await worker.fetch(request("/generate", "POST", body), env);
  assert.equal(response.status, 502);
  assert.equal((await worker.fetch(request("/themes", "POST", { name: "Bad", css, artwork: { ...animated, animations: ["float"] } }), env)).status, 400);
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

test("basic themes are 100 unique palettes that pass the sanitizer and stay readable", () => {
  const { list } = globalThis.PRISMBasicThemes;
  assert.equal(list.length, 100);
  assert.equal(new Set(list.map((theme) => theme.id)).size, 100);

  const toRgb = (value) => value.startsWith("#")
    ? [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16))
    : value.match(/\d+/g).slice(0, 3).map(Number);
  const luminance = (value) => {
    const [r, g, b] = toRgb(value).map((channel) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (first, second) => {
    const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
    return (lighter + 0.05) / (darker + 0.05);
  };

  for (const theme of list) {
    const sanitized = globalThis.PRISMThemeCss.sanitize(theme.css);
    assert.equal(Object.keys(theme.colors).length, 13);
    for (const property of Object.keys(theme.colors)) {
      assert.ok(sanitized.includes(`${property}: ${theme.colors[property]}`), `${theme.id} lost ${property}`);
    }
    const { "--panel": panel } = theme.colors;
    assert.ok(contrast(theme.colors["--text"], panel) >= 7, `${theme.id} text contrast`);
    for (const property of ["--muted", "--green", "--cyan", "--pink", "--warning"]) {
      assert.ok(contrast(theme.colors[property], panel) >= 4.5, `${theme.id} ${property} contrast`);
    }
  }
});
