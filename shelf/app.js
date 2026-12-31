// Shelf — standalone version. Data in Supabase, AI through your own Anthropic API key,
// voice through the browser's built-in speech recognition and speech synthesis.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";
import { SUPABASE_URL, SUPABASE_ANON_KEY, CLAUDE_MODEL } from "./config.js";

"use strict";
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const MOODS = ["cozy","funny","dark","sad","hopeful","tense","mind-bending","romantic","thought-provoking","comforting","epic","weird","slow-burn","fast-paced","inspiring","heartwarming"];
const REC = { yes: "Recommend", depends: "Depends", no: "Skip" };
const REC_ICON = { yes: "✓", depends: "~", no: "✕" };
const CLOTH = [["#7a2e2e","#f1dfc6"],["#27384f","#e9dcc0"],["#2f4a3a","#efe3c6"],["#b8862b","#2a1d0c"],["#5b3552","#f0e0cc"],["#2d5d5f","#efe6cf"],["#9a4a26","#f6e6cd"],["#4a5560","#efe6d6"],["#6b6b33","#f4ecd2"],["#d9cbb0","#3a2a1d"],["#1f2b2a","#d9b56b"],["#8c5a6b","#f6e8de"]];
const POSTER = [["#1d3557","#e63946"],["#2b2d42","#ef8354"],["#264653","#2a9d8f"],["#3d1e6d","#c86fc9"],["#0b3d2e","#d4a017"],["#5c1a1b","#f4a259"],["#14213d","#4ea8de"],["#2d1e2f","#e07a5f"],["#1b4332","#95d5b2"],["#3c096c","#ff9e00"]];

const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} },
};
const S = { items: [], loaded: false, user: null, offline: false,
  speak: LS.get("shelf.speak") !== "0", voice: LS.get("shelf.voice", ""),
  filter: { rec: "all", tag: "", q: "" }, open: {}, iv: null, editing: null, ivAbort: null };

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

/* ---------- toast & banner ---------- */
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3000); }
function banner(msg) { const b = $("#banner"); b.textContent = msg || ""; b.hidden = !msg; }

/* ---------- sign-in (email + password; your one account is created in the Supabase dashboard) ---------- */
function showGate() {
  $("#app").hidden = true; $("#gate").hidden = false; $("#gate-err").hidden = true;
  setTimeout(() => ($("#email").value ? $("#password") : $("#email")).focus(), 30);
}
function gateErr(msg) { const e = $("#gate-err"); e.textContent = msg; e.hidden = !msg; }
$("#signin-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#email").value.trim(), password = $("#password").value;
  if (!email || !password) { gateErr("Enter your email and password."); return; }
  const btn = $("#signin-btn"); btn.disabled = true; btn.textContent = "Signing in…"; gateErr("");
  let error;
  try { ({ error } = await sb.auth.signInWithPassword({ email, password })); } catch (err) { error = err; }
  btn.disabled = false; btn.textContent = "Sign in";
  if (error) {
    gateErr(/invalid login|credentials/i.test(error.message) ? "That email and password don't match. Check them and try again."
      : /not confirmed/i.test(error.message) ? "This account isn't confirmed yet. In Supabase, open the user and confirm them (see the setup guide)."
      : /fetch|network/i.test(error.message) ? "Can't reach Shelf's server. Check your connection."
      : "Sign-in failed: " + error.message);
    return;
  }
  LS.set("shelf.email", email); $("#password").value = "";
});

let started = false;
sb.auth.onAuthStateChange((event, session) => {
  if (session?.user) {
    const changed = !S.user || S.user.id !== session.user.id;
    S.user = session.user;
    if (changed || !started) { started = true; enterApp(); }
  } else {
    S.user = null; started = false; S.items = []; S.loaded = false;
    $("#email").value = LS.get("shelf.email", ""); showGate();
  }
});

/* ---------- data (Supabase) ---------- */
const cacheKey = () => `shelf.cache.${S.user?.id}`;
function enterApp() {
  $("#gate").hidden = true; $("#app").hidden = false;
  try { const c = JSON.parse(LS.get(cacheKey(), "null")); if (Array.isArray(c)) { S.items = c; S.loaded = true; } } catch (e) {}
  render(); showMics(); loadItems();
  if (!apiKey()) banner("To use “Tell me about it” and Ask my shelf on this device, add your Anthropic API key in Settings (⚙︎).");
}
async function loadItems() {
  const { data, error } = await sb.from("items").select("id,data,created_at");
  if (error) {
    S.offline = true; S.loaded = true;
    banner(S.items.length ? "You're offline or Shelf can't reach your data. Showing the copy saved on this device; changes need a connection." : "Your shelves can't be reached right now. Check your connection, then reopen Shelf.");
    render(); return;
  }
  S.offline = false;
  S.items = data.map(r => ({ ...r.data, createdAt: r.data?.createdAt || r.created_at, id: r.id }));
  S.loaded = true; LS.set(cacheKey(), JSON.stringify(S.items));
  if ($("#banner").textContent.startsWith("You're offline") || $("#banner").textContent.startsWith("Your shelves")) banner("");
  render();
}
function cleanBody(item) {
  const { id, ...body } = item; const out = {};
  Object.entries(body).forEach(([k, v]) => { if (v !== undefined && v !== null) out[k] = v; });
  return out;
}
async function saveItem(item) {
  const now = new Date().toISOString();
  const body = cleanBody(item); body.updatedAt = now; if (!body.createdAt) body.createdAt = now;
  const q = item.id
    ? sb.from("items").update({ data: body, updated_at: now }).eq("id", item.id).select("id").single()
    : sb.from("items").insert({ data: body }).select("id").single();
  const { data, error } = await q;
  if (error) { toast("That didn't save. Check your connection and try again."); return false; }
  const saved = { ...body, id: data.id };
  const k = S.items.findIndex(i => i.id === data.id);
  if (k >= 0) S.items[k] = saved; else S.items.push(saved);
  LS.set(cacheKey(), JSON.stringify(S.items)); render();
  return data.id;
}
async function deleteItem(id) {
  const { error } = await sb.from("items").delete().eq("id", id);
  if (error) { toast("That didn't delete. Try again."); return false; }
  S.items = S.items.filter(i => i.id !== id); LS.set(cacheKey(), JSON.stringify(S.items)); render(); return true;
}
// Re-sync when you come back to the app (e.g. after adding something on your other device).
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.user && !dlg.open) loadItems(); });

/* ---------- Claude (your own API key, called straight from this browser) ---------- */
const apiKey = () => LS.get("shelf.apiKey", "");
let AnthropicMod = null;
async function anthropic() {
  if (!AnthropicMod) AnthropicMod = (await import("https://esm.sh/@anthropic-ai/sdk@1.14.0")).default;
  return AnthropicMod;
}
class ClaudeError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
async function claudeJSON(prompt, schema, { effort = "medium", signal, maxTokens = 8000 } = {}) {
  const key = apiKey(); if (!key) throw new ClaudeError("no_key");
  let Anthropic;
  try { Anthropic = await anthropic(); } catch (e) { throw new ClaudeError("network"); }
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 });
  const params = {
    model: CLAUDE_MODEL, max_tokens: maxTokens,
    output_config: { effort, format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: prompt }],
  };
  let res;
  try {
    // Server-side fallback: if the model declines, the API retries on a fallback model in the same call.
    res = await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, { signal });
  } catch (e) {
    if (e instanceof Anthropic.APIUserAbortError || signal?.aborted) throw new ClaudeError("cancelled");
    if (e instanceof Anthropic.AuthenticationError) throw new ClaudeError("auth");
    if (e instanceof Anthropic.PermissionDeniedError) throw new ClaudeError("auth");
    if (e instanceof Anthropic.RateLimitError) throw new ClaudeError("rate_limited");
    if (e instanceof Anthropic.BadRequestError) {
      if (/credit balance/i.test(e.message)) throw new ClaudeError("credits");
      if (/fallback/i.test(e.message)) {
        // Older API surface without the fallback beta: retry plainly once.
        try { res = await client.messages.create(params, { signal }); } catch (e2) { throw new ClaudeError("failed", e2.message); }
      } else throw new ClaudeError("failed", e.message);
    } else if (e instanceof Anthropic.APIConnectionError) throw new ClaudeError("network");
    else throw new ClaudeError("failed", e?.message);
  }
  if (res.stop_reason === "refusal") throw new ClaudeError("refusal");
  const text = res.content.filter(b => b.type === "text").map(b => b.text).join("");
  try { return JSON.parse(text); } catch (e) { throw new ClaudeError("failed", "unreadable reply"); }
}
function claudeErrMsg(e) {
  switch (e?.code) {
    case "no_key": return "Add your Anthropic API key in Settings (⚙︎) to use this.";
    case "auth": return "Your Anthropic API key didn't work. Check it in Settings (⚙︎).";
    case "credits": return "Your Anthropic account is out of credits. Add some at platform.claude.com.";
    case "rate_limited": return "Too many requests just now. Try again in a minute.";
    case "network": return "Can't reach Claude right now. Check your connection.";
    case "refusal": return "Claude couldn't help with that one. Try rewording it.";
    default: return "That didn't work. Try again.";
  }
}

