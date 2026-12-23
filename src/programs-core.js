/* Programs: pure helpers shared by the trainer app, the client page and the server.
 * Program shape (programs.data):
 *   {name, clientId, status:"active"|"archived", startDate,
 *    weeks:[{id, label, sessions:[{id, name, day (0=Sun..6, optional), homework, notes, rows:[{id, exId, name, group, sets, reps, weight, note}]}]}]}
 * A log is one set: {program_id, session_id, row_id, set_no, ex_name, reps, weight, done, logged_on, source}. */

export const pid = (p) => (p || "") + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const clone = o => JSON.parse(JSON.stringify(o));
const n = v => { const x = parseFloat(v); return isFinite(x) ? x : null; };

export const newRow = (ex) => ({ id: pid("r"), exId: ex ? ex.id : null, name: ex ? ex.name : "", group: "", sets: ex && ex.sets ? String(ex.sets) : "", reps: ex && ex.reps ? String(ex.reps) : "", weight: "", note: "" });
export const newSession = (name) => ({ id: pid("s"), name: name || "Day A", homework: false, notes: "", rows: [] });
// A new week starts empty: workouts are added on their day from the Plan board.
export const newWeek = (label) => ({ id: pid("w"), label: label || "Week 1", sessions: [] });
export function newProgram(clientId, name){
  return { name: name || "Program", clientId, status: "active", startDate: new Date().toISOString().slice(0, 10), weeks: [newWeek("Week 1")] };
}

/* Fresh ids everywhere, so a pasted session or week logs separately from the original. */
export function copySession(s){ const c = clone(s); c.id = pid("s"); c.rows = (c.rows || []).map(r => ({ ...r, id: pid("r") })); return c; }
export function copyWeek(w, label){ const c = clone(w); c.id = pid("w"); c.label = label || c.label; c.sessions = (c.sessions || []).map(copySession); return c; }

/* "Repeat for N weeks": puts a copy of a session into the same slot of the next N weeks, adding weeks as needed. */
export function repeatSession(prog, weekIdx, sessIdx, times){
  const p = clone(prog), src = p.weeks[weekIdx].sessions[sessIdx];
  for (let k = 1; k <= times; k++){
    const wi = weekIdx + k;
    while (p.weeks.length <= wi) p.weeks.push({ id: pid("w"), label: "Week " + (p.weeks.length + 1), sessions: [] });
    const w = p.weeks[wi];
    const copy = copySession(src);
    if (w.sessions.length > sessIdx) w.sessions[sessIdx] = copy; else w.sessions.push(copy);
  }
  return p;
}
/* Same idea for a whole week. */
export function repeatWeek(prog, weekIdx, times){
  const p = clone(prog);
  for (let k = 1; k <= times; k++){
    const wi = weekIdx + k, label = "Week " + (wi + 1);
    const copy = copyWeek(p.weeks[weekIdx], label);
    if (p.weeks.length > wi) p.weeks[wi] = copy; else p.weeks.push(copy);
  }
  return p;
}

export function findSession(prog, sessionId){
  for (const w of (prog.weeks || [])) for (const s of (w.sessions || [])) if (s.id === sessionId) return { week: w, session: s };
  return null;
}
export const setCount = r => { const x = parseInt(String(r.sets || "").match(/\d+/) || "", 10); return isFinite(x) && x > 0 ? Math.min(x, 12) : 1; };
export const rowName = (r, lib) => (r.exId && lib && lib[r.exId] && lib[r.exId].name) || r.name || "";

/* Jackson & Pollock 4-site skinfold (triceps, abdomen, suprailiac, thigh; mm). Returns body fat %, or null. */
export function bodyFat4(m, sex, age){
  const sites = [m.triceps, m.abdomen, m.suprailiac, m.thigh].map(n);
  if (sites.some(x => x == null) || !age || !sex) return null;
  const S = sites.reduce((a, b) => a + b, 0);
  const bf = sex === "female" ? 0.29669 * S - 0.00043 * S * S + 0.02963 * age + 1.4072
                              : 0.29288 * S - 0.0005 * S * S + 0.15845 * age - 5.76377;
  return Math.round(bf * 10) / 10;
}
export function ageOn(birthYear, dateStr){ const y = parseInt(birthYear, 10); if (!y) return null; return new Date(dateStr || Date.now()).getFullYear() - y; }

/* Heaviest set per exercise per day, oldest first: {name: [{date, weight, reps}]}. */

/* ---------- exercise names ----------
 * The same lift gets typed many ways over the years ("DB Chest Press", "Dumbell chest press", "Bentover row DB").
 * liftKey() turns a name into a key that ignores case, word order, spelling slips and short forms, so history,
 * "Last time", change badges and charts treat them as one exercise. Only plain-wording differences are merged on
 * their own: "Deadlift" = "Conventional Deadlift" = "Barbell Deadlift", but "Single Leg Deadlift" stays its own lift.
 * The trainer can merge or split names by hand: merges = { "<name, lower case>": "<key of the lift it belongs to>" | "=" }
 * ("=" keeps that name on its own). */
const WORD = {
  db: "dumbbell", dbs: "dumbbell", dumbell: "dumbbell", dumbel: "dumbbell", dumbbel: "dumbbell", dumabell: "dumbbell", dumbe: "dumbbell", dumbbells: "dumbbell", dumbells: "dumbbell",
  bb: "barbell", barell: "barbell", barbel: "barbell", kb: "kettlebell", kbs: "kettlebell", kettlbell: "kettlebell", kettlebells: "kettlebell",
  sa: "single arm", sl: "single leg", rdl: "romanian deadlift", rdls: "romanian deadlift", romanain: "romanian", staggard: "staggered", stagard: "staggered", staggared: "staggered",
  defecit: "deficit", defeceit: "deficit", birdog: "bird dog", birddog: "bird dog", nuetral: "neutral", bentover: "bent over", backsquat: "back squat", suat: "squat",
  trab: "trap", trapbar: "trap bar", hexbar: "hex bar", ofset: "offset", stiffed: "stiff", legged: "leg", pullup: "pull up", pushup: "push up", chinup: "chin up",
  convential: "conventional", isohold: "iso hold"
};
const STOP = new Set(["w", "with", "for", "the", "a", "an", "and", "of"]);
const BARE = new Set(["deadlift", "bench press", "back squat", "squat", "front squat", "box squat", "bent over row", "romanian deadlift", "sumo deadlift", "incline bench press", "overhead press", "hip thrust", "bench"]);
export function liftWords(name){
  let t = String(name || "").toLowerCase().replace(/^\s*issa exercise library\s+/, "").replace(/kettle\s+bell/g, "kettlebell").replace(/\bdumb\s+bell/g, "dumbbell").replace(/\b(1|one)[\s-]*arm\b/g, "single arm").replace(/\bsingle[\s-]+/g, "single ").replace(/\boff\s+set\b/g, "offset")
    .replace(/[^a-z0-9]+/g, " ").trim();
  let w = t.split(" ").filter(Boolean).flatMap(x => (WORD[x] || x).split(" "))
    .map(x => x.length > 3 && /s$/.test(x) && !/ss$/.test(x) ? (WORD[x.slice(0, -1)] || x.slice(0, -1)) : x).flatMap(x => x.split(" "))
    .filter(x => !STOP.has(x));
  // "Barbell", "conventional" and "flat" only say the default for a plain main lift.
  w = w.filter(x => x !== "flat"); // flat bench = bench
  const rest = w.filter(x => !["barbell", "conventional", "standard", "regular"].includes(x)), had = rest.length < w.length;
  if (had && BARE.has(rest.join(" "))) w = rest;
  let s = w.join(" ");
  if (had && s === "squat") s = "back squat";
  if (s === "bench" || (had && s === "bench")) s = "bench press";
  // Dumbbell chest press is a dumbbell bench press.
  if (/\bdumbbell\b/.test(s)) s = s.replace(/\bchest press\b/, "bench press").replace(/\b(chest|bench)$/, "bench press");
  // "Incline Dumbbell Press" is the incline dumbbell chest press.
  if (/^(incline dumbbell|dumbbell incline) press$/.test(s)) s = "incline dumbbell bench press";
  return s.split(" ").filter(Boolean);
}
export const autoLiftKey = name => [...new Set(liftWords(name))].sort().join(" ");
export function liftKey(name, merges){
  const raw = String(name || "").trim().toLowerCase().replace(/\s+/g, " "); if (!raw) return "";
  const m = merges && merges[raw];
  return m === "=" ? "=" + raw : m || autoLiftKey(raw);
}
/* Names that count as one lift: { key: { name: the most-logged spelling, names: { spelling: sets } } }. */
export function liftGroups(logs, merges){
  const g = {};
  for (const l of logs || []){
    const nm = String(l.ex_name || "").trim(); if (!nm) continue;
    const k = liftKey(nm, merges), e = g[k] || (g[k] = { key: k, names: {} }); e.names[nm] = (e.names[nm] || 0) + 1;
  }
  // Most-logged spelling first; on a tie, one typed with capitals ("Barbell Deadlift" over "deadlift").
  const caps = n => /[A-Z]/.test(n) ? 0 : 1;
  for (const e of Object.values(g)){ e.order = Object.keys(e.names).sort((a, b) => e.names[b] - e.names[a] || caps(a) - caps(b) || a.localeCompare(b)); e.name = e.order[0]; }
  return g;
}

