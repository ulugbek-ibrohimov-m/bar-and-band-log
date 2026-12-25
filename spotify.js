/* Spotify remote control: Authorization Code with PKCE, no secret */
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, "");
const SCOPE = "user-read-playback-state user-modify-playback-state playlist-read-private";
const STAGES = { warm: "Warm-up", strength: "Strength", hard: "Difficult sets", rest: "Rest", final: "Final sets", done: "Workout done" };
const MOODS = ["Cold and serious", "Emotional but focused", "Aggressive training", "Quiet reflection", "Comeback mode"];
const music = () => ls("music") || { id: "", auto: false, map: {}, moods: {} };
const keep = m => ls("music", m);

let renewing = null, playing = null, lists = [], msg = "", lastSwitch = 0, lastStage = "";
let mood = "", connecting = false, seenAt = 0, shown = "", tintUrl = "", volOpen = false, lastTrack = "", drawn = "";
let tickId = 0;

const box = el("details");
box.className = "ex";
box.id = "music";
document.body.append(box);

const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function connect() {
  const v = b64(crypto.getRandomValues(new Uint8Array(48)));
  const state = b64(crypto.getRandomValues(new Uint8Array(12)));
  ls("pkce", { v, state });
  location.assign("https://accounts.spotify.com/authorize?" + new URLSearchParams({
    client_id: music().id,
    response_type: "code",
    redirect_uri: REDIRECT,
    scope: SCOPE,
    state,
    code_challenge_method: "S256",
    code_challenge: b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))
  }));
}

function disconnect(why = "") {
  ls("sp", null);
  playing = null;
  lists = [];
  msg = why;
  syncTick();
  draw();
}

async function token(body) {
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: music().id, ...body })
  });
  const j = await r.json();
  if (!r.ok) {
    if (j.error === "invalid_grant") {
      const m = "Spotify session expired. Connect again.";
      disconnect(m);
      throw new Error(m);
    }
    throw new Error(j.error_description || j.error);
  }
  const sp = { at: j.access_token, rt: j.refresh_token || ls("sp")?.rt, exp: Date.now() + (j.expires_in - 60) * 1000 };
  ls("sp", sp);
  return sp;
}

async function api(path, method = "GET", body, retried) {
  let sp = ls("sp");
  if (!sp) throw new Error("Not connected");
  if (Date.now() > sp.exp) {
    sp = await (renewing = renewing || token({ grant_type: "refresh_token", refresh_token: sp.rt }).finally(() => { renewing = null; }));
  }
  const r = await fetch("https://api.spotify.com/v1/" + path, {
    method,
    headers: { Authorization: "Bearer " + sp.at, ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body)
  });
  if (r.status === 401) {
    if (retried) throw new Error("Spotify sign-in expired. Disconnect and connect again.");
    if (ls("sp")?.at === sp.at) {
      await (renewing = renewing || token({ grant_type: "refresh_token", refresh_token: sp.rt }).finally(() => { renewing = null; }));
    }
    return api(path, method, body, true);
  }
  if (r.status === 404) throw new Error("No active device. Open Spotify, play something, then come back.");
  if (r.status === 403) throw new Error("Spotify refused: check Premium and that your account is allowed in the dashboard.");
  if (r.status === 429) throw new Error("Too many requests. Wait a minute.");
  if (!r.ok) throw new Error("Spotify error " + r.status);
  const t = await r.text();
  try { return JSON.parse(t); } catch (e) { return null; }
}

async function refresh() {
  if (!ls("sp") || !navigator.onLine) {
    playing = null;
    syncTick();
    return draw();
  }
  try { playing = await api("me/player"); msg = ""; }
  catch (e) { playing = null; msg = e.message; }
  syncTick();
  draw();
}

async function cmd(path, method, body) {
  try {
    await api("me/player/" + path, method, body);
    setTimeout(refresh, 900);
  } catch (e) {
    msg = e.message;
    draw();
  }
}

const playList = uri => cmd("play", "PUT", { context_uri: uri });
const link = u => { const [, type, id] = u.split(":"); return "https://open.spotify.com/" + type + "/" + id; };
function open_(p, text, url) {
  const a = el("a", text, p);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  a.style.cssText = "display:block;color:var(--acc);padding:10px 0";
}
function pickList(p, label, value, set) {
  const s = el("select", null, el("label", label, p));
  el("option", "None", s).value = "";
  lists.forEach(l => { el("option", l.name, s).value = l.uri; });
  s.value = value || "";
  s.onchange = () => set(s.value);
}

const art = (p, src, cls) => {
  const i = el(src ? "img" : "i", null, p);
  if (src) { i.src = src; i.alt = ""; }
  if (cls) i.className = cls;
  return i;
};
const clock = ms => Math.floor(ms / 60000) + ":" + String(Math.floor(ms / 1000) % 60).padStart(2, "0");

function tick() {
  const t = playing?.item;
  const p = box.querySelector("progress");
  if (!t || !p) return;
  const at = Math.min(t.duration_ms || 0, (playing.progress_ms || 0) + (playing.is_playing ? Date.now() - seenAt : 0));
  p.max = t.duration_ms || 1;
  p.value = at;
  const tm = box.querySelector(".time");
  if (tm) tm.textContent = clock(at) + " / " + clock(t.duration_ms || 0);
}