/* ---------- voice: speech recognition (dictation) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// D.ok: the mic button is shown (browser supports it and you haven't turned it off in Settings).
// D.wantOn: you tapped the mic and haven't tapped Stop. Browsers end a listening session on their own
// (after a pause, or after about a minute on iPhone), so while wantOn is true we quietly start a new one.
// An error never hides the mic for good: it shows what went wrong, and the next tap tries again.
const D = { rec: null, active: false, wantOn: false, target: null, quiet: 0, ok: !!SR && LS.get("shelf.micOff") !== "1" };
const MIC_MAX_QUIET = 3; // stop after this many back-to-back sessions with no words heard
function showMics() {
  document.querySelectorAll("[data-mic]").forEach(b => b.hidden = !D.ok);
  document.querySelectorAll("[data-mic-note]").forEach(n => n.hidden = D.ok);
}
function setMicUI() {
  document.querySelectorAll("[data-mic]").forEach(b => {
    const on = (D.wantOn || D.active) && b.dataset.mic === D.target;
    b.classList.toggle("listening", on);
    if (b.dataset.label) b.querySelector("span").textContent = on ? "Stop" : b.dataset.label;
  });
}
function setMicStatus(msg, warn = false) {
  const s = D.target && document.getElementById(D.target + "-mic-status");
  if (s) { s.textContent = msg || ""; s.classList.toggle("warn", !!warn); }
  else if (msg && warn) toast(msg);
}
const MIC_ERRORS = {
  "not-allowed": "Shelf isn't allowed to use the microphone. Allow it for this site in your browser's settings, then tap the mic again. You can also type, or use the mic on your keyboard.",
  "service-not-allowed": "Voice typing isn't available right now. On iPhone, check Settings → General → Keyboard → Enable Dictation is on. Tap the mic to try again, or use the mic on your keyboard.",
  "audio-capture": "Couldn't get the microphone. Another app, a call, or the read-aloud voice may be using it. Tap the mic to try again.",
  "network": "Voice typing needs an internet connection. Tap the mic to try again.",
  "language-not-supported": "Voice typing doesn't support your device's language here. Use the mic on your keyboard instead.",
};
// Move any gray "still hearing" words into the answer, so stopping or moving on never loses them.
function commitPartial(targetId) {
  const el = targetId && document.getElementById(targetId), p = targetId && document.getElementById(targetId + "-partial");
  const extra = p?.textContent.trim();
  if (el && extra) { const v = el.value.replace(/\s+$/, ""); el.value = v ? v + " " + extra : extra; el.dispatchEvent(new Event("input", { bubbles: true })); }
  if (p) p.textContent = "";
}
function micToggle(targetId) {
  if (!D.ok) return;
  if ((D.wantOn || D.active) && D.target === targetId) { stopDictation(); setMicStatus(""); return; }
  if (D.rec) { D.wantOn = false; commitPartial(D.target); try { D.rec.abort(); } catch (e) {} D.rec = null; D.active = false; }
  stopSpeaking();
  D.target = targetId; D.wantOn = true; D.quiet = 0;
  startListening();
}
function startListening() {
  const targetId = D.target;
  const el = document.getElementById(targetId);
  if (!el) { D.wantOn = false; setMicUI(); return; }
  const partial = document.getElementById(targetId + "-partial");
  const base = el.value.replace(/\s+$/, "");
  const r = new SR();
  r.lang = navigator.language || "en-US"; r.continuous = true; r.interimResults = true;
  let heard = false, failed = null;
  D.rec = r; D.active = true; setMicUI();
  setMicStatus("Listening… Tap Stop when you're done.");
  r.onresult = (e) => {
    if (D.rec !== r) return;
    let fin = "", interim = "";
    for (let i = 0; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else interim += t; }
    fin = fin.trim();
    if (fin || interim.trim()) { heard = true; D.quiet = 0; }
    el.value = base && fin ? base + " " + fin : (base || fin);
    if (partial) partial.textContent = interim;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  r.onerror = (e) => {
    if (D.rec !== r) return;
    if (e.error === "no-speech" || e.error === "aborted") return; // a pause; onend decides whether to keep going
    failed = e.error;
    D.wantOn = false;
    setMicStatus(MIC_ERRORS[e.error] || `The microphone stopped (${e.error}). Tap it to try again.`, true);
  };
  r.onend = () => {
    if (D.rec !== r) return;
    D.active = false; D.rec = null;
    commitPartial(targetId);
    const stillHere = el.isConnected && document.getElementById(targetId) === el;
    if (D.wantOn && stillHere) {
      if (!heard) D.quiet += 1;
      if (D.quiet < MIC_MAX_QUIET) { setTimeout(() => { if (D.wantOn && !D.rec && D.target === targetId) startListening(); }, 200); return; }
      setMicStatus("Stopped listening after a long pause. Tap the mic to keep going.");
    } else if (!failed && stillHere) setMicStatus("");
    D.wantOn = false; setMicUI();
  };
  try { r.start(); }
  catch (e) { D.rec = null; D.active = false; D.wantOn = false; setMicUI(); setMicStatus(`The microphone didn't start (${e?.name || "error"}). Tap it to try again, or tap the answer box and use the mic on your keyboard.`, true); }
}
function stopDictation() {
  D.wantOn = false;
  commitPartial(D.target);
  if (D.rec) { try { D.rec.stop(); } catch (e) {} }
  setMicUI();
}

/* ---------- voice: reading questions aloud ---------- */
const TTS = "speechSynthesis" in window ? window.speechSynthesis : null;
function voices() { if (!TTS) return []; const lang = (navigator.language || "en").slice(0, 2); return TTS.getVoices().filter(v => v.lang && v.lang.toLowerCase().startsWith(lang)); }
function pickVoice() {
  const vs = voices();
  return vs.find(v => v.name === S.voice) || vs.find(v => /premium|enhanced|natural|neural/i.test(v.name)) || vs.find(v => v.default) || vs[0] || null;
}
function say(text) {
  if (!TTS || !S.speak || !text) return;
  try { TTS.cancel(); const u = new SpeechSynthesisUtterance(text); const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; } u.rate = 1; TTS.speak(u); } catch (e) {}
}
function stopSpeaking() { if (TTS) try { TTS.cancel(); } catch (e) {} }
function refreshSpeakToggle() { const b = $("#speak-toggle"); if (b) { b.hidden = !TTS; b.setAttribute("aria-pressed", S.speak ? "true" : "false"); b.textContent = S.speak ? "🔊 Reading questions aloud" : "🔈 Read questions aloud"; } }
if (TTS) TTS.onvoiceschanged = () => { if ($("#voice-select")) fillVoices(); };

/* ---------- filters ---------- */
function matches(it) {
  const f = S.filter;
  if (f.rec !== "all" && it.rec !== f.rec) return false;
  if (f.tag && ![...(it.moods || []), ...(it.genres || [])].map(x => x.toLowerCase()).includes(f.tag)) return false;
  if (f.q) { const hay = [it.title, it.creator, it.summary, it.standout, it.recFor, it.notFor, ...(it.moods||[]), ...(it.genres||[]), ...(it.interview||[]).map(x => x.a)].join(" ").toLowerCase(); if (!hay.includes(f.q.toLowerCase())) return false; }
  return true;
}