/* Heaviest set per day for each lift, keyed by the lift's most-logged spelling. */
export function liftHistory(logs, merges){
  const groups = liftGroups(logs, merges);
  const by = {};
  for (const l of logs || []){
    const w = n(l.weight); if (w == null || !l.ex_name) continue;
    const key = groups[liftKey(l.ex_name, merges)].name; const d = String(l.logged_on).slice(0, 10);
    const list = by[key] || (by[key] = {});
    if (!list[d] || w > list[d].weight) list[d] = { date: d, weight: w, reps: n(l.reps) };
  }
  const out = {};
  for (const k of Object.keys(by)) out[k] = Object.values(by[k]).sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

/* Small dependency-free SVG line chart. points: [{date:"YYYY-MM-DD", value, label?}]. One series, one axis. */
export function lineChart(points, { unit = "", height = 150, decimals = 1, seq = false, fmtV = null } = {}){
  // seq: points are already in order and spaced evenly (e.g. runs without dates); each point's xl is its axis label.
  const pts = (points || []).filter(p => p && isFinite(p.value) && (seq || p.date));
  if (!seq) pts.sort((a, b) => a.date.localeCompare(b.date));
  if (!pts.length) return `<div class="lc-empty">No entries yet.</div>`;
  const W = 600, H = height, L = 44, R = 12, T = 12, B = 24;
  const xs = seq ? pts.map((_, i) => i) : pts.map(p => new Date(p.date + "T12:00:00").getTime());
  const x0 = Math.min(...xs), x1 = Math.max(...xs), span = Math.max(1, x1 - x0);
  let lo = Math.min(...pts.map(p => p.value)), hi = Math.max(...pts.map(p => p.value));
  if (hi - lo < 1e-9){ lo -= 1; hi += 1; } const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const X = t => pts.length === 1 ? (L + W - R) / 2 : L + (t - x0) / span * (W - L - R);
  const Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const fmt = v => fmtV ? fmtV(v) : (Math.round(v * Math.pow(10, decimals)) / Math.pow(10, decimals)).toLocaleString("en-US");
  // Show the year on the axis once the history crosses into another year, so 5/28 isn't mistaken for this May.
  const multiYear = !seq && pts[0].date.slice(0, 4) !== pts[pts.length - 1].date.slice(0, 4);
  const md0 = d => { const [y, m, dd] = d.split("-").map(Number); return m + "/" + dd + (multiYear ? "/" + String(y).slice(2) : ""); };
  const md = (d, i) => seq ? String(pts[i].xl || "#" + (i + 1)) : md0(d);
  const ticks = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15];
  const grid = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="lc-grid"/><text x="${L - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" class="lc-ax">${fmt(v)}</text>`).join("");
  const path = pts.map((p, i) => (i ? "L" : "M") + X(xs[i]).toFixed(1) + " " + Y(p.value).toFixed(1)).join(" ");
  const idx = pts.length <= 2 ? pts.map((_, i) => i) : [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  const xl = [...new Set(idx)].map(i => `<text x="${X(xs[i]).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="lc-ax">${md(pts[i].date, i)}</text>`).join("");
  const mon0 = d => new Date(d + "T12:00:00").toLocaleDateString("en-US", multiYear ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" });
  const mon = (d, i) => seq ? String(pts[i].tip || pts[i].xl || "Run " + (i + 1)) : mon0(d);
  const dots = pts.map((p, i) => `<circle cx="${X(xs[i]).toFixed(1)}" cy="${Y(p.value).toFixed(1)}" r="4" class="lc-dot"/>`).join("");
  // Hover or tap anywhere over a date: its number and date pop up. Each point owns the band halfway to its neighbours.
  const tips = pts.map((p, i) => {
    const x = X(xs[i]), y = Y(p.value), a = i ? (X(xs[i - 1]) + x) / 2 : L, b = i < pts.length - 1 ? (x + X(xs[i + 1])) / 2 : W - R;
    const rp = /^(\d+) reps?$/.exec(p.label || ""), txt = `${fmt(p.value)}${unit}${rp ? " × " + rp[1] : p.label ? " · " + p.label : ""} · ${mon(p.date, i)}`, w = txt.length * 6.6 + 16, h = 22;
    const tx = Math.max(2, Math.min(W - w - 2, x - w / 2)), ty = y - h - 10 < 0 ? y + 10 : y - h - 10;
    return `<g class="lc-pt" tabindex="0" aria-label="${txt}"><rect x="${a.toFixed(1)}" y="0" width="${Math.max(1, b - a).toFixed(1)}" height="${H}" class="lc-hit"/><line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T}" y2="${H - B}" class="lc-cross"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" class="lc-on"/><g class="lc-tip"><rect x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="6"/><text x="${(tx + w / 2).toFixed(1)}" y="${(ty + 15).toFixed(1)}" text-anchor="middle">${txt}</text></g></g>`;
  }).join("");
  const last = pts[pts.length - 1];
  const lastLbl = `<text x="${Math.min(W - R, X(xs[xs.length - 1]) + 0).toFixed(1)}" y="${(Y(last.value) - 10).toFixed(1)}" text-anchor="end" class="lc-val">${fmt(last.value)}${unit}</text>`;
  return `<svg class="lc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend, latest ${fmt(last.value)}${unit}">${grid}<path d="${path}" class="lc-line"/>${dots}${lastLbl}${xl}${tips}</svg>`;
}
export const LINECHART_CSS = `.lc{display:block;width:100%;height:auto;overflow:visible}.lc-grid{stroke:var(--line);stroke-width:1}.lc-ax{fill:var(--muted);font-size:11px;font-family:inherit}.lc-line{fill:none;stroke:var(--accent);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}.lc-dot{fill:var(--accent);stroke:var(--surface);stroke-width:2}.lc-hit{fill:transparent;cursor:crosshair}.lc-pt{outline:none}.lc-cross,.lc-on,.lc-tip{opacity:0;pointer-events:none}.lc-cross{stroke:var(--muted);stroke-width:1;stroke-dasharray:3 3;vector-effect:non-scaling-stroke}.lc-on{fill:var(--accent);stroke:var(--surface);stroke-width:2}.lc-tip rect{fill:var(--ink)}.lc-tip text{fill:var(--bg);font-size:12px;font-weight:600;font-family:inherit}.lc-pt:hover .lc-cross,.lc-pt:hover .lc-on,.lc-pt:hover .lc-tip,.lc-pt:focus .lc-cross,.lc-pt:focus .lc-on,.lc-pt:focus .lc-tip{opacity:1}.lc:has(.lc-pt:hover,.lc-pt:focus) .lc-val{opacity:0}.lc-val{fill:var(--ink);font-size:12px;font-weight:600;font-family:inherit}.lc-empty{color:var(--muted);font-size:13px;padding:18px 0;text-align:center}`;

/* Video for an exercise: YouTube / Vimeo links embed, direct files play, anything else is a link. */
export function videoEmbed(url){
  if (!url) return "";
  const u = String(url).trim(), e = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (m) return `<div class="vid"><iframe src="https://www.youtube-nocookie.com/embed/${e(m[1])}?rel=0&playsinline=1" title="Exercise video" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>`;
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return `<div class="vid"><iframe src="https://player.vimeo.com/video/${e(m[1])}" title="Exercise video" allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
  if (/^(https?:|blob:)/.test(u) && (/\.(mp4|mov|webm|m4v)(\?|$)/i.test(u) || /\/storage\/v1\/object\/sign\//.test(u) || u.startsWith("blob:"))) return `<div class="vid"><video src="${e(u)}" controls playsinline preload="metadata"></video></div>`;
  if (/^https?:/.test(u)) return `<a href="${e(u)}" target="_blank" rel="noopener">Watch video</a>`;
  return "";
}
export const VIDEO_CSS = `.vid{position:relative;width:100%;aspect-ratio:16/9;background:#000;border-radius:10px;overflow:hidden}.vid iframe,.vid video{position:absolute;inset:0;width:100%;height:100%;border:0}`;

/* What a client sees on their program page. Shared by /api/program and the demo page.
 * Only exercises used in the client's programs are sent; videoUrls maps a stored video path to a signed URL. */
export function clientProgramView({ client, trainerName, programs, exercises, logs, measurements, videoUrls = {}, clientWorkouts = [], liftMerges = null }){
  const liftG = liftGroups(logs, liftMerges), liftName = n => n ? (liftG[liftKey(n, liftMerges)] || {}).name || n : n;
  const lib = Object.fromEntries((exercises || []).map(e => [e.id, e]));
  const active = (programs || []).filter(p => p.status !== "archived").map(p => withClientWorkouts(p, clientWorkouts)).sort((a, b) => String(b.startDate || "").localeCompare(String(a.startDate || "")));
  const used = new Set();
  for (const p of active) for (const w of p.weeks || []) for (const s of w.sessions || []) for (const r of s.rows || []) if (r.exId && lib[r.exId]) used.add(r.exId);
  const ex = {};
  for (const id of used){ const e = lib[id]; ex[id] = { name: e.name, equipment: e.equipment || "", cues: e.cues || "", video: e.videoPath ? (videoUrls[e.videoPath] || "") : (e.videoUrl || "") }; }
  const sex = client.sex, by = client.birthYear;
  const meas = (measurements || []).map(m => ({ date: String(m.taken_on).slice(0, 10), weight: m.weight != null ? Number(m.weight) : null,
    bodyFat: m.body_fat != null ? Number(m.body_fat) : bodyFat4(m, sex, ageOn(by, m.taken_on)), source: m.source })).sort((a, b) => a.date.localeCompare(b.date));
  const strip = p => ({ id: p.id, name: p.name, startDate: p.startDate, weekStart: p.weekStart, weeks: (p.weeks || []).map(w => ({ id: w.id, label: w.label,
    sessions: (w.sessions || []).map(s => ({ id: s.id, name: s.name, homework: !!s.homework, ...(s.wasSession && s.homework ? { wasSession: true } : {}), ...(s.byClient ? { byClient: true, on: s.on } : {}), ...(s.day != null && s.day !== "" ? { day: +s.day } : {}), notes: s.notes || "",
      rows: (s.rows || []).filter(r => r.name || r.exId).map(r => ({ id: r.id, exId: r.exId && ex[r.exId] ? r.exId : null, name: (r.exId && ex[r.exId] && ex[r.exId].name) || r.name, group: r.group || "", sets: r.sets || "", reps: r.reps || "", weight: r.weight || "", note: r.note || "" })) })) })) });
  return {
    first: String(client.name || "").trim().split(/[\s+&]/)[0] || "there", trainer: trainerName || "",
    programs: active.map(strip), exercises: ex,
    logs: (logs || []).map(l => ({ p: l.program_id, s: l.session_id, r: l.row_id, n: l.set_no, reps: l.reps != null ? Number(l.reps) : null, weight: l.weight != null ? Number(l.weight) : null, timed: !!l.timed, done: !!l.done, date: String(l.logged_on).slice(0, 10), by: l.source, ex: liftName(l.ex_name) })),
    measurements: meas, runs: (() => { const rows = runRowsOf(clientWorkouts); return { done: allRuns(client.runs, rows), planned: rows }; })(), updated: new Date().toISOString()
  };
}

/* Program to-dos from the calendar. A program's week N covers weekZero + 7N days.
 * For each client with an active program, this week or next with more calendar sessions
 * than planned in-studio workouts is flagged; so is a calendar week past the end of the program.
 * sessionsOf(clientId) -> [{date: Date, future: bool}] (billable sessions). Returns [{key, kind, clientId, progId, week, from, to, n, planned, dates}]. */
export function programTodos({ clients, programs, sessionsOf, now = new Date(), dismissed = [] }){
  const out = [], skip = new Set(dismissed || []);
  const DAY = 86400000;
  const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const monday = d => { const x = sod(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const from = monday(now), to = new Date(monday(now).getTime() + 14 * DAY); // this week and next: sessions coming up

  const planned = w => (w && w.sessions || []).filter(s => !s.homework && (s.rows || []).some(r => r.name || r.exId)).length;
  for (const c of clients || []){
    if (c.active === false) continue;
    const ss = (sessionsOf(c.id) || []).filter(s => s.date >= from && s.date < to);
    const progs = (programs || []).filter(p => p.clientId === c.id && p.status !== "archived" && p.startDate);
    if (!progs.length){
      const soon = ss.filter(s => s.date >= monday(now));
      if (soon.length) out.push({ key: `noprog:${c.id}`, kind: "noprogram", clientId: c.id, n: soon.length, dates: soon.map(s => s.date) });
      continue;
    }
    const p = progs.sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
    const start = weekZero(p);
    const byWeek = {};
    for (const s of ss){ if (s.date < start) continue; const i = Math.floor((sod(s.date) - start) / (7 * DAY)); (byWeek[i] = byWeek[i] || []).push(s); }
    for (const [i, list] of Object.entries(byWeek)){
      const wk = +i, w = p.weeks[wk], have = planned(w);
      if (list.length <= have) continue;
      const key = `gap:${p.id}:${wk}:${list.length}`;
      if (skip.has(key)) continue;
      out.push({ key, kind: w ? "short" : "noweek", clientId: c.id, progId: p.id, week: wk, from: new Date(start.getTime() + wk * 7 * DAY), to: new Date(start.getTime() + (wk * 7 + 6) * DAY), n: list.length, planned: have, dates: list.map(s => s.date) });
    }
  }
  // Whoever trains next comes first; clients with nothing left ahead go last.
  const next = t => { const d = (t.dates || []).filter(x => x >= now).sort((a, b) => a - b)[0]; return d ? +d : Infinity; };
  return out.filter(t => !skip.has(t.key)).sort((a, b) => next(a) - next(b) || (a.from || 0) - (b.from || 0));
}

/* Block colors: A-F get a fixed color (validated for color-blind separation in light and dark); later letters stay neutral.
 * The group letter is always shown too, so color is never the only cue. */
export const grpClass = g => { const L = String(g || "").trim().charAt(0).toUpperCase(); return "ABCDEF".includes(L) && L ? "g-" + L : (L ? "g-x" : ""); };
const GL = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300"], GD = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300"];
const gv = arr => "ABCDEF".split("").map((L, i) => `.g-${L}{--g:${arr[i]}}`).join("");
export const GROUP_CSS = `${gv(GL)}.g-x{--g:var(--muted)}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) ${"ABCDEF".split("").map((L, i) => `.g-${L}{--g:${GD[i]}}`).join(":root:not([data-theme=\"light\"]) ")}}
:root[data-theme="dark"] ${"ABCDEF".split("").map((L, i) => `.g-${L}{--g:${GD[i]}}`).join(":root[data-theme=\"dark\"] ")}
.gchip{display:inline-block;min-width:26px;text-align:center;font-weight:700;font-size:11.5px;border-radius:6px;padding:1px 6px;color:var(--ink);background:color-mix(in srgb,var(--g,var(--muted)) 22%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--g,var(--muted)) 55%,transparent)}`;

/* ---------- reordering rows and blocks ----------
 * A block is a run of consecutive rows whose group starts with the same letter (A1, A2, A3).
 * Rows without a group letter are their own one-row segment. */
export const letterOf = g => (String(g || "").trim().match(/^[A-Za-z]/) || [""])[0].toUpperCase();
export function segments(rows){
  const segs = [];
  (rows || []).forEach((r, i) => { const L = letterOf(r.group), last = segs[segs.length - 1];
    if (L && last && last.L === L && last.end === i - 1) last.end = i; else segs.push({ L, start: i, end: i }); });
  return segs;
}
/* Re-letter blocks top to bottom (A, B, C...) and number rows inside multi-row blocks (A1, A2, A3).
 * Rows with no group letter are left alone and don't use up a letter. */
export function relabel(rows){
  let k = 0;
  for (const g of segments(rows)){
    if (!g.L) continue;
    const L = String.fromCharCode(65 + Math.min(k++, 25)), single = g.end === g.start;
    for (let i = g.start; i <= g.end; i++) rows[i].group = single ? L : L + (i - g.start + 1);
  }
  return rows;
}
/* Move one row so it lands before index `to` (0..n, in the original order). Dropped between two rows of the
 * same block, it joins that block. */
export function moveRow(rows, from, to){
  const arr = rows.slice(), [item] = arr.splice(from, 1), t = to > from ? to - 1 : to;
  arr.splice(t, 0, item);
  const La = arr[t - 1] && letterOf(arr[t - 1].group), Lb = arr[t + 1] && letterOf(arr[t + 1].group);
  if (La && La === Lb) item.group = La;
  return relabel(arr);
}
/* Move a whole block so it lands before segment `to`, then re-letter blocks top to bottom (A, B, C...). */
export function moveBlock(rows, from, to){
  const segs = segments(rows), groups = segs.map(s => rows.slice(s.start, s.end + 1));
  const [g] = groups.splice(from, 1), t = to > from ? to - 1 : to;
  groups.splice(t, 0, g);
  return relabel(groups.flat());
}

/* Labels are automatic: every exercise belongs to a block, and blocks read A, B, C top to bottom.
 * A temporary letter that differs from the neighbours marks a new block; relabel() then renames everything. */
const tempLetter = (...avoid) => ["Q", "X", "Y", "Z", "W"].find(L => !avoid.includes(L));
export function normalizeBlocks(rows){
  (rows || []).forEach((r, i) => { if (!letterOf(r.group)) r.group = tempLetter(i ? letterOf(rows[i - 1].group) : "", rows[i + 1] ? letterOf(rows[i + 1].group) : ""); });
  return relabel(rows || []);
}
/* Superset row i (and the rest of its block) with the block above. */
export function linkUp(rows, i){
  if (i <= 0) return rows;
  const L = letterOf(rows[i - 1].group), g = segments(rows).find(x => x.start <= i && i <= x.end);
  for (let k = g.start; k <= g.end; k++) rows[k].group = L;
  return relabel(rows);
}
/* Split a superset so row i and the rows after it in that block become their own block. */
export function splitAt(rows, i){
  const g = segments(rows).find(x => x.start <= i && i <= x.end); if (!g || i === g.start) return rows;
  const T = tempLetter(g.L, rows[g.end + 1] ? letterOf(rows[g.end + 1].group) : "");
  for (let k = i; k <= g.end; k++) rows[k].group = T;
  return relabel(rows);
}
/* Add a row at the end, as a new block or supersetted with the last block. */
export function addToBlocks(rows, row, superset){
  const last = rows[rows.length - 1];
  row.group = superset && last ? letterOf(last.group) : tempLetter(last ? letterOf(last.group) : "");
  rows.push(row);
  return normalizeBlocks(rows);
}

/* ---------- one "sets x reps" field ----------
 * "3x8" -> 3 sets of 8 · "3x8,8,6" -> 3 sets: 8, 8, 6 · "8,8,6" -> 3 sets · "4x8-10" · "3x8 each" · "3x30s" · "10" -> reps only.
 * Stored as sets ("3") and reps ("8" or "8,8,6") so everything else keeps working. */
const stripX = s => String(s || "").replace(/^\s*[x×*]\s*/i, "").trim();
export function parseSetsReps(str){
  const t = String(str || "").trim().replace(/\s+/g, " ");
  if (!t) return { sets: "", reps: "" };
  const m = t.match(/^(\d+)\s*(?:x|×|\*|sets? of)\s*(.*)$/i);
  const sets = m ? m[1] : "", repsPart = stripX(m ? m[2] : t);
  const parts = repsPart.split(/\s*,\s*/).filter(Boolean);
  if (parts.length > 1){
    let n = Math.max(sets ? +sets : 0, parts.length);
    while (parts.length < n) parts.push(parts[parts.length - 1]);
    return { sets: String(n), reps: parts.join(",") };
  }
  return { sets, reps: repsPart };
}
export function fmtSetsReps(r){
  const sets = String((r && r.sets) || "").trim(), reps = stripX(r && r.reps);
  return sets && reps ? `${sets}x${reps}` : reps || (sets ? sets + "x" : "");
}
/* Target reps for set k (0-based), as a number when there is one. */
export function repsFor(r, k){
  const parts = stripX(r && r.reps).split(/\s*,\s*/);
  return parseInt(parts[Math.min(k, parts.length - 1)], 10) || null;
}

/* A timed exercise: the plan's reps are seconds ("3x30s", "45 sec"). */
export const timedPlan = r => /^\s*[x×]?\s*\d+(?:\s*-\s*\d+)?\s*(?:s|secs?|seconds?)\b/i.test(String((r && r.reps) || ""));

/* ---------- workout emails ---------- */
const DAYMS = 86400000;
const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const parseYmd = s => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
/* Program weeks line up with calendar weeks: week 1 is the week (starting on program.weekStart, Monday unless set,
 * 0 = Sunday) that holds the start date, and week N starts 7N days later. */
/* Whole program weeks from start to d. Counts calendar days, so a daylight-saving change (a 23 or 25 hour day) can't shift a week. */
export const weeksSince = (start, d) => Math.floor(Math.round((sod(d) - sod(start)) / DAYMS) / 7);
export const weekStartDay = p => { const w = p && p.weekStart; return w === 0 || (w >= 1 && w <= 6) ? +w : 1; };
export function weekZero(p){ const s = parseYmd(p.startDate); return new Date(s.getFullYear(), s.getMonth(), s.getDate() - ((s.getDay() - weekStartDay(p) + 7) % 7)); }
/* Which written session a client does on `date`: program week = weeks since the program's start date, and the
 * nth calendar session in that week gets the nth in-studio session (Day A, Day B...). null if nothing is written. */
export function sessionForDate(program, date, sessionDates){
  if (!program || !program.startDate) return null;
  const start = weekZero(program), wk = weeksSince(start, date);
  if (wk < 0 || wk >= (program.weeks || []).length) return null;
  const week = program.weeks[wk], written = (week.sessions || []).filter(s => !s.homework && (s.rows || []).some(r => r.name));
  // A workout given a day (0 = Sunday) goes on that weekday. The rest fill the other booked days in order.
  const hasDay = x => x.day !== null && x.day !== undefined && x.day !== "";
  const onDay = written.find(x => hasDay(x) && +x.day === date.getDay());
  if (onDay) return { week, weekIndex: wk, session: onDay };
  const taken = new Set(written.filter(hasDay).map(x => +x.day)), list = written.filter(x => !hasDay(x));
  const days = [...new Set((sessionDates || []).filter(d => weeksSince(start, d) === wk && !taken.has(d.getDay())).map(d => sod(d).getTime()))].sort((a, b) => a - b);
  const n = days.indexOf(sod(date).getTime());
  if (n < 0 || n >= list.length) return null;
  return { week, weekIndex: wk, session: list[n] };
}
const EMAIL_G = { A: "#2a78d6", B: "#eb6834", C: "#1baf7a", D: "#eda100", E: "#e87ba4", F: "#008300" };
const escH = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* The email a client gets for one session. when: Date of the session (or null for "send now"). */
export function workoutEmail({ first, trainer, session, weekLabel, when, link }){
  const day = when ? when.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }) : "";
  const time = when ? when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
  const subject = `Your workout${day ? " for " + day.replace(/,.*$/, "") : ""}: ${session.name}`;
  const rows = (session.rows || []).filter(r => r.name);
  const rx = r => [fmtSetsReps(r).replace("x", " × "), r.weight ? "@ " + r.weight : ""].filter(Boolean).join(" ");
  const text = [`Hi ${first},`, "", `Here's your workout${day ? " for " + day + (time ? " at " + time : "") : ""}: ${session.name}${weekLabel ? " (" + weekLabel + ")" : ""}.`, "",
    ...rows.map(r => `${r.group ? r.group + "  " : ""}${r.name}  ${rx(r)}${r.note ? "  (" + r.note + ")" : ""}`),
    ...(session.notes ? ["", session.notes] : []), ...(link ? ["", "Videos, cues and your log: " + link] : []), "", trainer ? "- " + trainer : ""].join("\n").trim();
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;color:#1d1a14;background:#fffcf6;border:1px solid #e2d9c8;border-radius:14px;padding:24px">
  <p style="margin:0 0 4px;font-size:15px">Hi ${escH(first)},</p>
  <h1 style="font-size:20px;margin:0 0 4px">${escH(session.name)}</h1>
  <p style="margin:0 0 16px;color:#877f6f;font-size:13px">${escH([day && day + (time ? " · " + time : ""), weekLabel].filter(Boolean).join(" · "))}</p>
  <table style="width:100%;border-collapse:collapse;font-size:14px">${rows.map(r => { const c = EMAIL_G[letterOf(r.group)] || "#877f6f";
    return `<tr><td style="padding:8px 8px 8px 0;border-top:1px solid #eee7da;width:38px;vertical-align:top">${r.group ? `<span style="display:inline-block;min-width:26px;text-align:center;font-weight:700;font-size:12px;border-radius:6px;padding:2px 6px;border:1px solid ${c};color:#1d1a14;background:${c}22">${escH(r.group)}</span>` : ""}</td>
      <td style="padding:8px 0;border-top:1px solid #eee7da;vertical-align:top"><b>${escH(r.name)}</b>${r.note ? `<div style="color:#4f493d;font-size:13px">${escH(r.note)}</div>` : ""}</td>
      <td style="padding:8px 0 8px 8px;border-top:1px solid #eee7da;text-align:right;white-space:nowrap;vertical-align:top">${escH(rx(r))}</td></tr>`; }).join("")}</table>
  ${session.notes ? `<p style="margin:16px 0 0;font-size:14px;color:#4f493d">${escH(session.notes)}</p>` : ""}
  ${link ? `<p style="margin:20px 0 0"><a href="${escH(link)}" style="display:inline-block;background:#1f4c9c;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:600">Open videos and log your sets</a></p>` : ""}
  <p style="margin:20px 0 0;color:#877f6f;font-size:12px">Sent by ${escH(trainer || "your trainer")}. Reply to this email to reach them.</p></div>`;
  return { subject, text, html };
}

/* ---------- logging a whole exercise on one line ----------
 * Weight first, then reps (Kyle switched back to this on 2026-10-21). Read into [{reps, weight}]:
 *   "215x5 215x5 225x4"   one set per chunk: 215 for 5, ...   (commas work too: "215x5, 215x5")
 *   "30x8"                30 lb for 8 reps
 *   "3x5@215"             3 sets of 5 at 215 (the plan's sets x reps, plus the weight); "215x5x3" also works
 *   "8 8 6"               reps only, at the planned weight
 *   "8 8 6 @ 215"         reps list at one weight
 *   "bw" / "bodyweight"   no load ("12 12 bw")
 *   "3 sets of 8 at 215"  also understood
 *   "30s" / "3x30s"       seconds, not reps (timed: true, seconds kept in reps): "45s 45s 30s", "3x30s@25", "25x30s"
 * A chunk typed reps first ("8x44") is read the right way round when the numbers make it plain: the first is
 * rep-sized and the second weight-sized, or the first is the planned reps, or the second the planned weight.
 * Logs store reps and weight separately, so changing the order never changes saved sets.
 * plan: {weight, reps(k), timed} from the program row, used to fill anything left out. */
export function parseSetLog(str, plan = {}){
  let t = String(str || "").toLowerCase().replace(/×|\*/g, "x").replace(/\b(lbs?|kgs?|reps?)\b/g, " ").replace(/(\d)\s*(?:seconds?|secs?|s)(?=x|@|\s|$)/g, "$1s").replace(/\s*x\s*/g, "x").replace(/\s+/g, " ").trim();
  if (!t) return [];
  // The trainer entry field explicitly labels every pair as weight × reps.
  // Preserve the existing import and client-side shorthand outside this field.
  if(plan.weightFirst && /^(?:bw|\d+(?:\.\d+)?)x\d+(?:[ ,]+(?:bw|\d+(?:\.\d+)?)x\d+)*$/.test(t)){
    const pairs=t.split(/[ ,]+/);
    if(pairs.length>12)return [];
    return pairs.map(chunk=>{const [w,n]=chunk.split('x');return {weight:w==='bw'?null:Number(w),reps:Number(n),...(plan.timed?{timed:true}:{})};});
  }
  t = dropNotes(t); if (!t) return [];
  // A number ending in s is seconds: "30s", "3x30s", "3x30s@25", "45s 45s 30s". Bare numbers on a timed exercise are seconds too.
  if (/\ds(?=x|@|\s|$)/.test(t) || plan.timed) return parseTimed(t, plan);
  // Only a plain planned weight ("50", "50 lb") is a load to compare against; "+5 lb" or "RPE 7" isn't.
  const pw = /^\s*\d/.test(String(plan.weight ?? "")) ? n(plan.weight) : null, planReps = k => (plan.reps ? plan.reps(k) : null);
  const bw = /\b(bw|bodyweight|body weight)\b/.test(t); t = t.replace(/\b(bw|bodyweight|body weight)\b/g, " ").trim();
  const W = w => bw ? null : w, N = "(\\d+(?:\\.\\d+)?)";
  // "3x115@8": sets x weight @ reps by mistake. Nobody does 115 reps at 8 lb, so flip it.
  const flip = (r, w) => !bw && ((r > 30 && w <= 30) || (pw != null && r === pw && w !== pw && w <= 30)) ? [w, r] : [r, w];
  let m = t.match(new RegExp(`^(\\d+)x${N}\\s*(?:@|at)\\s*${N}$`)) || t.match(new RegExp(`^(\\d+) sets? of ${N}\\s*(?:@|at)\\s*${N}$`));
  if (m){ const [r, w] = flip(+m[2], +m[3]); return Array.from({ length: Math.min(12, +m[1]) }, () => ({ reps: r, weight: W(w) })); }
  m = t.match(new RegExp(`^([\\d\\s,]+?)\\s*(?:@|at)\\s*${N}$`));
  if (m) return m[1].split(/[\s,]+/).filter(Boolean).slice(0, 12).map(Number).map(r => ({ reps: r, weight: W(+m[2]) }));
  const out = [];
  for (const ch of (t.match(/[\d.]+(?:x[\d.]+){0,2}/g) || [])){
    const [a, b, c] = ch.split("x").map(Number);
    if (!isFinite(a)) continue;
    if (b == null){ out.push({ reps: a, weight: W(out.length ? out[out.length - 1].weight : pw) }); continue; } // bare number = reps
    // weight x reps; read "8x44" as 44 for 8 when that's plainly what it means. Never flip when the first number is the bigger one ("55x5").
    const pr = planReps(out.length), repsFirst = !plan.weightFirst && a < b && Number.isInteger(a) && ((a <= 30 && b > 30) || (pr != null && a === pr && b !== pr) || (pw != null && b === pw && a !== pw));
    const [w, r] = repsFirst ? [b, a] : [a, b];
    for (let k = 0; k < Math.min(12, c || 1); k++) out.push({ reps: r, weight: W(w) });            // weight x reps (x sets)
    if (out.length >= 12) break;
  }
  return out.slice(0, 12).map((x, k) => ({ reps: x.reps ?? planReps(k), weight: x.weight }));
}
/* Words after a set are a note ("35x6 clean set. 35x5 added pause"): only the sets count.
 * Once a note starts, everything up to the next weight x reps chunk is part of it, numbers included ("pause 2s"). */
const SET_TOK = /^[\d.]+s?(?:x[\d.]+s?){0,2}(?:@[\d.]+)?[,;:.!]*$/, GRAMMAR = new Set(["@", "at", "set", "sets", "of", "bw", "bodyweight", "body", "weight"]);
function dropNotes(t){
  if (!/[a-z]/.test(t.replace(/\b(bw|bodyweight|body weight|at|sets?|of)\b/g, "").replace(/\d+(?:\.\d+)?s\b/g, "").replace(/x/g, ""))) return t;
  const keep = []; let note = false;
  for (const w of t.split(" ")){
    if (SET_TOK.test(w) && (!note || w.includes("x"))){ note = false; keep.push(w.replace(/[,;:.!]+$/, "")); continue; }
    if (!note && GRAMMAR.has(w.replace(/[,;:.!]+$/, ""))){ keep.push(w); continue; }
    note = true;
  }
  return keep.join(" ").trim();
}
function parseTimed(t, plan){
  const bw = /\b(bw|bodyweight|body weight)\b/.test(t); t = t.replace(/\b(bw|bodyweight|body weight)\b/g, " ").trim();
  const pw = bw || !/^\s*\d/.test(String(plan.weight ?? "")) ? null : n(plan.weight), N = "(\\d+(?:\\.\\d+)?)";
  // "3x30s" is 3 sets of 30 seconds (and "3x30" on a timed exercise); a first number over 10 is a weight ("25x30s").
  const m = t.match(new RegExp(`^(\\d+)x${N}s?\\s*(?:@|at)\\s*${N}$`)) || t.match(new RegExp(`^(\\d+)x${N}s${plan.timed ? "?" : ""}$`));
  if (m && +m[1] <= 10) return Array.from({ length: Math.min(12, +m[1]) }, () => ({ reps: +m[2], weight: bw ? null : m[3] != null ? +m[3] : pw, timed: true }));
  const out = [];
  for (const ch of (t.match(/[\d.]+s?(?:x[\d.]+s?)?/g) || [])){
    const [a, b] = ch.split("x"), as = /s$/.test(a);
    // "30sx25" = 30 seconds holding 25; "25x30s" = the same, weight first.
    const secs = b != null && !as && /s$/.test(b) ? parseFloat(b) : parseFloat(a), w = b == null ? null : parseFloat(b != null && !as && /s$/.test(b) ? a : b);
    if (!isFinite(secs)) continue;
    out.push({ reps: secs, weight: bw ? null : w ?? (out.length ? out[out.length - 1].weight : pw), timed: true });
    if (out.length >= 12) break;
  }
  return out;
}
/* Back to text the same way, one chunk per set: "215x5 215x5 225x4". */
export function fmtSetLog(sets){
  const ok = (sets || []).filter(s => s && (s.reps != null || s.weight != null));
  if (!ok.length) return "";
  const u = s => s.timed ? "s" : "";
  if (ok.every(s => s.timed && s.weight == null)){
    if (ok.length > 2 && ok.every(s => s.reps === ok[0].reps)) return `${ok.length}x${ok[0].reps ?? "?"}s`;
    return ok.map(s => `${s.reps ?? "?"}s`).join(" ");
  }
  if (ok.every(s => s.weight == null)) return ok.map(s => (s.reps ?? "?") + u(s)).join(" ") + " bw";
  const one = s => s.weight == null ? `${s.reps ?? "?"}${u(s)}${s.timed ? "" : " bw"}` : `${s.weight}x${s.reps ?? "?"}${u(s)}`;
  return ok.map(one).join(" ");
}

/* ---------- importing a TrueCoach workout log (.txt from TrueCoach's per-client "Export") ----------
 * The file is a list of dated workouts separated by "-----":
 *   Thursday June 15, 2023 / Title: Workout 2 / Status: completed / Warmup: ...
 *   A1) Goblet Squat: 3x10          <- block, exercise, prescription (+ sometimes a note on the same line)
 *      53x8                          <- logged results start indented, then one per line: weight x reps
 *   44x10
 *   (blank line) coaching note       <- text after a blank line belongs to the exercise above
 * Results are read as weight x reps ("53x8", "50lb dbx10", "53x10x4" = 4 sets), a lone number by context,
 * and anything else ("7:43.61", "red band x10", "127m") is kept as a note on that exercise. */
const TC_DAY = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s*$/;
const TC_ROW = /^([A-Za-z][0-9]{0,2})\)\s+(.+?)\s*:\s*(.*)$/;
const ymdOf = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function tcPrescription(raw){
  const t = String(raw || "").trim();
  const m = t.match(/^(\d+\s*[xX×]\s*(?:[\d.,:\-]+[a-z]{0,3}|amrap|as many reps as possible|as long as possible)(?:\s*(?:min|mins|sec|secs|s|m|cals?|lengths?|rounds?)\b)?(?:\s*(?:per side|per leg|per arm|each side|each leg|each|alternating|heavy))?)\s*[-–,.]?\s*(.*)$/i);
  if (m) return { ...parseSetsReps(m[1].replace(/\s+/g, " ")), note: m[2] || "" };
  if (/^[\d\s,]+$/.test(t) && t.includes(",")) return { ...parseSetsReps(t), note: "" };   // "300, 250, 200, 150"
  return t.length <= 24 ? { sets: "", reps: t, note: "" } : { sets: "", reps: "", note: t };
}
/* One result line -> [{weight, reps}] or {text}. plannedReps helps read a lone number. */
function tcResult(line, plannedReps){
  const t = String(line || "").trim(); if (!t) return null;
  const two = t.match(/^(\d+(?:\.\d+)?)x(\d{1,2})\1x(\d{1,2})$/i); // "44x1044x10": two sets typed without a line break
  if (two) return { sets: [{ weight: +two[1], reps: +two[2] }, { weight: +two[1], reps: +two[3] }] };
  let m = t.match(/^(\d+(?:\.\d+)?)\s*(?:lbs?|kgs?)?\s*(?:[a-z]+\s*)?x\s*(\d+)(?:\s*x\s*(\d+))?\b(.*)$/i);
  if (m && !/^\s*(?:m|s|sec|min|cal)/i.test(m[4] || "")){
    const n = Math.min(12, +m[3] || 1), rest = (m[4] || "").trim(), a = +m[1], b = +m[2];
    // "10x4" on a 3x10 bodyweight move = 10 reps for 4 sets, not 10 lb for 4 reps
    if (!m[3] && plannedReps && Number.isInteger(a) && Math.abs(a - plannedReps) <= 2 && b <= 6 && b !== plannedReps && !/lb|kg/i.test(t))
      return { sets: Array.from({ length: b }, () => ({ weight: null, reps: a })), text: rest ? t : "" };
    return { sets: Array.from({ length: n }, () => ({ weight: a, reps: b })), text: rest ? t : "" };
  }
  if (/^bw(\s*x\s*\d+)?$/i.test(t)){ const r = t.match(/x\s*(\d+)/i); return { sets: [{ weight: null, reps: r ? +r[1] : plannedReps }] }; }
  const ps = t.match(/^(\d+)\s*(?:reps?\s*)?(?:per side|each side|each|per leg|per arm)$/i);
  if (ps) return { sets: [{ weight: null, reps: +ps[1] }] };
  if (/^\d+(\.\d+)?$/.test(t)){
    const v = +t, p = plannedReps || 12;
    if (!Number.isInteger(v) || p > 30) return { text: t }; // a time ("48.3") or a distance target: keep as a note
    return { sets: [v <= Math.max(20, p * 1.6) && Number.isInteger(v) ? { weight: null, reps: v } : { weight: v, reps: plannedReps || null }] };
  }
  return { text: t };
}
export function parseTrueCoach(text){
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const head = (lines.find(l => /^Workout Log:/.test(l)) || "").replace(/^Workout Log:\s*/, "").trim();
  const workouts = []; let w = null, row = null, mode = "head", sawBlank = false;
  const finish = () => { if (w) workouts.push(w); w = null; row = null; };
  for (const raw of lines){
    const line = raw.replace(/\s+$/, "");
    if (/^-{5,}$/.test(line.trim())){ finish(); continue; }
    if (/^This workout log was generated by TrueCoach/i.test(line)) continue;
    const d = line.match(TC_DAY);
    if (d){ finish(); const dt = new Date(`${d[2]} ${+d[3]}, ${d[4]}`); if (isNaN(dt)) continue;
      w = { date: ymdOf(dt), title: "", status: "", notes: [], rows: [] }; mode = "head"; sawBlank = false; continue; }
    if (!w) continue;
    if (!line.trim()){ sawBlank = true; if (mode === "result") mode = "after"; continue; }
    if (mode === "head" && /^Title:/.test(line)){ w.title = line.replace(/^Title:\s*/, "").trim(); continue; }
    if (mode === "head" && /^Status:/.test(line)){ w.status = line.replace(/^Status:\s*/, "").trim().toLowerCase(); continue; }
    const r = line.match(TC_ROW);
    if (r){
      const pr = tcPrescription(r[3]);
      row = { group: r[1].toUpperCase(), name: r[2].replace(/\s+/g, " ").replace(/[,\s]+$/, "").trim(), sets: pr.sets, reps: pr.reps, notes: pr.note ? [pr.note] : [], results: [], text: [] };
      w.rows.push(row); mode = "row"; sawBlank = false; continue;
    }
    if (!row){ w.notes.push(line.replace(/^Warmup:\s*/, "Warm-up: ").trim()); continue; }
    if (mode === "row" && /^ {2,}\S/.test(raw) && !sawBlank) mode = "result";
    if (mode === "result"){
      const res = tcResult(line, parseInt(String(row.reps).split(",")[0], 10) || null);
      if (res && res.sets) row.results.push(...res.sets);
      if (res && res.text) row.text.push(res.text);
      continue;
    }
    row.notes.push(line.trim()); // coaching note or the parts of a complex
  }
  finish();
  // A missing "x": "7512" next to 75x12, or "268" (= 26x8) among 25-30 lb sets on a set of 8.
  for (const w of workouts) for (const r of w.rows){
    const planned = parseInt(String(r.reps).split(",")[0], 10) || null;
    const others = r.results.filter(x => x.weight != null && x.reps != null && x.weight < 300).map(x => x.weight).sort((a, b) => a - b);
    const med = others.length ? others[others.length >> 1] : null;
    r.results = r.results.map(x => {
      if (x.weight == null || !Number.isInteger(x.weight) || x.weight < 100 || (med != null && x.weight < med * 2 && x.weight < 300)) return x;
      const sx = String(x.weight);
      for (const k of [1, 2]){
        const W = +sx.slice(0, -k), R = +sx.slice(-k);
        if (!W || !R || R > 30) continue;
        const fitsW = med != null ? W >= med * 0.5 && W <= med * 1.5 : true, fitsR = planned ? Math.abs(R - planned) <= 4 : R <= 15;
        if (fitsW && fitsR && (med != null || others.some(o => sx.startsWith(String(o))))) return { weight: W, reps: R };
      }
      return x;
    });
  }
  workouts.sort((a, b) => a.date.localeCompare(b.date));
  return { client: head, workouts };
}
/* Turn a parsed log into a Trainer Tally program (weeks Monday-Sunday from the first workout) plus set logs.
 * libByName: {lowercase name: exercise} so rows link to the trainer's existing exercises (and their videos). */
export function truecoachToProgram(parsed, { clientId, name, libByName = {} }){
  const ws = parsed.workouts || []; if (!ws.length) return null;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const first = parse(ws[0].date), start = new Date(first.getFullYear(), first.getMonth(), first.getDate() - ((first.getDay() + 6) % 7));
  const nWeeks = weeksSince(start, parse(ws[ws.length - 1].date)) + 1;
  const label = d => d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + " '" + String(d.getFullYear()).slice(2);
  const weeks = Array.from({ length: nWeeks }, (_, i) => ({ id: pid("w"), label: label(new Date(start.getTime() + i * 7 * DAYMS + 3600000)), sessions: [] }));
  const program = { name: name || "TrueCoach history", clientId, status: "archived", startDate: ymdOf(start), imported: "truecoach", weeks };
  const logs = [], key = n => n.toLowerCase().replace(/\s+/g, " ").trim(), count = {};
  for (const w of ws) for (const r of w.rows){ const k = key(r.name); (count[k] = count[k] || {})[r.name] = (count[k][r.name] || 0) + 1; }
  const canon = Object.fromEntries(Object.entries(count).map(([k, v]) => [k, Object.entries(v).sort((a, b) => b[1] - a[1])[0][0]]));
  for (const w of ws){
    const dt = parse(w.date), wi = Math.round((dt - start) / DAYMS) >> 0, week = weeks[Math.floor(wi / 7)];
    const s = { id: pid("s"), name: w.title || "Workout", day: dt.getDay(), homework: false, notes: w.notes.join("\n"), rows: [] };
    for (const r of w.rows){
      const nm = canon[key(r.name)] || r.name, ex = libByName[nm.toLowerCase()];
      const note = [...r.notes, ...(r.text.length ? ["Logged: " + r.text.join(", ")] : [])].join(" · ");
      const row = { id: pid("r"), exId: ex ? ex.id : null, name: ex ? ex.name : nm, group: r.group, sets: r.sets, reps: r.reps, weight: "", note };
      s.rows.push(row);
      r.results.forEach((x, k) => logs.push({ program_id: null, session_id: s.id, row_id: row.id, set_no: k + 1, client_id: clientId, ex_name: row.name, reps: x.reps ?? null, weight: x.weight ?? null, done: true, logged_on: w.date }));
    }
    week.sessions.push(s);
  }
  return { program, logs, stats: { workouts: ws.length, from: ws[0].date, to: ws[ws.length - 1].date, sets: logs.length,
    logged: ws.filter(w => w.rows.some(r => r.results.length || r.text.length)).length, exercises: Object.keys(canon).length, weeks: nWeeks } };
}

/* ---------- progress between sessions ----------
 * Top set of a day = heaviest weight, most reps at that weight (bodyweight work: most reps). */
export function topSet(logs){
  let best = null;
  for (const l of logs || []){
    if (!l.done && l.reps == null && l.weight == null) continue;
    const w = n(l.weight), r = n(l.reps);
    if (!best || (w ?? -1) > (best.weight ?? -1) || ((w ?? -1) === (best.weight ?? -1) && (r ?? 0) > (best.reps ?? 0))) best = { weight: w, reps: r, timed: !!l.timed };
  }
  return best;
}
/* This time vs last time for one exercise: {dw, dr, text, dir: "up"|"down"|"same"} or null. */
export function liftDelta(cur, prev){
  if (!cur || !prev) return null;
  const dw = cur.weight != null && prev.weight != null ? Math.round((cur.weight - prev.weight) * 10) / 10 : 0;
  const dr = cur.reps != null && prev.reps != null ? cur.reps - prev.reps : 0;
  const part = (v, u) => (v > 0 ? "+" : "−") + Math.abs(v) + u;
  const bits = []; if (dw) bits.push(part(dw, " lb")); if (dr) bits.push(part(dr, cur.timed ? "s" : dr === 1 || dr === -1 ? " rep" : " reps"));
  const dir = dw > 0 || (dw === 0 && dr > 0) ? "up" : dw < 0 || (dw === 0 && dr < 0) ? "down" : "same";
  return { dw, dr, dir, text: bits.length ? bits.join(" · ") : "same as last time" };
}
/* The big three, matched by name. Dumbbell, incline, Romanian, sumo etc. don't count. */
export const STANDARD_LIFTS = [
  { key: "bench", label: "Bench press", test: n => /bench press/.test(n) && !/\b(db|dumbbell|incline|decline|kb|close|floor|single|sa)\b/.test(n) },
  { key: "squat", label: "Back squat", test: n => /back squat/.test(n) && !/\b(db|dumbbell|kb|goblet|box|pause|single|split)\b/.test(n) },
  { key: "dead", label: "Deadlift", test: n => /dead\s?lift/.test(n) && !/\b(romanian|rdl|sumo|kb|kettlebell|db|dumbbell|single|sl|trap|hex|stiff|deficit|defecit|depth|glute)\b/.test(n) }
];
/* Per standard lift: [{date, weight, reps}] heaviest set per day, across every name that matches. */
export function standardLiftHistory(logs){
  const out = {};
  for (const L of STANDARD_LIFTS){
    const days = {};
    for (const l of logs || []){
      const w = n(l.weight); if (w == null || !l.ex_name || !L.test(l.ex_name.toLowerCase())) continue;
      const d = String(l.logged_on).slice(0, 10);
      if (!days[d] || w > days[d].weight || (w === days[d].weight && (n(l.reps) || 0) > (days[d].reps || 0))) days[d] = { date: d, weight: w, reps: n(l.reps), name: l.ex_name };
    }
    out[L.key] = Object.values(days).sort((a, b) => a.date.localeCompare(b.date));
  }
  return out;
}

/* ---------- pre-session brief ----------
 * What to know walking into a session: for each exercise, what they did last time and what to do today,
 * plus a few flags (notes, a long gap, skipped homework, the package). Pure: the caller passes logs and billing stats.
 * Going up needs every set to hit its reps. With a rep range ("8-10") reps climb first, then weight once every set
 * reaches the top. Weight steps: +5 lb, +10 at 200+. Bodyweight: add a rep. A heavier last set: match it on all sets.
 * Stuck (missed reps and no better top set across the last 3 times): drop 5 lb or swap the exercise.
 * Returns {lines:[{rowId, name, last, lastDate, say, dir:"up"|"reps"|"hold"|"new"|"plan", weight?, stuck}], flags:[{text, tone, note?}]}.
 * `weight` is the suggested load when it differs from the plan, so "Use these numbers" can write it in. */
const fmtW = w => String(Math.round(w * 10) / 10);
const repRange = r => { const m = String((r && r.reps) || "").match(/(\d+)\s*[-–]\s*(\d+)/); return m ? [+m[1], +m[2]] : null; };
export function sessionBrief({ session, logs = [], notes = "", billing = null, before = new Date(), merges = null }){
  const cut = ymdOf(before), lines = [], flags = [];
  const byEx = {};
  for (const l of logs){
    if (!l.ex_name || (!l.done && l.reps == null && l.weight == null)) continue;
    const d = String(l.logged_on).slice(0, 10); if (d >= cut) continue;
    const k = liftKey(l.ex_name, merges); ((byEx[k] = byEx[k] || {})[d] = byEx[k][d] || []).push(l);
  }
  for (const r of (session && session.rows) || []){
    if (!r.name) continue;
    const days = byEx[liftKey(r.name, merges)] || {}, dates = Object.keys(days).sort(), lastDate = dates[dates.length - 1];
    if (!lastDate){ lines.push({ rowId: r.id, name: r.name, last: "", lastDate: "", say: "First time", dir: "new", stuck: false }); continue; }
    const sets = days[lastDate].sort((a, b) => a.set_no - b.set_no).map(l => ({ reps: n(l.reps), weight: n(l.weight), timed: !!l.timed, done: true })), secs = sets.some(x => x.timed);
    // Sets ticked done with no numbers (e.g. the client tapped done in their app) still count, as empty.
    const last = fmtSetLog(sets), top = topSet(sets) || { weight: null, reps: null }, pw = n(r.weight), range = repRange(r);
    const goal = k => range ? range[0] : repsFor(r, k);
    const full = sets.length >= setCount(r), hitAll = full && sets.every((s, k) => s.reps != null && (goal(k) == null || s.reps >= goal(k)));
    const hitTop = range ? full && sets.every(s => s.reps != null && s.reps >= range[1]) : hitAll;
    let say, dir, weight = null;
    if (top.weight != null && pw != null && pw > top.weight){ say = `Plan says ${fmtW(pw)}`; dir = "plan"; }
    else if (top.weight != null){
      const across = sets.every(s => s.weight === top.weight);
      if (hitTop && !across){ weight = top.weight; say = `${fmtW(weight)} for all sets`; dir = "up"; }
      else if (hitTop){ weight = top.weight + (top.weight >= 200 ? 10 : 5); say = `Try ${fmtW(weight)}`; dir = "up"; }
      else if (range && hitAll){ weight = top.weight; say = `${fmtW(weight)}, aim for ${range[1]}${secs ? "s" : " reps"}`; dir = "reps"; }
      else { weight = top.weight; say = `Stay at ${fmtW(weight)}, ${secs ? "came up short" : "missed reps"}`; dir = "hold"; }
    } else if (secs){ say = hitAll ? "Add 5–10s" : "Same again, came up short"; dir = hitAll ? "reps" : "hold"; }
    else { say = hitAll ? "Add a rep" : "Same again, missed reps"; dir = hitAll ? "reps" : "hold"; }
    // Stuck: not ready to go up, and the last 3 times the top set never beat the first of them.
    const tops = dates.slice(-3).map(d => topSet(days[d]) || { weight: null, reps: null });
    const stuck = (dir === "hold" || (dir === "reps" && range)) && tops.length === 3 && tops.slice(1).every(t => (t.weight ?? -1) < (tops[0].weight ?? -1) || ((t.weight ?? -1) === (tops[0].weight ?? -1) && (t.reps ?? 0) <= (tops[0].reps ?? 0)));
    if (stuck && dir === "hold" && top.weight != null && top.weight > 5){ weight = top.weight - 5; say = `Try ${fmtW(weight)} or swap it`; }
    if (weight != null && pw != null && weight === pw) weight = null;
    lines.push({ rowId: r.id, name: r.name, last, lastDate, say, dir, weight, stuck });
  }
  const note = String(notes || "").trim();
  if (note) flags.push({ text: note.length > 140 ? note.slice(0, 140) + "…" : note, tone: "warn", note: true });
  const allDays = logs.map(l => String(l.logged_on).slice(0, 10)).filter(d => d < cut).sort(), lastSeen = allDays.pop();
  if (lastSeen){ const gap = Math.round((parseYmd(cut) - parseYmd(lastSeen)) / DAYMS); if (gap >= 10) flags.push({ text: `First session in ${gap} days. Ease back in.`, tone: "warn" }); }
  // Homework: only for clients who log it themselves, when nothing came in over the last week.
  const hw = logs.filter(l => l.source === "client").map(l => String(l.logged_on).slice(0, 10)).filter(d => d < cut).sort().pop();
  if (hw){ const since = Math.round((parseYmd(cut) - parseYmd(hw)) / DAYMS); if (since > 7) flags.push({ text: `No homework logged in ${since} days`, tone: "info" }); }
  if (billing && billing.bill === "package"){
    const left = billing.remaining;
    if (billing.status === "owes") flags.push({ text: "Package not marked paid", tone: "warn" });
    else if (left != null && left <= 0) flags.push({ text: left < 0 ? `${-left} session${left === -1 ? "" : "s"} past the package. Renewal due` : "Last package used up. Renewal due", tone: "warn" });
    else if (billing.status === "low") flags.push({ text: `${left} session${left === 1 ? "" : "s"} left in the package`, tone: "info" });
  } else if (billing && billing.status === "owes") flags.push({ text: billing.label || "Owes money", tone: "warn" });
  return { lines, flags };
}

/* ---------- workouts a client adds from their app ---------- */
/* Main movement patterns, read from exercise names. */
const PATTERNS = [
  ["squat", /squat|leg press|lunge|step-?up|wall sit/i],
  ["hinge", /deadlift|rdl|hip thrust|bridge|swing|good ?morning|hamstring|back extension/i],
  ["push", /bench|press|push-?up|dip/i],
  ["pull", /row|pull-?up|chin-?up|pulldown|face pull|pull-?apart/i],
  ["core", /plank|dead ?bug|pallof|bird ?dog|carry|crunch|rollout|hollow/i]
];
const PRIMARY = { squat: /back squat|front squat|goblet squat|leg press|trap bar/i, hinge: /deadlift|rdl|hip thrust/i, push: /bench|overhead press|incline/i, pull: /pull-?up|row|pulldown/i };
export const patternOf = name => (PATTERNS.find(([, re]) => re.test(name || "")) || [""])[0];
// Accessories that support each main lift, doable with little equipment, and balance work. First listed is preferred.
const ACCESSORY = {
  squat: [["Bulgarian Split Squat", "3", "8 each"], ["Step-Up", "3", "8 each"], ["Reverse Lunge", "3", "8 each"]],
  hinge: [["Single-Leg RDL", "3", "8 each"], ["Glute Bridge", "3", "12"], ["Bird Dog", "2", "8 each"]],
  push: [["Push-Up", "3", "10-15"], ["Half-Kneeling Dumbbell Press", "3", "8 each"]],
  pull: [["One-Arm Dumbbell Row", "3", "10 each"], ["Inverted Row", "3", "8-12"], ["Face Pull", "3", "15"]]
};
const BALANCE = { squat: ["Goblet Squat", "3", "10"], hinge: ["Glute Bridge", "3", "12"], push: ["Push-Up", "3", "10-15"], pull: ["One-Arm Dumbbell Row", "3", "10 each"] };
const STABILITY = [["Side Plank", "3", "20-30s each"], ["Dead Bug", "3", "8 each"], ["Single-Leg Balance Reach", "2", "6 each"], ["Suitcase Carry", "3", "30 yd each"]];
const LABEL = { squat: "squat", hinge: "hinge (deadlift)", push: "push (bench and press)", pull: "pull (rows)" };

/* A homework workout that fits between the client's last session and their next one:
 * accessories for the main lifts in those sessions, the patterns they skip (balance), and single-leg and core stability.
 * last/next: sessions ({name, rows}) or null. library: the trainer's exercises (names are matched so videos show). seed varies the pick. */
export function suggestWorkout({ last, next, week = [], library = [], seed = 0, equipment = null, gym = false }){
  const rowsOf = s => (s && s.rows || []).filter(r => r.name);
  // The rest of the week counts too: patterns it already covers aren't "missing", and its exercises aren't repeated.
  const near = [...rowsOf(last), ...rowsOf(next), ...(week || []).flatMap(rowsOf)];
  const hit = new Set(near.map(r => patternOf(r.name)).filter(Boolean));
  const primaries = [...new Set(near.filter(r => { const p = patternOf(r.name); return PRIMARY[p] && PRIMARY[p].test(r.name); }).map(r => patternOf(r.name)))];
  const used = new Set(near.map(r => r.name.toLowerCase()));
  const lib = Object.fromEntries((library || []).filter(e => e && e.name).map(e => [e.name.toLowerCase(), e]));
  const out = [], take = ([name, sets, reps], why) => { if (out.some(r => r.name.toLowerCase() === name.toLowerCase())) return false;
    const e = lib[name.toLowerCase()]; out.push({ name: e ? e.name : name, exId: e ? e.id : null, sets, reps, weight: "", note: why }); return true; };
  const rot = (list, k) => list.map((_, i) => list[(i + k) % list.length]);
  // 1. Accessories for each main lift (skipping exercises they already do in those sessions).
  for (const p of primaries.slice(0, 2)) for (const a of rot(ACCESSORY[p], seed)) if (!used.has(a[0].toLowerCase()) && take(a, "Supports your " + LABEL[p])) break;
  // 2. Balance: a pattern neither session covers.
  const missing = ["pull", "hinge", "squat", "push"].filter(p => !hit.has(p));
  for (const p of rot(missing, seed).slice(0, primaries.length ? 1 : 2)) take(BALANCE[p], "Balances out the week");
  // 3. Stability: one single-side or anti-rotation piece and one core piece.
  let k = 0; for (const s of rot(STABILITY, seed)) if (k < 2 && !used.has(s[0].toLowerCase()) && take(s, "Balance and core control")) k++;
  while (out.length < 4){ const a = rot(ACCESSORY.pull, seed + out.length)[0]; if (!take(a, "Balances out the week")) break; }
  out.forEach((r, i) => { r.id = pid("r"); r.group = String.fromCharCode(65 + Math.floor(i / 2)) + (i % 2 + 1); });
  const focus = primaries.slice(0, 2).map(p => LABEL[p].replace(/ \(.*/, ""));
  const why = `${last ? `Last session: ${last.name}.` : ""}${next ? ` Next: ${next.name}.` : ""} Looking at your whole week, this adds ${focus.length ? `accessories for your ${focus.join(" and ")}` : "whole-body work"}${missing.length ? `, some ${missing.slice(0, 2).map(p => LABEL[p].replace(/ \(.*/, "")).join(" and ")} for balance` : ""}, plus single-leg and core control. About 30 minutes.`.trim();
  // Fit it to the client's equipment: anything they can't do becomes an equivalent (the note stays, the swap isn't flagged).
  const rows = equipment || gym ? adaptRows(out, gym ? GYM : equipment, { library, seed, gym }).map(r => { const { swappedFrom, cantDo, ...x } = r; return x; }).filter((r, i, a) => a.findIndex(y => y.name === r.name) === i) : out;
  return { name: "Balance + accessories", notes: "", rows, why };
}

/* Puts workouts a client added (client_workouts rows: {id, program_id, on_date, data:{name, notes, rows}}) into the program's weeks
 * as homework on their day, marked byClient. Returns a copy; the program itself isn't changed. */
export function withClientWorkouts(p, cws){
  const mine = (cws || []).filter(w => w.program_id === p.id); if (!mine.length || !p.startDate) return p;
  const q = { ...p, weeks: (p.weeks || []).map(w => ({ ...w, sessions: [...(w.sessions || [])] })) }, z = weekZero(p);
  for (const w of mine){ const d = parseYmd(String(w.on_date).slice(0, 10)), wi = Math.floor((d - z) / (7 * DAYMS) + 0.01);
    if (wi < 0 || wi >= q.weeks.length) continue;
    q.weeks[wi].sessions.push({ ...(w.data || {}), id: w.id, homework: true, byClient: true, on: String(w.on_date).slice(0, 10), day: d.getDay(), rows: ((w.data || {}).rows || []) }); }
  return q;
}

/* ---------- equipment the client has at home, and swapping to equivalents ---------- */
export const EQUIPMENT = [["bodyweight", "Just my body"], ["dumbbells", "Dumbbells"], ["kettlebell", "Kettlebell"], ["bands", "Bands"], ["bench", "Bench"], ["pullup", "Pull-up bar"], ["box", "Box or step"], ["barbell", "Barbell"], ["trx", "TRX straps"], ["medball", "Medicine ball"], ["sliders", "Sliders"], ["gym", "Gym machines"]];
// Equivalents by movement. need: any one of these sets of equipment is enough.
const ALTS = [
  ["squat", "Goblet Squat", [["dumbbells"], ["kettlebell"]], "10"], ["squat", "Bodyweight Squat", [["bodyweight"]], "15"], ["squat", "Reverse Lunge", [["bodyweight"]], "8 each"],
  ["squat", "Split Squat", [["bodyweight"]], "8 each"], ["squat", "Bulgarian Split Squat", [["dumbbells", "bench"], ["bench"]], "8 each"], ["squat", "Step-Up", [["box"], ["bench"]], "8 each"],
  ["squat", "Band Squat", [["bands"]], "12"], ["squat", "Box Squat", [["box"], ["bench"]], "10"], ["squat", "Wall Sit", [["bodyweight"]], "30-45s"], ["squat", "Back Squat", [["barbell"]], "6-8"], ["squat", "Leg Press", [["gym"]], "10-12"],
  ["hinge", "Single-Leg RDL", [["dumbbells"], ["kettlebell"], ["bodyweight"]], "8 each"], ["hinge", "Glute Bridge", [["bodyweight"]], "12"], ["hinge", "Single-Leg Glute Bridge", [["bodyweight"]], "10 each"],
  ["hinge", "Kettlebell Swing", [["kettlebell"]], "15"], ["hinge", "Dumbbell RDL", [["dumbbells"]], "10"], ["hinge", "Band Good Morning", [["bands"]], "12"], ["hinge", "Romanian Deadlift", [["barbell"]], "8"],
  ["hinge", "Hamstring Curl", [["gym"]], "10-12"],
  ["push", "Push-Up", [["bodyweight"]], "10-15"], ["push", "Incline Push-Up", [["bodyweight"]], "12"], ["push", "Dumbbell Floor Press", [["dumbbells"]], "10"],
  ["push", "Dumbbell Bench Press", [["dumbbells", "bench"]], "8-10"], ["push", "Band Chest Press", [["bands"]], "12"], ["push", "Half-Kneeling Dumbbell Press", [["dumbbells"], ["kettlebell"]], "8 each"],
  ["push", "Pike Push-Up", [["bodyweight"]], "8"], ["push", "Bench Press", [["barbell", "bench"]], "6-8"],
  ["pull", "One-Arm Dumbbell Row", [["dumbbells"], ["kettlebell"]], "10 each"], ["pull", "Band Row", [["bands"]], "12"], ["pull", "Band Pull-Apart", [["bands"]], "15"],
  ["pull", "Prone Y-T-W", [["bodyweight"]], "6 each"], ["pull", "Inverted Row", [["pullup"], ["gym"]], "8-12"], ["pull", "Pull-Up", [["pullup"]], "AMRAP"],
  ["pull", "Face Pull", [["gym"], ["bands"]], "15"], ["pull", "Lat Pulldown", [["gym"]], "10"], ["pull", "Seated Cable Row", [["gym"]], "10-12"], ["pull", "Chest-Supported Row", [["dumbbells", "bench"]], "10"],
  ["core", "Dead Bug", [["bodyweight"]], "8 each"], ["core", "Side Plank", [["bodyweight"]], "20-30s each"], ["core", "Plank", [["bodyweight"]], "30-45s"], ["core", "Bird Dog", [["bodyweight"]], "8 each"],
  ["core", "Pallof Press", [["bands"], ["gym"]], "10 each"], ["core", "Suitcase Carry", [["dumbbells"], ["kettlebell"]], "30 yd each"], ["core", "Farmer Carry", [["dumbbells"], ["kettlebell"]], "40 yd"],
  ["core", "Single-Leg Balance Reach", [["bodyweight"]], "6 each"],
  ["pull", "TRX Row", [["trx"]], "10-12"], ["push", "TRX Chest Press", [["trx"]], "10"], ["hinge", "TRX Hamstring Curl", [["trx"]], "10"], ["squat", "TRX Squat", [["trx"]], "12"],
  ["core", "Med Ball Slam", [["medball"]], "10"], ["core", "Med Ball Russian Twist", [["medball"]], "10 each"], ["squat", "Med Ball Goblet Squat", [["medball"]], "12"],
  ["squat", "Dumbbell Reverse Lunge", [["dumbbells"], ["kettlebell"]], "8 each"], ["squat", "Dumbbell Step-Up", [["dumbbells", "box"], ["dumbbells", "bench"]], "8 each"], ["hinge", "Hip Thrust", [["barbell", "bench"], ["dumbbells", "bench"]], "10"],
  ["hinge", "Slider Hamstring Curl", [["sliders"]], "8-10"], ["squat", "Slider Reverse Lunge", [["sliders"]], "8 each"], ["core", "Slider Body Saw", [["sliders"]], "8"], ["core", "Slider Mountain Climber", [["sliders"]], "20"]
];
const ALT_BY = Object.fromEntries(ALTS.map(a => [a[1].toLowerCase(), a]));
/* What an exercise needs, from the list above, else the trainer's library (equipment field), else its name. */
export function needOf(name, libEquip){
  const a = ALT_BY[String(name || "").toLowerCase()]; if (a) return a[2];
  const t = (String(libEquip || "") + " " + String(name || "")).toLowerCase();
  if (/barbell|trap bar|back squat|front squat|deadlift(?!.*(dumbbell|kettlebell))/.test(t)) return [["barbell"]];
  if (/cable|machine|pulldown|leg press|leg extension|smith/.test(t)) return [["gym"]];
  if (/\btrx\b|suspension/.test(t)) return [["trx"]];
  if (/med(icine)? ?ball|wall ball|ball slam/.test(t)) return [["medball"]];
  if (/slider/.test(t)) return [["sliders"]];
  if (/kettlebell|swing/.test(t)) return [["kettlebell"]];
  if (/dumbbell|\bdb\b|goblet/.test(t)) return [["dumbbells"], ["kettlebell"]];
  if (/band/.test(t)) return [["bands"]];
  if (/pull-?up|chin-?up/.test(t)) return [["pullup"]];
  if (/box|step-?up/.test(t)) return [["box"], ["bench"]];
  return [["bodyweight"]];
}
/* Gym gear: an exercise that needs one of these is a "gym" exercise; one that doesn't is a home one. */
const LOADED = new Set(["dumbbells", "kettlebell", "barbell", "gym", "bench"]);
// The usual gym version of common home exercises; anything else picks a loaded one for the same movement.
const UPGRADE = { "push-up": "Dumbbell Bench Press", "incline push-up": "Dumbbell Bench Press", "band chest press": "Dumbbell Bench Press", "glute bridge": "Hip Thrust", "single-leg glute bridge": "Hip Thrust",
  "band row": "Seated Cable Row", "inverted row": "Lat Pulldown", "trx row": "Seated Cable Row", "bodyweight squat": "Goblet Squat", "band squat": "Goblet Squat", "box squat": "Goblet Squat",
  "reverse lunge": "Dumbbell Reverse Lunge", "split squat": "Bulgarian Split Squat", "step-up": "Dumbbell Step-Up", "band good morning": "Dumbbell RDL", "slider hamstring curl": "Hamstring Curl", "trx hamstring curl": "Hamstring Curl", "pike push-up": "Half-Kneeling Dumbbell Press" };
export const isLoaded = need => need.every(set => set.some(k => LOADED.has(k)));
export const GYM = ["dumbbells", "kettlebell", "bands", "bench", "pullup", "box", "barbell", "trx", "medball", "sliders", "gym"];
export const canDo = (need, eq) => { const have = new Set(["bodyweight", ...(eq || [])]); return need.some(set => set.every(k => have.has(k))); };

/* A homework's rows adjusted to today's equipment. Rows the client can't do get an equivalent for the same movement.
 * vary (a repeat): every row that has another option swaps to it, so the workout isn't the same twice in a row.
 * Each changed row keeps its id and sets, gets the new name and reps, and swappedFrom = the original name. */
export function adaptRows(rows, eq, { library = [], vary = false, seed = 0, gym = false } = {}){
  const lib = Object.fromEntries((library || []).filter(e => e && e.name).map(e => [e.name.toLowerCase(), e]));
  const taken = new Set((rows || []).map(r => String(r.name || "").toLowerCase()));
  return (rows || []).map((r, i) => {
    const e = lib[String(r.name || "").toLowerCase()], need = needOf(r.name, e && e.equipment), ok = canDo(need, eq);
    const pat = patternOf(r.name) || (/carry|balance/i.test(r.name) ? "core" : "");
    // At the gym, a home-style strength exercise (bodyweight, bands, TRX...) becomes a loaded one for the same movement. Core stays.
    if (gym && !vary && ok && pat && pat !== "core" && !need.some(set => set.some(k => LOADED.has(k)))){ // can't already take weight
      const direct = UPGRADE[String(r.name || "").toLowerCase()], d = direct && ALT_BY[direct.toLowerCase()];
      if (d && canDo(d[2], eq) && !taken.has(direct.toLowerCase())){ taken.add(direct.toLowerCase()); const le = lib[direct.toLowerCase()]; return { ...r, name: le ? le.name : d[1], exId: le ? le.id : null, reps: d[3], weight: "", swappedFrom: r.name }; }
      const one = n => /split|lunge|step|single|one-arm|each/i.test(n), all = ALTS.filter(a => a[0] === pat && isLoaded(a[2]) && canDo(a[2], eq) && !taken.has(a[1].toLowerCase()) && !/floor/i.test(a[1]));
      const same = all.filter(a => one(a[1]) === one(r.name)), up = same.length ? same : all; // single-leg stays single-leg
      if (!up.length) return r;
      const a = up[(seed + i) % up.length]; taken.add(a[1].toLowerCase()); const le = lib[a[1].toLowerCase()];
      return { ...r, name: le ? le.name : a[1], exId: le ? le.id : null, reps: a[3], weight: "", swappedFrom: r.name };
    }
    if (ok && !vary) return r;
    // Options that use the gear they have come before bodyweight ones, so picking TRX or sliders gets used.
    const gear = a => a[2].some(set => set.some(k => k !== "bodyweight") && canDo([set], eq)) ? 0 : 1;
    const opts = ALTS.filter(a => a[0] === pat && canDo(a[2], eq) && !taken.has(a[1].toLowerCase())).map((a, j) => [a, j]).sort((x, y) => gear(x[0]) - gear(y[0]) || x[1] - y[1]).map(x => x[0]);
    if (!opts.length) return ok ? r : { ...r, cantDo: true };
    const a = opts[(vary ? i + seed : seed) % opts.length]; taken.add(a[1].toLowerCase());
    const le = lib[a[1].toLowerCase()];
    return { ...r, name: le ? le.name : a[1], exId: le ? le.id : null, reps: a[3], weight: "", swappedFrom: r.name };
  });
}

/* ---------- a client asking for a workout or a swap in their own words ---------- */
const FOCUS = [
  ["Legs", ["squat", "hinge", "squat", "hinge"], /\b(legs?|lower|squats?|glutes?|quads?|hamstrings?|butt|hips?)\b/],
  ["Upper body", ["push", "pull", "push", "pull"], /\b(upper|arms?|chest|back|shoulders?|biceps?|triceps?|push|pull)\b/],
  ["Core", ["core", "core", "hinge", "core"], /\b(core|abs?|stomach|plank)\b/],
  ["Full body", ["squat", "push", "hinge", "pull"], /\b(full|whole|total|everything)\b/]
];
/* Reads "30 min legs, hotel gym, knee is a bit sore" into a focus, a length and whether something hurts. */
export function readAsk(text){
  const t = String(text || "").toLowerCase(), f = FOCUS.find(x => x[2].test(t));
  const m = t.match(/(\d{1,3})\s*(?:-?\s*)(?:min|mins|minutes?)\b/) || t.match(/\b(half an hour)\b/) || t.match(/\b(an? hour)\b/);
  const minutes = m ? (/half/.test(m[1]) ? 30 : /hour/.test(m[1]) ? 60 : Math.max(10, Math.min(90, +m[1]))) : /\b(quick|short)\b/.test(t) ? 20 : null;
  const hurt = (t.match(/\b(knee|back|shoulder|hip|wrist|elbow|ankle|neck)s?\b[^.,;]*\b(sore|hurts?|pain|tweaked|injur\w*|achy|bad)\b|\b(sore|hurts?|pain|tweaked|injur\w*|achy|bad)\b[^.,;]*\b(knee|back|shoulder|hip|wrist|elbow|ankle|neck)s?\b/) || []);
  return { focus: f ? f[0] : null, patterns: f ? f[1] : null, minutes, hurt: hurt[1] || hurt[4] || (/\b(sore|hurts?|pain|injur\w*)\b/.test(t) ? "sore" : "") };
}

/* A workout from what the client asked for. Without a clear focus it's the usual "fits around your sessions" one.
 * Uses only the equipment picked; about 7 minutes an exercise. */
export function askWorkout({ ask = "", last = null, next = null, week = [], library = [], seed = 0, equipment = null, gym = false }){
  const A = readAsk(ask), eq = gym ? GYM : equipment || EQUIPMENT.map(e => e[0]);
  let w;
  if (!A.patterns) w = suggestWorkout({ last, next, week, library, seed, equipment, gym });
  else {
    const n = Math.max(3, Math.min(8, Math.round((A.minutes || 30) / 7))), lib = Object.fromEntries((library || []).filter(e => e && e.name).map(e => [e.name.toLowerCase(), e]));
    // Skip exercises already in this week's other workouts when there's another option.
    const done = new Set([last, next, ...(week || [])].flatMap(x => (x && x.rows || []).map(r => String(r.name || "").toLowerCase())));
    const taken = new Set(), rows = [], pats = Array.from({ length: n }, (_, i) => i === n - 1 && A.focus !== "Core" ? "core" : A.patterns[i % A.patterns.length]);
    pats.forEach((pat, i) => { const all = ALTS.filter(a => a[0] === pat && canDo(a[2], eq) && !taken.has(a[1].toLowerCase())), fresh = all.filter(a => !done.has(a[1].toLowerCase())), pool = fresh.length ? fresh : all, heavy = gym && pat !== "core" ? pool.filter(a => isLoaded(a[2])) : [], opts = heavy.length ? heavy : pool; if (!opts.length) return;
      const a = opts[(seed + Math.floor(i / A.patterns.length)) % opts.length]; taken.add(a[1].toLowerCase()); const e = lib[a[1].toLowerCase()];
      rows.push({ id: pid("r"), name: e ? e.name : a[1], exId: e ? e.id : null, group: "", sets: "3", reps: a[3], weight: "", note: "" }); });
    rows.forEach((r, i) => { r.group = String.fromCharCode(65 + Math.floor(i / 2)) + (i % 2 + 1); });
    w = { name: A.focus, notes: "", rows, why: `${A.focus}, about ${A.minutes || 30} minutes, ${gym ? "at the gym" : "with what you have"}. Do the A pair back to back, rest a minute, then the next pair.` };
  }
  if (A.hurt) w.why = (w.why || "") + ` Since your ${A.hurt === "sore" ? "body is sore" : A.hurt + " is bothering you"}, go lighter, skip anything that hurts, and tell your trainer.`;
  return w;
}

const GENTLE = /^(Box Squat|Wall Sit|Glute Bridge|Band Good Morning|Incline Push-Up|Band Chest Press|Band Row|Band Pull-Apart|Chest-Supported Row|Dead Bug|Bird Dog|Plank)$/;
export const SWAP_REASONS = [["equipment", "Don't have it"], ["busy", "Machine's taken"], ["hurts", "It hurts"], ["dislike", "Something else"]];
/* Up to n swaps for one exercise: same movement, doable with the equipment picked, not already in the workout.
 * "hurts" puts the gentler (bodyweight, single-side) options first. Returns [{name, exId, reps, why}]. */
export function swapOptions(name, { equipment = null, library = [], exclude = [], reason = "", seed = 0, n = 3 } = {}){
  const eq = (equipment || EQUIPMENT.map(e => e[0])).filter(k => !(reason === "busy" && k === "gym"));
  const lib = Object.fromEntries((library || []).filter(e => e && e.name).map(e => [e.name.toLowerCase(), e]));
  const skip = new Set([name, ...exclude].map(x => String(x || "").toLowerCase()));
  const pat = patternOf(name) || (/carry|balance|core|ab/i.test(name) ? "core" : "");
  if (!pat) return [];
  let opts = ALTS.filter(a => a[0] === pat && canDo(a[2], eq) && !skip.has(a[1].toLowerCase()));
  if (reason === "hurts") opts = [...opts.filter(a => GENTLE.test(a[1])), ...opts.filter(a => !GENTLE.test(a[1]))];
  else opts = opts.map((_, i) => opts[(i + seed) % opts.length]);
  const why = { equipment: "Same movement, with what you have", busy: "Same movement, no machine needed", hurts: "Gentler on the joints. Go light and stop if it hurts", dislike: "Same movement, different exercise" }[reason] || "Same movement";
  return opts.slice(0, n).map(a => { const e = lib[a[1].toLowerCase()]; return { name: e ? e.name : a[1], exId: e ? e.id : null, reps: a[3], why }; });
}

/* ---------- running (Garmin run summaries) ---------- */
// Pace as seconds per mile. Accepts "13:23", "13:23 /mi", "13.5" (minutes), or a number of seconds.
export function parsePace(v){
  if (v == null || v === "") return null;
  if (typeof v === "number") return v > 0 ? Math.round(v) : null;
  const t = String(v).trim(), m = /^(\d{1,2}):(\d{2})/.exec(t);
  if (m) return +m[1] * 60 + +m[2];
  const n = parseFloat(t); return isFinite(n) && n > 0 ? Math.round(n < 40 ? n * 60 : n) : null;
}
export const fmtPace = s => s == null || !isFinite(s) ? "–" : Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");
// Heartbeats per mile: average heart rate × minutes per mile. Lower means she covers a mile on fewer beats, i.e. fitter.
export const beatsPerMile = r => r && r.hr && r.paceSec ? Math.round(r.hr * r.paceSec / 60) : null;
export function cleanRun(r){
  const miles = parseFloat(r.miles), paceSec = parsePace(r.paceSec ?? r.pace), hr = parseInt(r.hr, 10);
  if (!(miles > 0) || !paceSec) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || "")) ? r.date : "";
  return { id: r.id || "run" + Math.random().toString(36).slice(2, 9), date, miles: Math.round(miles * 100) / 100, paceSec, hr: hr > 40 && hr < 230 ? hr : null, note: String(r.note || "").slice(0, 200), source: r.source || "" };
}
// Runs on days live in client_workouts with program_id "runs": {id, on_date, data:{kind:"run", label, miles, pace, hr, note, by, done?:{miles, paceSec, hr}}}.
// The trainer or the client can put one on a day; whoever logs it fills `done`.
export const RUN_PROGRAM = "runs";
export const runRowsOf = cws => (cws || []).filter(w => w.program_id === RUN_PROGRAM)
  .map(w => ({ ...(w.data || {}), id: w.id, on: String(w.on_date).slice(0, 10) })).sort((a, b) => a.on.localeCompare(b.on));
// Every finished run, oldest first: the trainer's (screenshots, maybe undated) plus runs logged on a day.
export function allRuns(clientRuns, rows){
  const own = (clientRuns || []).filter(Boolean);
  const done = (rows || []).filter(r => r.done && r.done.miles && r.done.paceSec).map(r => ({ id: r.id, date: r.on, miles: r.done.miles, paceSec: r.done.paceSec, hr: r.done.hr || null, note: r.label || "", source: r.by === "client" ? "client" : "trainer", row: true }));
  return [...own.filter(r => !r.date), ...[...own.filter(r => r.date), ...done].sort((a, b) => a.date.localeCompare(b.date))];
}
export function cleanPlannedRun(x){
  const n = v => { const f = parseFloat(v); return f > 0 && f < 100 ? Math.round(f * 100) / 100 : null; };
  return { kind: "run", label: String(x.label || "Run").trim().slice(0, 60) || "Run", miles: n(x.miles), pace: String(x.pace || "").trim().slice(0, 30), hr: String(x.hr || "").trim().slice(0, 30), note: String(x.note || "").trim().slice(0, 200) };
}
export function cleanDoneRun(x){
  const miles = parseFloat(x.miles), paceSec = parsePace(x.pace ?? x.paceSec), hr = parseInt(x.hr, 10);
  if (!(miles > 0 && miles < 100) || !paceSec) return null;
  return { miles: Math.round(miles * 100) / 100, paceSec, hr: hr > 40 && hr < 230 ? hr : null };
}

// Only planned fields travel with a workout. Never copy logs, identifiers,
// private notes, client-generated history or an old calendar assignment.
export function plannedCopy(source,{day,cross=false,weights=!cross,name=source.name}={}){
  const portable=(v)=>String(v??"").trim();
  const out=newSession(portable(name)||"Workout");
  if(day!=null)out.day=day;
  out.homework=!!source.homework&&!source.wasSession;
  out.notes=cross?"":portable(source.notes);
  out.rows=(source.rows||[]).filter(x=>portable(x.name)).map(x=>({
    ...newRow(),name:portable(x.name),exId:x.exId||null,group:portable(x.group),
    sets:portable(x.sets),reps:portable(x.reps),weight:weights?portable(x.weight):"",note:cross?"":portable(x.note)
  }));
  return out;
}

// Reject internal labels in client-facing fields before approval. Trainer
// summaries, prompts and flags never become part of the approved workout.
export function reviewableDraft(result){
  const marker=/\b(?:A\.?I\.?|Claude|ChatGPT|Anthropic|OpenAI|artificial intelligence|language model|generated by|drafted by)\b/i;
  const visible=[];
  const sessions=[...(result.sessions||[])];
  if(result.name)visible.push(result.name);
  for(const week of result.weeks||[]){visible.push(week.label);sessions.push(...(week.sessions||[]));}
  for(const s of sessions){
    visible.push(s.name,s.notes);
    for(const r of s.rows||[])visible.push(r.name,r.sets,r.reps,r.group,r.weight,r.note,r.cues);
  }
  return sessions.length>0&&sessions.every(s=>s.rows?.some(r=>String(r.name||"").trim()))&&!visible.some(v=>marker.test(String(v??"")));
}
