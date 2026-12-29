// Headless test suite for Shadow Keep.  Usage: node tests/run.mjs
// Builds nothing itself: run `node build.mjs claude` first (npm test does both).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "dist/claude/shadow-keep.html"), "utf8");
const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// Ids that really exist in the page: getElementById returns null for anything
// else, so a reference to a removed element fails here as it does in a browser.
const IDS = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

// ---- minimal browser stubs ----
function makeEnv(opts = {}) {
  const noop = () => {};
  const drawn = [];
  const listeners = { window: {}, document: {} };
  const listen = (bag) => (type, fn) => (bag[type] = bag[type] || []).push(fn);
  const ctx = new Proxy({}, {
    get: (t, k) => {
      if (k === "fillText") return (s) => drawn.push(String(s));
      if (k === "measureText") return (s) => ({ width: String(s).length * 8 });
      if (k === "createRadialGradient" || k === "createLinearGradient") return () => ({ addColorStop: noop });
      if (k === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
      return k in t ? t[k] : noop;
    },
    set: (t, k, v) => ((t[k] = v), true),
  });
  const el = () => {
    const e = {
      getContext: (type) => (type === "webgl" ? null : ctx), addEventListener: noop, setAttribute: noop,
      classList: { add: noop, remove: noop, contains: () => false }, style: {}, appendChild: noop,
      scrollIntoView: noop, focus: noop, blur: noop, replaceWith: noop, toBlob: noop,
      closest: () => ({ hidden: false }), querySelector: () => el(), width: 0, height: 0, value: "", checked: false,
      dataset: {},
      textContent: "", hidden: false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 256, height: 192 }),
    };
    return e;
  };
  const timers = [];
  const store = new Map();
  const byId = new Map();
  const getElementById = (id) => {
    if (!IDS.has(id)) return null;
    if (!byId.has(id)) byId.set(id, el());
    return byId.get(id);
  };
  const body = el();
  body.classList = { add: noop, remove: noop, contains: (c) => c === "touch" && !!opts.touch };
  const g = {
    document: {
      getElementById, createElement: el, querySelector: el, querySelectorAll: () => [], body, fonts: null,
      hidden: false, activeElement: null, addEventListener: listen(listeners.document),
    },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    matchMedia: () => ({ matches: false }),
    addEventListener: listen(listeners.window), performance: { now: () => 0 }, requestAnimationFrame: noop,
    setInterval: noop, setTimeout: (f) => timers.push(f), navigator: {}, console,
    Promise, Math, JSON, Set, Map, Date, Array, Object, String, Number, Uint8ClampedArray, Float32Array,
  };
  if (opts.audio) g.AudioContext = opts.audio;
  if (opts.claude) g.claude = opts.claude;
  g.window = g; g.globalThis = g;
  return { g, timers, store, drawn, listeners, byId: getElementById };
}

function boot(opts) {
  const { g, timers, store, drawn, listeners, byId } = makeEnv(opts);
  let api;
  g.__SK_TEST__ = (a) => (api = a);
  vm.runInNewContext(code, g);
  const flush = () => timers.splice(0).forEach((f) => f());
  const step = (n = 1) => { for (let i = 0; i < n; i++) { api.update(); api.draw(); if (i % 20 === 0) flush(); } };
  const fire = (target, type, ev = {}) =>
    (listeners[target][type] || []).forEach((f) => f(Object.assign({ preventDefault() {}, repeat: false }, ev)));
  return { g, api, step, flush, store, drawn, fire, $: byId };
}
const tick = () => new Promise((r) => setImmediate(r));
const page = { closest: () => null }; // a key event aimed at the page, not a control

// ---- tiny test framework ----
let pass = 0, fail = 0;
const tests = [];
const rejections = [];
process.on("unhandledRejection", (e) => rejections.push(e));
function test(name, fn) { tests.push([name, fn]); }
async function runTests() {
  for (const [name, fn] of tests) {
    try { await fn(); pass++; console.log("  ok  " + name); }
    catch (e) { fail++; console.log("  FAIL " + name + "\n       " + e.message); }
  }
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }

// helpers
function startGame(t) {
  const { api, step } = t;
  api.PLAYER.tag = "TESTER"; api.PLAYER.co = "QA";
  api.newGame("intro", false);
  for (let i = 0; i < 6 && api.S.mode === "intro"; i++) { step(25); api.press("a"); step(2); }
  for (let i = 0; i < 3 && api.S.mode === "controls"; i++) { step(25); api.press("a"); step(2); }
}
function clearMessages(t) { for (let i = 0; i < 12 && t.api.S.msg; i++) { t.api.press("a"); t.step(16); } }
function talkTo(t, x, y) {
  const { api, step } = t;
  api.S.p.x = x; api.S.p.y = y; api.press("a"); step(2);
  for (let i = 0; i < 60 && api.S.mode === "dialog"; i++) { api.press("a"); step(4); }
}
function teleport(t, key) { const [x, y] = key.split(",").map(Number); t.api.S.rx = x; t.api.S.ry = y; t.api.S.mode = "play"; }

