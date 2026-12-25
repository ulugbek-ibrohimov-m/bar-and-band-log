/* Bar & Band Log — core application */
const HIST = window.history;
const $ = s => document.querySelector(s);
const el = (t, text, p) => {
  const e = document.createElement(t);
  if (text != null) e.textContent = text;
  if (p) p.append(e);
  return e;
};
const ls = (k, v) => {
  try {
    if (v === undefined) return JSON.parse(localStorage.getItem(k));
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) {
    return null;
  }
};

/* Extension hooks for companion scripts (e.g. spotify.js) */
const appHooks = { onRender: [], onSet: [], onRest: [], onSave: [] };

/* IndexedDB photo storage (barband-media / photos) */
const mediaDB = (() => {
  let promise = null;
  const open = () => {
    if (promise) return promise;
    promise = new Promise((ok, no) => {
      if (!("indexedDB" in window)) return no(new Error("No IndexedDB"));
      const req = indexedDB.open("barband-media", 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("photos")) {
          req.result.createObjectStore("photos");
        }
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => { promise = null; no(req.error); };
    });
    return promise;
  };
  const run = (mode, fn) => open().then(db => new Promise((ok, no) => {
    const tx = db.transaction("photos", mode);
    const req = fn(tx.objectStore("photos"));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  }));
  return {
    put: (id, blob) => run("readwrite", s => s.put(blob, id)),
    get: id => run("readonly", s => s.get(id)),
    del: id => run("readwrite", s => s.delete(id))
  };
})();

let photoUrls = [];
let renderSeq = 0;

function releasePhotoUrls() {
  photoUrls.forEach(u => URL.revokeObjectURL(u));
  photoUrls = [];
}

function attachPhoto(img, ref) {
  if (!ref) return;
  if (ref.startsWith("data:")) {
    img.src = ref;
    return;
  }
  if (ref.startsWith("idb:")) {
    const seq = renderSeq;
    mediaDB.get(ref).then(blob => {
      if (!blob || seq !== renderSeq || !img.isConnected) return;
      const u = URL.createObjectURL(blob);
      photoUrls.push(u);
      img.src = u;
    }).catch(() => {});
  }
}

/* Web Audio rest-timer chime */
const soundOn = () => ls("sound") !== false;
let audioCtx = null;

function unlockAudio() {
  if (!soundOn()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  } catch (e) {}
}

function chime(force = false) {
  if (!force && !soundOn()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    [[587.33, 0, 0.18], [880, 0.16, 0.28]].forEach(([freq, offset, dur]) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    });
  } catch (e) {}
}

/* Core state */
let logs = [];
let ready = false;
let tab = "Home";
let step = 0;
let day = Object.keys(P)[0];
let draft = ls("draft") || {};
let sel = null;
let lastLog = 0;
let pendingFile = null;
let line = "";
let month = 0;
let filter = "All";
let opened = {};
let openCheck = false;
let picked = "";
let query = "";
let lastTab = "";
let shownTab = "";
let fullSlots = 0;

/* Corrupt localStorage safety guard */
try {
  const raw = localStorage.getItem("logs");
  if (raw && !Array.isArray(JSON.parse(raw))) throw 0;
} catch (e) {
  try { localStorage.setItem("logs_broken_" + Date.now(), localStorage.getItem("logs")); } catch (_) {}
}

const ui = ls("ui") || {};
const T = {};
let restId = 0;
let clockId = 0;
let dockKey = "";

const buzz = p => navigator.vibrate?.(p);
const nums = s => (String(s || "").match(/\d+/g) || []).map(Number);
const sum = a => (a || []).reduce((x, y) => x + y, 0);
const sorted = () => [...logs].sort((a, b) => b.t - a.t);
const today_ = () => new Date().toDateString();
const short = t => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const WK = t => {
  const d = new Date(t);
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 + 3) / 7);
};

let toastTimer;
const toast = t => {
  $("#toast").textContent = t;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("#toast").textContent = ""; }, 2000);
};

const calm = matchMedia("(prefers-reduced-motion: reduce)");
function anim(e, from = "translateY(8px)", ms = 240, delay = 0) {
  if (!e?.animate) return;
  e.animate(
    calm.matches ? [{ opacity: .4 }, { opacity: 1 }] : [{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }],
    { duration: calm.matches ? 120 : ms, delay: calm.matches ? 0 : delay, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }
  );
}

/* Theme & dynamic theme-color meta */
const theme = () => ls("theme") || "dark";
const darkQ = matchMedia("(prefers-color-scheme: dark)");
const setTheme = () => {
  const t = theme();
  const r = document.documentElement;
  if (t === "system") delete r.dataset.theme;
  else r.dataset.theme = t;
  let m = document.querySelector('meta[name="theme-color"]');
  if (!m) {
    m = document.createElement("meta");
    m.name = "theme-color";
    document.head.append(m);
  }
  m.content = (t === "system" ? darkQ.matches : t === "dark") ? "#0c0e11" : "#f3f2ec";
};
darkQ.addEventListener("change", setTheme);
setTheme();

/* UI state persistence (event-driven, no idle polling) */
const saveUi = () => ls("ui", {
  ...ls("ui"),
  tab, day, step, sel, T,
  seg: ui.seg, range: ui.range, ex: ui.ex, ed: ui.ed, edDay: ui.edDay
});
const saveDraft = () => {
  if (!ls("draft", draft)) toast("Phone storage failed: this entry isn’t saved");
};

/* Helpers for plans, equipment, schedule, unilateral sides */
const metaOf = n => META[n] || [n, "3 sets", 15];
const kindOf = n => n.includes("seconds") ? "hold" : n === "Max jumps" || n.includes("(jumps)") ? "jump" : metaOf(n)[2] <= 12 ? "strength" : "endurance";
const unit = n => ({ hold: " s", jump: " jumps" }[kindOf(n)] || " reps");
const maxOf = n => n.includes("seconds") ? 600 : 200;
const okSets = (n, a) => Array.isArray(a) && a.length <= 20 && a.every(x => Number.isInteger(x) && x > 0 && x <= maxOf(n));
const oneSide = n => n.includes("each leg") || n.includes("each side") || n.startsWith("Single-leg");
const restMs = n => ((ls("rest") || {})[n] || (ls("block") && PR[n]?.r) || 75) * 1000;
const heavy = n => /Backpack|gripper|curls/i.test(n);
const gear = k => (ls("gear") || {})[k] || { s: GEAR[k][1], spec: GEAR[k][2] };
const block = () => ls("block");
const progDay = k => DAYS[k][1].map(n => NEED[n] && gear(NEED[n][0]).s !== "owned" ? NEED[n][1] : n).map(metaOf);
const blockWeek = () => WK(Date.now()) - WK(block().start) + 1;
const plan = () => ls("plan") || { custom: {}, days: {}, alias: {} };
const hurt = () => !!ls("pain");
const sleepToday = () => parseFloat(ls("habit" + today_())?.s) || 0;
const sessions = n => sorted().filter(l => l.ex[n]?.length && l.t !== draft.id);
const pending = () => Object.keys(P).find(k => P[k].some(([n]) => nums(draft[k + n]).length));
const nextDay = () => {
  const l = sorted()[0];
  const k = Object.keys(P);
  return k[l ? (k.indexOf(l.day) + 1) % k.length : 0];
};
const listFor = d => [...P[d], ...(draft.id ? (draft.names || []).filter(n => !P[d].some(x => x[0] === n)).map(metaOf) : [])];
const all = () => [...new Set([...Object.values(P).flat().map(x => x[0]), ...logs.flatMap(l => Object.keys(l.ex))])];

function applyPlan() {
  const p = plan();
  for (const n in p.custom) {
    const top = p.custom[n].top;
    META[n] = [n, "3 sets, up to " + top, top];
    EQUIP[n] = "custom";
  }
  for (const n in p.rx || {}) {
    const x = p.rx[n];
    PR[n] = { r: 75, m: [], tip: "", ...PR[n], ...x };
    META[n] = [n, x.s + " × " + (x.lo === x.hi ? x.lo : x.lo + "–" + x.hi), x.hi];
  }
  for (const k in BASE) {
    P[k] = p.days[k]?.length ? p.days[k].map(metaOf) : ls("block") ? progDay(k) : [...BASE[k]];
  }
  step = Math.min(step, P[day].length - 1);
}

function canon() {
  const a = plan().alias || {};
  logs.forEach(l => {
    for (const o in a) {
      let n = a[o];
      const seen = new Set([o]);
      while (a[n] && !seen.has(n)) { seen.add(n); n = a[n]; }
      if (seen.has(n)) continue;
      for (const m of [l.ex, l.side]) {
        if (m && m[o]) { m[n] = m[o]; delete m[o]; }
      }
    }
  });
}

const hist = () => {
  const s = ls("sched");
  return s?.hist || (s ? [{ from: s.from || 0, days: s.days }] : []);
};
const schedAt = t => hist().filter(h => h.from <= t).at(-1)?.days || [1, 3, 5];
const weekStart = w => (w * 7 - 3) * 864e5 + 432e5;
const target = w => schedAt(weekStart(w)).length || 1;
const weekDays = () => {
  const c = {};
  logs.forEach(l => (c[WK(l.t)] = c[WK(l.t)] || new Set()).add(new Date(l.t).toDateString()));
  return c;
};
function streak() {
  const c = weekDays();
  let w = WK(Date.now()), n = 0;
  if (!(c[w]?.size >= target(w))) w--;
  while (c[w]?.size >= target(w)) { n++; w--; }
  return n;
}
function bestStreak() {
  const c = weekDays();
  const w = Object.keys(c).map(Number);
  let best = 0, run = 0;
  if (!w.length) return 0;
  for (let i = Math.min(...w); i <= WK(Date.now()); i++) {
    run = c[i]?.size >= target(i) ? run + 1 : i === WK(Date.now()) ? run : 0;
    best = Math.max(best, run);
  }
  return best;
}

const sides = k => [nums(draft[k + "|L"]), nums(draft[k + "|R"])];
function setSides(k, L, R) {
  draft[k + "|L"] = L.join(" ");
  draft[k + "|R"] = R.join(" ");
  draft[k] = L.slice(0, R.length).map((x, i) => Math.min(x, R[i])).join(" ");
  saveDraft();
}
function balance(name) {
  const s = sessions(name).find(l => l.side?.[name])?.side[name];
  if (!s) return "";
  const l = sum(s.L), r = sum(s.R), weak = l < r ? "Left" : "Right";
  return "Last time left " + s.L.join(", ") + " / right " + s.R.join(", ") +
    (Math.abs(l - r) > .1 * Math.max(l, r) ? ". " + weak + " is weaker: start there, and stop the other side at the same number." : ". Balanced.");
}

function score(d = new Date()) {
  const h = ls("habit" + d.toDateString()) || {};
  const sl = parseFloat(h.s);
  if (!(sl >= 0 && h.so && h.en)) return null;
  if (sl > 16 || ![1, 2, 3, 4, 5].includes(h.so) || ![1, 2, 3, 4, 5].includes(h.en)) return null;
  return Math.max(0, Math.min(100, Math.round(Math.min(sl / 8, 1) * 40 + (5 - h.so) / 4 * 30 + (h.en - 1) / 4 * 30)));
}

function fatigue() {
  const sc = [0, 1, 2, 3, 4, 5, 6].map(i => score(new Date(Date.now() - i * 864e5))).filter(x => x !== null);
  const drops = [...new Set(logs.flatMap(l => Object.keys(l.ex)))].filter(n => {
    const [a, b] = sessions(n);
    return a && b && a.t > Date.now() - 14 * 864e5 && a.load?.[n] === b.load?.[n] && sum(a.ex[n]) < .9 * sum(b.ex[n]);
  }).length;
  return { low: sc.length >= 2 && sum(sc) / sc.length < 60, drops };
}

function deload() {
  if (!block()) return false;
  if (ls("deload") === WK(Date.now())) return true;
  const f = fatigue();
  return f.drops >= 2 || (f.low && f.drops > 0);
}