/* ---------- "Did I read…?" quick lookup ---------- */
// Forgiving match: ignores case, accents, punctuation and "the/a/an", matches the start of words in any
// order, allows one typo per longer word, and falls back to your notes. Best matches first.
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/&/g, " and ").replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set(["the", "a", "an", "of", "and"]);
function oneTypo(a, b) { // true if a and b differ by at most one edit
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
const wordHit = (words, t) => words.some(w => w.startsWith(t));
const wordNear = (words, t) => t.length >= 4 && words.some(w => oneTypo(w, t) || (w.length > t.length && oneTypo(w.slice(0, t.length), t)));
function findMatches(q) {
  const qn = norm(q); if (!qn) return [];
  let toks = qn.split(" ").filter(t => !STOP.has(t)); if (!toks.length) toks = qn.split(" ");
  const out = [];
  for (const it of S.items) {
    const tn = norm(it.title), tw = tn.split(" "), cw = norm(it.creator).split(" "), both = tw.concat(cw);
    let score = 0, why = "";
    if (tn === qn) score = 1000;
    else if (tn.startsWith(qn) || tn.replace(/^(the|a|an) /, "").startsWith(qn)) score = 900;
    else if (toks.every(t => wordHit(tw, t))) score = 800;
    else if (toks.every(t => wordHit(both, t))) score = 700;
    else if (toks.every(t => wordHit(both, t) || wordNear(both, t))) { score = 500; why = "close match"; }
    else if (qn.length >= 4) {
      const notes = norm([it.summary, it.standout, it.recFor, it.notFor, ...(it.interview || []).map(x => x.a)].join(" "));
      if (` ${notes} `.includes(` ${qn}`)) { score = 100; why = "mentioned in your notes"; }
    }
    if (score) out.push({ it, score: score + (it.status === "want" ? 0 : 50), why });
  }
  // Typo matches only help when nothing matched properly; otherwise they're noise ("maid" ≈ "raid").
  const exact = out.some(m => m.score >= 700);
  return out.filter(m => !exact || m.why !== "close match")
    .sort((a, b) => b.score - a.score || (a.it.title || "").length - (b.it.title || "").length).slice(0, 8);
}
// The one-line answer to "did you read it?": your verdict, or else the first sentence of your take.
function gistOf(i) {
  if (i.verdict) return i.verdict;
  const t = String(i.summary || i.blurb || "").trim(); if (!t) return "";
  const first = (t.match(/^.+?[.!?](?=\s|$)/) || [t])[0];
  return first.length > 140 ? first.slice(0, 137).replace(/\s+\S*$/, "") + "…" : first;
}
// Small cover for lists and the detail header: real cover if Shelf has found one, else the designed colour.
function thumbHTML(i, w) {
  const movie = i.kind === "movie", h = hash(i.title || i.id);
  const [c1] = movie ? POSTER[h % POSTER.length] : CLOTH[h % CLOTH.length];
  const ck = coverKeyFor(i), url = ck ? coverURL(ck) : "";
  if (ck && !url) setTimeout(() => covQueue(ck), 0); // fetch it now; paintCover fills it in
  return `<span class="thumb" aria-hidden="true" style="--c1:${c1};width:${w}"${ck ? ` data-ck="${esc(ck)}"` : ""}>${url ? `<img alt="" src="${esc(url)}" referrerpolicy="no-referrer">` : ""}</span>`;
}
function whenText(i) {
  if (i.status === "want") return i.kind === "movie" ? "On my want-to-watch list" : "On my want-to-read list";
  const verb = i.kind === "movie" ? "Watched" : "Read";
  if (i.finishedOn) return `${verb} ${fmtDate(i.finishedOn)}`;
  if (i.readYear) return `${verb} in ${i.readYear}`;
  return verb;
}
const F = { sel: -1, hits: [] };
function updateFinder() {
  const input = $("#find-input"), list = $("#find-results"); if (!input) return;
  const q = input.value.trim();
  if (!q) { list.hidden = true; list.innerHTML = ""; input.setAttribute("aria-expanded", "false"); F.hits = []; F.sel = -1; return; }
  F.hits = findMatches(q); F.sel = F.hits.length ? 0 : -1;
  if (!F.hits.length) {
    list.innerHTML = `<li class="find-empty"><p>No “${esc(q)}” on your shelf${S.loaded ? "" : " yet (still loading)"}.</p>
      <div class="row-btns"><button class="btn" type="button" data-act="find-add" data-status="want" data-title="${esc(q)}">Add to Want to read</button>
      <button class="btn" type="button" data-act="find-add" data-status="finished" data-title="${esc(q)}">I've read it, add it</button></div></li>`;
  } else {
    list.innerHTML = F.hits.map(({ it, why }, k) => {
      const gist = it.status === "want" ? "" : gistOf(it);
      const sub = [it.creator, it.kind === "movie" ? "Movie" : "Book", whenText(it), why].filter(Boolean).join(" · ");
      const side = it.status === "want" ? `<span class="badge want">On my list</span>`
        : `${it.rec ? `<span class="badge ${esc(it.rec)}">${REC_ICON[it.rec]} ${REC[it.rec]}</span>` : ""}${it.stars ? `<span class="stars" aria-label="${it.stars} stars">${starStr(it.stars)}</span>` : ""}`;
      return `<li role="presentation"><button class="find-hit" type="button" role="option" id="find-opt-${k}" aria-selected="${k === F.sel}" data-open="${esc(it.id)}">
        ${thumbHTML(it, "30px")}
        <span class="find-main"><span class="find-title">${esc(it.title)}</span><span class="find-sub">${esc(sub)}</span>${gist ? `<span class="find-verdict">“${esc(gist)}”</span>` : ""}</span>
        <span class="find-side">${side}</span></button></li>`;
    }).join("");
  }
  list.hidden = false; input.setAttribute("aria-expanded", "true");
  if (F.sel >= 0) input.setAttribute("aria-activedescendant", "find-opt-" + F.sel); else input.removeAttribute("aria-activedescendant");
}
function moveFinder(d) {
  if (!F.hits.length) return;
  F.sel = (F.sel + d + F.hits.length) % F.hits.length;
  document.querySelectorAll(".find-hit").forEach((b, k) => b.setAttribute("aria-selected", k === F.sel));
  $("#find-input").setAttribute("aria-activedescendant", "find-opt-" + F.sel);
  document.getElementById("find-opt-" + F.sel)?.scrollIntoView({ block: "nearest" });
}
const byFinished = (a, b) => (b.finishedOn || b.createdAt || "").localeCompare(a.finishedOn || a.createdAt || "");
const byCreated = (a, b) => (b.createdAt || "").localeCompare(a.createdAt || "");
const starStr = (n) => n ? "★".repeat(n) + "☆".repeat(5 - n) : "";

/* ---------- render shelves ---------- */
function render() {
  const books = S.items.filter(i => i.kind === "book"), movies = S.items.filter(i => i.kind === "movie");
  const fin = (a) => a.filter(i => i.status !== "want");
  const rec = S.items.filter(i => i.rec === "yes").length;
  $("#stats").textContent = S.items.length ? `${fin(books).length} books read · ${fin(movies).length} movies watched · ${rec} recommended` : "Books read and movies watched, in my own words.";
  $("#books-count").textContent = books.length ? `${fin(books).length} read · ${books.length - fin(books).length} on the list` : "";
  $("#movies-count").textContent = movies.length ? `${fin(movies).length} watched · ${movies.length - fin(movies).length} on the list` : "";

  const tags = new Set(); S.items.forEach(i => [...(i.moods||[]), ...(i.genres||[])].forEach(t => t && tags.add(t.toLowerCase())));
  const sel = $("#mood-filter"); const cur = sel.value;
  sel.innerHTML = `<option value="">Any mood or genre</option>` + [...tags].sort().map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  sel.value = tags.has(cur) ? cur : ""; S.filter.tag = sel.value;

  const filtering = S.filter.rec !== "all" || S.filter.tag || S.filter.q;
  shelf("#books-finished", books.filter(i => i.status !== "want"), "book", "finished", filtering);
  shelf("#books-want", books.filter(i => i.status === "want"), "book", "want", filtering);
  shelf("#movies-finished", movies.filter(i => i.status !== "want"), "movie", "finished", filtering);
  shelf("#movies-want", movies.filter(i => i.status === "want"), "movie", "want", filtering);
  if ($("#find-input")?.value.trim()) updateFinder();
}
// Finished shelves are grouped by the year you finished (finishedOn, or readYear from imports), newest first.
// The two most recent years start open; older years fold to one row you can expand.
const yearOf = (i) => (i.finishedOn || "").slice(0, 4) || String(i.readYear || "");
function shelf(sel, list, kind, status, filtering) {
  const el = $(sel);
  const shown = list.filter(matches).sort(status === "want" ? byCreated : byFinished);
  if (!S.loaded) { el.innerHTML = status === "want" ? "" : `<div class="empty-shelf">Taking your ${kind === "book" ? "books" : "movies"} down from the shelf…</div>`; return; }
  const wantTitle = kind === "book" ? "Want to read" : "Want to watch";
  if (!shown.length) {
    if (filtering && list.length) { el.innerHTML = status === "want" ? "" : `<div class="empty-shelf"><span>Nothing here matches your filters.</span></div>`; return; }
    const msg = status === "want" ? (kind === "book" ? "Books you mean to read go here." : "Movies you mean to watch go here.") :
      (kind === "book" ? "Finish a book and it lands here, on this year's shelf." : "Watch a movie and it lands here, on this year's shelf.");
    const btn = status === "want" ? `<button type="button" data-quick="${kind}:want">Add one</button>` : `<button type="button" data-new="${kind}">Log one</button>`;
    el.innerHTML = `${status === "want" ? `<div class="year-head"><h3>${wantTitle}</h3></div>` : ""}<div class="empty-shelf"><span>${msg}</span>${btn}</div>`;
    return;
  }
  if (status === "want") {
    el.innerHTML = groupHTML(`${kind}-want`, wantTitle, `${shown.length} on the list`, shown, filtering, false);
  } else {
    const by = new Map();
    shown.forEach(i => { const y = yearOf(i) || "Undated"; if (!by.has(y)) by.set(y, []); by.get(y).push(i); });
    const years = [...by.keys()].sort((a, b) => a === "Undated" ? 1 : b === "Undated" ? -1 : b.localeCompare(a));
    const recent = years.filter(y => y !== "Undated").slice(0, 2);
    const noun = kind === "book" ? "book" : "movie";
    el.innerHTML = years.map(y => {
      const l = by.get(y), five = l.filter(i => i.stars === 5).length;
      const sub = `${l.length} ${noun}${l.length === 1 ? "" : "s"}${five ? ` · ${five} five-star` : ""}`;
      return groupHTML(`${kind}-${y}`, y, sub, l, filtering, recent.includes(y));
    }).join("");
  }
  watchCovers(el);
}
const FOLD_SHOW = 14; // covers drawn in a folded row (the row itself clips to one line)
function groupHTML(key, title, sub, list, filtering, openDefault) {
  const foldable = !filtering && list.length > 4;
  const open = !foldable || (key in S.open ? S.open[key] : openDefault);
  const items = open ? list : list.slice(0, FOLD_SHOW);
  return `<div class="year">
    <div class="year-head"><h3>${esc(title)}</h3><span class="count">${esc(sub)}</span>
      ${foldable ? `<button class="btn ghost yt" type="button" data-fold="${esc(key)}" aria-expanded="${open}">${open ? "Show less" : `Show all ${list.length}`}</button>` : ""}</div>
    <div class="covers${open ? "" : " folded"}">${items.map(coverHTML).join("")}</div></div>`;
}
function coverHTML(i) {
  const movie = i.kind === "movie", h = hash(i.title || i.id);
  const [c1, c2] = movie ? POSTER[h % POSTER.length] : CLOTH[h % CLOTH.length];
  const label = `${i.title}${i.creator ? (movie ? ", directed by " : " by ") + i.creator : ""}${i.status === "want" ? "" : (i.rec ? ", " + REC[i.rec] : "") + (i.stars ? ", " + i.stars + " stars" : "")}`;
  const ck = coverKeyFor(i), url = ck ? coverURL(ck) : "";
  return `<button class="book${movie ? " is-movie" : ""}${i.status === "want" ? " want" : ""}" type="button" data-open="${esc(i.id)}" aria-label="${esc(label)}">
    <span class="cover" style="--c1:${c1};--c2:${c2}"${ck ? ` data-ck="${esc(ck)}"` : ""}>
      <span class="cv-d"><span class="cv-t">${esc(i.title)}</span><span class="cv-a">${esc(i.creator || "")}</span></span>
      ${url ? `<img alt="" src="${esc(url)}" referrerpolicy="no-referrer" decoding="async">` : ""}
      ${i.status === "want" ? `<span class="ribbon"></span>` : (i.rec ? `<span class="dot ${esc(i.rec)}"></span>` : "")}
    </span>
    <span class="cap"><span class="cap-t">${esc(i.title)}</span>${i.stars && i.status !== "want" ? `<span class="cap-s" aria-hidden="true">${starStr(i.stars)}</span>` : ""}</span></button>`;
}

/* ---------- real book covers (Open Library) ---------- */
// Looks up each book's title + author on Open Library (a free public book database) and shows its cover.
// Only titles and authors are sent. Results are remembered on this device; if nothing turns up (or you're
// offline) the designed cover stays. Movies always use designed covers. Turn it off in Settings.
const realCovers = () => LS.get("shelf.realCovers", "1") !== "0";
const COV = { map: {}, info: {}, q: [], pending: new Set(), busy: 0, io: null };
try { COV.map = JSON.parse(LS.get("shelf.covers", "{}")) || {}; } catch (e) {}
function coverKeyFor(i) {
  if (i.kind === "movie" || i.noCover || !realCovers() || !i.title) return "";
  const k = norm(i.title) + "|" + norm(i.creator);
  COV.info[k] = [i.title, i.creator || ""];
  return k;
}
const covKnown = (k) => { const c = COV.map[k]; return !!c && (c.id > 0 || Date.now() - (c.t || 0) < 14 * 864e5); }; // retry misses after 2 weeks
const coverURL = (k) => COV.map[k]?.id > 0 ? `https://covers.openlibrary.org/b/id/${COV.map[k].id}-M.jpg?default=false` : "";
function watchCovers(root) {
  // A folded year whose covers all fit on one row doesn't need "Show all".
  requestAnimationFrame(() => root.querySelectorAll(".covers.folded").forEach(c => {
    const all = c.children.length >= FOLD_SHOW ? false : c.scrollHeight <= c.clientHeight + 2;
    c.parentElement.querySelector(".yt")?.classList.toggle("fits", all);
  }));
  root.querySelectorAll(".cover img").forEach(im => { if (im.complete && im.naturalWidth) im.classList.add("on"); });
  const els = [...root.querySelectorAll(".cover[data-ck]")].filter(c => !c.querySelector("img") && !covKnown(c.dataset.ck));
  if (!els.length) return;
  if (!("IntersectionObserver" in window)) { els.forEach(c => covQueue(c.dataset.ck)); return; }
  COV.io ||= new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { COV.io.unobserve(e.target); covQueue(e.target.dataset.ck); } }), { rootMargin: "400px" });
  els.forEach(c => COV.io.observe(c));
}
function covQueue(k) { if (!k || covKnown(k) || COV.pending.has(k)) return; COV.pending.add(k); COV.q.push(k); covPump(); }
function covPump() {
  while (COV.busy < 3 && COV.q.length) {
    const k = COV.q.shift(); COV.busy++;
    olLookup(k).then(id => { COV.map[k] = { id, t: Date.now() }; saveCovers(); if (id) paintCover(k); })
      .catch(() => {}) // offline or rate-limited: try again next time
      .finally(() => { COV.busy--; COV.pending.delete(k); covPump(); });
  }
}
let covSaveT; function saveCovers() { clearTimeout(covSaveT); covSaveT = setTimeout(() => LS.set("shelf.covers", JSON.stringify(COV.map)), 400); }
async function olLookup(k) {
  const [rawT, rawA] = COV.info[k] || k.split("|");
  const title = rawT.replace(/\(.*?\)/g, "").split(/:\s/)[0].trim();
  const author = (rawA || "").split(/\s*(?:&|,|\band\b)\s*/)[0].trim();
  const enc = encodeURIComponent, getJSON = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error("ol " + r.status); return r.json(); };
  const tries = [`title=${enc(title)}${author ? `&author=${enc(author)}` : ""}`, `q=${enc(title + (author ? " " + author : ""))}`];
  for (const t of tries) {
    const j = await getJSON(`https://openlibrary.org/search.json?${t}&limit=5&fields=key,cover_i,language`);
    const d = (j.docs || []).find(d => d.cover_i > 0); if (!d) continue;
    // The book's main cover is sometimes a translation (Spanish, French…). Prefer an English edition's cover.
    if (d.key && !(d.language?.length === 1 && d.language[0] === "eng")) {
      try {
        const ed = await getJSON(`https://openlibrary.org${d.key}/editions.json?limit=80`);
        const want = norm(title);
        const en = (ed.entries || []).filter(e => e.covers?.[0] > 0 && (e.languages || []).some(l => l.key === "/languages/eng"));
        const best = en.find(e => norm(e.title) === want) || en[0];
        if (best) return best.covers[0];
      } catch (e) {}
    }
    return d.cover_i;
  }
  return 0;
}
function paintCover(k) {
  const url = coverURL(k); if (!url) return;
  document.querySelectorAll(`.cover[data-ck="${CSS.escape(k)}"],.thumb[data-ck="${CSS.escape(k)}"]`).forEach(c => {
    if (c.querySelector("img")) return;
    const im = new Image(); im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async"; im.src = url;
    c.insertBefore(im, c.querySelector(".dot,.ribbon"));
  });
}
// Fade real covers in once loaded; drop any that fail so the designed cover shows.
document.addEventListener("load", (e) => { if (e.target.tagName === "IMG" && e.target.closest(".cover,.thumb")) e.target.classList.add("on"); }, true);
document.addEventListener("error", (e) => { if (e.target.tagName === "IMG" && e.target.closest(".cover,.thumb")) e.target.remove(); }, true);

