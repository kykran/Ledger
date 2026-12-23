import {cycleWeeks,sampleCycle} from "./progression.js";
import { coach } from "./coach.js";
/* Trainer Tally · Programs (trainer side).
 * Exercise library, per-client programs (weeks > sessions > rows), set logging, measurements and progress charts.
 * app.js calls attach(ctx) once and then render()/onClick()/onChange()/onInput() while the Programs tab is open.
 * Data goes through ctx.A.programs (see adapter-hosted.js / programs-demo.js). */
import { plannedCopy, reviewableDraft, pid, newRow, newSession, newWeek, newProgram, copySession, copyWeek, repeatSession, repeatWeek, setCount,
  bodyFat4, ageOn, liftHistory, lineChart, LINECHART_CSS, videoEmbed, VIDEO_CSS, grpClass, GROUP_CSS, segments, moveRow, moveBlock, relabel, letterOf, normalizeBlocks, linkUp, splitAt, addToBlocks, parseSetsReps, fmtSetsReps, repsFor, programTodos, parseSetLog, fmtSetLog, timedPlan, sessionForDate, weekZero, weekStartDay, weeksSince, sessionBrief, findSession, parseTrueCoach, truecoachToProgram, topSet, liftDelta, STANDARD_LIFTS, standardLiftHistory, liftKey, autoLiftKey, liftGroups, parsePace, fmtPace, beatsPerMile, cleanRun, RUN_PROGRAM, runRowsOf, allRuns, cleanPlannedRun, cleanDoneRun, EQUIPMENT } from "./programs-core.js";
import { STARTER_EXERCISES } from "./exercise-seed.js";
import { accessBlock, accessAct, loadAccess } from "./client-access.js";
import { createVoice, voiceContext, VOICE_CSS } from "./programs-voice.js";

let C = null; // context from app.js
let VOICE = null; // mic + /api/voice, when the adapter has it
const PG = { ready: null, loading: false, view: "clients", clientId: null, progId: null, week: 0, sub: "program",
  lib: null, progs: null, logs: {}, meas: {}, clip: null, repeat: null, confirm: null, save: "", libQ: "", lift: "", link: {}, access: {}, cw: {}, edEx: null, videoUrls: {},
  shared: [], sharedLib: [], sharing: false, shareList: null, ss: {}, qa: null, filled: {}, layout: "days", scrollTo: null, mode: "record", recs: {} };
try { const v = localStorage.getItem("tt.pg.layout"); if (v === "cal" || v === "days") PG.layout = v; const m = localStorage.getItem("tt.pg.mode"); if (m === "plan" || m === "record") PG.mode = m; } catch (x){}
/* Record mode is the default: every session shows a line to log each exercise. Plan mode is for writing the program.
 * Each session keeps its own recording date (the day it was already logged, else today). PG.rec is the session last used. */