/* Unified progression advisor (Athletic Build + classic 3-day plan) */
function advise(name) {
  if (hurt()) return { text: "Pain or illness reported today: no targets. Rest.", sets: [] };
  const p = PR[name];
  if (block() && p) {
    const [h, h2] = sessions(name);
    const own = nums((ls("tg") || {})[name]);
    const n = deload() ? Math.max(1, p.s - 1) : p.s;
    const fill = x => Array.from({ length: n }, (_, i) => x[i] ?? Math.min(...x));
    const sc = score();
    const out = (t, sets) => ({ text: t + (sets.length ? ": " + sets.join(", ") : ""), sets });
    if (sc !== null && sc < 45) return out("Recovery score " + sc + ": rest today", []);
    if (!h) return own.length ? out("Your target", own) : out("Baseline: " + p.s + " sets of " + p.lo + "–" + p.hi + ", stop with 2–3 reps left", []);
    const a = h.ex[name], w = h.load?.[name], r = h.rir?.[name], same = h2 && h2.load?.[name] === w;
    if (deload()) return out("Deload: fewer sets, same or lighter load, 3 reps left", fill(a));
    if (own.length) return out("Your target", own);
    if ((sc !== null && sc < 70) || (same && sum(a) < .9 * sum(h2.ex[name]))) return out("Recovery or performance is down, hold", fill(a));
    if (name.includes("(jumps)")) return out("Quality jumps, full rest", fill(a));
    if (a.length >= p.s && Math.min(...a) >= p.hi) {
      if (r >= 2) {
        return out(
          (heavy(name) && !name.includes("Band") ? "Add 1–2 kg (or next gripper level)" : "Use a harder variation, more band tension or a backpack") + ", restart at the low end",
          Array(n).fill(p.lo)
        );
      }
      return out("Top reached. Record 2+ reps left with good form to unlock more resistance", fill(a));
    }
    const s = fill(a);
    const i = s.indexOf(Math.min(...s));
    s[i] = Math.min(p.hi, s[i] + (name.includes("seconds") ? 5 : 1));
    return out(
      (a.length < p.s ? "Complete all sets. " : "") +
      (a.some(x => x < p.lo) ? "Some sets fell below " + p.lo + ": lighten if form broke. " : "") +
      "Next",
      s
    );
  }

  const h = sessions(name);
  const top = metaOf(name)[2];
  const own = nums((ls("tg") || {})[name]);
  const type = kindOf(name);
  const [a, b, c] = h.map(l => l.ex[name]);
  const tired = sleepToday() && sleepToday() < 6;
  if (!a) return { text: own.length ? "Your target: " + own.join(", ") : "First time: record a comfortable baseline.", sets: own };
  let sets = [...a], text;
  const down = b && sum(a) < .9 * sum(b);
  const twice = down && c && sum(b) < .9 * sum(c);
  const sc = score();
  const readyUp = b && Math.min(...a) >= top && Math.min(...b) >= top;
  const stall = c && sum(a) === sum(b) && sum(b) === sum(c);
  const low = () => sets.indexOf(Math.min(...sets));
  if (sc !== null && sc < 45) { sets = []; text = "Recovery score " + sc + ": rest today"; }
  else if (twice) { sets = a.slice(0, Math.max(2, a.length - 1)); text = "Two drops in a row: lighter deload session"; }
  else if (tired || down || (sc !== null && sc < 70)) text = "Recovery or recent performance is down. Hold steady or do one set less";
  else if (own.length) { sets = own; text = "Your target"; }
  else if (type === "jump") text = "Quality only: same jumps, full rest, soft landings";
  else if (type === "hold") {
    if (readyUp) text = "Held the goal twice. Harder version (" + HARD[name] + ")";
    else { sets[low()] = Math.min(top, sets[low()] + 5); text = "Build the shortest hold by up to 5 s"; }
  } else if (readyUp) {
    sets = sets.map(x => Math.ceil(x * .7));
    text = "Top reached twice. Harder version (" + (HARD[name] || "tighter band or slower lowering") + ")";
  } else if (Math.min(...a) >= top) {
    text = "Top of range. Repeat once before making it harder";
  } else if (stall && type === "strength") {
    text = "Same total 3 times. Keep the reps, lower in 3 seconds and rest longer";
  } else {
    const i = low();
    sets[i] = Math.min(top, sets[i] + (type === "endurance" ? 2 : 1));
    text = type === "endurance" ? "Add up to 2 reps to your weakest set" : "Add 1 clean rep to your weakest set";
  }
  if (oneSide(name)) text += " (start with the weaker leg, match it on the other)";
  return { text: text + (sets.length ? ": " + sets.join(", ") : ""), sets };
}

/* Workout clock (runs interval only while actively timing) */
const active = () => draft.start ? (draft.pausedAt || Date.now()) - draft.start - (draft.off || 0) : 0;
const clockText = () => {
  const s = Math.floor(active() / 1000);
  return "⏱ " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + (draft.pausedAt ? " (paused)" : "");
};
function syncClockTimer() {
  const running = !draft.id && !!draft.start && !draft.pausedAt;
  if (running && !clockId) {
    clockId = setInterval(() => {
      if (draft.id || !draft.start || draft.pausedAt) {
        clearInterval(clockId);
        clockId = 0;
        return;
      }
      document.querySelectorAll(".clock").forEach(e => { e.textContent = clockText(); });
    }, 1000);
  } else if (!running && clockId) {
    clearInterval(clockId);
    clockId = 0;
  }
}
function startClock() {
  if (draft.id) return;
  draft.start = draft.start || Date.now();
  if (draft.pausedAt) {
    draft.off = (draft.off || 0) + Date.now() - draft.pausedAt;
    delete draft.pausedAt;
  }
  syncClockTimer();
}
function clockBar(v) {
  if (draft.id || !draft.start) return;
  const r = el("div", null, v);
  r.className = "row";
  const c = el("b", clockText(), r);
  c.className = "clock";
  c.style.flex = 1;
  const b = el("button", draft.pausedAt ? "Resume workout" : "Pause workout", r);
  b.style.width = "auto";
  b.onclick = () => {
    if (draft.pausedAt) startClock();
    else { draft.pausedAt = Date.now(); stopRest(); syncClockTimer(); }
    saveDraft();
    render();
  };
}

/* Rest timers + dock (runs interval ONLY while a rest timer is actively counting down) */
const dock = el("div", null, document.body);
dock.id = "dock";
dock.hidden = true;

const left = k => T[k] ? (T[k].end ? T[k].end - Date.now() : T[k].left) : 0;

function paintRestButtons() {
  document.querySelectorAll(".rest").forEach(b => {
    const k = b.dataset.k;
    const r = Math.max(0, Math.ceil(left(k) / 1000));
    b.textContent = T[k] ? (T[k].end ? "Pause (" : "Resume (") + r + " s)" : "Start " + restMs(k) / 1000 + " s rest";
  });
}

function drawDock() {
  const k = Object.keys(T).find(x => T[x].end) || Object.keys(T)[0];
  dock.hidden = !k;
  document.body.classList.toggle("resting", !!k);
  if (!k) { dockKey = ""; return; }
  const id = k + !!T[k].end;
  if (id !== dockKey) {
    dockKey = id;
    dock.textContent = "";
    const d = el("div", null, dock);
    el("b", "", d);
    el("span", k, d);
    const add = (t, l, f) => {
      const b = el("button", t, dock);
      b.setAttribute("aria-label", l);
      b.onclick = () => { unlockAudio(); f(); paintRestButtons(); drawDock(); saveUi(); };
    };
    add(T[k].end ? "Pause" : "Resume", T[k].end ? "Pause rest" : "Resume rest", () => {
      if (T[k].end) pauseRest(k);
      else startRest(k, T[k].left);
    });
    add("+15", "Add 15 seconds", () => {
      if (T[k].end) T[k].end += 15000;
      else T[k].left += 15000;
    });
    add("✕", "Stop rest", () => stopRest(k));
  }
  const s = Math.max(0, Math.ceil(left(k) / 1000));
  dock.querySelector("b").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + (T[k].end ? "" : " paused");
  if (T[k].end) {
    dock.style.setProperty("--p", Math.min(100, Math.max(0, left(k) / restMs(k) * 100)) + "%");
  }
}

function stopRestIntervalIfIdle() {
  if (restId && !Object.values(T).some(t => t.end)) {
    clearInterval(restId);
    restId = 0;
  }
}

function pauseRest(k) {
  if (!T[k]?.end) return;
  T[k] = { left: Math.max(1000, left(k)) };
  stopRestIntervalIfIdle();
  paintRestButtons();
  drawDock();
  saveUi();
}

function stopRest(k) {
  if (k) delete T[k];
  else for (const x in T) delete T[x];
  stopRestIntervalIfIdle();
  paintRestButtons();
  drawDock();
  saveUi();
  document.querySelectorAll(".rest").forEach(b => anim(b, "scale(.94)"));
}

function startRest(k, ms = restMs(k)) {
  unlockAudio();
  T[k] = { end: Date.now() + ms };
  if (!restId) {
    restId = setInterval(() => {
      let changed = false;
      for (const x in T) {
        if (T[x].end && Date.now() >= T[x].end) {
          delete T[x];
          changed = true;
          buzz([300, 100, 300]);
          chime();
          toast(x + ": rest over");
        }
      }
      paintRestButtons();
      drawDock();
      stopRestIntervalIfIdle();
      if (changed) saveUi();
    }, 250);
  }
  paintRestButtons();
  drawDock();
  saveUi();
  anim($("#dock:not([hidden])"), "translateY(12px)");
  document.querySelectorAll(".rest").forEach(b => anim(b, "scale(.94)"));
  appHooks.onRest.forEach(fn => fn(k, ms));
}

function rest(box, k) {
  const r = el("div", null, box);
  r.className = "row";
  const b = el("button", "", r);
  b.className = "rest";
  b.dataset.k = k;
  b.onclick = () => {
    unlockAudio();
    if (T[k]?.end) pauseRest(k);
    else startRest(k, T[k]?.left);
  };
  const z = el("button", "Reset", r);
  z.style.width = "35%";
  z.onclick = () => stopRest(k);
  paintRestButtons();
}

/* Movement SVG demo */
function demo(box, name, includeList = true) {
  const h = H[name];
  if (!h) return null;
  const an = (a, x, y) => `<animate attributeName="${a}" dur="2.4s" repeatCount="indefinite" values="${x};${y};${y};${x}" keyTimes="0;.45;.6;1"/>`;
  const [ax, ay] = h[0].split(" "), [bx, by] = h[3].split(" ");
  const w = el("div", null, box);
  w.className = "demo";
  w.innerHTML = `<svg viewBox="-2 -6 104 104" role="img" aria-label="${name} movement" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path stroke="#8a97a5" d="${h[2]}">${an("d", h[2], h[5])}</path><path stroke="currentColor" d="${h[1]}">${an("d", h[1], h[4])}</path><circle r="6" fill="currentColor" cx="${ax}" cy="${ay}">${an("cx", ax, bx)}${an("cy", ay, by)}</circle></svg>`;
  if (includeList) {
    const o = el("ol", null, w);
    h[6].split("|").forEach(t => el("li", t, o));
  }
  return w;
}