console.log("Shadow Keep tests");

test("boots to the title screen", () => {
  const t = boot();
  expect(t.api.S.mode === "title", "mode was " + t.api.S.mode);
  t.step(10);
});

test("start goes through name entry, intro, controls card, then play", () => {
  const t = boot();
  t.api.press("a"); t.step(2);
  expect(t.api.S.mode === "entry", "expected entry, got " + t.api.S.mode);
  startGame(t);
  expect(t.api.S.mode === "play", "expected play, got " + t.api.S.mode);
});

test("first room fact waits for A, then clears", () => {
  const t = boot(); startGame(t);
  expect(t.api.S.msg && t.api.S.msg.pause, "no paused fact on arrival");
  t.step(200);
  expect(t.api.S.msg, "fact disappeared without A");
  t.api.press("a"); t.step(20);
  expect(!t.api.S.msg, "fact did not clear after A");
});

test("room fact and enemy tip never overlap; each fact appears once", () => {
  const t = boot(); startGame(t); clearMessages(t);
  const seen = [];
  const go = (dx) => {
    const p = t.api.S.p; p.y = 80; p.x = dx < 0 ? 2 : 16 * 16 - 12;
    for (let i = 0; i < 40 && !t.api.S.trans; i++) { t.api.keys.left = dx < 0; t.api.keys.right = dx > 0; t.step(1); }
    t.api.keys.left = t.api.keys.right = false; t.step(30);
  };
  go(-1); // into catacombs
  expect(t.api.S.msg && t.api.S.msg.kind === "room", "expected room fact first");
  seen.push(t.api.S.msg.body);
  expect(t.api.S.queue.length >= 1, "enemy tip should be queued behind the fact");
  t.api.press("a"); t.step(20);
  expect(t.api.S.msg && t.api.S.msg.kind === "tip", "enemy tip should follow the fact");
  t.api.press("a"); t.step(20);
  expect(!t.api.S.msg, "tip did not clear");
  go(1); clearMessages(t); go(-1);
  expect(!t.api.S.msg || !t.api.S.msg.body, "revisit should not repeat the fact");
});

test("enemies freeze while a paused message is up", () => {
  const t = boot(); startGame(t); clearMessages(t); teleport(t, "0,1");
  const e = t.api.room().enemies[0]; const x = e.x, y = e.y;
  t.api.S.p.x = 40; t.api.S.p.y = 40;
  t.api.S.queue.push({ kind: "tip", title: "TEST", body: "x", pause: true });
  t.step(60);
  expect(e.x === x && e.y === y, "enemy moved during pause");
});

test("dialogue pages never exceed three lines", () => {
  const t = boot(); startGame(t); clearMessages(t);
  const S = t.api.S;
  S.p.x = 112; S.p.y = 60; t.api.press("a"); t.step(2);
  expect(S.mode === "dialog", "talking to the CISO should open dialogue");
  for (const page of S.dialog.lines) {
    const n = t.api.wrap(page.t, 230).length;
    expect(n <= 3, `page has ${n} lines: "${page.t}"`);
  }
  for (let i = 0; i < 60 && S.mode === "dialog"; i++) { t.api.press("a"); t.step(4); }
  expect(S.gear.lantern, "CISO should give Detect AI");
});

test("B spin kills a goblin in one hit and has a cooldown", () => {
  const t = boot(); startGame(t); clearMessages(t); teleport(t, "0,1"); t.api.S.msg = null; t.api.S.queue.length = 0;
  const e = t.api.room().enemies[0]; t.api.S.p.x = e.x + 4; t.api.S.p.y = e.y + 16; t.api.S.p.inv = 999;
  t.api.press("b"); t.step(20);
  expect(!e.alive, "goblin survived");
  t.api.press("b"); t.step(1);
  expect(t.api.S.p.spin === 0, "spin should be on cooldown");
});

