// Drives a lesson in the dev server's browser and logs when every sound was heard, for checking sound bugs by an
// agent. Load it after a page load and before the first tap, in place of silence-audio.js, which it loads itself:
//   await import("/tests/preview/lesson-driver.js")
//   await __open("English and its first books"); await __run()  — one lesson; every sound in window.__sounds with
//                                                                  `t` (start() called) and `heard` (when it played)
//   await __run({ interruptAtEnd: true })  — iOS-like: before the last Continue the AudioContext is interrupted, and
//                                            its resume() resolves only when the next sound asks again (issue #31)
//   __step(), __mark("label")  — one step at a time; a label in the log
// Answers the first option it sees and learns the right one from the reveal, so a requeued question comes back right.

await import("/tests/preview/silence-audio.js");
const S = window.__sounds;
const t = () => Math.round(performance.now());
const start = AudioBufferSourceNode.prototype.start;
// A source started on a paused context is silent until the context runs again: then it plays, late.
AudioBufferSourceNode.prototype.start = function (...a) {
  const r = start.apply(this, a);
  const entry = Object.assign(S.at(-1), { t: t(), paused: this.context.state !== "running" });
  // When it was heard: the end, by the context's clock, minus its length.
  this.addEventListener("ended", () => (entry.heard = Math.round(t() - entry.seconds * 1000)));
  return r;
};
window.__mark = (label) => S.push({ mark: label, t: t() });

// The user's report (#31): two sounds at once on the first answer of the next lesson, not on the taps in between.
// Modelled as: while interrupted, a resume() stays pending until the app calls resume() again, i.e. the next sound.
const ios = (window.__ios = { interrupted: false, pending: [], contexts: [] });
ios.interrupt = () => {
  ios.interrupted = true;
  ios.contexts.forEach((c) => c.suspend());
  window.__mark("interrupted");
};
const Base = window.AudioContext;
window.AudioContext = class extends Base {
  constructor(...a) {
    super(...a);
    ios.contexts.push(this);
  }
  get state() {
    return ios.interrupted ? "interrupted" : super.state;
  }
  resume() {
    if (!ios.interrupted) return super.resume();
    const p = new Promise((res) => ios.pending.push(res));
    if (ios.pending.length > 1) {
      ios.interrupted = false;
      window.__mark("resumed");
      super.resume().then(() => ios.pending.splice(0).forEach((res) => res()));
    }
    return p;
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vis = (el) => !!el && el.offsetParent !== null;
const all = (s) => [...document.querySelectorAll(s)].filter(vis);
const one = (s) => all(s)[0];
const button = (text) => all("button.primary").find((b) => b.textContent.trim() === text);
const front = () => one("section.lesson article.card h2")?.textContent;
const known = new Map();

window.__open = async (title) => {
  document.querySelector("nav button").click();
  await sleep(200);
  const find = () => all("ol.path button").find((x) => x.textContent.includes(title));
  for (const u of all("button.unit")) {
    if (find()) break;
    if (u.getAttribute("aria-expanded") !== "true") u.click();
    await sleep(80);
  }
  find().click();
  await sleep(300);
};

window.__step = async ({ interruptAtEnd = false } = {}) => {
  if (one("section.done")) return "done";
  if (button("Start")) return button("Start").click(), "start";
  const cont = one(".continue");
  if (cont) {
    const f = front();
    const r = all(".options button.right, .tiles button.right, .tiles button.missed").map((b) => b.textContent);
    if (f && r.length) known.set(f, r);
    const [done, total] = (one(".lesson-head .bar")?.getAttribute("aria-valuetext") ?? "").match(/\d+/g)?.map(Number) ?? [];
    await sleep(450);
    if (interruptAtEnd && done === total - 1) ios.interrupt();
    cont.click();
    return "continue";
  }
  if (one(".match")) {
    const [left, right] = [...one(".match").children];
    for (const a of [...left.querySelectorAll("button")]) {
      for (const b of [...right.querySelectorAll("button")]) {
        if (a.disabled) break;
        if (b.disabled) continue;
        a.click();
        await sleep(20);
        b.click();
        await sleep(450);
      }
    }
    await sleep(1500);
    return "match";
  }
  if (one(".options")) {
    const opts = all(".options button");
    const k = known.get(front());
    (opts.find((o) => k?.includes(o.textContent)) ?? opts[0]).click();
    return "choose";
  }
  if (one(".tiles")) {
    const n = Number(one(".tiles-count").textContent.match(/Pick (\d+)/)[1]);
    const k = known.get(front()) ?? [];
    const tiles = all(".tiles button");
    for (const x of [...tiles.filter((x) => k.includes(x.textContent)), ...tiles.filter((x) => !k.includes(x.textContent))].slice(0, n)) {
      x.click();
      await sleep(20);
    }
    await sleep(50);
    return button("Check").click(), "tiles";
  }
  if (one(".bank")) {
    for (let i = 0; i < 4; i++) {
      const chip = all(".bank .chip")[0];
      const slot = all(".slot.drop:not(.filled)")[0];
      if (!chip || !slot) break;
      chip.click();
      await sleep(30);
      slot.click();
      await sleep(30);
    }
    return button("Check").click(), "contrast";
  }
  if (one(".events button.event")) {
    for (const e of all(".events button.event:not(.chosen)")) {
      e.click();
      await sleep(20);
    }
    await sleep(30);
    return button("Check").click(), "order";
  }
  return "unknown";
};

window.__run = async (opts = {}, max = 80) => {
  const log = [];
  for (let i = 0; i < max; i++) {
    const s = await window.__step(opts);
    log.push(s);
    if (s === "done" || s === "unknown") break;
    await sleep(250);
  }
  return log;
};