function syncTick() {
  const shouldTick = box.open && !!playing?.item && !!playing?.is_playing;
  if (shouldTick && !tickId) tickId = setInterval(tick, 1000);
  else if (!shouldTick && tickId) { clearInterval(tickId); tickId = 0; }
}

const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PATH = {
  prev: "M6 5h2v14H6zM20 5v14L9 12z",
  play: "M7 4l13 8-13 8z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  next: "M16 5h2v14h-2zM4 5l11 7-11 7z",
  vol: "M4 9h4l5-5v16l-5-5H4zM16 8a5 5 0 010 8z"
};

function tint(url) {
  if (url === tintUrl) return;
  tintUrl = url;
  box.style.removeProperty("--tint");
  if (!url) return;
  const im = new Image();
  im.crossOrigin = "anonymous";
  im.onload = () => {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const x = c.getContext("2d");
      x.drawImage(im, 0, 0, 1, 1);
      const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
      if (url === tintUrl) box.style.setProperty("--tint", `rgb(${r * .4 | 0},${g * .4 | 0},${b * .4 | 0})`);
    } catch (e) {}
  };
  im.src = url;
}

function ctl(p, key, label, fn) {
  const b = el("button", null, p);
  b.innerHTML = ic(PATH[key]);
  b.setAttribute("aria-label", label);
  b.onclick = e => { e.preventDefault(); e.stopPropagation(); fn(); };
  return b;
}

function draw() {
  paintMusic();
  const id = playing?.item?.id || "";
  if (id && id !== lastTrack) {
    lastTrack = id;
    box.querySelectorAll("img,.title,summary .t").forEach(e => anim(e, "scale(.92)", 320));
  }
}