function recOf(s){
  let R = PG.recs[s.id];
  if (!R){ const have = (PG.logs[PG.clientId] || []).find(l => l.session_id === s.id); R = PG.recs[s.id] = { sid: s.id, date: have ? String(have.logged_on).slice(0, 10) : today(), extra: {}, lastRow: null }; }
  return R;
}
const written = s => (s.rows || []).some(r => r.name);
/* Record only makes sense once something is written: an empty week shows the Plan board whatever the toggle says. */
/* Once a week was opened empty, it stays on Plan while you draft it, until you tap Record. */
function modeFor(week){
  if (PG.mode !== "record" || !week) return "plan";
  if (PG.draftWeek === week.id) return "plan";
  if (!(week.sessions || []).some(written)){ PG.draftWeek = week.id; return "plan"; }
  return "record";
}
let MODE = PG.mode; // the mode in effect for the week on screen (set in renderProgram)
const recording = s => MODE === "record" && written(s);
const timers = {};

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const fmtDay = d => { if (!d) return "–"; const [y, m, dd] = String(d).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString(undefined, y === new Date().getFullYear() ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" }); };
const num = v => { const x = parseFloat(v); return isFinite(x) ? x : null; };
const P = () => PG.progs && [...PG.progs, ...PG.shared].find(p => p.id === PG.progId);
const libById = () => Object.fromEntries([...(PG.sharedLib || []), ...(PG.lib || [])].map(e => [e.id, e]));
const libByName = () => Object.fromEntries((PG.lib || []).map(e => [e.name.trim().toLowerCase(), e]));
/* Programs other trainers shared with me show up as virtual clients: "sh:<owner>:<their client id>". */
/* Match shared programs to the existing local client when names coincide. */
const nameKey = n => String(n || "").trim().toLowerCase();
/* Exercise names that count as one lift (spelling, short forms, word order), plus the trainer's own merges. */
const merges = () => (C.S.prof && C.S.prof.liftMerges) || {};
/* Memoized: Record calls this for every log on every row, and long histories run to thousands of sets. */
let lkMemo = { m: null, c: new Map() };
const lk = n => { const m = merges(); if (lkMemo.m !== m) lkMemo = { m, c: new Map() }; const s = String(n || ""); let k = lkMemo.c.get(s); if (k === undefined){ k = liftKey(s, m); lkMemo.c.set(s, k); } return k; };
const myClients = () => C.S.allClients || C.S.clients || [];
const twinOf = p => p.clientName ? myClients().find(c => [c.name, ...(c.aliases || [])].some(n => nameKey(n) === nameKey(p.clientName))) : null;
const sharedClients = () => { const out = {}; for (const p of PG.shared){ if (twinOf(p)) continue; const id = "sh:" + p.ownerId + ":" + p.clientId; out[id] = out[id] || { id, name: p.clientName || "Client", shared: true, ownerId: p.ownerId, ownerName: p.ownerName, realId: p.clientId }; } return Object.values(out); };
const client = id => myClients().find(c => c.id === id) || sharedClients().find(c => c.id === id);
const progsOf = c => c.shared ? PG.shared.filter(p => p.ownerId === c.ownerId && p.clientId === c.realId) : [...(PG.progs || []).filter(p => p.clientId === c.id), ...PG.shared.filter(p => twinOf(p) === c)];
/* Plan mode can show several weeks at once: lookups prefer the week you're working in (PG.week). */
const inWk = sel => document.querySelector(`#main [data-wk="${PG.week}"] ${sel}`) || document.querySelector(`#main ${sel}`);
function wkFrom(el){ const w = el && el.closest && el.closest("[data-wk]"); if (w) PG.week = +w.getAttribute("data-wk"); }
/* Re-render without losing your place: the field you were typing in keeps focus and cursor position. */
const FKEYS = ["data-pg", "data-s", "data-r", "data-f", "data-n"];
let calendarBlank=null;
function weeksForSave(p){
  const tmp=calendarBlank;
  const weeks=p.weeks.slice();
  if(tmp?.p===p&&!tmp.blank.rows.length&&tmp.blank.name===tmp.initial&&!tmp.blank.notes&&!tmp.blank.homework){
    const i=weeks.indexOf(tmp.week);
    if(i>=0)weeks[i]={...tmp.week,sessions:tmp.week.sessions.filter(s=>s!==tmp.blank)};
    while(weeks.length>tmp.count&&!weeks.at(-1).sessions.length)weeks.pop();
  }
  return weeks;
}
function clearUnusedBlank(){
  if(!calendarBlank)return;
  const {p,blank,week,count,initial}=calendarBlank;
  if(blank.rows.length||blank.name!==initial||blank.notes||blank.homework){calendarBlank=null;return;}
  if(PG.layout==="cal"&&P()===p&&PG.calOpen===blank.id&&PG.clientId&&PG.calPlan)return;
  calendarBlank=null;
  const i=week.sessions.indexOf(blank);
  if(i>=0)week.sessions.splice(i,1);
  while(p.weeks.length>count&&!p.weeks.at(-1).sessions.length)p.weeks.pop();
  if(P()===p)PG.week=Math.min(PG.week,Math.max(0,p.weeks.length-1));
}
function redraw(){
  clearUnusedBlank();
  const a = document.activeElement; let sel = null, pos = null;
  if (a && a.matches && a.matches("input,textarea,select") && a.closest && a.closest("#main")){
    const attrs = FKEYS.filter(k => a.hasAttribute(k)).map(k => `[${k}="${String(a.getAttribute(k)).replace(/"/g, '\\"')}"]`).join("");
    sel = attrs ? a.tagName.toLowerCase() + attrs : a.id ? "#" + a.id : null;
    const wk = a.closest("[data-wk]"); if (sel && attrs && wk) sel = `[data-wk="${wk.getAttribute("data-wk")}"] ` + sel;
    try { pos = [a.selectionStart, a.selectionEnd]; } catch (x){}
  }
  C.render();
  if (!sel) return;
  // The same field can exist twice (builder row hidden in Record mode, editor shown): take the visible one.
  const all = [...document.querySelectorAll("#main " + sel)], n = all.find(x => x.offsetParent !== null) || all[0];
  if (!n || n === document.activeElement) return;
  try { n.focus({ preventScroll: true }); } catch (x){ n.focus(); }
  if (pos && pos[0] != null){ try { n.setSelectionRange(pos[0], pos[1]); } catch (x){} }
}

/* ---------- loading ---------- */
async function load(){
  if (PG.loading) return; PG.loading = true;
  try {
    PG.ready = await C.A.programs.ready();
    if (PG.ready.ok){
      const [lib, progs] = await Promise.all([C.A.programs.listExercises(), C.A.programs.listPrograms()]);
      PG.lib = lib; PG.progs = progs;
      const sh = C.A.programs.sharing;
      PG.sharing = sh ? await sh.ready().catch(() => false) : false;
      if (PG.sharing){ try { const w = await sh.withMe(); PG.shared = w.programs; PG.sharedLib = w.exercises; } catch (e){} }
      if (PG.sharing) shareBack().catch(() => {});
      if (!lib.length && !(C.S.prof && C.S.prof.programsSeeded)){
        const list = STARTER_EXERCISES.map(e => ({ id: pid("ex"), ...e }));
        await C.A.programs.saveExercises(list); PG.lib = list;
        C.saveProfile({ programsSeeded: true }).catch(() => {});
      }
    }
  } catch (e){ PG.ready = { ok: false, code: "unavailable", message: e.message }; }
  PG.loading = false; redraw();
}
/* A client two trainers both have: when the other trainer shares their program for her with me, my own programs
 * for her are shared back to them, so the Calendar shows both trainers' workouts to both of us. */
async function shareBack(){
  const sh = C.A.programs.sharing, done = new Set();
  for (const sp of PG.shared){
    const c = twinOf(sp), to = (sp.ownerEmail || "").toLowerCase(); if (!c || !to || done.has(c.id + to)) continue; done.add(c.id + to);
    for (const mine of (PG.progs || []).filter(q => q.clientId === c.id && q.status !== "archived" && !q.imported)){
      const have = await sh.list(mine.id).catch(() => null); if (!have || have.some(x => (x.shared_email || "").toLowerCase() === to)) continue;
      await sh.add(mine, to, c.name, (C.S.prof && C.S.prof.trainerName) || "").catch(() => {});
    }
  }
}
const historyReady = new Set();
async function loadClient(id){
  historyReady.delete(id);
  try {
    const sc = client(id);
    if (sc && sc.shared){ const all = []; for (const p of progsOf(sc)) all.push(...await C.A.programs.programLogs(sc.ownerId, p.id)); historyReady.add(id); PG.logs[id] = all; PG.meas[id] = []; return redraw(); }
    const twins = sc ? progsOf(sc).filter(p => p.shared) : [];
    const [logs, meas, ...theirs] = await Promise.all([C.A.programs.logs(id), C.A.programs.measurements(id), ...twins.map(p => C.A.programs.programLogs(p.ownerId, p.id))]);
    historyReady.add(id); PG.logs[id] = [...logs, ...theirs.flat()]; PG.meas[id] = meas;
    if (C.A.programs.clientWorkouts) PG.cw[id] = await C.A.programs.clientWorkouts(id).catch(() => []);
  } catch (e){ C.toast("Couldn't load this client's logs"); PG.logs[id] = PG.logs[id] || []; PG.meas[id] = PG.meas[id] || []; }
  if (C.A.programs.link) C.A.programs.link.get(id).then(l => { PG.link[id] = l || false; if (PG.clientId === id) redraw(); }).catch(() => {});
  redraw();
}

/* Workouts the client added to their own calendar from the client app, newest first. Read-only here; the trainer can remove one. */
function clientAdded(c){
  const list = (PG.cw[c.id] || []).filter(w => w.program_id !== RUN_PROGRAM).slice(0, 6); if (!list.length) return "";
  const logs = PG.logs[c.id] || [], first = esc(c.name.split(" ")[0]);
  const day = d => new Date(String(d).slice(0, 10) + "T12:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return `<section class="card pg-cw"><div class="card-h"><h2>${first} added</h2><span class="small muted">from their app, around your sessions</span></div>
    <div class="list">${list.map(w => { const done = logs.filter(l => l.session_id === w.id && l.done).length, rows = (w.data && w.data.rows) || [];
      return `<div><span><b>${esc(day(w.on_date))}</b> · ${esc((w.data && w.data.name) || "Workout")} <span class="small muted">· ${esc(rows.map(r => r.name).join(", "))}</span>${done ? ` <span class="tag">✓ ${done} set${done === 1 ? "" : "s"} logged</span>` : ""}</span>
        <button class="btn sm ghost" data-act="pg-cwdel" data-id="${esc(w.id)}" aria-label="Remove from ${first}'s calendar">Remove</button></div>`; }).join("")}</div></section>`;
}

/* ---------- to-dos: calendar sessions without a planned workout ---------- */
function todos(M){
  M = M || (C.getModel && C.getModel());
  if (!M || !PG.progs) return [];
  return programTodos({ clients: myClients(), programs: [...PG.shared.filter(twinOf).map(p => ({ ...p, clientId: twinOf(p).id })), ...(PG.progs || [])], now: M.now || new Date(), dismissed: (C.S.prof && C.S.prof.programsDismissed) || [],
    sessionsOf: id => { const st = M.stats && M.stats[id]; return st ? [...st.past, ...st.future] : []; } });
}
const shortD = d => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
function todoText(t){
  const c = client(t.clientId), first = c ? c.name : "Client";
  if (t.kind === "noprogram") return { who: first, what: `${t.n} session${t.n === 1 ? "" : "s"} on the calendar this week or next, and no program yet` };
  const p = (PG.progs || []).find(x => x.id === t.progId), wl = p && p.weeks[t.week] ? p.weeks[t.week].label : "Week " + (t.week + 1);
  return { who: first, what: t.kind === "noweek"
    ? `${t.n} session${t.n === 1 ? "" : "s"} ${shortD(t.from)}–${shortD(t.to)}, but the program ends before ${wl}`
    : `${t.n} session${t.n === 1 ? "" : "s"} ${shortD(t.from)}–${shortD(t.to)}, ${wl} has ${t.planned} workout${t.planned === 1 ? "" : "s"} planned` };
}
function renderTodos(){
  if (C.modelLoading && C.modelLoading()) return `<section class="card"><div class="card-h"><h2>To do</h2><span class="small muted">Reading your calendar…</span></div></section>`;
  const list = todos(); if (!list.length) return "";
  const gaps = list.filter(t => t.kind !== "noprogram"), none = list.filter(t => t.kind === "noprogram");
  const row = t => { const x = todoText(t); return `<div><span><b>${esc(x.who)}</b> · ${esc(x.what)}</span><span class="rowacts"><button class="btn sm primary" data-act="pg-todo-open" data-key="${esc(t.key)}">${t.kind === "noprogram" ? "Start program" : t.kind === "noweek" ? "Add week" : "Open"}</button><button class="btn sm ghost" data-act="pg-todo-x" data-key="${esc(t.key)}" title="${t.kind === "noprogram" ? "This client doesn't use programs" : "Dismiss"}">${t.kind === "noprogram" ? "Not needed" : "Dismiss"}</button></span></div>`; };
  return `<section class="card"><div class="card-h"><h2>To do</h2><span class="small muted">from your calendar</span></div>
    ${gaps.length ? `<div class="list">${gaps.map(row).join("")}</div>` : ""}
    ${none.length ? `<details ${gaps.length ? "" : "open"}><summary class="small">${none.length} client${none.length === 1 ? "" : "s"} with sessions coming up and no program</summary><div class="list" style="margin-top:8px">${none.map(row).join("")}</div></details>` : ""}
  </section>`;
}

/* ---------- saving ---------- */
function saveSoon(p){
  PG.save = "Saving…"; setSaveLabel();
  clearTimeout(timers[p.id]);
  timers[p.id] = setTimeout(async () => {
    try { p.updatedAt = new Date().toISOString();
      await C.A.programs.saveProgram({...p,weeks:weeksForSave(p)}); PG.save = "Saved"; }
    catch (e){ PG.save = "Not saved. Check your connection."; C.toast("Couldn't save the program"); }
    setSaveLabel();
  }, 700);
}
function setSaveLabel(){ const el = document.getElementById("pg-save"); if (el) el.textContent = PG.save; }

/* ---------- render ---------- */
/* If drawing a client's page throws, show what broke (so it can be reported) and a way out, instead of a dead page. */
function render(){
  try { return renderPage(); }
  catch (e){ console.error(e); lastErr = String(e && e.message || e);
    return `<div class="card"><div class="empty"><b>This page hit a problem</b><span class="small muted">${esc(lastErr)}</span>
      <div class="pg-acts"><button class="btn primary" data-act="pg-resetview">Reset the view</button><button class="btn" data-act="pg-back">← All clients</button></div></div></div>`; }
}
let lastErr = "";
function renderPage(){
  if (!C.A.programs) return `<div class="card"><div class="empty">Programs are available in the hosted app.</div></div>`;
  if (!PG.ready){ load(); return `<div class="card"><div class="empty"><b>Loading programs…</b></div></div>`; }
  if (!PG.ready.ok) return PG.ready.code === "not_setup"
    ? `<div class="card"><div class="empty"><b>Programs needs a one-time setup</b><span>The database tables for programs haven't been created yet. Once they are, this tab fills in with your exercise library and client programs.</span><button class="btn" data-act="pg-retry">Check again</button></div></div>`
    : `<div class="card"><div class="empty"><b>Couldn't load programs</b><span>${esc(PG.ready.message || "Check your connection and try again.")}</span><button class="btn" data-act="pg-retry">Try again</button></div></div>`;
  const seg = `<div class="seg" role="group" aria-label="Programs view">${[["clients", "Clients"], ["library", "Exercise library"]].map(([v, l]) => `<button data-act="pg-view" data-v="${v}" aria-pressed="${PG.view === v}">${l}</button>`).join("")}</div>`;
  const style = `<style>${LINECHART_CSS}${VIDEO_CSS}${GROUP_CSS}${CSS}${VOICE_CSS}</style>`;
  const own = C.standalone ? "" : `<a class="btn sm ghost" href="/programs${C.A.name === "demo" ? "?demo" : ""}" target="_blank" rel="noopener" style="margin-left:auto">Open on its own ↗</a>`;
  if (PG.view === "library") return style + `<div class="pg-top">${seg}${own}</div>` + renderLibrary();
  if (PG.clientId && client(PG.clientId)) return style + renderClient();
  return style + `<div class="pg-top">${seg}${own}</div>` + renderClientList();
}

/* When each client trains next, from the calendar (the trainer's own clients only). */
// The model can stay open across several appointments. Compare calendar
// timestamps to the current clock instead of using the sync-time "next".
function rosterSlot(c,now){
  const stats=C.getModel?.()?.stats?.[c.id];
  let live=null, next=null;
  for(const list of [stats?.past,stats?.future])for(const x of list||[]){
    if(x.billable===false || !(x.date instanceof Date))continue;
    if(x.date>now){if(!next||x.date<next)next=x.date;}
    else if(x.endsAt>now&&(!live||x.endsAt>live.endsAt))live=x;
  }
  return {c,live,next};
}
function nextOf(c){const slot=rosterSlot(c,new Date());return slot.live?.date||slot.next;}
let rosterClock;
function scheduleRoster(list,now){
  clearTimeout(rosterClock);
  const midnight=new Date(now);midnight.setHours(24,0,0,0);
  let boundary=+midnight;
  for(const x of list)boundary=Math.min(boundary,+(x.live?.endsAt||midnight),+(x.next||midnight));
  rosterClock=setTimeout(()=>{if(document.querySelector('#main .pg-roster')&&!PG.clientId)redraw();},Math.max(50,boundary-Date.now()+40));
}
function whenLabel(d){
  const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(":00", "");
  const day = x => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()), n = (day(d) - day(new Date())) / 86400000;
  return n === 0 ? "Today " + t : n === 1 ? "Tomorrow " + t : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + ", " + t;
}
function weekIndexFor(p, d){ if (!p || !p.startDate) return 0; return Math.max(0, Math.min((p.weeks || []).length - 1, weeksSince(weekZero(p), d))); }
let rosterQuery = "";
const searchText = c => [c.name, ...progsOf(c).filter(p => p.status !== "archived").map(p => p.name)].join(" ").toLowerCase();
const resultText = (q,count) => !q ? "" : count ? count + (count === 1 ? " match" : " matches") : "No matches. Try a different name.";
function filterRoster(value){
  rosterQuery = value;
  const q = value.trim().toLowerCase();
  let count = 0;
  for (const row of document.querySelectorAll(".pg-clist [data-search], .pg-shared [data-search]")){
    row.hidden = !row.dataset.search.includes(q) || (!q && row.hasAttribute("data-featured"));
    if (!row.hidden) count++;
  }
  const shared = document.querySelector(".pg-shared");
  if (shared) shared.hidden = !shared.querySelector("[data-search]:not([hidden])");
  const roster=document.querySelector(".pg-roster");
  if(roster)roster.hidden=!q && !roster.querySelector("tbody tr:not([hidden])") && !!roster.querySelector("tbody");
  const msg = document.getElementById("pg-results");
  if (msg) msg.textContent = resultText(q,count);
  document.querySelectorAll(".pg-roster-tasks").forEach(el => el.hidden = !!q);
}
function renderClientList(){
  const progOf = id => (PG.progs || []).filter(p => p.clientId === id && p.status !== "archived");
  const now=new Date();
  const list=(C.S.allClients||C.S.clients).filter(c=>c.active!==false).map(c=>rosterSlot(c,now))
    .sort((a,b)=>(a.next&&b.next?a.next-b.next:a.next?-1:b.next?1:0)||a.c.name.localeCompare(b.c.name));
  scheduleRoster(list,now);
  const loading=C.modelLoading?.();
  const highlights=list.filter(x=>x.live).sort((a,b)=>a.live.date-b.live.date);
  const up=list.find(x=>!x.live&&x.next);
  if(up)highlights.push(up);
  const featured=new Set(highlights.map(x=>x.c.id));
  const clock=d=>d.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
  const hero=highlights.map(({c,live,next})=>{
    const start=live?.date||next, p=progOf(c.id)[0],wi=p?weekIndexFor(p,start):0,w=p?.weeks[wi];
    const label=live?`<span class="pg-live-label">Live</span> · ${esc(clock(start))} – ${esc(clock(live.endsAt))}`:"Next up · "+esc(whenLabel(start));
    const brief=renderBrief(c,p,start);
    return `<section class="card pg-next ${live?'pg-live':''}"><div class="card-h"><div class="who">${C.avatar(c)}<div><h3>${label}</h3>
      <b style="font-size:18px">${esc(c.name)}</b>
      <div class="small muted">${p?esc([p.name,w?.label].filter(Boolean).join(" · ")):"No program yet"}</div></div></div>
      <button class="btn primary" data-act="pg-open" data-id="${esc(c.id)}" data-week="${wi}">${p?(live?"Open session":"Open program"):"Start program"}</button></div>
      ${brief.includes("pg-bf-rows")?`<details class="pg-slot-brief"><summary>Session brief</summary>${brief}</details>`:brief}</section>`;
  }).join("");
  const q = rosterQuery.trim().toLowerCase();
  const shared = sharedClients();
  const count = [...list.map(x => x.c), ...shared].filter(c => searchText(c).includes(q)).length;
  return (list.length || shared.length ? `<label class="pg-find"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input type="search" data-pg="roster" value="${esc(rosterQuery)}" aria-label="Find a client or program" placeholder="Find a client or program" autocomplete="off"></label>` : "") +
  `<div class="pg-roster-tasks" ${q ? "hidden" : ""}>${hero}</div><section class="card pg-roster" ${!q&&list.length&&list.length===featured.size?"hidden":""}><div class="card-h"><h2>Client programs</h2><span class="small muted">${loading ? "Reading your calendar…" : "next session first"}</span></div>
    <div class="pg-results small" id="pg-results" role="status">${resultText(q,count)}</div>
    ${list.length ? `<div class="tablewrap"><table class="pg-clist"><thead><tr><th>Client</th><th>Next session</th><th>Program</th><th class="num">Weeks</th><th></th></tr></thead><tbody>
    ${list.map(({ c, next }) => { const ps = progOf(c.id), p = ps[0];
      return `<tr ${featured.has(c.id)?"data-featured":""} data-search="${esc(searchText(c))}" ${searchText(c).includes(q)&&(q||!featured.has(c.id)) ? "" : "hidden"}><td><div class="who">${C.avatar(c)}<a href="#" class="n" data-act="pg-open" data-id="${esc(c.id)}"${next && p ? ` data-week="${weekIndexFor(p, next)}"` : ""}>${esc(c.name)}</a></div></td>
        <td class="small">${next ? esc(whenLabel(next)) : `<span class="muted">–</span>`}</td>
        <td>${p ? esc(p.name) + (ps.length > 1 ? ` <span class="small muted">+${ps.length - 1}</span>` : "") : `<span class="muted small">None yet</span>`}</td>
        <td class="num">${p ? (p.weeks || []).length : "–"}</td>
        <td><div class="rowacts"><button class="btn sm ${p ? "primary" : ""}" data-act="pg-open" data-id="${esc(c.id)}"${next && p ? ` data-week="${weekIndexFor(p, next)}"` : ""}>${p ? "Open" : "Start program"}</button></div></td></tr>`; }).join("")}
    </tbody></table></div>` : `<div class="empty">Add clients first, then build their programs here.</div>`}</section>` + renderShared() + `<div class="pg-roster-tasks" ${q?"hidden":""}>${renderTodos()}</div>`;
}
/* The pre-session brief: last numbers, whether to go up, and anything to watch for. On the Next up card and atop each client. */
function briefOf(c, p, when){
  if (c.shared) return null;
  const logs = PG.logs[c.id];
  if (!logs){ if (!PG.briefLoading){ PG.briefLoading = c.id; C.A.programs.logs(c.id).then(l => { PG.logs[c.id] = PG.logs[c.id] || l; }).catch(() => { PG.logs[c.id] = PG.logs[c.id] || []; }).finally(() => { PG.briefLoading = null; redraw(); }); } return null; }
  const hit = p ? sessionForDate(p, when, apptsOf(c)) : null;
  const M = C.getModel && C.getModel(), st = M && M.stats && M.stats[c.id];
  const b = sessionBrief({ session: hit && hit.session, logs, notes: c.programNotes, billing: st, before: when, merges: merges() });
  return b.lines.length || b.flags.length ? { ...b, session: hit && hit.session, prog: p } : null;
}
function briefHtml(b, { notes = true, head = true } = {}){
  const flags = b.flags.filter(f => notes || !f.note).map(f => `<li class="pg-bf-${f.tone}">${f.tone === "warn" ? "⚠ " : ""}${esc(f.text)}</li>`).join("");
  const mark = { up: "▲ ", reps: "▲ ", plan: "↑ ", hold: "= " };
  const rows = b.lines.map(l => `<li><b>${esc(l.name)}${l.stuck ? ` <span class="pg-bf-stuck" title="The top set hasn't gone up in the last 3 sessions">stuck 3 sessions</span>` : ""}</b><span class="pg-bf-say pg-bf-${l.dir}">${mark[l.dir] || ""}${esc(l.say)}</span><span class="small muted">${l.last ? esc(fmtDay(l.lastDate) + ": " + l.last) : "no history"}</span></li>`).join("");
  const n = b.lines.filter(l => l.weight != null).length, canUse = n && b.session && b.prog && !b.prog.shared && !b.prog.imported;
  const use = canUse ? `<button class="btn sm" data-act="pg-brief-use" data-prog="${esc(b.prog.id)}" data-sid="${esc(b.session.id)}" title="Write the suggested weights into ${esc(b.session.name)}">Use these numbers (${n})</button>` : "";
  return `<div class="pg-brief" aria-label="Before the session">${flags ? `<ul class="pg-bf-flags">${flags}</ul>` : ""}
    ${b.session ? `${head || use ? `<div class="pg-bf-h">${head ? `<span class="small muted">${esc(b.session.name)} · last time and what to do today</span>` : ""}${use}</div>` : ""}<ul class="pg-bf-rows">${rows}</ul>` : ""}</div>`;
}
function renderBrief(c, p, when){ const b = briefOf(c, p, when); return b ? briefHtml(b) : ""; }
/* On a client's page: one folded line ("Brief · Tomorrow 7 AM · Day A · 2 to go up"), open on the day of the session. */
function clientBrief(c, progs){
  const when = nextOf(c), p = progs.find(x => x.status !== "archived"); if (!when) return "";
  const b = briefOf(c, p, when); if (!b) return "";
  const up = b.lines.filter(l => l.dir === "up" || l.dir === "reps").length, warn = b.flags.filter(f => f.tone === "warn" && !f.note).length;
  const open = PG.briefOpen != null ? PG.briefOpen : ymd(when) === today();
  const bits = [whenLabel(when), b.session && b.session.name, up && `${up} to go up`, warn && `⚠ ${warn}`].filter(Boolean).map(esc).join(" · ");
  return `<details class="card pg-setup pg-briefbox" ${open ? "open" : ""}><summary><span class="pg-sumk">Brief</span><span class="pg-sumv pg-sumnote">${bits}</span><span class="pg-chev" aria-hidden="true">▾</span></summary>${briefHtml(b, { notes: false, head: false })}</details>`;
}
function renderShared(){
  const cs = sharedClients(); if (!cs.length) return "";
  const q = rosterQuery.trim().toLowerCase();
  return `<section class="card pg-shared" ${cs.some(c => searchText(c).includes(q)) ? "" : "hidden"}><div class="card-h"><h2>Shared with you</h2><span class="small muted">one client's program, shared by another trainer</span></div>
    <div class="list">${cs.map(c => { const p = progsOf(c)[0]; return `<div data-search="${esc(searchText(c))}" ${searchText(c).includes(q) ? "" : "hidden"}><span class="who">${C.avatar(c)}<span><a href="#" data-act="pg-open" data-id="${esc(c.id)}" style="font-weight:600;color:var(--ink);text-decoration:none">${esc(c.name)}</a> <span class="small muted">· ${esc(p ? p.name : "")}${c.ownerName ? " · from " + esc(c.ownerName) : ""}</span></span></span><button class="btn sm" data-act="pg-open" data-id="${esc(c.id)}">Open</button></div>`; }).join("")}</div></section>`;
}

function renderClient(){
  const c = client(PG.clientId), progs = progsOf(c);
  if (!PG.progId || !progs.find(p => p.id === PG.progId)){ const a = progs.find(p => p.status !== "archived") || progs[0]; PG.progId = a ? a.id : null; PG.week = 0; }
  const link = PG.link[c.id];
  const head = `<div class="pg-top"><button class="btn sm" data-act="pg-back">← All clients</button>
    <div class="who" style="margin-right:auto">${C.avatar(c)}<b style="font-size:16px">${esc(c.name)}</b></div>
    <div class="seg" role="group" aria-label="Client view">${[["program", "Program"], ["progress", "Progress"]].map(([v, l]) => `<button data-act="pg-sub" data-v="${v}" aria-pressed="${PG.sub === v}">${l}</button>`).join("")}</div>
    ${C.A.programs.ai && !c.shared ? '<button class="btn sm pg-draft" data-act="pg-ai" data-mode="workout">✦ Draft with AI</button><button class="btn sm" data-act="pg-newprog">New program</button>' : ''}
    ${c.shared ? `<span class="tag">shared by ${esc(c.ownerName || "another trainer")}</span>` : `<button class="btn sm" data-act="pg-share">${C.A.access ? "Client app" : link ? "Client link" : "Share with client"}</button>`}</div>`;
  const first = esc(c.name.split(" ")[0]), wm = c.workoutEmail || "off";
  /* Notes and workout emails fold into one line; open it when you need it. */
  const heq = Array.isArray(c.homeEquipment) ? c.homeEquipment : null;
  const wmLabel = { off: "off", evening: "evening before", morning: "morning of" }[wm] || wm;
  const setup = c.shared ? "" : `<details class="card pg-setup" ${PG.setupOpen ? "open" : ""}><summary><span class="pg-sumk">Notes</span><span class="pg-sumv pg-sumnote ${c.programNotes ? "" : "muted"}">${c.programNotes ? esc(c.programNotes.slice(0, 120)) + (c.programNotes.length > 120 ? "…" : "") : "injuries, limitations, goals"}</span><span class="pg-sumk pg-sumx">Home</span><span class="pg-sumv pg-sumx ${heq ? "" : "muted"}">${heq ? esc(heqLabel(heq)) : "not set"}</span>${C.A.programs.emailWorkout ? `<span class="pg-sumk pg-sumx">Emails</span><span class="pg-sumv pg-sumx">${esc(wmLabel)}</span>` : ""}<span class="pg-chev" aria-hidden="true">▾</span></summary>
    <label class="small muted" for="pg-cnotes">Programming notes · private to you, read by the assistant to flag anything risky. Saved when you click away.</label>
    <textarea id="pg-cnotes" class="pg-in" data-pg="cnotes" rows="3" placeholder="e.g. Left knee meniscus repair 2024, no deep loaded flexion. Lower back flares with heavy hinging. Goal: hike Kilimanjaro in March.">${esc(c.programNotes || "")}</textarea>
    <div class="pg-heq"><b class="small">🏠 Equipment at home</b> <span class="small muted">Homework, "Make me a workout" and swaps use only this. ${first} can still change it for a day.</span>
      <div class="pg-heqc">${EQUIPMENT.filter(([k]) => k !== "bodyweight").map(([k, l]) => `<button class="pg-eqchip" data-act="pg-heq" data-k="${k}" aria-pressed="${(heq || []).includes(k)}">${esc(l)}</button>`).join("")}</div>
      <input class="pg-in" data-pg="heqnote" value="${esc(c.homeEquipmentNote || "")}" placeholder="Details, e.g. dumbbells up to 25 lb, light and medium bands, no bench" aria-label="Details about ${first}'s home equipment"></div>
    ${C.A.programs.emailWorkout ? `<div class="pg-row"><b class="small">✉ Workout emails</b>
      <select class="pg-in" data-pg="wmail" aria-label="When to email ${first} their workout" style="width:auto">${[["off", "Off"], ["evening", "Evening before (7 PM)"], ["morning", "Morning of (6 AM)"]].map(([v, l]) => `<option value="${v}" ${wm === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      <input class="pg-in" data-pg="cemail" type="email" value="${esc(c.email || "")}" placeholder="${first}'s email" aria-label="${first}'s email" style="width:230px"></div>
    <span class="small muted">${wm === "off" ? `Turn on to email ${first} each workout on days they're on your calendar.` : `Sent on days ${first} is on your calendar, as long as that day's workout is written.`}</span>` : ""}</details>`;
  return head + (PG.sub === "progress" ? renderProgress(c) : clientBrief(c, progs) + setup + clientAdded(c) + renderProgram(c, progs));
}

/* "Dumbbells, Bands" from the client's home equipment keys. */
const heqLabel = list => EQUIPMENT.filter(([k]) => k !== "bodyweight" && list.includes(k)).map(e => e[1]).join(", ") || "just their body";
function saveHomeEq(c, list, note){
  const next = { ...c, homeEquipment: list }; if (note !== undefined) next.homeEquipmentNote = note;
  if (/[?&]demo/.test(location.search)) try { localStorage.setItem("tt-demo-homeeq-" + c.id, JSON.stringify({ list: next.homeEquipment, note: next.homeEquipmentNote || "" })); } catch (x){}
  return C.saveClient(next);
}

/* ---------- program builder ---------- */
function renderProgram(c, progs){
  const p = P();
  if (!p && c.shared) return `<section class="card"><div class="empty">This program is no longer shared with you.</div></section>`;
  if (!p) return `${clipboardBar(null)}<section class="card"><div class="empty"><b>No program for ${esc(c.name.split(" ")[0])} yet</b><span>Start one, then add weeks, sessions and exercises.</span>
    <div class="actions"><input id="pg-newname" class="pg-in" placeholder="Program name" value="${esc(c.name.split(" ")[0])}'s program"><button class="btn primary" data-act="pg-new">Start program</button><button class="btn" data-act="pg-tc">Import from TrueCoach</button></div></div></section>`;
  tidyProgram(p);
  const W = p.weeks || [], wi = Math.min(PG.week, Math.max(0, W.length - 1)); PG.week = wi;
  const week = W[wi];
  const clip = PG.clip;
  const progSel = progs.length > 1 ? `<select class="pg-in" data-pg="progsel">${progs.map(x => `<option value="${esc(x.id)}" ${x.id === p.id ? "selected" : ""}>${esc(x.name)}${x.shared ? " · shared by " + esc(x.ownerName || "another trainer") : ""}${x.status === "archived" ? " (archived)" : ""}</option>`).join("")}</select>` : "";
  const layoutSeg = `<div class="seg pg-layout" role="group" aria-label="Program view">${[["days", "Today"], ["cal", "Calendar"]].map(([v, l]) => `<button data-act="pg-layout" data-v="${v}" aria-pressed="${PG.layout === v}">${l}</button>`).join("")}</div>`;
  MODE = modeFor(week);
  const modeSeg = `<div class="seg pg-layout" role="group" aria-label="Mode">${[["record", "Record"], ["plan", "Plan"]].map(([v, l]) => `<button data-act="pg-mode" data-v="${v}" aria-pressed="${MODE === v}" title="${v === "record" ? "Log what the client did" : "Write and edit the program"}">${l}</button>`).join("")}</div>`;
  const weekChips = `<div class="pg-weeks" role="tablist">${W.map((w, i) => `<button role="tab" aria-selected="${i === wi}" data-act="pg-week" data-i="${i}">${esc(w.label || "Week " + (i + 1))}</button>`).join("")}<button data-act="pg-addweek" title="Add a week">+ Week</button></div>`;
  const weekActs = week ? `<div class="pg-acts">
      <button class="btn sm" data-act="pg-copyweek">Copy week</button>
      ${clip && clip.type === "week" ? `<button class="btn sm" data-act="pg-pasteweek">Paste week here</button>` : ""}
      ${PG.repeat && PG.repeat.week ? repeatForm() : `<button class="btn sm" data-act="pg-repeat" data-week="1">Repeat week…</button>`}
      ${C.A.programs.ai ? `<button class="btn sm" data-act="pg-ai" data-mode="progress">✦ Progress week</button><button class="btn sm" data-act="pg-ai" data-mode="critique">✦ Critique program</button>` : ""}
      ${PG.confirm === "delweek" ? `<button class="btn sm danger" data-act="pg-delweek">Delete ${esc(week.label)}?</button>` : `<button class="btn sm ghost" data-act="pg-confirm" data-k="delweek">Delete week</button>`}
    </div>` : "";
  const progActs = p.shared ? (PG.confirm === "leave" ? `<button class="btn sm danger" data-act="pg-leave">Remove from my list?</button>` : `<button class="btn sm ghost" data-act="pg-confirm" data-k="leave">Remove from my list</button>`) : `
      ${PG.sharing ? `<button class="btn sm" data-act="pg-sharetr">Share with a trainer</button>` : ""}
      <button class="btn sm" data-act="pg-newprog">New program</button>
      <button class="btn sm" data-act="pg-tc">Import from TrueCoach</button>
      <button class="btn sm ghost" data-act="pg-archive">${p.status === "archived" ? "Unarchive" : "Archive"}</button>
      ${PG.confirm === "delprog" ? `<button class="btn sm danger" data-act="pg-delprog">Delete program?</button>` : `<button class="btn sm ghost" data-act="pg-confirm" data-k="delprog">Delete program</button>`}`;
  const tools = PG.tools ? `<div class="pg-tools">
      ${week && PG.layout !== "cal" ? `<div class="pg-row"><span class="small muted pg-tl">This week</span><input class="pg-in" data-pg="week" data-f="label" value="${esc(week.label)}" aria-label="Week name" style="max-width:150px">${weekActs}</div>` : ""}
      <div class="pg-row"><span class="small muted pg-tl">Program</span><input class="pg-in pg-title" data-pg="prog" data-f="name" value="${esc(p.name)}" aria-label="Program name" style="max-width:240px">${progSel}
        <label class="small muted pg-start">Week 1 starts <input type="date" class="pg-in" data-pg="prog" data-f="startDate" value="${esc(p.startDate || "")}" ${p.shared ? "disabled" : ""}></label>
        <div class="pg-acts">${progActs}</div></div></div>` : "";
  // A floating Today / Calendar button in thumb reach, so the zoom starts from what you're looking at.
  // Record / Plan floats beside it on the day view, so switching never means scrolling back up to the top bar.
  const canRec = week && (week.sessions || []).some(written);
  const fmode = PG.layout !== "cal" && canRec && !p.shared ? `<button class="btn pg-fabmode ${MODE === "record" ? "rec" : ""}" data-act="pg-mode" data-v="${MODE === "record" ? "plan" : "record"}" data-fab="1" title="${MODE === "record" ? "Write and edit the program" : "Log what the client did"}">${MODE === "record" ? "✎ Plan" : "● Record"}</button>` : "";
  const zbtn = W.length ? `<div class="pg-fab">${fmode}<button class="btn pg-zoombtn" data-act="pg-layout" data-v="${PG.layout === "cal" ? "days" : "cal"}">${PG.layout === "cal" ? "◎ Today" : "▦ Calendar"}</button></div>` : "";
  const cs = clipboardBar(p);
  return zbtn + cs + `<section class="card pg-prog">
    <div class="pg-bar"><b class="pg-pname" title="${esc(p.name)}">${esc(p.name)}</b>${layoutSeg}${PG.layout === "cal" ? "" : modeSeg + weekChips}
      <span class="small muted pg-savest" id="pg-save">${esc(PG.save)}</span>
      <button class="btn sm ${PG.tools ? "primary" : "ghost"} pg-toolsbtn" data-act="pg-tools" aria-expanded="${!!PG.tools}" title="Week and program tools: rename, copy, repeat, AI, start date, share, archive">⋯ ${PG.tools ? "Close" : "More"}</button></div>
    ${tools}
  </section>
  ${PG.layout !== "cal" ? (setTimeout(() => { const ch = document.querySelector('#main .pg-weeks [aria-selected="true"]'), row = ch && ch.parentElement; if (row && row.scrollWidth > row.clientWidth && (ch.offsetLeft < row.scrollLeft || ch.offsetLeft + ch.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = ch.offsetLeft - row.offsetLeft - 8; }, 0), "") : ""}
  ${PG.layout !== "cal" && PG.scrollTo ? (() => { const to = PG.scrollTo; PG.scrollTo = null; setTimeout(() => { const el = to === "top" ? document.querySelector("#main .pg-prog") : document.getElementById("pg-s-" + to); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); }, 30); return ""; })() : ""}
  ${PG.layout === "cal" ? renderCalendar(c, p) : week && MODE === "plan" ? renderWeeks(c, p, wi) : week ? (week.sessions || []).map((s, si) => renderSession(p, wi, si, s)).join("") : `<div class="card"><div class="empty">No weeks yet. <button class="btn sm primary" data-act="pg-addweek">Add a week</button></div></div>`}
  ${week && PG.layout !== "cal" ? `<div class="pg-acts" style="justify-content:flex-start"><button class="btn" data-act="pg-addsess">+ ${MODE === "plan" ? "Workout without a day" : "Workout"}</button>${clip && clip.type === "session" ? `<button class="btn" data-act="pg-pastesess">Paste to…</button>` : ""}</div>` : ""}
  <datalist id="pg-exlist">${(PG.lib || []).slice().sort((a, b) => a.name.localeCompare(b.name)).map(e => `<option value="${esc(e.name)}"></option>`).join("")}</datalist>`;
}
/* New workout on weekday d of the current week; with fromId, a copy of that workout (named Day B, C...). */
function addOnDay(d, fromId){
  const p = P(); if (!p) return;
  const wk = p.weeks[PG.week]; if (!wk) return;
  let src = null; if (fromId) for (const w of p.weeks) for (const x of w.sessions || []) if (x.id === fromId) src = x;
  const ss = wk.sessions, nm = "Day " + String.fromCharCode(65 + Math.min(ss.filter(x => !x.homework).length, 25));
  const s = src ? copySession(src) : newSession(nm); s.day = d; if (!src) s.rows = [];
  if (src && /^Day [A-Z]$/.test(src.name)) s.name = nm; // Day A copied to a new day -> Day B
  ss.push(s); saveSoon(p); redraw();
  const si = ss.length - 1, q = inWk(`input[data-pg="qa"][data-s="${si}"]`);
  if (q){ const col = q.closest(".pg-col"); if (col) col.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" }); if (!src) q.focus(); }
  if (src) C.toast(`Copied ${src.name}. Change what you need.`);
}
/* The workout to offer as a starting point for day d: the latest one before it (this week, else last week). */
function copySource(p, wi, d){
  const order = weekDates(p, wi).map(x => x.getDay()), at = order.indexOf(d);
  const pick = (w, before) => (w ? (w.sessions || []) : []).filter(x => !x.homework && written(x) && hasDay(x) && (before == null || order.indexOf(+x.day) < before)).sort((a, b) => order.indexOf(+b.day) - order.indexOf(+a.day))[0];
  return pick(p.weeks[wi], at) || pick(p.weeks[wi - 1]);
}
/* While a workout is copied, every day gets a Paste button. */
function pasteBtn(p, d, when, wi){
  const cl = PG.clip; if (!cl || cl.type !== "session" || !canPaste(p)) return "";
  return `<button class="pg-paste" data-act="pg-pasteday" data-d="${d}"${wi != null ? ` data-w="${wi}"` : ""} aria-label="Paste ${esc(cl.data.name)} on ${esc(when)}">Paste</button>`;
}
function openCycle(p,wi,session,calendarDate){
  const id=PG.clientId,c=client(id);
  if(c.shared||!C.A.programs.ai)return;
  const available=canPaste(p)?p.weeks[wi]?.sessions.filter(written)||[]:[];
  const startDay=p?.weekStart??profWeekStart()??1;
  const order=Array.from({length:7},(_,i)=>(+startDay+i)%7);
  const nextWeek=weekDates({weekStart:startDay,startDate:today()},1)[0];
  const after=p?.weeks.length?weekDates(p,p.weeks.length)[0]:nextWeek;
  const next=session?datePlus(calendarDate||sourceDate(p,wi,session),7):null;
  const weekStart=ymd(after>nextWeek?after:nextWeek);
  const dialog=document.createElement("dialog");
  dialog.className="pg-sheet pg-transfer pg-cycle";
  dialog.setAttribute("aria-label","Progress workout or build program");
  document.body.appendChild(dialog);
  const draft={focus:"",weeks:4,start:weekStart,equipment:"Full gym",selected:new Set(),lifts:{},name:"",days:[]};
  const template=available.map(s=>{
    const date=sourceDate(p,wi,s);
    return {s,day:s===session&&next?next.getDay():date.getDay()};
  });
  let mode,busy=false,review,request;
  const valid=()=>dialog.open&&PG.clientId===id&&P()===p;
  const $=q=>dialog.querySelector(q);
  const fail=message=>{const error=$('[role=alert]');error.textContent=message;error.scrollIntoView({block:"nearest"});};
  const shell=(title,body,back,submit)=>{
    dialog.innerHTML=`<form><div class="pg-flex"><strong>${esc(title)}</strong><button type="button" data-close aria-label="Close">×</button></div>
      <small>${esc(c.name)} · Trainer only${C.A.name==="demo"?" · Sample targets":""}</small>
      ${body}<div role="alert"></div>${submit?`<button class="pg-solid" type="submit">${esc(submit)}</button>`:""}
      ${back?'<button type="button" data-back>Back</button>':""}</form>`;
    $('[data-close]').onclick=()=>{if(!busy)dialog.close()};
    if(back)$('[data-back]').onclick=back;
    $('form').onsubmit=e=>e.preventDefault();
    dialog.scrollTop=0;
  };
  const choice=(id,title,desc)=>`<button type="button" class="pg-choice" data-choice="${id}"><b>${esc(title)} ›</b><small>${esc(desc)}</small></button>`;
  function choose(){
    shell("Progress",`<b>${esc(session.name)}</b>`+choice("single","Weight × reps","Same exercises and sets · "+dateText(next))+choice("new","New program","Progress this training week or rebuild from scratch.")); 
    $('[data-choice=single]').onclick=()=>{mode="single";generate()};
    $('[data-choice=new]').onclick=program;
  }
  function program(){
    shell("New program",choice("rebuild","Rebuild","Choose training days, two primary lifts per day and a focus.")+
      (template.length?choice("continue","Progression","Build from "+(p.weeks[wi].label||"this week")+" · "+template.length+" workouts. Keep exercises and progress targets."):"")+
      '<button type="button" data-blank>Start blank</button>',session?choose:null);
    $('[data-blank]').onclick=()=>{dialog.close();C.closeModal();const np={id:pid("p"),weekStart:startDay,...newProgram(id,"New program")};PG.progs.push(np);PG.progId=np.id;PG.week=0;PG.sub="program";saveSoon(np);redraw();};
    dialog.querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{mode=b.dataset.choice;setup()});
  }
  function setup(){
    const rebuild=mode==="rebuild";
    shell(rebuild?"Rebuild":"Progression",`
      <label>Program name<input name="name" maxlength="90" placeholder="Strength block" value="${esc(draft.name)}"></label>
      <div class="pg-pair"><label>Week of<input type="date" name="start" required value="${draft.start}"></label><label>Weeks<input type="number" min="1" max="12" required name="weeks" value="${draft.weeks}"></label></div>
      <label>Focus<textarea name="focus" maxlength="600" placeholder="Upper body strength, unilateral work, core…">${esc(draft.focus)}</textarea></label>
      <label>Equipment<input name="equipment" maxlength="160" value="${esc(draft.equipment)}"></label>
      ${rebuild?`<b data-frequency></b><div class="pg-days">${order.map(d=>`<button type="button" data-day="${d}" aria-pressed="${draft.selected.has(d)}">${DOW[d]}</button>`).join("")}</div>
      <div data-lifts></div><datalist id="cycle-library">${PG.lib.map(x=>`<option value="${esc(x.name)}"></option>`).join("")}</datalist>`:
      `<b>${esc(p.weeks[wi].label)} · ${template.length} workouts per week</b>${template.map(({s,day},i)=>`<label>${esc(s.name)}<select data-index="${i}">${order.map(d=>`<option value="${d}" ${d===day?"selected":""}>${DOW[d]}</option>`).join("")}</select></label>`).join("")}`}
    `,program,"Draft program");
    const form=$("form");
    function lifts(){
      const selected=order.filter(d=>draft.selected.has(d));
      $('[data-frequency]').textContent=selected.length?selected.length+(selected.length===1?" day":" days")+" per week · 2 primary lifts each":"Choose training days";
      $('[data-lifts]').innerHTML=selected.map(d=>`<div class="pg-lifts"><b>${DOW[d]}</b>${[0,1].map(i=>`<input required maxlength="100" data-lift="${d}-${i}" list="cycle-library" aria-label="${DOW[d]} primary lift ${i+1}" placeholder="Primary lift ${i+1}" value="${esc(draft.lifts[d+"-"+i]||"")}">`).join("")}</div>`).join("");
    }
    if(rebuild){
      lifts();
      dialog.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{
        const d=+b.dataset.day;
        if(draft.selected.has(d))draft.selected.delete(d);else draft.selected.add(d);
        b.setAttribute("aria-pressed",draft.selected.has(d));lifts();
      });
    }
    form.oninput=({target:t})=>{
      if(t.dataset.lift)draft.lifts[t.dataset.lift]=t.value;
      if(t.dataset.index!=null)template[+t.dataset.index].day=+t.value;
    };
    form.onsubmit=e=>{
      e.preventDefault();
      Object.assign(draft,Object.fromEntries(new FormData(form)));
      draft.weeks=+draft.weeks;
      if(rebuild){
        draft.days=order.filter(d=>draft.selected.has(d)).map(day=>({day,primary:[0,1].map(i=>draft.lifts[day+"-"+i]?.trim())}));
        if(!draft.days.length)return fail("Choose at least one day.");
        for(const {day,primary} of draft.days)if(primary.some(x=>!x)||primary[0].toLowerCase()===primary[1].toLowerCase())return fail("Choose two different lifts for "+DOW[day]+".");
      }
      generate();
    };
  }
  function describe(s,day){
    const source=plannedCopy(s);
    const writtenRows=s.rows.filter(x=>String(x.name||"").trim());
    source.rows.forEach((r,i)=>{r.completed=loggedSets(s,writtenRows[i]);delete r.id;delete r.exId;});
    delete source.id;
    return {day,source};
  }
  function back(){if(mode==="single")choose();else setup();}
  async function generate(){
    const single=mode==="single";
    const days=single?[describe(session,next.getDay())]:mode==="rebuild"?draft.days:template.map(({s,day})=>describe(s,day));
    request={days,weeks:single?1:draft.weeks,focus:single?"Progress only weight and reps":draft.focus,equipment:single?"Keep current equipment":draft.equipment};
    shell("Drafting…","<p>Reviewing the plan and recent logs. Nothing has been saved.</p>");
    try{
      const result=C.A.name==="demo"?sampleCycle(request):(await C.A.programs.ai({action:"cycle",clientId:id,cycle:request})).result;
      if(!valid())return;
      review=cycleWeeks(request,result,libByName());
      preview(result.flags||[]);
    }catch(e){
      if(!valid())return;
      shell("Draft unavailable",`<p>${esc(e.message||"Please try again.")}</p><button type="button" data-retry>Try again</button>`,back);
      $('[data-retry]').onclick=generate;
    }
  }
  function preview(flags){
    const single=mode==="single";
    const start=single?next:weekZero({weekStart:startDay,startDate:draft.start});
    const label=draft.name.trim()||(mode==="rebuild"?"Strength block":p.name+" · Next block");
    const target=r=>r.weight?r.weight+" × "+r.reps:r.reps+(/[a-z]/i.test(r.reps)?"":" reps");
    const existing=single&&(p.weeks[weeksSince(weekDates(p,0)[0],next)]?.sessions.some(s=>hasDay(s)&&+s.day===next.getDay())||sessionForDate(p,next,apptsOf(c)));
    const cards=review.map((week,k)=>{
      const content=week.sessions.map((s,i)=>{
        const from=request.days[i].source;
        const date=single?next:datePlus(start,k*7+order.indexOf(s.day));
        return `<section><small>${esc(dateText(date))}</small><h3>${esc(s.name)}</h3>${s.rows.map((r,j)=>{
          const old=k?review[k-1].sessions[i].rows[j]:from?.rows[j];
          const prev=old?target(old):"";
          return `<div class="pg-change"><b>${esc([r.group,r.name].filter(Boolean).join(" · "))}</b><span>${esc(r.sets)} sets · ${prev&&prev!==target(r)?`<small>${esc(prev)} → </small>`:""}${esc(target(r))}</span>${r.note?`<small>${esc(r.note)}</small>`:""}</div>`;
        }).join("")}</section>`;
      }).join("");
      return single?content:`<details ${!k?"open":""}><summary>${esc(week.label)} · ${esc(dateText(datePlus(start,k*7)))}</summary>${content}</details>`;
    }).join("");
    shell(single?"Weight × reps":"Review program",`
      ${single?"<small>Same movements, sets and supersets. Logs start blank.</small>":`<b>${esc(label)}</b><small>${review.length} weeks · ${request.days.length} workouts per week</small>`}
      ${existing?"<p>Another workout is scheduled that day. Both will be kept.</p>":""}
      ${flags.map(f=>`<p>⚠ ${esc(f.exercise)} · ${esc(f.concern)} ${esc(f.alternative||"")}</p>`).join("")}
      ${cards}`,back,single?"Add · "+dateText(next):"Create program");
    $("form").onsubmit=async e=>{
      e.preventDefault();if(!valid()||busy)return;
      busy=true;
      const submit=$('[type=submit]');submit.disabled=true;submit.textContent="Saving…";
      try{
        await saveCycle({p,id,single,next,start,startDay,label,review});
        dialog.close();
      }catch(err){busy=false;submit.disabled=false;submit.textContent="Try again";fail("Couldn’t save. Check your connection and try again.");}
    };
  }
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onclose=()=>dialog.remove();
  dialog.addEventListener("click",e=>{if(busy){e.preventDefault();e.stopImmediatePropagation();}},true);
  if(session)choose();else program();
  dialog.showModal();
}
async function saveCycle({p,id,single,next,start,startDay,label,review}){
  const wi=single?weeksSince(weekDates(p,0)[0],next):0;
  const out=single?p:{id:pid("p"),...newProgram(id,label),weekStart:startDay,startDate:ymd(start)};
  const weeks=single?weeksForSave(p):review;
  if(single){
    if(wi<0||wi>weeks.length+52)throw Error("Check date");
    const s=review[0].sessions[0];
    const prev=!s.homework&&inferredBooking(p,next,client(id));
    while(weeks.length<=wi)weeks.push(newWeek("Week "+(weeks.length+1)));
    const w=weeks[wi];
    weeks[wi]={...w,sessions:[...w.sessions.map(x=>x===prev?{...x,day:s.day}:x),s]};
  }
  const updatedAt=new Date().toISOString();
  const pending=!!timers[out.id];clearTimeout(timers[out.id]);
  try{await C.A.programs.saveProgram({...out,weeks,updatedAt});}
  catch(e){if(pending)saveSoon(out);throw e;}
  Object.assign(out,{weeks,updatedAt});
  if(!single)PG.progs.push(out);
  PG.week=wi;PG.progId=out.id;PG.sub="program";PG.span=null;PG.more=null;PG.repeat=null;PG.scrollWk=null;
  const s=review[0].sessions[0];
  PG.calFor=out.id;PG.calOpen=single?s.id:null;PG.calAt=single?ymd(next):null;PG.calPlan=false;
  PG.scrollTo=null;PG.draftWeek=null;
  redraw();
  setTimeout(()=>{
    const el=document.getElementById("pg-s-"+s.id)||document.getElementById("pg-cw-"+wi);
    el?.scrollIntoView({block:"start",inline:"center"});
  },100);
  C.toast(single?"Added · "+dateText(next):"Program created");
}

function progressButton(s,wi){
  if(!written(s)||!canPaste(P())||!C.A.programs.ai)return "";
  return `<button type="button" class="btn sm pg-step" data-act="pg-cycle" data-sid="${esc(s.id)}" data-w="${wi}">Progress</button>`;
}
function copyButton(s,wi){
  if(!written(s))return "";
  return `<button type="button" class="btn sm pg-copy-direct" data-act="pg-copysess" data-sid="${esc(s.id)}" ${wi==null?'':'data-w="'+wi+'"'} aria-label="Copy ${esc(s.name)}">${PG.clip?.from===s.id?"Copied ✓":"Copy"}</button>`;
}
const dateText=d=>d.toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});
function sourceDate(p,wi,s){
  const ds=weekDates(p,wi);
  if(hasDay(s))return ds.find(d=>d.getDay()===+s.day);
  const done=(PG.logs[PG.clientId]||[]).find(l=>l.session_id===s.id&&l.done&&l.logged_on);
  const logged=done&&ds.find(d=>ymd(d)===String(done.logged_on).slice(0,10));
  if(logged)return logged;
  const appts=apptsOf(client(PG.clientId));
  const booking=appts.find(d=>sessionForDate(p,d,appts)?.session.id===s.id);
  return booking||ds.find(d=>ymd(d)===today())||ds[0];
}
function datePlus(dt,n){return new Date(dt.getFullYear(),dt.getMonth(),dt.getDate()+n);}
// Preserve a booking that was assigned by order when a second workout gets an explicit date.
function inferredBooking(program,dt,c){
  const s=sessionForDate(program,dt,apptsOf(c))?.session;
  return s&&!hasDay(s)?s:null;
}
function canPaste(p){
  return p && !p.shared && !p.imported && p.status!=="archived";
}
function clipboardBar(p){
  const clip=PG.clip;
  if(clip?.type!=="session")return "";
  const cross=clip.owner!==PG.clientId;
  const direct=(!p&&!client(PG.clientId)?.shared)||(canPaste(p)&&PG.layout!=="cal"&&MODE==="record");
  return `<div class="pg-clipbar" role="status"><span><b>${esc(clip.data.name)}</b><small>${cross?"No notes or weights":"Workout copied"}</small></span>
    ${direct?`<button class="btn sm primary" data-act="pg-pastenow">${p?"Paste":"Paste today"}</button>`:""}
    <button class="btn sm ${direct?"ghost":"primary"}" data-act="pg-pastesess">Paste to…</button>
    <button class="btn sm ghost" data-act="pg-clipx" aria-label="Clear copied workout">×</button></div>`;
}
function refreshClipboard(anchor){
  const scrollers=()=>[...document.querySelectorAll("#main .pg-cal-days,#main .pg-board")];
  const left=scrollers().map(e=>e.scrollLeft);
  const top=anchor?.getBoundingClientRect().top;
  const date=anchor?.closest("[data-cdate]")?.dataset.cdate;
  const id=anchor?.closest(".pg-sess")?.id;
  redraw();
  scrollers().forEach((e,i)=>{if(left[i])e.scrollLeft=left[i]});
  const next=date?document.querySelector(`#main [data-cdate="${date}"]`):id?document.getElementById(id):null;
  if(next&&top!=null)window.scrollBy(0,next.getBoundingClientRect().top-top);
}
function pasteFeedback(where){
  const line=document.querySelector("#main .pg-clipbar small");
  if(!line){C.toast("Pasted · "+where);return;}
  const previous=line.textContent;
  line.textContent="✓ Pasted · "+where;
  setTimeout(()=>{if(line.isConnected)line.textContent=previous;},1800);
}
function pasteNow(p,wi,dt){
  const clip=PG.clip,c=client(PG.clientId);
  if(clip?.type!=="session"||!c||c.shared||(p&&!canPaste(p)))return;
  if(!p){
    dt=new Date(); wi=0;
    p={id:pid("p"),weekStart:profWeekStart(),...newProgram(c.id,valIn("pg-newname").trim()||"Program"),startDate:ymd(dt)};
    PG.progs.push(p);PG.progId=p.id;
  }
  if(!Number.isInteger(wi)||wi<0||wi>p.weeks.length+51)return;
  const item=plannedCopy(clip.data,{cross:c.id!==clip.owner,day:dt?.getDay()});
  const original=dt&&!item.homework&&inferredBooking(p,dt,c);
  if(original)original.day=dt.getDay();
  while(p.weeks.length<=wi)p.weeks.push(newWeek("Week "+(p.weeks.length+1)));
  const week=p.weeks[wi];
  week.sessions.push(item);
  PG.week=wi;PG.repeat=null;PG.more=null;PG.scrollWk=null;
  saveSoon(p);
  refreshClipboard();
  if(PG.layout!=="cal"&&MODE==="record")document.getElementById("pg-s-"+item.id)?.scrollIntoView({block:"center"});
  pasteFeedback(dt?dateText(dt):week.label);
}
function workoutShortcut(e){
  if(!PG.clientId||e.defaultPrevented||e.repeat||e.isComposing||e.altKey||e.shiftKey||!(e.metaKey||e.ctrlKey))return;
  if(e.target.isContentEditable||e.target.closest("input,textarea,select,[role=textbox]")||document.querySelector("dialog[open],#modal .sheet")||!window.getSelection()?.isCollapsed)return;
  const k=e.key.toLowerCase();
  if(k!=="c"&&k!=="v")return;
  const selector=k==="c"?".pg-card-copy,.pg-sess":".pg-cal-d,.pg-col";
  const hovered=document.querySelector(`#main :is(${selector}):hover`);
  const box=hovered||e.target.closest(selector);
  const btn=box?.querySelector(k==="c"?".pg-copy-direct":".pg-paste")||
    (k==="v"&&!box&&document.querySelector("#main .pg-clipbar [data-act=pg-pastenow]"));
  if(btn&&btn.getClientRects().length){
    e.preventDefault();
    btn.click();
  }
}
function placeWorkout(clip,{date,approved=false}={}){
  const origin=P(), originId=PG.clientId;
  const people=myClients().filter(c=>c.active!==false).slice().sort((a,b)=>a.name.localeCompare(b.name));
  const current=client(originId);
  if(current&&!people.some(x=>x.id===current.id))people.unshift(current);
  const dialog=document.createElement('dialog');
  dialog.className='pg-sheet pg-transfer';
  dialog.setAttribute('aria-label',approved?'Schedule workout':'Paste workout');
  dialog.innerHTML=`<form>
    <div class="pg-flex"><strong>${approved?"Schedule workout":"Paste workout"}</strong><button type="button" aria-label="Close" data-close>×</button></div>
    <div class="small muted">${esc(clip.data.name)} · ${clip.data.rows.filter(x=>x.name).length} exercises</div>
    <label>Client<select name="client" ${approved?'disabled':''}>${people.map(c=>`<option value="${esc(c.id)}" ${c.id===originId?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label>Program<select name="program"></select></label>
    <label>Workout name<input required name="title" maxlength="140"></label>
    <label>Date<input required type="date" name="date"></label>
    <div class="pg-fastdates"><button type="button" data-shift="-7">−1 week</button><button type="button" data-shift="0">Today</button><button type="button" data-shift="7">+1 week</button></div>
    <label class="pg-weight-option"><input type="checkbox" name="weights"> Include planned weights</label>
    <div class="pg-destination small" role="status"></div>
    <button type="submit" class="pg-solid"></button>
  </form>`;
  const form=dialog.querySelector('form'), fields=form.elements, get=k=>fields.namedItem(k);
  const status=dialog.querySelector('[role=status]'),submit=dialog.querySelector('[type=submit]');
  let choices=[],busy=false;
  const person=()=>people.find(c=>c.id===get('client').value);
  const target=()=>choices.find(q=>q.id===get('program').value);
  const isCross=()=>person().id!==clip.owner;
  const picked=()=>new Date(get('date').value+'T12:00:00');
  const weekNumber=()=>target()?weeksSince(weekDates(target(),0)[0],picked()):0;
  function describe(){
    const p=target(),dt=picked(),wi=weekNumber();
    const min=p?weekDates(p,0)[0]:null;
    get('date').min=min?ymd(min):'';
    get('date').max=p?ymd(weekDates(p,p.weeks.length+51)[6]):'';
    const invalid=!get('date').validity.valid||!Number.isFinite(+dt)||wi<0;
    submit.disabled=invalid||busy;
    if(invalid){status.textContent='Choose a date within this program or up to 52 weeks beyond it.';submit.textContent='Select a date';return;}
    const w=p?.weeks[wi];
    const booked=w?.sessions.some(x=>hasDay(x)&&+x.day===dt.getDay())||
      (p&&sessionForDate(p,dt,apptsOf(person())));
    const where=!p?'Creates a new program.':w?(w.label||'Week '+(wi+1))+'.':'Extends the program to week '+(wi+1)+'.';
    status.textContent=where+(booked?' Another workout is scheduled. Both will be kept.':'')+
      (isCross()?' Notes and logs stay behind.':approved?' Only the approved workout will be added.':' Logs stay behind.');
    submit.textContent=(approved?'Add':'Paste')+' · '+dateText(dt);
  }
  function chooseClient(){
    const c=person();
    choices=progsOf(c).filter(p=>p.status!=='archived'&&!p.imported&&(!p.shared||p===origin));
    if(c.id===originId&&origin&&!choices.includes(origin)&&!origin.imported&&origin.status!=='archived')choices.unshift(origin);
    get('program').innerHTML=choices.map(p=>`<option value="${esc(p.id)}" ${p===origin?'selected':''}>${esc(p.name)}${p.shared?' · shared':''}</option>`).join('')+
      (!c.shared?'<option value="">+ New program</option>':'');
    get('title').value=clip.data.name||'Workout';
    get('weights').checked=!isCross();
    get('weights').closest('label').hidden=!isCross();
    if(c.shared&&!choices.length){submit.disabled=true;status.textContent="Choose a client with a writable program.";return;}
    if(!date&&(isCross()||!target())){
      const next=nextOf(c);get('date').value=next?ymd(next):today();
    }else get('date').value=ymd(date||datePlus(clip.date,7));
    describe();
  }
  get('client').onchange=chooseClient;
  get('program').onchange=describe;
  get('date').oninput=describe;
  for(const b of dialog.querySelectorAll('[data-shift]'))b.onclick=()=>{
    const n=+b.dataset.shift;
    get('date').value=n&&get('date').value?ymd(datePlus(picked(),n)):today();describe();
  };
  dialog.querySelector('[data-close]').onclick=()=>{if(!busy)dialog.close()};
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onclose=()=>{
    dialog.remove();
    if(approved&&!busy&&PG.ai?.step==="result"&&PG.clientId===originId&&P()===origin)aiSheet();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy||!form.reportValidity()||PG.clientId!==originId||P()!==origin)return;
    const c=person(),existing=target(),dt=picked(),wi=weekNumber();
    if(!existing&&c.shared)return;
    if(!Number.isInteger(wi)||wi<0||wi>(existing?.weeks.length||0)+51)return;
    const item=plannedCopy(clip.data,{day:dt.getDay(),cross:isCross(),weights:get('weights').checked,name:get('title').value});
    const p=existing||{id:pid("p"),weekStart:profWeekStart(),...newProgram(c.id,c.name.split(" ")[0]+"'s program"),startDate:ymd(dt)};
    const weeks=weeksForSave(p);
    while(weeks.length<=wi)weeks.push(newWeek("Week "+(weeks.length+1)));
    const w=weeks[wi],original=inferredBooking(p,dt,c);
    const kept=(w.sessions||[]).map(x=>x===original&&!item.homework?{...x,day:dt.getDay()}:x);
    weeks[wi]={...w,sessions:[...kept,item]};
    busy=true;submit.textContent='Saving…';for(const x of fields)x.disabled=true;
    const pending=!!timers[p.id];clearTimeout(timers[p.id]);
    try{
      const updatedAt=new Date().toISOString();
      await C.A.programs.saveProgram({...p,weeks,updatedAt});
      if(calendarBlank?.p===p)calendarBlank=null;
      p.weeks=weeks;p.updatedAt=updatedAt;
      if(!existing)PG.progs.push(p);
    }catch{
      if(pending&&existing)saveSoon(existing);
      busy=false;for(const x of fields)x.disabled=false;get('client').disabled=approved;
      submit.textContent='Try again';status.textContent="Couldn’t save. Check your connection and try again.";return;
    }
    if(approved)PG.ai=null;
    dialog.close();PG.repeat=null;PG.more=null;PG.span=null;PG.scrollWk=null;
    PG.clientId=c.id;PG.progId=p.id;PG.week=wi;PG.sub='program';PG.draftWeek=null;
    if(c.id!==originId)loadClient(c.id);
    if(PG.layout==='cal'){PG.calOpen=item.id;PG.calAt=ymd(dt);PG.calPlan=false;PG.calFor=p.id;}
    redraw();
    setTimeout(()=>{
      const el=document.getElementById("pg-s-"+item.id);
      if(el)el.scrollIntoView({block:'center',inline:'center'});
    },80);
    if(approved)C.toast('Added for '+c.name+' · '+dateText(dt));else pasteFeedback(dateText(dt));
  };
  document.body.appendChild(dialog);chooseClient();dialog.showModal();
  submit.focus({preventScroll:true});
}

/* ---------- the week board (Plan mode): one compact column per workout, side by side, on the day it's done ---------- */
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hasDay = s => s.day !== null && s.day !== undefined && s.day !== "";
/* The 7 dates of program week wi, starting on the program's week start day (Monday unless changed). */
function weekDates(p, wi){
  const z = weekZero({ ...p, startDate: p.startDate || today() });
  return Array.from({ length: 7 }, (_, k) => new Date(z.getFullYear(), z.getMonth(), z.getDate() + wi * 7 + k));
}
/* Plan shows a run of weeks stacked, so you can scroll up and down to compare. The selected week is in the middle. */
function renderWeeks(c, p, sel){
  const W = p.weeks || [], n = W.length;
  let R = PG.span && PG.span.p === p.id ? PG.span : null;
  if (!R){ R = PG.span = { p: p.id, from: Math.max(0, sel - (n <= 8 ? n : 2)), to: Math.min(n - 1, sel + (n <= 8 ? n : 2)) }; if (sel > R.from && PG.scrollWk == null) PG.scrollWk = sel; }
  if (sel < R.from) R.from = sel; if (sel > R.to) R.to = sel;
  const fmt = d => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const blocks = [];
  for (let i = R.from; i <= R.to; i++){
    const w = W[i], ds = weekDates(p, i);
    blocks.push(`<section class="pg-wkblock ${i === sel ? "sel" : ""}" data-wk="${i}" id="pg-wk-${i}"><div class="pg-wkh"><b>${esc(w.label || "Week " + (i + 1))}</b><span class="small muted">${fmt(ds[0])} – ${fmt(ds[6])}</span></div>${renderBoard(c, p, i, w)}</section>`);
  }
  if (PG.scrollWk != null){ const k = PG.scrollWk; PG.scrollWk = null; setTimeout(() => { const el = document.getElementById("pg-wk-" + k); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); }, 30); }
  return `${R.from > 0 ? `<button class="btn sm ghost pg-more-wk" data-act="pg-span" data-d="-4">↑ Show ${Math.min(4, R.from)} earlier week${Math.min(4, R.from) === 1 ? "" : "s"}</button>` : ""}
    ${blocks.join("")}
    ${R.to < n - 1 ? `<button class="btn sm ghost pg-more-wk" data-act="pg-span" data-d="4">↓ Show ${Math.min(4, n - 1 - R.to)} later week${Math.min(4, n - 1 - R.to) === 1 ? "" : "s"}</button>` : ""}`;
}
function renderBoard(c, p, wi, week){
  const dates = weekDates(p, wi), tk = today(), booked = {};
  // Workouts written before days existed: put them on the day the calendar already gives them (and keep it).
  if (!p.shared && !p.imported && (week.sessions || []).some(x => !hasDay(x) && !x.homework && written(x))){
    const appts = apptsOf(c); let moved = false;
    for (const d of dates){ if (!appts.some(a => ymd(a) === ymd(d))) continue; const hit = sessionForDate(p, d, appts); if (hit && hit.weekIndex === wi && !hasDay(hit.session)){ hit.session.day = d.getDay(); moved = true; } }
    if (moved) saveSoon(p);
  }
  for (const a of apptsOf(c)){ const k = ymd(a); (booked[k] = booked[k] || []).push(a); }
  const tm = dt => dt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(/\s?(AM|PM)/i, (_, x) => x[0].toLowerCase());
  const all = (week.sessions || []).map((s, si) => ({ s, si }));
  const cols = all.filter(x => !hasDay(x.s)).map(x => `<div class="pg-col" data-day=""><div class="pg-colh"><span class="pg-colday">No day yet</span></div>${renderSession(p, wi, x.si, x.s, dates)}</div>`);
  for (const d of dates){
    const dow = d.getDay(), k = ymd(d), here = all.filter(x => hasDay(x.s) && +x.s.day === dow), bk = booked[k];
    const head = `<div class="pg-colh ${k === tk ? "today" : ""}"><span class="pg-colday">${DOW[dow]} <b>${d.getDate()}</b></span>${bk ? `<span class="pg-booked" title="${esc(c.name.split(" ")[0])} is booked">📅 ${esc(bk.map(tm).join(", "))}</span>` : ""}${here.length ? `<button class="pg-colplus" data-act="pg-addday" data-d="${dow}" title="Add another workout on ${DOW[dow]}" aria-label="Add another workout on ${DOW[dow]} ${d.getDate()}">+</button>` : ""}</div>`;
    const paste = pasteBtn(p, dow, `${DOW[dow]} ${d.getDate()}`);
    cols.push(`<div class="pg-col ${here.length ? "" : "empty"} ${bk ? "booked" : ""}" data-day="${dow}">${head}${paste}${here.map(x => renderSession(p, wi, x.si, x.s, dates)).join("")}${here.length ? "" : `<button class="pg-col-add" data-act="pg-addday" data-d="${dow}" aria-label="Add a workout on ${DOW[dow]} ${d.getDate()}"><span>+</span>Workout</button>${bk && (() => { const src = copySource(p, wi, dow); return src ? `<button class="pg-col-copy" data-act="pg-copyday" data-d="${dow}" data-from="${esc(src.id)}" title="Start from ${esc(src.name)} and change what you need">⧉ Copy ${esc(src.name)}</button>` : ""; })() || ""}`}</div>`);
  }
  return `<div class="pg-board" role="list">${cols.join("")}</div>`;
}

/* ---------- calendar view: every program week as a row of days, scrolling down through the weeks ----------
 * Which workout lands on which day: logged sets (by their date) first, then the client's calendar sessions
 * mapped to written sessions the same way workout emails are (nth session of the week -> nth in-studio day). */
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
/* The workout that matters right now: today's if they're booked today, else their next booked session. {weekIndex, session} or null. */
function focusOf(c, p){
  if (!c || !p) return null;
  const appts = apptsOf(c), now = new Date(), next = nextOf(c);
  return (appts.some(a => ymd(a) === ymd(now)) && sessionForDate(p, now, appts)) || (next && sessionForDate(p, next, appts)) || sessionForDate(p, now, appts);
}
/* Calendar and day view zoom into each other: the tapped card grows into the workout, and shrinks back into its day.
 * View Transitions where the browser has them, a quick scale from the card otherwise, nothing with reduced motion. */
function zoom(from, change, to){
  const land = () => { const el = to(); if (el) el.scrollIntoView({ block: "center", inline: "center" }); return el; };
  const still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!from || still){ change(); land(); return; }
  // View Transitions only in Chrome/Safari; a transition that never finishes leaves the whole page unclickable, so cut it short.
  if (document.startViewTransition && !/Firefox\//.test(navigator.userAgent)){
    try {
      from.style.viewTransitionName = "pg-zoom";
      const vt = document.startViewTransition(() => { change(); const el = land(); if (el) el.style.viewTransitionName = "pg-zoom"; });
      const off = () => { const el = to(); if (el) el.style.viewTransitionName = ""; if (from) from.style.viewTransitionName = ""; };
      vt.finished.then(off, off); setTimeout(() => { try { vt.skipTransition(); } catch (x){} }, 800);
      return;
    } catch (x){ from.style.viewTransitionName = ""; }
  }
  const r = from.getBoundingClientRect(); change(); const el = land(); if (!el || !el.animate) return;
  const t = el.getBoundingClientRect();
  el.animate([{ transformOrigin: "top left", transform: `translate(${r.left - t.left}px,${r.top - t.top}px) scale(${r.width / t.width},${r.height / t.height})`, opacity: 0.5 },
    { transformOrigin: "top left", transform: "none", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" });
}
function apptsOf(c){ if (c.shared) return []; const M = C.getModel && C.getModel(), st = M && M.stats && M.stats[c.id]; return st ? [...st.past, ...st.future].map(x => x.date).filter(d => d instanceof Date) : []; }
function renderCalendar(c, p){
  const W = p.weeks || [];
  if (!W.length) return `<div class="card"><div class="empty">No weeks yet. <button class="btn sm primary" data-act="pg-addweek">Add a week</button></div></div>`;
  const start = weekZero({ ...p, startDate: p.startDate || today() });
  const appts = apptsOf(c), byDay = {}, logged = {}, sess = {};
  for (const a of appts){ const k = ymd(a); (byDay[k] = byDay[k] || []).push(a); }
  for (const l of PG.logs[c.id] || []) if (l.done || l.reps != null){ const k = String(l.logged_on).slice(0, 10); (logged[k] = logged[k] || new Set()).add(l.session_id); }
  W.forEach((w, wi) => (w.sessions || []).forEach(x => { sess[x.id] = { s: x, wi }; }));
  const tk = today(), thisWeek = weeksSince(start, new Date(...tk.split("-").map((v, i) => i === 1 ? v - 1 : +v)));
  const tm = dt => dt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(/\s?(AM|PM)/i, (_, x) => x[0].toLowerCase());
  // The workout open for editing sits in its day, larger; everything else on the calendar stays a read-only summary.
  const openEd = (x, when) => { const at = sess[x.id], wi = at.wi, si = W[wi].sessions.indexOf(x), keep = MODE;
    MODE = PG.calPlan ? "plan" : "record"; const ed = renderSession(p, wi, si, x); MODE = keep;
    return `<div class="pg-cal-open" data-wk="${wi}" id="pg-co-${esc(x.id)}"><div class="pg-cal-obar"><button class="btn sm ghost pg-cal-grip" data-cdrag="1" data-sid="${esc(x.id)}" data-w="${wi}" data-k="${esc(PG.calAt || "")}" title="Drag to another day" aria-label="Move ${esc(x.name)} to another day">⠿ Move</button>${when ? `<span class="small muted">${esc(when)}</span>` : ""}${PG.calPlan ? `<button class="btn sm primary" data-act="pg-cal-rec">✓ Done editing</button>` : ""}<button class="btn sm ghost" data-act="pg-cal-close" aria-label="Close ${esc(x.name)}">✕ Close</button></div>${ed}</div>`; };
  // A client two trainers share: the other trainer's program shows here too, tagged with who wrote it.
  const others = c && !c.shared ? progsOf(c).filter(q => q.id !== p.id && q.status !== "archived" && !q.imported && q.startDate && (q.weeks || []).length) : [];
  const who = q => q.shared ? String(q.ownerName || "Other trainer").split(" ")[0] : "You", whoTag = q => others.length ? `<span class="pg-cal-who ${q.shared ? "them" : ""}">${esc(who(q))}</span>` : "";
  const oSess = {}; others.forEach(q => (q.weeks || []).forEach((w, wi) => (w.sessions || []).forEach(x => { oSess[x.id] = { q, s: x, wi }; })));
  const otherCard = (q, x, wi, done, k) => { const rows = (x.rows || []).filter(r => r.name), more = rows.length - 4;
    return `<button class="pg-cal-s pg-cal-other ${done ? "done" : ""}" data-act="pg-cal-other" data-pid="${esc(q.id)}" data-w="${wi}" data-sid="${esc(x.id)}" data-k="${esc(k)}" aria-label="Open ${esc(who(q))}'s ${esc(x.name)}">
      <span class="pg-cal-t">${done ? `<i aria-hidden="true">✓</i>` : ""}${whoTag(q)}<b>${esc(x.name)}</b></span>
      ${rows.slice(0, 4).map(r => `<span class="pg-cal-ex ${grpClass(r.group)}"><span class="gchip">${esc(r.group || "·")}</span><span class="pg-cal-n">${esc(r.name)}</span><span class="muted">${esc(fmtSetsReps(r))}</span></span>`).join("")}
      ${more > 0 ? `<span class="small muted">+${more} more</span>` : ""}</button>`; };
  const othersOn = (dt, key) => { const out = [], seen = new Set();
    for (const sid of logged[key] || []){ const o = oSess[sid]; if (o && !seen.has(sid)){ seen.add(sid); out.push(otherCard(o.q, o.s, o.wi, true, key)); } }
    for (const q of others){ const qw = weeksSince(weekZero(q), dt), w = (q.weeks || [])[qw];
      for (const x of (w && w.sessions) || []) if (!seen.has(x.id) && hasDay(x) && +x.day === dt.getDay() && (x.rows || []).some(r => r.name)){ seen.add(x.id); out.push(otherCard(q, x, qw, false, key)); }
      if ((byDay[key] || []).length){ const hit = sessionForDate(q, dt, appts); if (hit && !seen.has(hit.session.id) && !(logged[key] && [...logged[key]].some(sid => oSess[sid] && oSess[sid].q === q))){ seen.add(hit.session.id); out.push(otherCard(q, hit.session, qw, false, key)); } } }
    return out; };
  const card = (x, wi, done, when, k) => {
    if (PG.calOpen === x.id && PG.calAt === k && sess[x.id]) return openEd(x, when);
    const rows = (x.rows || []).filter(r => r.name), more = rows.length - 4;
    return `<div class="pg-card-copy"><button class="pg-cal-s ${done ? "done" : ""} ${x.homework ? "hw" : ""}" data-act="pg-cal-go" data-w="${wi}" data-sid="${esc(x.id)}" data-k="${esc(k)}" ${done || p.shared ? "" : `data-cdrag="1" title="Tap to open. Drag to another day."`} aria-label="Open ${esc(x.name)}">
      <span class="pg-cal-t">${done ? `<i aria-hidden="true">✓</i>` : ""}${when ? `<span class="muted">${esc(when)}</span> ` : ""}${whoTag(p)}<b>${esc(x.name)}</b></span>
      ${rows.slice(0, 4).map(r => `<span class="pg-cal-ex ${grpClass(r.group)}"><span class="gchip">${esc(r.group || "·")}</span><span class="pg-cal-n">${esc(r.name)}</span><span class="muted">${esc(fmtSetsReps(r))}</span></span>`).join("")}
      ${more > 0 ? `<span class="small muted">+${more} more</span>` : rows.length ? "" : `<span class="small muted">empty</span>`}</button>${copyButton(x,sess[x.id]?.wi??wi)}</div>`;
  };
  // The calendar keeps going past the written weeks: through a month past today and past the last booked session,
  // so you can scroll ahead. Weeks not written yet show the bookings; tapping one writes that week.
  const lastAppt = appts.reduce((m, a) => Math.max(m, weeksSince(start, a)), -1);
  const N = Math.min(W.length + 26, Math.max(W.length, thisWeek + 5, lastAppt + 1));
  const all = Array.from({ length: N }, (_, wi) => W[wi] || { label: "Week " + (wi + 1), sessions: [], ghost: true });
  const weeks = all.map((w, wi) => {
    const used = new Set(), from = new Date(start.getFullYear(), start.getMonth(), start.getDate() + wi * 7);
    const days = Array.from({ length: 7 }, (_, k) => {
      const dt = new Date(from.getFullYear(), from.getMonth(), from.getDate() + k), key = ymd(dt), items = [];
      for (const sid of logged[key] || []){ const hit = sess[sid]; if (hit && !used.has(sid)){ used.add(sid); items.push(card(hit.s, hit.wi, true, "", key)); } }
      for (const x of w.sessions || []) if (hasDay(x) && +x.day === dt.getDay() && !used.has(x.id) && (written(x) || PG.calOpen===x.id)){ const a = (byDay[key] || [])[0]; used.add(x.id); items.push(card(x, wi, false, a ? tm(a) : "", key)); }
      for (const a of byDay[key] || []){
        const hit = sessionForDate(p, dt, appts);
        if (hit && !used.has(hit.session.id)){ used.add(hit.session.id); items.push(card(hit.session, wi, false, tm(a), key)); }
        else if (!hit && !items.length && !othersOn(dt, key).length) items.push(`<button class="pg-cal-gap" data-act="pg-cal-write" data-w="${wi}" data-d="${dt.getDay()}" aria-label="Write a workout for ${esc(dt.toDateString())}"><span class="muted">${esc(tm(a))}</span> nothing written</button>`);
      }
      items.push(...othersOn(dt, key));
      const create=p.shared||p.imported||p.status==="archived"?"":`<button type="button" class="pg-new-date" data-act="pg-cal-write" data-w="${wi}" data-d="${dt.getDay()}" aria-label="New workout for ${esc(dt.toDateString())}">+ <span>New workout</span></button>`;
      return `<div data-cdate="${key}" data-cw="${wi}" data-dow="${dt.getDay()}" class="pg-cal-d ${items.length ? "has" : ""} ${items.some(h => h.startsWith('<div class="pg-cal-open"')) ? "open" : ""} ${key === tk ? "today" : ""} ${key < tk ? "past" : ""}"><div class="pg-cal-dn"><span>${dt.toLocaleDateString(undefined, { weekday: "short" })}</span><b>${dt.getDate()}</b></div>${pasteBtn(p, dt.getDay(), dt.toDateString(), wi)}${create}${items.join("")}</div>`;
    }).join("");
    const left = (w.sessions || []).filter(x => !used.has(x.id) && (x.rows || []).some(r => r.name));
    const strip = (label, list) => list.length ? `<div class="pg-cal-left"><span class="small muted">${label}</span>${list.map(x => card(x, wi, false, "", "left" + wi)).join("")}</div>` : "";
    const end = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6), fmt = dt => dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `<section class="card pg-cal-w ${wi === thisWeek ? "now" : ""} ${w.ghost ? "ghost" : ""}" id="pg-cw-${wi}" data-cw="${wi}"><div class="card-h"><h3>${esc(w.label || "Week " + (wi + 1))} <span class="small muted">${fmt(from)} – ${fmt(end)}</span>${wi === thisWeek ? ` <span class="tag">this week</span>` : ""}${w.ghost ? ` <span class="small muted">not written yet</span>` : ""}</h3>${p.shared && w.ghost ? "" : `<button class="btn sm ghost" data-act="pg-cal-go" data-w="${wi}">${w.ghost ? "Write week" : "Edit week"}</button>`}</div>
      <div class="pg-cal-days ${days.includes('pg-cal-d has open') ? "editing" : ""}">${days}</div>
      ${strip("Not on the calendar yet", left.filter(x => !x.homework))}${strip("Homework", left.filter(x => x.homework))}</section>`;
  }).join("");
  if (PG.scrollTo === "week" || PG.calFor !== p.id){ PG.calFor = p.id; PG.scrollTo = null;
    setTimeout(() => { const el = document.getElementById("pg-cw-" + Math.max(0, Math.min(N - 1, thisWeek))); if (el && thisWeek > 0) el.scrollIntoView({ block: "start", behavior: "smooth" });
      // On a phone each week scrolls sideways: start it at today.
      document.querySelectorAll("#main .pg-cal-days").forEach(row => { const t = row.querySelector(".today"); if (t && row.scrollWidth > row.clientWidth) row.scrollLeft = t.offsetLeft - row.offsetLeft - 4; }); }, 30); }
  setTimeout(() => { const b = [...document.querySelectorAll("header.bar, header.pa-bar")].find(x => getComputedStyle(x).position === "sticky"); document.documentElement.style.setProperty("--pg-stick", (b ? b.offsetHeight : 0) + "px"); }, 0);
  const ws = weekStartDay(p), startSel = p.shared ? "" : `<label class="pg-cal-ws small muted">Starts <select class="pg-in" data-pg="wkstart" aria-label="Weeks start on">${[1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}" ${d === ws ? "selected" : ""}>${DAYS[d].slice(0, 3)}</option>`).join("")}</select></label>`;
  const step = `<div class="pg-cal-step" role="group" aria-label="Weeks"><button class="btn sm" data-act="pg-cal-step" data-d="-1" aria-label="Previous week">‹</button><button class="btn sm" data-act="pg-cal-step" data-d="0">This week</button><button class="btn sm" data-act="pg-cal-step" data-d="1" aria-label="Next week">›</button>${startSel}</div>`;
  return `${step}<div class="pg-cal">${weeks}</div>${p.shared ? "" : `<div class="pg-acts" style="justify-content:flex-start"><button class="btn" data-act="pg-addweek">+ Week</button></div>`}`;
}
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const profWeekStart = () => { const w = C.S.prof && C.S.prof.weekStart; return w === 0 || (w >= 1 && w <= 6) ? +w : 1; };
/* Write into a week the calendar shows ahead of the program: add the weeks up to it first. */
function padWeeks(p, wi){ let n = 0; while (p.weeks.length <= wi){ p.weeks.push(newWeek("Week " + (p.weeks.length + 1))); n++; } if (n) saveSoon(p); }
function repeatForm(){
  return `<span class="pg-repeat">Copy into the next <input type="number" min="1" max="52" value="${esc(PG.repeat.n || 3)}" id="pg-rep-n" class="pg-in" style="width:64px"> weeks <button class="btn sm primary" data-act="pg-repeat-go">Paste</button><button class="btn sm ghost" data-act="pg-repeat-x">Cancel</button></span>`;
}
const LINK_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1 1"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1-1"/></svg>`;
/* Blocks are automatic; keep labels tidy and every exercise in the library (own programs). */
function tidyProgram(p){
  let changed = false;
  for (const w of p.weeks || []) for (const s of w.sessions || []){
    const before = (s.rows || (s.rows = [])).map(r => r.group + "|" + r.exId).join(",");
    normalizeBlocks(s.rows);
    if (!p.shared && !p.imported && !PG.filled[p.id]) ensureInLibrary(s.rows);
    if (before !== s.rows.map(r => r.group + "|" + r.exId).join(",")) changed = true;
  }
  PG.filled[p.id] = 1;
  if (changed) saveSoon(p);
}
function ensureInLibrary(rows){
  const p = P(); if (!p || p.shared || !PG.lib) return;
  const by = libByName(), fresh = [];
  for (const r of rows){
    const n = String(r.name || "").trim(); if (n.length < 3) continue;
    let e = by[n.toLowerCase()];
    if (!e){ e = { id: pid("ex"), name: n, muscle: "", equipment: "", cues: "", sets: r.sets || "", reps: r.reps || "", videoUrl: "" }; by[n.toLowerCase()] = e; fresh.push(e); }
    if (r.exId !== e.id) r.exId = e.id;
  }
  if (fresh.length){ PG.lib.push(...fresh); C.A.programs.saveExercises(fresh).catch(() => {}); }
}
function sessionCoach(p,s,si){
  const id=PG.clientId;
  return coach({PG,esc,lk,recOf,saveSoon,redraw,toast:C.toast,adapter:C.A.programs,planText,
    valid:()=>PG.clientId===id && P()===p && p.weeks.some(w=>w.sessions?.includes(s)),
    complete:historyReady.has(id),hasDraft:s.rows.some(r=>r.name&&drafts.has(s.id+"|"+r.id))},p,s,si);
}
function renderSession(p, wi, si, s, dates){
  const board = !!dates;
  const lib = libById();
  const rep = PG.repeat && !PG.repeat.week && PG.repeat.s === si;
  const segStart = {}; for (const g of segments(s.rows || [])) if (g.L) segStart[g.start] = g.L;
  const recS = recording(s);
  const panel=recS && written(s) ? sessionCoach(p,s,si) : null;
  const rows = panel && !panel.lines ? "" : (s.rows || []).map((r, ri) => {
    const ex = r.exId && lib[r.exId]; const hasVid = ex && (ex.videoUrl || ex.videoPath);
    const f = (k, ph, w) => `<input class="pg-in" data-pg="row" data-s="${si}" data-r="${ri}" data-f="${k}" value="${esc(r[k])}" placeholder="${ph}" ${w ? `style="width:${w}"` : ""} aria-label="${ph}">`;
    const recOn = recording(s);
    const done = setsDone(s, r), planned = setCount(r);
    const dl = !recOn && done.n && dates ? deltaFor(s, r) : null;
    const sum = !recOn && done.n ? `<span class="pg-done" title="Sets recorded">✓ ${done.n}/${Math.max(planned, done.total)}${done.top != null ? ` · ${done.top}` : ""}</span>` : "";
    const label = esc(r.name || "exercise");
    return `<tr class="pg-g ${grpClass(r.group)}" data-r="${ri}"><td class="pg-gripcell"><button class="pg-grip" data-drag="row" data-s="${si}" data-r="${ri}" title="Drag to move this exercise" aria-label="Move ${label}. Drag, or use arrow keys">⠿</button></td>
      <td><div class="pg-grpcell">${segStart[ri] ? `<button class="pg-bgrip" data-drag="block" data-s="${si}" data-r="${ri}" title="Drag to move block ${segStart[ri]}" aria-label="Move block ${segStart[ri]}. Drag, or use arrow keys">⇕</button>` : `<span class="pg-bgrip-sp"></span>`}<span class="gchip pg-lbl ${grpClass(r.group)}">${esc(r.group || "")}</span>${ri > 0 ? (() => { const on = letterOf(r.group) && letterOf(r.group) === letterOf(s.rows[ri - 1].group);
        return `<button class="pg-link ${on ? "on" : ""}" data-act="pg-link" data-s="${si}" data-r="${ri}" aria-pressed="${on}" title="${on ? "Linked as a superset with the exercise above. Click to unlink" : "Superset with the exercise above"}" aria-label="${on ? "Unlink " + label + " from the superset" : "Superset " + label + " with the exercise above"}">${LINK_SVG}</button>`; })() : `<span class="pg-link-sp"></span>`}</div></td>
      <td><div class="pg-exname"><input class="pg-in" list="pg-exlist" data-pg="row" data-s="${si}" data-r="${ri}" data-f="name" value="${esc(r.name)}" placeholder="Exercise" aria-label="Exercise">${hasVid ? `<button class="btn sm ghost" data-act="pg-vid" data-id="${esc(ex.id)}" title="Watch video" aria-label="Watch video">▶</button>` : ex && !p.shared ? `<button class="btn sm ghost pg-planonly pg-addvid" data-act="pg-exedit" data-id="${esc(ex.id)}" title="Add a video for this exercise" aria-label="Add a video for ${label}">+▶</button>` : ""}</div></td>
      <td><input class="pg-in pg-sr" data-pg="row" data-s="${si}" data-r="${ri}" data-f="sr" value="${esc(fmtSetsReps(r))}" placeholder="3x8" style="width:112px" aria-label="Sets x reps, e.g. 3x8 or 3x8,8,6" title="Type 3x8, 3x8,8,6, 4x8-10, 3x30s or 3x8 each"></td><td>${f("weight", "Weight", "72px")}</td><td>${f("note", "Note")}</td>
      <td>${sum}<button class="btn sm ghost" data-act="pg-delrow" data-s="${si}" data-r="${ri}" aria-label="Remove row">✕</button></td>${dates && done.n ? (() => { const t = topSet((PG.logs[PG.clientId] || []).filter(l => l.session_id === s.id && l.row_id === r.id && l.done)); return `<td class="pg-logged"><span class="pg-loggedtxt">✓ ${done.n} set${done.n === 1 ? "" : "s"}${t ? ` · top ${t.weight != null ? t.weight + "×" : ""}${t.reps ?? "?"}${secsU(t)}${t.weight == null && !t.timed ? " bw" : ""}` : ""}</span>${deltaBadge(dl)}</td>`; })() : ""}</tr>${recOn && r.name ? recordRows(p, s, si, r, ri) : ""}`;
  }).join("");
  const cKey = "delsess" + si;
  if (!board && MODE === "record" && !written(s)) return `<section class="card pg-sess pg-sess-empty" id="pg-s-${esc(s.id)}"><div class="pg-row"><b>${esc(s.name)}</b><span class="small muted">Nothing written yet</span><button class="btn sm" data-act="pg-editsess" data-s="${si}" style="margin-left:auto">✎ Write it in Plan</button></div></section>`;
  return `<section class="card pg-sess ${panel?.lines?"pg-type":""} ${s.homework ? "hw" : ""} ${recS ? "rec" : ""} ${board ? "pg-mini" : ""}" id="pg-s-${esc(s.id)}" data-si="${si}">
    ${board ? boardHead(p, si, s, dates, cKey, rep) : `<div class="card-h"><div class="pg-row" style="flex:1"><input class="pg-in pg-sname" data-pg="sess" data-s="${si}" data-f="name" value="${esc(s.name)}" aria-label="Session name">
      <label class="check small pg-planonly"><input type="checkbox" data-pg="sess" data-s="${si}" data-f="homework" ${s.homework ? "checked" : ""}> Homework <span class="muted">(client can log)</span></label>${copyButton(s,wi)}${progressButton(s,wi)}${recS ? `<button class="btn sm ghost pg-dots pg-recdots" data-act="pg-more" data-id="${esc(s.id)}" aria-expanded="${PG.more === s.id}" aria-label="Tools for ${esc(s.name)}">${panel?.lines?"Tools":"⋯"}</button>` : ""}</div>
      <div class="pg-acts ${recS ? "pg-recacts" : ""} ${recS && PG.more === s.id ? "open" : ""}">${panel?.lines?`${panel.tools()}<label class="small">Date <input type="date" aria-label="Workout date" class="pg-in" data-pg="recdate" data-s="${si}" value="${esc(recOf(s).date)}"></label>${micButton(si,s)}`:""}${hwSwitch(si, s)}${recS ? `<button class="btn sm" data-act="pg-editsess" data-s="${si}" title="Switch to Plan to rewrite this workout">✎ Edit workout</button>` : ""}${(board||p.shared)&&C.A.programs.ai ? `<button class="btn sm" data-act="pg-ai" data-mode="progress" data-s="${si}">✦ Progress</button>` : ""}${!p.shared && C.A.programs.emailWorkout ? `<button class="btn sm" data-act="pg-mail" data-s="${si}" title="Email this workout to the client now">✉ Email</button>` : ""}
        ${rep ? "" : `<button class="btn sm pg-planonly" data-act="pg-repeat" data-s="${si}">Repeat…</button>`}
        <button class="btn sm ghost pg-planonly" data-act="pg-up" data-s="${si}" aria-label="Move up" ${si ? "" : "disabled"}>↑</button>
        ${PG.confirm === cKey ? `<button class="btn sm danger" data-act="pg-delsess" data-s="${si}">Delete?</button>` : `<button class="btn sm ghost pg-planonly" data-act="pg-confirm" data-k="${cKey}">Delete</button>`}</div></div>`}
    ${rep ? `<div class="pg-acts" style="justify-content:flex-start">${repeatForm()}</div>` : ""}
    ${recS ? recordBar(s, si, panel?.lines) : ""}
    ${panel ? panel.html() : ""}
    ${(s.rows || []).length ? "" : `<div class="pg-emptyhint small muted">No exercises yet. Start typing below.</div>`}
    ${panel && !panel.lines ? "" : `<div class="tablewrap" ${(s.rows || []).length ? "" : "hidden"}><table class="pg-rows"><thead><tr><th></th><th>Block</th><th>Exercise</th><th title="Type 3x8, 3x8,8,6, 4x8-10, 3x30s or 3x8 each">Sets × Reps</th><th>Weight</th><th>Note</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`}
    <div class="pg-qa"><div class="pg-qa-box"><input class="pg-in pg-qa-in" data-pg="qa" data-s="${si}" placeholder="${board ? "+ Add exercise" : "+ Add exercise: type to search your library"}" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="pg-qa-list-${wi}-${si}" aria-label="Add exercise"><div class="pg-qa-list" id="pg-qa-list-${wi}-${si}" role="listbox" hidden></div></div>
      <button class="btn sm pg-ss ${PG.ss[s.id] ? "on" : ""}" data-act="pg-ss" data-s="${si}" aria-pressed="${!!PG.ss[s.id]}" title="When on, each exercise you add joins the last block as a superset" aria-label="Superset new exercises with the last block">${LINK_SVG}${board ? "" : " Link new"}</button></div>
    <div class="small muted pg-qa-hint">Enter adds it as its own block. Shift+Enter, or turn on Link new, to link it with the block above. Click the chain on any row to link or unlink.</div>
    <div class="pg-row"><input class="pg-in" data-pg="sess" data-s="${si}" data-f="notes" value="${esc(s.notes || "")}" placeholder="${board ? "Note for the client" : "Session note for the client (optional)"}" style="flex:1"></div>
  </section>`;
}

/* A canceled session becomes homework the client can do on their own (their app says so), and can be switched back. */
function hwSwitch(si, s){
  if (s.homework) return s.wasSession ? `<span class="tag pg-hwtag">canceled · homework</span><button class="btn sm" data-act="pg-unhw" data-s="${si}" title="Make it a session with you again">↩ Back to a session</button>` : "";
  return written(s) ? `<button class="btn sm" data-act="pg-tohw" data-s="${si}" title="Session canceled? The client gets it as homework">Canceled → homework</button>` : "";
}

/* Card header on the board: name, which day, and a small menu for the rest. */
function boardHead(p, si, s, dates, cKey, rep){
  const open = PG.more === s.id || PG.confirm === cKey;
  const day = `<select class="pg-in pg-day" data-pg="sessday" data-s="${si}" aria-label="Day for ${esc(s.name)}"><option value="" ${hasDay(s) ? "" : "selected"}>No day</option>${dates.map(d => `<option value="${d.getDay()}" ${hasDay(s) && +s.day === d.getDay() ? "selected" : ""}>${DOW[d.getDay()]} ${d.getDate()}</option>`).join("")}</select>`;
  const menu = open ? `<div class="pg-menu" role="menu">
      ${(board||p.shared)&&C.A.programs.ai ? `<button class="btn sm" data-act="pg-ai" data-mode="progress" data-s="${si}">✦ Progress</button>` : ""}
      ${!p.shared && C.A.programs.emailWorkout ? `<button class="btn sm" data-act="pg-mail" data-s="${si}">✉ Email it</button>` : ""}
      ${rep ? "" : `<button class="btn sm" data-act="pg-repeat" data-s="${si}">Repeat…</button>`}
      <label class="check small"><input type="checkbox" data-pg="sess" data-s="${si}" data-f="homework" ${s.homework ? "checked" : ""}> Homework</label>
      ${hwSwitch(si, s)}
      ${PG.confirm === cKey ? `<button class="btn sm danger" data-act="pg-delsess" data-s="${si}">Delete workout?</button>` : `<button class="btn sm ghost" data-act="pg-confirm" data-k="${cKey}">Delete</button>`}</div>` : "";
  return `<div class="pg-mhead"><button class="pg-sgrip" data-drag="sess" data-s="${si}" title="Drag to another day (or focus and use ← →)" aria-label="Move ${esc(s.name)} to another day. Drag, or use the left and right arrow keys">⠿</button><input class="pg-in pg-sname" data-pg="sess" data-s="${si}" data-f="name" value="${esc(s.name)}" aria-label="Workout name">${day}
    ${copyButton(s,null)}<button class="btn sm ghost pg-dots" data-act="pg-more" data-id="${esc(s.id)}" aria-expanded="${open}" aria-label="Tools for ${esc(s.name)}">⋯</button></div>${s.homework ? `<span class="tag pg-hwtag">${s.wasSession ? "canceled · homework" : "homework"}</span>` : ""}${menu}`;
}

/* ---------- quick add ---------- */
function qaMatches(q){
  q = q.trim().toLowerCase(); if (!q) return [];
  const words = q.split(/\s+/);
  return (PG.lib || []).map(e => { const n = e.name.toLowerCase(), hay = n + " " + (e.muscle || "").toLowerCase() + " " + (e.equipment || "").toLowerCase();
      if (!words.every(w => hay.includes(w))) return null;
      return { e, s: n === q ? -1 : n.startsWith(q) ? 0 : n.split(/[\s-]+/).some(w => w.startsWith(words[0])) ? 1 : 2 }; })
    .filter(Boolean).sort((a, b) => a.s - b.s || a.e.name.localeCompare(b.e.name)).slice(0, 8).map(x => x.e);
}
function qaRender(si){
  const box = document.getElementById("pg-qa-list-" + PG.week + "-" + si), inp = inWk(`input[data-pg="qa"][data-s="${si}"]`); if (!box || !inp) return;
  const q = inp.value.trim(), m = qaMatches(q), exact = m.some(e => e.name.toLowerCase() === q.toLowerCase());
  const items = [...m.map(e => ({ e })), ...(q && !exact ? [{ nu: q }] : [])];
  const hi = PG.qa && PG.qa.si === si ? Math.min(PG.qa.hi, items.length - 1) : 0;
  PG.qa = { si, items, hi: Math.max(0, hi) };
  box.hidden = !items.length; inp.setAttribute("aria-expanded", String(!!items.length));
  box.innerHTML = items.map((it, i) => `<div class="pg-qa-it ${i === PG.qa.hi ? "on" : ""}" role="option" id="pg-qa-${PG.week}-${si}-${i}" aria-selected="${i === PG.qa.hi}" data-act="pg-qa-pick" data-s="${si}" data-i="${i}">${it.e
    ? `<b>${esc(it.e.name)}</b><span class="small muted">${esc([it.e.muscle, it.e.equipment, it.e.sets && it.e.reps ? it.e.sets + " × " + it.e.reps : ""].filter(Boolean).join(" · "))}</span>`
    : `<span>Add “<b>${esc(it.nu)}</b>” as a new exercise</span>`}</div>`).join("");
  if (items.length) inp.setAttribute("aria-activedescendant", `pg-qa-${PG.week}-${si}-${PG.qa.hi}`);
}
function qaAdd(si, it, superset){
  const p = P(); if (!p || !it) return;
  const s = p.weeks[PG.week].sessions[si], last = s.rows[s.rows.length - 1];
  const row = newRow(it.e); if (!it.e) row.name = it.nu.trim();
  if (!row.sets && last) row.sets = last.sets;      // no library defaults: carry the last exercise's sets x reps
  if (!row.reps && last) row.reps = last.reps;
  if(!s.rows.length&&!s.homework&&hasDay(s)){
    const dt=weekDates(p,PG.week).find(d=>d.getDay()===+s.day);
    const original=inferredBooking(p,dt,client(PG.clientId));
    if(original)original.day=+s.day;
  }
  addToBlocks(s.rows, row, superset);
  ensureInLibrary([row]);
  saveSoon(p); PG.qa = null;
  const q = inWk(`input[data-pg="qa"][data-s="${si}"]`); if (q) q.value = "";
  redraw();
  const ri = s.rows.findIndex(x => x.id === row.id);
  const next = inWk(`input[data-pg="${recording(s) ? "logline" : "row"}"][data-s="${si}"][data-r="${ri}"]${recording(s) ? "" : '[data-f="sr"]'}`);
  if (next){ next.focus(); try { next.select(); } catch (x){} }
  else { const inp = inWk(`input[data-pg="qa"][data-s="${si}"]`); if (inp) inp.focus(); }
}
function onBuilderKey(e){
  const t = e.target, k = t.getAttribute && t.getAttribute("data-pg"); if (!k) return;
  wkFrom(t);
  if (k === "qa"){
    const si = +t.getAttribute("data-s"), sess = P() && P().weeks[PG.week].sessions[si];
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && PG.qa && PG.qa.si === si && PG.qa.items.length){
      e.preventDefault(); const Q = PG.qa; Q.hi = (Q.hi + (e.key === "ArrowDown" ? 1 : -1) + Q.items.length) % Q.items.length; qaRender(si); return; }
    if (e.key === "Enter"){ e.preventDefault(); if (!t.value.trim()) return; if (!PG.qa || PG.qa.si !== si) qaRender(si);
      qaAdd(si, PG.qa.items[PG.qa.hi], e.shiftKey || !!(sess && PG.ss[sess.id])); return; }
    if (e.key === "Escape"){ const b = document.getElementById("pg-qa-list-" + PG.week + "-" + si); if (b) b.hidden = true; return; }
    return;
  }
  if (k === "logline" && e.key === "Enter"){
    e.preventDefault();
    if(e.isComposing)return;
    const all = [...t.closest('.pg-sess').querySelectorAll('input[data-pg="logline"]')], i = all.indexOf(t), next = all[i + 1];
    if (commitLine(+t.getAttribute("data-s"), +t.getAttribute("data-r"), t.value) === false){ redraw(); return; }
    if(next){
      next.focus({preventScroll:true});redraw();
      const field=document.activeElement;
      if(field?.matches('.pg-login')){
        field.setSelectionRange(field.value.length,field.value.length);
        field.scrollIntoView({block:'center'});
      }
    }else{ t.blur(); redraw(); }
    return;
  }
  // Enter moves along the row: sets, reps, weight, note, then back to the add box.
  if (k === "row" && e.key === "Enter" && t.closest(".pg-edit")){
    e.preventDefault();
    const ins = [...t.closest(".pg-edit").querySelectorAll('input[data-pg="row"]')], i = ins.indexOf(t);
    if (i < ins.length - 1){ ins[i + 1].focus(); try { ins[i + 1].select(); } catch (x){} return; }
    const si = t.getAttribute("data-s"), ri = t.getAttribute("data-r"); t.blur(); PG.editRow = null;
    setTimeout(() => { redraw(); const l = inWk(`input[data-pg="logline"][data-s="${si}"][data-r="${ri}"]`); if (l) l.focus(); }, 0);
    return;
  }
  if (k === "row" && e.key === "Enter" && t.getAttribute("data-f") !== "name"){
    e.preventDefault();
    const ins = [...t.closest("tr").querySelectorAll('input[data-pg="row"]')], i = ins.indexOf(t);
    if (i < ins.length - 1){ ins[i + 1].focus(); try { ins[i + 1].select(); } catch (x){} }
    else { const q = inWk(`input[data-pg="qa"][data-s="${t.getAttribute("data-s")}"]`); if (q) q.focus(); }
  }
}

/* ---------- recording sets inline ---------- */
const logKey = (sid, rid, n) => sid + "|" + rid + "|" + n;
function logMap(){ const m = {}; for (const l of PG.logs[PG.clientId] || []) m[logKey(l.session_id, l.row_id, l.set_no)] = l; return m; }
function setsDone(s, r){
  let n = 0, total = 0, top = null;
  for (const l of PG.logs[PG.clientId] || []) if (l.session_id === s.id && l.row_id === r.id){ total = Math.max(total, l.set_no); if (l.done){ n++; if (l.weight != null && (top == null || +l.weight > top)) top = +l.weight; } }
  return { n, total, top };
}
/* This session's top set for an exercise vs the most recent earlier day it was done: "+15 lb · +2 reps". */
function deltaFor(s, r){
  const all = PG.logs[PG.clientId] || [], key = lk(r.name); if (!key) return null;
  const mine = all.filter(l => l.session_id === s.id && l.row_id === r.id && (l.done || l.reps != null));
  if (!mine.length) return null;
  const day = String(mine[0].logged_on).slice(0, 10), by = {};
  for (const l of all){ if (l.session_id === s.id || lk(l.ex_name) !== key) continue; const d = String(l.logged_on).slice(0, 10); if (d < day) (by[d] = by[d] || []).push(l); }
  const prevDay = Object.keys(by).sort().pop(); if (!prevDay) return null;
  return liftDelta(topSet(mine), topSet(by[prevDay]));
}
const deltaBadge = d => d ? `<span class="pg-delta ${d.dir}" title="Top set vs last time">${d.dir === "up" ? "▲" : d.dir === "down" ? "▼" : "="} ${esc(d.text)}</span>` : "";
/* Most recent earlier day this client did an exercise with the same name: "70×8, 70×8, 75×6" (weight × reps). */
/* Lines typed with a note are kept on the workout (session.lines[rowId]); "Last time" shows them as typed. */
const hasWords = line => /[a-z]{2,}/i.test(String(line || "").replace(/\b(bw|bodyweight|body weight|lbs?|kgs?|reps?|sets?|of|at|secs?|seconds?)\b/gi, ""));
function typedLineOf(progId, sid, rid){
  for (const p of PG.progs || []){ if (progId && p.id !== progId) continue; for (const w of p.weeks || []) for (const x of w.sessions || []) if (x.id === sid) return (x.lines || {})[rid] || ""; }
  return "";
}
/* The most recent days (newest first) this client did a lift, any spelling of it: [{ day, text, name }]. */
function recentTimes(name, excludeSid, n = 6){
  const key = lk(name); if (!key) return [];
  const by = {};
  for (const l of PG.logs[PG.clientId] || []){ if (l.session_id === excludeSid || (!l.done && l.reps == null && l.weight == null) || lk(l.ex_name) !== key) continue; const d = String(l.logged_on).slice(0, 10); (by[d] = by[d] || []).push(l); }
  return Object.keys(by).sort().reverse().slice(0, n).map(day => {
    const ls = by[day], first = ls[0], line = typedLineOf(first.program_id, first.session_id, first.row_id);
    const text = line || ls.sort((a, b) => a.set_no - b.set_no).map(l => l.weight != null ? `${l.weight}×${l.reps ?? "?"}${secsU(l)}` : l.timed ? `${l.reps ?? "?"}s` : `${l.reps ?? "?"} bw`).join(", ");
    return { day, text, name: String(first.ex_name || "").trim() };
  });
}
function lastTime(name, excludeSid){ const t = recentTimes(name, excludeSid, 1)[0]; return t ? fmtDay(t.day) + ": " + t.text : ""; }
/* Last 6 times as a short list: date, then the sets. Shows the old spelling when it was logged under another name. */
function histList(r, times){
  const same = nameKey(r.name);
  return `<ol class="pg-hist">${times.map(t => `<li><span class="pg-hday">${esc(fmtDay(t.day))}</span><span>${esc(t.text)}${t.name && nameKey(t.name) !== same ? ` <span class="muted">(${esc(t.name)})</span>` : ""}</span></li>`).join("")}</ol>`;
}
function sessionProgress(s){
  let done = 0, total = 0, next = -1;
  (s.rows || []).forEach((r,i) => {
    if (!r.name) return;
    const d = setsDone(s,r), target = Math.max(1, setCount(r) || 0, d.n);
    done += d.n; total += target;
    if (next < 0 && (d.n < target || drafts.has(s.id + "|" + r.id))) next = i;
  });
  return {done,total,next};
}
function recordBar(s, si, typing){
  const R = recOf(s), {done,total,next} = sessionProgress(s);
  return `<div class="pg-recbar">
    <div class="pg-track"><button class="pg-person" data-act="pg-back" title="All clients">‹ ${esc(client(PG.clientId)?.name)}</button>
      <span id="pg-recstat-${esc(s.id)}" role="status">${done}/${total} sets</span>
      <button class="pg-jump" data-act="pg-jump" data-s="${si}" ${next < 0 ? "disabled" : ""}>${next < 0 ? "✓ Done" : "Next set ↓"}</button>
      </div>
    ${typing?"":`<label class="small"><input type="date" aria-label="Workout date" class="pg-in" data-pg="recdate" data-s="${si}" value="${esc(R.date)}"></label>
    ${micButton(si, s)}`}${saveButton(s, si)}</div>${voiceCard(s)}`;
}
/* A real Save button: every set is already saved as you go, but this sends the whole workout again and says so. */
function saveButton(s, si){
  const at = (PG.savedAt || {})[s.id], busy = PG.saving === s.id;
  const t = at ? new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  return `<button class="btn sm ${at && !busy ? "pg-saved" : "primary"} pg-savebtn" data-act="pg-savewk" data-s="${si}" ${busy ? "disabled" : ""} title="${at && !busy ? "Saved " + esc(t) : "Save every set in this workout"}">${busy ? "Saving…" : at ? `✓ Saved<span class="pg-save-time">${esc(t)}</span>` : "Save"}</button>`;
}
/* ---------- voice logging ---------- */
function micButton(si, s){
  if (!VOICE || !VOICE.supported()) return "";
  const mine = PG.rec && PG.rec.sid === s.id, st = mine ? VOICE.state : "idle", on = st === "listening";
  if (!mine && VOICE.state !== "idle") return `<button class="btn sm pg-mic" disabled>🎙 Say it</button>`;
  const label = on ? "Stop · log it" : st === "thinking" ? "Reading…" : "Say it";
  return `<button class="btn sm pg-mic ${on ? "on" : ""}" data-act="pg-mic" data-s="${si}" aria-pressed="${on}" ${st === "thinking" ? "disabled" : ""} title="Tap, say what they did (“goblet squat ten at thirty-five”), tap again">🎙 ${label}</button>${mine && VOICE.error ? `<span class="small" role="status" style="color:var(--neg,#c0392b)">${esc(VOICE.error)}</span>` : ""}`;
}
function voiceCard(s){
  const R = PG.vres; if (!R || R.sid !== s.id) return "";
  const names = Object.fromEntries((s.rows || []).map(r => [r.id, r.name]));
  const items = R.sets.map((x, i) => `<li><span><b>${esc(names[x.row_id] || "?")}</b> · set ${x.set_no} · ${x.reps ?? "?"} reps${x.weight != null ? " × " + x.weight : " · bodyweight"}</span><button class="btn sm ghost" data-act="pg-voice-drop" data-i="${i}" aria-label="Leave out ${esc(names[x.row_id] || "this set")} set ${x.set_no}">✕</button></li>`).join("");
  return `<div class="pg-voice" role="region" aria-label="Heard">${R.transcript ? `<div class="small"><q>${esc(R.transcript)}</q></div>` : ""}
    ${items ? `<ul>${items}</ul>` : `<p class="small muted">Nothing to log from that.</p>`}${R.note ? `<p class="small muted">${esc(R.note)}</p>` : ""}
    <div class="actions"><button class="btn sm" data-act="pg-voice-x">Discard</button>${items ? `<button class="btn sm primary" data-act="pg-voice-save">Save ${R.sets.length} set${R.sets.length === 1 ? "" : "s"}</button>` : ""}</div></div>`;
}
/* One line per exercise while recording, weight x reps: "215x5 215x5 225x4" (or "3x5@215", "8 8 6"). Enter saves and moves on. */
const planOf = r => ({ weightFirst:true, weight: r.weight, reps: k => repsFor(r, k), timed: timedPlan(r) });
const secsU = l => l && l.timed ? "s" : "";
/* The plan in words, so it can't be mistaken for the weight x reps you type: "4 sets of 5 @ 215". */
const planText = r => { const sets = String(r.sets || "").trim(), reps = String(r.reps || "").replace(/^\s*[x×]\s*/i, "").trim();
  const sr = sets && reps ? `${sets} sets of ${reps}` : reps ? reps + " reps" : sets ? sets + " sets" : ""; return sr ? sr + (r.weight ? " @ " + r.weight : "") : ""; };
/* The plan written the way you'd type it: "4x5@215", "3x8". */
function planLine(r){
  const n = setCount(r) || 0, w = num(r.weight); if (!n) return "";
  const t = timedPlan(r), sets = Array.from({ length: n }, (_, k) => ({ reps: repsFor(r, k), weight: w, timed: t }));
  if (sets.some(x => x.reps == null)) return "";
  return w == null && !t ? sets.map(x => x.reps).join(" ") : fmtSetLog(sets);
}
function loggedSets(s, r){
  return (PG.logs[PG.clientId] || []).filter(l => l.session_id === s.id && l.row_id === r.id && l.done).sort((a, b) => a.set_no - b.set_no).map(l => ({ reps: l.reps == null ? null : +l.reps, weight: l.weight == null ? null : +l.weight, ...(l.timed ? { timed: true } : {}) }));
}
function typedPreview(value,r){
  if(!value.trim())return "";
  if(/[x×*@]\s*$/i.test(value))return "Finish this set to save it.";
  const list=parseSetLog(value,planOf(r));
  if(!list.length)return "Try 215x3 or 30s.";
  const last=list.at(-1), unit=last.timed?"sec":last.reps===1?"rep":"reps";
  return list.length+" set"+(list.length===1?"":"s")+" · "+(list.length>1?"Last set ":"")+(last.weight!=null?last.weight+" lb × ":last.timed?"":"BW × ")+last.reps+" "+unit;
}
function recordRows(p, s, si, r, ri){
  const times = recentTimes(r.name, s.id), last = times[0] ? fmtDay(times[0].day) + ": " + times[0].text : "", open = PG.histRow === r.id;
  const have = loggedSets(s, r), plan = planText(r), typed = planLine(r);
  const invalid = drafts.has(s.id + "|" + r.id);
  const ed = PG.editRow === r.id;
  const head = `<button class="pg-logname" data-act="pg-edrow" data-s="${si}" data-r="${ri}" aria-expanded="${ed}" title="Edit this exercise"><span class="gchip">${esc(r.group || "·")}</span><b>${esc(r.name)}</b><span class="small muted">${esc(plan || "no sets written")}</span><span class="pg-pen" aria-hidden="true">✎</span></button>`;
  const f = (k, ph, extra = "") => `<label><span class="small muted">${ph}</span><input class="pg-in" data-pg="row" data-s="${si}" data-r="${ri}" data-f="${k}" value="${esc(k === "sr" ? fmtSetsReps(r) : r[k])}" placeholder="${k === "sr" ? "3x8" : ""}" ${extra}></label>`;
  const editor = ed ? `<div class="pg-edit">${f("name", "Exercise", `list="pg-exlist"`)}${f("sr", "Sets × reps", `inputmode="text"`)}${f("weight", "Weight")}${f("note", "Note")}
      <div class="pg-edit-acts"><button class="btn sm ghost" data-act="pg-delrow" data-s="${si}" data-r="${ri}">Remove</button><button class="btn sm primary" data-act="pg-edrow-done">Done</button></div></div>` : "";
  const grip = p.shared ? "" : `<button class="pg-grip pg-rgrip" data-drag="row" data-s="${si}" data-r="${ri}" title="Drag to move this exercise" aria-label="Move ${esc(r.name || "exercise")}. Drag, or use arrow keys">⠿</button>`;
  const pop = times.length > 1 && !open && !ed ? `<div class="pg-hpop" aria-hidden="true"><div class="small muted">Last ${times.length} times</div>${histList(r, times)}</div>` : "";
  const above=s.rows[ri-1];
  const linked=above && letterOf(above.group)===letterOf(r.group);
  const join=above?.name && !p.shared && !p.imported && p.status!=="archived"
    ? `<div class="pg-join"><button type="button" id="pg-join-${esc(s.id)}-${ri}" data-act="pg-link" data-s="${si}" data-r="${ri}"
        aria-label="${linked?"Unlink":"Superset"} ${esc(above.name)} and ${esc(r.name)}"
        class="${linked?"linked":""}">${LINK_SVG}${linked?"Unlink":"Superset"}</button></div>` : "";
  return `<tr class="pg-recrow ${grpClass(r.group)}"><td colspan="2"></td><td colspan="6">${join}<div class="pg-rhead">${grip}${head}${pop}</div>${editor}<div class="pg-logline">
      <input class="pg-in pg-login ${have.length ? "on" : ""}" aria-invalid="${invalid}" data-pg="logline" data-s="${si}" data-r="${ri}" value="${esc(shownLine(s, r, have))}" placeholder="${esc(!have.length && recOf(s).date < today() && sessLogged(s) ? "not logged" : typed || (timedPlan(r) ? "30s" : "135x8 145x6"))}" aria-label="${esc(r.name)} sets done, weight x reps, e.g. 215x5 215x5 225x4" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next">
      ${have.length ? `<span class="pg-logok" aria-label="${have.length} sets logged">✓ ${have.length}</span>${deltaBadge(deltaFor(s, r))}` : typed && !invalid ? `<button class="btn sm" data-act="pg-asplanned" data-s="${si}" data-r="${ri}" title="Log every set as written: ${esc(plan)}">As planned</button>` : ""}
    </div><div class="pg-typed-preview small" role="status"></div>${invalid ? '<div class="pg-invalid small" role="alert">Entry not saved. Try 135x8 or 30s.</div>' : ""}${times.length > 1
      ? `<button class="small muted pg-logprev pg-lastbtn" data-act="pg-hist" data-rid="${esc(r.id)}" aria-expanded="${open}" title="${open ? "Hide" : "Show"} the last ${times.length} times"><span id="pg-lp-${esc(r.id)}">${last ? "Last time " + esc(last) : ""}</span><span class="pg-hmore">${open ? "▴ hide" : `${times.length} times ▾`}</span></button>${open ? histList(r, times.slice(1)) : ""}`
      : `<div class="small muted pg-logprev" id="pg-lp-${esc(r.id)}">${last ? "Last time " + esc(last) : ""}</div>`}</td></tr>`;
}
const sessLogged = s => (PG.logs[PG.clientId] || []).some(l => l.session_id === s.id && l.done);
/* Show the line as it was typed ("3x8@44", "44x8 44x8 44x8") while it still matches what's saved; otherwise the saved sets. */
const typedLines = {};
// Keep unrecognized text editable without replacing previously saved sets.
const drafts = new Map();
const logRevision = new WeakMap();
function shownLine(s, r, have){
  if (drafts.has(s.id + "|" + r.id)) return drafts.get(s.id + "|" + r.id);
  const t = typedLines[s.id + "|" + r.id] ?? (s.lines && s.lines[r.id]), same = t != null && JSON.stringify(parseSetLog(t, planOf(r)).map(x => [x.reps, x.weight, !!x.timed])) === JSON.stringify(have.map(x => [x.reps, x.weight, !!x.timed]));
  return same ? t : fmtSetLog(have);
}
/* Save a typed line: sets 1..n done with what was typed; anything logged past n is cleared. */
function commitLine(si, ri, value){
  const p = P(); if (!p) return;
  const s = p.weeks[PG.week].sessions[si], r = s && s.rows[ri]; if (!r) return;
  const list = parseSetLog(value, planOf(r)), line = String(value || "").trim(); const key = s.id + "|" + r.id;
  if (line && (!list.length || /\d\s*[x×*@]\s*$/i.test(line) || list.some(x => !Number.isFinite(x.reps) || (x.weight != null && !Number.isFinite(x.weight))))){ drafts.set(key, value); return false; }
  drafts.delete(key);
  typedLines[key] = line;
  logRevision.set(s, (logRevision.get(s) || 0) + 1);
  if (PG.savedAt) delete PG.savedAt[s.id];
  // A line with a note in it ("35x6 clean set. 35x5 added pause") is kept as typed, so the note stays.
  const hasNote = hasWords(line);
  if (hasNote ? (s.lines || {})[r.id] !== line : s.lines && r.id in s.lines){ if (hasNote) (s.lines = s.lines || {})[r.id] = line; else delete s.lines[r.id]; saveSoon(p); }
  const before = loggedSets(s, r), same = JSON.stringify(before) === JSON.stringify(list);
  if (same) return;
  const old = (PG.logs[PG.clientId] || []).filter(l => l.session_id === s.id && l.row_id === r.id).reduce((m, l) => Math.max(m, l.set_no), 0);
  list.forEach((x, k) => putSet(si, ri, k + 1, { reps: x.reps, weight: x.weight, timed: !!x.timed, done: true }, true));
  for (let k = list.length + 1; k <= old; k++) putSet(si, ri, k, { reps: null, weight: null, timed: false, done: false }, true);
  recOf(s).extra[r.id] = Math.max(list.length, setCount(r));
}
const setTimers = {};
/* Update one set locally and save it a moment later (typing doesn't fire a save per keystroke). */
function putSet(si, ri, no, patch, now){
  const p = P(), s = p.weeks[PG.week].sessions[si], r = s.rows[ri], list = PG.logs[PG.clientId] || (PG.logs[PG.clientId] = []);
  let l = list.find(x => x.session_id === s.id && x.row_id === r.id && x.set_no === no);
  const R = recOf(s); PG.rec = R; R.lastRow = r.id;
  if (!l){ l = { program_id: p.id, session_id: s.id, row_id: r.id, set_no: no, client_id: p.clientId, ex_name: r.name, reps: null, weight: null, done: false, logged_on: R.date, source: "trainer" }; list.push(l); }
  Object.assign(l, patch, { ex_name: r.name, logged_on: R.date });
  const k = logKey(s.id, r.id, no); clearTimeout(setTimers[k]);
  const save = () => { const { source, updated_at, user_id, ...row } = l; C.A.programs.saveLogs([row], p.shared ? p.ownerId : undefined).then(() => { const el = document.getElementById("pg-recstat-" + s.id); if (el) el.textContent = el.textContent.replace(/ · .*$/, " · saved"); }).catch(() => C.toast("Couldn't save that set. Check your connection.")); };
  if (now) save(); else setTimers[k] = setTimeout(save, 600);
}

/* ---------- progress: measurements, body fat, lifts, log history ---------- */
/* Under the lift chart: every spelling counted in it (✕ takes one out) and a picker to fold in another name. */
function liftNamesLine(logs){
  const G = liftGroups(logs, merges()), g = Object.values(G).find(e => e.name === PG.lift); if (!g) return "";
  const mine = g.order;
  const others = Object.values(G).filter(e => e !== g).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="pg-lnames small"><span class="muted">${mine.length > 1 ? "Counted together:" : "Name:"}</span>
    ${mine.map(n => `<span class="pg-lname">${esc(n)}${mine.length > 1 ? `<button class="pg-lname-x" data-act="pg-lsplit" data-n="${esc(n)}" title="Count “${esc(n)}” on its own" aria-label="Take ${esc(n)} out">✕</button>` : ""}</span>`).join("")}
    ${others.length ? `<select class="pg-in pg-lname-add" data-pg="lmerge" aria-label="Count another name as this lift"><option value="">+ Same lift as…</option>${others.map(e => `<option value="${esc(e.key)}">${esc(e.name)}${Object.keys(e.names).length > 1 ? ` (${Object.keys(e.names).length} names)` : ""}</option>`).join("")}</select>` : ""}</div>`;
}
function saveMerges(next, msg){ C.saveProfile({ liftMerges: next }).then(() => msg && C.toast(msg)).catch(() => {}); if (C.S.prof) C.S.prof.liftMerges = next; redraw(); }
function renderProgress(c){
  const meas = PG.meas[c.id], logs = PG.logs[c.id];
  if (!meas || !logs) return `<div class="card"><div class="empty">Loading…</div></div>`;
  if (c.shared){ const H = liftHistory(logs, merges()), names = Object.keys(H); if (!PG.lift || !H[PG.lift]) PG.lift = names[0] || "";
    return `<section class="card"><div class="card-h"><h2>Lifts over time</h2>${names.length ? `<select class="pg-in" data-pg="lift" aria-label="Exercise">${names.map(n => `<option ${n === PG.lift ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>` : ""}</div>${names.length ? lineChart((H[PG.lift] || []).map(x => ({ date: x.date, value: x.weight }))) : `<div class="empty">Nothing logged yet.</div>`}<p class="small muted">Bodyweight and body fat stay with ${esc(c.ownerName || "the trainer who shared this")}.</p></section>`; }
  const sex = c.sex || "", by = c.birthYear || "";
  const rows = meas.slice().sort((a, b) => String(a.taken_on).localeCompare(String(b.taken_on)));
  const bfOf = m => m.body_fat != null ? Number(m.body_fat) : bodyFat4(m, sex, ageOn(by, m.taken_on));
  const wPts = rows.filter(m => num(m.weight) != null).map(m => ({ date: String(m.taken_on).slice(0, 10), value: Number(m.weight), label: m.source === "client" ? "logged by client" : "" }));
  const bPts = rows.map(m => ({ date: String(m.taken_on).slice(0, 10), value: bfOf(m) })).filter(p => p.value != null);
  const H = liftHistory(logs, merges()), names = Object.keys(H).sort((a, b) => H[b].length - H[a].length || a.localeCompare(b));
  if (!PG.lift || !H[PG.lift]) PG.lift = names[0] || "";
  const lift = H[PG.lift] || [];
  const prev = bfOf({ triceps: valIn("pg-m-tri"), abdomen: valIn("pg-m-abd"), suprailiac: valIn("pg-m-sup"), thigh: valIn("pg-m-thi"), taken_on: today() });
  const byDay = {};
  for (const l of logs){ const k = String(l.logged_on).slice(0, 10) + "|" + l.session_id; const e = byDay[k] || (byDay[k] = { day: String(l.logged_on).slice(0, 10), session: l.session_id, sets: 0, done: 0, client: false, ex: new Set() }); e.sets++; if (l.done) e.done++; if (l.source === "client") e.client = true; e.ex.add(l.ex_name); }
  const sessName = sid => { for (const p of PG.progs || []) for (const w of p.weeks || []) for (const s of w.sessions || []) if (s.id === sid) return (w.label ? w.label + " · " : "") + s.name; return "Session"; };
  const hist = Object.values(byDay).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 15);
  const SL = standardLiftHistory(logs);
  const fmtTop = x => x ? (x.weight != null ? `${x.weight}` : "bw") + (x.reps != null ? ` × ${x.reps}${secsU(x)}` : "") : "–";
  const liftCards = STANDARD_LIFTS.map(L => { const h = SL[L.key], last = h[h.length - 1], prevS = h[h.length - 2];
    const best = h.reduce((b, x) => !b || x.weight > b.weight || (x.weight === b.weight && (x.reps || 0) >= (b.reps || 0)) ? x : b, null), d = liftDelta(last, prevS);
    return `<section class="card pg-liftcard"><div class="card-h"><h2>${L.label}</h2>${last ? `<span class="small muted">${fmtDay(last.date)}</span>` : ""}</div>
      ${last ? `<div class="pg-liftnum"><b>${fmtTop(last)}</b>${d ? `<span class="pg-delta ${d.dir}">${esc(d.text)}</span>` : ""}</div>
        <div class="small muted">Best ${fmtTop(best)}${best && best.date !== last.date ? " · " + fmtDay(best.date) : ""} · ${h.length} session${h.length === 1 ? "" : "s"}</div>
        ${h.length > 1 ? lineChart(h.map(x => ({ date: x.date, value: x.weight, label: x.reps ? x.reps + " reps" : "" })), { height: 110 }) : ""}`
      : `<div class="empty small">No ${L.label.toLowerCase()} logged yet.</div>`}</section>`; }).join("");
  const runs = allRuns(c.runs, runRowsOf(PG.cw[c.id])).length || runRowsOf(PG.cw[c.id]).length;
  return `${runs ? runCard(c) : ""}<div class="pg-lifts">${liftCards}</div><div class="grid2">
    <section class="card"><div class="card-h"><h2>Bodyweight</h2><span class="small muted">${wPts.length ? `latest ${wPts[wPts.length - 1].value}` : ""}</span></div>${lineChart(wPts, { unit: "" })}</section>
    <section class="card"><div class="card-h"><h2>Body fat (4-site)</h2><span class="small muted">${bPts.length ? `latest ${bPts[bPts.length - 1].value}%` : ""}</span></div>${lineChart(bPts, { unit: "%" })}
      ${!sex || !by ? `<p class="small muted">Add ${esc(c.name.split(" ")[0])}'s sex and birth year below so body fat can be calculated.</p>` : ""}</section>
  </div>
  <section class="card"><div class="card-h"><h2>Add a measurement</h2><span class="small muted">Jackson-Pollock 4-site, skinfolds in mm</span></div>
    <div class="pg-grid">
      <div class="field"><label for="pg-m-date">Date</label><input id="pg-m-date" type="date" value="${today()}"></div>
      <div class="field"><label for="pg-m-w">Weight</label><input id="pg-m-w" type="number" step="0.1" inputmode="decimal"></div>
      <div class="field"><label for="pg-m-tri">Triceps</label><input id="pg-m-tri" type="number" step="0.5" inputmode="decimal" data-pg="calc"></div>
      <div class="field"><label for="pg-m-abd">Abdomen (navel)</label><input id="pg-m-abd" type="number" step="0.5" inputmode="decimal" data-pg="calc"></div>
      <div class="field"><label for="pg-m-sup">Suprailiac</label><input id="pg-m-sup" type="number" step="0.5" inputmode="decimal" data-pg="calc"></div>
      <div class="field"><label for="pg-m-thi">Thigh</label><input id="pg-m-thi" type="number" step="0.5" inputmode="decimal" data-pg="calc"></div>
      <div class="field"><label for="pg-sex">Sex</label><select id="pg-sex" data-pg="who"><option value="">–</option><option value="female" ${sex === "female" ? "selected" : ""}>Female</option><option value="male" ${sex === "male" ? "selected" : ""}>Male</option></select></div>
      <div class="field"><label for="pg-by">Birth year</label><input id="pg-by" type="number" min="1920" max="2020" value="${esc(by)}" data-pg="who"></div>
    </div>
    <div class="pg-row"><button class="btn primary" data-act="pg-addmeas">Save measurement</button><span class="small" id="pg-bf">${prev != null ? `Body fat ≈ <b>${prev}%</b>` : "Body fat appears when all four sites, sex and birth year are filled in."}</span></div>
  </section>
  <section class="card"><div class="card-h"><h2>Lifts over time</h2>${names.length ? `<select class="pg-in" data-pg="lift" aria-label="Exercise">${names.map(n => `<option ${n === PG.lift ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>` : ""}</div>
    ${names.length ? lineChart(lift.map(x => ({ date: x.date, value: x.weight, label: x.reps ? x.reps + " reps" : "" })), { unit: "", decimals: 1 }) + `<p class="small muted">Heaviest logged set each day.</p>` + liftNamesLine(logs) : `<div class="empty">Logged weights show up here. Use “Log” on a session, or have ${esc(c.name.split(" ")[0])} log homework from their link.</div>`}
    ${names.length > 1 ? `<div class="tablewrap"><table><thead><tr><th>Exercise</th><th class="num">First</th><th class="num">Latest</th><th class="num">Best</th><th>Last logged</th></tr></thead><tbody>${names.slice(0, 12).map(n => { const h = H[n], best = Math.max(...h.map(x => x.weight)); return `<tr><td>${esc(n)}</td><td class="num">${h[0].weight}</td><td class="num">${h[h.length - 1].weight}</td><td class="num" style="font-weight:600">${best}</td><td class="small">${fmtDay(h[h.length - 1].date)}</td></tr>`; }).join("")}</tbody></table></div>` : ""}
  </section>
  <div class="grid2">
    <section class="card"><h2>Measurements</h2>${rows.length ? `<div class="tablewrap"><table><thead><tr><th>Date</th><th class="num">Weight</th><th class="num">Sum (mm)</th><th class="num">Body fat</th><th></th></tr></thead><tbody>
      ${rows.slice().reverse().map(m => { const S4 = [m.triceps, m.abdomen, m.suprailiac, m.thigh].map(num); const sum = S4.every(x => x != null) ? S4.reduce((a, b) => a + b, 0) : null; const bf = bfOf(m);
        return `<tr><td>${fmtDay(m.taken_on)}${m.source === "client" ? ` <span class="tag">client</span>` : ""}</td><td class="num">${m.weight ?? "–"}</td><td class="num">${sum ?? "–"}</td><td class="num">${bf != null ? bf + "%" : "–"}</td><td><button class="btn sm ghost" data-act="pg-delmeas" data-id="${esc(m.id)}" aria-label="Delete">✕</button></td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">No measurements yet.</div>`}</section>
    <section class="card"><h2>Recent logs</h2>${hist.length ? `<div class="list">${hist.map(h => `<div><span><b>${fmtDay(h.day)}</b> · ${esc(sessName(h.session))}${h.client ? ` <span class="tag">client</span>` : ""}</span><span class="small muted">${h.done}/${h.sets} sets</span></div>`).join("")}</div>` : `<div class="empty">Nothing logged yet.</div>`}</section>
  </div>${runs ? "" : runCard(c)}`;
}
/* ---------- running: Garmin run summaries, chart, AI feedback ---------- */
const RUN_METRICS = [["bpm", "Beats per mile"], ["pace", "Pace"], ["hr", "Heart rate"], ["miles", "Miles"]];
const runLabel = (r, i) => r.date ? fmtDay(r.date) : "Run " + (i + 1);
const dayLbl = d => new Date(d + "T12:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const runPlanTxt = x => `${x.miles ? esc(String(x.miles)) + " mi" : ""}${x.pace ? ` @ ${esc(x.pace)}` : ""}${x.hr ? `, HR ${esc(x.hr)}` : ""}`;
function runCard(c){
  const rows = runRowsOf(PG.cw[c.id]), runs = allRuns(c.runs, rows), first = esc(c.name.split(" ")[0]), ai = !!C.A.programs.ai && !c.shared, canPlan = !!C.A.programs.saveClientWorkout && !c.shared;
  const soon = rows.filter(r => !r.done && r.on >= isoOf(Date.now() - 3 * 864e5));
  const upcoming = soon.length ? `<div class="pg-runplan"><b>On ${first}'s calendar</b><div class="list">${soon.map(r => `<div><span><b>${esc(dayLbl(r.on))}</b> · ${esc(r.label || "Run")} <span class="small muted">${runPlanTxt(r)}${r.by === "client" ? " · added by " + first : ""}</span></span><span>${r.on <= today() ? `<button class="btn sm" data-act="pg-run-logrow" data-id="${esc(r.id)}">✓ Log</button>` : ""}<button class="btn sm ghost" data-act="pg-run-unplan" data-id="${esc(r.id)}" aria-label="Take off the calendar">✕</button></span></div>`).join("")}</div></div>` : "";
  const buttons = `<label class="btn sm ${runs.length ? "" : "primary"}">📷 Add from screenshots<input type="file" accept="image/*" multiple data-pg="runfile" hidden></label><button class="btn sm" data-act="pg-run-type">+ Type a run</button>${canPlan ? `<button class="btn sm" data-act="pg-run-plan">📅 Schedule a run</button>` : ""}${ai && runs.length ? `<button class="btn sm primary" data-act="pg-run-coach">✦ Feedback &amp; next runs</button>` : ""}`;
  if (!runs.length) return `<section class="card"><div class="card-h"><h2>Running</h2></div><p class="small muted">Track ${first}'s runs. Add screenshots of the Garmin run summary and the numbers are read for you, or put runs on ${first}'s calendar.</p>${upcoming}<div class="pg-row">${buttons}</div></section>`;
  const m = PG.runMetric || "bpm", last = runs[runs.length - 1], prev = runs[runs.length - 2];
  const val = r => m === "bpm" ? beatsPerMile(r) : m === "pace" ? r.paceSec : m === "hr" ? r.hr : r.miles;
  const pts = runs.map((r, i) => ({ value: val(r), xl: r.date ? r.date.slice(5).replace("-", "/").replace(/^0/, "") : "#" + (i + 1), tip: runLabel(r, i) })).filter(p => p.value != null);
  const opt = m === "pace" ? { fmtV: fmtPace, unit: "/mi" } : m === "miles" ? { unit: " mi", decimals: 2 } : { unit: m === "hr" ? " bpm" : "", decimals: 0 };
  const help = { bpm: "Heart rate × minutes per mile. Going down means she runs a mile on fewer heartbeats: fitter.", pace: "Average minutes per mile. Lower is faster.", hr: "Average heart rate for the run.", miles: "Distance of each run." }[m];
  const b1 = beatsPerMile(last), b0 = beatsPerMile(prev);
  const plan = upcoming;
  const list = (PG.runAll ? runs : runs.slice(-6)).map(r => ({ r, i: runs.indexOf(r) })).reverse();
  return `<section class="card pg-run"><div class="card-h"><h2>Running</h2><span class="small muted">${runs.length} run${runs.length === 1 ? "" : "s"}</span></div>
    <div class="pg-runlast"><span class="small muted">Latest${last.date ? " · " + fmtDay(last.date) : ""}</span><b>${last.miles} mi · ${fmtPace(last.paceSec)}/mi${last.hr ? ` · ${last.hr} bpm` : ""}</b>${b1 ? `<span class="small">${b1} beats/mile${b0 ? ` <span class="pg-delta ${b1 <= b0 ? "up" : "down"}">${b1 <= b0 ? "▼" : "▲"} ${Math.abs(b1 - b0)} vs last run</span>` : ""}</span>` : ""}</div>
    <div class="seg pg-runseg" role="group" aria-label="Chart">${RUN_METRICS.map(([k, l]) => `<button data-act="pg-run-metric" data-k="${k}" aria-pressed="${m === k}">${l}</button>`).join("")}</div>
    ${pts.length ? lineChart(pts, { seq: true, height: 160, ...opt }) : `<div class="lc-empty">Add heart rate to see this.</div>`}
    <p class="small muted">${help}</p>
    ${plan}
    <div class="pg-row">${buttons}</div>
    <details class="pg-runlist" ${PG.runAll ? "open" : ""}><summary class="small muted">All runs</summary><div class="tablewrap"><table><thead><tr><th>Run</th><th class="num">Miles</th><th class="num">Pace</th><th class="num">HR</th><th class="num">Beats/mi</th><th></th></tr></thead><tbody>
      ${list.map(({ r, i }) => `<tr><td>${esc(runLabel(r, i))}${r.source === "client" ? ` <span class="tag">${first}</span>` : ""}</td><td class="num">${r.miles}</td><td class="num">${fmtPace(r.paceSec)}</td><td class="num">${r.hr ?? "–"}</td><td class="num">${beatsPerMile(r) ?? "–"}</td><td><button class="btn sm ghost" data-act="pg-run-del" data-id="${esc(r.id)}" data-row="${r.row ? 1 : ""}" aria-label="Delete run">✕</button></td></tr>`).join("")}</tbody></table></div>
      ${runs.length > 6 && !PG.runAll ? `<button class="btn sm ghost" data-act="pg-run-all">Show all ${runs.length}</button>` : ""}</details>
  </section>`;
}
// Shrink a photo to a small JPEG so several fit in one request.
function shrinkImage(file, max = 1100){
  return new Promise((ok, bad) => { const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement("canvas"); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); ok({ media_type: "image/jpeg", data: cv.toDataURL("image/jpeg", 0.82).split(",")[1] }); };
    img.onerror = () => { URL.revokeObjectURL(url); bad(new Error("Couldn't open that image")); }; img.src = url; });
}
const isoOf = t => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
function runSheet(){
  const R = PG.runAdd; if (!R) return;
  if (R.busy) return sheet("Add runs", `<div class="empty"><b>Reading ${R.n} screenshot${R.n === 1 ? "" : "s"}…</b><span>Pulling out distance, pace and heart rate.</span></div>`);
  sheet(R.rows.length > 1 ? `Add ${R.rows.length} runs` : "Add a run", `${R.error ? `<div class="banner err"><span>${esc(R.error)}</span></div>` : ""}
    <p class="small muted">Check the numbers, then save. Leave the date blank if you don't know it.</p>
    ${R.rows.map((r, i) => `<div class="pg-runedit" data-ri="${i}">
      <div class="field"><label>Date</label><input type="date" data-run="${i}" data-f="date" value="${esc(r.date || "")}"></div>
      <div class="field"><label>Miles</label><input inputmode="decimal" data-run="${i}" data-f="miles" value="${esc(r.miles ?? "")}"></div>
      <div class="field"><label>Pace /mi</label><input data-run="${i}" data-f="pace" placeholder="13:23" value="${esc(r.pace ?? "")}"></div>
      <div class="field"><label>Avg HR</label><input inputmode="numeric" data-run="${i}" data-f="hr" value="${esc(r.hr ?? "")}"></div>
      <button class="btn sm ghost" data-act="pg-run-rmrow" data-i="${i}" aria-label="Remove">✕</button></div>`).join("")}
    <div class="actions"><button class="btn primary" data-act="pg-run-save">Save ${R.rows.length > 1 ? R.rows.length + " runs" : "run"}</button><button class="btn ghost" data-act="close">Cancel</button></div>`);
}
async function runFiles(files){
  const list = [...files].slice(0, 10); if (!list.length) return;
  PG.runAdd = { busy: true, n: list.length, rows: [] }; runSheet();
  try {
    const images = []; for (const f of list) images.push(await shrinkImage(f));
    const r = await C.A.programs.ai({ action: "readrun", images });
    // One run per screenshot: date it by the photo. Several runs in one screenshot (a gallery grid): leave the date for you to fill.
    const per = {}; for (const x of r.result.runs || []) per[x.image || 1] = (per[x.image || 1] || 0) + 1;
    const rows = (r.result.runs || []).map(x => { const f = list[(x.image || 1) - 1]; return { date: x.date || (f && per[x.image || 1] === 1 ? isoOf(f.lastModified) : ""), miles: x.miles, pace: x.pace, hr: x.hr || "", note: x.note || "", source: "screenshot" }; });
    PG.runAdd = { rows: rows.length ? rows : [{ date: today() }], error: rows.length ? "" : "Couldn't find a run in that screenshot. Type it in instead." };
  } catch (e){ PG.runAdd = { rows: [{ date: today() }], error: e.code === "ai_not_setup" ? "Reading screenshots needs the AI assistant switched on. Type the run in for now." : (e.message || "Couldn't read that screenshot.") + " Type it in instead." }; }
  if (PG.runAdd) runSheet();
}
function runPlanSheet(){
  const c = client(PG.clientId), first = esc(c.name.split(" ")[0]), X = PG.runPlanAdd || {};
  sheet("Schedule a run", `<p class="small muted">It shows on ${first}'s calendar in their app, and they can log it when it's done.</p><div class="form">
    <div class="field"><label for="rp-date">Day</label><input id="rp-date" type="date" value="${esc(X.date || isoOf(Date.now() + 864e5))}"></div>
    <div class="field"><label for="rp-label">Run</label><input id="rp-label" list="rp-kinds" value="${esc(X.label || "Easy run")}"></div>
    <div class="field"><label for="rp-miles">Miles</label><input id="rp-miles" inputmode="decimal" value="${esc(X.miles || "")}"></div>
    <div class="field"><label for="rp-pace">Pace /mi</label><input id="rp-pace" placeholder="e.g. 13:00-13:30" value="${esc(X.pace || "")}"></div>
    <div class="field"><label for="rp-hr">Heart rate</label><input id="rp-hr" placeholder="e.g. under 140" value="${esc(X.hr || "")}"></div>
    <div class="field full"><label for="rp-note">Note</label><input id="rp-note" placeholder="e.g. walk breaks are fine" value="${esc(X.note || "")}"></div></div>
    <datalist id="rp-kinds">${["Easy run", "Long run", "Intervals", "Tempo run", "Run/walk", "Recovery jog"].map(k => `<option value="${k}">`).join("")}</datalist>
    <div class="actions"><button class="btn primary" data-act="pg-run-plansave">Put on ${first}'s calendar</button><button class="btn ghost" data-act="close">Cancel</button></div>`);
}
function runCoachSheet(){
  const X = PG.runCoach, c = client(PG.clientId), first = esc(c.name.split(" ")[0]); if (!X) return;
  if (X.step === "loading") return sheet("✦ Running feedback", `<div class="empty"><b>Thinking…</b><span>Reading ${first}'s runs and your notes.</span></div>`);
  if (X.step === "error") return sheet("✦ Running feedback", `<div class="banner err"><span>${esc(X.error)}</span></div><div class="actions"><button class="btn" data-act="pg-run-coach">Try again</button></div>`);
  const R = X.result, li = a => (a || []).map(x => `<li>${esc(x)}</li>`).join("");
  sheet("✦ Running feedback", `<p>${esc(R.summary)}</p>
    ${(R.flags || []).length ? `<div class="ai-flags"><h3>⚠ Check</h3>${R.flags.map(x => `<div><b>${esc(x.exercise)}</b>: ${esc(x.concern)}${x.alternative ? ` <span class="muted">Try: ${esc(x.alternative)}</span>` : ""}</div>`).join("")}</div>` : ""}
    ${(R.wentWell || []).length ? `<h3>Going well</h3><ul class="ai-list">${li(R.wentWell)}</ul>` : ""}
    ${(R.adjust || []).length ? `<h3>To adjust</h3><ul class="ai-list">${li(R.adjust)}</ul>` : ""}
    <h3>Next runs</h3><div class="pg-nextruns">${(R.nextRuns || []).map((x, i) => `<div class="pg-nextrun"><div><b>${esc(x.label)}</b>: ${runPlanTxt(x)}${x.note ? `<div class="small muted">${esc(x.note)}</div>` : ""}</div>${C.A.programs.saveClientWorkout ? `<input type="date" id="pg-nr-${i}" aria-label="Day for ${esc(x.label)}" value="${isoOf(Date.now() + (1 + i * 2) * 864e5)}">` : ""}</div>`).join("")}</div>
    <div class="field"><label for="pg-run-goal">${first}'s running goal (optional)</label><input id="pg-run-goal" placeholder="e.g. run a 5K without walking by March" value="${esc(c.runGoal || "")}"></div>
    <div class="actions"><button class="btn primary" data-act="pg-run-keep">${C.A.programs.saveClientWorkout ? "Put on " + first + "'s calendar" : "Save next runs"}</button><button class="btn" data-act="pg-run-coach">Run again</button><button class="btn ghost" data-act="close">Close</button></div>`);
}
async function runAct(act, el){
  const c = client(PG.clientId); if (!c) return;
  const save = (patch, msg) => { const nc = { ...c, ...patch }; Object.assign(c, patch); redraw(); return C.saveClient(nc).then(() => msg && C.toast(msg)).catch(() => C.toast("Couldn't save. Check your connection.")); };
  switch (act){
    case "pg-run-metric": PG.runMetric = el.getAttribute("data-k"); redraw(); break;
    case "pg-run-all": PG.runAll = true; redraw(); break;
    case "pg-run-type": PG.runAdd = { rows: [{ date: today(), miles: "", pace: "", hr: "" }] }; runSheet(); break;
    case "pg-run-rmrow": { const R = PG.runAdd; runEditsIn(); R.rows.splice(+el.getAttribute("data-i"), 1); if (!R.rows.length){ PG.runAdd = null; C.closeModal(); } else runSheet(); break; }
    case "pg-run-save": {
      const R = PG.runAdd; runEditsIn();
      if (R.rowId){ const r0 = R.rows[0] || {}, done = cleanDoneRun(r0); if (!done){ C.toast("Enter miles and pace"); break; }
        PG.runAdd = null; C.closeModal(); await rowSave(R.rowId, d => ({ ...d, done }), "Run logged", r0.date); break; }
      const good = R.rows.map(cleanRun).filter(Boolean);
      if (!good.length){ C.toast("Enter miles and pace"); break; }
      // Oldest first. Undated runs keep the order they were added; dated runs slot in by date.
      const all = [...(c.runs || []), ...good.sort((a, b) => (a.date || "~").localeCompare(b.date || "~"))];
      const dated = all.filter(r => r.date).sort((a, b) => a.date.localeCompare(b.date)); let k = 0;
      const runs = all.map(r => r.date ? dated[k++] : r);
      PG.runAdd = null; C.closeModal(); await save({ runs }, good.length > 1 ? `${good.length} runs saved` : "Run saved"); break; }
    case "pg-run-del": { const id = el.getAttribute("data-id");
      if (el.getAttribute("data-row")){ await rowSave(id, d => { delete d.done; return d; }, "Run log removed"); break; }
      await save({ runs: (c.runs || []).filter(r => r.id !== id) }, "Run deleted"); break; }
    case "pg-run-plan": PG.runPlanAdd = {}; runPlanSheet(); break;
    case "pg-run-plansave": {
      const date = valIn("rp-date"), plan = cleanPlannedRun({ label: valIn("rp-label"), miles: valIn("rp-miles"), pace: valIn("rp-pace"), hr: valIn("rp-hr"), note: valIn("rp-note") });
      if (!date){ C.toast("Pick a day"); break; } if (!plan.miles){ C.toast("How many miles?"); break; }
      PG.runPlanAdd = null; C.closeModal(); await planRuns(c, [{ date, plan }]); break; }
    case "pg-run-unplan": { const id = el.getAttribute("data-id");
      try { await C.A.programs.deleteClientWorkout(id); PG.cw[c.id] = (PG.cw[c.id] || []).filter(w => w.id !== id); C.toast("Taken off the calendar"); } catch (x){ C.toast("Couldn't remove it"); } redraw(); break; }
    case "pg-run-logrow": { const r = runRowsOf(PG.cw[c.id]).find(x => x.id === el.getAttribute("data-id")); if (!r) break;
      PG.runAdd = { rowId: r.id, rows: [{ date: r.on, miles: r.miles || "", pace: "", hr: "" }] }; runSheet(); break; }
    case "pg-run-coach": {
      const goal = valIn("pg-run-goal"); if (goal !== "" && goal !== (c.runGoal || "")) save({ runGoal: goal.trim() });
      PG.runCoach = { step: "loading" }; runCoachSheet();
      try { const r = await C.A.programs.ai({ action: "runcoach", clientId: c.id, goal: goal || c.runGoal || "" }); PG.runCoach = { step: "result", result: r.result }; }
      catch (e){ PG.runCoach = { step: "error", error: e.code === "ai_not_setup" ? "The AI assistant isn't switched on yet." : (e.message || "Something went wrong. Try again.") }; }
      runCoachSheet(); break; }
    case "pg-run-keep": { const R = PG.runCoach && PG.runCoach.result; if (!R) break; const goal = valIn("pg-run-goal").trim();
      const picks = (R.nextRuns || []).map((x, i) => ({ date: valIn("pg-nr-" + i), plan: cleanPlannedRun(x) }));
      C.closeModal(); PG.runCoach = null;
      if (C.A.programs.saveClientWorkout){ if (goal && goal !== (c.runGoal || "")) save({ runGoal: goal }); await planRuns(c, picks.filter(x => x.date)); }
      else await save({ runPlan: { at: today(), summary: R.summary, nextRuns: R.nextRuns || [] }, ...(goal ? { runGoal: goal } : {}) }, "Next runs saved");
      break; }
  }
}
async function planRuns(c, picks){
  if (!picks.length) return;
  try {
    for (const { date, plan } of picks){ const row = { id: pid("rn"), client_id: c.id, program_id: RUN_PROGRAM, on_date: date, data: { ...plan, by: "trainer" } };
      await C.A.programs.saveClientWorkout(row); (PG.cw[c.id] = PG.cw[c.id] || []).push(row); }
    C.toast(picks.length > 1 ? `${picks.length} runs on ${c.name.split(" ")[0]}'s calendar` : `On ${c.name.split(" ")[0]}'s calendar`);
  } catch (x){ C.toast("Couldn't schedule that. Check your connection."); }
  redraw();
}
async function rowSave(id, change, msg, date){
  const c = client(PG.clientId), list = PG.cw[c.id] || [], w = list.find(x => x.id === id); if (!w) return;
  const row = { id: w.id, client_id: w.client_id || c.id, program_id: w.program_id, on_date: date || w.on_date, data: change({ ...(w.data || {}) }) };
  try { await C.A.programs.saveClientWorkout(row); Object.assign(w, row); C.toast(msg); } catch (x){ C.toast("Couldn't save. Check your connection."); }
  redraw();
}
function runEditsIn(){ const R = PG.runAdd; if (!R) return; document.querySelectorAll("[data-run]").forEach(inp => { const r = R.rows[+inp.getAttribute("data-run")]; if (r) r[inp.getAttribute("data-f")] = inp.value; }); }

const valIn = id => { const el = document.getElementById(id); return el ? el.value : ""; };

/* ---------- library ---------- */
function renderLibrary(){
  const q = PG.libQ.trim().toLowerCase();
  const list = (PG.lib || []).filter(e => !q || [e.name, e.muscle, e.equipment].join(" ").toLowerCase().includes(q)).sort((a, b) => (a.muscle || "~").localeCompare(b.muscle || "~") || a.name.localeCompare(b.name));
  const groups = {}; for (const e of list) (groups[e.muscle || "Other"] = groups[e.muscle || "Other"] || []).push(e);
  return `<section class="card"><div class="card-h"><h2>Exercise library</h2><span class="small muted">${(PG.lib || []).length} exercises · ${(PG.lib || []).filter(e => e.videoUrl || e.videoPath).length} with video</span></div>
    <div class="pg-row"><input class="pg-in" id="pg-libq" data-pg="libq" placeholder="Search by name, muscle or equipment" value="${esc(PG.libQ)}" style="flex:1"><button class="btn primary" data-act="pg-exnew">+ Exercise</button></div>
    ${Object.keys(groups).length ? Object.entries(groups).map(([g, es]) => `<h3>${esc(g)}</h3><div class="list">${es.map(e => `<div><span><a href="#" data-act="pg-exedit" data-id="${esc(e.id)}" style="font-weight:600;color:var(--ink);text-decoration:none">${esc(e.name)}</a> <span class="small muted">${esc([e.equipment, e.sets && e.reps ? e.sets + " × " + e.reps : ""].filter(Boolean).join(" · "))}</span></span>
      <span>${e.videoUrl || e.videoPath ? `<button class="btn sm ghost" data-act="pg-vid" data-id="${esc(e.id)}">▶ Video</button>` : `<span class="small muted">No video</span>`}</span></div>`).join("")}</div>`).join("") : `<div class="empty">No exercises match.</div>`}
  </section>`;
}

/* ---------- sheets (use the app's #modal slot) ---------- */
function sheet(title, body){
  document.getElementById("modal").innerHTML = `<div class="scrim" data-act="close-scrim"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-h"><h2>${esc(title)}</h2><button class="btn sm" data-act="close">Close</button></div>${body}</div></div>`;
}
function exSheet(){
  const e = PG.edEx;
  sheet(e.id ? e.name || "Exercise" : "New exercise", `<div class="form">
    <div class="field full"><label for="ex-name">Name</label><input id="ex-name" value="${esc(e.name || "")}"></div>
    <div class="field"><label for="ex-muscle">Muscle group</label><input id="ex-muscle" value="${esc(e.muscle || "")}" list="ex-muscles"></div>
    <div class="field"><label for="ex-eq">Equipment</label><input id="ex-eq" value="${esc(e.equipment || "")}"></div>
    <div class="field"><label for="ex-sets">Default sets</label><input id="ex-sets" value="${esc(e.sets ?? "")}"></div>
    <div class="field"><label for="ex-reps">Default reps</label><input id="ex-reps" value="${esc(e.reps ?? "")}"></div>
    <div class="field full"><label for="ex-cues">Coaching cues</label><textarea id="ex-cues" rows="3">${esc(e.cues || "")}</textarea></div>
    <div class="field full"><label for="ex-url">Video link</label><input id="ex-url" type="url" data-pg="exurl" value="${esc(e.videoUrl || "")}" placeholder="Paste a YouTube or Vimeo link (unlisted is fine)"><span class="hint">Saved to your library, so it plays under this exercise in every client's app. <a href="https://www.youtube.com/results?search_query=${encodeURIComponent((e.name || "") + " exercise form")}" target="_blank" rel="noopener">Find one on YouTube ↗</a></span></div>
    <div class="field full"><label for="ex-file">Or upload a video</label><input id="ex-file" type="file" accept="video/*"><span class="hint">${e.videoPath ? "A video is uploaded. Choosing a new file replaces it." : "Up to 50 MB. Short phone clips work well."}</span></div>
  </div>
  <datalist id="ex-muscles">${[...new Set((PG.lib || []).map(x => x.muscle).filter(Boolean))].map(m => `<option value="${esc(m)}">`).join("")}</datalist>
  <div id="ex-prev">${e.videoUrl ? videoEmbed(e.videoUrl) : ""}</div>
  <div class="actions"><button class="btn primary" data-act="pg-exsave">Save</button>
    ${e.id ? (PG.confirm === "delex" ? `<button class="btn danger" data-act="pg-exdel">Delete ${esc(e.name)}?</button>` : `<button class="btn danger" data-act="pg-confirm" data-k="delex">Delete</button>`) : ""}
    ${e.videoPath ? `<button class="btn ghost" data-act="pg-exrmvid">Remove uploaded video</button>` : ""}</div>`);
}
async function videoSheet(id){
  const e = (PG.lib || []).find(x => x.id === id); if (!e) return;
  let url = e.videoUrl;
  if (e.videoPath){ try { url = PG.videoUrls[e.videoPath] || await C.A.programs.videoUrl(e.videoPath) || e.localUrl; PG.videoUrls[e.videoPath] = url; } catch (x){ url = e.videoUrl; } }
  sheet(e.name, `${url ? videoEmbed(url) : `<div class="empty">No video yet.</div>`}${e.cues ? `<p>${esc(e.cues)}</p>` : ""}<p class="small muted">${esc([e.muscle, e.equipment].filter(Boolean).join(" · "))}</p>`);
}
function logSheet(){
  const p = P(), L = PG.logFor; if (!p || !L) return;
  const s = p.weeks[L.w] && p.weeks[L.w].sessions[L.s]; if (!s) return;
  const have = {}; for (const l of PG.logs[PG.clientId] || []) if (l.session_id === s.id) have[l.row_id + "|" + l.set_no] = l;
  const date = Object.values(have)[0] ? String(Object.values(have)[0].logged_on).slice(0, 10) : today();
  const rows = (s.rows || []).filter(r => r.name).map(r => { const n = setCount(r);
    return `<div class="lg-ex"><div class="lg-h"><b>${r.group ? `<span class="gchip ${grpClass(r.group)}">${esc(r.group)}</span> ` : ""}${esc(r.name)}</b><span class="small muted">${esc([r.sets && r.reps ? r.sets + " × " + r.reps : r.reps, r.weight ? "@ " + r.weight : ""].filter(Boolean).join(" "))}</span></div>
      ${Array.from({ length: n }, (_, k) => { const l = have[r.id + "|" + (k + 1)] || {}; const key = r.id + "|" + (k + 1);
        return `<div class="lg-set"><span class="small muted">Set ${k + 1}</span><input class="pg-in" data-lg="${esc(key)}" data-f="reps" type="number" inputmode="numeric" placeholder="Reps" value="${esc(l.reps ?? "")}"><input class="pg-in" data-lg="${esc(key)}" data-f="weight" type="number" step="0.5" inputmode="decimal" placeholder="Weight" value="${esc(l.weight ?? "")}"><label class="check"><input type="checkbox" data-lg="${esc(key)}" data-f="done" ${l.done ? "checked" : ""}> Done</label></div>`; }).join("")}</div>`; }).join("");
  sheet("Log · " + s.name, `<div class="field"><label for="lg-date">Date</label><input id="lg-date" type="date" value="${date}"></div>${rows || `<div class="empty">Add exercises to this session first.</div>`}
    <div class="actions"><button class="btn primary" data-act="pg-logsave">Save log</button></div>`);
}
function trainerShareSheet(){
  const p = P(), c = client(PG.clientId), L = PG.shareList;
  sheet("Share with a trainer", `<p class="small">Share <b>${esc(p.name)}</b> for ${esc(c.name)} with another trainer, using the Google email they sign in to Trainer Tally with. They can open, edit and log it under <b>Shared with you</b> in their Programs. Your other clients, billing and ${esc(c.name.split(" ")[0])}'s measurements stay private.</p>
    <div class="pg-row"><input id="pg-tr-email" class="pg-in" type="email" placeholder="their Google email" style="flex:1"><button class="btn primary" data-act="pg-sharetr-add">Share</button></div>
    ${L == null ? `<p class="small muted">Loading…</p>` : L.length ? `<h3>Shared with</h3><div class="list">${L.map(x => `<div><span>${esc(x.shared_email)}</span><button class="btn sm ghost" data-act="pg-sharetr-rm" data-e="${esc(x.shared_email)}">Stop sharing</button></div>`).join("")}</div>` : `<p class="small muted">Not shared with anyone yet.</p>`}`);
}
/* ---------- import a client's history from TrueCoach ---------- */
const fmtD = d => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); };
function tcSheet(){
  const c = client(PG.clientId), first = c.name.split(" ")[0], T = PG.tc || (PG.tc = {}), st = T.conv && T.conv.stats;
  const hasActive = (PG.progs || []).some(p => p.clientId === c.id && p.status !== "archived");
  const norm = x => String(x || "").toLowerCase().replace(/[^a-z]/g, "");
  const mismatch = T.parsed && T.parsed.client && !norm(T.parsed.client).includes(norm(first));
  const body = T.busy ? `<div class="empty"><b>Importing…</b><span>${esc(T.busy)}</span></div>`
    : `<ol class="small pg-tcsteps"><li>In TrueCoach, open ${esc(first)}'s workout calendar and click <b>Export</b> (top right).</li><li>Pick a date range covering everything, send it to yourself, and save the .txt file from the email.</li><li>Choose that file here.</li></ol>
    <div class="field"><input type="file" accept=".txt,text/plain" data-pg="tcfile" aria-label="TrueCoach workout log (.txt)"></div>
    ${T.error ? `<div class="banner err"><span>${esc(T.error)}</span></div>` : ""}
    ${st ? `<div class="pg-tcsum"><b>${esc(T.parsed.client || "Workout log")}</b>
        <div class="pg-tcgrid"><span><b>${st.workouts}</b> workouts</span><span><b>${st.sets.toLocaleString()}</b> logged sets</span><span><b>${st.exercises}</b> exercises</span><span>${fmtD(st.from)} – ${fmtD(st.to)}</span></div>
        ${mismatch ? `<div class="banner warn"><span>This file is for <b>${esc(T.parsed.client)}</b>, but you're importing into <b>${esc(c.name)}</b>. Check it's the right client.</span></div>` : ""}
        <p class="small muted">Goes in as an archived <b>TrueCoach history</b> program: every workout on its date, with your notes and supersets. Logged weights feed ${esc(first)}'s lift charts and the “Last time” line. Nothing already in Trainer Tally is changed.</p>
        <label class="check small"><input type="checkbox" id="pg-tccont" ${T.cont ?? !hasActive ? "checked" : ""}> Also start a new program from ${esc(first)}'s latest week, beginning this week</label></div>
      <div class="actions"><button class="btn primary" data-act="pg-tcgo">Import ${st.workouts} workouts</button></div>` : ""}`;
  sheet("Import from TrueCoach", body);
}
async function tcImport(){
  const c = client(PG.clientId), T = PG.tc; if (!T || !T.conv) return;
  T.cont = !!(document.getElementById("pg-tccont") || {}).checked;
  const hist = { id: pid("p"), ...T.conv.program }, logs = T.conv.logs.map(l => ({ ...l, program_id: hist.id }));
  try {
    T.busy = "Saving workouts…"; tcSheet();
    await C.A.programs.saveProgram(hist);
    for (let i = 0; i < logs.length; i += 400){ T.busy = `Saving logged sets… ${Math.min(i + 400, logs.length)} of ${logs.length}`; tcSheet(); await C.A.programs.saveLogs(logs.slice(i, i + 400)); }
    PG.progs.push(hist); PG.progId = hist.id; PG.week = hist.weeks.length - 1;
    if (T.cont){ // carry the latest week forward as Week 1 of a new program, starting this Monday
      const last = [...hist.weeks].reverse().find(w => (w.sessions || []).length);
      const wk = copyWeek(last, "Week 1");
      for (const s of wk.sessions) for (const r of s.rows) r.note = String(r.note || "").split(" · ").filter(x => !/^Logged:/.test(x)).join(" · ");
      const d = new Date(), mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
      const np = { id: pid("p"), weekStart: profWeekStart(), ...newProgram(c.id, c.name.split(" ")[0] + "'s program"), weeks: [wk] };
      np.startDate = mon.getFullYear() + "-" + String(mon.getMonth() + 1).padStart(2, "0") + "-" + String(mon.getDate()).padStart(2, "0");
      await C.A.programs.saveProgram(np); PG.progs.push(np); PG.progId = np.id; PG.week = 0; PG.mode = "plan";
    }
    const n = T.conv.stats.workouts; PG.tc = null; C.closeModal(); loadClient(c.id);
    C.toast(`Imported ${n} workouts from TrueCoach`); redraw();
  } catch (e){ T.busy = null; T.error = "Couldn't save the import: " + (e.message || "try again"); tcSheet(); }
}

/* Client app (4-digit code + link) first. The older no-login program link stays below for anyone already using it. */
function shareSheet(){
  const c = client(PG.clientId), l = PG.link[c.id], nm = esc(c.name.split(" ")[0]);
  if (C.A.access) loadAccess(C.A, PG.access, c.id, () => { if (document.getElementById("pg-share-sheet")) shareSheet(); });
  const old = l ? `<div class="field"><label for="pg-link">Link</label><input id="pg-link" readonly value="${esc(l.url)}"></div>
      <div class="actions"><button class="btn" data-act="pg-linkcopy">Copy link</button><a class="btn" href="${esc(l.url)}" target="_blank" rel="noopener">Open</a><button class="btn danger" data-act="pg-linkoff">Turn off link</button></div>`
    : `<div class="actions"><button class="btn" data-act="pg-linkmake">Create link</button></div>`;
  sheet(C.A.access ? nm + "'s app" : "Share with " + nm, `<div id="pg-share-sheet"></div>${C.A.access ? accessBlock(c, PG.access[c.id], { prefix: "pg-ca-" }) + `<details class="pg-oldlink"><summary class="small muted">Program link without a code${l ? " (on)" : ""}</summary>
      <p class="small">A private page with ${nm}'s program and videos. Anyone with the link can open it.</p>${old}</details>`
    : `<p class="small">A private page with ${nm}'s program and exercise videos. No login. They can check off sets and record reps and weight on sessions marked <b>Homework</b>, and log their bodyweight.</p>${old}
      <p class="small muted">Turning it off stops the link working. You can make a new one any time.</p>`}`);
}

/* ---------- AI assistant ---------- */
const DIRS = [["strength", "Strength"], ["stability", "Stability"], ["power", "Power"], ["coordination", "Coordination"], ["endurance", "Endurance"], ["hypertrophy", "Muscle"], ["mobility", "Mobility"], ["deload", "Deload"]];
function aiSheet(){
  const X = PG.ai, c = client(PG.clientId), p = P(), first = c ? c.name.split(" ")[0] : "client";
  const title = X.mode === "workout" ? "Draft a workout" : X.mode === "create" ? "Draft a program" : X.mode === "critique" ? "Critique · " + (p ? p.name : "") : "Progress " + (X.session != null && p ? "“" + p.weeks[X.week].sessions[X.session].name + "”" : p ? p.weeks[X.week].label : "");
  let body = "";
  const flags = f => (f || []).length ? `<div class="ai-flags"><h3>⚠ Check before using</h3>${f.map(x => `<div><b>${esc(x.exercise)}</b>: ${esc(x.concern)}${x.alternative ? ` <span class="muted">Try: ${esc(x.alternative)}</span>` : ""}</div>`).join("")}</div>` : "";
  const lib = libByName();
  const rowsTbl = rows => `<table class="ai-rows"><tbody>${rows.map(r => `<tr class="${grpClass(r.group)}"><td class="small">${r.group ? `<span class="gchip ${grpClass(r.group)}">${esc(r.group)}</span>` : ""}</td><td>${esc(r.name)}${!lib[String(r.name).trim().toLowerCase()] ? ` <span class="pg-new">new</span>` : ""}${r.note ? `<div class="small muted">${esc(r.note)}</div>` : ""}</td><td class="num">${esc(r.sets)} × ${esc(r.reps)}</td><td class="small">${esc(r.weight || "")}</td></tr>`).join("")}</tbody></table>`;
  const sess = s => `<div class="ai-sess"><div class="lg-h"><b>${esc(s.name)}</b>${s.homework ? `<span class="tag">homework</span>` : ""}</div>${s.notes ? `<div class="small muted">${esc(s.notes)}</div>` : ""}${rowsTbl(s.rows || [])}</div>`;
  if (X.step === "form"){
    const notesLine = c && !c.shared ? (c.programNotes ? `<p class="small">Reading ${esc(first)}'s notes: <i>${esc(c.programNotes.slice(0, 160))}${c.programNotes.length > 160 ? "…" : ""}</i></p>` : `<p class="small muted">No programming notes for ${esc(first)} yet. Add injuries or limitations above the program so the assistant can flag them.</p>`) : "";
    if(X.mode==="workout")body=`<p class="small">For ${esc(c.name)} · Only you see this draft until you approve it.</p>
      <div class="form"><div class="field full"><label for="ai-goal">Workout focus</label><textarea rows="3" id="ai-goal" placeholder="Lower body, trap bar deadlift, two supersets">${esc(X.goal||"")}</textarea></div>
      <div class="field"><label for="ai-min">Minutes</label><input type="number" min="5" max="180" id="ai-min" value="${esc(X.minutes||50)}"></div>
      <div class="field"><label for="ai-eq">Equipment</label><input id="ai-eq" value="${esc(X.equipment||'Full gym')}"></div>
      <div class="field full"><label for="ai-notes">Trainer instructions</label><textarea id="ai-notes" rows="2" placeholder="Preferences or substitutions">${esc(X.notes||'')}</textarea></div></div>
      <div class="actions"><button class="btn primary" data-act="pg-ai-go">Draft workout</button><button class="btn ghost" data-act="pg-newprog">Draft a full program</button></div>`;
    else if (X.mode === "create") body = `${notesLine}<div class="form">
        <div class="field"><label for="ai-weeks">Weeks</label><input id="ai-weeks" type="number" min="1" max="12" value="4"></div>
        <div class="field"><label for="ai-days">Sessions per week</label><input id="ai-days" type="number" min="1" max="6" value="2"></div>
        <div class="field"><label for="ai-hw">Homework per week</label><input id="ai-hw" type="number" min="0" max="4" value="1"></div>
        <div class="field"><label for="ai-eq">Equipment</label><input id="ai-eq" value="Full gym"></div>
        <div class="field full"><label for="ai-goal">Goal</label><input id="ai-goal" placeholder="e.g. get stronger, lose 15 lb, run a half marathon in May"></div>
        <div class="field full"><label for="ai-notes">Anything else</label><textarea id="ai-notes" rows="2" placeholder="Preferences, style, what's worked before"></textarea></div></div>
      <div class="actions"><button class="btn primary" data-act="pg-ai-go">✦ Draft program</button></div>`;
    else if (X.mode === "critique") body = `${notesLine}<p class="small">The assistant reviews balance, volume, exercise order, progression and fit with ${esc(first)}'s notes and logs. Nothing changes until you decide to.</p><div class="actions"><button class="btn primary" data-act="pg-ai-go">✦ Critique</button></div>`;
    else body = `${notesLine}<h3>Direction</h3><div class="ai-dirs">${DIRS.map(([k, l]) => `<button class="btn sm ${X.direction === k ? "primary" : ""}" data-act="pg-ai-dir" data-k="${k}" aria-pressed="${X.direction === k}">${l}</button>`).join("")}</div>
      <div class="field"><label for="ai-notes">Or describe it</label><input id="ai-notes" placeholder="e.g. more single-leg work, she's bored of deadlifts" value="${esc(X.notes || "")}"></div>
      <div class="actions"><button class="btn primary" data-act="pg-ai-go">✦ Progress</button></div>`;
  } else if (X.step === "loading") body = `<div class="empty"><b>Thinking…</b><span>Reading the program, ${esc(first)}'s notes and recent logs. This can take up to a minute.</span></div>`;
  else if (X.step === "error") body = `<div class="banner err"><span>${esc(X.error)}</span></div><div class="actions"><button class="btn" data-act="pg-ai-back">Back</button></div>`;
  else {
    const R = X.result;
    if(X.mode==="workout"){
      const draft=R.weeks[0].sessions[0];
      body=`<p class="small muted">Trainer preview · Review the workout below before adding it. Your prompt and these flags stay out of the client view.</p>${flags(R.flags)}${sess(draft)}
        <div class="actions"><button class="btn primary" data-act="pg-ai-accept" data-how="workout">Choose date</button><button class="btn" data-act="pg-ai-back">Revise</button><button class="btn ghost" data-act="close">Discard</button></div>`;
    }else if (X.mode === "critique") body = `<p>${esc(R.summary)}</p>${flags(R.flags)}
      ${(R.strengths || []).length ? `<h3>Working well</h3><ul class="ai-list">${R.strengths.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      <h3>Suggestions</h3><div class="list">${(R.suggestions || []).map(x => `<div style="display:block"><b>${esc(x.title)}</b> <span class="chip ${x.priority === "high" ? "owes" : x.priority === "medium" ? "low" : "info"}">${esc(x.priority)}</span>${x.where ? ` <span class="small muted">${esc(x.where)}</span>` : ""}<div class="small">${esc(x.detail)}</div></div>`).join("")}</div>
      <div class="actions"><button class="btn primary" data-act="close">Done</button><button class="btn" data-act="pg-ai-back">Run again</button></div>`;
    else if (X.mode === "create") body = `<p><b>${esc(R.name)}</b>. ${esc(R.summary)}</p>${flags(R.flags)}${(R.weeks || []).map(w => `<details ${w === R.weeks[0] ? "open" : ""}><summary><b>${esc(w.label)}</b> <span class="small muted">${(w.sessions || []).length} sessions</span></summary>${(w.sessions || []).map(sess).join("")}</details>`).join("")}
      <div class="actions"><button class="btn primary" data-act="pg-ai-accept" data-how="newprog">Use this program</button><button class="btn" data-act="pg-ai-back">Try again</button><button class="btn ghost" data-act="close">Discard</button></div>
      <p class="small muted">New exercises are added to your library when you use the program.</p>`;
    else body = `<p>${esc(R.summary)}</p>${flags(R.flags)}${(R.changes || []).length ? `<h3>Changes</h3><ul class="ai-list">${R.changes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${(R.sessions || []).map(sess).join("")}
      <div class="actions">${X.session != null
        ? `<button class="btn primary" data-act="pg-ai-accept" data-how="nextweek">Add to next week</button><button class="btn" data-act="pg-ai-accept" data-how="replace">Replace this session</button>`
        : `<button class="btn primary" data-act="pg-ai-accept" data-how="newweek">Insert as next week</button><button class="btn" data-act="pg-ai-accept" data-how="replace">Replace this week</button>`}
        <button class="btn" data-act="pg-ai-back">Try again</button><button class="btn ghost" data-act="close">Discard</button></div>`;
  }
  sheet("✦ " + title, body);
}
function sampleWorkout(goal){
  const upper=/upper|press|chest|back/i.test(goal||"");
  const names=upper?["Dumbbell Bench Press","Chest-Supported Row","Dumbbell Shoulder Press","Face Pull"]:["Goblet Squat","Romanian Deadlift","Reverse Lunge","Dead Bug"];
  const rows=names.map((name,i)=>({name,group:["A","B1","B2","C"][i],sets:"3",reps:i?"10":"8",weight:""}));
  const session={name:upper?"Upper body strength":"Lower body strength",rows};
  return {result:{name:"Strength",flags:[],weeks:[{label:"Week 1",sessions:[session]}]}};
}
async function aiRun(){
  const X = PG.ai, c = client(PG.clientId), p = P();
  const body = { action: X.mode, clientId: p && p.shared ? p.clientId : c.id, ownerId: p && p.shared ? p.ownerId : undefined, programId: p ? p.id : undefined };
  if(X.mode==="workout"){
    X.goal=valIn('ai-goal');X.minutes=valIn('ai-min');X.equipment=valIn('ai-eq');X.notes=valIn('ai-notes');
    if(!document.getElementById("ai-min").reportValidity())return;
    body.action="create";
    body.brief={single:true,weeks:1,daysPerWeek:1,homework:0,equipment:X.equipment,goal:X.goal,notes:X.notes,minutes:X.minutes||50};
  }
  if (X.mode === "create") body.brief = { weeks: valIn("ai-weeks"), daysPerWeek: valIn("ai-days"), homework: valIn("ai-hw"), equipment: valIn("ai-eq"), goal: valIn("ai-goal"), notes: valIn("ai-notes") };
  if (X.mode === "progress"){ X.notes = valIn("ai-notes"); body.week = X.week; body.session = X.session; body.direction = X.direction || ""; body.notes = X.notes; if (!X.direction && !X.notes){ C.toast("Pick a direction or describe it"); return; } }
  X.step = "loading"; aiSheet();
  try { const r = C.A.name==="demo" && X.mode==="workout" ? sampleWorkout(X.goal) : await C.A.programs.ai(body); if((X.mode==="workout" && (r.result?.weeks?.length!==1 || r.result.weeks[0].sessions?.length!==1)) || (X.mode!=="critique" && !reviewableDraft(r.result)))throw new Error("The draft is incomplete or contains an internal label. Please try again.");
    X.result = r.result; X.step = "result"; }
  catch (e){ X.error = e.code === "ai_not_setup" ? "The AI assistant isn't switched on yet. It needs an Anthropic API key added to the app (ANTHROPIC_API_KEY in Vercel)." : (e.message || "Something went wrong. Try again."); X.step = "error"; }
  if (PG.ai === X && document.querySelector("#modal .sheet") && PG.clientId===X.clientId && P()===X.program) aiSheet();
}
/* Turn AI rows into program rows, linking library exercises and creating new ones. */
async function aiToRows(rows){
  const lib = libByName(), fresh = [];
  const out = (rows || []).map(r => {
    const key = String(r.name || "").trim().toLowerCase(); let e = lib[key];
    if (!e && r.name){ e = { id: pid("ex"), name: String(r.name).trim(), muscle: r.muscle || "", equipment: r.equipment || "", cues: r.cues || "", sets: r.sets || "", reps: r.reps || "", videoUrl: "" }; lib[key] = e; fresh.push(e); }
    return { id: pid("r"), exId: e ? e.id : null, name: e ? e.name : r.name || "", group: r.group || "", sets: String(r.sets ?? ""), reps: String(r.reps ?? ""), weight: String(r.weight ?? ""), note: r.note || "" };
  });
  if (fresh.length && !P()?.shared){ try { await C.A.programs.saveExercises(fresh); PG.lib.push(...fresh); } catch (e){} }
  return out;
}
const aiSession = async s => ({ id: pid("s"), name: s.name || "Session", homework: !!s.homework, notes: s.notes || "", rows: await aiToRows(s.rows) });
async function aiAccept(how){
  const X = PG.ai, R = X.result;
  if(PG.clientId!==X.clientId||P()!==X.program||!reviewableDraft(R))throw new Error("Draft changed");
  if(X.mode==="workout"){
    const x=R.weeks[0].sessions[0],lib=libByName();
    const draft=plannedCopy({...x,homework:false,rows:x.rows.map(r=>({...r,exId:lib[String(r.name).trim().toLowerCase()]?.id||null}))});
    const date=nextOf(client(PG.clientId))||new Date();
    C.closeModal();
    placeWorkout({owner:PG.clientId,data:draft},{date,approved:true});
    return;
  }
  if (X.mode === "create"){
    const weeks = []; for (const w of R.weeks || []){ const ss = []; for (const s of w.sessions || []) ss.push(await aiSession(s)); weeks.push({ id: pid("w"), label: w.label || "Week " + (weeks.length + 1), sessions: ss }); }
    const np = { id: pid("p"), weekStart: profWeekStart(), ...newProgram(PG.clientId, R.name || "Program"), weeks };
    PG.progs.push(np); PG.progId = np.id; PG.week = 0; saveSoon(np);
  } else {
    const p = P(), ss = []; for (const s of R.sessions || []) ss.push(await aiSession(s));
    if (X.session != null){
      if (how === "replace") p.weeks[X.week].sessions[X.session] = ss[0];
      else { const wi = X.week + 1; if (!p.weeks[wi]) p.weeks.push({ id: pid("w"), label: "Week " + (p.weeks.length + 1), sessions: [] }); p.weeks[wi].sessions.push(...ss); PG.week = wi; }
    } else if (how === "replace") p.weeks[X.week].sessions = ss;
    else { p.weeks.splice(X.week + 1, 0, { id: pid("w"), label: "Week " + (X.week + 2), sessions: ss }); p.weeks.forEach((w, i) => { if (/^Week \d+$/.test(w.label || "")) w.label = "Week " + (i + 1); }); PG.week = X.week + 1; }
    saveSoon(p);
  }
  PG.ai = null; C.closeModal(); C.toast("Added. Edit anything you like."); redraw();
}

/* ---------- edits ---------- */
function mutate(fn, rerender = true){ const p = P(); if (!p) return; fn(p); saveSoon(p); if (rerender) redraw(); }
function fillFromLibrary(r){
  const e = libByName()[String(r.name || "").trim().toLowerCase()];
  if (e){ r.exId = e.id; r.name = e.name; if (!r.sets && e.sets) r.sets = String(e.sets); if (!r.reps && e.reps) r.reps = String(e.reps); }
  else r.exId = null;
}

async function onClick(el, e){
  wkFrom(el);
  const act = el.getAttribute("data-act"), si = +el.getAttribute("data-s"), ri = +el.getAttribute("data-r");
  if (act !== "pg-confirm" && !["pg-delweek", "pg-delprog", "pg-delsess", "pg-exdel"].includes(act)) PG.confirm = null;
  if (!["pg-more", "pg-confirm", "pg-repeat"].includes(act)) PG.more = null;
  if (/^pg-run-/.test(act || "")) return runAct(act, el);
  const p = P(), wi = PG.week;
  switch (act){
    case "pg-retry": PG.ready = null; redraw(); break;
    case "pg-todo-x": { const k = el.getAttribute("data-key"); const cur = (C.S.prof && C.S.prof.programsDismissed) || []; C.saveProfile({ programsDismissed: [...cur, k].slice(-300) }).catch(() => {}); redraw(); break; }
    case "pg-todo-open": {
      const t = todos().find(x => x.key === el.getAttribute("data-key")); if (!t) break;
      PG.clientId = t.clientId; PG.sub = "program"; PG.repeat = null; loadClient(t.clientId);
      if (t.kind === "noprogram"){ PG.progId = null; PG.week = 0; redraw(); window.scrollTo({ top: 0 }); break; }
      PG.progId = t.progId; const prog = P();
      if (prog && t.week >= prog.weeks.length){ while (prog.weeks.length <= t.week) prog.weeks.push(newWeek("Week " + (prog.weeks.length + 1))); saveSoon(prog); C.toast(`Added ${prog.weeks[t.week].label}. Paste a week or session into it.`); }
      PG.week = t.week; redraw(); window.scrollTo({ top: 0 }); break; }
    case "pg-view": PG.view = el.getAttribute("data-v"); redraw(); break;
    case "pg-brief-use": {
      const p = (PG.progs || []).find(x => x.id === el.getAttribute("data-prog")), hit = p && findSession(p, el.getAttribute("data-sid")); if (!hit) break;
      const c = client(p.clientId);
      const b = sessionBrief({ session: hit.session, logs: PG.logs[p.clientId] || [], before: nextOf(c) || new Date(), merges: merges() });
      let k = 0; for (const l of b.lines) if (l.weight != null){ const r = hit.session.rows.find(x => x.id === l.rowId); if (r){ r.weight = String(Math.round(l.weight * 10) / 10); k++; } }
      if (k){ saveSoon(p); C.toast(`${hit.session.name}: ${k} weight${k === 1 ? "" : "s"} updated`); }
      redraw(); break; }
    case "pg-open": { PG.clientId = el.getAttribute("data-id"); PG.progId = null; PG.sub = "program"; PG.repeat = null; const wk = el.getAttribute("data-week");
      const c0 = client(PG.clientId), p0 = c0 && progsOf(c0).find(x => x.status !== "archived"); if (p0) PG.progId = p0.id; PG.week = wk != null ? +wk : 0;
      // Land on today's (or the next) workout, not the top of the program.
      const f = p0 && !c0.shared && focusOf(c0, p0); if (f){ PG.week = f.weekIndex; PG.scrollTo = f.session.id; }
      loadClient(PG.clientId); redraw(); if (!f) window.scrollTo({ top: 0 }); break; }
    case "pg-back": PG.clientId = null; redraw(); window.scrollTo({top:0}); break;
    case "pg-resetview": PG.layout = "days"; PG.mode = "record"; PG.calOpen = null; PG.calPlan = false; PG.clip = null; PG.more = null; PG.editRow = null; PG.repeat = null; PG.scrollTo = null; try { localStorage.setItem("tt.pg.layout", "days"); localStorage.setItem("tt.pg.mode", "record"); } catch (x){} redraw(); break;
    case "pg-sub": PG.sub = el.getAttribute("data-v"); redraw(); break;
    case "pg-heq": { const c = client(PG.clientId); if (!c || c.shared) break; const k = el.getAttribute("data-k"), cur = Array.isArray(c.homeEquipment) ? c.homeEquipment : [];
      const list = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k]; PG.setupOpen = true;
      saveHomeEq(c, list).then(() => redraw()).catch(() => {}); break; }
    case "pg-cycle": {
      const index=+el.dataset.w,source=p.weeks[index]?.sessions.find(x=>x.id===el.dataset.sid);
      const key=el.closest("[data-cdate]")?.dataset.cdate;
      if(source)openCycle(p,index,source,key?new Date(key+"T12:00:00"):null);
      break; }
    case "pg-newprog": if(C.A.programs.ai){C.closeModal();openCycle(p,wi);break;}
    case "pg-new": {
      const name = act === "pg-new" ? (valIn("pg-newname").trim() || "Program") : "New program";
      const np = { id: pid("p"), weekStart: profWeekStart(), ...newProgram(PG.clientId, name) };
      PG.progs.push(np); PG.progId = np.id; PG.week = 0; saveSoon(np); redraw(); break; }
    case "pg-archive": mutate(p => p.status = p.status === "archived" ? "active" : "archived"); break;
    case "pg-confirm": PG.confirm = el.getAttribute("data-k"); PG.edEx ? exSheet() : redraw(); break;
    case "pg-delprog": { const id = PG.progId; PG.progs = PG.progs.filter(x => x.id !== id); PG.progId = null; clearTimeout(timers[id]); redraw(); C.A.programs.deleteProgram(id).then(() => C.toast("Program deleted")).catch(() => C.toast("Couldn't delete")); break; }
    case "pg-week": PG.week = +el.getAttribute("data-i"); PG.repeat = null; PG.scrollWk = PG.week; redraw(); break;
    case "pg-addweek": mutate(p => { p.weeks.push(newWeek("Week " + (p.weeks.length + 1))); PG.week = p.weeks.length - 1; PG.scrollWk = PG.week; }); break;
    case "pg-delweek": mutate(p => { p.weeks.splice(wi, 1); PG.week = Math.max(0, wi - 1); }); break;
    case "pg-copyweek": PG.clip = { type: "week", data: JSON.parse(JSON.stringify(p.weeks[wi])) }; C.toast("Week copied. Open any week or client and paste."); redraw(); break;
    case "pg-pasteweek": if (PG.clip && PG.clip.type === "week") mutate(p => { p.weeks[wi] = copyWeek(PG.clip.data, p.weeks[wi].label); }); break;
    case "pg-addsess": { let n = 0; mutate(p => { n = p.weeks[wi].sessions.length; p.weeks[wi].sessions.push(newSession("Day " + String.fromCharCode(65 + Math.min(n, 25)))); });
      const q = inWk(`input[data-pg="qa"][data-s="${n}"]`); if (q){ q.focus(); q.scrollIntoView({ block: "center" }); } break; }
    case "pg-copysess": {
      const from=el.hasAttribute("data-w")?+el.dataset.w:wi;
      const x=p.weeks[from]?.sessions.find(row=>row.id===el.dataset.sid);
      if(x){
        PG.clip={type:"session",owner:PG.clientId,from:x.id,date:sourceDate(p,from,x),data:plannedCopy(x)};
        const anchor=el.closest("[data-cdate]")||el.closest(".pg-sess");
        refreshClipboard(anchor);
      }
      break; }
    case "pg-pasteday": {
      const w=el.hasAttribute("data-w")?+el.dataset.w:wi;
      pasteNow(p,w,weekDates(p,w).find(d=>d.getDay()===+el.dataset.d));
      break; }
    case "pg-pastenow": pasteNow(p,wi);break;
    case "pg-clipx": PG.clip=null;refreshClipboard();break;
    case "pg-pastesess": if(PG.clip?.type==="session")placeWorkout(PG.clip); break;
    case "pg-delsess": mutate(p => p.weeks[wi].sessions.splice(si, 1)); break;
    case "pg-tohw": mutate(p => { const x = p.weeks[wi].sessions[si]; x.homework = true; x.wasSession = true; }); C.toast("Now homework. They'll see it in their app"); break;
    case "pg-unhw": mutate(p => { const x = p.weeks[wi].sessions[si]; x.homework = false; delete x.wasSession; }); C.toast("Back to a session"); break;
    case "pg-up": if (si > 0) mutate(p => { const ss = p.weeks[wi].sessions; [ss[si - 1], ss[si]] = [ss[si], ss[si - 1]]; }); break;
    case "pg-repeat": PG.repeat = el.getAttribute("data-week") ? { week: true, n: 3 } : { s: si, n: 3 }; redraw(); break;
    case "pg-repeat-x": PG.repeat = null; redraw(); break;
    case "pg-repeat-go": {
      const n = Math.max(1, Math.min(52, parseInt(valIn("pg-rep-n"), 10) || 1)), R = PG.repeat; PG.repeat = null;
      const next = R.week ? repeatWeek(p, wi, n) : repeatSession(p, wi, R.s, n);
      p.weeks = next.weeks; saveSoon(p); redraw(); C.toast(`Copied into the next ${n} week${n === 1 ? "" : "s"}`); break; }
    case "pg-addrow": { const q = inWk(`input[data-pg="qa"][data-s="${si}"]`); if (q) q.focus(); break; }
    case "pg-delrow": mutate(p => { const rows = p.weeks[wi].sessions[si].rows; rows.splice(ri, 1); relabel(rows); }); break;
    case "pg-link": {
      const rows=p.weeks[wi]?.sessions[si]?.rows;
      if(!rows?.[ri]||!rows[ri-1])break;
      const keyboard=el.id && el===document.activeElement && e?.detail===0;
      const linked=letterOf(rows[ri].group)===letterOf(rows[ri-1].group);
      mutate(()=>linked?splitAt(rows,ri):linkUp(rows,ri));
      if(keyboard)document.getElementById(el.id)?.focus({preventScroll:true});
      break; }
    case "pg-ss": { const sid = p.weeks[wi].sessions[si].id; PG.ss[sid] = !PG.ss[sid]; redraw(); const q = inWk(`input[data-pg="qa"][data-s="${si}"]`); if (q) q.focus(); break; }
    case "pg-qa-pick": { const i = +el.getAttribute("data-i"), sess = p.weeks[wi].sessions[si]; if (PG.qa && PG.qa.si === si) qaAdd(si, PG.qa.items[i], !!PG.ss[sess.id]); break; }
    case "pg-tc": PG.tc = {}; PG.tools = false; tcSheet(); break;
    case "pg-tcgo": tcImport(); break;
    case "pg-span": { const d = +el.getAttribute("data-d"), n = p.weeks.length; if (d < 0) PG.span.from = Math.max(0, PG.span.from + d); else PG.span.to = Math.min(n - 1, PG.span.to + d); redraw(); break; }
    case "pg-tools": PG.tools = !PG.tools; redraw(); break;
    case "pg-more": { const id = el.getAttribute("data-id"); PG.more = PG.more === id ? null : id; PG.confirm = null; redraw(); break; }
    case "pg-addday": addOnDay(+el.getAttribute("data-d")); break;
    case "pg-copyday": addOnDay(+el.getAttribute("data-d"), el.getAttribute("data-from")); break;
    case "pg-edrow": { const r = p.weeks[wi].sessions[si].rows[ri]; PG.editRow = PG.editRow === r.id ? null : r.id; redraw();
      if (PG.editRow){ const n = inWk(`.pg-edit input[data-f="sr"][data-s="${si}"][data-r="${ri}"]`); if (n){ n.focus(); try { n.select(); } catch (x){} } } break; }
    case "pg-edrow-done": PG.editRow = null; redraw(); break;
    case "pg-hist": { const id = el.getAttribute("data-rid"); PG.histRow = PG.histRow === id ? null : id; redraw(); break; }
    case "pg-editsess": if (PG.layout === "cal" && PG.calOpen){ PG.calPlan = true; PG.editRow = null; redraw(); break; }
      { PG.mode = "plan"; try { localStorage.setItem("tt.pg.mode", "plan"); } catch (x){} PG.editRow = null; const sid = p.weeks[wi].sessions[si].id; redraw();
      const el = document.getElementById("pg-s-" + sid); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); break; }
    case "pg-mode": if (el.getAttribute("data-v") === "record" && p && modeFor(p.weeks[wi]) === "plan" && !(p.weeks[wi].sessions || []).some(written)){ C.toast("Write a workout first, then record it here"); }
      { // from the floating switch, land on the workout you were looking at (else today's) instead of the top of the page
        const fab = el.hasAttribute("data-fab"), vis = fab && [...document.querySelectorAll("#main .pg-sess")].find(x => x.getBoundingClientRect().bottom > 90);
        let sid = vis && vis.id.replace(/^pg-s-/, "");
        if (fab && !sid){ const f = focusOf(client(PG.clientId), p); if (f && f.weekIndex === wi) sid = f.session.id; }
        PG.draftWeek = null; PG.editRow = null; PG.mode = el.getAttribute("data-v"); try { localStorage.setItem("tt.pg.mode", PG.mode); } catch (x){} if (PG.mode === "plan" && VOICE) VOICE.cancel(); PG.vres = null;
        if (sid) PG.scrollTo = sid; redraw(); }
      break;
    case "pg-mic": {
      if (!VOICE) break;
      if (VOICE.state === "listening"){ VOICE.stop(); break; }
      const s = p.weeks[wi].sessions[si]; if (!s) break;
      PG.rec = recOf(s); PG.vres = null; VOICE.start(voiceContext(s, PG.logs[PG.clientId] || [], PG.rec.lastRow)); break; }
    case "pg-voice-drop": if (PG.vres){ PG.vres.sets.splice(+el.getAttribute("data-i"), 1); redraw(); } break;
    case "pg-voice-x": PG.vres = null; redraw(); break;
    case "pg-voice-save": {
      const R = PG.vres; if (!R) break;
      const sess = p.weeks[wi].sessions, sIdx = sess.findIndex(x => x.id === R.sid); if (sIdx < 0) break;
      let n = 0;
      for (const x of R.sets){
        const rIdx = sess[sIdx].rows.findIndex(r => r.id === x.row_id); if (rIdx < 0) continue;
        const r = sess[sIdx].rows[rIdx];
        const RR = recOf(sess[sIdx]); RR.extra[r.id] = Math.max(RR.extra[r.id] || 0, x.set_no);
        putSet(sIdx, rIdx, x.set_no, { reps: x.reps, weight: x.weight, done: true }, true); n++;
      }
      PG.vres = null; redraw(); C.toast(`Logged ${n} set${n === 1 ? "" : "s"}`); break; }
    case "pg-set-add": { const r = p.weeks[wi].sessions[si].rows[ri], s = p.weeks[wi].sessions[si], d = setsDone(s, r); const RR = recOf(s); RR.extra[r.id] = Math.max(setCount(r), d.total, RR.extra[r.id] || 0) + 1; redraw(); break; }
    case "pg-set-done": {
      const no = +el.getAttribute("data-n"), s = p.weeks[wi].sessions[si], r = s.rows[ri], cur = logMap()[logKey(s.id, r.id, no)] || {};
      const on = !cur.done, patch = { done: on, timed: timedPlan(r) };
      if (on){ // tapping ✓ on an empty set records it as prescribed (or same as the set before)
        const prev = logMap()[logKey(s.id, r.id, no - 1)] || {};
        if (cur.reps == null) patch.reps = repsFor(r, no - 1) ?? prev.reps ?? null;
        if (cur.weight == null) patch.weight = prev.weight ?? (isFinite(parseFloat(r.weight)) ? parseFloat(r.weight) : null);
      }
      putSet(si, ri, no, patch, true); redraw(); break; }
    case "pg-coach": {
      const s=p?.weeks[wi]?.sessions[si]; if(s && el.closest(".pg-sess")?.id==="pg-s-"+s.id) return sessionCoach(p,s,si).act(el);
      break; }
    case "pg-jump": {
      const s = p.weeks[wi].sessions[si], {next} = sessionProgress(s);
      const field = el.closest(".pg-sess").querySelector('input[data-pg="logline"][data-r="' + next + '"]');
      if(!field){
        const section=el.closest(".pg-sess");
        let chosen=section.querySelector(".pg-cells .current");
        if(!chosen&&next>=0){
          const pick=section.querySelector('.pg-other[data-j="'+next+'"]');
          if(pick && section.querySelector(".pg-focus .pg-solid")?.textContent.includes("extra"))pick.click();
          chosen=document.getElementById("pg-s-"+s.id)?.querySelector(".pg-focus .pg-solid");
        }
        if(chosen){chosen.focus({preventScroll:true});chosen.scrollIntoView({block:"center"});}
        break;
      }
      if (field){ field.focus({preventScroll:true}); field.scrollIntoView({block:"center"}); }
      break; }
    case "pg-savewk": { const s = p.weeks[wi].sessions[si]; if (!s || PG.saving || sessionCoach(p,s,si).busy) break;
      if(s.rows.some(r=>r.name && drafts.has(s.id+"|"+r.id))){C.toast("Check the highlighted entry before saving.");break;}
      if(!sessionCoach(p,s,si).lines){ if(!historyReady.has(PG.clientId)) break; PG.saving=s.id;redraw();try{await C.A.programs.saveProgram(p);(PG.savedAt??={})[s.id]=Date.now();}catch{C.toast("Program not saved. Please retry.");}finally{PG.saving=null;redraw();}break;}
      if (s.rows.some(r => r.name && drafts.has(s.id + "|" + r.id))){ C.toast("Check the highlighted entry before saving."); redraw(); break; }
      for (const inp of el.closest(".pg-sess").querySelectorAll('input[data-pg="logline"]')){ const ri2 = +inp.getAttribute("data-r"); clearTimeout(typeTimers[si + "|" + ri2 + "|" + wi]); if (inp.value.trim() && commitLine(si, ri2, inp.value) === false){ redraw(); return; } }
      const rows = (PG.logs[PG.clientId] || []).filter(l => l.session_id === s.id).map(({ source, updated_at, user_id, ...row }) => row);
      const revision = logRevision.get(s); PG.saving = s.id; redraw();
      Promise.all([rows.length ? C.A.programs.saveLogs(rows, p.shared ? p.ownerId : undefined) : null, p.shared ? null : C.A.programs.saveProgram(p)])
        .then(() => { if (logRevision.get(s) === revision) (PG.savedAt = PG.savedAt || {})[s.id] = Date.now(); })
        .catch(() => C.toast("Couldn't save. Check your connection and tap Save again."))
        .finally(() => { PG.saving = null; redraw(); });
      break; }
    case "pg-asplanned": { if(el.closest('td').querySelector('.pg-login')?.value.trim())break;
      const r = p.weeks[wi].sessions[si].rows[ri]; const n = Math.max(1, setCount(r) || 1), w = num(r.weight);
      commitLine(si, ri, fmtSetLog(Array.from({ length: n }, (_, k) => ({ reps: repsFor(r, k), weight: w, timed: timedPlan(r) })))); redraw(); break; }
    case "pg-layout": {
      const v = el.getAttribute("data-v"); if (v === "cal" && PG.layout === "cal") break;
      const save = () => { PG.layout = v; try { localStorage.setItem("tt.pg.layout", v); } catch (x){} };
      const c = client(PG.clientId), p = P();
      if (v === "days" && PG.layout === "days"){ // already on a day view: Today jumps back to today's workout
        const f = focusOf(c, p); if (!f) break; PG.week = f.weekIndex; PG.scrollTo = f.session.id; redraw(); break; }
      if (v === "days"){ // Calendar → today: zoom into today's (or the next) workout
        const f = focusOf(c, p), sid = f && f.session.id;
        const from = sid && (document.querySelector(`#main .pg-cal-s[data-sid="${sid}"]`) || document.querySelector("#main .pg-cal-d.today"));
        zoom(from, () => { save(); if (f){ PG.week = f.weekIndex; } PG.scrollTo = null; PG.repeat = null; redraw(); }, () => sid && document.getElementById("pg-s-" + sid));
      } else { // day → Calendar: shrink the workout you're looking at back into its day
        const vis = [...document.querySelectorAll("#main .pg-sess")].find(x => x.getBoundingClientRect().bottom > 90), sid = vis && vis.id.replace(/^pg-s-/, "");
        zoom(vis, () => { save(); PG.calFor = p && p.id; PG.scrollTo = null; redraw(); }, () => sid ? document.querySelector(`#main .pg-cal-s[data-sid="${sid}"]`) : document.querySelector("#main .pg-cal-d.today"));
      }
      break; }
    case "pg-cal-write": {
      const index=+el.dataset.w, day=+el.dataset.d;
      if(!p||p.shared||p.imported||p.status==="archived")break;
      PG.calOpen=null; clearUnusedBlank();
      const count=p.weeks.length;
      PG.week=index; PG.repeat=null; PG.editRow=null; PG.qa=null;
      while(p.weeks.length<=index)p.weeks.push(newWeek("Week "+(p.weeks.length+1)));
      const sessions=p.weeks[index].sessions;
      const dt=weekDates(p,index).find(d=>d.getDay()===day);
      // Reopen an unfinished blank if tapped twice. Adding an exercise triggers autosave.
      let blank=sessions.find(x=>hasDay(x)&&+x.day===day&&!x.homework&&!x.notes&&!x.rows.length&&!x.wasSession);
      if(!blank){
        blank=newSession(dt.toLocaleDateString(undefined,{weekday:"long"})+" workout");
        blank.day=day; sessions.push(blank);
        calendarBlank={p,blank,week:p.weeks[index],count,initial:blank.name};
      }
      PG.calOpen=blank.id; PG.calAt=ymd(dt); PG.calPlan=true;
      redraw();
      const field=document.getElementById("pg-co-"+blank.id)?.querySelector('input[data-pg="qa"]');
      field?.scrollIntoView({block:"center",inline:"center"});
      field?.focus({preventScroll:true});
      break; }
    case "pg-cal-step": { // ‹ This week › — glide to the neighbouring week
      const secs = [...document.querySelectorAll("#main .pg-cal-w")], d = +el.getAttribute("data-d"); if (!secs.length) break;
      const top = el.closest(".pg-cal-step").getBoundingClientRect().bottom + 4;
      let cur = secs.findIndex(x => x.getBoundingClientRect().bottom > top + 40); if (cur < 0) cur = secs.length - 1;
      const to = d === 0 ? (document.querySelector("#main .pg-cal-w.now") || secs[0]) : secs[Math.max(0, Math.min(secs.length - 1, cur + d))];
      window.scrollBy({ top: to.getBoundingClientRect().top - top, behavior: "smooth" }); break; }
    case "pg-cal-go": if (el.getAttribute("data-sid") && PG.layout === "cal"){ // open it right there in its day; tap another to switch
        const sid = el.getAttribute("data-sid"); PG.calOpen = sid; PG.calAt = el.getAttribute("data-k"); PG.calPlan = false; PG.week = +el.getAttribute("data-w"); PG.repeat = null; redraw();
        setTimeout(() => { const o = document.getElementById("pg-co-" + sid), d = o && o.closest(".pg-cal-d"), row = d && d.closest(".pg-cal-days");
          if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = d.offsetLeft - row.offsetLeft - 4;
          if (o){ const r = o.getBoundingClientRect(); if (r.top < 80 || r.top > innerHeight * 0.6) o.scrollIntoView({ block: "start", behavior: "smooth" }); } }, 30);
        break; }
      { const sid = el.getAttribute("data-sid"), go = () => { padWeeks(P(), +el.getAttribute("data-w")); PG.layout = "days"; try { localStorage.setItem("tt.pg.layout", "days"); } catch (x){} PG.week = +el.getAttribute("data-w"); PG.scrollTo = sid ? null : "top"; PG.repeat = null; redraw(); };
      if (sid) zoom(el, go, () => document.getElementById("pg-s-" + sid)); else go(); break; }
    case "pg-cal-close": PG.calOpen = null; PG.calPlan = false; redraw(); break;
    case "pg-cal-other": { const pid = el.getAttribute("data-pid"), sid = el.getAttribute("data-sid");
      PG.progId = pid; PG.calOpen = sid; PG.calAt = el.getAttribute("data-k"); PG.calPlan = false; PG.week = +el.getAttribute("data-w"); PG.calFor = pid; redraw();
      setTimeout(() => { const o = document.getElementById("pg-co-" + sid); if (o){ const r = o.getBoundingClientRect(); if (r.top < 80 || r.top > innerHeight * 0.6) o.scrollIntoView({ block: "start", behavior: "smooth" }); } }, 30); break; }
    case "pg-cal-rec": PG.calPlan = false; redraw(); break;
    case "pg-log": PG.logFor = { w: wi, s: si }; logSheet(); break;
    case "pg-logsave": {
      const s = p.weeks[PG.logFor.w].sessions[PG.logFor.s], date = valIn("lg-date") || today(), byKey = {};
      document.querySelectorAll("[data-lg]").forEach(i => { const k = i.getAttribute("data-lg"); const o = byKey[k] || (byKey[k] = {}); o[i.getAttribute("data-f")] = i.type === "checkbox" ? i.checked : i.value; });
      const names = Object.fromEntries(s.rows.map(r => [r.id, r.name]));
      const rows = Object.entries(byKey).filter(([, v]) => v.done || v.reps !== "" || v.weight !== "").map(([k, v]) => { const [row_id, set] = k.split("|");
        return { program_id: p.id, session_id: s.id, row_id, set_no: +set, client_id: p.clientId, ex_name: names[row_id] || "", reps: num(v.reps), weight: num(v.weight), done: !!v.done || num(v.reps) != null, logged_on: date }; });
      try { await C.A.programs.saveLogs(rows, p.shared ? p.ownerId : undefined); C.closeModal(); C.toast("Logged"); loadClient(PG.clientId); } catch (x){ C.toast("Couldn't save the log"); }
      break; }
    case "pg-vid": videoSheet(el.getAttribute("data-id")); break;
    case "pg-exnew": PG.edEx = { name: "", sets: "", reps: "" }; PG.confirm = null; exSheet(); break;
    case "pg-exedit": PG.edEx = JSON.parse(JSON.stringify((PG.lib || []).find(x => x.id === el.getAttribute("data-id")) || {})); exSheet(); break;
    case "pg-exrmvid": { const e = PG.edEx; if (e.videoPath){ C.A.programs.deleteVideo(e.videoPath).catch(() => {}); delete e.videoPath; } exSheet(); break; }
    case "pg-exsave": {
      const e = { ...PG.edEx, name: valIn("ex-name").trim(), muscle: valIn("ex-muscle").trim(), equipment: valIn("ex-eq").trim(), sets: valIn("ex-sets").trim(), reps: valIn("ex-reps").trim(), cues: valIn("ex-cues").trim(), videoUrl: valIn("ex-url").trim() };
      if (!e.name){ C.toast("Add a name"); break; }
      if (!e.id) e.id = pid("ex");
      const f = document.getElementById("ex-file"), file = f && f.files && f.files[0];
      el.disabled = true;
      try {
        if (file){
          if (file.size > 52428800){ C.toast("That video is over 50 MB. Trim it or use a YouTube link."); el.disabled = false; break; }
          el.textContent = "Uploading…";
          const up = await C.A.programs.uploadVideo(file);
          if (e.videoPath) C.A.programs.deleteVideo(e.videoPath).catch(() => {});
          e.videoPath = up.path; if (up.localUrl) e.localUrl = up.localUrl;
        }
        delete e.localUrl;
        await C.A.programs.saveExercises([e]);
        if (file && PG.edEx.localUrl === undefined) {}
        const i = PG.lib.findIndex(x => x.id === e.id); if (i >= 0) PG.lib[i] = e; else PG.lib.push(e);
        PG.edEx = null; C.closeModal(); C.toast("Saved"); redraw();
      } catch (x){ C.toast("Couldn't save: " + (x.message || "try again")); el.disabled = false; el.textContent = "Save"; }
      break; }
    case "pg-exdel": { const id = PG.edEx.id, path = PG.edEx.videoPath; PG.lib = PG.lib.filter(x => x.id !== id); PG.edEx = null; C.closeModal(); redraw();
      C.A.programs.deleteExercise(id).then(() => { if (path) C.A.programs.deleteVideo(path).catch(() => {}); C.toast("Deleted"); }).catch(() => C.toast("Couldn't delete")); break; }
    case "pg-lsplit": { // count this spelling on its own again
      const n = el.getAttribute("data-n") || "", raw = n.trim().toLowerCase().replace(/\s+/g, " "), cur = merges(), next = { ...cur };
      const g = Object.values(liftGroups(PG.logs[PG.clientId] || [], cur)).find(e => e.names[n]); if (!g) return true;
      if (cur[raw] && cur[raw] !== "=" && autoLiftKey(raw) !== g.key) delete next[raw]; else next[raw] = "=";
      if (g.name === n) PG.lift = g.order.filter(x => x !== n)[0] || n; // keep the rest on screen
      saveMerges(next, `“${n}” counts on its own now`); return true; }
    case "pg-addmeas": {
      const c = client(PG.clientId);
      const m = { client_id: c.id, taken_on: valIn("pg-m-date") || today(), weight: num(valIn("pg-m-w")), triceps: num(valIn("pg-m-tri")), abdomen: num(valIn("pg-m-abd")), suprailiac: num(valIn("pg-m-sup")), thigh: num(valIn("pg-m-thi")), source: "trainer" };
      if ([m.weight, m.triceps, m.abdomen, m.suprailiac, m.thigh].every(v => v == null)){ C.toast("Enter a weight or skinfolds"); break; }
      m.body_fat = bodyFat4(m, c.sex, ageOn(c.birthYear, m.taken_on));
      try { await C.A.programs.saveMeasurement(m); C.toast("Measurement saved"); loadClient(c.id); } catch (x){ C.toast("Couldn't save"); }
      break; }
    case "pg-delmeas": { const id = el.getAttribute("data-id"), cid = PG.clientId; PG.meas[cid] = PG.meas[cid].filter(m => String(m.id) !== id); redraw(); C.A.programs.deleteMeasurement(id).catch(() => C.toast("Couldn't delete")); break; }
    case "pg-share": shareSheet(); break;
    case "pg-cwdel": { const id = el.getAttribute("data-id"), cid = PG.clientId; try { await C.A.programs.deleteClientWorkout(id); PG.cw[cid] = (PG.cw[cid] || []).filter(w => w.id !== id); C.toast("Removed from their calendar"); } catch (x){ C.toast("Couldn't remove it"); } redraw(); break; }
    case "pg-ca-make": case "pg-ca-copy": case "pg-ca-off": await accessAct(el, { A: C.A, store: PG.access, clientOf: client, redraw: shareSheet, toast: C.toast, prefix: "pg-ca-" }); break;
    case "pg-mail": {
      const c = client(PG.clientId), s = p.weeks[wi].sessions[si];
      if (!c.email){ C.toast(`Add ${c.name.split(" ")[0]}'s email first (Workout emails, above)`); const f = document.querySelector('#main [data-pg="cemail"]'); if (f) f.focus(); break; }
      if (!(s.rows || []).some(r => r.name)){ C.toast("Add exercises to this session first"); break; }
      el.disabled = true; el.textContent = "Sending…";
      try {
        clearTimeout(timers[p.id]); await C.A.programs.saveProgram(p);   // make sure the latest edits are what gets sent
        const r = await C.A.programs.emailWorkout({ clientId: c.id, programId: p.id, sessionId: s.id });
        C.toast(r.status === "sent" ? `Emailed “${s.name}” to ${c.email}` : r.status === "queued" ? "Saved to your outbox. It sends once email is switched on." : "Couldn't send. Check the email address.");
      } catch (x){ C.toast(x.message || "Couldn't send"); }
      el.disabled = false; el.textContent = "✉ Email"; break; }
    case "pg-ai": PG.ai = { clientId:PG.clientId,program:p,mode: el.getAttribute("data-mode"), step: "form", week: wi, session: el.getAttribute("data-s") != null ? si : null, direction: "", notes: "" }; aiSheet(); break;
    case "pg-ai-dir": PG.ai.notes = valIn("ai-notes"); PG.ai.direction = el.getAttribute("data-k"); aiSheet(); break;
    case "pg-ai-go": aiRun(); break;
    case "pg-ai-back": PG.ai.step = "form"; aiSheet(); break;
    case "pg-ai-accept": el.disabled = true; aiAccept(el.getAttribute("data-how")).catch(() => { el.disabled = false; C.toast("Couldn't add it"); }); break;
    case "pg-sharetr": PG.shareList = null; trainerShareSheet(); C.A.programs.sharing.list(p.id).then(l => { PG.shareList = l; trainerShareSheet(); }).catch(() => { PG.shareList = []; trainerShareSheet(); }); break;
    case "pg-sharetr-add": {
      const email = valIn("pg-tr-email").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ C.toast("Enter their Google email"); break; }
      const c = client(PG.clientId);
      try { await C.A.programs.sharing.add(p, email, c.name, (C.S.prof && C.S.prof.trainerName) || ""); PG.shareList = await C.A.programs.sharing.list(p.id); C.toast("Shared"); } catch (x){ C.toast("Couldn't share: " + (x.message || "try again")); }
      trainerShareSheet(); break; }
    case "pg-sharetr-rm": { const email = el.getAttribute("data-e"); try { await C.A.programs.sharing.remove(p.id, email); PG.shareList = (PG.shareList || []).filter(x => x.shared_email !== email); C.toast("Stopped sharing"); } catch (x){ C.toast("Couldn't remove"); } trainerShareSheet(); break; }
    case "pg-leave": { await C.A.programs.sharing.leave(p.ownerId, p.id).catch(() => {}); PG.shared = PG.shared.filter(x => x.id !== p.id); PG.clientId = null; redraw(); break; }
    case "pg-linkmake": { const id = PG.clientId; try { PG.link[id] = await C.A.programs.link.create(id); } catch (x){ C.toast("Couldn't create the link"); } shareSheet(); redraw(); break; }
    case "pg-linkoff": { const id = PG.clientId; try { await C.A.programs.link.revoke(id); PG.link[id] = false; C.toast("Link turned off"); } catch (x){ C.toast("Couldn't turn it off"); } shareSheet(); redraw(); break; }
    case "pg-linkcopy": { const t = document.getElementById("pg-link"); try { await navigator.clipboard.writeText(t.value); C.toast("Link copied"); } catch (x){ t.select(); } break; }
  }
}

function onInput(t){
  wkFrom(t);
  const k = t.getAttribute("data-pg"); if (!k) return false;
  const f = t.getAttribute("data-f"), si = +t.getAttribute("data-s"), ri = +t.getAttribute("data-r");
  if (k === "roster"){ filterRoster(t.value); return true; }
  if (k === "libq"){ PG.libQ = t.value; const pos = t.selectionStart; redraw(); const n = document.getElementById("pg-libq"); if (n){ n.focus(); try { n.setSelectionRange(pos, pos); } catch (x){} } return true; }
  if (k === "calc" || k === "who"){ updateBfPreview(); return true; }
  if (k === "exurl"){ const pv = document.getElementById("ex-prev"); if (pv) pv.innerHTML = t.value.trim() ? videoEmbed(t.value.trim()) : ""; return true; }
  if (k === "qa"){ if (PG.qa && PG.qa.si !== +t.getAttribute("data-s")) PG.qa = null; if (PG.qa) PG.qa.hi = 0; qaRender(+t.getAttribute("data-s")); return true; }
  if (k === "logline"){ const p = P(), r = p && p.weeks[PG.week].sessions[si].rows[ri], el = r && document.getElementById("pg-lp-" + r.id);
    // Save as you type (a second after you stop), so nothing waits on leaving the box.
    const key = si + "|" + ri + "|" + PG.week, wk = PG.week, v = t.value; clearTimeout(typeTimers[key]);
    const session = p.weeks[wk].sessions[si];
    logRevision.set(session, (logRevision.get(session) || 0) + 1);
    if (PG.savedAt) delete PG.savedAt[session.id];
    const bar = t.closest(".pg-sess").querySelector(".pg-recbar");
    const save = bar.querySelector(".pg-saved");
    if (save){ save.classList.replace("pg-saved","primary"); save.textContent = "Save"; }
    t.setAttribute("aria-invalid", "false");
    t.closest("td").querySelector(".pg-invalid")?.remove();
    typeTimers[key] = setTimeout(() => {
      if (PG.week !== wk || P() !== p || p.weeks[wk]?.sessions[si] !== session || session.rows[ri] !== r) return;
      // Clearing is intentional only on change or Enter, never during a typing pause.
      if (!v.trim()) return;
      const invalid = commitLine(si, ri, v) === false;
      if (invalid && preview) preview.textContent = "Entry not saved. Try 215x3 or 30s.";
      t.setAttribute("aria-invalid", String(invalid));
      const {done,total,next} = sessionProgress(session);
      bar.querySelector('[role="status"]').textContent = done + "/" + total + " sets";
      const jump = bar.querySelector(".pg-jump");
      jump.disabled = next < 0; jump.textContent = next < 0 ? "✓ Done" : "Next set ↓";
    }, 1000);
    const preview=t.closest('td').querySelector('.pg-typed-preview');
    if(preview)preview.textContent=typedPreview(v,r);
    const fill=t.closest('td').querySelector('[data-act="pg-asplanned"]');
    if(fill)fill.hidden=!!v.trim();
    return true; }
  if (k === "set"){ const v = t.value === "" ? null : Number(t.value); putSet(+t.getAttribute("data-s"), +t.getAttribute("data-r"), +t.getAttribute("data-n"), { [t.getAttribute("data-f")]: v }); return true; }
  const p = P(); if (!p) return true;
  if (k === "prog"){ p[f] = t.value; saveSoon(p); return true; }
  if (k === "week"){ p.weeks[PG.week][f] = t.value; saveSoon(p); return true; }
  if (k === "sess" && t.type !== "checkbox"){ p.weeks[PG.week].sessions[si][f] = t.value; saveSoon(p); return true; }
  if (k === "row" && f === "sr"){ Object.assign(p.weeks[PG.week].sessions[si].rows[ri], parseSetsReps(t.value)); saveSoon(p); return true; }
  if (k === "row"){ p.weeks[PG.week].sessions[si].rows[ri][f] = t.value; saveSoon(p); return true; }
  return false;
}
const typeTimers = {};
// A blur triggered by a tap fires before the button click. Keep the target
// mounted until the pointer is released, then refresh if still on this screen.
let pressing=false, changedField=null;
function updateAfterChange(field){
  if(pressing){changedField=field;return;}
  setTimeout(()=>{ if(field.isConnected)redraw(); },0);
}
function finishPress(){
  pressing=false;
  if(changedField){updateAfterChange(changedField);changedField=null;}
}
function onChange(t){
  wkFrom(t);
  const k = t.getAttribute("data-pg"); if (!k) return false;
  const si = +t.getAttribute("data-s"), ri = +t.getAttribute("data-r");
  if (k === "recdate"){ // moving the date moves every set already recorded for this session
    const p = P(), S = p && p.weeks[PG.week].sessions[si]; if (!S) return true;
    recOf(S).date = t.value || today();
    if(p.coachBook?.[S.id]){p.coachBook[S.id].date=recOf(S).date;saveSoon(p);}
    if(PG.savedAt)delete PG.savedAt[S.id];
    { const s = p.weeks[PG.week].sessions[si]; for (const l of (PG.logs[PG.clientId] || []).filter(x => x.session_id === s.id)){ const ri = s.rows.findIndex(r => r.id === l.row_id); if (ri >= 0) putSet(si, ri, l.set_no, {}, true); } }
    redraw();
    return true; }
  if (k === "logline"){ clearTimeout(typeTimers[si + "|" + ri + "|" + PG.week]); commitLine(si, ri, t.value); updateAfterChange(t); return true; }
  if (k === "prog" && t.getAttribute("data-f") === "startDate"){ redraw(); return true; }
  if (k === "wkstart"){ // which day a week starts on: this program, and the default for new ones
    const p = P(); if (!p || p.shared) return true; p.weekStart = +t.value; saveSoon(p);
    C.saveProfile({ weekStart: +t.value }).catch(() => {}); PG.calFor = null; redraw(); return true; }
  if (k === "tcfile"){
    const f = t.files && t.files[0]; if (!f) return true;
    f.text().then(txt => {
      const T = PG.tc = { cont: PG.tc && PG.tc.cont };
      try {
        T.parsed = parseTrueCoach(txt);
        if (!T.parsed.workouts.length){ T.error = "No workouts found. Use the .txt file from TrueCoach's workout Export."; return tcSheet(); }
        T.conv = truecoachToProgram(T.parsed, { clientId: PG.clientId, name: "TrueCoach history", libByName: libByName() });
      } catch (e){ T.error = "Couldn't read that file."; }
      tcSheet();
    });
    return true; }
  if (k === "sessday"){ mutate(p => { const s = p.weeks[PG.week].sessions[si]; if (t.value === "") delete s.day; else s.day = +t.value; }); return true; }
  if (k === "progsel"){ PG.progId = t.value; PG.week = 0; redraw(); return true; }
  if (k === "wmail"){ const c = client(PG.clientId); C.saveClient({ ...c, workoutEmail: t.value }).then(() => { C.toast(t.value === "off" ? "Workout emails off" : c.email ? "Workout emails on" : `On. Add ${c.name.split(" ")[0]}'s email so they can go out.`); redraw(); }).catch(() => {}); return true; }
  if (k === "cemail"){ const c = client(PG.clientId), v = t.value.trim();
    if (v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)){ C.toast("That email doesn't look right"); return true; }
    if (v !== (c.email || "")) C.saveClient({ ...c, email: v }).then(() => C.toast("Email saved")).catch(() => {}); return true; }
  if (k === "heqnote"){ const c = client(PG.clientId), v = t.value.trim().slice(0, 300); if (c && !c.shared && (c.homeEquipmentNote || "") !== v) saveHomeEq(c, Array.isArray(c.homeEquipment) ? c.homeEquipment : [], v).then(() => C.toast("Saved")).catch(() => {}); return true; }
  if (k === "cnotes"){ const c = client(PG.clientId); if (c && !c.shared && (c.programNotes || "") !== t.value){ C.saveClient({ ...c, programNotes: t.value.trim() }).then(() => C.toast("Notes saved")).catch(() => {}); } return true; }
  if (k === "lift"){ PG.lift = t.value; redraw(); return true; }
  if (k === "lmerge"){ // fold every spelling of the picked lift into the one on screen
    const logs = PG.logs[PG.clientId] || [], G = liftGroups(logs, merges()), from = G[t.value], to = Object.values(G).find(e => e.name === PG.lift);
    if (!from || !to) return true; const next = { ...merges() };
    for (const n of Object.keys(from.names)) next[n.trim().toLowerCase().replace(/\s+/g, " ")] = to.key;
    saveMerges(next, `“${from.name}” now counts as ${to.name}`); return true; }
  if (k === "runfile"){ const f = t.files; if (f && f.length) runFiles(f); t.value = ""; return true; }
  if (k === "who"){ const c = client(PG.clientId); C.saveClient({ ...c, sex: valIn("pg-sex"), birthYear: num(valIn("pg-by")) }).catch(() => {}); return true; }
  const p = P(); if (!p) return true;
  if (k === "sess" && t.type === "checkbox"){ mutate(p => { const x = p.weeks[PG.week].sessions[si]; x.homework = t.checked; if (!t.checked) delete x.wasSession; }); return true; }
  if (k === "row" && t.getAttribute("data-f") === "sr"){ setTimeout(() => redraw(), 0); return true; } // show it tidied: "8,8,6" -> "3x8,8,6"
  // Wait a tick so focus has moved to the next field first; the redraw then keeps you there.
  if (k === "row" && t.getAttribute("data-f") === "name"){ setTimeout(() => mutate(p => { const r = p.weeks[PG.week].sessions[si].rows[ri]; if (!r) return; fillFromLibrary(r); ensureInLibrary([r]); }), 0); return true; }
  return true;
}
function updateBfPreview(){
  const c = client(PG.clientId), el = document.getElementById("pg-bf"); if (!c || !el) return;
  const sex = valIn("pg-sex") || c.sex, by = valIn("pg-by") || c.birthYear;
  const bf = bodyFat4({ triceps: valIn("pg-m-tri"), abdomen: valIn("pg-m-abd"), suprailiac: valIn("pg-m-sup"), thigh: valIn("pg-m-thi") }, sex, ageOn(by, valIn("pg-m-date")));
  el.innerHTML = bf != null ? `Body fat ≈ <b>${bf}%</b>` : "Body fat appears when all four sites, sex and birth year are filled in.";
}

const CSS = `
#main .pg-copy-direct{flex:none;padding:5px 10px;min-height:35px;background:var(--accent-soft);color:var(--accent);border:0}
#main .pg-mhead .pg-copy-direct{padding:4px 6px}
#main .pg-mhead{gap:4px}
#main .pg-mhead .pg-day{max-width:88px}
.pg-card-copy{display:grid;gap:3px;min-width:0}
.pg-card-copy .pg-copy-direct{width:100%;justify-content:center}
#main .pg-card-copy .pg-copy-direct{min-height:29px;font-size:12px}
#main .pg-step{background:var(--accent-soft);color:var(--accent);min-height:35px;padding:5px 8px;border:0}
#main .pg-type .card-h>.pg-row:has(.pg-step){display:flex;flex-wrap:wrap;gap:5px}
#main .pg-type .card-h>.pg-row:has(.pg-step) .pg-sname{flex:1 1 96px;min-width:86px}
@media(max-width:480px){
  #main .pg-type .card-h>.pg-row:has(.pg-step) .pg-sname{flex-basis:100%;width:100%!important}
  #main .pg-type .card-h>.pg-row:has(.pg-step) button{flex:1;justify-content:center}
}
.pg-cycle{box-sizing:border-box;width:min(94vw,460px)}
.pg-cycle .pg-choice{border:1px solid var(--line);text-align:left;display:grid;gap:6px;padding:16px;font-size:16px;background:var(--surface2)}
.pg-cycle .pg-choice small{line-height:1.45;font-weight:400}
.pg-cycle .pg-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
.pg-cycle .pg-days button{padding:0;font-size:12px;color:var(--ink);background:var(--surface2);min-height:42px}
.pg-cycle .pg-days button[aria-pressed=true]{background:var(--accent);color:var(--accent-ink)}
.pg-cycle .pg-lifts{padding:10px 0;border-top:1px solid var(--line)}
.pg-cycle .pg-pair{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:10px;font-size:13px}
.pg-cycle textarea{box-sizing:border-box;resize:vertical}
.pg-cycle .pg-change{display:grid;gap:2px;padding:9px 0;border-top:1px solid var(--line);font-size:14px}
.pg-cycle .pg-change span{color:var(--accent)}
.pg-cycle section,.pg-cycle details{min-width:0;overflow-wrap:anywhere}
.pg-cycle summary{cursor:pointer;font-weight:bold;padding:10px 0}
.pg-cycle [role=alert]{color:#f69477}
.pg-cycle [role=alert]:empty{display:none}
#main .pg-draft{color:var(--accent);background:var(--accent-soft);border-color:transparent;min-height:38px}
#main:has(.pg-clipbar) .pg-fab{position:static;justify-content:flex-end}
.pg-new-date{display:block;width:100%;border:1px dashed var(--line);border-radius:8px;background:transparent;color:var(--muted);padding:6px 1px;font:inherit;font-weight:600;font-size:12px;min-height:34px;cursor:pointer}
.pg-cal-d.today .pg-new-date,.pg-new-date:hover,.pg-new-date:focus-visible{color:var(--accent);background:var(--accent-soft);border-color:var(--accent)}
@media(max-width:760px){.pg-cal-d:not(.has) .pg-new-date span{display:none}.pg-cal-d:not(.has) .pg-new-date{font-size:19px}.pg-new-date{min-height:40px}}
#main .pg-clipbar small,#main .pg-clipbar b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#main .pg-clipbar small{color:var(--muted);font-size:11px}
#main .pg-clipbar button{flex:none;min-height:38px;padding:5px 9px}
#main .pg-clipbar span{flex:1}
#main .pg-paste{min-height:36px;display:grid;place-items:center;padding:0;font-size:12px}
#main .pg-paste:focus-visible{outline:2px solid var(--accent)}
#main .pg-cal-d:has(.pg-paste):not(.has){flex-basis:66px}
#main:has(.pg-clipbar){padding-bottom:145px}
#main .pg-clipbar{right:14px;left:14px;max-width:420px;margin:auto}
.pg-transfer .pg-weight-option:not([hidden]){display:flex;align-items:center;gap:10px}
.pg-transfer .pg-weight-option input{width:18px;height:18px;margin:0}
.pg-transfer .pg-fastdates{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.pg-transfer .pg-fastdates button{background:var(--surface2)}
.pg-transfer .pg-destination{color:var(--muted);line-height:1.5}
.pg-transfer select,.pg-transfer input{box-sizing:border-box;min-width:0}
.pg-transfer form>label{min-width:0;font-size:13px}
.pg-transfer form{gap:11px}
.pg-transfer[open]{max-height:92dvh;overflow:auto}
.pg-transfer .pg-solid:disabled{opacity:.55}
@media(max-width:420px){#main .pg-sess .pg-copy-direct{padding:4px 7px}#main .pg-type .pg-recdots{min-width:auto;padding:5px}}

.pg-lbl{min-width:34px}
.pg-link,.pg-link-sp{width:26px;height:26px;flex:none}
.pg-link{display:grid;place-items:center;border:1px dashed var(--line);border-radius:7px;background:none;color:var(--muted);cursor:pointer;opacity:.7}
.pg-link:hover,.pg-link:focus-visible{opacity:1;color:var(--ink);border-style:solid}
.pg-link.on{opacity:1;border-style:solid;color:var(--g,var(--accent));border-color:color-mix(in srgb,var(--g,var(--accent)) 55%,var(--line));background:color-mix(in srgb,var(--g,var(--accent)) 12%,transparent)}
.pg-qa{display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap}
.pg-qa-box{position:relative;flex:1;min-width:220px}
.pg-qa-in{width:100%;padding:9px 12px;font-size:14.5px;border-style:dashed}
.pg-qa-in:focus{border-style:solid}
.pg-qa-list{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:30;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);max-height:320px;overflow:auto;padding:4px}
.pg-qa-it{display:flex;justify-content:space-between;gap:10px;align-items:baseline;padding:8px 10px;border-radius:7px;cursor:pointer}
.pg-qa-it.on,.pg-qa-it:hover{background:var(--surface2)}
.pg-ss{display:inline-flex;align-items:center;gap:5px}
.pg-ss.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.pg-qa-hint{margin-top:-6px}
.pg-emptyhint{padding:4px 2px}
.pg-gripcell{width:28px;padding-right:0!important}
.pg-grip,.pg-bgrip{touch-action:none;cursor:grab;border:0;background:none;color:var(--muted);border-radius:6px;line-height:1;user-select:none;-webkit-user-select:none}
.pg-grip{font-size:18px;padding:6px 4px}
.pg-grip:hover,.pg-bgrip:hover,.pg-grip:focus-visible,.pg-bgrip:focus-visible{color:var(--ink);background:var(--surface2)}
.pg-grpcell{display:flex;align-items:center;gap:3px}
.pg-bgrip{font-size:13px;font-weight:700;width:20px;height:30px;color:var(--g,var(--muted));background:color-mix(in srgb,var(--g,var(--muted)) 14%,transparent)}
.pg-bgrip-sp{display:inline-block;width:20px}
.pg-dragging{opacity:.45}
.pg-dragging td{background:color-mix(in srgb,var(--accent) 8%,transparent)}
tr.pg-drop-before td{box-shadow:inset 0 3px 0 var(--accent)!important}
tr.pg-drop-after td{box-shadow:inset 0 -3px 0 var(--accent)!important}
.pg-sess.pg-mini tr.pg-g.pg-drop-before{box-shadow:inset 0 3px 0 var(--accent),inset 3px 0 0 var(--g,transparent)}
.pg-sess.pg-mini tr.pg-g.pg-drop-after{box-shadow:inset 0 -3px 0 var(--accent),inset 3px 0 0 var(--g,transparent)}
.pg-rhead{display:flex;align-items:flex-start;gap:2px}
.pg-rhead .pg-logname{flex:1;min-width:0}
.pg-rgrip{margin:0 2px 0 -8px;padding:4px 3px!important}
body.pg-is-dragging,body.pg-is-dragging *{cursor:grabbing!important;user-select:none!important;-webkit-user-select:none!important}
.pg-savebtn{margin-left:auto}
.pg-savebtn.pg-saved{color:var(--pos);border-color:color-mix(in srgb,var(--pos) 45%,transparent)}
.pg-recbar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:color-mix(in srgb,var(--accent) 10%,var(--surface));border:1px solid color-mix(in srgb,var(--accent) 40%,var(--line));border-radius:10px;padding:8px 12px}
.pg-weekbar{flex-wrap:nowrap;align-items:center}
.pg-weekbar .pg-weeks{flex:1;min-width:0;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;scroll-snap-type:x proximity}
.pg-weekbar .pg-weeks::-webkit-scrollbar{display:none}
.pg-weekbar .pg-weeks>button{flex:0 0 auto;scroll-snap-align:start}
.pg-layout{flex:0 0 auto}
.pg-start{display:inline-flex;align-items:center;gap:6px;margin-left:auto}
.pg-start .pg-in{width:auto}
.pg-sess{scroll-margin-top:72px}
.pg-cal{display:grid;gap:12px}
.pg-cal-w{scroll-margin-top:72px}
.pg-cal-w.now{border-color:color-mix(in srgb,var(--accent) 45%,var(--line))}
.pg-cal-w h3{margin:0;font-size:15px}
.pg-cal-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.pg-cal-d{min-height:92px;border:1px solid var(--line);border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:6px;background:var(--bg);min-width:0}
.pg-cal-d.past{opacity:.78}
.pg-cal-d.today{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
.pg-cal-dn{display:flex;align-items:baseline;gap:5px;font-size:12px;color:var(--muted)}
.pg-cal-dn b{font-size:15px;color:var(--ink)}
.pg-cal-d.today .pg-cal-dn b{color:var(--accent)}
.pg-cal-s{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:3px;width:100%;border-radius:8px;padding:6px 7px;background:var(--surface);border:1px solid var(--line);font-size:12px;line-height:1.3}
.pg-cal-s:hover,.pg-cal-s:focus-visible{border-color:var(--accent);outline:none}
.pg-cal-s:focus-visible{box-shadow:0 0 0 2px var(--accent)}
.pg-cal-s.done{background:color-mix(in srgb,var(--pos) 9%,var(--surface));border-color:color-mix(in srgb,var(--pos) 45%,var(--line))}
.pg-cal-s.done i{font-style:normal;color:var(--pos);font-weight:700;margin-right:4px}
.pg-cal-s.hw{border-style:dashed}
.pg-cal-t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pg-cal-ex{display:flex;gap:5px;align-items:center;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pg-cal-ex .gchip{min-width:22px;font-size:10px;padding:0 4px;flex:0 0 auto}
.pg-cal-n{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.pg-cal-ex .muted{padding-left:4px;flex:0 0 auto}
.pg-cal-gap{all:unset;cursor:pointer;font-size:12px;border:1px dashed var(--line);border-radius:8px;padding:6px 7px;color:var(--ink)}
.pg-cal-gap:hover,.pg-cal-gap:focus-visible{border-color:var(--accent)}
/* One workout open on the calendar: its day widens and comes forward, the other days narrow to summaries. */
.pg-cal-days.editing:has(.pg-cal-d.open){grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.pg-cal-days.editing .pg-cal-d.open{grid-column:span 3;padding:8px;border-color:var(--accent);box-shadow:0 10px 28px rgba(0,0,0,.28),0 0 0 1px var(--accent);position:relative;z-index:1;background:var(--surface)}
.pg-cal-days.editing .pg-cal-d:not(.open) .pg-cal-s{opacity:.85}
.pg-cal-days.editing .pg-cal-d:not(.open) .pg-cal-s:hover{opacity:1}
.pg-cal-open{display:flex;flex-direction:column;gap:6px;min-width:0}
.pg-cal-obar{display:flex;align-items:center;gap:6px;justify-content:flex-end}
.pg-cal-obar .small{margin-right:auto}
.pg-cal-open .pg-sess:has(.pg-emptyhint) .pg-acts{display:none}
.pg-cal-open .pg-qa-list{position:static;margin-top:4px}
.pg-cal-open .pg-sess{margin:0;box-shadow:none;border:0;padding:4px 2px}
.pg-cal-open .pg-sess .card-h{flex-wrap:wrap;gap:6px}
.pg-cal-open .pg-sess .card-h>.pg-row{flex:1 1 100%;flex-wrap:wrap}
.pg-cal-open .pg-sess .pg-sname{flex:1 1 160px;min-width:0}
.pg-cal-open,.pg-cal-open .pg-sess{max-width:100%;overflow-x:hidden}
/* Edit workout on the calendar: the builder rows stack like the Plan board's cards, so nothing scrolls sideways. */
.pg-cal-open .pg-sess:not(.rec) .pg-qa-hint,.pg-cal-open .pg-sess:not(.rec) .pg-done,.pg-cal-open .pg-sess:not(.rec) .pg-emptyhint{display:none}
.pg-cal-open .pg-sess:not(.rec) .tablewrap{overflow:visible;margin:0;padding:0}
.pg-cal-open .pg-sess:not(.rec) .pg-rows,.pg-cal-open .pg-sess:not(.rec) .pg-rows tbody{display:block;width:100%}
.pg-cal-open .pg-sess:not(.rec) .pg-rows thead{display:none}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g{display:grid;grid-template-columns:16px 72px 56px minmax(0,1fr) 22px;grid-template-areas:"grip blk name name del" "grip sr wt note del" "grip log log log del";gap:4px 5px;align-items:center;padding:5px 0 5px 6px;border-bottom:1px solid var(--line);box-shadow:inset 3px 0 0 var(--g,transparent)}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g:last-child{border-bottom:0}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td{padding:0!important;border:0!important;min-width:0!important;box-shadow:none!important}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td:nth-child(1){grid-area:grip}.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td:nth-child(2){grid-area:blk}.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td:nth-child(3){grid-area:name}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td:nth-child(4){grid-area:sr}.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td:nth-child(5){grid-area:wt}.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td:nth-child(6){grid-area:note}.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td:nth-child(7){grid-area:del}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g .pg-in{width:100%!important}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g>td.pg-logged{grid-area:log;display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px;color:var(--muted)}
.pg-cal-open .pg-sess:not(.rec) .pg-grip{font-size:15px;padding:4px 2px}
.pg-cal-open .pg-sess:not(.rec) .pg-bgrip,.pg-cal-open .pg-sess:not(.rec) .pg-bgrip-sp{width:16px;height:24px}
.pg-cal-open .pg-sess:not(.rec) .pg-link,.pg-cal-open .pg-sess:not(.rec) .pg-link-sp{width:22px;height:22px}
.pg-cal-open .pg-sess:not(.rec) .gchip{min-width:24px;font-size:11px}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g td:nth-child(7) .btn{padding:2px 4px}
.pg-cal-open .pg-sess:not(.rec) .pg-qa{flex-wrap:nowrap;gap:6px}
.pg-cal-open .pg-sess:not(.rec) .pg-qa-box{flex:1;min-width:0}
.pg-cal-open .pg-sess:not(.rec) .pg-ss{padding:5px 7px}
.pg-cal-open .pg-sess:not(.rec) tr.pg-g{grid-template-columns:16px 96px 64px minmax(0,1fr) 22px}
.pg-cal-left{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}
.pg-cal-left .pg-cal-s{width:auto;min-width:160px;max-width:240px}
@media (max-width:760px){
  .pg-cal-days{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;padding-bottom:4px;margin:0 -4px;padding-left:4px;padding-right:4px}
  .pg-cal-d{flex:0 0 52px;scroll-snap-align:start;min-height:76px}
  .pg-cal-d.has{flex-basis:172px}
  .pg-cal-d.open{flex-basis:calc(100vw - 52px)}
  .pg-cal-dn{flex-direction:column;gap:0;align-items:flex-start}
  .pg-cal-d.has .pg-cal-dn{flex-direction:row;gap:5px;align-items:baseline}
}
.pg-join{display:flex;align-items:center;gap:9px;margin:-7px 0 4px}
.pg-join::before,.pg-join::after{content:"";height:1px;flex:1;background:var(--line)}
.pg-join button{display:inline-flex;gap:6px;align-items:center;justify-content:center;padding:0 13px;min-height:34px;cursor:pointer;font:inherit;font-size:12px;font-weight:600;border-radius:22px;border:1px solid var(--line);color:var(--ink);background:var(--surface)}
.pg-join .linked{color:color-mix(in srgb,var(--g,var(--accent)) 62%,var(--ink));background:color-mix(in srgb,currentColor 9%,transparent);border-color:color-mix(in srgb,currentColor 38%,transparent)}
.pg-join:has(.linked)::before,.pg-join:has(.linked)::after{background:color-mix(in srgb,var(--g,var(--accent)) 38%,transparent)}
.pg-join button:hover,.pg-join button:focus-visible{border-color:var(--accent);color:var(--accent)}
@media(pointer:coarse){.pg-join button{min-height:42px}}
.pg-logname{display:none}
/* Record mode: just each exercise, its plan and the line to type in. Plan mode shows the full builder. */
.pg-sess.rec .pg-rows thead,.pg-sess.rec .pg-rows tr.pg-g,.pg-sess.rec .pg-qa-hint,.pg-sess.rec .pg-planonly{display:none}
.pg-sess.rec .pg-rows,.pg-sess.rec .pg-rows tbody,.pg-sess.rec .pg-recrow,.pg-sess.rec .pg-recrow td{display:block;width:100%}
.pg-sess.rec .pg-recrow td:first-child{display:none}
.pg-sess.rec .pg-recrow td{padding:12px 0 4px 12px!important;box-shadow:inset 3px 0 0 var(--g,var(--line))}
.pg-sess.rec .tablewrap{overflow:visible}
.pg-sess.rec .pg-logname{all:unset;box-sizing:border-box;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;width:100%;margin-bottom:6px;cursor:pointer;border-radius:8px;padding:2px 4px;margin-left:-4px}
.pg-sess.rec .pg-logname:hover,.pg-sess.rec .pg-logname:focus-visible,.pg-sess.rec .pg-logname[aria-expanded="true"]{background:var(--surface2)}
.pg-sess.rec .pg-logname:focus-visible{outline:2px solid var(--accent)}
@media (max-width:760px){.pg-sess>.card-h{flex-wrap:wrap}.pg-sess>.card-h>.pg-row{flex:1 1 100%!important}.pg-sess>.card-h .pg-sname{width:100%}}
/* Phone, recording: the workout's extra buttons sit behind ⋯ so the first exercise is higher up; date, sets and Say it share one line. */
.pg-recdots{display:none}
/* Phone: the client list is two short lines per client instead of a table cut off at the side. */
@media (max-width:760px){
  .pg-clist thead,.pg-clist td.num{display:none}
  .pg-clist,.pg-clist tbody{display:block}
  .pg-clist tr{display:grid;grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"who who btn" "when prog btn";column-gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
  .pg-clist td{display:block;padding:0!important;border:0!important}
  .pg-clist td:nth-child(1){grid-area:who}
  .pg-clist td:nth-child(2){grid-area:when;padding-left:42px!important}
  .pg-clist td:nth-child(3){grid-area:prog;font-size:13px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pg-clist td:nth-child(5){grid-area:btn}
  .pg-clist .tablewrap{overflow:visible}
}
@media (max-width:760px){
  .pg-sess.rec>.card-h>.pg-row{flex-wrap:nowrap}
  .pg-sess.rec>.card-h .pg-sname{width:auto;flex:1;min-width:0}
  .pg-recdots{display:inline-flex;flex:0 0 auto}
  .pg-recacts:not(.open){display:none}
  .pg-recacts.open{justify-content:flex-start;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--surface2);width:100%}
  .pg-sess.rec .pg-recbar{flex-wrap:wrap;gap:6px 8px}
  .pg-sess.rec .pg-recbar label{display:flex;gap:6px;align-items:center;white-space:nowrap}
  .pg-sess.rec .pg-recbar span{white-space:nowrap}
  .pg-sess.rec .pg-recbar .pg-mic{margin-left:auto;white-space:nowrap}
}
/* ---------- compact top ---------- */
.pg-setup{padding:10px 16px;gap:10px}
.pg-setup summary{display:flex;gap:8px;align-items:baseline;cursor:pointer;list-style:none;min-width:0;font-size:13px}
.pg-setup summary::-webkit-details-marker{display:none}
.pg-sumk{font-weight:600;flex:0 0 auto}
.pg-sumv{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-right:10px}
.pg-sumnote{flex:1 1 auto}
.pg-heq{display:flex;flex-direction:column;gap:6px;margin:4px 0 8px}
.pg-heqc{display:flex;flex-wrap:wrap;gap:6px}
.pg-eqchip{padding:6px 12px;border-radius:999px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-size:13px;cursor:pointer}
.pg-eqchip[aria-pressed="true"]{background:var(--pos);border-color:var(--pos);color:var(--bg);font-weight:600}
.pg-chev{margin-left:auto;color:var(--muted);transition:transform .15s}
.pg-setup[open] .pg-chev{transform:rotate(180deg)}
.pg-prog{padding:10px 14px;gap:10px}
.pg-bar{display:flex;align-items:center;gap:8px;min-width:0}
.pg-pname{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px;flex:0 1 auto}
.pg-bar .seg{flex:0 0 auto}
.pg-bar .pg-weeks{flex:1 1 auto;min-width:0;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
.pg-bar .pg-weeks::-webkit-scrollbar{display:none}
.pg-bar .pg-weeks>button{flex:0 0 auto}
.pg-savest{flex:0 0 auto;margin-left:auto}
.pg-toolsbtn{flex:0 0 auto}
.pg-tools{display:flex;flex-direction:column;gap:8px;border-top:1px solid var(--line);padding-top:10px}
.pg-tools .pg-row{flex-wrap:wrap;align-items:center}
.pg-tl{width:72px;flex:0 0 auto}
.pg-tools .pg-acts{justify-content:flex-start}
@media (max-width:760px){
  .pg-bar{flex-wrap:wrap}
  .pg-pname{flex:1 1 0;max-width:none;order:1}
  .pg-savest{order:2}
  .pg-toolsbtn{order:3}
  .pg-bar .seg{order:4}
  .pg-bar .pg-weeks{flex:1 1 100%;order:5}
  .pg-tl{width:100%}
  .pg-setup summary .pg-sumx{display:none}
}
/* bigger, easier to read exercises */
.pg-sess.pg-mini{font-size:14px}
.pg-sess.pg-mini .pg-in{font-size:14px;padding:6px 8px}
.pg-sess.pg-mini tr.pg-g td:nth-child(3) .pg-in{font-weight:600}
.pg-cal-s{font-size:13px;gap:4px;padding:7px 8px}
.pg-cal-s .pg-cal-ex{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:6px;row-gap:0;white-space:normal;align-items:start;line-height:1.25}
.pg-cal-s .pg-cal-ex .gchip{grid-row:span 2;margin-top:1px}
.pg-cal-s .pg-cal-n{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;text-overflow:clip}
.pg-cal-s .pg-cal-ex .muted{padding:0;font-size:12px}
.pg-cal-d{min-height:110px;padding:7px}
.pg-tcsteps{margin:0 0 6px;padding-left:18px;display:grid;gap:3px}
.pg-tcsum{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--surface2)}
.pg-tcgrid{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px}
.pg-lnames{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}
.pg-lname{display:inline-flex;align-items:center;gap:2px;padding:2px 4px 2px 9px;border-radius:999px;background:var(--surface2)}
.pg-lname-x{border:0;background:none;color:var(--muted);cursor:pointer;font-size:11px;padding:2px 5px;border-radius:999px}
.pg-lname-x:hover{color:var(--ink);background:var(--line)}
.pg-lname-add{width:auto;max-width:240px;padding:3px 8px;font-size:13px}
.pg-delta{display:inline-flex;align-items:center;gap:3px;font-size:12px;font-weight:600;padding:1px 7px;border-radius:999px;white-space:nowrap;background:var(--surface2);color:var(--muted)}
.pg-delta.up{color:var(--pos);background:color-mix(in srgb,var(--pos) 13%,transparent)}
.pg-delta.down{color:var(--neg,#c0392b);background:color-mix(in srgb,var(--neg,#c0392b) 12%,transparent)}
.pg-runlast{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin:2px 0 10px}.pg-runlast b{font-size:18px}
.pg-runseg{margin-bottom:8px;flex-wrap:wrap}.pg-runplan{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:8px 0}.pg-runplan ol{margin:6px 0 0;padding-left:20px}.pg-runplan li{margin:3px 0}
.pg-runlist{margin-top:10px}.pg-nextruns{display:flex;flex-direction:column;gap:8px}.pg-nextrun{display:flex;gap:10px;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:10px;padding:8px 10px}.pg-nextrun input{flex:0 0 auto;width:150px}
@media (max-width:560px){.pg-nextrun{flex-direction:column;align-items:stretch}.pg-nextrun input{width:100%}}.pg-runlist summary{cursor:pointer}
.pg-runedit{display:grid;grid-template-columns:1.3fr .8fr .9fr .8fr auto;gap:8px;align-items:end;margin-bottom:8px}.pg-runedit .field{margin:0}.pg-runedit input{width:100%;min-width:0}
@media (max-width:560px){.pg-runedit{grid-template-columns:1fr 1fr;border-bottom:1px solid var(--line);padding-bottom:8px}}
.pg-lifts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.pg-liftcard{gap:6px}
.pg-liftcard h2{font-size:15px}
.pg-liftnum{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.pg-liftnum b{font-size:26px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
@media (max-width:900px){.pg-lifts{grid-template-columns:1fr}}
/* ---------- week board ---------- */
.pg-wkblock{display:flex;flex-direction:column;gap:6px;scroll-margin-top:64px;padding-top:6px;border-top:1px solid var(--line)}
.pg-wkblock:first-of-type{border-top:0}
.pg-wkh{display:flex;gap:10px;align-items:baseline;padding:2px 2px 0}
.pg-wkh b{font-size:15px}
.pg-wkblock.sel .pg-wkh b{color:var(--accent)}
.pg-more-wk{align-self:center}
.pg-sgrip{touch-action:none;cursor:grab;border:0;background:none;color:var(--muted);font-size:16px;line-height:1;padding:6px 2px;border-radius:6px;flex:0 0 auto;user-select:none;-webkit-user-select:none}
.pg-sgrip:hover,.pg-sgrip:focus-visible{color:var(--ink);background:var(--surface2)}
.pg-sdragging{opacity:.4}
.pg-cal-s[data-cdrag]{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
.pg-cal-d.pg-drop{outline:2px solid var(--accent);outline-offset:-2px;background:color-mix(in srgb,var(--accent) 10%,transparent)!important}
.pg-cal-grip{cursor:grab;touch-action:none;margin-right:auto}
.pg-cal-who{display:inline-block;font-size:10.5px;font-weight:700;letter-spacing:.02em;padding:0 5px;margin-right:4px;border-radius:999px;background:color-mix(in srgb,var(--accent) 16%,transparent);color:var(--accent);vertical-align:1px}
.pg-cal-who.them{background:color-mix(in srgb,#e08a3c 18%,transparent);color:#e08a3c}
.pg-cal-other{border-style:dashed}
.pg-board.pg-bdrag{scroll-snap-type:none}
.pg-col.pg-drop .pg-col-add,.pg-col.pg-drop>.pg-sess{border-color:var(--accent)!important;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 45%,transparent)}
.pg-col.pg-drop .pg-colh{color:var(--accent)}
.pg-dragtag{position:fixed;left:0;top:0;z-index:1000;pointer-events:none;background:var(--ink);color:var(--bg);font-size:13px;font-weight:600;padding:6px 10px;border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,.25);white-space:nowrap}
.pg-board{flex:0 0 auto;display:flex;gap:10px;overflow-x:auto;align-items:flex-start;padding:2px 2px 10px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
.pg-col{flex:0 0 330px;display:flex;flex-direction:column;gap:8px;min-width:0;scroll-snap-align:start}
.pg-col.empty{flex:1 0 86px}
.pg-colh{display:flex;align-items:center;gap:6px;min-height:26px;padding:0 2px;font-size:12px;color:var(--muted);white-space:nowrap}
.pg-colday b{color:var(--ink);font-size:15px;margin-left:2px}
.pg-colh.today .pg-colday b{color:var(--accent)}
.pg-col.empty .pg-colh{flex-direction:column;align-items:flex-start;gap:0}
.pg-booked{font-size:11px;color:var(--accent);font-weight:600;overflow:hidden;text-overflow:ellipsis}
.pg-colplus{all:unset;cursor:pointer;margin-left:auto;width:24px;height:24px;border-radius:7px;display:grid;place-items:center;color:var(--muted);font-weight:700}
.pg-colplus:hover,.pg-colplus:focus-visible{background:var(--surface2);color:var(--ink)}
.pg-col-add{all:unset;box-sizing:border-box;width:100%;cursor:pointer;min-height:150px;border:1.5px dashed var(--line);border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:var(--muted);font-size:12px}
.pg-col-add span{font-size:22px;line-height:1}
.pg-col-copy{all:unset;box-sizing:border-box;width:100%;cursor:pointer;text-align:center;font-size:11.5px;color:var(--muted);padding:6px 4px;border-radius:8px;border:1px solid var(--line);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pg-col-copy:hover,.pg-col-copy:focus-visible{color:var(--ink);border-color:var(--accent)}
.pg-col.booked .pg-col-copy{color:var(--ink)}
.pg-col.empty .pg-col-add{font-size:11px;padding:0 2px}
.pg-col.booked .pg-col-add{border-color:color-mix(in srgb,var(--accent) 55%,var(--line));color:var(--ink);background:color-mix(in srgb,var(--accent) 6%,transparent)}
.pg-col-add:hover,.pg-col-add:focus-visible{border-color:var(--accent);color:var(--ink)}
.pg-sess.pg-mini{padding:10px;gap:7px;margin:0;font-size:13px}
.pg-sess.pg-mini .pg-in{padding:5px 7px;font-size:13px;min-height:0}
.pg-mhead{display:flex;gap:6px;align-items:center}
.pg-mhead .pg-sname{flex:1;min-width:0;width:auto!important}
.pg-day{width:auto!important;flex:0 0 auto;padding-right:4px!important}
.pg-dots{padding:4px 8px!important;font-weight:700;letter-spacing:1px}
.pg-hwtag{align-self:flex-start}
.pg-menu{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--surface2)}
.pg-sess.pg-mini .pg-qa-hint,.pg-sess.pg-mini .pg-done,.pg-sess.pg-mini .pg-emptyhint{display:none}
.pg-sess.pg-mini .tablewrap{overflow:visible;margin:0;padding:0}
.pg-sess.pg-mini .pg-rows,.pg-sess.pg-mini .pg-rows tbody{display:block;width:100%}
.pg-sess.pg-mini .pg-rows thead{display:none}
.pg-sess.pg-mini tr.pg-g{display:grid;grid-template-columns:16px 72px 56px minmax(0,1fr) 22px;grid-template-areas:"grip blk name name del" "grip sr wt note del" "grip log log log del";gap:4px 5px;align-items:center;padding:5px 0 5px 6px;border-bottom:1px solid var(--line);box-shadow:inset 3px 0 0 var(--g,transparent)}
.pg-sess.pg-mini tr.pg-g:last-child{border-bottom:0}
.pg-sess.pg-mini tr.pg-g>td{padding:0!important;border:0!important;min-width:0!important;box-shadow:none!important}
.pg-sess.pg-mini tr.pg-g>td:nth-child(1){grid-area:grip}.pg-sess.pg-mini tr.pg-g>td:nth-child(2){grid-area:blk}.pg-sess.pg-mini tr.pg-g>td:nth-child(3){grid-area:name}
.pg-sess.pg-mini tr.pg-g>td:nth-child(4){grid-area:sr}.pg-sess.pg-mini tr.pg-g>td:nth-child(5){grid-area:wt}.pg-sess.pg-mini tr.pg-g>td:nth-child(6){grid-area:note}.pg-sess.pg-mini tr.pg-g>td:nth-child(7){grid-area:del}
.pg-sess.pg-mini tr.pg-g .pg-in{width:100%!important}
.pg-sess.pg-mini tr.pg-g>td.pg-logged{grid-area:log;display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px;color:var(--muted)}
.pg-sess.pg-mini .pg-grip{font-size:15px;padding:4px 2px}
.pg-sess.pg-mini .pg-bgrip,.pg-sess.pg-mini .pg-bgrip-sp{width:16px;height:24px}
.pg-sess.pg-mini .pg-link,.pg-sess.pg-mini .pg-link-sp{width:22px;height:22px}
.pg-sess.pg-mini .gchip{min-width:24px;font-size:11px}
.pg-sess.pg-mini tr.pg-g td:nth-child(7) .btn{padding:2px 4px}
.pg-sess.pg-mini .pg-qa{flex-wrap:nowrap;gap:6px}
.pg-sess.pg-mini .pg-qa-box{flex:1;min-width:0}
.pg-sess.pg-mini .pg-ss{padding:5px 7px}
@media (max-width:760px){.pg-col{flex-basis:300px}.pg-col.empty{flex:0 0 70px}}
.pg-pen{margin-left:auto;color:var(--muted);font-size:14px;padding:0 4px}
.pg-edit{display:grid;grid-template-columns:2fr 1fr 1fr 2fr;gap:8px;align-items:end;margin:0 0 8px;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.pg-edit label{display:flex;flex-direction:column;gap:3px;min-width:0}
.pg-edit .pg-in{width:100%}
.pg-edit-acts{grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end}
@media (max-width:760px){.pg-edit{grid-template-columns:1fr 1fr}.pg-edit label:first-child,.pg-edit label:last-of-type{grid-column:1/-1}}
.pg-sess.rec .pg-logname .gchip{align-self:center}
.pg-logline{display:flex;gap:8px;align-items:center;padding:2px 0 2px}
.pg-login{flex:1;min-width:0;font-size:15px;font-variant-numeric:tabular-nums;letter-spacing:.01em}
.pg-login.on{border-color:color-mix(in srgb,var(--pos) 55%,var(--line));background:color-mix(in srgb,var(--pos) 7%,var(--bg))}
.pg-logok{color:var(--pos);font-weight:700;font-size:13px;white-space:nowrap}
.pg-logprev{min-height:1.3em;padding-bottom:4px}
/* Compact Record rows. */
.pg-logprev:empty{display:none}
.pg-sess.rec .pg-recrow td{padding:8px 0 2px 10px!important}
.pg-sess.rec .pg-logname{position:relative;margin-bottom:4px;padding-right:24px;row-gap:0}
.pg-sess.rec .pg-logname .pg-pen{position:absolute;right:0;top:2px}
.pg-sess.rec .pg-logline{padding:0}
.pg-sess.rec .pg-login{padding:6px 10px}
.pg-sess.rec .pg-logline .btn.sm{padding:5px 10px}
.pg-sess.rec .pg-logprev{padding:3px 0 2px;min-height:0}
/* Last 6 times: tap the "Last time" line (any screen), or hover the exercise name (mouse). */
.pg-lastbtn{display:flex;gap:8px;align-items:baseline;width:100%;text-align:left;background:none;border:0;cursor:pointer;font:inherit;color:inherit}
.pg-lastbtn>span:first-child{min-width:0}
.pg-lastbtn:hover>span:first-child{text-decoration:underline;text-decoration-color:var(--line)}
.pg-hmore{margin-left:auto;flex:0 0 auto;font-size:11px;padding:0 6px;border:1px solid var(--line);border-radius:999px;line-height:1.5}
.pg-hist{list-style:none;margin:0 0 4px;padding:0;font-size:12px;font-variant-numeric:tabular-nums}
.pg-hist li{display:flex;gap:10px;padding:1px 0;color:var(--muted)}
.pg-hday{flex:0 0 7.5em;white-space:nowrap}
.pg-rhead{position:relative}
.pg-hpop{display:none;position:absolute;left:28px;top:100%;z-index:30;min-width:280px;max-width:min(460px,90vw);padding:8px 12px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);pointer-events:none}
.pg-hpop .pg-hist{margin:4px 0 0}
.pg-hpop .pg-hist li{color:inherit}
@media (hover:hover) and (pointer:fine){ .pg-rhead .pg-logname:hover ~ .pg-hpop{display:block} }
.pg-sess.rec .pg-recbar{padding:5px 10px;gap:4px 10px}
.pg-sess.rec .pg-recbar .pg-in[type=date]{padding:3px 6px}
.pg-sess.rec .pg-recbar .btn.sm{padding:3px 9px}
.pg-recrow td{padding-top:0!important}
.pg-recrow td:first-child{box-shadow:inset 4px 0 0 var(--g,transparent)}
.pg-sets{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:2px 0 6px}
.pg-set{display:flex;align-items:center;gap:5px;border:1px solid var(--line);border-radius:10px;padding:4px 6px;background:var(--bg)}
.pg-set.on{border-color:color-mix(in srgb,var(--pos) 55%,var(--line));background:color-mix(in srgb,var(--pos) 9%,var(--bg))}
.pg-set .pg-in{width:62px;padding:5px 7px}
.pg-chk{width:32px;height:32px;border-radius:8px;border:1.5px solid var(--line);background:var(--surface);color:var(--muted);font-weight:700;cursor:pointer}
.pg-chk[aria-pressed="true"]{background:var(--pos);border-color:var(--pos);color:var(--bg)}
.pg-done{font-size:11.5px;font-weight:600;color:var(--pos);white-space:nowrap;margin-right:4px}
.pg-next{border-color:color-mix(in srgb,var(--accent) 45%,var(--line));background:color-mix(in srgb,var(--accent) 6%,var(--surface))}
.pg-next h3{color:var(--accent)}
.pg-cal-step{position:sticky;top:calc(var(--pg-stick,0px) + 8px);z-index:15;display:flex;gap:6px;justify-content:center;margin:0 auto 10px;width:max-content;padding:6px;border-radius:999px;background:color-mix(in srgb,var(--surface) 92%,transparent);backdrop-filter:blur(10px);border:1px solid var(--line);box-shadow:0 4px 14px rgba(0,0,0,.12)}
.pg-cal-ws{display:flex;align-items:center;gap:4px;padding-left:6px;border-left:1px solid var(--line);margin-left:2px}.pg-cal-ws select{width:auto;padding:4px 6px;font-size:13px}
.pg-cal-w.ghost{border-style:dashed;background:transparent}
.pg-cpy{padding:4px 8px!important}
.pg-cpy.on{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.pg-paste{all:unset;box-sizing:border-box;width:100%;cursor:pointer;text-align:center;font-size:12px;font-weight:600;color:var(--accent);padding:7px 4px;margin:4px 0;border-radius:8px;border:1.5px dashed var(--accent);background:var(--accent-soft)}
.pg-paste:hover,.pg-paste:focus-visible{border-style:solid}
.pg-cal-d .pg-paste{font-size:11px;padding:5px 2px;margin-top:4px}
.pg-clipbar{position:fixed;left:16px;right:150px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:25;display:flex;align-items:center;gap:8px;justify-content:space-between;max-width:440px;padding:6px 6px 6px 14px;border-radius:18px;background:var(--surface);border:1.5px solid var(--accent);box-shadow:0 6px 20px rgba(0,0,0,.2);font-size:13px}
.pg-clipbar>span{min-width:0;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
@media (max-width:600px){.pg-cliphint{display:none}}
@media (max-width:900px){.app:not(.bare) .pg-clipbar{bottom:calc(76px + env(safe-area-inset-bottom))}}
.pg-fab{position:fixed;right:16px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:25;display:flex;gap:8px;align-items:center}
.pg-zoombtn,.pg-fabmode{border-radius:999px;padding:10px 16px;font-weight:600;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.pg-zoombtn{background:var(--ink);color:var(--bg);border-color:transparent;view-transition-name:pg-zoombtn}
.pg-fabmode{background:var(--card,var(--bg));color:var(--ink);border:1px solid var(--line)}
.pg-fabmode:not(.rec){background:var(--accent);color:var(--bg);border-color:transparent}
#main:has(.pg-fab){padding-bottom:84px}
@media (max-width:900px){.app:not(.bare) .pg-fab{bottom:calc(76px + env(safe-area-inset-bottom))}}
::view-transition-group(pg-zoom){animation-duration:.32s;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
::view-transition-old(root),::view-transition-new(root){animation-duration:.2s}
::view-transition-old(pg-zoom),::view-transition-new(pg-zoom){height:100%;width:100%;object-fit:cover;overflow:clip}
.pg-briefbox .pg-brief{margin-top:4px}
.pg-brief{margin-top:12px;padding-top:12px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px}
.pg-brief ul{list-style:none;margin:0;padding:0}
.pg-bf-flags{display:flex;flex-wrap:wrap;gap:6px}.pg-bf-flags li{font-size:13px;padding:3px 9px;border-radius:999px;background:var(--surface);border:1px solid var(--line)}
.pg-bf-flags li.pg-bf-warn{color:var(--warn);background:var(--warn-bg);border-color:transparent}
.pg-bf-rows li{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.1fr);gap:4px 12px;align-items:baseline;padding:5px 0;border-bottom:1px dashed var(--line)}
.pg-bf-rows li:last-child{border-bottom:0}
.pg-bf-rows li .small{order:1}.pg-bf-rows li .pg-bf-say{order:2}
.pg-bf-say{font-size:14px;font-weight:600}.pg-bf-up,.pg-bf-reps{color:var(--pos)}
.pg-bf-h{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap}
.pg-bf-stuck{font-size:11px;font-weight:600;color:var(--warn);background:var(--warn-bg);border-radius:999px;padding:1px 7px;white-space:nowrap}.pg-bf-plan{color:var(--accent)}.pg-bf-hold,.pg-bf-new{color:var(--muted)}
@media (max-width:640px){.pg-bf-rows li{grid-template-columns:minmax(0,1fr) auto}.pg-bf-rows li b{grid-column:1/-1}}
.pg-notes summary{cursor:pointer;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.pg-notes textarea{min-height:70px;resize:vertical}
.ai-dirs{display:flex;gap:6px;flex-wrap:wrap}
.ai-flags{border:1px solid color-mix(in srgb,var(--warn) 45%,var(--line));background:var(--warn-bg);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:5px;font-size:13.5px}
.ai-flags h3{color:var(--warn)}
.ai-sess{border:1px solid var(--line);border-radius:10px;padding:10px;margin-top:8px;display:flex;flex-direction:column;gap:6px}
.ai-rows td{padding:5px 6px}.ai-list{margin:0;padding-left:18px;font-size:13.5px;display:flex;flex-direction:column;gap:3px}
.pg-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.pg-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.pg-acts{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.pg-in{border:1px solid var(--line);background:var(--bg);border-radius:8px;padding:6px 9px;min-width:0;width:100%}
.pg-row .pg-in{width:auto}
.pg-title{font-weight:700;font-size:16px;width:min(360px,100%)!important}
.pg-sname{font-weight:600;width:min(260px,100%)!important}
.pg-weeks{display:flex;gap:6px;flex-wrap:wrap}
.pg-weeks button{border:1px solid var(--line);background:var(--surface);border-radius:20px;padding:4px 12px;font-size:12.5px;font-weight:600;color:var(--ink2)}
.pg-weeks button[aria-selected="true"]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.pg-sess.hw{border-color:color-mix(in srgb,var(--accent) 45%,var(--line));box-shadow:inset 3px 0 0 var(--accent)}
.pg-rows td{padding:4px 4px;border-bottom:0}
.pg-g td:first-child{box-shadow:inset 4px 0 0 var(--g,transparent);border-radius:6px 0 0 6px;padding-left:9px}
.pg-g td:nth-child(2) .pg-in{border-color:color-mix(in srgb,var(--g,var(--line)) 60%,var(--line));background:color-mix(in srgb,var(--g,transparent) 12%,var(--bg));font-weight:700}
.ai-rows tr td:first-child{box-shadow:inset 3px 0 0 var(--g,transparent)}.pg-rows th{padding:4px}
.pg-rows td:nth-child(2){min-width:190px}.pg-rows td:nth-child(6){min-width:120px}
.pg-exname{display:flex;gap:4px;align-items:center}
.pg-new{font-size:10.5px;color:var(--muted);border:1px dashed var(--line);border-radius:5px;padding:0 4px}
.pg-repeat{display:inline-flex;gap:6px;align-items:center;font-size:13px;flex-wrap:wrap}
.pg-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
@media (max-width:700px){.pg-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pg-grid .field input,.pg-grid .field select{border:1px solid var(--line);background:var(--bg);border-radius:9px;padding:8px 10px;width:100%}
.lg-ex{border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px}
.lg-h{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.lg-set{display:grid;grid-template-columns:48px 1fr 1fr auto;gap:6px;align-items:center}
/* Trainer workspace */
#main:has(.pg-top){--muted:color-mix(in srgb,var(--ink) 65%,var(--surface));gap:14px}
.pa-main:has(.pg-sess.rec):not(:has(.pg-cal-open)){max-width:960px}
.pg-roster-tasks:not([hidden]){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,390px),1fr));gap:14px}
.pg-roster-tasks:empty,.pg-results:empty{display:none}
.pg-find{display:flex;align-items:center;gap:10px;padding:0 14px;background:var(--surface);border:1px solid var(--line);border-radius:12px;color:var(--muted)}
.pg-find input{flex:1;min-width:0;border:0;background:none;outline:none;color:var(--ink);font-size:16px;height:46px}
.pg-find:focus-within,.pg-login:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.pg-next{background:linear-gradient(115deg,var(--accent-soft),var(--surface));border-color:color-mix(in srgb,var(--accent) 42%,var(--line));justify-content:center}
.pg-next .pg-brief{margin:0;padding-top:10px}
.pg-next .who{gap:12px;min-width:0;overflow-wrap:anywhere}
.pg-next .pg-slot-brief{font-size:13px;color:var(--ink2)}
.pg-slot-brief summary{cursor:pointer}
.pg-live-label{display:inline-flex;align-items:center;gap:7px}
.pg-live-label::before{content:"";width:8px;height:8px;border-radius:50%;background:#22c577;box-shadow:0 0 0 4px #22c57724,0 0 10px #22c577aa}
.pg-next.pg-live{border-color:#22bc79;background:linear-gradient(115deg,var(--pos-bg),var(--surface));box-shadow:0 0 0 2px #23c77a26,0 0 19px #23c77a44}
.pg-next.pg-live h3{color:var(--pos)}
.pg-next.pg-live .btn.primary{background:#11734a;color:white}
@media(prefers-reduced-motion:no-preference){
 .pg-next.pg-live{animation:pg-onair 3s ease-in-out infinite alternate}
 @keyframes pg-onair{to{box-shadow:0 0 0 2px #23c77a44,0 0 24px #23c77a70}}
}
@media(max-width:650px){.pg-next.pg-live,.pg-next:not(.pg-live){gap:9px}.pg-next .card-h{gap:7px}}
.pg-next .av{width:42px;height:42px;font-size:15px}
.pg-next .btn.primary,.pg-roster .btn.primary,.pg-recbar .btn.primary{background:var(--accent);color:var(--accent-ink);border-color:transparent}
.pg-roster .btn.sm{min-height:36px;min-width:70px}
.pg-clist .who a{overflow-wrap:anywhere}
.pg-clist tr:hover{background:color-mix(in srgb,var(--accent) 5%,transparent)}
.pg-sess.rec{gap:10px}
.pg-sess.rec .pg-sname{background:transparent;border:1px solid transparent;padding:3px 0;font-size:18px;letter-spacing:-.025em}
.pg-sess.rec .pg-sname:hover{border-color:var(--line)}
.pg-sess.rec .pg-recbar{padding:10px 12px;gap:8px;background:var(--surface2);border:1px solid var(--line);border-radius:12px}
.pa-main>.pg-sess.rec .pg-recbar{position:sticky;top:62px;z-index:8;box-shadow:0 3px 8px #0001}
.pg-track{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:6px 14px;flex:1;min-width:min(100%,300px);margin-right:12px;font-size:13px;font-variant-numeric:tabular-nums}
.pg-track button{background:none;color:var(--accent);border:0;font-weight:600;padding:4px 0;cursor:pointer}
.pg-track .pg-person{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;color:var(--ink)}
.pg-track .pg-jump:disabled{color:var(--pos);opacity:1;cursor:default}
.pg-sess.rec .pg-recbar .btn.sm,.pg-sess.rec .pg-recbar .pg-in[type=date]{min-height:36px;margin:0}
.pg-sess.rec .pg-recbar label{margin-right:auto;min-width:0}
.pg-sess.rec .pg-recrow td{padding:9px 0 9px 12px!important;box-shadow:inset 3px 0 var(--g,var(--line))}
.pg-sess.rec .pg-recrow+.pg-recrow td{border-top:1px solid var(--line)}
.pg-sess.rec .pg-logname{align-items:center;line-height:1.4;margin-bottom:6px}
.pg-sess.rec .pg-logname b{font-size:15px;overflow-wrap:anywhere}
.pg-sess.rec .pg-logname .small{color:var(--accent);font-weight:500}
.pg-sess.rec .pg-login{font-size:16px;min-height:40px;scroll-margin:185px 0 100px}
.pg-sess.rec .pg-logline .btn.sm{min-height:40px;padding:5px 12px;color:var(--accent);background:var(--accent-soft);border-color:transparent}
.pg-sess.rec .pg-logprev{padding:5px 0 0;font-size:12.5px;color:var(--muted);line-height:1.4}
.pg-hmore{color:var(--ink2);padding:2px 7px}
.pg-login[aria-invalid=true]{border-color:var(--neg)}
.pg-invalid{color:var(--neg)}
#main:has(.pg-login:focus) .pg-fab{visibility:hidden}
@media(max-width:650px){
 .pa-main:has(.pg-top){padding:12px 10px 100px}
 .pg-sess.rec,.pg-roster,.pg-next{padding:12px}
 .pg-sess.rec .pg-recbar{gap:7px 6px;padding:7px 9px}
 .pa-main>.pg-sess.rec .pg-recbar{top:49px}
 .pg-track{flex:1 0 100%;margin:0;gap:4px 10px}
 .pg-track button{min-height:32px}
 .pg-sess.rec .pg-recbar .btn.sm{padding:4px 8px}
 .pg-sess.rec .pg-recbar .pg-in[type=date]{width:132px}
 .pg-sess.rec .pg-logname{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:7px}
 .pg-sess.rec .pg-logname .small{grid-column:2}
 .pg-sess.rec .pg-recrow td{padding:8px 0 8px 8px!important}
 .pg-clist tr{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"who btn" "when btn" "prog btn";column-gap:5px}
 .pg-clist td:nth-child(3){padding-left:42px!important}
 .pg-clist td:nth-child(3):has(>.muted:only-child){display:none}
 .pg-next .card-h>.btn{width:100%;min-height:40px}
 .pg-sess.rec .pg-qa-in{font-size:16px}
}
@media(max-width:650px){.pg-save-time{display:none}}
@media(max-width:375px){
 .pg-sess.rec .pg-recbar .pg-in[type=date]{width:116px;font-size:12px;padding:2px}
 .pg-sess.rec .pg-recbar .btn.sm{font-size:12px;padding:4px}
 .pg-sess.rec .pg-recbar{padding:6px;gap:4px}
}

`;

/* ---------- drag to reorder (pointer events: mouse, finger or pen) ---------- */
let DRAG = null;
function dragItems(){
  const s = P().weeks[PG.week].sessions[DRAG.si], tb = DRAG.tbody;
  const trOf = i => tb.querySelector(`tr.pg-g[data-r="${i}"]`);
  const recOf = tr => tr && tr.nextElementSibling && tr.nextElementSibling.classList.contains("pg-recrow") ? tr.nextElementSibling : tr;
  // Record mode hides the plan rows, so measure and mark only the rows that are showing.
  const shown = trs => { const v = trs.filter(tr => tr.getClientRects().length); return v.length ? v : trs; };
  const item = trs => { const v = shown(trs); return { first: v[0], last: v[v.length - 1], rows: trs }; };
  if (DRAG.kind === "row") return (s.rows || []).map((_, i) => { const tr = trOf(i); return item(recOf(tr) !== tr ? [tr, recOf(tr)] : [tr]); });
  return segments(s.rows || []).map(g => { const trs = []; for (let i = g.start; i <= g.end; i++){ const tr = trOf(i); trs.push(tr); if (recOf(tr) !== tr) trs.push(recOf(tr)); } return item(trs); });
}
function dropTarget(y){
  const items = dragItems();
  for (let i = 0; i < items.length; i++){ const a = items[i].first.getBoundingClientRect(), b = items[i].last.getBoundingClientRect(); if (y < (a.top + b.bottom) / 2) return i; }
  return items.length;
}
function markDrop(t){
  DRAG.tbody.querySelectorAll(".pg-drop-before,.pg-drop-after").forEach(x => x.classList.remove("pg-drop-before", "pg-drop-after"));
  const items = dragItems(), noop = t === DRAG.from || t === DRAG.from + 1; DRAG.to = t;
  if (noop) return;
  if (t < items.length) items[t].first.classList.add("pg-drop-before"); else items[items.length - 1].last.classList.add("pg-drop-after");
}
function applyMove(si, kind, from, to){
  if (to === from || to === from + 1) return false;
  const p = P(), s = p.weeks[PG.week].sessions[si];
  s.rows = kind === "row" ? moveRow(s.rows, from, to) : moveBlock(s.rows, from, to);
  saveSoon(p); redraw(); return true;
}
/* ---------- drag a workout to another day (week board) ---------- */
let SDRAG = null;
/* Put session si on a day ("" = no day). A day that already has a workout gets both, stacked. */
function moveSessionDay(si, day){
  mutate(p => { const s = p.weeks[PG.week].sessions[si];
    if (day === "" || day == null) delete s.day; else s.day = +day; });
}
function sessDragStart(e, h){
  e.preventDefault();
  const card = h.closest(".pg-sess"), board = h.closest(".pg-board"); if (!card || !board) return;
  const label = document.createElement("div"); label.className = "pg-dragtag"; label.textContent = (card.querySelector(".pg-sname") || {}).value || "Workout";
  document.body.appendChild(label);
  SDRAG = { si: +h.getAttribute("data-s"), id: e.pointerId, card, board, label, col: null, x: e.clientX, from: card.closest(".pg-col") };
  card.classList.add("pg-sdragging"); board.classList.add("pg-bdrag"); document.body.classList.add("pg-is-dragging");
  try { h.setPointerCapture(e.pointerId); } catch (x){}
  sessDragMove(e);
  window.addEventListener("pointermove", sessDragMove); window.addEventListener("pointerup", sessDragEnd); window.addEventListener("pointercancel", sessDragEnd);
}
function sessDragMove(e){
  const D = SDRAG; if (!D || e.pointerId !== D.id) return;
  D.x = e.clientX; D.label.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 10}px)`;
  const el = document.elementFromPoint(e.clientX, e.clientY), c0 = el && el.closest && el.closest(".pg-board .pg-col"), col = c0 && c0.closest(".pg-board") === D.board ? c0 : null;
  if (D.col && D.col !== col) D.col.classList.remove("pg-drop");
  D.col = col && col !== D.from ? col : null;
  if (D.col) D.col.classList.add("pg-drop");
  // scroll the board sideways near its edges
  const r = D.board.getBoundingClientRect(), v = e.clientX < r.left + 60 ? -16 : e.clientX > r.right - 60 ? 16 : 0;
  clearInterval(D.timer); if (v) D.timer = setInterval(() => { D.board.scrollLeft += v; }, 30);
}
function sessDragEnd(e){
  const D = SDRAG; if (!D || e.pointerId !== D.id) return; SDRAG = null;
  clearInterval(D.timer);
  window.removeEventListener("pointermove", sessDragMove); window.removeEventListener("pointerup", sessDragEnd); window.removeEventListener("pointercancel", sessDragEnd);
  D.label.remove(); document.body.classList.remove("pg-is-dragging"); D.card.classList.remove("pg-sdragging"); D.board.classList.remove("pg-bdrag");
  if (D.col) D.col.classList.remove("pg-drop");
  if (e.type === "pointercancel" || !D.col) return;
  const day = D.col.getAttribute("data-day");
  moveSessionDay(D.si, day);
  const name = (D.card.querySelector(".pg-sname") || {}).value || "Workout";
  C.toast(day === "" ? `${name}: no day` : `${name} → ${DOW[+day]}`);
}
/* ---------- drag a workout to another day (Calendar) ----------
 * Grab a workout on the calendar (mouse: press and move; finger: hold, then move; or the ⠿ Move grip on the open one)
 * and drop it on any day, in any week. A day that already has a workout gets both, stacked. */
let CDRAG = null, cdragEnded = 0;
function calDragDown(e){
  const h = e.target.closest && e.target.closest("[data-cdrag]"); if (!h || (e.button && e.button !== 0) || PG.layout !== "cal" || !P()) return;
  const D = CDRAG = { h, id: e.pointerId, x0: e.clientX, y0: e.clientY, on: false, touch: e.pointerType === "touch", sid: h.getAttribute("data-sid"), w: +h.getAttribute("data-w") };
  if (h.classList.contains("pg-cal-grip")){ e.preventDefault(); calDragStart(e); }
  else if (D.touch) D.hold = setTimeout(() => { if (CDRAG === D) calDragStart(e); }, 300);
  window.addEventListener("pointermove", calDragMove); window.addEventListener("pointerup", calDragEnd); window.addEventListener("pointercancel", calDragEnd);
}
function calDragStart(e){
  const D = CDRAG; if (!D || D.on) return; D.on = true;
  const s = (P().weeks[D.w] || { sessions: [] }).sessions.find(x => x.id === D.sid);
  D.name = s ? s.name || "Workout" : "Workout";
  D.label = document.createElement("div"); D.label.className = "pg-dragtag"; D.label.textContent = D.name; document.body.appendChild(D.label);
  D.card = D.h.closest(".pg-cal-open") || D.h; D.card.classList.add("pg-sdragging"); document.body.classList.add("pg-is-dragging");
  if (navigator.vibrate && D.touch) try { navigator.vibrate(12); } catch (x){}
  calDragMove(e);
}
function calDragMove(e){
  const D = CDRAG; if (!D || e.pointerId !== D.id) return;
  if (!D.on){ const far = Math.hypot(e.clientX - D.x0, e.clientY - D.y0);
    if (D.touch){ if (far > 8){ clearTimeout(D.hold); calDragCleanup(); } return; } // a finger moving before the hold is a scroll
    if (far < 6) return; calDragStart(e); }
  D.label.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 10}px)`;
  const el = document.elementFromPoint(e.clientX, e.clientY), day = el && el.closest && el.closest(".pg-cal-d[data-cdate]");
  if (D.day && D.day !== day) D.day.classList.remove("pg-drop");
  D.day = day; if (day) day.classList.add("pg-drop");
  // scroll near the edges: the page up and down, a week's row sideways on a phone
  clearInterval(D.timer); const vy = e.clientY < 90 ? -14 : e.clientY > innerHeight - 70 ? 14 : 0, row = day && day.closest(".pg-cal-days");
  const rr = row && row.scrollWidth > row.clientWidth ? row.getBoundingClientRect() : null, vx = rr ? (e.clientX < rr.left + 40 ? -14 : e.clientX > rr.right - 40 ? 14 : 0) : 0;
  if (vy || vx) D.timer = setInterval(() => { if (vy) scrollBy(0, vy); if (vx) row.scrollLeft += vx; }, 30);
}
function calDragCleanup(){
  const D = CDRAG; if (!D) return; CDRAG = null; clearTimeout(D.hold); clearInterval(D.timer);
  window.removeEventListener("pointermove", calDragMove); window.removeEventListener("pointerup", calDragEnd); window.removeEventListener("pointercancel", calDragEnd);
  if (D.label) D.label.remove(); if (D.card) D.card.classList.remove("pg-sdragging"); if (D.day) D.day.classList.remove("pg-drop"); document.body.classList.remove("pg-is-dragging");
  return D;
}
function calDragEnd(e){
  if (!CDRAG || e.pointerId !== CDRAG.id) return; const D = calDragCleanup();
  if (!D.on) return; cdragEnded = Date.now();
  if (e.type === "pointercancel" || !D.day) return;
  const date = D.day.getAttribute("data-cdate"), tw = +D.day.getAttribute("data-cw"), dow = +D.day.getAttribute("data-dow");
  if (!moveToDay(D.sid, D.w, tw, dow)) return;
  if (PG.calOpen === D.sid){ PG.calAt = date; PG.week = tw; redraw(); }
  const [y, m, d] = date.split("-").map(Number);
  C.toast(`${D.name} → ${new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`);
}
/* Move a workout to weekday dow of program week tw (adding weeks if needed). */
function moveToDay(sid, fw, tw, dow){
  const p = P(); if (!p || !p.weeks[fw]) return false;
  const i = p.weeks[fw].sessions.findIndex(x => x.id === sid); if (i < 0) return false;
  mutate(p => { padWeeks(p, tw); const s = p.weeks[fw].sessions[i]; s.day = dow;
    if (tw !== fw){ p.weeks[fw].sessions.splice(i, 1); p.weeks[tw].sessions.push(s); } });
  return true;
}
function onPointerDown(e){
  const h = e.target.closest && e.target.closest("[data-drag]"); if (!h || (e.button && e.button !== 0) || !P()) return;
  wkFrom(h);
  if (h.getAttribute("data-drag") === "sess") return sessDragStart(e, h);
  e.preventDefault();
  const si = +h.getAttribute("data-s"), ri = +h.getAttribute("data-r"), kind = h.getAttribute("data-drag");
  const s = P().weeks[PG.week].sessions[si];
  const from = kind === "row" ? ri : segments(s.rows).findIndex(g => g.start <= ri && ri <= g.end);
  const tag = document.createElement("div"); tag.className = "pg-dragtag"; tag.hidden = true;
  tag.textContent = kind === "row" ? (s.rows[ri] && s.rows[ri].name) || "Exercise" : "Block " + (letterOf(s.rows[ri] && s.rows[ri].group) || ""); document.body.appendChild(tag);
  DRAG = { kind, si, from, to: from, tbody: h.closest("tbody"), id: e.pointerId, y: e.clientY, moved: false, tag };
  dragItems()[from].rows.forEach(tr => tr.classList.add("pg-dragging"));
  document.body.classList.add("pg-is-dragging");
  try { h.setPointerCapture(e.pointerId); } catch (x){}
  window.addEventListener("pointermove", onPointerMove); window.addEventListener("pointerup", onPointerUp); window.addEventListener("pointercancel", onPointerUp);
}
let scrollTimer = null;
function onPointerMove(e){
  if (!DRAG || e.pointerId !== DRAG.id) return;
  DRAG.y = e.clientY; DRAG.moved = true; markDrop(dropTarget(e.clientY));
  DRAG.tag.hidden = false; DRAG.tag.style.transform = `translate(${e.clientX + 14}px, ${e.clientY - 14}px)`;
  const edge = 70, v = e.clientY < edge ? -14 : e.clientY > window.innerHeight - edge ? 14 : 0;
  clearInterval(scrollTimer); if (v) scrollTimer = setInterval(() => { window.scrollBy(0, v); if (DRAG) markDrop(dropTarget(DRAG.y)); }, 30);
}
function onPointerUp(e){
  if (!DRAG || e.pointerId !== DRAG.id) return;
  clearInterval(scrollTimer);
  window.removeEventListener("pointermove", onPointerMove); window.removeEventListener("pointerup", onPointerUp); window.removeEventListener("pointercancel", onPointerUp);
  document.body.classList.remove("pg-is-dragging");
  const d = DRAG; DRAG = null; d.tag.remove();
  if (e.type === "pointercancel" || !d.moved || !applyMove(d.si, d.kind, d.from, d.to)){
    d.tbody.querySelectorAll(".pg-dragging,.pg-drop-before,.pg-drop-after").forEach(x => x.classList.remove("pg-dragging", "pg-drop-before", "pg-drop-after"));
  }
}
/* Keyboard: focus a handle and press the up or down arrow. */
function onDragKey(e){
  wkFrom(e.target);
  const hs = e.target.closest && e.target.closest('[data-drag="sess"]');
  if (hs && (e.key === "ArrowLeft" || e.key === "ArrowRight")){ // move a workout one day earlier / later
    e.preventDefault();
    const p = P(), si = +hs.getAttribute("data-s"), s = p.weeks[PG.week].sessions[si], dates = weekDates(p, PG.week).map(d => d.getDay());
    const at = hasDay(s) ? dates.indexOf(+s.day) : (e.key === "ArrowRight" ? -1 : 7), to = at + (e.key === "ArrowRight" ? 1 : -1);
    moveSessionDay(si, to < 0 || to > 6 ? "" : dates[to]);
    const n = inWk(`[data-drag="sess"][data-s="${si}"]`); if (n) n.focus();
    return;
  }
  const h = e.target.closest && e.target.closest("[data-drag]"); if (!h || (e.key !== "ArrowUp" && e.key !== "ArrowDown") || !P()) return;
  e.preventDefault();
  const si = +h.getAttribute("data-s"), ri = +h.getAttribute("data-r"), kind = h.getAttribute("data-drag"), s = P().weeks[PG.week].sessions[si];
  const n = kind === "row" ? s.rows.length : segments(s.rows).length;
  const from = kind === "row" ? ri : segments(s.rows).findIndex(g => g.start <= ri && ri <= g.end);
  const to = e.key === "ArrowUp" ? Math.max(0, from - 1) : Math.min(n, from + 2);
  const movedId = kind === "row" ? s.rows[ri].id : null;
  if (!applyMove(si, kind, from, to)) return;
  const s2 = P().weeks[PG.week].sessions[si];
  const newRi = kind === "row" ? s2.rows.findIndex(r => r.id === movedId) : segments(s2.rows)[e.key === "ArrowUp" ? from - 1 : from + 1].start;
  const nh = [...document.querySelectorAll(`#main [data-wk="${PG.week}"] [data-drag="${kind}"][data-s="${si}"][data-r="${newRi}"], #main [data-drag="${kind}"][data-s="${si}"][data-r="${newRi}"]`)].find(x => x.getClientRects().length); if (nh) nh.focus();
}

function attach(ctx){
  if(C && C.A!==ctx.A)PG.clip=null;
  C = ctx;
  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden && document.querySelector("#main .pg-roster") && !PG.clientId)redraw();
  });
  document.addEventListener("pointerdown",()=>{pressing=true;},true);
  document.addEventListener("pointerup",finishPress,true);
  document.addEventListener("pointercancel",finishPress,true);
  window.addEventListener("blur",finishPress);
  let errAt = 0; // a broken button shouldn't fail silently: say what went wrong, so it can be reported
  const onErr = m => { if (!PG.clientId || Date.now() - errAt < 4000) return; errAt = Date.now(); try { C.toast("Something went wrong: " + String(m).slice(0, 140)); } catch (x){} };
  window.addEventListener("error", e => onErr(e.message || e.error));
  window.addEventListener("unhandledrejection", e => onErr(e.reason && e.reason.message || e.reason));
  document.addEventListener("toggle", e => { if (e.target.classList && e.target.classList.contains("pg-briefbox")) PG.briefOpen = e.target.open; else if (e.target.classList && e.target.classList.contains("pg-setup")) PG.setupOpen = e.target.open; }, true);
  if (C.A.programs && C.A.programs.voice){
    VOICE = createVoice({ api: b => C.A.programs.voice(b), onState: () => redraw(),
      onResult: r => { if (!PG.rec) return; PG.vres = { sid: PG.rec.sid, transcript: r.transcript || "", sets: r.sets || [], note: r.note || "" };
        if (r.sets && r.sets.length) PG.rec.lastRow = r.sets[r.sets.length - 1].row_id; redraw(); } });
  }
  document.addEventListener("pointerdown", e => { if (e.target.closest && e.target.closest(".pg-qa-list")) e.preventDefault(); onPointerDown(e); });
  document.addEventListener("pointerdown", calDragDown);
  // Once a finger drag is under way, the page mustn't scroll under it; and the drop mustn't also count as a tap.
  document.addEventListener("touchmove", e => { if (CDRAG && CDRAG.on) e.preventDefault(); }, { passive: false });
  document.addEventListener("click", e => { if (Date.now() - cdragEnded < 400){ e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener("contextmenu", e => { if (CDRAG) e.preventDefault(); });
  document.addEventListener("keydown", workoutShortcut); document.addEventListener("keydown", onDragKey); document.addEventListener("keydown", onBuilderKey);
  document.addEventListener("focusout", e => { const t = e.target; if (t.getAttribute && t.getAttribute("data-pg") === "qa"){ wkFrom(t); const si = t.getAttribute("data-s"), wk = PG.week; setTimeout(() => { const b = document.getElementById("pg-qa-list-" + wk + "-" + si), a = document.activeElement; if (b && !(a && a.getAttribute && a.getAttribute("data-pg") === "qa" && a.getAttribute("data-s") === si)) b.hidden = true; }, 150); } });
  document.addEventListener("focusin", e => { const t = e.target; if (t.getAttribute && t.getAttribute("data-pg") === "qa"){ wkFrom(t); if (t.value.trim()) qaRender(+t.getAttribute("data-s")); } });
}
function preload(){ if (!PG.ready && !PG.loading && C && C.A.programs) load(); }
window.TallyPrograms = { attach, render, onClick, onInput, onChange, state: PG, todos, todoText, preload };