test("vendor gate: correct calls earn the seal", () => {
  const t = boot(); startGame(t); clearMessages(t);
  t.api.S.gear.lantern = true; teleport(t, "1,2"); t.api.S.msg = null; t.api.S.queue.length = 0;
  talkTo(t, 131, 88);
  expect(t.api.S.mode === "vendor", "expected vendor mode, got " + t.api.S.mode);
  for (let guard = 0; guard < 6000 && t.api.S.mode === "vendor"; guard++) {
    const v = t.api.S.vg;
    if (v.phase === "decide") { const ven = v.list[v.i]; t.api.press(!ven.ai || (ven.disc && ven.test) ? "a" : "b"); }
    else if (v.phase === "end" && v.t > 45) t.api.press("a");
    t.step(1);
  }
  expect(t.api.S.vendorSeal && t.api.S.vendorBest === 8, "seal " + t.api.S.vendorSeal + " best " + t.api.S.vendorBest);
});

test("full run: assets, Cranium Mode, both bosses, report", () => {
  const t = boot(); startGame(t); clearMessages(t);
  const S = t.api.S;
  S.gear = { lantern: true, blade: true, shield: true };
  for (const [k, r] of Object.entries(S.rooms)) {
    teleport(t, k);
    for (const o of [r.model, r.scroll].filter(Boolean)) { S.p.x = o.tx * 16 + 3; S.p.y = o.ty * 16 + 3; S.p.inv = 999; t.step(3); }
    while (S.mode === "transform") t.step(1);
    S.msg = null; S.queue.length = 0;
  }
  expect(S.found === t.api.NASSET, "found " + S.found);
  expect(S.cranium, "Cranium Mode should be on");
  teleport(t, "1,1"); S.p.x = 123; S.p.y = 20;
  for (let i = 0; i < 40; i++) { t.api.keys.up = true; t.step(1); } t.api.keys.up = false;
  expect(S.rx === 1 && S.ry === 0, "should be in the Arena");
  for (let i = 0; i < 400 && S.mode !== "dialog"; i++) t.step(1);
  for (let i = 0; i < 60 && S.mode === "dialog"; i++) { t.api.press("a"); t.step(4); }
  expect(S.boss.active, "boss should be active");
  clearMessages(t);
  S.xr = 100; t.api.press("c"); t.step(2);
  expect(S.xray > 0, "AgentSensor scan should fire");
  for (let n = 0; !S.boss.dead && n < 500; n++) { S.boss.shield = false; S.p.inv = 999; S.p.x = S.boss.x - 5; S.p.y = S.boss.y + 12; S.p.face = "up"; S.p.cd = 0; S.p.atk = 0; t.api.press("a"); t.step(15); S.msg = null; S.queue.length = 0; }
  expect(S.boss.dead, "Rogue Model should die");
  for (let i = 0; i < 500 && S.mode !== "dialog"; i++) t.step(1);
  for (let i = 0; i < 60 && S.mode === "dialog"; i++) { t.api.press("a"); t.step(4); }
  expect(S.hydra.active, "Hydra should be active");
  for (let n = 0; !S.hydra.dead && n < 3000; n++) {
    const h = S.hydra; S.p.inv = 999; S.msg = null; S.queue.length = 0;
    const hd = h.heads.find((x) => x.alive);
    const [tx, ty] = hd ? [hd.x, hd.y] : [h.x, h.y + 4];
    S.p.x = tx - 5; S.p.y = ty + 10; S.p.face = "up"; S.p.cd = 0; S.p.atk = 0; t.api.press("a"); t.step(15);
  }
  expect(S.hydra.dead, "Hydra should die");
  t.step(300);
  expect(S.mode === "win" && S.final && S.final.score > 3000, "expected win with score, got " + S.mode);
});

test("hard mode: fewer hearts, death posts progress, respawn works", () => {
  const t = boot(); t.api.PLAYER.tag = "HARD"; t.api.PLAYER.co = "QA";
  t.api.newGame("intro", true); for (let i = 0; i < 8 && t.api.S.mode !== "play"; i++) { t.step(25); t.api.press("a"); t.step(2); }
  const S = t.api.S; clearMessages(t);
  expect(S.p.max === 2, "hard mode max hearts " + S.p.max);
  S.found = 3; teleport(t, "0,1"); S.p.x = 60; S.p.y = 50;
  for (let i = 0; i < 3000 && S.mode !== "over"; i++) { S.p.inv = 0; t.step(1); if (S.mode === "dialog") { S.mode = "play"; S.dialog = null; } S.msg = null; S.queue.length = 0; }
  expect(S.mode === "over", "player should eventually die");
  expect(S.postedBest > 0, "death should post a progress score");
  t.step(60); t.api.press("a"); t.step(2);
  expect(S.mode === "play" && S.rx === 1 && S.ry === 1, "respawn at Citadel");
});

test("reduce effects disables screen shake", () => {
  const t = boot(); startGame(t);
  t.api.setCalm(false); t.api.shake(6);
  expect(t.api.S.shake > 0, "shake should work with full effects");
  t.api.S.shake = 0; t.api.setCalm(true); t.api.shake(6);
  expect(t.api.S.shake === 0, "shake should be off with reduced effects");
});