function paintMusic() {
  const on = !!ls("sp");
  const t = playing?.item;
  box.hidden = !(on || tab === "Home" || tab === "Settings" || box.open);
  document.body.classList.toggle("hasMusic", !box.hidden);
  if (box.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
  if (playing && playing !== shown) { shown = playing; seenAt = Date.now(); }

  const m = music();
  const her = !!cfg().her;
  const d_ = playing?.device;
  const sig = JSON.stringify([on, box.open, connecting, msg, t?.id, t?.name, playing?.is_playing, d_?.name, d_?.volume_percent, d_?.supports_volume, volOpen, mood, her, navigator.onLine, m, lists.map(l => l.uri)]);
  if (sig === drawn && box.firstChild) { tick(); return; }
  drawn = sig;

  const open = [...box.querySelectorAll("details")].map(d => d.open);
  const x = box.querySelector(".shelf")?.scrollLeft || 0;
  const y = box.scrollTop;
  box.textContent = "";

  tint(t?.album?.images?.at(-1)?.url);
  const toggle = () => cmd(playing?.is_playing ? "pause" : "play", "PUT");
  const pl = playing?.is_playing ? "Pause" : "Play";
  const pk = playing?.is_playing ? "pause" : "play";

  const s = el("summary", null, box);
  if (t) art(s, t.album?.images?.at(-1)?.url);
  const tx = el("span", connecting ? "Connecting…" : t ? t.name : on ? "Nothing playing" : "Connect Spotify", s);
  tx.className = "t";
  if (t) el("small", (t.artists || []).map(a => a.name).join(", "), tx);
  if (on) {
    ctl(s, "prev", "Previous", () => cmd("previous", "POST"));
    ctl(s, pk, pl, toggle);
    ctl(s, "next", "Next", () => cmd("next", "POST"));
  }
  if (!box.open) return;

  el("button", "Close player", box).onclick = () => { box.open = false; };
  if (msg) el("p", msg, box).setAttribute("role", "alert");

  if (!on) {
    el("p", "Premium needed. You sign in on Spotify’s page.", box);
    const i = el("input", null, el("label", "Spotify Client ID", box));
    i.value = m.id;
    i.onchange = () => { m.id = i.value.trim(); keep(m); };
    el("small", "Redirect URI: " + REDIRECT, box);
    const b = el("button", connecting ? "Connecting…" : "Connect Spotify", box);
    b.disabled = connecting;
    b.onclick = () => {
      m.id = i.value.trim();
      keep(m);
      /^[a-f0-9]{32}$/i.test(m.id) && navigator.onLine ? connect() : toast("Needs internet and a 32-character Client ID");
    };
    return;
  }

  art(box, t?.album?.images?.[0]?.url, "art");
  el("div", t ? t.name : "Start a song in Spotify", box).className = "title";
  if (t) {
    el("span", (t.artists || []).map(a => a.name).join(", "), box).className = "mid";
    el("progress", null, box);
    el("small", "", box).className = "time mid";
  }
  el("small", playing?.device ? "On " + playing.device.name : navigator.onLine ? "No active device" : "Offline", box).className = "mid";

  const c = el("div", null, box);
  c.className = "ctl";
  ctl(c, "prev", "Previous", () => cmd("previous", "POST"));
  ctl(c, pk, pl, toggle).className = "main";
  ctl(c, "next", "Next", () => cmd("next", "POST"));
  ctl(c, "vol", "Volume", () => { volOpen = !volOpen; draw(); });

  if (volOpen) {
    const d = playing?.device;
    const r = el("div", null, box);
    r.className = "ctl";
    if (!d || d.supports_volume === false || d.volume_percent == null) {
      el("small", "Use your phone’s volume buttons.", r);
    } else {
      const set = n => {
        n = Math.max(0, Math.min(100, n));
        d.volume_percent = n;
        cmd("volume?volume_percent=" + n, "PUT");
        draw();
      };
      el("button", "−", r).onclick = () => set(d.volume_percent - 10);
      el("b", d.volume_percent + "%", r);
      el("button", "+", r).onclick = () => set(d.volume_percent + 10);
    }
  }

  open_(box, t ? "Open song in Spotify" : "Open Spotify", t ? t.external_urls.spotify : "https://open.spotify.com/");

  el("h2", "Playlists", box);
  const shelf = el("div", null, box);
  shelf.className = "shelf";
  lists.forEach(l => {
    const b = el("button", null, shelf);
    art(b, l.images?.[0]?.url);
    el("span", l.name, b);
    b.setAttribute("aria-pressed", m.fav === l.uri);
    b.onclick = () => { m.fav = l.uri; keep(m); draw(); };
  });
  shelf.scrollLeft = x;

  if (m.fav) {
    el("button", "▶ Start workout playlist", box).onclick = () => playList(m.fav);
    open_(box, "Open playlist in Spotify", link(m.fav));
  }

  if (her) {
    const md = el("details", null, box);
    md.open = open.length > 1 && open[0];
    el("summary", "Her Mode moods", md);
    const g = el("div", null, md);
    g.className = "moods";
    MOODS.forEach(n => {
      const b = el("button", n, g);
      b.setAttribute("aria-pressed", mood === n);
      b.onclick = () => { mood = n; draw(); };
    });
    if (mood) {
      pickList(md, "Playlist for “" + mood + "”", m.moods[mood], v => { m.moods[mood] = v; keep(m); draw(); });
      if (m.moods[mood]) el("button", "▶ Play " + mood, md).onclick = () => playList(m.moods[mood]);
    }
  }

  const d = el("details", null, box);
  d.open = !!open.at(-1);
  el("summary", "Automatic switching", d);
  const l = el("label", null, d);
  const ck = el("input", null, l);
  ck.type = "checkbox";
  ck.checked = m.auto;
  l.append(" Switch by workout stage while music plays");
  ck.onchange = () => { m.auto = ck.checked; keep(m); };
  for (const k in STAGES) pickList(d, STAGES[k], m.map[k], v => { m.map[k] = v; keep(m); });

  el("button", "↻ Refresh", box).onclick = refresh;
  el("button", "Disconnect Spotify", box).onclick = () => disconnect("Disconnected.");
  tick();
  box.scrollTop = y;
}

/* At most one automatic switch per 3 minutes; never starts silent music */
async function stage(k) {
  const m = music();
  const uri = m.map[k];
  if (!m.auto || !uri || k === lastStage || !ls("sp") || !navigator.onLine || Date.now() - lastSwitch < 18e4) return;
  try {
    const s = await api("me/player");
    if (!s?.is_playing || s.context?.uri === uri) return;
    lastStage = k;
    lastSwitch = Date.now();
    await playList(uri);
  } catch (e) {
    msg = e.message;
    draw();
  }
}

/* Register clean hooks with app.js */
appHooks.onRender.push(draw);
appHooks.onSet.push((name, n, done) => {
  const total = sum(all().map(k => nums(draft[day + k]).length));
  stage(step === P[day].length - 1 ? "final" : !total ? "warm" : done.length === 2 ? "hard" : "strength");
});
appHooks.onRest.push(() => setTimeout(() => stage("rest"), 1500));
appHooks.onSave.push(() => stage("done"));

setInterval(() => {
  if (!document.hidden && ls("sp") && (box.open || music().auto)) refresh();
}, 10000);

box.open = !!ls("musicOpen");
box.ontoggle = () => {
  ls("musicOpen", box.open);
  syncTick();
  draw();
  if (box.open) refresh();
};

(async () => {
  const q = new URLSearchParams(location.search);
  const p = ls("pkce");
  if (q.has("code") || q.has("error")) {
    HIST.replaceState(null, "", REDIRECT);
    connecting = true;
    draw();
    if (q.get("code") && p && q.get("state") === p.state) {
      try {
        await token({ grant_type: "authorization_code", code: q.get("code"), redirect_uri: REDIRECT, code_verifier: p.v });
        toast("Spotify connected");
      } catch (e) {
        msg = "Connection failed: " + e.message;
      }
    } else {
      msg = "Spotify sign-in was cancelled or didn’t match. Try again.";
    }
    connecting = false;
    ls("pkce", null);
  }
  if (ls("sp")) {
    try { lists = (await api("me/playlists?limit=50")).items.filter(Boolean); }
    catch (e) { msg = e.message; }
  }
  refresh();
})();