/* Coach & roasts */
const turn = () => {
  let b = ls("bag");
  if (!b?.length) {
    b = [1, 1, 1, 1, 1, 1, 1, 0, 0, 0];
    for (let i = 9; i; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
  }
  const x = b.pop();
  ls("bag", b);
  return !!x;
};

const cfg = () => {
  const c = ls("roast") || { on: true, lvl: 3, her: false };
  if (c.her && !c.v5) { c.lvl = 4; c.v5 = true; ls("roast", c); }
  c.freq = c.freq || "normal";
  return c;
};

function say(kind, x = {}) {
  const c = cfg();
  if (!c.on || hurt()) { line = ""; return; }
  const recent = ls("said") || [];
  const her = c.her && turn();
  const list = her
    ? HER[kind][Math.max(0, c.lvl - 2)].split("/")
    : R[kind].split(";;").filter(s => +s[0] === c.lvl).concat(R[kind].split(";;").filter(s => +s[0] < c.lvl)).map(s => s.slice(2));
  let from = list.filter(t => !recent.includes(t));
  if (!from.length) from = [...list].sort((a, b) => recent.indexOf(b) - recent.indexOf(a)).slice(0, 1);
  if (!her && from.includes(list[0])) from = [list[0]];
  const t = from[Math.floor(Math.random() * from.length)];
  ls("said", [t, ...recent].slice(0, 60));
  line = t.replace(/\{(\w+)\}/g, (m, k) => x[k] ?? "");
}

function coach() {
  const b = $("#coach");
  b.textContent = "";
  b.className = "";
  if (hurt()) {
    b.className = "ex";
    el("b", "Stop training for today.", b);
    el("p", "Sit down and rest. Don’t push through pain or dizziness. Chest pain, fainting or trouble breathing: call emergency services (103 in Uzbekistan) and tell someone near you. Sharp or lasting pain: see a doctor before training again.", b);
    const x = el("button", "I’m OK now: clear warning", b);
    let sure = false;
    x.onclick = () => {
      if (!sure) { sure = true; x.textContent = "Tap again only if symptoms are gone"; return; }
      ls("pain", "");
      render();
    };
    return;
  }
  if (tab !== "Progress" && line && cfg().on) {
    b.className = "ex";
    el("div", "💬 " + line, b);
    if (cfg().her) {
      el("button", "Too much today: turn Her Mode off", b).onclick = () => {
        const c = cfg();
        c.her = false;
        ls("roast", c);
        line = "";
        render();
      };
    }
  }
  if (tab === "Guide" || tab === "Today") {
    el("button", "Pain, dizzy or unwell", b).onclick = () => {
      ls("pain", today_());
      if (draft.start && !draft.pausedAt) { draft.pausedAt = Date.now(); syncClockTimer(); saveDraft(); }
      stopRest();
      line = "";
      render();
    };
  }
}

function pop() {
  const b = $("#coach");
  b.classList.remove("pop");
  void b.offsetWidth;
  b.classList.add("pop");
}

function onSet(name, n, done) {
  const old = sessions(name);
  const before = [...old.flatMap(l => l.ex[name]), ...done];
  const ref = old[0]?.ex[name][done.length];
  const count = sum(all().map(k => nums(draft[day + k]).length));
  const pr = old.length && n > Math.max(...before);
  const kind = pr ? "pr" : ref && n < ref ? "miss" : !done.length && !count ? "warm" : done.length === 2 ? "before" : "rest";
  if (pr || kind === "miss" || count % FREQ[cfg().freq] === 0) say(kind);
  else line = "";
  appHooks.onSet.forEach(fn => fn(name, n, done, pr));
  return pr;
}

function greet() {
  const l = sorted()[0];
  if (!l) return;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const days = Math.round((d - new Date(l.t).setHours(0, 0, 0, 0)) / 864e5);
  if (days >= 4) return say("back", { days });
  for (let i = 1; i < days; i++) {
    if (schedAt(+d - i * 864e5 + 432e5).includes(new Date(+d - i * 864e5).getDay())) return say("skip");
  }
}

/* Shared form & target controls */
function field(v, key, label, tag = "input") {
  const l = el("label", label, v);
  const i = el(tag, null, l);
  i.value = draft[key] || "";
  i.oninput = () => {
    draft[key] = i.value;
    if (key.startsWith(day)) startClock();
    saveDraft();
  };
  return i;
}

function ownTargetDetails(parent, name) {
  const d = el("details", null, parent);
  el("summary", "Set my own target", d);
  const i = el("input", null, d);
  const t = ls("tg") || {};
  i.value = t[name] || "";
  i.placeholder = "e.g. 8 8 7 (empty = automatic)";
  i.setAttribute("aria-label", "Own target for " + name);
  i.onchange = () => { const o = ls("tg") || {}; o[name] = i.value; ls("tg", o); render(); };
  const rs = el("input", null, el("label", "Rest seconds (30–300)", d));
  rs.type = "number";
  rs.value = restMs(name) / 1000;
  rs.onchange = () => {
    const x = Math.round(+rs.value);
    if (x >= 30 && x <= 300) { const o = ls("rest") || {}; o[name] = x; ls("rest", o); }
    else toast("Use 30 to 300 seconds");
    render();
  };
  return d;
}

function blockInputs(parent, name) {
  const p = PR[name];
  if (!block() || !p) return;
  [...(heavy(name) ? [["|W", "Load used (kg)", 200]] : []), ["|RIR", "Reps left in the tank, hardest set (0–10)", 10]].forEach(([key, label, max]) => {
    const i = el("input", null, el("label", label, parent));
    const k = day + name + key;
    i.inputMode = "decimal";
    i.value = draft[k] ?? "";
    i.onchange = () => {
      const x = parseFloat(i.value.replace(",", "."));
      if (i.value && !(x >= 0 && x <= max)) { toast("Use 0 to " + max); i.value = ""; delete draft[k]; }
      else draft[k] = i.value ? String(x) : "";
      saveDraft();
    };
  });
}

function targets(box, name, opts = {}) {
  const last = sessions(name)[0];
  if (last) el("small", "Previous: " + last.ex[name].join(", "), box);
  el("small", "Next: " + advise(name).text, box);
  if (oneSide(name) && balance(name)) el("small", balance(name), box);
  if (!opts.skipOwn) ownTargetDetails(box, name);
  const p = PR[name];
  if (block() && p) {
    el("small", p.tip + " Rest " + p.r + " s.", box);
    if (last?.load?.[name] != null) el("small", "Last load: " + last.load[name] + " kg", box);
    if (!opts.skipInputs) blockInputs(box, name);
  }
}

const extras = log => {
  for (const [f, key] of [["load", "|W"], ["rir", "|RIR"]]) {
    for (const n in log.ex) {
      const x = parseFloat(draft[log.day + n + key]);
      if (x >= 0) (log[f] = log[f] || {})[n] = x;
    }
  }
  return log;
};

/* Records, charts, and reusable cards */
function records() {
  const best = {}, tot = {}, ev = [];
  sorted().reverse().forEach(l => {
    for (const k in l.ex) {
      const m = Math.max(...l.ex[k]);
      const t = sum(l.ex[k]);
      if (best[k] != null && m > best[k]) ev.push({ t: l.t, text: k + " best set " + best[k] + " → " + m + unit(k) });
      if (tot[k] != null && t > tot[k]) ev.push({ t: l.t, text: k + " session total " + tot[k] + " → " + t + unit(k) });
      best[k] = Math.max(m, best[k] || 0);
      tot[k] = Math.max(t, tot[k] || 0);
      if (l.side?.[k]) {
        for (const x of ["L", "R"]) {
          const id = k + " " + (x === "L" ? "left" : "right");
          const sm = Math.max(...l.side[k][x]);
          if (best[id] != null && sm > best[id]) ev.push({ t: l.t, text: id + " best set " + best[id] + " → " + sm + unit(k) });
          best[id] = Math.max(sm, best[id] || 0);
        }
      }
    }
  });
  return ev;
}

function chart(v, title, labels, vals) {
  el("h2", title, v);
  if (!vals.some(x => x != null && x !== 0)) { el("small", "No data yet.", v); return; }
  const hi = Math.max(...vals) || 1;
  const w = 320 / vals.length;
  const d = el("div", null, v);
  d.innerHTML = `<svg viewBox="0 0 320 130" role="img">` + vals.map((x, i) => {
    const h = (x || 0) / hi * 90;
    const cx = i * w + w / 2;
    return `<rect x="${i * w + 2}" y="${108 - h}" width="${w - 4}" height="${h}" rx="3" fill="currentColor"/><g fill="currentColor" font-size="${vals.length > 8 ? 8 : 10}" text-anchor="middle"><text x="${cx}" y="${103 - h}">${x == null ? "–" : +(+x).toFixed(1)}</text><text x="${cx}" y="123">${labels[i]}</text></g>`;
  }).join("") + "</svg>";
  d.firstChild.setAttribute("aria-label", title + ": " + vals.join(", "));
}

function lineChart(v, title, pts, u) {
  el("h2", title, v);
  const have = pts.filter(p => p[1] != null);
  if (have.length < 2) {
    el("small", have.length ? "Latest: " + have[0][1] + u + ". One more entry draws a trend." : "Not recorded yet.", v);
    return;
  }
  const ys = have.map(p => p[1]);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const xy = have.map((p, i) => [10 + i * 300 / (have.length - 1), hi === lo ? 55 : 95 - (p[1] - lo) * 80 / (hi - lo)]);
  const d = el("article", null, v);
  d.innerHTML = `<svg viewBox="0 0 320 105" role="img"><polyline fill="none" stroke="currentColor" stroke-width="3" points="${xy.join(" ")}"/>${xy.map(p => `<circle fill="currentColor" r="3.5" cx="${p[0]}" cy="${p[1]}"/>`).join("")}</svg>`;
  d.firstChild.setAttribute("aria-label", title + ": " + ys.join(", "));
  const svg = d.firstChild;
  const out = el("b", "", d);
  svg.onclick = e => {
    const i = Math.max(0, Math.min(have.length - 1, Math.round(((e.clientX - svg.getBoundingClientRect().left) / svg.clientWidth * 320 - 10) / 300 * (have.length - 1))));
    out.textContent = have[i][0] + ": " + have[i][1] + u;
  };
  const diff = +(ys.at(-1) - ys[0]).toFixed(1);
  el("small", have[0][0] + " → " + have.at(-1)[0] + " · " + ys[0] + " → " + ys.at(-1) + u + " (" + (diff > 0 ? "+" : "") + diff + ")", d);
}

function seg(v, items, cur, set) {
  const s = el("div", null, v);
  s.className = "seg";
  items.forEach(([k, t]) => {
    const b = el("button", t, s);
    b.setAttribute("aria-pressed", k === cur);
    b.onclick = () => { set(k); saveUi(); render(); };
  });
}

function tiles2(v, rows) {
  const g = el("div", null, v);
  g.className = "grid2";
  rows.forEach(([a, b]) => {
    const d = el("div", null, g);
    el("b", a, d);
    el("small", b, d);
  });
}

function muscles(v) {
  const c = el("article", null, v);
  el("h2", "Sets per muscle this week", c);
  const rows = ["Side delts", "Lats", "Biceps", "Triceps", "Forearms", "Rear delts", "Upper back", "Chest", "Legs"].map(m => {
    const cnt = w => sum(logs.filter(l => WK(l.t) === w).map(l => sum(Object.entries(l.ex).filter(([n]) => PR[n]?.m.includes(m)).map(e => e[1].length))));
    return [m, cnt(WK(Date.now())), cnt(WK(Date.now()) - 1)];
  });
  const top = Math.max(1, ...rows.map(r => r[1]));
  rows.forEach(([m, a, b]) => {
    const r = el("div", null, c);
    r.className = "meter";
    el("span", m, r);
    const p = el("progress", null, r);
    p.max = top;
    p.value = a;
    p.setAttribute("aria-label", m);
    el("span", a + " (" + b + ")", r);
  });
  el("small", "Last week in brackets. This counts training done, not muscle growth.", c);
}

function detail(n) {
  const d = el("dialog", null, document.body);
  const a = sessions(n);
  d.setAttribute("aria-label", n);
  el("h2", n, d);
  if (a.length) {
    el("p", "Best set: " + Math.max(...a.flatMap(l => l.ex[n])) + unit(n) + ". Best session: " + Math.max(...a.map(l => sum(l.ex[n]))) + unit(n) + ".", d);
    const r = a.slice(0, 8).reverse();
    chart(d, "Session totals", r.map(l => new Date(l.t).toLocaleDateString(undefined, { day: "numeric", month: "short" })), r.map(l => sum(l.ex[n])));
    el("h2", "History", d);
    a.forEach(l => el("p", new Date(l.t).toLocaleDateString() + ": " + l.ex[n].join(", "), d));
  } else {
    el("p", "No sets saved for this exercise yet.", d);
  }
  el("button", "Close", d).onclick = () => d.close();
  d.onclose = () => d.remove();
  d.showModal();
  anim(d);
}

function win() {
  const w = el("div", null, document.body);
  w.id = "win";
  w.setAttribute("role", "status");
  el("span", "✓", w);
  el("div", "Workout saved", w);
  w.onclick = () => w.remove();
  setTimeout(() => w.remove(), 1600);
  buzz([80, 60, 160]);
  appHooks.onSave.forEach(fn => fn());
}

/* Home view (clean single-pass render) */
function blockCard(v) {
  const c = el("article", null, v);
  const b = block();
  el("h2", "Athletic Build", c);
  if (!b) {
    el("p", "Ongoing · no end date", c);
    el("button", "Start the programme", c).onclick = () => {
      if (pending() || draft.id) return toast("Save or clear your unfinished workout first");
      const p = plan();
      ls("block", { start: Date.now(), prev: p.days });
      p.days = {};
      ls("plan", p);
      applyPlan();
      step = 0;
      saveUi();
      render();
    };
    return;
  }
  const w = blockWeek();
  const next = nextDay();
  el("p", "Week " + w + " · " + (deload() ? "deload" : w === 1 ? "baseline" : "progressing"), c);
  el("p", "Next: " + next + " (" + DAYS[next][0] + ")", c);
  el("button", ls("deload") === WK(Date.now()) ? "Cancel my deload week" : "I’m worn out: deload this week", c).onclick = () => {
    ls("deload", ls("deload") === WK(Date.now()) ? 0 : WK(Date.now()));
    render();
  };
  const d = el("details", null, c);
  el("summary", "Warm-up and safety", d);
  [
    "Easy rope 3–5 min, arm circles, 10 slow squats, one light set of the first exercise.",
    "Bands: anchor only to a solid fixed post or a proper door anchor on the closing side of a shut, locked door. Check the band for nicks first.",
    "Backpack: zip it shut and check straps. Start light.",
    "Stop for sharp pain or dizziness and use the pain button."
  ].forEach(t => el("p", t, d));
  el("button", "Stop programme (history stays)", d).onclick = () => {
    if (pending() || draft.id) return toast("Save or clear your unfinished workout first");
    const p = plan();
    p.days = block().prev || {};
    ls("plan", p);
    ls("block", null);
    applyPlan();
    step = 0;
    saveUi();
    render();
  };
}

function recovery(v) {
  const dk = d => "habit" + d.toDateString();
  const key = dk(new Date());
  const h = ls(key) || { p: 0, s: "" };
  const goal = ls("goal") || 100;
  h.list = h.list || (h.p ? [["Earlier", h.p]] : []);
  const save = () => { h.p = h.list.reduce((a, x) => a + x[1], 0); ls(key, h); render(); };
  const add = (n, g) => { if (g > 0 && g <= 200) { h.list.push([n, g]); save(); } };

  el("h2", "Protein today", v);
  const big = el("div", h.p + " / " + goal + " g", v);
  big.className = "big";
  const pr = el("progress", null, v);
  pr.max = goal;
  pr.value = h.p;
  el("small", h.p >= goal ? "Goal reached. Well done." : goal - h.p + " g to go", v);
  el("p", "Add food (approx.)", v);

  const g = el("div", null, v);
  g.className = "tiles";
  [["1 egg", 6], ["Milk, 250 ml", 8], ["Yogurt, 200 g", 8], ["Cooked beans or lentils, 1 cup", 16], ["Cooked chicken or meat, 100 g", 27], ["Bread, 1 slice", 3]].forEach(([n, x]) => {
    el("button", n + " +" + x + " g", g).onclick = () => add(n, x);
  });

  const r = el("div", null, v);
  r.className = "row";
  const c = el("input", null, r);
  c.inputMode = "numeric";
  c.placeholder = "Other grams";
  c.setAttribute("aria-label", "Other protein grams");
  el("button", "Add", r).onclick = () => add("Other", Number(c.value));

  h.list.forEach(([n, x], k) => {
    const row = el("div", null, v);
    row.className = "row";
    el("span", n + ", " + x + " g", row).style.flex = 1;
    const b = el("button", "Remove", row);
    b.style.width = "auto";
    b.onclick = () => { h.list.splice(k, 1); save(); };
  });

  const z = el("button", "Reset today’s protein", v);
  z.disabled = !h.list.length;
  let sure = false;
  z.onclick = () => {
    if (!sure) { sure = true; z.textContent = "Tap again to reset"; return; }
    h.list = [];
    save();
  };

  const gi = el("input", null, el("label", "Daily goal (g)", v));
  gi.type = "number";
  gi.value = goal;
  gi.onchange = () => { const n = Number(gi.value); if (n >= 40 && n <= 200) ls("goal", n); render(); };

  el("p", "Last 7 days: " + [6, 5, 4, 3, 2, 1, 0].map(a => {
    const d = new Date();
    d.setDate(d.getDate() - a);
    return (ls(dk(d))?.p || 0) >= goal ? "●" : "○";
  }).join(" ") + " (● = goal reached)", v);

  const sl = el("input", null, el("label", "Hours slept last night (aim for 8)", v));
  sl.inputMode = "decimal";
  sl.value = h.s;
  sl.onchange = () => {
    const x = parseFloat(sl.value.replace(",", "."));
    if (sl.value && !(x >= 0 && x <= 16)) { toast("Sleep must be 0–16 hours"); return; }
    h.s = sl.value ? String(x) : "";
    ls(key, h);
    render();
  };

  [["so", "Muscle soreness", "none", "very sore"], ["en", "Energy", "empty", "great"]].forEach(([f, t, a, b]) => {
    const q = el("select", null, el("label", t + " (1 = " + a + ", 5 = " + b + ")", v));
    ["–", 1, 2, 3, 4, 5].forEach(n => { el("option", n, q).value = n === "–" ? "" : n; });
    q.value = h[f] || "";
    q.onchange = () => { h[f] = +q.value || 0; ls(key, h); render(); };
  });

  const sc = score();
  el("h2", sc === null ? "Recovery score: fill in all three" : "Recovery score: " + sc + " / 100", v);
  el("p", hurt() ? "Pain or illness reported: rest, whatever the score." : sc === null ? "No recommendation until all three are filled in." : sc >= 70 ? "Train as planned." : sc >= 45 ? "Reduce: one set less, no new records." : "Rest today.", v);
  if (sc !== null) el("small", "Today: sleep " + Math.round(Math.min(h.s / 8, 1) * 40) + " + soreness " + (5 - h.so) * 7.5 + " + energy " + (h.en - 1) * 7.5, v);
  el("small", "Sleep up to 40 points (8 h = full), low soreness 30, energy 30. A rough guide, not medical advice. Never train through pain.", v);
  el("small", "Saved on this device.", v);
}

function home(v) {
  if (!ls("seen") && !logs.length) {
    const intro = el("article", null, v);
    el("h2", "How to use this", intro);
    el("p", "1. Start the guided workout. 2. Log each set. 3. Save at the end. Add your body weight once a week.", intro);
    el("button", "Got it", intro).onclick = () => { ls("seen", 1); render(); };
  }

  const now = new Date();
  const did = new Set(logs.map(l => new Date(l.t).toDateString()));
  const mon = new Date();
  mon.setHours(12, 0, 0, 0);
  mon.setDate(mon.getDate() - (mon.getDay() + 6) % 7);
  const planned = schedAt(Date.now()).includes(now.getDay());
  const doneToday = did.has(now.toDateString());
  const wkNow = WK(Date.now());
  const n = weekDays()[wkNow]?.size || 0;
  const goal = target(wkNow);
  const hr = now.getHours();
  const next = nextDay();

  const heroCard = el("div", null, v);
  heroCard.className = "today hero";
  el("small", (hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening") + " · " + now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }), heroCard);
  el("b", hurt() ? "Rest today" : doneToday ? "Done. Good work." : !planned ? "Rest day" : block() ? DAYS[next][0] : next.slice(3) + " day", heroCard);
  el("small", P[next].length + " exercises · next: " + next, heroCard);

  if (!hurt()) {
    const pk = !draft.id && pending();
    const go = el("button", pk ? "Resume unfinished workout: " + pk : "Start guided workout: " + next, heroCard);
    go.id = "save";
    go.onclick = () => {
      unlockAudio();
      day = pk || next;
      const i = P[day].findIndex(([nm]) => !nums(draft[day + nm]).length);
      step = Math.max(0, i);
      say("open");
      tab = pk && i < 0 ? "Today" : "Guide";
      saveUi();
      render();
      scrollTo(0, 0);
    };
  }

  const pulse = el("div", null, v);
  pulse.className = "pulse";
  const ring = el("div", null, pulse);
  ring.className = "ring";
  ring.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="52" stroke-dasharray="327" stroke-dashoffset="${327 * (1 - Math.min(1, n / goal))}" ${n ? "" : 'style="display:none"'}/></svg><div><b>${n}/${goal}</b>this week</div>`;
  const side = el("div", null, pulse);
  side.className = "stats stack";
  el("b", "" + streak(), side);
  el("span", "week streak · best " + bestStreak(), side);

  const w = el("div", null, pulse);
  w.className = "week";
  ["M", "T", "W", "T", "F", "S", "S"].forEach((x, i) => {
    const d = new Date(mon);
    d.setDate(mon.getDate() + i);
    const s = el("span", x, w);
    const m = el("i", d.getDate(), s);
    m.className = (did.has(d.toDateString()) ? "done" : schedAt(+d).includes(d.getDay()) ? "plan" : "") + (d.toDateString() === now.toDateString() ? " now" : "");
  });

  const ev = records().slice(-3).reverse();
  if (ev.length) {
    const rec = el("article", null, v);
    el("h2", "Recent records", rec);
    ev.forEach(e => el("div", "🏆 " + e.text, rec));
  }

  blockCard(v);

  el("h2", "Check-in", v);
  const list = el("div", null, v);
  list.className = "list";
  const check = el("details", null, list);
  check.className = "ex";
  check.open = openCheck;
  check.ontoggle = () => { openCheck = check.open; };
  el("summary", "Daily check-in: protein and recovery", check);
  recovery(check);
}

/* Guide / Train view (clean single-pass render) */
function guide(v) {
  const list = P[day];
  const [name, tgt, top] = list[step];
  const k = day + name;
  const done = nums(draft[k]);
  const last = sorted().find(l => l.ex[name]);
  const prev = last ? last.ex[name] : null;

  const bar = el("div", null, v);
  bar.className = "chips";
  bar.setAttribute("aria-label", "Exercises");
  list.forEach(([nm], i) => {
    const d = nums(draft[day + nm]).length;
    const b = el("button", (d ? "✓ " : "") + (i + 1) + (i === step ? ". " + nm : ""), bar);
    b.setAttribute("aria-label", nm + (d ? ", " + d + " sets done" : i === step ? ", current" : ", upcoming"));
    b.className = d ? "done" : "";
    b.setAttribute("aria-pressed", i === step);
    b.onclick = () => { step = i; sel = null; saveUi(); render(); };
  });

  el("h2", name.replace(/ \(.*\)/, ""), v);

  const slots = el("div", null, v);
  slots.className = "slots";
  const totalSlots = Math.max(parseInt(tgt) || 3, done.length);
  for (let i = 0; i < totalSlots; i++) {
    const sp = el("span", done[i] ?? i + 1, slots);
    sp.className = i < done.length ? "full" : i === done.length ? "cur" : "";
  }
  el("small", "Target " + tgt + (/each/.test(name) ? " per side" : ""), v).className = "next";

  const hasDemo = !!H[name];
  if (hasDemo) {
    const stage = el("div", null, v);
    stage.className = "stage";
    demo(stage, name, false);
    const side = el("div", null, stage);
    targets(side, name, { skipOwn: true, skipInputs: true });
    const cuesDet = el("details", null, side);
    el("summary", "Form cues", cuesDet);
    const ol = el("ol", null, cuesDet);
    ol.className = "cues";
    H[name][6].split("|").forEach(t => el("li", t, ol));
  } else {
    targets(v, name, { skipOwn: true, skipInputs: true });
  }

  blockInputs(v, name);
  clockBar(v);

  if (done.length) {
    el("p", "Tap a set to edit", v);
    const chips = el("div", null, v);
    chips.className = "row";
    chips.style.flexWrap = "wrap";
    done.forEach((x, i) => {
      const [L, R] = oneSide(name) ? sides(k) : [[], []];
      const txt = oneSide(name) && L[i] != null
        ? "✓ " + (i + 1) + ": L " + L[i] + " / R " + R[i]
        : "✓ " + (i + 1) + ": " + x + (prev?.[i] != null ? " (was " + prev[i] + ")" : "");
      const b = el("button", txt, chips);
      b.style.width = "auto";
      b.setAttribute("aria-pressed", sel === i);
      b.onclick = () => { sel = sel === i ? null : i; saveUi(); render(); };
    });
  }

  if (sel !== null && done[sel] != null) {
    const two = oneSide(name) && sides(k)[0][sel] != null;
    const vals = two ? sides(k).map(a => a[sel]) : [done[sel]];
    const r = el("div", null, v);
    r.className = "row";
    const ins = vals.map((x, j) => {
      const i = el("input", null, r);
      i.type = "number";
      i.value = x;
      i.setAttribute("aria-label", two ? (j ? "Right" : "Left") + " set " + (sel + 1) : "Set " + (sel + 1) + " value");
      return i;
    });
    const apply = del => {
      const a = ins.map(i => Math.round(+i.value));
      if (!del && !a.every(x => x > 0 && x <= maxOf(name))) return toast("Enter a valid number");
      const edit = (arr, x) => del ? arr.filter((o, j) => j !== sel) : arr.map((o, j) => j === sel ? x : o);
      if (two) {
        const [L, R] = sides(k);
        setSides(k, edit(L, a[0]), edit(R, a[1]));
      } else {
        draft[k] = edit(done, a[0]).join(" ");
        saveDraft();
      }
      sel = null;
      saveUi();
      render();
    };
    el("button", "Update", r).onclick = () => apply(false);
    el("button", "Delete set", r).onclick = () => apply(true);
  }

  const tg = advise(name).sets;
  let n = tg.length ? tg[Math.min(done.length, tg.length - 1)] : Math.round(top / 2) || 4;
  const nk = "n:" + k + done.length;
  n = Math.min(maxOf(name), Math.max(1, +draft[nk] || n));

  let lr = null;
  if (oneSide(name)) {
    lr = ["Left", "Right"].map(x => {
      const i = el("input", null, el("label", x + " side", v));
      i.type = "number";
      i.value = draft[nk + x] || n;
      i.oninput = () => { draft[nk + x] = i.value; saveDraft(); };
      return i;
    });
  } else {
    const r = el("div", null, v);
    r.className = "row";
    const minus = el("button", "−", r);
    const out = el("div", n, r);
    const plus = el("button", "+", r);
    out.className = "big";
    out.style.flex = 1;
    const keepN = () => { out.textContent = n; draft[nk] = n; saveDraft(); };
    minus.onclick = () => { n = Math.max(1, n - 1); keepN(); };
    plus.onclick = () => { n = Math.min(maxOf(name), n + 1); keepN(); };
  }

  const add = el("button", "Log this set", v);
  add.id = "save";
  add.onclick = () => {
    if (hurt() || Date.now() - lastLog < 800) return;
    unlockAudio();
    lastLog = Date.now();
    if (lr) {
      const a = lr.map(i => Math.round(+i.value));
      if (!a.every(x => x > 0 && x <= maxOf(name))) return toast("Enter both sides");
      const [L, R] = sides(k);
      n = Math.min(...a);
      startClock();
      const isPr = onSet(name, n, done);
      setSides(k, [...L, a[0]], [...R, a[1]]);
      sel = null;
      saveUi();
      render();
      toast("Set logged. Rest now.");
      startRest(name);
      if (isPr) pop();
      return;
    }
    startClock();
    sel = null;
    const isPr = onSet(name, n, done);
    draft[k] = [...done, n].join(" ");
    saveDraft();
    saveUi();
    render();
    toast("Set logged. Rest now.");
    startRest(name);
    if (isPr) pop();
  };

  rest(v, name);

  const m = el("div", null, v);
  m.className = "row";
  const back = el("button", "Previous", m);
  back.disabled = !step;
  back.onclick = () => { sel = null; stopRest(name); step--; saveUi(); render(); };
  el("button", step < list.length - 1 ? "Next exercise" : "Finish and save", m).onclick = () => {
    sel = null;
    stopRest(name);
    if (step < list.length - 1) step++;
    else tab = "Today";
    saveUi();
    render();
    scrollTo(0, 0);
  };

  const more = el("details", null, v);
  more.className = "ex";
  el("summary", "More options", more);
  ownTargetDetails(more, name);
  const u = el("div", null, more);
  u.className = "row";
  [["Remove last set", done.slice(0, -1)], ["Reset exercise", []]].forEach(([t, a]) => {
    const b = el("button", t, u);
    b.disabled = !done.length;
    b.onclick = () => {
      stopRest(name);
      if (oneSide(name)) {
        const [L, R] = sides(k);
        setSides(k, L.slice(0, a.length), R.slice(0, a.length));
      }
      draft[k] = a.join(" ");
      saveDraft();
      sel = null;
      saveUi();
      render();
    };
  });
  el("button", "Couldn’t finish my target", more).onclick = () => { say("miss"); coach(); scrollTo(0, 0); };

  el("p", step < list.length - 1 ? "Up next: " + list[step + 1][0] : "Last exercise", v).className = "next";
  el("button", "Exercise history", v).onclick = () => detail(name);
}

/* Today / Log view (clean single-pass render with collapsible cards) */
function today(v) {
  const week = weekDays()[WK(Date.now())]?.size || 0;
  el("p", week + " of " + target(WK(Date.now())) + " planned workouts this week", v);

  const d = el("div", null, v);
  d.className = "days";
  Object.keys(P).forEach(k => {
    const b = el("button", k, d);
    b.setAttribute("aria-pressed", k === day);
    b.disabled = !!draft.id && k !== day;
    b.onclick = () => { day = k; step = 0; sel = null; saveUi(); render(); };
  });

  clockBar(v);
  el("p", "Warm up: 5 min rope", v);

  const list = listFor(day);
  const firstOpen = Math.max(0, list.findIndex(([nm]) => !nums(draft[day + nm]).length));

  list.forEach(([name, tgt], i) => {
    const box = el("div", null, v);
    box.className = "ex";
    const k = day + name;
    const h = el("h2", name, box);
    const badge = el("span", "", h);
    badge.className = "badge";
    const isOpen = opened[k] ?? (i === firstOpen);
    box.classList.toggle("shut", !isOpen);
    h.tabIndex = 0;
    h.setAttribute("role", "button");
    h.setAttribute("aria-expanded", isOpen);

    const upd = () => {
      const s = nums(draft[k]).length;
      badge.textContent = (s ? "✓ " + s + " sets" : "") + (box.classList.contains("shut") ? " ▾" : " ▴");
    };
    const flip = () => {
      opened[k] = !box.classList.toggle("shut");
      h.setAttribute("aria-expanded", opened[k]);
      upd();
    };
    h.onclick = flip;
    h.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } };

    const how = el("details", null, box);
    el("summary", "How to do it", how);
    demo(how, name);
    rest(box, name);

    if (oneSide(name)) {
      ["L", "R"].forEach(x => {
        const inp = field(box, k + "|" + x, (x === "L" ? "Left" : "Right") + " (" + tgt + ")");
        inp.placeholder = "Each set, e.g. 10 10 9";
        inp.addEventListener("input", () => setSides(k, ...sides(k)));
      });
    } else {
      const inp = field(box, k, "Your reps (" + tgt + ")");
      inp.placeholder = "Each set, e.g. 6 6 5 4";
      inp.inputMode = "text";
    }
    targets(box, name);
    box.addEventListener("input", upd);
    upd();
  });

  field(v, "weight", "Body weight (kg)").inputMode = "decimal";
  field(v, "note", "How did it go? Keep the moment", "textarea");

  const c = el("button", draft.id ? "Cancel editing" : "Clear all entries", v);
  let ok = false;
  c.onclick = () => {
    if (!ok) { ok = true; c.textContent = "Tap again to confirm"; return; }
    stopRest();
    pendingFile = null;
    draft = draft.id
      ? ls("stash") || {}
      : Object.fromEntries(Object.entries(draft).filter(([k]) => Object.keys(P).some(d_ => d_ !== day && k.startsWith(d_))));
    syncClockTimer();
    saveDraft();
    render();
  };

  let file = pendingFile;
  {
    const l = el("label", "Photo (optional)", v);
    const f = el("input", null, l);
    f.type = "file";
    f.accept = "image/*";
    f.onchange = () => { file = pendingFile = f.files[0]; };
    if (file) el("small", "Selected: " + file.name, l);
  }

  const s = el("button", "Save workout", v);
  s.id = "save";
  s.disabled = !ready;
  const msg = el("small", "", v);

  s.onclick = async () => {
    if (hurt()) return;
    const ex = {}, side = {};
    let uneven = "";
    listFor(day).forEach(([name]) => {
      const a = nums(draft[day + name]);
      if (a.length) ex[name] = a;
      const [L, R] = sides(day + name);
      if (oneSide(name) && (L.length || R.length)) {
        if (L.length !== R.length || !okSets(name, L) || !okSets(name, R)) uneven = name;
        else side[name] = { L, R };
      }
    });
    if (uneven) { msg.textContent = "Enter the same number of valid left and right sets for " + uneven + "."; return; }
    if (!Object.keys(ex).length && !draft.note && !file && !draft.photo) { msg.textContent = "Add at least one set, a note or a photo."; return; }
    if (draft.id && !Object.keys(ex).length && !draft.note && !file && !draft.photo) { msg.textContent = "Empty. Use Delete in History instead."; return; }
    const w = parseFloat(String(draft.weight || "").replace(",", "."));
    if (draft.weight && !(w >= 30 && w <= 250)) { msg.textContent = "Body weight must be 30–250 kg."; return; }
    const bad = Object.keys(ex).find(k => !okSets(k, ex[k]));
    if (bad) { msg.textContent = "Check " + bad + ": up to 20 sets, each 1–" + maxOf(bad) + "."; return; }

    s.disabled = true;
    msg.textContent = "Saving…";
    const oldPhoto = logs.find(x => x.t === draft.id)?.photo;
    const isPr = Object.entries(ex).some(([k, a]) => sessions(k).length && Math.max(...a) > Math.max(...sessions(k).flatMap(l => l.ex[k])));
    let newPhotoId = null;

    try {
      const log = {
        t: draft.id || Date.now(),
        day,
        ex,
        ...(Object.keys(side).length ? { side } : {}),
        weight: parseFloat(String(draft.weight || "").replace(",", ".")) || null,
        note: draft.note || ""
      };
      if (draft.photo) log.photo = draft.photo;
      const ms = draft.id ? draft.dur : active();
      if (ms > 0 && ms < 108e5) log.dur = ms;

      if (file) {
        const bmp = await createImageBitmap(file);
        const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
        const cv = el("canvas");
        cv.width = Math.round(bmp.width * scale);
        cv.height = Math.round(bmp.height * scale);
        cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
        bmp.close?.();
        const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", 0.8));
        try {
          const id = "idb:" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
          await mediaDB.put(id, blob);
          log.photo = id;
          newPhotoId = id;
        } catch (_) {
          log.photo = cv.toDataURL("image/jpeg", 0.7);
        }
      }

      extras(log);
      const nextLogs = [...logs.filter(x => x.t !== log.t), log];
      if (!ls("logs", nextLogs)) throw new Error("Storage full");
      logs = nextLogs;

      if (oldPhoto && oldPhoto !== log.photo && oldPhoto.startsWith("idb:")) {
        mediaDB.del(oldPhoto).catch(() => {});
      }

      draft = draft.id
        ? ls("stash") || {}
        : Object.fromEntries(Object.entries(draft).filter(([k]) => Object.keys(P).some(d_ => d_ !== day && k.startsWith(d_))));
      syncClockTimer();
      saveDraft();
      pendingFile = null;
      setTimeout(win);
      stopRest();
      day = nextDay();
      step = 0;
      tab = "History";
      say(isPr ? "pr" : "done", { ex: "this workout", n: "A new best" });
      saveUi();
      render();
      toast("Workout saved");
      if (isPr) pop();
    } catch (e) {
      if (newPhotoId) mediaDB.del(newPhotoId).catch(() => {});
      s.disabled = false;
      msg.textContent = "Couldn’t save. Your entries are still here, so try again.";
    }
  };
}

/* History view (calendar + search + filter + cards) */
function calendar(v) {
  const d = el("details", null, v);
  d.className = "ex";
  d.open = calendar.open ?? true;
  d.ontoggle = () => { calendar.open = d.open; };
  el("summary", "Training calendar", d);

  const sch = { days: schedAt(Date.now()) };
  const first = new Date(logs.length ? Math.min(...logs.map(l => l.t)) : Date.now());
  first.setHours(0, 0, 0, 0);
  const m = new Date();
  m.setDate(1);
  m.setMonth(m.getMonth() + month);
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const nav = el("div", null, d);
  nav.className = "row";
  el("button", "‹", nav).onclick = () => { month--; picked = ""; render(); };
  el("b", m.toLocaleDateString(undefined, { month: "long", year: "numeric" }), nav).style.flex = 1;
  el("button", "›", nav).onclick = () => { month++; picked = ""; render(); };
  nav.querySelectorAll("button").forEach((b, i) => {
    b.style.width = "48px";
    b.setAttribute("aria-label", i ? "Next month" : "Previous month");
  });

  const g = el("div", null, d);
  g.className = "cal";
  "Mo Tu We Th Fr Sa Su".split(" ").forEach(x => el("small", x, g));
  for (let i = 0; i < (m.getDay() + 6) % 7; i++) el("span", "", g);

  const pr = new Set(records().map(e => new Date(e.t).toDateString()));
  let done = 0, planned = 0, missed = 0;

  const out = el("div", null, d);
  const showDay = dayNum => {
    out.textContent = "";
    const dt = new Date(m.getFullYear(), m.getMonth(), dayNum);
    const hit = logs.filter(l => new Date(l.t).toDateString() === dt.toDateString());
    el("p", short(+dt) + ": " + (
      hit.length
        ? hit.map(l => l.day + " · " + Object.values(l.ex).flat().length + " sets" + (l.dur ? " · " + Math.round(l.dur / 6e4) + " min" : "")).join("; ")
        : schedAt(+dt + 432e5).includes(dt.getDay()) ? "planned day, nothing logged" : "rest day"
    ), out);
  };

  for (const x = new Date(m); x.getMonth() === m.getMonth(); x.setDate(x.getDate() + 1)) {
    x.setHours(0, 0, 0, 0);
    const k = x.toDateString();
    const did = logs.some(l => new Date(l.t).toDateString() === k);
    const plan_ = schedAt(+x + 432e5).includes(x.getDay()) && x >= first;
    const miss = plan_ && !did && x < now;
    if (did) done++;
    if (plan_ && (x < now || did)) planned++;
    if (miss) missed++;
    const num = x.getDate();
    const cls = pr.has(k) ? "done rec" : did ? "done" : miss ? "miss" : plan_ ? "plan" : "";
    const sp = el("span", num, g);
    sp.className = cls;
    sp.tabIndex = 0;
    sp.setAttribute("aria-label", num + " " + (cls || "rest"));
    sp.onclick = () => { picked = num; showDay(num); };
    sp.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); picked = num; showDay(num); } };
  }
  if (picked) showDay(picked);

  el("p", done + " workouts, " + missed + " missed" + (planned ? ", " + Math.round((planned - missed) / planned * 100) + "% of planned days covered" : ""), d);
  el("small", "Filled: done · ringed: record · red: missed · outline: planned", d);
  el("p", "My training days:", d);

  const r = el("div", null, d);
  r.className = "days";
  [1, 2, 3, 4, 5, 6, 0].forEach(n => {
    const b = el("button", "Mo Tu We Th Fr Sa Su".split(" ")[(n + 6) % 7], r);
    b.style.padding = "6px 0";
    b.setAttribute("aria-pressed", sch.days.includes(n));
    b.onclick = () => {
      const days = sch.days.includes(n) ? sch.days.filter(x => x !== n) : [...sch.days, n];
      if (days.length > 5 || !days.length) { toast("Choose 1 to 5 training days"); return; }
      const from = new Date().setHours(0, 0, 0, 0);
      ls("sched", { days, from, hist: [...hist().filter(h => h.from < from), { from, days }] });
      render();
    };
  });
}

function history(v) {
  calendar(v);

  const q = el("input", null, v);
  q.type = "search";
  q.placeholder = "Search exercise or note";
  q.setAttribute("aria-label", "Search history");
  q.value = query;

  const bar = el("div", null, v);
  bar.className = "chips";
  ["All", ...Object.keys(P)].forEach(k => {
    const b = el("button", k, bar);
    b.setAttribute("aria-pressed", k === filter);
    b.onclick = () => { filter = k; render(); };
  });

  const latest = sorted()[0];
  if (latest) {
    const a = el("article", null, v);
    const by = t => Object.entries(latest.ex).filter(([n]) => (kindOf(n) === "hold" ? "hold" : kindOf(n) === "jump" ? "jump" : "rep") === t).flatMap(e => e[1]);
    el("h2", "Latest workout", a);
    el("p", Object.values(latest.ex).flat().length + " sets, " + sum(by("rep")) + " reps, " + sum(by("hold")) + " s held, " + sum(by("jump")) + " jumps" + (latest.dur ? ", " + Math.max(1, Math.round(latest.dur / 6e4)) + " min" : ""), a);
  }

  if (!logs.length) el("p", "No workouts yet.", v);

  const cards = [];
  sorted().forEach(l => {
    const a = el("article", null, v);
    const title = new Date(l.t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + ", day " + l.day;
    el("h2", title, a);
    for (const k in l.ex) {
      el("div", k + ": " + (l.side?.[k] ? "L " + l.side[k].L.join(", ") + " / R " + l.side[k].R.join(", ") : l.ex[k].join(", ")), a);
    }
    if (l.weight) el("small", l.weight + " kg", a);
    if (l.note) el("p", l.note, a);
    if (l.photo) {
      const i = el("img", null, a);
      i.alt = "Workout photo";
      attachPhoto(i, l.photo);
    }

    const row = el("div", null, a);
    row.className = "row";
    el("button", "Edit", row).onclick = () => {
      if (!draft.id) ls("stash", draft);
      pendingFile = null;
      draft = { names: Object.keys(l.ex), dur: l.dur, id: l.t, weight: l.weight ? String(l.weight) : "", note: l.note, photo: l.photo };
      for (const k in l.ex) draft[l.day + k] = l.ex[k].join(" ");
      for (const [f, key] of [["load", "|W"], ["rir", "|RIR"]]) {
        for (const k in l[f] || {}) draft[l.day + k + key] = String(l[f][k]);
      }
      for (const k in l.side || {}) {
        draft[l.day + k + "|L"] = l.side[k].L.join(" ");
        draft[l.day + k + "|R"] = l.side[k].R.join(" ");
      }
      saveDraft();
      syncClockTimer();
      day = l.day;
      tab = "Today";
      saveUi();
      render();
      scrollTo(0, 0);
    };

    const del = el("button", "Delete", row);
    let sure = false;
    del.onclick = async () => {
      if (!sure) { sure = true; del.textContent = "Tap again to delete"; return; }
      try {
        logs = logs.filter(x => x !== l);
        ls("logs", logs);
        if (l.photo && l.photo.startsWith("idb:")) await mediaDB.del(l.photo).catch(() => {});
        if (draft.id === l.t) { draft = ls("stash") || {}; saveDraft(); syncClockTimer(); }
      } catch (e) {
        toast("Delete didn’t fully finish. Reload and check.");
      }
      render();
    };

    a.hidden = filter !== "All" && !title.endsWith(filter);
    cards.push(a);
  });

  const applySearch = () => {
    query = q.value.toLowerCase();
    cards.forEach(a => {
      const matchesQuery = a.textContent.toLowerCase().includes(query);
      a.style.display = matchesQuery ? "" : "none";
    });
  };
  q.oninput = applySearch;
  applySearch();
}

/* Stats & Progress view */
function stats(v) {
  const wk = t => {
    const d = new Date(t);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return d.toDateString();
  };
  const weeks = [7, 6, 5, 4, 3, 2, 1, 0].map(i => { const d = new Date(); d.setDate(d.getDate() - 7 * i); return d; });
  const inW = d => logs.filter(l => wk(l.t) === wk(d));
  const counted = k => !["hold", "jump"].includes(kindOf(k));
  const reps = (a, k) => sum(a.flatMap(l => Object.entries(l.ex).filter(([n]) => k ? n === k : counted(n)).flatMap(e => e[1])));
  const now = inW(weeks[7]), was = inW(weeks[6]);
  const sets = a => a.flatMap(l => Object.values(l.ex).flat()).length;
  const flat = t => logs.flatMap(l => Object.entries(l.ex).filter(([n]) => t === "all" || (t === "rep" ? !["hold", "jump"].includes(kindOf(n)) : kindOf(n) === t)).flatMap(e => e[1]));

  const g = el("div", null, v);
  g.className = "tiles";
  [
    [logs.length, "workouts"],
    [flat("all").length, "sets"],
    [sum(flat("rep")), "total reps (volume)"],
    [sum(flat("hold")), "seconds held"],
    [sum(flat("jump")), "jumps"],
    [Math.round(sum(logs.map(l => l.dur || 0)) / 6e4), "minutes trained (timed only)"]
  ].forEach(([a, b]) => {
    const t = el("article", null, g);
    el("b", a, t);
    el("small", b, t);
  });

  const months = [5, 4, 3, 2, 1, 0].map(i => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return d; });
  chart(v, "Workouts per month", months.map(d => d.getMonth() + 1), months.map(d => logs.filter(l => new Date(l.t).toDateString().slice(4, 7) === d.toDateString().slice(4, 7) && new Date(l.t).getFullYear() === d.getFullYear()).length));

  el("h2", "This week vs last week", v);
  [["Workouts", now.length, was.length], ["Sets", sets(now), sets(was)], ["Total reps", reps(now), reps(was)], ...all().map(k => [k, reps(now, k), reps(was, k)])]
    .filter(r => r[1] || r[2])
    .forEach(([k, a, b]) => el("div", `${k}: ${a} vs ${b}${all().includes(k) ? unit(k) : ""} ${a > b ? "▲" : a < b ? "▼" : "="}`, v));

  const wl = weeks.map(d => d.getDate() + "/" + (d.getMonth() + 1));
  chart(v, "Weekly volume (reps)", wl, weeks.map(d => reps(inW(d))));
  chart(v, "Workouts per week", wl, weeks.map(d => inW(d).length));

  const kg = sorted().filter(l => l.weight).slice(0, 8).reverse();
  chart(v, "Body weight (kg)", kg.map(l => new Date(l.t).getDate()), kg.map(l => l.weight));

  const days = [...Array(10)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 9 + i); return d; });
  const hab = days.map(d => ls("habit" + d.toDateString()) || {});
  chart(v, "Protein, last 10 days (g)", days.map(d => d.getDate()), hab.map(h => h.p ?? null));
  chart(v, "Sleep, last 10 days (h)", days.map(d => d.getDate()), hab.map(h => h.s ? +h.s : null));

  el("h2", "Record timeline", v);
  const ev = records();
  ev.slice(-10).reverse().forEach(e => el("div", "🏆 " + new Date(e.t).toLocaleDateString() + ": " + e.text, v));
  if (!ev.length) el("small", "Beat a first result to start the timeline.", v);

  chart(v, "Recovery score, last 10 days", days.map(d => d.getDate()), days.map(d => score(d)));

  el("h2", "Achievements", v);
  const got = {}, seen = new Set(), best = {}, wks = {};
  let run = 0, lastW;
  sorted().reverse().forEach(l => {
    const day_ = new Date(l.t).toDateString();
    const w = WK(l.t);
    const give = (t, ok) => { if (ok && !got[t]) got[t] = l.t; };
    seen.add(day_);
    (wks[w] = wks[w] || new Set()).add(day_);
    if (wks[w].size === target(w) && lastW !== w) { run = lastW === w - 1 ? run + 1 : 1; lastW = w; }
    for (const k in l.ex) best[k] = Math.max(best[k] || 0, ...l.ex[k]);
    give("First workout", 1);
    give("First personal record", ev.some(e => e.t === l.t));
    [10, 25, 50, 100].forEach(x => give(x + " training days", seen.size >= x));
    [2, 4, 8].forEach(x => give(x + "-week streak (your schedule)", run >= x));
    give("10 pull-ups in a set", best["Pull-ups"] >= 10);
    give("20 push-ups in a set", best["Push-ups"] >= 20);
    give("30 s dead hang", best["Dead hang (seconds)"] >= 30);
    const m = new Date(l.t);
    give("Improved in " + m.toLocaleDateString(undefined, { month: "long", year: "numeric" }), ev.some(e => e.t === l.t));
  });
  [
    "First workout", "First personal record",
    ...[10, 25, 50, 100].map(x => x + " training days"),
    ...[2, 4, 8].map(x => x + "-week streak (your schedule)"),
    "10 pull-ups in a set", "20 push-ups in a set", "30 s dead hang",
    ...Object.keys(got).filter(k => k.startsWith("Improved"))
  ].forEach(t => el("div", got[t] ? "✅ " + t + ", " + new Date(got[t]).toLocaleDateString() : "⬜ " + t, v));
}

function measures(v, since) {
  el("h2", "Measurements", v);
  const list = ls("measure") || [];
  const fields = [["arm", "Arm"], ["chest", "Chest"], ["waist", "Waist"], ["shoulders", "Shoulders"]];
  const d = el("details", null, v);
  d.className = "ex";
  el("summary", "Add today (cm)", d);
  const ins = fields.map(([k, t]) => {
    const i = el("input", null, el("label", t, d));
    i.inputMode = "decimal";
    return [k, i];
  });
  el("button", "Save measurements", d).onclick = () => {
    const m = { t: Date.now() };
    for (const [k, i] of ins) {
      const x = parseFloat(i.value.replace(",", "."));
      if (i.value && !(x >= 10 && x <= 200)) return toast("Use 10 to 200 cm");
      if (x) m[k] = x;
    }
    if (Object.keys(m).length < 2) return toast("Enter at least one");
    const rest_ = (ls("measure") || []).filter(o => new Date(o.t).toDateString() !== new Date().toDateString());
    const old = (ls("measure") || []).find(o => new Date(o.t).toDateString() === new Date().toDateString());
    if (!ls("measure", [...rest_, { ...old, ...m }])) return toast("Storage failed");
    document.activeElement?.blur?.();
    render();
    toast("Saved");
  };
  fields.forEach(([k, t]) => {
    const pts = list.filter(o => o.t >= since && o[k]).map(o => [short(o.t), o[k]]);
    if (pts.length) lineChart(v, t, pts, " cm");
  });
  if (!list.length) el("small", "Not recorded yet.", v);
}

function progress(v) {
  const s = ui.seg || "Overview";
  const r = ui.range || "4";
  const since = r === "all" ? 0 : Date.now() - r * 7 * 864e5;
  const inR = sorted().filter(l => l.t >= since).reverse();

  seg(v, ["Overview", "Strength", "Body", "Activity", "Recovery"].map(x => [x, x]), s, k => { ui.seg = k; });
  if (["Strength", "Body", "Recovery"].includes(s)) {
    seg(v, [["1", "Week"], ["4", "Month"], ["13", "3 mo"], ["26", "6 mo"], ["all", "All"]], r, k => { ui.range = k; });
  }

  const w = WK(Date.now());
  const days = weekDays();

  if (s === "Overview") {
    const past = [1, 2, 3, 4].map(i => w - i).filter(i => logs.some(l => WK(l.t) <= i));
    tiles2(v, [
      [logs.length, "workouts"],
      [streak(), "week streak"],
      [(days[w]?.size || 0) + "/" + target(w), "this week"],
      [past.length ? Math.round(100 * sum(past.map(i => Math.min(days[i]?.size || 0, target(i)))) / sum(past.map(target))) + "%" : "–", past.length ? "consistency, " + past.length + " past wk" : "consistency: needs a full week"]
    ]);
    const wk = [7, 6, 5, 4, 3, 2, 1, 0].map(i => w - i);
    chart(v, "Sets per week", wk.map((x, i) => i === 7 ? "now" : "-" + (7 - i)), wk.map(x => sum(logs.filter(l => WK(l.t) === x).map(l => Object.values(l.ex).flat().length))));
  }

  if (s === "Strength") {
    const names = [...new Set(logs.flatMap(l => Object.keys(l.ex)))];
    if (!names.length) { el("p", "Save a workout to see progress.", v); return; }
    const n = names.includes(ui.ex) ? ui.ex : names[0];
    const pick_ = el("select", null, v);
    pick_.setAttribute("aria-label", "Exercise");
    names.forEach(x => { el("option", x, pick_).value = x; });
    pick_.value = n;
    pick_.onchange = () => { ui.ex = pick_.value; saveUi(); pick_.blur(); render(); };

    const h = sessions(n);
    const best = a => Math.max(...a);
    const u = unit(n);
    tiles2(v, [
      [h.length ? best(h.flatMap(l => l.ex[n])) : "–", "best set," + u],
      [h.length > 1 ? (d => (d > 0 ? "▲ +" : d < 0 ? "▼ " : "= ") + d)(sum(h[0].ex[n]) - sum(h[1].ex[n])) : "–", "total vs previous"]
    ]);
    if (h[0]) el("p", "Last: " + h[0].ex[n].join(", ") + (h[1] ? " · Before: " + h[1].ex[n].join(", ") : ""), v);

    const rows = inR.filter(l => l.ex[n]);
    lineChart(v, "Best set", rows.map(l => [short(l.t), best(l.ex[n])]), u);
    if (rows.some(l => l.load?.[n] != null)) lineChart(v, "Weight used", rows.map(l => [short(l.t), l.load?.[n] ?? null]), " kg");
    el("h2", "Sessions", v);
    rows.slice(-12).reverse().forEach(l => el("p", short(l.t) + ": " + l.ex[n].join(", ") + (l.load?.[n] != null ? " @ " + l.load[n] + " kg" : ""), v));
    el("h2", "Records", v);
    const ev = records().filter(e => e.text.startsWith(n)).slice(-5).reverse();
    ev.forEach(e => el("p", "🏆 " + short(e.t) + ": " + e.text.slice(n.length + 1), v));
    if (!ev.length) el("small", "No new record yet.", v);
  }

  if (s === "Body") {
    lineChart(v, "Body weight", inR.map(l => [short(l.t), l.weight || null]), " kg");
    measures(v, since);
  }

  if (s === "Activity") {
    const inW = x => logs.filter(l => WK(l.t) === x);
    const sets = a => a.flatMap(l => Object.values(l.ex).flat()).length;
    tiles2(v, [
      [inW(w).length + " vs " + inW(w - 1).length, "workouts: this vs last week"],
      [sets(inW(w)) + " vs " + sets(inW(w - 1)), "sets: this vs last week"]
    ]);
    const ms = [5, 4, 3, 2, 1, 0].map(i => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return d; });
    chart(v, "Workouts per month", ms.map(d => d.toLocaleDateString("en-GB", { month: "short" })), ms.map(d => logs.filter(l => {
      const x = new Date(l.t);
      return x.getMonth() === d.getMonth() && x.getFullYear() === d.getFullYear();
    }).length));
    muscles(v);
    const all_ = el("details", null, v);
    all_.className = "ex";
    el("summary", "All statistics and achievements", all_);
    stats(all_);
  }

  if (s === "Recovery") {
    const n = r === "all" ? 365 : r * 7;
    const ds = [...Array(+n)].map((_, i) => new Date(Date.now() - (n - 1 - i) * 864e5));
    const h = ds.map(d => [short(d), ls("habit" + d.toDateString())]);
    const get = f => h.map(([d, x]) => [d, x ? f(x) : null]);
    lineChart(v, "Protein", get(x => x.p || null), " g");
    lineChart(v, "Sleep", get(x => x.s ? +x.s : null), " h");
    lineChart(v, "Energy (1–5)", get(x => x.en || null), "");
    lineChart(v, "Soreness (1–5)", get(x => x.so || null), "");
    lineChart(v, "Recovery score", ds.map(d => [short(d), score(d)]), "");
  }
}

/* Settings & editors */
function planCard(v) {
  const d = el("details", null, v);
  d.className = "ex";
  el("summary", "My full plan", d);
  el("p", "Train on the days set in your History calendar. Start each day with 5 minutes of jump rope.", d);
  for (const k in P) {
    el("h2", "Day " + k, d);
    P[k].forEach(([n, t]) => el("div", n + ": " + t, d));
  }
  el("h2", "Rules", d);
  [
    "End most sets with 1–2 reps left.",
    "At the top of a rep range, make it harder: tighter band, slower lowering or a backpack with books.",
    "Jumps: full effort, rest 60–90 seconds. Halve them in weeks you play volleyball.",
    "Eat about 300 extra calories and about 100 g of protein a day. Aim to gain 0.5–1 kg a month.",
    "Sleep 8 hours.",
    "Check the bar and band anchor first. Stop if a joint feels sharp pain."
  ].forEach(t => el("p", t, d));
}

function editor(v) {
  const d = el("details", null, v);
  d.className = "ex";
  d.open = !!editor.open;
  d.ontoggle = () => { editor.open = d.open; };
  el("summary", "Edit exercises", d);
  if (pending() || draft.id) { el("p", "Save or clear your unfinished workout before editing the plan.", d); return; }

  const p = plan();
  const sel_ = (t, opts) => {
    const s = el("select", null, el("label", t, d));
    opts.forEach(([a, b]) => { el("option", b, s).value = a; });
    return s;
  };
  const commit = m => { ls("plan", p); applyPlan(); canon(); saveUi(); render(); toast(m); };

  const dy = sel_("Day", Object.keys(P).map(k => [k, k]));
  dy.value = editor.day || day;
  dy.onchange = () => { editor.day = dy.value; render(); };

  const names = P[dy.value].map(x => x[0]);
  const slot = sel_("Exercise", [...names.map((n, i) => [i, n]), [-1, "+ add to this day"]]);
  const eq = sel_("Equipment", ["any", "none", "band", "bar", "rope", "custom"].map(x => [x, x]));
  const to = sel_("Replace with", []);

  const fill = () => {
    const subs = (SUBS[names[slot.value]] || []).map(s => s.split("|")[0]);
    to.textContent = "";
    [...new Set([...subs, ...Object.keys(META)])]
      .filter(n => !p.custom[n]?.gone && !names.includes(n) && (eq.value === "any" || EQUIP[n] === eq.value))
      .forEach(n => { el("option", (subs.includes(n) ? "★ " : "") + n, to).value = n; });
  };
  slot.onchange = eq.onchange = fill;
  fill();

  el("button", "Replace / add", d).onclick = () => {
    if (!to.value) return;
    const a = [...names];
    if (+slot.value < 0) a.push(to.value);
    else a[slot.value] = to.value;
    p.days[dy.value] = a;
    commit("Plan updated. Old records are kept.");
  };
  el("button", "Remove from day", d).onclick = () => {
    if (+slot.value < 0 || names.length < 2) return;
    p.days[dy.value] = names.filter((n, i) => i != slot.value);
    commit("Removed. Old records are kept.");
  };
  el("button", "Restore default day", d).onclick = () => {
    delete p.days[dy.value];
    commit("Default day restored");
  };

  el("h2", "Custom exercises", d);
  const mine = sel_("Exercise to edit", [["", "New exercise"], ...Object.keys(p.custom).filter(n => !p.custom[n].gone).map(n => [n, n])]);
  const nm = el("input", null, el("label", "Name", d));
  const type = sel_("Measured in", [["", "reps"], [" (seconds)", "seconds"], [" (jumps)", "jumps"]]);
  const uni = sel_("Sides", [["", "both together"], [" (each side)", "left and right"]]);
  const top = el("input", null, el("label", "Goal per set", d));
  top.type = "number";
  top.value = 12;

  mine.onchange = () => {
    const n = mine.value;
    nm.value = n.replace(/ \((seconds|jumps|each side)\)/g, "");
    top.value = p.custom[n]?.top || 12;
    type.disabled = uni.disabled = !!n;
    type.value = n.match(/ \((seconds|jumps)\)/)?.[0] || "";
    uni.value = n.includes("(each side)") ? " (each side)" : "";
  };

  el("button", "Save exercise", d).onclick = () => {
    const base_ = nm.value.trim().slice(0, 40);
    const n = base_ + type.value + uni.value;
    const old = mine.value;
    const t = +top.value;
    if (!base_ || /[()|]/.test(base_) || !(t >= 1 && t <= (type.value === " (seconds)" ? 600 : 200))) {
      return toast("Enter a name without brackets and a sensible goal");
    }
    if (n !== old && (META[n] || all().includes(n))) return toast("That name is already used");
    p.custom[n] = { top: Math.round(t) };
    if (old && old !== n) {
      delete p.alias[n];
      p.alias[old] = n;
      p.custom[old].gone = 1;
      for (const k in p.days) p.days[k] = p.days[k].map(x => x === old ? n : x);
    }
    commit("Exercise saved");
  };

  el("button", "Delete exercise", d).onclick = () => {
    const n = mine.value;
    if (!n) return;
    p.custom[n].gone = 1;
    for (const k in BASE) {
      const a = P[k].map(x => x[0]).filter(x => x !== n);
      if (p.days[k]) p.days[k] = a.length ? a : undefined;
    }
    commit("Deleted. Past records are kept.");
  };
}

function targetsEditor(v) {
  const d = el("details", null, v);
  d.className = "ex";
  d.open = !!ui.ed;
  d.ontoggle = () => { ui.ed = d.open; saveUi(); };
  el("summary", "Order, sets and reps", d);
  if (pending() || draft.id) { el("p", "Save your unfinished workout first.", d); return; }

  const s = el("select", null, d);
  s.setAttribute("aria-label", "Workout day");
  Object.keys(P).forEach(k => { el("option", k, s).value = k; });
  s.value = ui.edDay && P[ui.edDay] ? ui.edDay : day;
  s.onchange = () => { ui.edDay = s.value; saveUi(); s.blur(); render(); };

  const k = s.value;
  const p = plan();
  const names = P[k].map(x => x[0]);
  const commit = () => { ls("plan", p); applyPlan(); step = 0; saveUi(); render(); };

  names.forEach((n, i) => {
    const row = el("div", null, d);
    row.className = "order";
    el("b", n, row);
    [[-1, "▲", "Move up "], [1, "▼", "Move down "]].forEach(([dir, g, l]) => {
      const b = el("button", g, row);
      b.setAttribute("aria-label", l + n);
      b.disabled = !names[i + dir];
      b.onclick = () => {
        const a = [...names];
        [a[i], a[i + dir]] = [a[i + dir], a[i]];
        p.days[k] = a;
        commit();
      };
    });
    const box_ = el("div", null, row);
    box_.className = "three";
    const cur = p.rx?.[n] || { s: PR[n]?.s ?? (parseInt(P[k][i][1]) || 3), lo: PR[n]?.lo ?? P[k][i][2], hi: PR[n]?.hi ?? P[k][i][2] };
    const ins = [["Sets", "s"], ["Min", "lo"], ["Max", "hi"]].map(([t, key]) => {
      const inp = el("input", null, el("label", t, box_));
      inp.type = "number";
      inp.value = cur[key];
      return inp;
    });
    ins.forEach(x => {
      x.onchange = () => {
        const [a, b, c] = ins.map(y => Math.round(+y.value));
        if (!(a >= 1 && a <= 10 && b >= 1 && c >= b && c <= 600)) return toast("Sets 1–10, min not above max");
        (p.rx = p.rx || {})[n] = { s: a, lo: b, hi: c };
        x.blur();
        commit();
      };
    });
  });
}

function gearCard(v) {
  const d = el("details", null, v);
  d.className = "ex";
  d.open = !!gearCard.open;
  d.ontoggle = () => { gearCard.open = d.open; };
  el("summary", "My equipment", d);
  for (const k in GEAR) {
    const g = gear(k);
    const s = el("select", null, el("label", GEAR[k][0], d));
    ["owned", "planned", "unavailable"].forEach(x => { el("option", x, s).value = x; });
    s.value = g.s;
    const i = el("input", null, d);
    i.value = g.spec;
    i.setAttribute("aria-label", GEAR[k][0] + " details");
    i.placeholder = "Levels or details";
    const put = () => {
      if (pending() || draft.id) { toast("Save your workout first"); return render(); }
      const all_ = ls("gear") || {};
      all_[k] = { s: s.value, spec: i.value.slice(0, 100) };
      ls("gear", all_);
      applyPlan();
      step = 0;
      saveUi();
      render();
    };
    s.onchange = i.onchange = put;
  }
}

function roastSettings(v) {
  const c = cfg();
  const d = el("details", null, v);
  d.className = "ex";
  el("summary", "Roast settings", d);
  const tick = (k, t) => {
    const l = el("label", null, d);
    const i = el("input", null, l);
    i.type = "checkbox";
    i.checked = c[k];
    l.append(" " + t);
    i.onchange = () => {
      c[k] = i.checked;
      if (k === "her" && i.checked) { c.lvl = 4; c.v5 = true; }
      ls("roast", c);
      line = "";
      render();
    };
    el("br", null, d);
  };
  tick("on", "Roasting on");
  tick("her", "Her Mode");

  const s = el("select", null, d);
  s.setAttribute("aria-label", "Roast intensity");
  ["Friendly (subtle)", "Savage (personal)", "Ruthless (brutal)", "Absolutely unhinged"].forEach((t, i) => {
    el("option", t, s).value = i + 1;
  });
  s.value = c.lvl;
  s.onchange = () => { c.lvl = +s.value; ls("roast", c); };

  const fq = el("select", null, el("label", "Message frequency", d));
  ["low", "normal", "often"].forEach(x => { el("option", x, fq).value = x; });
  fq.value = c.freq;
  fq.onchange = () => { c.freq = fq.value; ls("roast", c); };

  const out = el("div", null, d);
  el("button", "Preview messages", d).onclick = () => {
    out.textContent = "";
    const q = cfg();
    Object.keys(HER).forEach(k => {
      const t = q.her
        ? HER[k][Math.max(0, q.lvl - 2)].split("/")[0]
        : R[k].split(";;").filter(x => +x[0] <= q.lvl).at(-1).slice(2);
      el("p", k + ": " + t.replace("{days}", 5), out);
    });
  };
}

/* Backup & restore (embeds IndexedDB photos as Base64 on export, restores into IndexedDB on import) */
const asData = b => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = no;
  r.readAsDataURL(b);
});

async function exportData(m) {
  let missed = 0;
  const out = { v: 2, logs: [], store: {} };
  for (const l of sorted()) {
    const c = { ...l };
    if (c.photo) {
      if (c.photo.startsWith("idb:")) {
        try {
          const blob = await mediaDB.get(c.photo);
          if (!blob) throw 0;
          const bmp = await createImageBitmap(blob);
          bmp.close?.();
          c.photo = await asData(blob);
        } catch (e) {
          delete c.photo;
          missed++;
        }
      } else if (!c.photo.startsWith("data:")) {
        delete c.photo;
        missed++;
      }
    }
    out.logs.push(c);
  }
  try {
    Object.keys(localStorage)
      .filter(k => /^(habit|goal|tg|roast|rest|sched|plan|block|gear|measure|sound)/.test(k))
      .forEach(k => { out.store[k] = ls(k); });
  } catch (e) {}

  const name = "bar-band-backup.json";
  const data = JSON.stringify(out);
  if (JSON.parse(data).logs.length !== logs.length) {
    m.textContent = "Backup check failed. Nothing downloaded.";
    return;
  }
  try {
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const a = el("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    m.textContent = "Backup checked: " + out.logs.length + " of " + logs.length + " workouts, " +
      out.logs.filter(l => l.photo).length + " photos." +
      (missed ? " " + missed + " photos could not be included." : "");
  } catch (e) {
    m.textContent = "Download didn’t happen. Try again.";
  }
}

async function importData(text) {
  if (text.length > 25e6) throw new Error("File too large. Nothing was imported.");
  const j = JSON.parse(text);
  const bad = x =>
    !x || !Number.isFinite(x.t) || !P[x.day] || !x.ex || typeof x.ex !== "object" ||
    x.t < 15e11 || x.t > Date.now() + 864e5 ||
    !Object.entries(x.ex).every(([k, a]) => k.length <= 70 && okSets(k, a)) ||
    (x.side && !Object.entries(x.side).every(([k, v]) => x.ex[k] && v && okSets(k, v.L) && okSets(k, v.R) && v.L.length === v.R.length && x.ex[k].length === v.L.length && x.ex[k].every((n, i) => n === Math.min(v.L[i], v.R[i])))) ||
    (x.weight != null && !(x.weight >= 30 && x.weight <= 250)) ||
    String(x.note || "").length > 5000 ||
    (x.photo != null && !(String(x.photo).startsWith("data:image/") && x.photo.length < 3e6));

  if (!Array.isArray(j.logs) || j.logs.length > 3000 || j.logs.some(bad)) {
    throw new Error("The file is damaged or isn’t a Bar & Band backup. Nothing was imported.");
  }

  const seen = new Set(logs.map(l => l.t));
  const add = j.logs.filter(x => !seen.has(x.t) && seen.add(x.t));
  const blobs = new Map();
  for (const x of add) {
    if (x.photo) {
      try {
        const blob = await (await fetch(x.photo)).blob();
        const bmp = await createImageBitmap(blob);
        bmp.close?.();
        blobs.set(x.t, blob);
      } catch (e) {
        throw new Error("A photo in the file is damaged. Nothing was imported.");
      }
    }
  }

  const obj = o => !!o && typeof o === "object" && !Array.isArray(o);
  const str = n => typeof n === "string" && n.length > 0 && n.length <= 70;
  const every = (o, f) => obj(o) && Object.entries(o).every(([k, v]) => str(k) && f(v, k));
  const daysOk = a => Array.isArray(a) && a.length >= 1 && a.length <= 5 && new Set(a).size === a.length && a.every(n => [0, 1, 2, 3, 4, 5, 6].includes(n));
  const planOk = p =>
    obj(p) &&
    (p.rx === undefined || every(p.rx, x => x.s >= 1 && x.s <= 10 && x.lo >= 1 && x.hi >= x.lo && x.hi <= 600)) &&
    every(p.custom, (c, n) => c?.top >= 1 && c.top <= maxOf(n)) &&
    every(p.alias, (v, k) => {
      const seenA = new Set([k]);
      while (v !== undefined) {
        if (!str(v) || seenA.has(v)) return false;
        seenA.add(v);
        v = p.alias[v];
      }
      return true;
    }) &&
    every(p.days, (a, d) => !!BASE[d] && Array.isArray(a) && a.length > 0 && new Set(a).size === a.length && a.every(n => str(n) && (!!META[n] || !!p.custom[n])));

  const okStore = {
    measure: x => Array.isArray(x) && x.every(o => Number.isFinite(o?.t) && ["arm", "chest", "waist", "shoulders"].every(k => o[k] === undefined || (o[k] >= 10 && o[k] <= 200))),
    block: x => x === null || (obj(x) && Number.isFinite(x.start)),
    gear: x => every(x, g => ["owned", "planned", "unavailable"].includes(g?.s) && typeof g.spec === "string" && g.spec.length <= 100),
    goal: x => x >= 40 && x <= 200,
    plan: planOk,
    tg: x => every(x, v => typeof v === "string" && v.length <= 100),
    rest: x => every(x, n => n >= 30 && n <= 300),
    sound: x => typeof x === "boolean",
    roast: x => obj(x) && [1, 2, 3, 4].includes(x.lvl) && typeof x.on === "boolean" && typeof x.her === "boolean" && [undefined, "low", "normal", "often"].includes(x.freq),
    sched: x => obj(x) && daysOk(x.days) && (x.hist === undefined || (Array.isArray(x.hist) && x.hist.every((h, i) => Number.isFinite(h?.from) && daysOk(h.days) && (!i || h.from > x.hist[i - 1].from)))),
    habit: x => obj(x) && x.p >= 0 && x.p < 1000 && (!x.s || (+x.s >= 0 && +x.s <= 16)) && [x.so, x.en].every(n => n == null || [0, 1, 2, 3, 4, 5].includes(n)) && (x.list === undefined || (Array.isArray(x.list) && x.list.every(e => str(e?.[0]) && e[1] > 0 && e[1] <= 200)))
  };

  const typeOf = k => Object.keys(okStore).find(t => t === "habit" ? k.startsWith(t) : k === t);
  for (const [k, val] of Object.entries(j.store || {})) {
    if (typeOf(k) && !okStore[typeOf(k)](val)) throw new Error("Invalid setting in file: " + k + ". Nothing was imported.");
  }

  const made = [];
  const savedPhotoIds = [];
  try {
    for (const x of add) {
      const log = { t: x.t, day: x.day, ex: {}, weight: Number(x.weight) || null, note: String(x.note || "") };
      Object.assign(log.ex, x.ex);
      if (x.side) log.side = x.side;
      for (const f of ["load", "rir"]) {
        if (x[f] && Object.entries(x[f]).every(([n, q]) => log.ex[n] && q >= 0 && q <= 200)) log[f] = x[f];
      }
      if (x.dur > 0) log.dur = Number(x.dur);
      if (blobs.has(x.t)) {
        try {
          const id = "idb:" + x.t + "-" + Math.random().toString(36).slice(2, 7);
          await mediaDB.put(id, blobs.get(x.t));
          log.photo = id;
          savedPhotoIds.push(id);
        } catch (_) {
          log.photo = x.photo;
        }
      }
      made.push(log);
    }
    if (!ls("logs", [...logs, ...made])) throw new Error("Storage is full");
  } catch (e) {
    for (const id of savedPhotoIds) { try { await mediaDB.del(id); } catch (_) {} }
    throw new Error("Import failed and was undone. Your data is unchanged.");
  }

  logs.push(...made);
  for (const [k, val] of Object.entries(j.store || {})) {
    if (typeOf(k) && ls(k) == null) ls(k, val);
  }
  applyPlan();
  canon();
  return "Restored " + made.length + ", skipped " + (j.logs.length - made.length) + " already present";
}

function backup(v) {
  const d = el("details", null, v);
  d.className = "ex";
  el("summary", "💾 Backup and restore", d);
  const b = el("button", "Download backup (JSON)", d);
  const m = el("small", "", d);
  b.disabled = !ready;
  b.onclick = () => exportData(m);
  const f = el("input", null, el("label", "Restore (adds missing workouts, never overwrites)", d));
  f.type = "file";
  f.accept = ".json";
  f.disabled = !ready;
  f.onchange = async () => {
    try {
      const r = await importData(await f.files[0].text());
      render();
      toast(r);
    } catch (e) {
      m.textContent = e instanceof SyntaxError ? "Not a valid JSON file. Nothing was imported." : e.message;
    }
  };
}

function prefs(v) {
  el("h2", "Appearance", v);
  const t = el("select", null, v);
  t.setAttribute("aria-label", "Theme");
  ["dark", "light", "system"].forEach(x => { el("option", x, t).value = x; });
  t.value = theme();
  t.onchange = () => { ls("theme", t.value); setTheme(); };

  el("h2", "Sound & alerts", v);
  const sndCard = el("article", null, v);
  const sl = el("label", null, sndCard);
  const ck = el("input", null, sl);
  ck.type = "checkbox";
  ck.checked = soundOn();
  sl.append(" Rest timer chime");
  ck.onchange = () => {
    ls("sound", ck.checked);
    if (ck.checked) { unlockAudio(); chime(true); }
    render();
  };
  const testBtn = el("button", "Test timer sound", sndCard);
  testBtn.style.marginTop = "10px";
  testBtn.onclick = () => { unlockAudio(); chime(true); };

  el("h2", "Training", v);
  targetsEditor(v);
  editor(v);
  gearCard(v);
  roastSettings(v);
  planCard(v);

  el("h2", "Music", v);
  el("button", "Open Spotify player", v).onclick = () => {
    const m = document.getElementById("music");
    if (m) m.open = true;
    else toast("Spotify player unavailable");
  };

  el("h2", "Data", v);
  backup(v);

  el("h2", "App", v);
  el("p", (navigator.onLine ? "Online" : "Offline") + " · saved on this device · timer chime: " + (soundOn() ? "on" : "off"), v);

  el("h2", "Account", v);
  el("p", "Sign-in and sync are not available yet.", v);
}

/* Single unified render() function */
const VIEWS = { Settings: prefs, Home: home, Guide: guide, Today: today, History: history, Progress: progress };

function render() {
  const y = scrollY;
  const same = tab === lastTab;
  renderSeq++;
  releasePhotoUrls();

  const nav = $("nav");
  nav.textContent = "";
  NAV_TABS.forEach(t => {
    const b = el("button", null, nav);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[t]}"/></svg><span>${LABEL[t]}</span>`;
    b.setAttribute("aria-pressed", t === tab);
    b.onclick = () => {
      tab = t;
      sel = null;
      saveUi();
      render();
      scrollTo(0, 0);
    };
  });

  document.body.dataset.tab = tab;
  const v = $("#view");
  v.textContent = "";
  (VIEWS[tab] || home)(v);
  coach();

  if (hurt() && (tab === "Guide" || tab === "Today")) {
    v.querySelectorAll("input,textarea,button,select").forEach(e => { e.disabled = true; });
  }

  /* Entrance & slot motion */
  const completedSlots = v.querySelectorAll(".slots .full").length;
  if (tab !== shownTab) {
    anim(v);
    [...v.children].slice(0, 6).forEach((c, i) => anim(c, "translateY(10px)", 260, i * 35));
    v.querySelectorAll("svg rect").forEach((r, i) => {
      r.style.transformBox = "fill-box";
      r.style.transformOrigin = "bottom";
      anim(r, "scaleY(0)", 380, i * 30);
    });
  } else if (completedSlots > fullSlots) {
    anim(v.querySelectorAll(".slots .full")[completedSlots - 1], "scale(.6)");
  }

  lastTab = tab;
  shownTab = tab;
  fullSlots = completedSlots;
  if (same) scrollTo(0, y);

  appHooks.onRender.forEach(fn => fn());
}

/* Settings gear button */
const gearBtn = el("button", "⚙", document.body);
gearBtn.id = "gear";
gearBtn.setAttribute("aria-label", "Settings");
gearBtn.onclick = () => { tab = "Settings"; saveUi(); render(); scrollTo(0, 0); };

/* Global event listeners */
addEventListener("pagehide", saveUi);
addEventListener("visibilitychange", () => { if (document.hidden) saveUi(); });
addEventListener("storage", e => {
  if (e.key === "logs") { logs = ls("logs") || []; canon(); render(); }
  if (e.key === "draft") { draft = ls("draft") || {}; syncClockTimer(); render(); }
});

let typeTimer;
const setTyping = on => e => {
  if (!e.target.matches("input:not([type=checkbox]):not([type=file]),textarea")) return;
  clearTimeout(typeTimer);
  if (on) document.body.classList.add("typing");
  else typeTimer = setTimeout(() => document.body.classList.remove("typing"), 350);
};
addEventListener("focusin", setTyping(true));
addEventListener("focusout", setTyping(false));

document.addEventListener("click", e => {
  if (e.target.closest("#view button:not(:disabled)")) buzz(12);
  const h = e.target.closest("summary,h2[role=button]");
  if (h) {
    requestAnimationFrame(() => {
      const box = h.parentElement;
      [...box.children].filter(c => c !== h && c.offsetParent).forEach(c => anim(c, "translateY(-6px)", 200));
    });
  }
});

/* Restore state & boot synchronously from localStorage */
applyPlan();
if (["Home", "Guide", "Today", "History", "Progress", "Settings"].includes(ui.tab)) tab = ui.tab;
if (P[ui.day]) {
  day = ui.day;
  step = Math.min(ui.step || 0, P[day].length - 1);
  sel = ui.sel ?? null;
}

logs = ls("logs") || [];
canon();
ready = true;
day = pending() || (P[ui.day] ? ui.day : nextDay());
greet();
$("#status").textContent = "Saved on this device";
syncClockTimer();

for (const [k, t] of Object.entries(ui.T || {})) {
  if (t.end > Date.now()) startRest(k, t.end - Date.now());
  else if (t.left > 0) T[k] = { left: t.left };
}
drawDock();
render();