/* ---------- dialog ---------- */
const dlg = $("#dlg");
function openDialog(html) { $("#dlg-inner").innerHTML = html; showMics(); setMicUI(); refreshSpeakToggle(); if (!dlg.open) dlg.showModal(); }
function closeDialog() { stopDictation(); stopSpeaking(); if (S.ivAbort) S.ivAbort.abort(); dlg.close(); S.iv = null; S.editing = null; }
dlg.addEventListener("cancel", (e) => { e.preventDefault(); closeDialog(); });
dlg.addEventListener("click", (e) => { if (e.target === dlg) closeDialog(); });
const closeBtn = `<button class="btn ghost icon-btn" type="button" data-act="close" aria-label="Close">✕</button>`;

/* ---------- detail ---------- */
function openDetail(id) {
  const i = S.items.find(x => x.id === id); if (!i) return;
  const kindWord = i.kind === "book" ? "Book" : "Movie";
  const finishedWord = i.kind === "book" ? "Read" : "Watched";
  const tags = [...(i.moods || []), ...(i.genres || [])];
  const qa = (i.interview || []).filter(x => x.a);
  const origNotes = qa.length === 1 && /^My original notes/.test(qa[0].q || ""); // notes imported from OneNote: show them open
  openDialog(`
    <div class="dlg-head" style="justify-content:flex-start;gap:14px">${thumbHTML(i, "58px")}<div class="brand" style="gap:6px;flex:1;min-width:0"><span class="label">${kindWord}${i.status === "want" ? (i.kind === "book" ? " · Want to read" : " · Want to watch") : ""}</span>
      <h2>${esc(i.title)}</h2><span class="muted">${esc([i.creator, i.year].filter(Boolean).join(" · "))}</span></div>${closeBtn}</div>
    <div class="dlg-body">
      <div class="meta-row">
        ${i.status === "want" ? `<span class="badge want">On my list</span>` : i.rec ? `<span class="badge ${esc(i.rec)}">${REC_ICON[i.rec]} ${REC[i.rec]}</span>` : ""}
        ${i.stars ? `<span class="stars" aria-label="${i.stars} out of 5 stars">${starStr(i.stars)}</span>` : ""}
        ${i.status !== "want" && (i.finishedOn || i.readYear) ? `<span class="muted" style="font-size:13px">${esc(whenText(i))}</span>` : ""}
      </div>
      ${i.verdict ? `<p class="verdict">${esc(i.verdict)}</p>` : ""}
      ${tags.length ? `<div class="meta-row">${tags.map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div>` : ""}
      ${i.standout ? `<p class="quote">“${esc(i.standout)}”</p>` : ""}
      ${i.summary ? `<div class="field"><span class="label">My take</span><p class="prose">${esc(i.summary)}</p></div>` : ""}
      ${i.recFor || i.notFor ? `<div class="grid2">${i.recFor ? `<div class="field"><span class="label">Who it's for</span><p class="prose">${esc(i.recFor)}</p></div>` : ""}${i.notFor ? `<div class="field"><span class="label">Skip it if</span><p class="prose">${esc(i.notFor)}</p></div>` : ""}</div>` : ""}
      ${i.blurb ? `<div class="blurb"><span class="label">Rec to send a friend</span><p id="blurb-text">${esc(i.blurb)}</p><div><button class="btn" type="button" data-act="copy-blurb">Copy</button></div></div>` : ""}
      ${origNotes ? `<div class="orig-notes"><span class="label">${esc(qa[0].q)}</span><p>${esc(qa[0].a)}</p></div>` : ""}
      ${qa.length && !origNotes ? `<details class="more"><summary>What I said</summary><div class="qa">${qa.map(x => `<div><b>${esc(x.q)}</b><p>${esc(x.a)}</p></div>`).join("")}</div></details>` : ""}
      ${!i.summary && !qa.length && i.status !== "want" ? `<p class="muted" style="margin:0">Quick-added. Tap “Tell me about it” to add your thoughts while you still remember them.</p>` : ""}
    </div>
    <div class="dlg-foot">
      <button class="btn danger ghost" type="button" data-act="delete" data-id="${esc(i.id)}">Delete</button>
      <div class="right">
        <button class="btn" type="button" data-act="edit" data-id="${esc(i.id)}">Edit</button>
        <button class="btn primary" type="button" data-act="interview-existing" data-id="${esc(i.id)}">${i.status === "want" ? "I finished it" : (qa.length || i.summary ? "Redo my thoughts" : "Tell me about it")}</button>
      </div></div>`);
}
function fmtDate(s) { try { return new Date(s + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); } catch (e) { return s; } }

/* ---------- item form (quick add, edit, review after interview) ---------- */
function openForm(item, opts = {}) {
  S.editing = { ...item };
  const it = S.editing;
  const title = opts.title || (item.id ? "Edit entry" : "Quick add");
  const isMovie = it.kind === "movie";
  openDialog(`
    <div class="dlg-head"><h2>${esc(title)}</h2>${closeBtn}</div>
    <form class="dlg-body" id="item-form" novalidate>
      ${opts.note ? `<p class="muted" style="margin:0">${esc(opts.note)}</p>` : ""}
      <div class="grid2" ${opts.review ? "hidden" : ""}>
        <div class="field"><span class="label">Type</span><div class="opts" data-group="kind">${opt("kind","book","Book",it.kind)}${opt("kind","movie","Movie",it.kind)}</div></div>
        <div class="field"><span class="label">Shelf</span><div class="opts" data-group="status">${opt("status","finished",isMovie?"Watched":"Read",it.status)}${opt("status","want","Want to",it.status)}</div></div>
      </div>
      <div class="field"><label class="label" for="f-title">Title</label><input type="text" id="f-title" value="${esc(it.title)}" required></div>
      <div class="grid2">
        <div class="field"><label class="label" for="f-creator" id="f-creator-l">${isMovie ? "Director" : "Author"}</label><input type="text" id="f-creator" value="${esc(it.creator)}"></div>
        <div class="field"><label class="label" for="f-year">Year</label><input type="text" inputmode="numeric" id="f-year" value="${esc(it.year)}"></div>
      </div>
      <div class="finished-only" ${it.status === "want" ? "hidden" : ""} style="display:flex;flex-direction:column;gap:16px">
        <div class="field"><label class="label" for="f-verdict">One-line verdict</label><input type="text" id="f-verdict" value="${esc(it.verdict)}" placeholder="e.g. Fun beach read, but the ending dragged" maxlength="160"></div>
        <div class="grid2">
          <div class="field"><span class="label">Rating</span><div class="starpick" id="f-stars">${[1,2,3,4,5].map(n => `<button type="button" data-star="${n}" class="${(it.stars||0) >= n ? "on" : ""}" aria-label="${n} star${n>1?"s":""}">★</button>`).join("")}</div></div>
          <div class="field"><label class="label" for="f-date">${isMovie ? "Watched on" : "Finished on"}</label><input type="date" id="f-date" value="${esc(it.finishedOn || (it.readYear ? "" : today()))}">${!it.finishedOn && it.readYear ? `<span class="muted" style="font-size:13px">${isMovie ? "Watched" : "Read"} in ${esc(it.readYear)}. Add an exact date only if you know it.</span>` : ""}</div>
        </div>
        <div class="field"><span class="label">Would I recommend it?</span><div class="opts" data-group="rec">${opt("rec","yes","✓ Recommend",it.rec,"r-yes")}${opt("rec","depends","~ Depends",it.rec,"r-depends")}${opt("rec","no","✕ Skip",it.rec,"r-no")}</div></div>
        <div class="field"><span class="label">Moods</span><div class="opts" id="f-moods">${[...new Set([...MOODS, ...(it.moods||[])])].map(m => `<button type="button" class="opt" data-mood="${esc(m)}" aria-pressed="${(it.moods||[]).includes(m)}">${esc(m)}</button>`).join("")}</div></div>
        <details class="more" ${opts.expand ? "open" : ""}><summary>My notes</summary><div>
          <div class="field"><label class="label" for="f-genres">Genres (comma separated)</label><input type="text" id="f-genres" value="${esc((it.genres||[]).join(", "))}" placeholder="literary fiction, mystery"></div>
          <div class="field"><label class="label" for="f-summary">My take</label><textarea id="f-summary">${esc(it.summary)}</textarea></div>
          <div class="field"><label class="label" for="f-standout">What stuck with me</label><input type="text" id="f-standout" value="${esc(it.standout)}"></div>
          <div class="grid2">
            <div class="field"><label class="label" for="f-recfor">Who it's for</label><textarea id="f-recfor" style="min-height:64px">${esc(it.recFor)}</textarea></div>
            <div class="field"><label class="label" for="f-notfor">Skip it if</label><textarea id="f-notfor" style="min-height:64px">${esc(it.notFor)}</textarea></div>
          </div>
          <div class="field"><label class="label" for="f-blurb">Rec to send a friend</label><textarea id="f-blurb" style="min-height:64px">${esc(it.blurb)}</textarea></div>
        </div></details>
      </div>
      ${isMovie ? "" : `<label class="check"><input type="checkbox" id="f-nocover" ${it.noCover ? "checked" : ""}><span>Use a designed cover (if the real cover Shelf found is wrong)</span></label>`}
      <p class="muted" id="form-err" style="margin:0;color:var(--no)" hidden></p>
    </form>
    <div class="dlg-foot"><div class="right">
      <button class="btn ghost" type="button" data-act="close">Cancel</button>
      <button class="btn primary" type="button" data-act="save-form">Save to shelf</button>
    </div></div>`);
  setTimeout(() => { if (!it.title) $("#f-title")?.focus(); }, 30);
}
function opt(group, val, label, cur, cls = "") { return `<button type="button" class="opt ${cls}" data-opt="${group}" data-val="${val}" aria-pressed="${cur === val}">${label}</button>`; }
function readForm() {
  const it = S.editing;
  it.title = $("#f-title").value.trim(); it.creator = $("#f-creator").value.trim(); it.year = $("#f-year").value.trim();
  if (it.status !== "want") {
    // Imported books only know the year; don't stamp them with today's date (that moves them to this year's shelf).
    const d = $("#f-date").value;
    if (d) it.finishedOn = d; else if (it.readYear) delete it.finishedOn; else it.finishedOn = today();
    it.genres = $("#f-genres").value.split(",").map(s => s.trim()).filter(Boolean);
    it.summary = $("#f-summary").value.trim(); it.standout = $("#f-standout").value.trim();
    it.recFor = $("#f-recfor").value.trim(); it.notFor = $("#f-notfor").value.trim(); it.blurb = $("#f-blurb").value.trim();
    it.moods = [...document.querySelectorAll("#f-moods [data-mood][aria-pressed=true]")].map(b => b.dataset.mood);
    it.verdict = $("#f-verdict").value.trim();
  }
  if ($("#f-nocover")) { if ($("#f-nocover").checked) it.noCover = true; else delete it.noCover; }
  return it;
}
async function submitForm(btn) {
  const it = readForm();
  const err = $("#form-err");
  if (!it.title) { err.textContent = "Add a title to save."; err.hidden = false; $("#f-title").focus(); return; }
  if (it.status !== "want" && !it.rec) { err.textContent = "Pick Recommend, Depends or Skip to save."; err.hidden = false; return; }
  btn.disabled = true; btn.textContent = "Saving…";
  const id = await saveItem(it);
  if (id) { closeDialog(); toast(`Saved “${it.title}” to your shelf`); }
  else { btn.disabled = false; btn.textContent = "Save to shelf"; }
}

/* ---------- "Tell me about it": one open prompt, then Shelf fills everything in ---------- */
// You talk (or type) as long as you like. Claude drafts the stars, Recommend tag, moods, who it's for and a
// one-line verdict. It asks at most ONE follow-up, and only if something big (like whether you'd recommend
// it) is missing. Then you check the draft and save. With no API key, you fill in the form yourself.
const TALK_Q = "Tell me about it.";
function startSetup(prefill = {}) {
  const k = prefill.kind || "book";
  S.iv = { base: { kind: k, title: "", creator: "", year: "", ...prefill }, qa: [], step: 0 };
  const b = S.iv.base;
  openDialog(`
    <div class="dlg-head"><h2>What did you finish?</h2>${closeBtn}</div>
    <form class="dlg-body" id="setup-form">
      <div class="field"><span class="label">Type</span><div class="opts" data-group="ivkind">${opt("ivkind","book","Book",b.kind)}${opt("ivkind","movie","Movie",b.kind)}</div></div>
      <div class="field"><label class="label" for="s-title">Title</label><input type="text" id="s-title" value="${esc(b.title)}" autocomplete="off"></div>
      <div class="grid2">
        <div class="field"><label class="label" for="s-creator" id="s-creator-l">${b.kind === "movie" ? "Director" : "Author"} (optional)</label><input type="text" id="s-creator" value="${esc(b.creator)}"></div>
        <div class="field"><label class="label" for="s-year">Year (optional)</label><input type="text" inputmode="numeric" id="s-year" value="${esc(b.year)}"></div>
      </div>
      <p class="muted" style="margin:0">Next: just talk about it for as long as you like. Shelf turns it into your rating, tags and a one-line verdict for you to check.</p>
      ${apiKey() ? "" : `<p class="muted" style="margin:0">No Anthropic API key on this device, so you'll fill in the rating and verdict yourself. Your words are saved either way.</p>`}
      <p class="muted" id="setup-err" style="margin:0;color:var(--no)" hidden>Add a title to start.</p>
      <button type="submit" hidden></button>
    </form>
    <div class="dlg-foot"><div class="right"><button class="btn ghost" type="button" data-act="close">Cancel</button><button class="btn primary" type="button" data-act="begin-iv">Start talking</button></div></div>`);
  setTimeout(() => { if (!b.title) $("#s-title")?.focus(); }, 30);
}
function beginInterview() {
  const t = $("#s-title").value.trim();
  if (!t) { $("#setup-err").hidden = false; $("#s-title").focus(); return; }
  Object.assign(S.iv.base, { title: t, creator: $("#s-creator").value.trim(), year: $("#s-year").value.trim() });
  S.iv.step = 1; S.iv.current = TALK_Q; S.iv.draft = "";
  renderTalk();
  // Turn the mic on right away, inside the same tap (iPhone only allows starting it from a tap).
  // "Tell me about it." is not read aloud here: on iPhone the read-aloud voice and the mic share
  // the audio, and speaking first can stop the mic from starting.
  if (D.ok) micToggle("iv-a"); else say(TALK_Q);
}
function renderTalk(thinking = "") {
  const iv = S.iv, first = iv.step === 1, w = iv.base.kind === "movie" ? "Movie" : "Book";
  openDialog(`
    <div class="dlg-head"><div class="brand" style="gap:4px;min-width:0"><span class="label">${w} · ${first ? "Your thoughts" : "One quick follow-up"}</span><h2>${esc(iv.base.title)}</h2></div>${closeBtn}</div>
    <div class="dlg-body">
      ${thinking ? `<div class="thinking">${esc(thinking)}</div>` : `
      <div class="iv-q" id="iv-q">${esc(iv.current)}</div>
      ${first ? `<p class="talk-tip">What you loved, what bugged you, who you'd hand it to. Ramble as long as you like; Shelf sorts it out.</p>` : ""}
      <div class="field iv-answer"><label class="sr" for="iv-a">Your answer</label>
        <textarea id="iv-a" placeholder="Tap the mic and talk, or type here.">${esc(iv.draft || "")}</textarea>
        <div class="partial" id="iv-a-partial" aria-live="polite"></div></div>
      <div class="mic-big">
        <button class="btn mic primary" type="button" data-mic="iv-a" data-label="${first ? "Talk" : "Answer out loud"}" hidden>🎙 <span>${first ? "Talk" : "Answer out loud"}</span></button>
        <span class="muted" data-mic-note style="font-size:13px">Voice isn't available in this browser. Type, or tap the mic on your keyboard to dictate.</span>
        <button class="btn ghost" type="button" id="speak-toggle" data-act="speak-toggle" hidden></button>
      </div>
      <p class="mic-status" id="iv-a-mic-status" aria-live="polite"></p>`}
    </div>
    ${thinking ? "" : `<div class="dlg-foot">
      <button class="btn ghost" type="button" data-act="close">Cancel</button>
      <div class="right">${first ? "" : `<button class="btn" type="button" data-act="talk-skip">Skip</button>`}<button class="btn primary" type="button" data-act="talk-done">${first ? "Done talking →" : "Done →"}</button></div></div>`}`);
}
async function doneTalking(skip) {
  const iv = S.iv; if (!iv) return;
  stopDictation(); stopSpeaking();
  const a = skip ? "" : ($("#iv-a")?.value || "").trim();
  if (iv.step === 1 && !a) { setMicStatusEl("Say or type a few words first. Even one sentence is plenty."); return; }
  iv.qa.push({ q: iv.current, a }); iv.draft = "";
  if (iv.step === 2 && !a && iv.firstDraft) return reviewDraft(iv.firstDraft, true); // skipped the follow-up: keep the first draft
  return draftEntry();
}
function setMicStatusEl(msg) { const e = $("#iv-a-mic-status"); if (e) { e.textContent = msg; e.classList.add("warn"); } }
const SUM_SCHEMA = { type: "object", additionalProperties: false,
  required: ["followUp","creator","year","stars","rec","verdict","recFor","notFor","moods","genres","summary","standout","blurb"],
  properties: {
    followUp: { type: "string" },
    creator: { type: "string" }, year: { type: "string" }, stars: { type: "integer", enum: [1,2,3,4,5] },
    rec: { type: "string", enum: ["yes","depends","no"] }, verdict: { type: "string" }, recFor: { type: "string" }, notFor: { type: "string" },
    moods: { type: "array", items: { type: "string" } }, genres: { type: "array", items: { type: "string" } },
    summary: { type: "string" }, standout: { type: "string" }, blurb: { type: "string" } } };
async function draftEntry() {
  const iv = S.iv; if (!iv) return;
  if (!apiKey()) return reviewDraft({}, false);
  renderTalk(iv.step === 1 ? "Filing your thoughts…" : "Putting it all together…");
  S.ivAbort = new AbortController();
  let draft = null;
  try { draft = await claudeJSON(summaryPrompt(iv, iv.step === 1), SUM_SCHEMA, { effort: "medium", signal: S.ivAbort.signal }); }
  catch (e) { if (e?.code === "cancelled") return; toast(claudeErrMsg(e)); }
  if (S.iv !== iv) return;
  const fu = iv.step === 1 && draft ? str(draft.followUp) : "";
  if (fu) { iv.firstDraft = draft; iv.step = 2; iv.current = fu; renderTalk(); say(fu); return; }
  reviewDraft(draft || {}, !!draft);
}
function reviewDraft(draft, drafted) {
  const iv = S.iv; if (!iv) return;
  const said = iv.qa.filter(x => x.a);
  const base = { ...iv.base, status: "finished", finishedOn: iv.base.finishedOn || (iv.base.readYear ? undefined : today()), interview: iv.qa.filter(x => x.a) };
  delete base.draft;
  const item = { ...base,
    creator: base.creator || str(draft.creator), year: base.year || str(draft.year),
    stars: [1,2,3,4,5].includes(Math.round(draft.stars)) ? Math.round(draft.stars) : base.stars,
    rec: ["yes","depends","no"].includes(draft.rec) ? draft.rec : base.rec,
    verdict: str(draft.verdict) || base.verdict || "",
    moods: arr(draft.moods).length ? arr(draft.moods).map(m => m.toLowerCase()).slice(0, 5) : (base.moods || []),
    genres: arr(draft.genres).length ? arr(draft.genres).slice(0, 4) : (base.genres || []),
    summary: str(draft.summary) || (drafted ? "" : said.map(x => x.a).join("\n\n")) || base.summary || "",
    standout: str(draft.standout) || base.standout || "", recFor: str(draft.recFor) || base.recFor || "", notFor: str(draft.notFor) || base.notFor || "", blurb: str(draft.blurb) || base.blurb || "" };
  openForm(item, { title: "Check and save", review: true, note: drafted ? "Here's what Shelf heard. Fix anything that's off, then save." : "Add your rating, verdict and recommendation, then save. What you said is saved with it." });
}
const str = (v) => typeof v === "string" ? v.trim() : (typeof v === "number" ? String(v) : "");
const arr = (v) => Array.isArray(v) ? v.filter(x => typeof x === "string" && x.trim()).map(x => x.trim()) : [];
function summaryPrompt(iv, mayAsk) {
  const b = iv.base; const w = b.kind === "movie" ? "movie" : "book";
  return `Someone just finished the ${w} "${b.title}"${b.creator ? ` by ${b.creator}` : ""} and talked about it out loud (speech-to-text, so expect run-ons and small transcription slips). File their thoughts in their personal recommendation journal.

What they said:
${iv.qa.filter(x => x.a).map(x => x.q === TALK_Q ? x.a : `(Follow-up: ${x.q})\n${x.a}`).join("\n\n")}

Fill in each field. Write verdict, summary, standout, recFor, notFor and blurb in THEIR voice (first person, their words and tone where possible). Never invent opinions they didn't express; leave a text field "" if they gave nothing to go on.
- followUp: ${mayAsk ? `usually "". Only if it is genuinely unclear from what they said whether they'd recommend it, or roughly how much they liked it, write ONE short, warm question (under 20 words) that settles it, e.g. "Would you hand this to a friend, and who?" Never ask about something they already covered.` : `"" (no more questions)`}
- creator: the ${b.kind === "movie" ? "director" : "author"} if you know it, else ""
- year: release or publication year if you know it, else ""
- stars: 1-5, inferred from their enthusiasm
- rec: "yes", "depends" or "no"
- verdict: ONE line, under 15 words, the gist they'd give if a friend asked "did you ${b.kind === "movie" ? "see" : "read"} it?" e.g. "Fun beach read, but the ending dragged."
- recFor: who they'd recommend it to, one sentence, or ""
- notFor: who should skip it, one sentence, or ""
- moods: 2-4 lowercase words, preferring: ${MOODS.join(", ")}
- genres: 1-3 short genre labels
- summary: 2-3 sentences, their overall take
- standout: the moment or idea that stuck with them most, under 20 words, close to their own words, or ""
- blurb: 1-2 sentences they could text a friend recommending (or warning about) it`;
}

/* ---------- ask my shelf ---------- */
const ASK_SCHEMA = { type: "object", additionalProperties: false, required: ["intro", "picks"],
  properties: { intro: { type: "string" }, picks: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "why"], properties: { id: { type: "string" }, why: { type: "string" } } } } } };
// Two modes, same engine:
//  "rec"  = someone asked me for a recommendation → pick only from what I've finished (read/watched).
//  "next" = I'm choosing for myself → pick only from my want-to-read / want-to-watch lists,
//           using what I've loved before as a guide to my taste.
// Either way, books vs movies follows the request ("a movie for tonight" only looks at movies).
function askPrompt(mode, q) {
  const finished = S.items.filter(i => i.status !== "want"), want = S.items.filter(i => i.status === "want");
  if (mode === "rec") {
    const lib = finished.map(i => ({ id: i.id, kind: i.kind, title: i.title, creator: i.creator, year: i.year, stars: i.stars, rec: i.rec, verdict: i.verdict, recFor: i.recFor, notFor: i.notFor, moods: i.moods, genres: i.genres, myTake: i.summary, standout: i.standout }));
    return `You help someone answer recommendation requests from other people, using ONLY the books and movies they have already read or watched, and their own notes on them.

Request: "${q}"

What they've read and watched (JSON):
${JSON.stringify(lib)}

Pick up to 4 items that best fit the request, favoring rec "yes", then "depends" when the request matches who it's for. Never pick rec "no" unless the request asks what to avoid. If the request names books or movies, pick only that kind. If nothing fits, return no picks and say so kindly in the intro.
"intro" is one short sentence. For each pick, "id" is the item's id and "why" is 1-2 sentences explaining the fit, drawing on their own notes (myTake, recFor, standout), written to them in second person ("You loved…").`;
  }
  const list = want.map(i => ({ id: i.id, kind: i.kind, title: i.title, creator: i.creator, year: i.year, genres: i.genres, myNote: i.summary }));
  const taste = finished.filter(i => i.stars).map(i => ({ kind: i.kind, title: i.title, creator: i.creator, stars: i.stars, moods: i.moods, genres: i.genres }));
  return `You help someone choose what to read or watch next for THEMSELVES, picking ONLY from their own want-to-read and want-to-watch lists.

What they're in the mood for: "${q}"

Their want-to list (JSON; myNote is why they saved it):
${JSON.stringify(list)}

How they rated things they've finished, as a guide to their taste (JSON):
${JSON.stringify(taste)}

Pick up to 4 items from the want-to list that best fit the request and their taste. If the request names books or movies (e.g. "a movie for tonight"), pick only that kind. Use what you know about each title (length, tone, pace) to match the request. If nothing on the list fits, return no picks and say so kindly in the intro.
"intro" is one short sentence. For each pick, "id" is the item's id and "why" is 1-2 sentences on why it fits right now, connecting to things they rated highly when it helps, written to them in second person ("Since you loved…").`;
}
async function ask(mode, q) {
  q = (q || "").trim(); if (!q) return;
  const desk = document.querySelector(`.desk[data-mode="${mode}"]`); if (!desk) return;
  const box = desk.querySelector(".answer"), btn = desk.querySelector(".ask-btn");
  box.hidden = false;
  const pool = S.items.filter(i => mode === "rec" ? i.status !== "want" : i.status === "want");
  if (!pool.length) {
    box.innerHTML = `<p class="muted">${mode === "rec" ? "Nothing on your Read or Watched shelves yet. Log a few and Shelf can pull recs from your own notes." : "Your Want to read and Want to watch lists are empty. Add a few and Shelf can help you pick."}</p>`;
    return;
  }
  if (!apiKey()) { box.innerHTML = `<p class="muted">Add your Anthropic API key in Settings (⚙︎) to use this. Until then, the search and filters work.</p>`; return; }
  stopDictation();
  box.innerHTML = `<div class="thinking">${mode === "rec" ? "Looking through what you've read and watched…" : "Looking through your want-to lists…"}</div>`;
  btn.disabled = true;
  try {
    const r = await claudeJSON(askPrompt(mode, q), ASK_SCHEMA, { effort: "medium" });
    const picks = (r && Array.isArray(r.picks) ? r.picks : []).filter(p => p && pool.some(i => i.id === p.id));
    box.innerHTML = `${r && r.intro ? `<p>${esc(r.intro)}</p>` : ""}${picks.length ? `<div class="picks">${picks.map(p => pickHTML(pool.find(i => i.id === p.id), p.why)).join("")}</div>` : (r && r.intro ? "" : `<p class="muted">Nothing fits that yet.</p>`)}`;
  } catch (e) {
    box.innerHTML = `<p class="muted">${esc(claudeErrMsg(e))}</p>`;
  } finally { btn.disabled = false; }
}
function pickHTML(i, why) {
  const status = i.status === "want" ? `<span class="badge want">On my list</span>` : `${i.rec ? `<span class="badge ${esc(i.rec)}">${REC_ICON[i.rec]} ${REC[i.rec]}</span>` : ""}${i.stars ? `<span class="stars">${starStr(i.stars)}</span>` : ""}`;
  return `<div class="pick"><div class="row"><span class="label">${i.kind === "movie" ? "Movie" : "Book"}</span>${status}</div>
    <span class="t" role="button" tabindex="0" data-open="${esc(i.id)}">${esc(i.title)}${i.creator ? ` <span class="muted" style="font-weight:400">· ${esc(i.creator)}</span>` : ""}</span>
    <span class="why">${esc(why || "")}</span>
    ${i.blurb ? `<div><button class="btn" type="button" data-copy="${esc(i.blurb)}">Copy rec</button></div>` : ""}</div>`;
}

/* ---------- settings ---------- */
function openSettings() {
  const key = apiKey();
  openDialog(`
    <div class="dlg-head"><div class="brand" style="gap:4px"><span class="label">Settings</span><h2>This device</h2></div>${closeBtn}</div>
    <div class="dlg-body">
      <div class="field">
        <label class="label" for="set-key">Anthropic API key</label>
        <input type="password" id="set-key" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…" value="${esc(key)}">
        <span class="muted" style="font-size:13px">Powers “Tell me about it” (turning what you say into a rating, tags and verdict) and Ask my shelf. It's kept only in this browser on this device and sent only to Anthropic. Create one at platform.claude.com → API keys.</span>
        <div class="row-btns"><button class="btn primary" type="button" data-act="key-save">Save key</button><button class="btn" type="button" data-act="key-test">Test key</button>${key ? `<button class="btn ghost danger" type="button" data-act="key-clear">Remove key</button>` : ""}</div>
        <span id="key-status" aria-live="polite"></span>
      </div>
      <hr class="sep">
      <div class="field">
        <span class="label">Covers &amp; voice</span>
        <label class="check"><input type="checkbox" id="set-speak" ${S.speak ? "checked" : ""} ${TTS ? "" : "disabled"}><span>Read questions aloud${TTS ? "" : " (not available in this browser)"}</span></label>
        ${TTS ? `<label class="label" for="voice-select" style="margin-top:6px">Reading voice</label><select id="voice-select"></select>` : ""}
        <label class="check"><input type="checkbox" id="set-covers" ${realCovers() ? "checked" : ""}><span>Show real book covers (looks up titles and authors on Open Library, a free public book database)</span></label>
        <label class="check"><input type="checkbox" id="set-mic" ${D.ok ? "checked" : ""} ${SR ? "" : "disabled"}><span>Show the mic button for spoken answers${SR ? "" : " (this browser has no speech recognition; use your keyboard's mic instead)"}</span></label>
      </div>
      <hr class="sep">
      <div class="field">
        <span class="label">Your data</span>
        <span class="muted" style="font-size:14px">Signed in as ${esc(S.user?.email || "")}. ${S.items.length} entries.</span>
        <div class="row-btns">
          <button class="btn" type="button" data-act="export">Download a backup</button>
          <label class="btn" for="import-file" style="cursor:pointer">Import entries…</label>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
        </div>
        <span id="import-status" aria-live="polite" class="muted" style="font-size:14px"></span>
      </div>
      <hr class="sep">
      <div class="field">
        <label class="label" for="new-pass">Change password</label>
        <input type="text" name="username" autocomplete="username" value="${esc(S.user?.email || "")}" hidden>
        <input type="password" id="new-pass" autocomplete="new-password" placeholder="New password (at least 8 characters)">
        <div class="row-btns"><button class="btn" type="button" data-act="pass-save">Update password</button></div>
        <span id="pass-status" aria-live="polite"></span>
      </div>
      <hr class="sep">
      <div class="row-btns"><button class="btn ghost danger" type="button" data-act="sign-out">Sign out on this device</button></div>
    </div>`);
  if (TTS) fillVoices();
}
function fillVoices() {
  const sel = $("#voice-select"); if (!sel) return;
  const vs = voices(); const cur = pickVoice();
  sel.innerHTML = vs.length ? vs.map(v => `<option value="${esc(v.name)}" ${cur && v.name === cur.name ? "selected" : ""}>${esc(v.name)}</option>`).join("") : `<option value="">Default voice</option>`;
}
async function testKey() {
  const st = $("#key-status"); const k = $("#set-key").value.trim();
  if (!k) { st.innerHTML = `<span class="err">Paste a key first.</span>`; return; }
  st.innerHTML = `<span class="muted">Checking…</span>`;
  try {
    const Anthropic = await anthropic();
    const client = new Anthropic({ apiKey: k, dangerouslyAllowBrowser: true, maxRetries: 0 });
    await client.models.retrieve(CLAUDE_MODEL); // free call: confirms the key works without using credits
    st.innerHTML = `<span class="ok">✓ Key works.</span>`;
  } catch (e) {
    const A = AnthropicMod;
    st.innerHTML = `<span class="err">${A && (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError) ? "That key wasn't accepted." : A && e instanceof A.APIConnectionError ? "Couldn't reach Anthropic. Check your connection." : "Check failed: " + esc(e?.message || "unknown error")}</span>`;
  }
}
function exportData() {
  const blob = new Blob([JSON.stringify(S.items.map(({ id, ...rest }) => rest), null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `shelf-backup-${today()}.json`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function importFile(file) {
  const st = $("#import-status");
  let list;
  try { const j = JSON.parse(await file.text()); list = Array.isArray(j) ? j : (Array.isArray(j.items) ? j.items : null); } catch (e) { list = null; }
  if (!list) { st.textContent = "That file isn't a Shelf export."; return; }
  const seen = new Set(S.items.map(i => `${i.kind}|${(i.title || "").trim().toLowerCase()}`));
  const rows = []; let dupes = 0, bad = 0;
  for (const raw of list) {
    if (!raw || typeof raw !== "object" || !raw.title || !["book", "movie"].includes(raw.kind)) { bad++; continue; }
    const key = `${raw.kind}|${String(raw.title).trim().toLowerCase()}`;
    if (seen.has(key)) { dupes++; continue; }
    seen.add(key);
    const body = cleanBody(raw); body.createdAt = body.createdAt || new Date().toISOString(); body.updatedAt = body.updatedAt || body.createdAt;
    rows.push({ data: body });
  }
  if (!rows.length) { st.textContent = `Nothing new to import${dupes ? ` (${dupes} already on your shelf)` : ""}.`; return; }
  st.textContent = `Importing ${rows.length}…`;
  let added = 0;
  for (let k = 0; k < rows.length; k += 50) {
    const { error } = await sb.from("items").insert(rows.slice(k, k + 50));
    if (error) { st.textContent = `Stopped after ${added}: ${error.message}`; await loadItems(); return; }
    added += Math.min(50, rows.length - k);
  }
  await loadItems();
  st.textContent = `Imported ${added}.${dupes ? ` Skipped ${dupes} already on your shelf.` : ""}${bad ? ` Skipped ${bad} that weren't valid entries.` : ""}`;
}

/* ---------- copy ---------- */
function copyText(text, fallbackEl) {
  const done = () => toast("Copied. Paste it into a text.");
  try { navigator.clipboard.writeText(text).then(done, () => selectEl(fallbackEl)); } catch (e) { selectEl(fallbackEl); }
}
function selectEl(el) { if (!el) { toast("Copy isn't available here. Select the text instead."); return; } const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast("Selected. Copy it with your keyboard."); }

/* ---------- events ---------- */
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button,[data-open]"); if (!t || !$("#app").contains(t) && !dlg.contains(t)) return;
  if (t.dataset.mic) { micToggle(t.dataset.mic); return; }
  if (t.dataset.open) { openDetail(t.dataset.open); return; }
  if (t.dataset.fold) { S.open[t.dataset.fold] = t.getAttribute("aria-expanded") !== "true"; render(); return; }
  if (t.dataset.new) { startSetup({ kind: t.dataset.new }); return; }
  if (t.dataset.quick) { const [k, s] = t.dataset.quick.split(":"); openForm({ kind: k, status: s }); return; }
  if (t.dataset.copy) { copyText(t.dataset.copy, t.closest(".pick")?.querySelector(".why")); return; }
  if (t.dataset.rec) { S.filter.rec = t.dataset.rec; document.querySelectorAll("#rec-filter button").forEach(b => b.setAttribute("aria-pressed", b === t)); render(); return; }
  if (t.dataset.star) { const n = +t.dataset.star; S.editing.stars = S.editing.stars === n ? 0 : n; document.querySelectorAll("#f-stars button").forEach(b => b.classList.toggle("on", +b.dataset.star <= S.editing.stars)); return; }
  if (t.dataset.mood) { t.setAttribute("aria-pressed", t.getAttribute("aria-pressed") !== "true"); return; }
  if (t.dataset.opt) {
    const g = t.dataset.opt, v = t.dataset.val;
    t.parentElement.querySelectorAll("[data-opt]").forEach(b => b.setAttribute("aria-pressed", b === t));
    if (g === "ivkind") { S.iv.base.kind = v; $("#s-creator-l").textContent = (v === "movie" ? "Director" : "Author") + " (optional)"; return; }
    S.editing[g] = v;
    if (g === "status") { $(".finished-only").hidden = v === "want"; document.querySelector('[data-opt="status"][data-val="finished"]').textContent = S.editing.kind === "movie" ? "Watched" : "Read"; }
    if (g === "kind") { $("#f-creator-l").textContent = v === "movie" ? "Director" : "Author"; document.querySelector('[data-opt="status"][data-val="finished"]').textContent = v === "movie" ? "Watched" : "Read"; }
    return;
  }
  if (t.classList.contains("hint")) { const d = t.closest(".desk"); if (d) { d.querySelector(".ask-form input").value = t.textContent; ask(d.dataset.mode, t.textContent); } return; }
  switch (t.dataset.act) {
    case "close": closeDialog(); break;
    case "save-form": submitForm(t); break;
    case "begin-iv": beginInterview(); break;
    case "talk-done": doneTalking(false); break;
    case "talk-skip": doneTalking(true); break;
    case "speak-toggle": S.speak = !S.speak; LS.set("shelf.speak", S.speak ? "1" : "0"); if (!S.speak) stopSpeaking(); else if (S.iv) say(S.iv.current); refreshSpeakToggle(); break;
    case "copy-blurb": copyText($("#blurb-text").textContent, $("#blurb-text")); break;
    case "edit": { const i = S.items.find(x => x.id === t.dataset.id); if (i) openForm(i, { expand: true }); break; }
    case "interview-existing": { const i = S.items.find(x => x.id === t.dataset.id); if (i) { startSetup({ ...i }); } break; }
    case "delete":
      if (t.dataset.armed) { t.disabled = true; if (await deleteItem(t.dataset.id)) { closeDialog(); toast("Removed from your shelf"); } else t.disabled = false; }
      else { t.dataset.armed = "1"; t.textContent = "Tap again to delete for good"; setTimeout(() => { if (t.isConnected) { delete t.dataset.armed; t.textContent = "Delete"; } }, 4000); }
      break;
    case "key-save": { const k = $("#set-key").value.trim(); LS.set("shelf.apiKey", k || null); $("#key-status").innerHTML = `<span class="ok">${k ? "✓ Saved on this device." : "Key removed."}</span>`; if (k && $("#banner").textContent.includes("API key")) banner(""); break; }
    case "find-add": {
      const status = t.dataset.status, title = t.dataset.title || "";
      if (status === "want") openForm({ kind: "book", status: "want", title });
      else startSetup({ kind: "book", title });
      break;
    }
    case "key-test": testKey(); break;
    case "key-clear": LS.set("shelf.apiKey", null); openSettings(); toast("Key removed from this device"); break;
    case "export": exportData(); break;
    case "pass-save": {
      const p = $("#new-pass").value, st = $("#pass-status");
      if (p.length < 8) { st.innerHTML = `<span class="err">Use at least 8 characters.</span>`; break; }
      t.disabled = true; st.innerHTML = `<span class="muted">Saving…</span>`;
      const { error } = await sb.auth.updateUser({ password: p });
      t.disabled = false;
      st.innerHTML = error ? `<span class="err">${esc(/same/i.test(error.message) ? "That's already your password." : "Didn't change: " + error.message)}</span>` : `<span class="ok">✓ Password changed. Use the new one next time you sign in.</span>`;
      if (!error) $("#new-pass").value = "";
      break;
    }
    case "sign-out": closeDialog(); await sb.auth.signOut(); LS.set(cacheKey(), null); break;
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "set-speak") { S.speak = e.target.checked; LS.set("shelf.speak", S.speak ? "1" : "0"); if (!S.speak) stopSpeaking(); }
  if (e.target.id === "voice-select") { S.voice = e.target.value; LS.set("shelf.voice", S.voice); say("This is how questions will sound."); }
  if (e.target.id === "set-covers") { LS.set("shelf.realCovers", e.target.checked ? null : "0"); render(); }
  if (e.target.id === "set-mic") { D.ok = e.target.checked && !!SR; LS.set("shelf.micOff", e.target.checked ? null : "1"); showMics(); }
  if (e.target.id === "import-file" && e.target.files[0]) { importFile(e.target.files[0]); e.target.value = ""; }
});
document.addEventListener("keydown", (e) => { const t = e.target; if ((e.key === "Enter" || e.key === " ") && t.matches && t.matches("[data-open][role=button]")) { e.preventDefault(); openDetail(t.dataset.open); } });
document.addEventListener("submit", (e) => {
  if (e.target.classList?.contains("ask-form")) { e.preventDefault(); ask(e.target.dataset.mode, e.target.querySelector("input").value); }
  if (e.target.id === "setup-form") { e.preventDefault(); beginInterview(); }
});
document.addEventListener("input", (e) => { if (e.target.id === "iv-a" && S.iv) S.iv.draft = e.target.value; });
$("#btn-finished").addEventListener("click", () => startSetup());
$("#btn-quick").addEventListener("click", () => openForm({ kind: "book", status: "finished" }));
$("#btn-settings").addEventListener("click", () => openSettings());
$("#mood-filter").addEventListener("change", (e) => { S.filter.tag = e.target.value; render(); });
// "Did I read…?" box: results as you type; arrows + Enter to open; Esc clears; "/" jumps to it.
let fT; $("#find-input").addEventListener("input", () => { clearTimeout(fT); fT = setTimeout(updateFinder, 60); });
$("#find-input").addEventListener("focus", () => { if ($("#find-input").value.trim()) updateFinder(); });
$("#find-input").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); moveFinder(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveFinder(-1); }
  else if (e.key === "Enter") { e.preventDefault(); clearTimeout(fT); updateFinder(); const h = F.hits[F.sel >= 0 ? F.sel : 0]; if (h) { e.target.blur(); openDetail(h.it.id); } }
  else if (e.key === "Escape") { e.target.value = ""; updateFinder(); }
});
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".finder") && !dlg.contains(e.target)) { const l = $("#find-results"); if (l) { l.hidden = true; $("#find-input").setAttribute("aria-expanded", "false"); } } });
document.addEventListener("keydown", (e) => { if (e.key === "/" && !dlg.open && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) { e.preventDefault(); $("#find-input").focus(); } });
let qT; $("#search").addEventListener("input", (e) => { clearTimeout(qT); qT = setTimeout(() => { S.filter.q = e.target.value.trim(); render(); }, 150); });

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