test("finished runs include the clear bonus", () => {
  const t = boot(); startGame(t);
  expect(t.api.computeFinal().score >= 3000, "a finished run includes the clear bonus");
});

test("claude.ai build: leaderboard connects and the owner's leads panel opens", async () => {
  const subscribed = [];
  const db = {
    collection: (name) => ({
      orderBy: () => ({ limit: () => ({ onSnapshot: (ok) => { subscribed.push(name); ok({ docs: [] }); } }) }),
      limit: () => ({ get: async () => ({ docs: [] }) }),
      add: async () => ({}),
    }),
    doc: () => ({ set: async () => {} }),
  };
  const services = { db, user: { isOwner: async () => true, id: async () => "u1" }, downloads: { save: async () => {} } };
  const before = rejections.length;
  const t = boot({ claude: { use: async (k) => services[k] } });
  for (let i = 0; i < 10; i++) await tick();
  expect(rejections.length === before, "init threw: " + rejections.slice(before).map(String).join("; "));
  expect(subscribed.includes("scores"), "never subscribed to the scores collection");
  expect(t.$("saveCard").hidden === false, "SAVE IMAGE should show when downloads exist");
  expect(t.$("leads").hidden === false, "owner should see the leads panel");
});

test("prompts name the keyboard key on desktop and the pad button on touch", () => {
  const kb = boot(); kb.drawn.length = 0; kb.step(70);
  expect(kb.drawn.some((s) => s.includes("PRESS Z / ENTER TO START")), "keyboard title should say Z / ENTER");
  expect(kb.drawn.includes("X · HARD MODE: OFF"), "keyboard hard-mode hint should say X");
  expect(!kb.drawn.some((s) => /PRESS A\b/.test(s)), "keyboard title still says PRESS A");
  const tc = boot({ touch: true }); tc.drawn.length = 0; tc.step(70);
  expect(tc.drawn.some((s) => s.includes("PRESS A TO START")), "touch title should say PRESS A");
  // Message badge and dialogue text follow the same rule.
  startGame(kb); kb.drawn.length = 0; kb.step(40);
  expect(kb.drawn.includes("PRESS Z"), "room fact badge should say PRESS Z, drew: " + kb.drawn.filter((s) => s.startsWith("PRESS")).join("|"));
  clearMessages(kb); const S = kb.api.S; S.p.x = 112; S.p.y = 60; kb.api.press("a"); kb.step(2);
  const said = S.dialog.lines.map((l) => l.t).join(" ");
  expect(said.includes("Strike with Z, spin with X"), "CISO dialogue should name Z and X");
});

test("keyboard: Z starts, the A key does not, and Tab is left to the browser", () => {
  const t = boot();
  let prevented = false;
  t.fire("window", "keydown", { code: "KeyA", target: page });
  t.step(3);
  expect(t.api.S.mode === "title", "A key should not start the game");
  t.fire("window", "keydown", { code: "Tab", target: page, preventDefault() { prevented = true; } });
  expect(!prevented, "Tab should not be swallowed");
  // Arrows still reach the game while a page button has focus; Space on it does not.
  const btn = { closest: (sel) => (sel.includes("button") ? {} : null) };
  t.fire("window", "keydown", { code: "ArrowLeft", target: btn });
  expect(t.api.keys.left, "arrow key ignored while a button had focus");
  t.fire("window", "keyup", { code: "ArrowLeft", target: btn });
  t.fire("window", "keydown", { code: "KeyZ", target: page });
  t.step(2);
  expect(t.api.S.mode === "entry", "Z should start the game, mode " + t.api.S.mode);
});

test("audio suspends while the tab is hidden and resumes when it returns", () => {
  const calls = [];
  class FakeAC {
    constructor() { this.state = "running"; this.currentTime = 0; }
    suspend() { calls.push("suspend"); this.state = "suspended"; return Promise.resolve(); }
    resume() { calls.push("resume"); this.state = "running"; return Promise.resolve(); }
  }
  const t = boot({ audio: FakeAC });
  t.fire("window", "keydown", { code: "ArrowUp", target: page }); // first input creates the context
  calls.length = 0;
  t.g.document.hidden = true; t.fire("document", "visibilitychange");
  expect(calls.join() === "suspend", "hidden tab should suspend audio, got " + calls.join());
  t.g.document.hidden = false; t.fire("document", "visibilitychange");
  expect(calls.join() === "suspend,resume", "visible tab should resume audio, got " + calls.join());
});

await runTests();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
