/* GENERATED from js/booth/*.js by dev/tools/build_booth.py. Don't edit this file: edit the parts. */
/* The Lamp Room — the Booth & Studio: follow-along manuscript, multitrack recorder, punch-and-roll, editing, export.
   Laid out like Finished Hour's Booth. */
(function () {
  "use strict";
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = n => Math.round(n || 0).toLocaleString();
  const clock = s => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
  const hm = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.round(s % 3600 / 60); return h ? h + "h " + String(m).padStart(2, "0") + "m" : m + "m"; };
  const money = n => "$" + (n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
  const num0 = (v, d) => { const n = parseFloat(v); return isNaN(n) ? d : n; };
  const T = () => window.LRTimeline;
  const SYNC_LAT = 0.7;            // speech recognition reports a word a little after it was said
  const IDLE_MIN = 5;              // Finished Hour: the chapter clock pauses after 5 idle minutes
  const MAX_TRACKS = 6;
  const RULER = 14;
  const BASE_TEXT = 1.25;          // rem, before A− / A+

  let B = null;

  // ======================= open / close =======================
  async function open(bookId, ci, tab) {
    const book = Store.byId(bookId);
    if (!book) { location.hash = "#/library"; return; }
    if (B && B.book !== book) await close();
    if (book.shared && book.sharedOwner !== Store.me()) { try { if (await Store.refreshFromShared(book)) toast("📦 " + (book.sharedOwner || "The owner") + " updated the book's text; it's in."); } catch (e) { } }
    if (book.shared) { try { if (await Store.sharedHandle(book)) await Store.loadPickups(book); } catch (e) { } }
    const me = Store.me() || (Store.settings.narrators[0] || {}).name || "Me";
    if (!B) {
      Prep.viewer = me;
      B = { book, readingAs: me, mic: new LRAudio.Mic(), player: new LRAudio.Player(), listening: false, rec: null, playhead: null,
        prerollSec: num0(Store.lsGet("lr-preroll"), 3), follow: Store.lsGet("lr-follow") !== "0",
        edit: false, sessions: [], session: null, peaks: {}, bRun: {}, clockPaused: false, lastAct: Date.now(),
        track: 0, sel: null, laneH: num0(Store.lsGet("lr-laneh"), 72), undo: [], redo: [], fxOpen: {}, fxp: {} };
      let fp = {}; try { fp = JSON.parse(Store.lsGet("lr-fxp") || "{}") || {}; } catch (e) {}
      for (const k in LRFx.KINDS) B.fxp[k] = Object.assign({}, LRFx.KINDS[k].def, fp[k] || {});
      try { B.sessions = await Store.sessions(B.readingAs, 2); } catch (e) { B.sessions = []; }
      B.tick = setInterval(() => { tick(); if (B && ++B.tickN % 30 === 0) checkGoals(); }, 1000); B.tickN = 0;
      B.anchorTimer = setInterval(sampleAnchor, 200);
      document.addEventListener("keydown", onKey);
      ["pointerdown", "keydown", "wheel"].forEach(ev => document.addEventListener(ev, markActive, true));
      window.addEventListener("beforeunload", flushSession);
      window.addEventListener("hashchange", onLeave);
    }
    try { Store.lsSet("lr-last-book", book.id); const o = JSON.parse(Store.lsGet("lr-opened") || "{}"); o[book.id] = Date.now(); Store.lsSet("lr-opened", JSON.stringify(o)); } catch (e) {}
    if (ci == null || isNaN(ci)) ci = firstUnfinished(book);
    if (tab) { B.side = "tools"; B.tab = tab; }
    await openChapter(Math.max(0, Math.min(book.chapters.length - 1, ci)));
    // a whole-book run asked for from the book's page
    try { const bk = JSON.parse(sessionStorage.getItem("lr-bulk") || "null"); if (bk && bk.id === book.id) { sessionStorage.removeItem("lr-bulk"); (async () => { await chapterIdle(); if (B && B.book === book) (bk.what === "send" ? bulkSend() : bk.what === "castfiles" ? castFilesAll(null, window.__lrCastFiles || []) : bk.what === "recut" ? recutAll() : bulkResplice()); window.__lrCastFiles = null; })(); } } catch (e) {}
  }
  const markActive = () => { if (B) B.lastAct = Date.now(); };
  function firstUnfinished(book) {
    const i = book.chapters.findIndex(c => c.included && !((c.prog || {})[B ? B.readingAs : Store.me()] || {}).done && myCount(book, c).mine > 0);
    return i >= 0 ? i : book.chapters.findIndex(c => c.included);
  }
  function onLeave() { if (!/^#\/booth\//.test(location.hash)) close(); }
  async function close() { try { stopLine(); stopSample(); } catch (e) {} { const le = document.getElementById("line-ed"); if (le) le.remove(); const fn = document.getElementById("fnext"); if (fn) fn.remove(); }
    if (!B) return;
    if (B.rec) await stopRecording();
    stopListening(); B.player.stop(); stopPreview(); hidePartPop(); B.mic.close();
    clearInterval(B.tick); clearInterval(B.anchorTimer);
    document.removeEventListener("keydown", onKey);
    ["pointerdown", "keydown", "wheel"].forEach(ev => document.removeEventListener(ev, markActive, true));
    window.removeEventListener("beforeunload", flushSession);
    window.removeEventListener("hashchange", onLeave);
    try { if (Store._timers[B.book.id]) await Store.saveBook(B.book, true); } catch (e) {}   // leave nothing unsaved behind
    await flushSession();
    document.body.classList.remove("booth-on", "booth-recording");
    stopLine(); if (window.LRCele) { LRCele.comboEnd(); LRCele.drawCombo(); }
    B = null; Prep.viewer = null;
  }

  // ======================= chapter & tracks model =======================
  const isMine = (tok, c) => { const r = Prep.readerOf(tok.part, c, B.book); return !r || r === B.readingAs; };
  function myCount(book, c) {
    const reader = B ? B.readingAs : Store.me();
    const toks = Prep.tokens(c); let mine = 0, done = 0;
    const p = (c.prog || {})[reader] || {}, readTo = p.readTo || 0;
    toks.forEach((t, i) => { const r = Prep.readerOf(t.part, c, book); if (!r || r === reader) { mine++; if (i < readTo) done++; } });
    if (p.done) done = mine;
    return { mine, done };
  }
  function bookCounts() {
    let mine = 0, done = 0;
    B.counts = B.book.chapters.map(c => { const x = c.included ? myCount(B.book, c) : { mine: 0, done: 0 }; mine += x.mine; done += x.done; return x; });
    B.bookMine = mine; B.bookDone = done;
  }
  const progOf = (c, r) => { c.prog = c.prog || {}; return c.prog[r] = c.prog[r] || { pos: 0, readTo: 0, done: false, boothSec: 0 }; };
  const prog = () => progOf(B.chap, B.readingAs);
  // tracks belong to the book (per reader): name, volume (dB), mute, solo
  // the chapter's own name for buttons ("Chapter 3", "Opening Credits"), never its place in the file list
  const safeName = n => String(n || "").replace(/[\\/:*?"<>|]+/g, "-").trim() || "Me";
  function chLabel() { const t = String((B && B.chap && B.chap.title) || "").split(/[:—–]/)[0].trim() || "this chapter"; return t.length > 22 ? t.slice(0, 21) + "…" : t; }
  function trackSet() {
    B.book.trackSet = B.book.trackSet || {};
    const ts = B.book.trackSet[B.readingAs] = B.book.trackSet[B.readingAs] || [{ name: B.readingAs, vol: 0, mute: false, solo: false }];
    return ts;
  }
  function audioOf(c) {
    c.audio = c.audio || {};
    const a = c.audio[B.readingAs] = T().normalize(c.audio[B.readingAs]);
    while (a.tracks.length < trackSet().length) a.tracks.push({ clips: [] });
    return a;
  }
  const len = () => T().length(B.audio);
  async function dir() { return Store.chapterAudioDir(B.book, B.chap); }
  async function mix() { return LRAudio.mixer(await dir(), B.audio, trackSet(), {}); }

  async function openChapter(ci) {
    if (B.busy === "send") { toast("Sending your lines… the chapter changes once it's done."); while (B && B.busy === "send") await new Promise(r => setTimeout(r, 200)); if (!B) return; }
    if (B.rec) await stopRecording();
    B.player.stop();
    B.ci = ci; B.chap = B.book.chapters[ci];
    B.toks = Prep.tokens(B.chap);
    B.mine = B.toks.map(t => isMine(t, B.chap));
    B.f = Prep.makeFollower(B.toks, B.mine, prog().pos || 0); B.f.setManual(pacerManual()); B.f.setTight(pacerTight());
    B.audio = audioOf(B.chap);
    B.playhead = null; B.sel = null; B.selTake = null; B.view = null; B.undo = []; B.redo = []; hidePartPop();
    B.track = Math.min(B.track, B.audio.tracks.length - 1);
    bookCounts();
    B.peaks = {};
    // flags already dealt with don't linger; slots and ✂ line-end marks (C) stay: they're where the cutter splits your lines
    { const n = B.audio.markers.length; B.audio.markers = B.audio.markers.filter(m => !m.done || m.slot || m.cut); B.audio.markers.forEach(m => { if (!m.id) m.id = Prep.uid(); }); if (B.audio.markers.length !== n) Store.saveBook(B.book); }
    render();
    loadPeaks();
    if (B.chap.orig && (!B.chap.orig.for || B.chap.orig.for === B.readingAs) && !B.audio.tracks.some(t => t.clips.some(c => c.base))) setTimeout(() => { if (B && B.ci === ci) unpackOrig().catch(e => toast("Couldn't open this chapter's finished audio: " + e.message)); }, 300);
    setTimeout(() => B && checkGoals(true), 1500);
    if (amLead() && !assembled() && theirRuns().length) setTimeout(async () => { if (B && B.ci === ci) { await bringLines(null, true).catch(() => {}); if (B && B.ci === ci) applyPickups(true).catch(() => {}); } }, 400);
    else if (pkMine().some(q => q.status === "open" && q.chapterId === B.chap.id)) setTimeout(() => { if (B && B.ci === ci) applyPickups(true).catch(() => {}); }, 400);   // anyone's asked-for pickups go in when they open the chapter
    if (pkForMe().some(q => !Store.pickupReply(B.book, q)) && !B.pkTold) { B.pkTold = true; const n = pkForMe().filter(q => !Store.pickupReply(B.book, q)).length; const who = pkForMe()[0].asker; setTimeout(() => { if (B) toast("🔁 " + who + " asked you for " + n + " pickup" + (n === 1 ? "" : "s") + " in this book. Tools ▸ Pickups."); }, 900); }
    if (B.mine.every(m => !m) && !assembled() && !B.assembling) toast("Nothing in this chapter is yours to read as " + B.readingAs + ".");
  }

  // ======================= render (Finished Hour layout) =======================
  const ICON = { rec: "●", stop: "■", play: "▶", pause: "❚❚", punch: "⤓", flag: "⚑", pin: "⌖", users: "👥", undo: "↶", redo: "↷", split: "✂", home: "⏮", end: "⏭", chevL: "‹", chevR: "›", kbd: "⌨", check: "✓", menu: "☰", dl: "⤓", reset: "↺", rows: "☰", sliders: "⚙" };
  const zoom = () => num0(Store.lsGet("lr-tzoom"), 1);
  function render() {
    document.body.classList.add("booth-on");
    const c = B.chap;
    $("#main").innerHTML = `
      <div id="booth-editbar" class="bbar"></div>
      <div id="stats-bar" class="bbar"></div>
      <div id="ms-wrap"><div id="cue-win" class="hidden"></div><div id="ms-page"><div class="ms-head"><span class="ms-book">${esc(B.book.title)}</span>${c.pov ? `<span class="ms-pov">${esc(c.pov)}'s POV</span>` : ""}</div>
        <div id="ms" class="ms ${B.edit ? "editing" : ""}" style="font-size:${(BASE_TEXT * zoom()).toFixed(2)}rem"></div></div></div>
      <canvas id="voice-wave"></canvas>
      <div id="booth-dock"><div class="bd-grip" id="bd-grip" title="Drag to make the waveform taller or shorter"></div><div class="bd-main" id="bd-main"></div>
        <div class="bd-wavewrap"><div class="trk-heads" id="booth-heads"></div><div class="bd-wave"><canvas id="wave"></canvas></div></div>
      </div>
      <div id="bd-side"></div><div id="bd-chars"></div>`;
    applyReadFont();
    if (window.LRCele) LRCele.drawCombo();
    renderEditBar(); renderManuscript(); renderTransport(); renderStats(); renderSide(); layout(); renderChars();
    const ms = $("#ms"), wrap = $("#ms-wrap");
    ms.addEventListener("mouseup", () => setTimeout(showPartPop, 0));
    wrap.addEventListener("scroll", hidePartPop);
    wrap.addEventListener("wheel", e => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); textZoom(Math.max(-0.1, Math.min(0.1, -e.deltaY * 0.004))); }, { passive: false });
    bindGrip();
  }
  function applyReadFont() { document.body.classList.toggle("read-serif", Store.settings.readFont === "serif"); }
  // drag the top edge of the dock to resize the track lanes (like Finished Hour's split)
  function bindGrip() {
    const g = $("#bd-grip"); if (!g) return;
    g.onpointerdown = e => {
      g.setPointerCapture(e.pointerId); const y0 = e.clientY, h0 = B.laneH, n = B.audio.tracks.length;
      g.onpointermove = ev => { const h = Math.max(34, Math.min(220, Math.round(h0 + (y0 - ev.clientY) / n))); if (h !== B.laneH) { B.laneH = h; renderTransport(); } };
      g.onpointerup = () => { g.onpointermove = null; g.onpointerup = null; Store.lsSet("lr-laneh", B.laneH); };
    };
  }
  function renderEditBar() {
    const el = $("#booth-editbar"); if (!el) return;
    const n = B.ci + 1, done = !!prog().done, rec = !!B.rec, sel = !!B.sel && !rec, nt = B.audio.tracks.length;
    const bt = (a, label, o) => { o = o || {}; return `<button class="stu-btn ${o.cls || ""}" data-b="${a}" title="${esc(o.tip || "")}" ${o.dis ? "disabled" : ""}>${label}</button>`; };
    el.innerHTML = `
      <div class="bd-grp">${bt("menu", ICON.menu + " Menu ▾", { dis: rec })}</div>
      <div class="bd-grp">${Store.isLead(B.book) ? bt("edit", "✎ " + (B.edit ? "Editing text" : "Text editor"), { cls: B.edit ? "on" : "", tip: "Edit the manuscript text", dis: rec }) : bt("edit", "✎ Ask " + esc(Store.leadOf(B.book)), { tip: Store.leadOf(B.book) + " leads this book and changes its text: tell them what to fix", dis: rec })}</div>
      <div class="bd-grp">${bt("cut", "✂ Cut", { dis: !sel, tip: "Cut the selection (⌘X)" })}${bt("copy", "⧉ Copy", { dis: !sel, tip: "Copy the selection (⌘C)" })}${bt("paste", "📋 Paste", { dis: rec || !B.clip, tip: "Paste at the playhead, pushing the rest along (⌘V)" })}${bt("pasteOver", "Paste over", { dis: rec || !B.clip, tip: "Paste over, replacing what's there (⌘⇧V)" })}${bt("del", "Delete", { dis: !sel, tip: "Delete the selection and close the gap (" + kl("del") + ")" })}${B.selTake && !rec ? bt("delTake", "🗑 Delete take", { tip: "Delete the selected take (" + kl("del") + ")" }) : ""}</div>
      <div class="bd-grp">${bt("track", ICON.rows + " Track " + (B.track + 1) + "/" + nt, { dis: rec, tip: "Next track (T)" })}${bt("addTrack", "+ Track", { dis: rec || nt >= MAX_TRACKS, tip: "Add a track to every chapter (Shift+T)" })}</div>
      <div class="bd-grp bd-textzoom">${bt("tsm", "A−", { tip: "Smaller text (" + kl("textSmaller") + ", or ⌘ + scroll over the text)" })}<span class="bd-zl">${Math.round(zoom() * 100)}%</span>${bt("tbg", "A+", { tip: "Larger text (" + kl("textBigger") + ")" })}</div>
      <div class="bd-grp">${bt("smaller", "▾", { tip: "Shorter tracks ([)" })}${bt("bigger", "▴", { tip: "Taller tracks (])" })}${bt("zout", "−", { tip: "Zoom out (−)" })}${bt("zin", "＋", { tip: "Zoom in (=)" })}</div>
      <div class="bd-grp">${bt("readHere", ICON.dl + " Read from here", { dis: rec, tip: "Move your reading position to the start of this chapter" })}${bt("resetCh", ICON.reset + " Reset " + chLabel(), { dis: rec, tip: "Clear read marks, booth time and completion on this chapter (recordings are kept)" })}</div>
      <label class="bd-fld" title="How much of the lead-in plays before a punch-in starts recording"><span>Pre-roll</span><select class="stu-sel" data-b="pre">${[0, 1, 2, 3, 4, 5, 8, 10, 15, 20, 30].map(v => `<option value="${v}" ${v === B.prerollSec ? "selected" : ""}>${v ? v + " s" : "Off"}</option>`).join("")}</select></label>
      <span style="flex:1"></span>
      ${bt("chDone", ICON.check + " " + (done ? "Completed · reopen" : "Mark " + chLabel() + " complete"), { cls: done ? "" : "bd-done", dis: rec, tip: done ? "This chapter is marked complete. Click to reopen it." : "Mark this chapter complete: stops its booth clock and offers to export it" })}
      ${done && canSend() ? bt("sendSave", "📤 Send and save" + (nextMine() >= 0 ? " →" : ""), { cls: "stu-rec", dis: rec || !!B.busy, tip: "Send your lines to " + (Prep.readerOf("n", B.chap, B.book) || "the lead") + ", export this chapter as last time" + (nextMine() >= 0 ? ", then go on to " + B.book.chapters[nextMine()].title : "") }) : ""}
      ${bt("export", ICON.dl + " Export chapter", { cls: "stu-rec", dis: rec || !T().hasAudio(B.audio), tip: "Export as WAV, MP3, or raw for Auphonic" })}
      <span class="stu-note" id="bd-busy">${esc(B.busyTxt || "")}</span>
      ${bt("keys", ICON.kbd + " Hotkeys", { cls: "bd-quiet" })}`;
    el.onclick = barClick; el.onchange = barChange;
    renderLineEd();
  }
  // ---- the line pop-up: a partner's line that's selected shows which take it is, whether their word timing agrees, and
  // the same fixes as Collaborate's list (each re-flows the takes after it). ✂ by hand shows where it will cut first. ----
  function selLine() { const st = B && B.selTake; if (!st || B.rec) return null; const c = B.audio.tracks[st.ti] && B.audio.tracks[st.ti].clips[st.ci]; return c && (c.line || c.fx) ? { ti: st.ti, ci: st.ci, c } : null; }   // a partner's line, or a take with an effect on it
  function renderLineEd() {
    let el = $("#line-ed"); const s = selLine();
    if (!s) { if (el) el.remove(); return; }
    if (el && s && document.activeElement && document.activeElement.classList.contains("ln-find") && el.contains(document.activeElement)) return;   // typing a search: leave it be
    if (!el) { el = document.createElement("div"); el.id = "line-ed"; el.className = "line-ed"; document.body.appendChild(el); el.onclick = lineEdClick; el.onchange = lineEdChange; }
    const fxRow = fxHtml(s.c, B.busy ? "disabled" : "");
    if (!s.c.line) {                             // a take of yours with an effect on it: what's on it, and the way back
      el.innerHTML = `<div class="le-h"><b>Take</b> <span class="stu-note">${clock(s.c.at)} · ${s.c.dur.toFixed(2)} s</span><button class="le-x" data-le="close" aria-label="Close">×</button></div>${fxRow}`;
      return;
    }
    const { c } = s, x = theirRuns().find(z => z.r === c.line.r && z.from === c.line.from) || { r: c.line.r, from: c.line.from, text: "" };
    const rec = duetData()[x.r], l = lineFor(x), ordered = !!(rec && rec.pieces && l && l.pieces && c.file === l.file), ti = ordered ? takeInfo(x, l) : {}, cp = B.cutPick, dis = B.busy ? "disabled" : "";
    const b = (a, t, tip) => `<button class="stu-btn" data-le="${a}" title="${esc(tip)}" ${dis}>${t}</button>`;
    const near = ordered ? orderRuns(B.chap, x.r) : [], at = near.findIndex(z => z.from === x.from), pinned = ordered && rec.fix && rec.fix.pin && rec.fix.pin[x.from] === l.pieces[0] - 1;
    const head = `<div class="le-h"><b>${esc(nm(x.r))}'s line</b> <i>${esc(qt(short(x.text, 12)))}</i> <span class="stu-note">${clock(c.at)} · ${c.dur.toFixed(2)} s${ti.label ? " · " + ti.label : ""}${pinned ? " · 📌" : ""}</span><button class="le-x" data-le="close" aria-label="Close">×</button></div>
      ${fxRow}
      ${lockHtml(c, x, rec, l, b)}
      ${ordered && ti.dup ? `<div class="stu-note warn-note">⚠ Same take as “${esc(short(ti.dup.text, 10))}”: one of them has the wrong take.</div>` : ""}
      ${ordered ? (ti.other ? `<div class="stu-note warn-note">⚠ Their word timing says this take may be “${esc(short(ti.other.text, 10))}”.</div>` : `<div class="stu-note">✓ Their word timing agrees: this take is this line.</div>`) : (c.pk || /^pk-/.test(c.file || "") ? `<div class="stu-note">A pickup.</div>` : "")}`;
    if (cp && cp.r === x.r && cp.from === x.from) {
      el.innerHTML = head + `<div class="le-row le-cut"><b>✂ By hand:</b> move over the clip: the red line is where it will cut. Click to cut there. ${b("cutx", "Cancel", "Leave it as it is (Esc)")}</div>`;
      return;
    }
    const lc = B.lastCut, justCut = ordered && lc && lc.r === x.r && lc.from === x.from && l.pieces[0] - 1 === lc.k;
    el.innerHTML = head + `<div class="le-row">${b("hear", "▶ Play", "Hear it in place, from just before to just after")}
      ${ordered ? b("more", "+ take", "This line takes one more take; the rest follow on") + b("fewer", "− take", "This line gives a take back to the lines after it") + b("split", "Split", "Cut the take at its longest pause (two takes stuck together)") + b("hand", "✂ by hand", "Cut the take where you click: you see the line before you cut") + b("skip", "Skip take", "Leave this take out (a flub); the next one moves up") + b("empty", "Empty", "Not recorded: leave it empty (mark it as a pickup); the takes move up") + b("which", "👂 Which line?", "Listen to the take and label this clip with the line it matches (nothing else changes)") + b("pin", pinned ? "📌 Pinned" : "📌 Pin", "This take is right here: later fixes won't move it") + (isOk(rec, l) ? "" : b("ok", "✓ Good", "It's good: off the To look at list, and locked (until you unlock it)")) +
        lineList(x.r) + lineSearch(x.r, `data-le-pin="1"`, dis, "This take is… (type to search)", "This clip is another line: type a few of its words, or pick it. Only its label changes") + (ti.other ? b("align", "🎯 By word timing from here", "From this line on, each take goes to the line their word timing heard it on. Nothing before this clip moves") : "") : ""}</div>
      <div class="le-row"><span class="stu-note">The wrong line here?</span><select class="stu-in" data-le-put="1" ${dis} title="Put that line here instead: its take goes where this clip sits, and this line comes out (⤓ Place it where it belongs)"><option value="">Put here instead…</option>${theirRuns().filter(z => z.r === x.r).map((z, i, all) => ({ z, i, at: all.findIndex(w => w.from === x.from) })).filter(o => Math.abs(o.i - o.at) <= 6 && o.z.from !== x.from && lineFor(o.z)).map(o => `<option value="${o.z.from}">${esc(qt(short(o.z.text, 6)))}</option>`).join("")}</select>${b("out", "↩ Take out", "Take this line out: the gap closes where nothing else plays")}${b("skip1", "⤵ Skip this spot", "A C pressed by accident put this line here: clear this spot and move this line and the ones after it down one spot each")}</div>
      ${B.skipAsk === c ? `<div class="le-row le-cut"><b>⤵ Skip this spot:</b> move this line and the ones after it down one spot, ${b("skipend", "to the end of the chapter", "Every line after this moves down one spot; the last one comes out, to ⤓ Place")}${b("skippick", "up to a clip I click", "Only up to a clip you click (the lines after it are already right): that clip's line comes out")}${b("skipx", "Cancel", "Leave it")}</div>` : ""}
      ${justCut ? `<div class="le-row le-cut">✂ Cut at your line: this line kept the part before it, and the part after went to the next line. ${b("keep2", "Keep the part after instead", "This line takes the part after the cut; the part before is left out, and the rest follow on")}</div>` : ""}
      ${ordered ? `<div class="stu-note">Each fix works from this clip on: nothing before it moves. ⌘Z undoes it.</div>` : `<div class="stu-note">Not from a ✂-cut send, so only ▶ Play here. Delete takes it out.</div>`}`;
  }
  // a clip's lock: ✓ Good (until you unlock it), or before your last fix; a line in twice; a clip just labelled
  function lockHtml(c, x, rec, l, b) {
    const fix = rec && rec.fix, out = [], r = x.r;
    if (isOk(rec, l)) out.push(`<div class="le-row"><span class="stu-note">🔒 ✓ Good: locked. Fixes elsewhere never change it.</span>${b("ok", "🔓 Unlock", "Take the ✓ off, so fixes before it can re-flow it again")}</div>`);
    else if (fix && fix.lockAt != null && c.at < fix.lockAt - 0.01) out.push(`<div class="stu-note">🔒 Before your last fix (${clock(fix.lockAt)}): locked. A fix you make on this clip still works on it.</div>`);
    const twin = B.audio.tracks.flatMap(t => t.clips).find(z => z !== c && z.line && z.line.r === r && z.line.from === x.from);
    if (twin) out.push(`<div class="le-row"><span class="stu-note warn-note">⚠ This line is in twice: its other clip is at ${clock(twin.at)}.</span>${b("twinout", "Take this one out", "Only this clip goes; its silence stays, flagged. Nothing else moves")}</div>`);
    const ll = B.lastLabel; if (ll && ll.clip === c) out.push(`<div class="le-row le-cut">🏷 Labelled. The clips after it: ${b("rest2", "🎯 Line up the rest by word timing", "Each take after this one goes to the line their word timing heard it on, from this clip on; nothing before it moves")}${b("rest", "↪ in order", "The takes after this one go to the lines after it, one after another, from this clip on")}</div>`);
    return out.join("");
  }
  // after a fix the pop-up stays on the same line (its clip may have been swapped)
  // the pop-up stays on this very clip (a line can be in twice)
  function selectClip(c) {
    for (let ti = 0; ti < B.audio.tracks.length; ti++) { const ci = B.audio.tracks[ti].clips.indexOf(c); if (ci >= 0) { B.selTake = { ti, ci }; renderEditBar(); renderTransport(); return true; } }
    return false;
  }
  function reselectLine(r, from) {
    for (let ti = 0; ti < B.audio.tracks.length; ti++) { const ci = B.audio.tracks[ti].clips.findIndex(z => z.line && z.line.r === r && z.line.from === from); if (ci >= 0) { B.selTake = { ti, ci }; break; } }
    renderEditBar(); renderTransport();
  }
  async function lineEdClick(e) {
    const bt = e.target.closest("[data-le]"); if (!bt || bt.disabled) return; const a = bt.dataset.le; bt.blur();
    const s = selLine(); if (!s) { renderLineEd(); return; }
    if (a === "fxhear" || a === "fxoff" || a === "fxall") { if (a === "fxhear") { B.sel = { a: Math.max(0, s.c.at - 1), b: Math.min(len(), s.c.at + s.c.dur + 1) }; await togglePlay(true); B.sel = null; return; } removeFx(s.ti, s.ci, a === "fxall"); return; }
    if (!s.c.line) { if (a === "close") { B.selTake = null; renderEditBar(); renderTransport(); } return; }
    const { c } = s, r = c.line.r, from = c.line.from, x = theirRuns().find(z => z.r === r && z.from === from);
    if (a !== "keep2") B.lastCut = null;
    if (a === "rest") { const ll = B.lastLabel; if (ll && ll.clip === c) { await lineUpRest(r, from, c); selectClip(c); } return; }
    if (a === "rest2") { const ll = B.lastLabel; if (ll && ll.clip === c) { B.lastLabel = null; await restByTiming(r, from, c); selectClip(c); } return; }
    if (a === "align") { await alignFrom(r, from, c); selectClip(c); return; }
    if (a === "twinout") { twinOut(c); return; }
    if (a !== "close") B.lastLabel = null;
    if (a === "close") { B.cutPick = null; B.selTake = null; renderEditBar(); renderTransport(); return; }
    if (a === "hear") { B.sel = { a: Math.max(0, c.at - 1.5), b: Math.min(len(), c.at + c.dur + 1.5) }; await togglePlay(true); B.sel = null; return; }
    if (a === "hand") { if (x) cutByHand(x, c); renderLineEd(); drawWave(); return; }
    if (a === "cutx") { B.cutPick = null; renderLineEd(); drawWave(); return; }
    if (a === "keep2") { const lc = B.lastCut; B.lastCut = null; if (lc) await orderPin(r, from, lc.k + 1, { src: c }); }
    else if (a === "skip1") { B.skipAsk = c; renderLineEd(); return; }
    else if (a === "skipx") { B.skipAsk = null; B.skipPick = null; renderLineEd(); drawWave(); return; }
    else if (a === "skipend") { B.skipAsk = null; skipSpot(c); return; }
    else if (a === "skippick") { B.skipAsk = null; B.skipPick = { clip: c, r: c.line.r }; notice("⤵ Click the last clip to move down (its line comes out). Esc cancels."); drawWave(); return; }
    else if (a === "ok") { if (x) orderOk(x); }
    else if (a === "out") { const s2 = selLine(); if (s2) deleteTake(s2.ti, s2.ci); return; }
    else if (a === "pin") { const l = x && lineFor(x); if (l && l.pieces) await orderPin(r, from, l.pieces[0] - 1, { src: c }); }
    else if (a === "which") { await orderFix(r, from, a, c); if (selectClip(c)) return; }
    else if (["more", "fewer", "split", "skip", "empty"].includes(a)) await orderFix(r, from, a, c);
    reselectLine(r, from);
  }
  async function lineEdChange(e) {
    const t = e.target; if (t.dataset.lePut && t.value) { const s = selLine(); if (s) putHere(s.c, +t.value); return; }
    if (!t.dataset.lePin || !t.value) return; t.blur(); const s = selLine(); if (!s) return;
    const c = s.c, to = lineFrom(c.line.r, t.value); if (to == null) { toast("No single line matches: type a few more of its words, or pick it from the list."); return; }
    await labelAs(c.line.r, to, c); selectClip(c);
  }
  function layout() {
    const eb = $("#booth-editbar"), sb = $("#stats-bar"), dk = $("#booth-dock"); if (!eb || !dk) return;
    const st = document.documentElement.style;
    st.setProperty("--bar-h", (eb.offsetHeight + sb.offsetHeight) + "px"); st.setProperty("--dock-h", dk.offsetHeight + "px");
    drawWave();
  }
  window.addEventListener("resize", () => B && layout());
  async function barClick(e) {
    const b = e.target.closest("[data-b]"); if (!b || b.disabled || b.tagName === "SELECT") return;
    const a = b.dataset.b; b.blur();
    if (a === "menu") return navMenu(b);
    if (a === "edit") { if (!B.edit && !Store.isLead(B.book)) { window.LRAskLead && LRAskLead(B.book, Store.leadOf(B.book), B.ci); return; } B.edit = !B.edit; render(); return; }
    if (a === "tsm" || a === "tbg") return textZoom(a === "tbg" ? 0.1 : -0.1);
    if (a === "delTake") return B.selTake && deleteTake(B.selTake.ti, B.selTake.ci);
    if (a === "zin" || a === "zout") return setZoom(a === "zin" ? 1.5 : 1 / 1.5);
    if (a === "bigger" || a === "smaller") return laneSize(a === "bigger" ? 1.3 : 1 / 1.3);
    if (a === "readHere") { B.f.set(0); prog().pos = B.f.pos; Store.saveBook(B.book); markPos(true); return; }
    if (a === "resetCh") { if (!confirm(`Clear read marks, booth time and completion on ${chLabel()} for ${B.readingAs}? Recordings are kept.`)) return; B.chap.prog[B.readingAs] = { pos: 0, readTo: 0, done: false, boothSec: 0 }; delete B.bRun[B.ci]; Store.saveBook(B.book); openChapter(B.ci); return; }
    if (a === "sendSave") { sendAndSave(b); return; }
    if (a === "chDone") { if (prog().done) { prog().done = false; Store.saveBook(B.book); bookCounts(); renderEditBar(); renderSide(); } else chapterComplete(true); return; }
    if (a === "keys") return hotkeys();
    if (a === "export") return exportDialog();
    ({ cut, copy, paste: () => paste(false), pasteOver: () => paste(true), del: deleteSel, track: nextTrack, addTrack, addSpace: () => addSpace() }[a] || (() => {}))();
  }
  function barChange(e) { const t = e.target; if (t.dataset.b === "pre") { B.prerollSec = +t.value; Store.lsSet("lr-preroll", B.prerollSec); } t.blur(); }

  function navMenu(btn) {
    const r = btn.getBoundingClientRect(), m = document.createElement("div"); m.className = "pop";
    m.style.left = r.left + "px"; m.style.top = (r.bottom + 4) + "px";
    m.innerHTML = [["#/library", "Dashboard"], ["#/book/" + B.book.id, "This book's page"], ["#/import", "+ New Project"], ["#/calc", "Tools"], ["#/settings", "Settings"], ["#/help", "? Help"]].map(([h, l]) => `<a href="${h}">${l}</a>`).join("") +
      (B.rec ? "" : Store.settings.narrators.filter(n => n.name !== Store.me()).map(n => `<a href="#" data-sw="${esc(n.name)}">👤 Switch to ${esc(n.name)}</a>`).join(""));
    m.querySelectorAll("[data-sw]").forEach(a => a.onclick = e => { e.preventDefault(); Store.setMe(a.dataset.sw); });
    document.body.appendChild(m);
    setTimeout(() => document.addEventListener("click", function off() { m.remove(); document.removeEventListener("click", off); }), 0);
  }
  // Every hotkey, like Finished Hour's: one table of actions, each with a default key you can change (stored per computer).
  const ACTIONS = {
    rec: ["Record from the end of the last clip, on the selected track · pause / resume", "R"], stop: ["Stop (finish take / stop playback)", "S"], play: ["Play / stop playback (plays the selection if there is one)", "Space"],
    punch: ["Punch in at the playhead (records over what's there)", "Shift+R"], insert: ["Record here, push the rest along (a missed line: everything after moves down)", "Alt+R"], flub: ["Flub: back to the start of the sentence, pre-roll, record", "F"],
    fxLast: ["Apply the last effect you used (to the selection, or the take at the playhead)", "E"],
    marker: ["Drop a flub marker", "M"], custom: ["Drop a named marker (goes into your WAV export)", "N"], click: ["Collaborate: drop their next line in now (or mark a slot if it hasn't arrived; not recording: at the playhead)", "C"],
    undo: ["Undo", "Ctrl+Z"], redo: ["Redo", "Ctrl+Shift+Z"], cut: ["Cut selection", "Ctrl+X"], copy: ["Copy selection", "Ctrl+C"], paste: ["Paste at the playhead (insert)", "Ctrl+V"],
    pasteOver: ["Paste over (replace)", "Ctrl+Shift+V"], del: ["Delete the selection, or the selected take", "Delete"], selAll: ["Select the whole chapter", "Ctrl+A"],
    selToStart: ["Select from the playhead to the start", "Shift+Home"], selToEnd: ["Select from the playhead to the end", "Shift+End"],
    split: ["Split the take at the playhead", "B"], addSpace: ["Add space at the playhead", "G"], track: ["Next track", "T"], addTrack: ["Add a track", "Shift+T"],
    smaller: ["Shorter tracks", "["], bigger: ["Taller tracks", "]"], zoomOut: ["Zoom out (time)", "-"], zoomIn: ["Zoom in (time)", "="],
    textSmaller: ["Smaller manuscript text", "Ctrl+-"], textBigger: ["Larger manuscript text", "Ctrl+="],
    nextLine: ["Jump to your next line", "ArrowDown"], prevLine: ["Back to your previous line", "ArrowUp"],
    nudgeL: ["Nudge the selected take earlier (50 ms)", "Alt+ArrowLeft"], nudgeR: ["Nudge the selected take later (50 ms)", "Alt+ArrowRight"],
    home: ["Playhead to the start", "Home"], end: ["Playhead to the end", "End"], prevFlag: ["Previous flag", ","], nextFlag: ["Next flag", "."],
    tools: ["Open / close the Tools panel", "Shift+P"], escape: ["Stop playback, clear the selection", "Escape"]
  };
  const KEY_ALIAS = { Equal: "=", Minus: "-", Comma: ",", Period: ".", BracketLeft: "[", BracketRight: "]", Space: "Space", Slash: "/", Semicolon: ";", Quote: "'", Backquote: "`", Backslash: "\\" };
  let KEYS = null;
  function keys() {
    if (KEYS) return KEYS;
    let saved = {}; try { saved = JSON.parse(Store.lsGet("lr-keys") || "{}") || {}; } catch (e) {}
    KEYS = {}; for (const a in ACTIONS) KEYS[a] = saved[a] != null ? saved[a] : ACTIONS[a][1];
    return KEYS;
  }
  const saveKeys = () => { try { Store.lsSet("lr-keys", JSON.stringify(KEYS)); } catch (e) {} };
  const kl = a => { const k = keys()[a]; return k ? k.replace("Ctrl+", "⌘").replace("Shift+", "⇧").replace("Alt+", "⌥") : "—"; };
  function comboOf(e) {
    let k = e.code || "";
    if (/^Key[A-Z]$/.test(k)) k = k.slice(3); else if (/^Digit\d$/.test(k)) k = k.slice(5); else if (KEY_ALIAS[k]) k = KEY_ALIAS[k]; else if (k === "Backspace") k = "Delete"; else k = e.key;
    if (["Control", "Shift", "Alt", "Meta"].includes(k)) return null;
    return (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") + k;
  }
  function hotkeys() {
    const ov = document.createElement("div"); ov.className = "overlay"; let capturing = null;
    const draw = () => { const K = keys();
      ov.innerHTML = `<div class="card reader" style="max-width:640px"><h2>⌨ Booth hotkeys</h2>
        <p class="small muted">Click a key, then press the new combination (Esc cancels). Giving a key to a second action takes it off the first. Fixed: <b>1–6</b> select a track (while recording: carry the take onto it), <b>⌥1–6</b> record on that track (from the end of the last clip).</p>
        <div class="kg">${Object.keys(ACTIONS).map(a => `<div>${esc(ACTIONS[a][0])}</div><div><button class="stu-btn ${capturing === a ? "stu-rec" : ""}" data-k="${a}">${capturing === a ? "Press a key…" : esc(kl(a))}</button>${K[a] ? `<button class="stu-btn" data-clear="${a}" title="No key">✕</button>` : ""}</div>`).join("")}</div>
        <p class="small muted">On the waveform: drag to select, click to place the playhead, click a take's label strip to select the take, drag the strip (or hold ⌥) to move it.</p>
        <div class="row"><button class="btn quiet" data-reset>Reset to defaults</button><div class="spacer"></div><button class="btn primary" data-x>Done</button></div></div>`; };
    const cap = e => {
      if (!capturing) { if (e.key === "Escape") { ov.remove(); document.removeEventListener("keydown", cap, true); } return; }
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === "Escape") { capturing = null; draw(); return; }
      const c = comboOf(e); if (!c) return; const K = keys();
      for (const a in K) if (K[a] === c && a !== capturing) K[a] = "";
      K[capturing] = c; capturing = null; saveKeys(); draw();
    };
    document.addEventListener("keydown", cap, true);
    ov.onclick = e => {
      if (e.target.closest("[data-x]") || e.target === ov) { ov.remove(); document.removeEventListener("keydown", cap, true); renderEditBar(); renderTransport(); return; }
      if (e.target.closest("[data-reset]")) { KEYS = null; Store.lsDel("lr-keys"); draw(); return; }
      const c = e.target.closest("[data-clear]"); if (c) { keys()[c.dataset.clear] = ""; saveKeys(); draw(); return; }
      const k = e.target.closest("[data-k]"); if (k) { capturing = k.dataset.k; draw(); }
    };
    draw(); document.body.appendChild(ov);
  }
  function act(name) {
    const playhead = () => B.playhead != null ? B.playhead : len();
    switch (name) {
      case "rec": return recordToggle();
      case "stop": return B.rec ? stopRecording() : (B.player.stop(), stopPreview(), renderTransport());
      case "play": if (B.rec) { skipLine(); return; } return togglePlay();
      case "punch": return punchAt(playhead());
      case "insert": return insertAt(playhead());
      case "flub": return flub();
      case "fxLast": return fxLast();
      case "marker": return markKey();
      case "custom": return customMarker();
      case "click": return duetClick();
      case "undo": return undo();
      case "redo": return redo();
      case "cut": return cut();
      case "copy": return copy();
      case "paste": return paste(false);
      case "pasteOver": return paste(true);
      case "del": return B.selTake ? deleteTake(B.selTake.ti, B.selTake.ci) : deleteSel();
      case "selAll": return selectAll();
      case "selToStart": if (!B.rec && len()) { B.sel = { a: 0, b: playhead() }; B.selTake = null; renderEditBar(); renderTransport(); } return;
      case "selToEnd": if (!B.rec && len()) { B.sel = { a: playhead(), b: len() }; B.selTake = null; renderEditBar(); renderTransport(); } return;
      case "split": return splitHere();
      case "addSpace": return addSpace();
      case "track": return nextTrack();
      case "addTrack": return addTrack();
      case "smaller": return laneSize(1 / 1.3);
      case "bigger": return laneSize(1.3);
      case "zoomOut": return setZoom(1 / 1.5);
      case "zoomIn": return setZoom(1.5);
      case "textSmaller": return textZoom(-0.1);
      case "textBigger": return textZoom(0.1);
      case "nextLine": return pacerManual() ? nextSentence() : jumpLine(1);
      case "prevLine": return jumpLine(-1);
      case "nudgeL": return nudge(-0.05);
      case "nudgeR": return nudge(0.05);
      case "home": return seek(0);
      case "end": return seek(len());
      case "prevFlag": return jumpFlag(-1);
      case "nextFlag": return jumpFlag(1);
      case "tools": B.side = B.side === "tools" ? null : "tools"; return renderSide();
      case "escape": B.cutPick = null; B.skipPick = null; B.skipAsk = null; B.player.stop(); stopPreview(); B.sel = null; B.selTake = null; hidePartPop(); renderEditBar(); renderTransport(); return;
    }
  }
  function textZoom(d) {
    const z = Math.max(0.7, Math.min(2.2, zoom() + d)); Store.lsSet("lr-tzoom", z.toFixed(2));
    const ms = $("#ms"); if (ms) ms.style.fontSize = (BASE_TEXT * z).toFixed(2) + "rem";
    $$(".bd-zl").forEach(x => x.textContent = Math.round(z * 100) + "%");
    markPos(true);
  }

  // ---------------- side panels: Chapters & Tools ----------------
  const TOOL_TABS = [["shared", "📦 Shared"], ["orig", "📼 Finished audio"], ["duet", "🤝 Collaborate"], ["pickups", "🚩 Pickups"], ["fx", "🎛 Effects"], ["chain", "🎚 Track sound"], ["takes", "🎞 Takes"], ["voice", "🗣 Voice"], ["levels", "📏 Levels, fades & spacing"], ["mic", "🎙 Mic & reading"]];
  // The drawer lists the tabs this book uses; the rest wait under ＋ More. Pickups, effects, track sound, takes,
  // levels and mic are always there. The last tab used is remembered per book, for each person on this computer.
  function tabsThatApply() {
    const me = Store.me() || B.readingAs, out = new Set(["pickups", "fx", "chain", "takes", "levels", "mic"]);
    if (B.book.shared) out.add("shared").add("duet");
    if (window.LREleven && LREleven.key()) out.add("voice");
    if (B.assembling || B.book.chapters.some(c => c.orig) || ((r => r && !Store.samePerson(r, me))(Prep.readerOf("n", B.chap, B.book)))) out.add("orig");
    if (!out.has("duet") && B.book.chapters.some(c => c.included && Object.keys(Prep.wordsByReader(c, B.book)).some(r => r !== "?" && !Store.samePerson(r, me)))) out.add("duet");
    return out;
  }
  function tabMemory() { try { return JSON.parse(localStorage.getItem("lr-tooltab@" + (Store.me() || "")) || "{}"); } catch (e) { return {}; } }
  function lastTab() { const t = tabMemory()[B.book.id]; return TOOL_TABS.some(([k]) => k === t) ? t : null; }
  function rememberTab(t) { const m = tabMemory(); if (m[B.book.id] === t) return; m[B.book.id] = t; try { localStorage.setItem("lr-tooltab@" + (Store.me() || ""), JSON.stringify(m)); } catch (e) {} }
  // the armed settings match the panel's (so "Update armed" has nothing left to do)
  // just the Arm button of one effect, while a slider moves (the panel isn't redrawn mid-drag)
  function armBtn(k) {
    const b = $('[data-p="arm:' + k + '"]'), on = ((trackSet()[fxTi()] || {}).armed || []).find(e => e.k === k); if (!b || !on) return;
    const same = sameFx(on.p, B.fxp[k]); b.textContent = same ? "✓ Updated" : "↻ Update armed"; b.classList.toggle("fx-uptodate", same);
  }
  function sameFx(a, b) { a = a || {}; b = b || {}; return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => String(a[k]) === String(b[k])); }
  function renderSide() { const t0 = performance.now(); try { return renderSide0(); } finally { if (window.LRHealth) LRHealth.note("the side panel", t0, performance.now()); } }
  function renderSide0() { if (B && !B.rec) setTimeout(() => B && applyProofMarks(), 0);
    const el = $("#bd-side"); if (!el) return;
    const fa = document.activeElement; if (fa && fa.classList && fa.classList.contains("ln-find") && el.contains(fa)) { B.sideLater = true; return; }   // typing a search: after it
    el.onfocusout = e => { if (B && B.sideLater && e.target.classList && e.target.classList.contains("ln-find")) setTimeout(() => { if (B && B.sideLater && !(document.activeElement && document.activeElement.classList.contains("ln-find"))) { B.sideLater = false; renderSide(); } }, 300); };
    const which = B.side || null;
    document.body.classList.toggle("booth-side-open", !!which);
    if (!which) el.innerHTML = `<button class="bd-tools-tab" data-s="tools">${ICON.sliders} Tools ${ICON.chevR}</button><button class="bd-tools-tab bd-ch-tab" data-s="chapters">${ICON.rows} Chapters ${ICON.chevR}</button>`;
    else {
      const keep = $(".bd-tools", el), top = keep ? keep.scrollTop : 0;
      const head = `<div class="bd-tools-head"><div class="bd-lt"><button class="${which === "tools" ? "on" : ""}" data-s="tools">Tools</button><button class="${which === "chapters" ? "on" : ""}" data-s="chapters">Chapters</button></div><button class="stu-btn" data-s="close" title="Close (${esc(kl("tools"))})">‹</button></div>`;
      let body;
      if (which === "chapters") body = `<div class="bch">${B.book.chapters.map((x, i) => { if (!x.included) return ""; const k = B.counts[i], fin = k.mine && k.done >= k.mine, bs = progOf(x, B.readingAs).boothSec || 0;
            return `<button class="bd-ch ${i === B.ci ? "on" : ""} ${k.mine ? "" : "none"}" data-ci="${i}"><span>${fin ? "✓ " : ""}${esc(x.title)}${x.pov ? `<i class="pov">${esc(x.pov)}'s POV</i>` : ""}</span><em>${k.mine ? num(k.mine - k.done) : "—"}${bs ? " · " + hm(bs) : ""}</em></button>`; }).join("")}</div>`;
      else {
        const tab = B.tab = B.tab || lastTab() || "fx"; rememberTab(tab);
        const fits = tabsThatApply(), shown = TOOL_TABS.filter(([k]) => B.allTabs || fits.has(k) || k === tab), hidden = TOOL_TABS.length - shown.length;
        body = `<select class="stu-sel bd-tabsel" data-tab>${shown.map(([k, l]) => `<option value="${k}" ${tab === k ? "selected" : ""}>${l}${k === "takes" && (B.audio.alts || []).length ? " (" + B.audio.alts.length + " kept)" : ""}${k === "pickups" ? (n => n ? " (" + n + ")" : "")(B.audio.markers.filter(m => !m.done && !m.slot).length + pkForMe().filter(q => !Store.pickupReply(B.book, q)).length) : ""}</option>`).join("")}${hidden ? `<option value="__more">＋ More… (${hidden})</option>` : B.allTabs ? `<option value="__fewer">− Show only what this book uses</option>` : ""}</select>
          <div class="bd-toolbody">${({ shared: sharedTabHtml, orig: origTabHtml, duet: duetTabHtml, pickups: pickupsTabHtml, fx: fxTabHtml, chain: chainTabHtml, takes: takesTabHtml, voice: voiceTabHtml, levels: levelsTabHtml, mic: micTabHtml }[tab] || fxTabHtml)()}</div>`;
      }
      el.innerHTML = `<div class="bd-tools">${head}${body}</div>`;
      const nt = $(".bd-tools", el); if (nt && keep && which === "tools") nt.scrollTop = top;
      if (which === "chapters") { const on = $(".bd-ch.on", el); if (on) on.scrollIntoView({ block: "center" }); }
    }
    el.onclick = sideClick; el.onchange = sideChange; el.oninput = sideInput;
  }
  async function sideClick(e) {
    const b = e.target.closest("[data-s],[data-ci],[data-p]"); if (!b || b.disabled) return;
    if (b.blur && b.tagName === "BUTTON") b.blur();
    if (b.dataset.ci != null) { if (!B.rec) openChapter(+b.dataset.ci); return; }
    if (b.dataset.s) { if (b.dataset.s === "close") B.side = null; else B.side = b.dataset.s; renderSide(); layout(); return; }
    const [cmd, x, y, z0] = b.dataset.p.split(":");
    const P = B.fxp, kind = x;
    switch (cmd) {
      case "v": return voiceAct(x, y);
      case "mypk": return myPkAct(x, y, z0);
      case "open": B.fxOpen[x] = !B.fxOpen[x]; return renderSide();
      case "preset": Object.assign(P[kind], LRFx.KINDS[kind].presets[y]); saveFxp(); return renderSide();
      case "preview": return previewFx(kind);
      case "apply": return applyFx([{ k: kind, p: Object.assign({}, P[kind]) }]);
      case "arm": return armFx(kind, true);
      case "disarm": return armFx(kind, false);
      case "fxtrack": B.fxTrack = +x; return renderSide();
      case "chainpreset": { const st = trackSet()[B.fxTrack]; st.chain = x === "voice" ? LRFx.CHAIN_VOICE() : LRFx.CHAIN_DEFAULT(); Store.saveBook(B.book); chainChanged(); return renderSide(); }
      case "savepreset": return savePreset();
      case "loadpreset": return loadPreset(x);
      case "applypreset": return applyPreset(x);
      case "delpreset": { const ps = Store.settings.fxPresets || {}; if (!confirm("Delete the preset “" + x + "”?")) return; delete ps[x]; Store.saveSettings(); return renderSide(); }
      case "altswap": return swapAlt(x);
      case "altdel": { pushUndo(); B.audio.alts = B.audio.alts.filter(a => a.id !== x); Store.saveBook(B.book); toast("That kept take is gone (Undo brings it back)."); return renderSide(); }
      case "takego": { const tr = B.audio.tracks[+x], c = tr && tr.clips[+y]; if (!c) return; selectTake(+x, +y); return seek(c.at); }
      case "takeplay": { const c = B.audio.tracks[+x].clips[+y]; B.sel = { a: c.at, b: c.at + c.dur }; B.track = +x; return togglePlay(true); }
      case "takedel": return deleteTake(+x, +y);
      case "mic": return chooseMic();
      case "send": return (async () => { await sendLines(); if (B.book.shared && await sharedH(false) && !assembled()) await sendToShared(true); })();
      case "bring": return bringLines();
      case "spliceall": return spliceAll();
      case "oall": return bringOriginals(false);
      case "oone": return bringOriginals(true);
      case "omap": return mapBook(false);
      case "omap1": return mapBook(true);
      case "ostop": B.mapStop = true; toast("Stopping after this chapter."); return;
      case "ofind": { B.findQ = (($("#ofind") || {}).value || "").trim(); B.findHits = findInBook(B.findQ); return renderSide(); }
      case "ohit": return goHit(+x, +y);
      case "orepl": return replaceSel();
      case "asmon": return assemble(true);
      case "shsend": return (async () => { if (!amLead() && myRuns().length && T().hasAudio(B.audio)) await sendLines(); return sendToShared(); })();
      case "shconn": return connectShared();
      case "shin": return bringInSends(false);
      case "shre": return bringInSends(true);
      case "shfin": B.exp = null; B.expShared = true; return exportDialog(true);
      case "asmoff": return assemble(false);
      case "recut": return swapRecut(x);
      case "recutkeep": return keepRecut(x);
      case "newlist": return takeNewList(x);
      case "resplice": return resplice(x);
      case "bulksend": return bulkSend();
      case "bulkresplice": return bulkResplice();
      case "castall": return castFilesAll(x);
      case "recut": return recutSend(x);
      case "lplay": { const l = lineFor(theirRuns()[+x]); if (l) toggleAud("l:" + x, () => playLine(l, null, "l:" + x)); return; }
      case "ofix": return orderFix(x, +y, z0);
      case "ofixclear": return orderClear(x);
      case "opin": { const w = B.which; B.which = null; return w && w.clip && w.k === +z0 ? labelAs(x, +y, w.clip) : labelTake(x, +z0, +y); }
      case "owhichx": B.which = null; return renderSide();
      case "oalign": return alignFrom(x, +y);
      case "tkplay": { const ks = y.split("-").map(Number); toggleAud("tk:" + x + ":" + ks[0], () => playTakes(x, ks, "tk:" + x + ":" + ks[0])); return; }
      case "tkuse": case "tkhere": case "tkplace": case "tkclip": { const ks = y.split("-").map(Number), inp = document.querySelector(`[data-tkline="${CSS.escape(x + ":" + y)}"]`), to = lineFrom(x, inp && inp.value);
        if (to == null && cmd !== "tkclip") { toast("Type its line first: a few of its words, or pick it from the list."); return; }
        return useTakes(x, ks, to, cmd === "tkuse" ? "use" : cmd === "tkhere" ? "here" : cmd === "tkplace" ? "place" : "clip"); }
      case "lhere": return placeHere(theirRuns()[+x]);
      case "lcut": return cutByHand(theirRuns()[+x]);
      case "sphear": { const p = placedClip(theirRuns()[+x]); if (p) { seek(Math.max(0, B.audio.tracks[p.ti].clips[p.ci].at - 1.5)); togglePlay(true); } return; }
      case "lgo": { const p = placedClip(theirRuns()[+x]); if (p) seek(B.audio.tracks[p.ti].clips[p.ci].at); return; }
      case "lout": return unplace(theirRuns()[+x]);
      case "lin": return placeAt(theirRuns()[+x]);
      case "lok": return orderOk(theirRuns()[+x]);
      case "castdrop": return castDropPick(x);
      case "fzset": return setFades(+($("#fz-in") || {}).value || 0, +($("#fz-out") || {}).value || 0);
      case "fzreset": return resetGainFades();
      case "pzprev": await evenPauses(true); return renderSide();
      case "pzapply": return evenPauses(false);
      case "pkrec": { const q = pkForMe().find(z => z.id === x); if (q) pickupRecorder(q); return; }
      case "pkskip": return skipPickup(x);
      case "pkunskip": return skipPickup(x, true);
      case "pkcopy": return copyCastList(x);
      case "pkdrop": { const f = await pickAudioFile(); if (f) return castPickupDrop(x, f); return; }
      case "impmine": { const f = await pickAudioFile(); if (f) return importMine(f); return; }
      case "pkplay": { const q = pkAll().find(z => z.id === x); if (q) toggleAud("pk:" + x, () => playPickupReply(q, "pk:" + x)); return; }
      case "pkin": return applyPickups();
      case "pkgo": return goPickup(x);
      case "bench": { const ti = B.fxTrack != null ? Math.min(B.fxTrack, B.audio.tracks.length - 1) : B.track; location.hash = "#/calc?bench=" + encodeURIComponent(B.book.id) + "&fx=t" + ti; return; }
      case "pkagain": return putPickupAgain(x);
      case "pkcancel": return cancelPickup(x);
      case "pkcleardone": return pkClearAll(x, "done");
      case "pkcancelall": return pkClearAll(x, "waiting");
      case "pclearall": return clearFlags();
      case "lask": return askPickupPrompt(theirRuns()[+x]);
      case "miss": return markMissing(x);
      case "pgo": return pickupPlay(x);
      case "pfix": return pickupFix(x);
      case "prange": return pkRangeFromSel(x);
      case "pnorange": return pkClearRange(x);
      case "pign": return proofIgnoreWord(x);
      case "pdone": return removeMarker(x);
      case "pask": return pickupAsk(x);
    }
  }
  function sideChange(e) {
    const t = e.target;
    if (voiceChange(t)) return;
    if (t.dataset.tab != null) { if (t.value === "__more") B.allTabs = true; else if (t.value === "__fewer") B.allTabs = false; else B.tab = t.value; renderSide(); t.blur(); return; }
    if (t.dataset.duet) { setDuetOpt(t.dataset.duet, t.checked); renderSide(); return; }
    if (t.dataset.ofix) { const [r, f] = t.dataset.ofix.split(":"); if (t.value) orderFix(r, +f, t.value); return; }
    if (t.dataset.opin) { t.blur(); const [r, k, f] = t.dataset.opin.split(":"), to = lineFrom(r, t.value); if (to != null) labelTake(r, to, +k, f !== undefined && f !== "" ? +f : null); else if (t.value) toast("No single line matches: type a few more of its words, or pick it from the list."); return; }
    if (t.dataset.tkline) return;
    if (t.dataset.p2 === "ocorr") { B.book.corrections = t.checked; Store.saveBook(B.book, true); renderSide(); return; }
    if (t.dataset.p2 === "omatch") { Store.lsSet("lr-matchlvl", t.checked ? "1" : "0"); return; }
    if (t.dataset.dv) { const k = t.dataset.dv, d = Store.settings.duet = Object.assign({}, Store.settings.duet || {}); d[k] = k === "clean" ? t.checked : k === "vol" ? (+t.value || 0) / 100 : Math.max(0.3, +t.value || 0.8); Store.saveSettings(); if (k !== "vol" || e.type === "change") renderSide(); return; }
    if (t.dataset.pz) { const v = Math.max(0, parseFloat(t.value) || 0); setPause(t.dataset.pz, v); B.pausePreview = null; renderSide(); return; }
    if (t.dataset.pzc === "onComplete") { setPause("onComplete", t.checked); return; }
    if (t.id === "b-as") { if (Store.settings.narrators.some(n => n.name === t.value)) return Store.setMe(t.value); return switchReader(t.value); }
    if (t.dataset.pk) { const [k, f] = t.dataset.pk.split("."); B.fxp[k][f] = t.value; saveFxp(); renderSide(); return; }
    if (t.dataset.ch) { const st = trackSet()[B.fxTrack]; st.chain = LRFx.chainOf(st); const [g, f] = t.dataset.ch.split("."); if (f) st.chain[g][f] = t.type === "checkbox" ? t.checked : +t.value; else st.chain[g] = t.checked; Store.saveBook(B.book); chainChanged(); renderSide(); return; }
    if (t.dataset.pref) { Store.settings[t.dataset.pref] = t.value; Store.saveSettings(); applyReadFont(); if (t.dataset.pref === "pacer") { B.f.setManual(t.value === "manual"); markPos(false); } if (t.dataset.pref === "pacerFit") B.f.setTight(t.value === "tight"); if (t.dataset.pref === "theme") { document.documentElement.dataset.theme = t.value; B.col = null; drawWave(); } return; }
  }
  function sideInput(e) {
    const t = e.target;
    if (t.dataset.pv) { const [k, f] = t.dataset.pv.split("."); B.fxp[k][f] = +t.value; const o = t.parentNode.querySelector(".fxv"); if (o) o.textContent = fmtV(+t.value, +t.step) + (t.dataset.u || ""); saveFxp(); armBtn(k); return; }
    if (t.dataset.ch && t.type === "range") { const o = t.parentNode.querySelector(".fxv"); if (o) o.textContent = fmtV(+t.value, +t.step) + (t.dataset.u || ""); }
  }
  const fmtV = (v, step) => (+v).toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0);
  const rng = (attr, label, min, max, step, val, unit) => `<label class="fxr"><span>${label}</span><input type="range" ${attr} min="${min}" max="${max}" step="${step}" value="${val}" data-u="${esc(unit || "")}"><b class="fxv">${fmtV(val, step)}${esc(unit || "")}</b></label>`;
  function saveFxp() { try { Store.lsSet("lr-fxp", JSON.stringify(B.fxp)); } catch (e) {} }
  function trackPicker() {
    const ts = trackSet(); B.fxTrack = Math.min(B.fxTrack != null ? B.fxTrack : B.track, B.audio.tracks.length - 1);
    return `<div class="fx-tracks">${B.audio.tracks.map((_, i) => `<button class="stu-btn ${i === B.fxTrack ? "on" : ""}" data-p="fxtrack:${i}" title="${esc((ts[i] || {}).name || "")}">${i + 1}${(ts[i] || {}).armed && ts[i].armed.length ? " ●" : ""}</button>`).join("")}<span class="stu-note">${esc((ts[B.fxTrack] || {}).name || "Track " + (B.fxTrack + 1))}</span></div>`;
  }
  function fxTabHtml() {
    const st = trackSet()[B.fxTrack != null ? Math.min(B.fxTrack, B.audio.tracks.length - 1) : B.track] || {}, busy = B.rec || B.busy ? "disabled" : "";
    const armed = st.armed || [], target = B.sel ? "your selection (" + clock(B.sel.b - B.sel.a) + ")" : B.selTake ? "the selected take" : "the whole track";
    let h = `<div class="bd-sec"><b>Effects on a track</b>${trackPicker()}
      <div class="stu-note"><b>Apply</b> changes audio already here (Undo brings the original back). <b>Arm</b> keeps an effect on the track so every new take recorded there gets it when you press Stop, in every chapter.</div>
      ${armed.length ? `<div class="fx-armed"><b>Armed:</b> ${armed.map(e => esc(LRFx.KINDS[e.k].name) + " <i>" + esc(LRFx.KINDS[e.k].sum(e.p)) + "</i>").join(" → ")}</div>` : ""}
      <div class="stu-note">Preview and Apply act on <b>${target}</b>.${B.lastFx ? ` <b>${esc(kl("fxLast"))}</b> repeats ${esc(B.lastFx.map(e => LRFx.KINDS[e.k].name.toLowerCase()).join(" + "))}.` : ""}</div></div>`;
    h += Object.keys(LRFx.KINDS).map(k => {
      const K = LRFx.KINDS[k], p = B.fxp[k], o = B.fxOpen[k], on = armed.find(e => e.k === k);
      const ctl = K.ctl.map(c => typeof c[2] === "object"
        ? `<label class="fxr"><span>${c[1]}</span><select class="stu-sel" data-pk="${k}.${c[0]}">${Object.keys(c[2]).map(v => `<option value="${v}" ${p[c[0]] === v ? "selected" : ""}>${esc(c[2][v][0])}</option>`).join("")}</select></label>`
        : rng(`data-pv="${k}.${c[0]}"`, c[1], c[2], c[3], c[4], p[c[0]], c[5])).join("");
      return `<div class="fx-card ${on ? "armed" : ""}"><button class="fx-name" data-p="open:${k}"><span>${o ? "▾" : "▸"}</span><b>${K.name}</b><small>${on ? "● armed · " + esc(K.sum(on.p)) : esc(K.note)}</small></button>
        ${o ? `<div class="fx-body">${Object.keys(K.presets).length ? `<div class="fx-chips">${Object.keys(K.presets).map(n => `<button class="stu-btn" data-p="preset:${k}:${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}${ctl}
          <div class="fx-chips"><button class="stu-btn" data-p="preview:${k}" ${busy}>${B.preview && B.preview.k === k ? "■ Stop preview" : "▶ Preview"}</button><button class="stu-btn stu-rec" data-p="apply:${k}" ${busy}>Apply</button>
          <button class="stu-btn ${on && sameFx(on.p, p) ? "fx-uptodate" : ""}" data-p="arm:${k}" ${B.rec ? "disabled" : ""} title="${on && sameFx(on.p, p) ? "What's armed matches these settings" : on ? "These settings differ from what's armed: press to arm them" : "Every new take on this track gets this when you press Stop"}">${on ? (sameFx(on.p, p) ? "✓ Updated" : "↻ Update armed") : "⏻ Arm for new takes"}</button>${on ? `<button class="stu-btn" data-p="disarm:${k}">Disarm</button>` : ""}</div></div>` : ""}</div>`;
    }).join("");
    const ps = Store.settings.fxPresets || {};
    h += `<div class="bd-sec"><b>Voice presets</b><div class="stu-note">Save this track's armed effects and track sound as a named voice, then put it on any track or book.</div>
      <div class="fx-chips"><button class="stu-btn" data-p="bench" ${B.rec ? "disabled" : ""} title="Tools ▸ Effects bench: put this track's voice on loose clips (someone else's edit, say) and get them back as WAVs">🎛 Process clips…</button></div>
      <div class="fx-chips">${Object.keys(ps).map(n => `<span class="fx-pre"><button class="stu-btn" data-p="loadpreset:${esc(n)}" title="Put this voice on the track">${esc(n)}</button><button class="stu-btn" data-p="applypreset:${esc(n)}" ${B.rec || B.busy ? "disabled" : ""} title="Run this voice's effects on the selection, or the take at the playhead, now (the clip keeps its own track's sound). Then E repeats it on the next one.">▶ Apply</button><button class="stu-btn" data-p="delpreset:${esc(n)}" title="Delete">✕</button></span>`).join("")}<button class="stu-btn" data-p="savepreset">＋ Save as preset</button></div></div>`;
    return h;
  }
  function chainTabHtml() {
    const ti = B.fxTrack != null ? Math.min(B.fxTrack, B.audio.tracks.length - 1) : B.track, st = trackSet()[ti] || {}, c = LRFx.chainOf(st);
    const chk = (path, on) => `<label class="check"><input type="checkbox" data-ch="${path}" ${on ? "checked" : ""}> On</label>`;
    const r = (path, l, a, b, s, v, u) => rng(`data-ch="${path}"`, l, a, b, s, v, u);
    return `<div class="bd-sec"><b>Track sound</b>${trackPicker()}
        <div class="stu-note">Plays live and goes into your exports. Your recordings are never altered. Since Auphonic masters for you, leave this off unless you want a voice shaped differently, like a character track.</div>
        <div class="fx-chips"><label class="check"><input type="checkbox" data-ch="on" ${c.on ? "checked" : ""}> <b>Chain on</b></label><button class="stu-btn" data-p="chainpreset:voice">Voice preset</button><button class="stu-btn" data-p="chainpreset:reset">Reset</button></div></div>
      <div class="fx-card"><div class="fx-body"><b>High-pass</b> <small class="muted">rumble below the voice</small>${chk("hpf.on", c.hpf.on)}${r("hpf.f", "Cutoff", 40, 160, 5, c.hpf.f, " Hz")}</div></div>
      <div class="fx-card"><div class="fx-body"><b>Tone EQ</b>${chk("eq.on", c.eq.on)}${r("eq.lo", "Warmth", -6, 6, 0.5, c.eq.lo, " dB")}${r("eq.mud", "Body (300 Hz)", -6, 6, 0.5, c.eq.mud, " dB")}${r("eq.mid", "Presence", -6, 6, 0.5, c.eq.mid, " dB")}${r("eq.hi", "Air", -6, 6, 0.5, c.eq.hi, " dB")}</div></div>
      <div class="fx-card"><div class="fx-body"><b>De-esser</b> <small class="muted">tames harsh “s” sounds</small>${chk("ds.on", c.ds.on)}${r("ds.amt", "Strength", 0, 1, 0.05, c.ds.amt, "")}</div></div>
      <div class="fx-card"><div class="fx-body"><b>Compressor</b>${chk("comp.on", c.comp.on)}${r("comp.thr", "Threshold", -40, -6, 1, c.comp.thr, " dB")}${r("comp.ratio", "Ratio", 1.5, 8, 0.5, c.comp.ratio, ":1")}${r("comp.att", "Attack", 1, 50, 1, c.comp.att, " ms")}${r("comp.rel", "Release", 40, 500, 10, c.comp.rel, " ms")}${r("comp.mk", "Make-up", 0, 12, 0.5, c.comp.mk, " dB")}</div></div>
      <div class="fx-card"><div class="fx-body"><b>Peak limiter</b>${chk("lim.on", c.lim.on)}${r("lim.ceil", "Ceiling", -6, -1, 0.1, c.lim.ceil, " dB")}<div class="stu-note">ACX wants peaks at or under −3 dB.</div></div></div>`;
  }
  function takesTabHtml() {
    const dis = B.rec ? "disabled" : "", ts = trackSet();
    let h = `<div class="bd-sec"><b>Takes in this chapter</b><div class="stu-note">Every take on the timeline. Delete removes just that take: if nothing else is playing under it, the gap closes; otherwise it leaves silence so the other tracks stay in sync. Undo brings it back.</div>`;
    let any = false;
    B.audio.tracks.forEach((tr, ti) => tr.clips.forEach((c, ci) => { any = true; const w = T().wordAt(B.audio, c.at + 0.2), txt = w != null ? B.toks.slice(w, w + 6).map(x => x.w).join(" ") : "";
      h += `<div class="alt-row ${B.selTake && B.selTake.ti === ti && B.selTake.ci === ci ? "on" : ""}"><span><b data-p="takego:${ti}:${ci}" class="lnk">${clock(c.at)}</b> · T${ti + 1} ${esc((ts[ti] || {}).name || "")} · ${clock(c.dur)}${c.fx ? " · 🎛" : ""}${c.g ? " · " + (c.g > 0 ? "+" : "") + c.g + " dB" : ""}<br><i class="muted">${esc(txt)}</i></span>
        <span class="fx-chips"><button class="stu-btn" data-p="takeplay:${ti}:${ci}" ${dis} title="Play this take">▶</button><button class="stu-btn" data-p="takedel:${ti}:${ci}" ${dis} title="Delete this take">🗑</button></span></div>`; }));
    if (!any) h += `<div class="stu-note">No takes yet. Press ${esc(kl("rec"))} to record.</div>`;
    h += `</div><div class="bd-sec"><b>Kept takes</b>`;
    const alts = (B.audio.alts || []).slice().reverse();
    if (!alts.length) h += `<div class="stu-note">When a punch replaces audio, the old take is kept here so you can swap back. The last 14 are kept.</div>`;
    else h += alts.map(a => { const w = T().wordAt(B.audio, a.a + 0.2), txt = w != null ? B.toks.slice(w, w + 6).map(x => x.w).join(" ") : "";
      return `<div class="alt-row"><span><b>${clock(a.a)}</b> · T${a.track + 1} · ${clock(a.len)}<br><i class="muted">${esc(txt)}</i></span><span class="fx-chips"><button class="stu-btn" data-p="altswap:${a.id}" ${dis}>🔁 Swap</button><button class="stu-btn" data-p="altdel:${a.id}" ${dis} title="Forget this kept take">✕</button></span></div>`; }).join("");
    return h + `</div>`;
  }
  function levelsTabHtml() { return spacingHtml(); }

  function micTabHtml() {
    const S = Store.settings, readers = [...new Set([B.readingAs, ...S.narrators.map(n => n.name)])];
    return `<div class="bd-sec"><b>Reading as</b><select class="stu-sel" id="b-as" ${B.rec ? "disabled" : ""}>${readers.map(nm => `<option ${nm === B.readingAs ? "selected" : ""}>${esc(nm)}</option>`).join("")}</select>
        <div class="stu-note">Your lines are lit; other readers' lines are dimmed, with the line before yours as a grey cue. Select words in the text to change who reads them.</div></div>
      <div class="bd-sec"><b>Reading</b>
        <label class="fxr"><span>Moving on</span><select class="stu-sel" data-pref="pacer"><option value="auto" ${S.pacer !== "manual" ? "selected" : ""}>Automatic: follows my voice into the next sentence</option><option value="manual" ${S.pacer === "manual" ? "selected" : ""}>Manual: I press Next (good for re-reading)</option></select></label>
        <label class="fxr"><span>Following</span><select class="stu-sel" data-pref="pacerFit"><option value="steady" ${S.pacerFit !== "tight" ? "selected" : ""}>Steady: waits for clearly heard words</option><option value="tight" ${S.pacerFit === "tight" ? "selected" : ""}>Tight: keeps up through names and mumbles</option></select></label>
        <label class="fxr"><span>Proofing</span><select class="stu-sel" data-pref="proofMode">${[["off", "Off"], ["stop", "When I stop"], ["live", "Live, as I read"]].map(([v, l]) => `<option value="${v}" ${(S.proofMode || "off") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <div class="stu-note">Manual: the highlight stops at the end of each sentence, however often you re-read it. Next sentence (bottom right, or ${esc(kl("nextLine").replace("ArrowDown", "↓"))}) moves on. Tight: while you record, the highlight keeps moving at your pace when Chrome mishears a name or a mumble, and names match by how they sound; it still waits for clear words before the next sentence. Each of you has your own.</div></div>
      <div class="bd-sec"><b>Microphone</b><button class="stu-btn" data-p="mic">🎙 ${esc(B.mic.label ? B.mic.label.slice(0, 34) : "Choose microphone")}</button>
        ${B.mic.isOpen ? (inf => `<div class="stu-note">Capture: <b>${inf.mode === "direct" ? "direct" : inf.mode === "worklet" ? "audio worklet" : "fallback"}</b>${inf.rate ? " · mic at " + (inf.rate / 1000) + " kHz" : ""}${inf.rate && inf.rate !== LRAudio.RATE ? ' · <b class="warn-t">set it to 48 kHz in Audio MIDI Setup</b>' : ""} · ${inf.drops ? '<b class="warn-t">' + inf.drops + " dropout" + (inf.drops === 1 ? "" : "s") + " this session</b>" : "no dropouts"}</div>`)(B.mic.info) : ""}</div>
      <div class="bd-sec"><b>Look</b><label class="fxr"><span>Theme</span><select class="stu-sel" data-pref="theme">${window.LR_THEMES.map(([k, l]) => [k, l.split(" — ")[0]]).map(([k, l]) => `<option value="${k}" ${(S.theme || "ledger") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="fxr"><span>Reading font</span><select class="stu-sel" data-pref="readFont"><option value="sans" ${S.readFont !== "serif" ? "selected" : ""}>Sans (clean)</option><option value="serif" ${S.readFont === "serif" ? "selected" : ""}>Serif (book)</option></select></label>
        <div class="stu-note">Text size: A− / A+ in the bar above, ${esc(kl("textSmaller"))} / ${esc(kl("textBigger"))}, or ⌘ + scroll over the text.</div></div>
      <a class="stu-btn" href="#/book/${esc(B.book.id)}">Book page →</a>`;
  }
  // after a take with co-narrator lines in it: honour skips, and (if asked) clear your own track under their lines,
  // where you were silent and the mic only heard their line in your headphones
  function afterDuetTake(r) {
    if (!r || !r.drops || !r.drops.length) return;
    const tr = r.track;
    for (const sk of (r.skips || []).slice().sort((a, b) => b.at - a.at)) {
      T().insertGapExcept(B.audio, sk.at, sk.need, sk.ti);
      for (const d of r.drops) { if (d.t >= sk.at - 1e-3) d.t += sk.need; if (d.speak != null && d.speak >= sk.at - 1e-3) d.speak += sk.need; }
    }
    if ((Store.settings.duet || {}).clean === false) return;
    for (const d of r.drops) {
      const a = d.t + 0.05, b = Math.min(d.t + d.dur, d.speak != null ? d.speak - 0.12 : d.t + d.dur) - 0.05;
      if (b - a > 0.2) T().clear(B.audio, [tr], a, b);
    }
  }
  // pickups changed in the shared folder: new asks for me, or replies for my asks
  document.addEventListener("lr-external", e => {
    if (!B || !/^#\/booth\//.test(location.hash) || !(e.detail || []).includes("pickups")) return;
    const n = pkForMe().filter(q => !Store.pickupReply(B.book, q)).length;
    if (n && n !== B.pkSeen) toast("🔁 " + n + " pickup" + (n === 1 ? "" : "s") + " waiting for you in this book: Tools ▸ Pickups.");
    B.pkSeen = n; applyPickups(true).catch(() => {}); renderSide();
  });
  // someone else sat down at this computer: their hotkeys, sizes and look come with them
  document.addEventListener("lr-me", async e => {
    if (B) B.assembling = false;
    KEYS = null;
    if (!B || !/^#\/booth\//.test(location.hash)) return;
    B.laneH = num0(Store.lsGet("lr-laneh"), 72); B.prerollSec = num0(Store.lsGet("lr-preroll"), 3); B.follow = Store.lsGet("lr-follow") !== "0";
    let fp = {}; try { fp = JSON.parse(Store.lsGet("lr-fxp") || "{}") || {}; } catch (er) {}
    for (const k in LRFx.KINDS) B.fxp[k] = Object.assign({}, LRFx.KINDS[k].def, fp[k] || {});
    if (B.view) B.view.pps = num0(Store.lsGet("lr-pps"), 40);
    B.col = null; applyReadFont(); await switchReader(e.detail.to);
  });
  async function switchReader(name) { if (!B) return; await flushSession(); if (!B) return; B.session = null; B.readingAs = name; B.pkTold = false; let ss = []; try { ss = await Store.sessions(name, 2); } catch (er) {} if (!B) return; B.sessions = ss; openChapter(B.ci); }

  function altsHtml() { return ""; }
  function swapAlt(id) {
    const al = (B.audio.alts || []).find(x => x.id === id); if (!al || B.rec) return;
    pushUndo();
    const cur = T().extract(B.audio, al.track, al.a, al.a + al.len);
    T().clear(B.audio, [al.track], al.a, al.a + al.len);
    al.clips.forEach(k => B.audio.tracks[al.track].clips.push(Object.assign({}, k, { at: al.a + k.at })));
    B.audio.tracks[al.track].clips.sort((a, b) => a.at - b.at); al.clips = cur;
    B.sel = { a: al.a, b: al.a + al.len }; B.playhead = al.a; B.track = al.track;
    Store.saveBook(B.book); loadPeaks(); renderEditBar(); renderTransport(); renderSide();
    notice("🔁 Swapped the take at " + clock(al.a) + ". Swap again to go back.");
  }

  // ---------------- manuscript ----------------
  function renderManuscript() {
    const ms = $("#ms"); if (!ms) return;
    const c = B.chap;
    if (B.edit) {
      ms.innerHTML = c.paras.map((p, pi) => p === Prep.SCENE_MARK ? `<div class="brk">⁂</div>` :
        `<p data-p="${pi}">${Prep.paraRuns(p).map(([t, part], ri) => `<span class="run pt-${part.replace(/[^a-z]/g, "")} ${Prep.readerOf(part, c, B.book) && Prep.readerOf(part, c, B.book) !== B.readingAs ? "other" : ""}" contenteditable="true" data-ri="${ri}">${esc(t)}</span>`).join("")}</p>`).join("");
      $$(".run", ms).forEach(el => el.onblur = () => {
        const pi = +el.parentNode.dataset.p, ri = +el.dataset.ri, p = c.paras[pi], txt = el.textContent;
        if (typeof p === "string") c.paras[pi] = txt; else p.r[ri][0] = txt;
        c.words = Prep.countWords(c.paras.map(Prep.paraText).join(" "));
        B.toks = Prep.tokens(c); B.mine = B.toks.map(t => isMine(t, c)); const pos = B.f.pos; B.f = Prep.makeFollower(B.toks, B.mine, pos); B.f.setManual(pacerManual()); B.f.setTight(pacerTight());
        Store.saveBook(B.book); bookCounts(); renderStats();
      });
      return;
    }
    let html = "";
    cuesNow();
    const tagAt = {}; if (cueTags()) for (const q of B.cues) if (!tagAt[q.a]) tagAt[q.a] = q;
    const tagHtml = q => `<span class="cue-tag" data-cuewho="${esc(q.who)}" title="${esc(q.who)}${q.tone ? " · " + esc(q.tone) : ""}${q.fx ? " · FX: " + esc(q.fx) : ""} — open the Character guide"><b>${esc(q.who)}</b>${q.tone ? " · " + esc(q.tone) : ""}${q.fx ? ` · <i>FX</i>` : ""}</span>`;
    const cueFrom = new Set();
    for (let i = 1; i < B.toks.length; i++) if (B.mine[i] && !B.mine[i - 1]) { let j = i - 1; while (j >= 0 && !B.mine[j] && B.toks[j].p === B.toks[i - 1].p) { cueFrom.add(j); j--; } }
    const tokenByPara = {}; B.toks.forEach((t, i) => (tokenByPara[t.p] = tokenByPara[t.p] || []).push(i));
    c.paras.forEach((p, pi) => {
      if (p === Prep.SCENE_MARK) { html += `<div class="brk">⁂</div>`; return; }
      const ids = tokenByPara[pi] || [];
      html += `<p>` + ids.map(i => (tagAt[i] ? tagHtml(tagAt[i]) : "") + `<span class="${B.mine[i] ? "w mine" : cueFrom.has(i) ? "w cue" : "w other"}${i < B.f.pos && B.mine[i] ? " read" : ""}" data-i="${i}">${esc(B.toks[i].w)}</span>`).join(" ") + `</p>`;
    });
    ms.innerHTML = html;
    ms.onclick = e => { const tg = e.target.closest(".cue-tag"); if (tg) { charAddOrOpen(tg.dataset.cuewho); return; } const w = e.target.closest(".w"), sel = window.getSelection(); if (!w || (sel && !sel.isCollapsed)) return; clickWord(+w.dataset.i); };
    markPos(true); applyProofMarks();
  }
  // ---------------- character-script cues ----------------
  const cueTags = () => Store.settings.cueTags !== false, cueWinOn = () => Store.settings.cueWin !== false, cueMini = () => Store.settings.cueMini === true;
  function cuesNow() {
    if (!LRCues.has(B.book)) { B.cues = []; B.cuesFor = null; return B.cues; }
    if (B.cuesFor !== B.toks) { B.cues = LRCues.forChapter(B.book, B.chap, B.toks); B.cuesFor = B.toks; }
    return B.cues;
  }
  function renderCueWin() {
    const el = $("#cue-win"); if (!el) return;
    const list = cuesNow();
    if (!LRCues.has(B.book) || B.edit) { el.className = "hidden"; el.innerHTML = ""; return; }
    const toggles = `<span class="cue-tg">${cueWinOn() ? `<button class="stu-btn" data-cuet="mini" title="${cueMini() ? "Open the cue window" : "Shrink the cue window to one line"}">${cueMini() ? "▾" : "▴"}</button>` : ""}<button class="stu-btn ${cueTags() ? "on" : ""}" data-cuet="tags" title="Show who speaks above each line">🏷 Tags</button><button class="stu-btn ${cueWinOn() ? "on" : ""}" data-cuet="win" title="The cue window">🎭 Cues</button></span>`;
    if (!cueWinOn() || !list.length) { el.className = "cue-win slim"; el.innerHTML = toggles + (list.length ? "" : `<span class="small muted">No cued lines in this chapter.</span>`); bindCueWin(el); return; }
    // the next cued line I read (or any, if none are mine): the one under the reading position, else the next one
    const pos = B.f.pos, pool = list.filter(q => B.mine[q.a]);
    if (!pool.length) { el.className = "cue-win slim"; el.innerHTML = toggles + `<span class="small muted">None of your lines here are cued (the tags still show who's who).</span>`; bindCueWin(el); return; }
    const q = pool.find(x => x.b >= pos) || null;
    const lineText = x => B.toks.slice(x.a, Math.min(x.b + 1, x.a + 14)).map(t => t.w).join(" ") + (x.b - x.a >= 14 ? " …" : "");
    const after = q ? pool[pool.indexOf(q) + 1] : null;
    if (cueMini()) {
      el.className = "cue-win slim";
      el.innerHTML = toggles + (q ? `<span class="cue-mini"><button class="cue-who" data-cuewho="${esc(q.who)}" title="Open ${esc(q.who)}'s Character guide">${esc(q.who)}</button>${q.tone ? ` <span class="cue-tone">(${esc(q.tone)})</span>` : ""}${q.fx ? ` <span class="cue-fx">FX</span>` : ""}</span>` : `<span class="small muted">No more cued lines in this chapter.</span>`);
      bindCueWin(el); return;
    }
    el.className = "cue-win";
    el.innerHTML = toggles + (q ? `
      ${q.prev ? `<div class="cue-prev">${q.prev.who ? `<b>${esc(q.prev.who)}:</b> ` : "<b>Answering:</b> "}${esc(q.prev.text.length > 140 ? q.prev.text.slice(0, 140) + "…" : q.prev.text)}</div>` : ""}
      <div class="cue-now"><button class="cue-who" data-cuewho="${esc(q.who)}" title="Open ${esc(q.who)}'s Character guide">${esc(q.who)}</button>${q.tone ? `<span class="cue-tone">(${esc(q.tone)})</span>` : ""}${q.fx ? `<span class="cue-fx">FX: ${esc(q.fx)}</span>` : ""}<span class="cue-line">${esc(lineText(q))}</span></div>
      ${q.beat ? `<div class="cue-beat small muted">beat: ${esc(q.beat.length > 160 ? q.beat.slice(0, 160) + "…" : q.beat)}</div>` : ""}
      ${after ? `<div class="cue-next small muted">then <b>${esc(after.who)}</b>${after.tone ? " (" + esc(after.tone) + ")" : ""}</div>` : ""}` : `<span class="small muted">No more cued lines in this chapter.</span>`);
    bindCueWin(el);
  }
  function bindCueWin(el) {
    el.onclick = e => {
      const w = e.target.closest("[data-cuewho]"); if (w) { charAddOrOpen(w.dataset.cuewho); return; }
      const t = e.target.closest("[data-cuet]"); if (!t) return;
      if (t.dataset.cuet === "mini") { Store.settings.cueMini = !cueMini(); Store.saveSettings(); renderCueWin(); return; }
      const k = t.dataset.cuet === "tags" ? "cueTags" : "cueWin"; Store.settings[k] = !(Store.settings[k] !== false); Store.saveSettings();
      if (k === "cueTags") renderManuscript(); else renderCueWin();
    };
  }
  function markPos(scroll) {
    if (B && B.holdScroll) scroll = false;
    renderPacer(); renderCueWin(); if (!B.rec) applyProofMarks();
    const ms = $("#ms"); if (!ms || B.edit) return;
    // only the words that changed: your reader's words are kept in a list (made again when the page is drawn again)
    let M = B.msEls; if (!M || M.root !== ms || !M.list.length || !M.list[0].isConnected) { const list = []; $$(".w.mine", ms).forEach(e => { list.push(e); }); M = B.msEls = { root: ms, list, at: -1, cur: null }; }
    const pos = B.f.pos;
    if (M.at < 0) M.list.forEach(e => e.classList.toggle("read", +e.dataset.i < pos));
    else { const lo = Math.min(M.at, pos), hi = Math.max(M.at, pos); for (const e of M.list) { const i = +e.dataset.i; if (i >= hi) break; if (i >= lo) e.classList.toggle("read", i < pos); } }
    M.at = pos;
    $$(".w.cur", ms).forEach(e => e.classList.remove("cur"));
    const cur = ms.querySelector(`.w[data-i="${pos}"]`); M.cur = cur;
    if (cur) { cur.classList.add("cur"); if (scroll) { const wrap = $("#ms-wrap"), r = cur.getBoundingClientRect(), wr = wrap.getBoundingClientRect(), now = Date.now();
      // one smooth scroll at a time: a new one only once the last has had time to finish, unless the word is off the page
      const out = r.top < wr.top || r.bottom > wr.bottom;
      if ((r.top < wr.top + wr.height * 0.15 || r.top > wr.top + wr.height * 0.6) && (out || now - (B.scrollT || 0) > 450)) { B.scrollT = now; wrap.scrollTo({ top: wrap.scrollTop + r.top - wr.top - wr.height * 0.33, behavior: "smooth" }); } } }
  }

  // ---------------- dock: transport, clocks, level, flags; track heads & lanes ----------------
  function renderTransport() {
    const tp = $("#bd-main"); if (!tp) return;
    const rec = B.rec, playing = B.player.playing, L = len(), has = L > 0;
    const head = B.playhead != null ? B.playhead : L, flags = B.audio.markers.length;
    const bt = (a, label, o) => { o = o || {}; return `<button class="stu-btn ${o.cls || ""}" data-b="${a}" title="${esc(o.tip || "")}" ${o.dis ? "disabled" : ""}>${label}</button>`; };
    const G = (cls, inner) => `<div class="bd-grp ${cls || ""}">${inner}</div>`;
    const cs = clockState();
    tp.innerHTML = `<div class="bd-row bd-r1">` +
      G("bd-transport", bt("rec", rec ? (rec.paused ? ICON.play + " Resume" : ICON.pause + " Pause") : ICON.rec + " Record" + (B.track > 0 ? " T" + (B.track + 1) : ""), { cls: "bd-rec" + (rec && !rec.paused ? " live" : ""), tip: "Record · pause / resume (" + kl("rec") + ")", dis: playing }) +
        bt("stop", ICON.stop + " Stop", { tip: "Stop (" + kl("stop") + ")", dis: !rec && !playing }) +
        bt("play", playing ? ICON.stop + " Playing" : ICON.play + " Play", { tip: "Play / stop (" + kl("play") + ")", dis: rec || !has }) +
        bt("punch", ICON.punch + " Punch " + clock(head), { cls: "bd-punch", tip: "Punch in at the playhead (" + kl("punch") + ")", dis: rec || !has }) +
        bt("flub", "↺ Flub", { tip: "Back to the sentence start, pre-roll, record (" + kl("flub") + ")", dis: !has && !rec })) +
      G("", bt("marker", ICON.flag + " Marker", { tip: "Flub marker (" + kl("marker") + ")" }) + bt("custom", ICON.pin + " Custom", { tip: "Named marker (" + kl("custom") + ") — goes into your WAV export" }) + bt("click", ICON.users + " Click", { tip: "Collaborate: drop their next line in now (" + kl("click") + "). Auto-place usually does it for you." })) +
      `<div class="bd-lcd bd-booth ${cs.on ? "" : "paused"}" data-b="clock" role="button" tabindex="0" title="Booth time on this chapter: starts the first time you press Record on it and stops when you mark the chapter complete. It keeps running when you press Stop (playing back, punching in) and pauses after ${IDLE_MIN} idle minutes. Click to ${cs.label === "booth" ? "pause" : "start"} the clock."><span class="bd-time" id="bd-booth">${clock(prog().boothSec)}</span><span class="bd-bl" id="bd-bl">${cs.label}</span></div>` +
      `<div class="bd-lcd" title="Finished time of this chapter (what you've recorded; the take in progress while recording)"><i class="bd-recdot ${rec && !rec.paused ? "on" : ""}"></i><span class="bd-bl">FH</span><span class="bd-time" id="bd-time">${clock(L)}</span><span class="stu-bar"><i id="bd-lvl"></i></span></div>` +
      `<div class="bd-lcd bd-lm" title="Raw-audio level check. Speak at narration volume: aim for the green band (peaks between −12 and −6 dB)."><button class="stu-btn ${B.lmOn ? "stu-rec" : ""}" data-b="level" ${rec ? "disabled" : ""}>🎚 ${B.lmOn ? "Level on" : "Level"}</button><span class="lm-track"><i class="lm-fill" id="lm-fill"></i><b class="lm-band"></b></span><span class="stu-chip" id="lm-msg">${B.lmOn || rec ? "Say a line…" : "Meter off"}</span></div>` +
      (B.sel ? `<span class="bd-selchip">Selected ${clock(B.sel.b - B.sel.a)}</span>` : "") +
      `<label class="bd-link" title="Start and stop follow-along together with recording"><input type="checkbox" data-b="link" ${B.follow ? "checked" : ""}> with listening</label>` +
      `<div class="bd-right">` + G("", bt("home", ICON.home, { tip: "Playhead to start (Home)", dis: rec }) + bt("end", ICON.end, { tip: "Playhead to end (End)", dis: rec })) +
        G("", bt("undo", ICON.undo, { tip: "Undo (⌘Z)", dis: rec || !B.undo.length }) + bt("redo", ICON.redo, { tip: "Redo (⌘⇧Z)", dis: rec || !B.redo.length }) + bt("split", ICON.split + " Split", { tip: "Split the take at the playhead (B)", dis: rec || !has })) +
        G("", bt("zoomOut", "−", { tip: "Zoom out (−, or ⌘-scroll)" }) + bt("zoomIn", "+", { tip: "Zoom in (=, or ⌘-scroll)" }) + bt("fit", "⤢ Fit", { tip: "See the whole chapter" })) +
        G("", bt("prevFlag", ICON.chevL, { tip: "Previous flag (,)", dis: rec || !flags }) + `<button class="stu-btn" data-b="flags" title="See every flag in this chapter">${ICON.flag} ${flags} flag${flags === 1 ? "" : "s"}</button>` + bt("nextFlag", ICON.chevR, { tip: "Next flag (.)", dis: rec || !flags })) +
      `</div></div>`;
    tp.onclick = dockClick;
    tp.onchange = e => { if (e.target.dataset.b === "link") { B.follow = e.target.checked; Store.lsSet("lr-follow", B.follow ? "1" : "0"); if (!B.follow) stopListening(); else if (B.rec) startListening(); } e.target.blur(); };
    renderHeads();
    const cv = $("#wave"); if (cv) { cv.style.height = (RULER + lanesH()) + "px"; bindWave(cv); }
    document.body.classList.toggle("booth-recording", !!rec);
    if ($("#booth-editbar")) requestAnimationFrame(layout);
    drawWave();
  }
  function renderHeads() {
    const hd = $("#booth-heads"); if (!hd) return;
    const ts = trackSet(), rec = B.rec;
    hd.style.paddingTop = (B.audio.tracks.length > 3 ? 0 : RULER) + "px";
    const many = B.audio.tracks.length > 3;
    hd.innerHTML = (many ? `<div class="th-all" style="height:${RULER}px"><button data-tca="1" title="Collapse every track to a thin strip">⊟ All</button><button data-tca="0" title="Open every track">⊞ All</button></div>` : "") + B.audio.tracks.map((tr, i) => {
      const s = ts[i] || {}, on = i === B.track, grpStart = s.group && (i === 0 || (ts[i - 1] || {}).group !== s.group);
      if (s.collapsed) return `<div class="trk-head thin ${on ? "sel" : ""} ${s.mute ? "dim" : ""}" data-t="${i}" style="height:${COLLAPSED_H - 2}px"><button class="th-tog" data-tc="${i}" title="Open">▸</button><span>${esc(s.name || "Track " + (i + 1))}</span>${(s.armed || []).length ? "<i>FX</i>" : ""}</div>`;
      return `<div class="trk-head ${on ? "sel" : ""} ${s.mute ? "dim" : ""} ${grpStart ? "grp" : ""}" data-t="${i}" style="height:${B.laneH - 2}px">${grpStart ? `<button class="th-grp" data-tg="${esc(s.group)}" title="Collapse all of ${esc(s.group)}'s tracks">▾ ${esc(s.group)}</button>` : ""}
        <div class="th-r1"><button class="th-tog" data-tc="${i}" title="Collapse to a thin strip">▾</button><b>${i + 1}</b><input class="th-name" data-tn="${i}" value="${esc(s.name ? nm(s.name) : "Track " + (i + 1))}" ${rec ? "disabled" : ""}><button class="th-fx ${(s.armed || []).length || LRFx.chainActive(LRFx.chainOf(s)) ? "on" : ""}" data-tf="${i}" title="Effects on this track${(s.armed || []).length ? ": " + esc(s.armed.map(e => LRFx.KINDS[e.k].name).join(", ")) + " armed" : ""}">FX</button>${B.audio.tracks.length > 1 ? `<button data-tx="${i}" title="Remove this track from every chapter" ${rec ? "disabled" : ""}>✕</button>` : ""}</div>
        ${B.laneH >= 46 ? `<div class="th-r2"><button class="${s.mute ? "m-on" : ""}" data-tm="${i}" title="Mute">M</button><button class="${s.solo ? "s-on" : ""}" data-ts="${i}" title="Solo">S</button><input type="range" class="th-vol" min="-24" max="12" step="0.5" value="${s.vol || 0}" data-tv="${i}" title="Volume ${(s.vol || 0) > 0 ? "+" : ""}${s.vol || 0} dB"></div>` : ""}
        ${B.laneH >= 60 ? `<div class="th-sub">${rec && rec.track === i ? (rec.paused ? "paused" : "● recording") : clock(T().trackLen(tr))}</div>` : ""}</div>`;
    }).join("");
    hd.onclick = e => {
      const t = e.target, ts2 = trackSet();
      if (t.dataset.tc != null) { const s = ts2[+t.dataset.tc] = ts2[+t.dataset.tc] || {}; s.collapsed = !s.collapsed; saveTracks(); return; }
      if (t.dataset.tg != null) { ts2.forEach(s => { if (s && s.group === t.dataset.tg) s.collapsed = true; }); saveTracks(); return; }
      if (t.dataset.tca != null) { B.audio.tracks.forEach((_, i) => { const s = ts2[i] = ts2[i] || {}; s.collapsed = t.dataset.tca === "1"; }); saveTracks(); return; }
      if (t.dataset.tm != null) { const s = ts2[+t.dataset.tm]; s.mute = !s.mute; saveTracks(); return; }
      if (t.dataset.ts != null) { const s = ts2[+t.dataset.ts]; s.solo = !s.solo; saveTracks(); return; }
      if (t.dataset.tx != null) { removeTrack(+t.dataset.tx); return; }
      if (t.dataset.tf != null) { B.side = "tools"; B.tab = "fx"; B.fxTrack = +t.dataset.tf; renderSide(); return; }
      const h = t.closest("[data-t]"); if (h && !B.rec && t.tagName !== "INPUT") { B.track = +h.dataset.t; renderEditBar(); renderTransport(); }
    };
    hd.oninput = e => { const t = e.target; if (t.dataset.tv != null) { trackSet()[+t.dataset.tv].vol = +t.value; t.title = "Volume " + t.value + " dB"; Store.saveBook(B.book); } };
    hd.onchange = e => { const t = e.target; if (t.dataset.tn != null) { trackSet()[+t.dataset.tn].name = t.value.trim() || "Track " + (+t.dataset.tn + 1); Store.saveBook(B.book); t.blur(); } };
  }
  function saveTracks() { Store.saveBook(B.book); renderTransport(); }
  function dockClick(e) {
    const b = e.target.closest("[data-b]"); if (!b || b.disabled || b.tagName === "INPUT" || b.tagName === "LABEL") return;
    if (b.blur) b.blur();
    const a = b.dataset.b;
    ({ rec: () => recordToggle(), stop: () => B.rec ? stopRecording() : (B.player.stop(), renderTransport()), play: () => togglePlay(), flub,
      punch: () => punchAt(B.playhead != null ? B.playhead : len()), marker: () => addMarker(), custom: customMarker,
      clock: clockClick, level: levelToggle, split: splitHere, click: () => act("click"), zoomOut: () => setZoom(1 / 1.5), zoomIn: () => setZoom(1.5), fit: fitZoom,
      home: () => seek(0), end: () => seek(len()), undo, redo, prevFlag: () => jumpFlag(-1), nextFlag: () => jumpFlag(1), flags: flagList }[a] || (() => {}))();
  }
  async function levelToggle() {
    if (B.lmOn) { B.lmOn = false; renderTransport(); return; }
    if (!(await ensureMic())) return; B.lmOn = true; B.mic.peakHold = -90; B.lmT = Date.now(); renderTransport();
    const loop = () => { if (!B || !B.lmOn) return; meters(); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  }
  function customMarker() { const note = prompt("Name this marker (it goes into your WAV export):", ""); if (note == null) return; addMarker(note.trim() || "Marker"); }
  function jumpFlag(dir) {
    const ms = B.audio.markers; if (!ms.length) return;
    const now = B.playhead != null ? B.playhead : len();
    const m = dir > 0 ? ms.find(x => x.t > now + 1.05) || ms[0] : [...ms].reverse().find(x => x.t < now + 0.95) || ms[ms.length - 1];
    seek(Math.max(0, m.t - 1));
  }
  function flagList() {
    const ov = document.createElement("div"); ov.className = "overlay";
    const draw = () => ov.innerHTML = `<div class="card reader" style="max-width:620px"><h2>${ICON.flag} Flags in ${esc(B.chap.title)}</h2>
      ${B.audio.markers.length ? `<table class="ch">${B.audio.markers.map((m, i) => `<tr><td style="width:70px"><b>${clock(m.t)}</b></td><td>${m.note ? "<b>" + esc(m.note) + "</b> · " : ""}<span class="muted">“…${esc(m.ctx || "")}…”</span></td>
        <td style="white-space:nowrap"><button class="btn small" data-go="${i}">Go</button><button class="btn small quiet" data-del="${i}">✕</button></td></tr>`).join("")}</table>` : `<p class="muted">No flags yet. Press M while recording to drop one.</p>`}
      <div class="row">${B.audio.markers.some(isFlag) ? `<button class="btn quiet" data-clearall title="Remove every flag (✂ cut marks and partner slots stay)">Clear all flags</button>` : ""}<div class="spacer"></div><button class="btn primary" data-x>Close</button></div></div>`;
    draw(); document.body.appendChild(ov);
    ov.onclick = e => {
      const g = e.target.closest("[data-go]"), d = e.target.closest("[data-del]");
      if (e.target.closest("[data-x]") || e.target === ov) { ov.remove(); renderTransport(); return; }
      if (g) { const t = B.audio.markers[+g.dataset.go].t; ov.remove(); seek(Math.max(0, t - 1)); }
      if (d) { pushUndo(); B.audio.markers.splice(+d.dataset.del, 1); Store.saveBook(B.book); draw(); }
      if (e.target.closest("[data-clearall]")) { clearFlags(); draw(); }
    };
  }

  // ---------------- stats bar ----------------
  function renderStats() {
    const el = $("#stats-bar"); if (!el) return;
    const st = statsNow(), c = B.counts[B.ci] || { mine: 0, done: 0 };
    const bkLeft = Math.max(0, B.bookMine - B.bookDone), chLeft = Math.max(0, c.mine - c.done), pace = st.pace;
    const item = (l, v, t) => `<div class="sb-item" title="${esc(t || "")}"><span>${l}</span><b>${v}</b></div>`;
    el.innerHTML = `<div class="sb-grp">${item("My Progress", B.bookMine ? Math.floor(100 * B.bookDone / B.bookMine) + "%" : "—", "Your recorded words on this title: " + num(B.bookDone) + " of your " + num(B.bookMine))}${item("Remaining", num(bkLeft), "Your words left in this book · " + num(chLeft) + " in this chapter")}${item("Pace", pace ? num(pace) : "—", st.paceSrc)}${item("Time Left", pace ? hm(bkLeft / pace * 3600) : "—", "Booth time to finish your part at this pace")}</div>
      <div class="sb-grp">${item("Earned", money(st.earnedToday), "Earned on this title today")}${item("Est. Value", money(st.bookValue), "Your share of this book")}${item("Next Goal", st.milestone ? num(st.milestone.left) : "—", st.milestone ? "Words to " + st.milestone.pct + "% of your part" : "")}</div>
      <div class="sb-grp sb-small">${item("This Chapter Time", hm(prog().boothSec))}${item("This Book Time", hm(st.bookSec))}${item("Booth Today", hm(st.boothToday), "On this title today")}${item("Words Today", num(st.wordsToday), "Your words on this title today")}${item("Pages Today", (st.wordsToday / (Store.settings.wordsPerPage || 300)).toFixed(1), "On this title today, at " + num(Store.settings.wordsPerPage || 300) + " words a page (Settings ▸ Books & money ▸ Estimates)")}${item("FH Today", (st.wordsToday / st.wpfh).toFixed(2), "Finished hours from your words today on this title, at " + num(Math.round(st.wpfh)) + " finished words an hour")}${item("Book FH", st.bookFH.toFixed(1), "The whole title's finished length, everyone's words, at " + num(Math.round(st.wpfh)) + " finished words an hour")}${item("My FH", (B.bookMine / st.wpfh).toFixed(1), "Your part's finished length")}</div>
      <span style="flex:1"></span><span class="sb-as">${assembled() ? `🧩 Built from everyone's shared takes` : B.assembling ? `🧩 Assembling on <b>${esc(B.readingAs)}</b>'s narration` : `Reading as <b>${esc(B.readingAs)}</b>`}</span>`;
  }
  function statsNow() {
    const today = Prep.ymd(new Date()), S = Store.settings;
    const past = B.sessions.filter(s => !B.session || s.id !== B.session.id);
    const todays = past.filter(s => s.date === today && s.titleId === B.book.id), cur = B.session || { words: 0, boothSec: 0, value: 0 };   // today, on this title (the whole day is on the Dashboard)
    const wordsToday = todays.reduce((a, s) => a + (s.words || 0), 0) + cur.words;
    const boothToday = todays.reduce((a, s) => a + (s.boothSec || 0), 0) + cur.boothSec;
    const earnedToday = todays.reduce((a, s) => a + (s.value || 0), 0) + (cur.value || 0);
    // pace, like Finished Hour: real words over real booth time of the chapters you've completed; else recent sessions; else your setting
    let cw = 0, cs = 0, bookSec = 0;
    B.book.chapters.forEach((c, i) => { const p = progOf(c, B.readingAs); bookSec += p.boothSec || 0; if (c.included && p.done && p.boothSec > 60) { cw += (B.counts[i] || {}).mine || 0; cs += p.boothSec; } });
    const since = Prep.ymd(new Date(Date.now() - 30 * 864e5));
    let w30 = cur.words, b30 = cur.boothSec; past.filter(s => s.date >= since).forEach(s => { w30 += s.words || 0; b30 += s.boothSec || 0; });
    const set = (S.narrators.find(n => n.name === B.readingAs) || {}).pace;
    let pace = null, paceSrc = "Words per booth hour";
    if (cs >= 600) { pace = cw / (cs / 3600); paceSrc += " · from your completed chapters in this book"; }
    else if (window.LRPace) { const r = LRPace.of(B.readingAs, B.book); pace = r.pace; paceSrc += " · " + LRPace.describe(B.readingAs, B.book); }
    else if (b30 >= 3 * 3600) { pace = w30 / (b30 / 3600); paceSrc += " · last 30 days"; }
    else if (set) { pace = set; paceSrc += " · from Settings until you've completed a chapter"; }
    let milestone = null;
    if (B.bookMine) { const pct = Math.min(100, (Math.floor(100 * B.bookDone / B.bookMine / 10) + 1) * 10); milestone = { pct, left: Math.ceil(B.bookMine * pct / 100) - B.bookDone }; }
    const wpfh = (window.LRPace && LRPace.wpfh()) || S.wpfh || 9300, bookFH = B.book.chapters.filter(c => c.included).reduce((a, c) => a + (c.words || 0), 0) / wpfh;
    return { wordsToday, boothToday, earnedToday, pace, paceSrc, bookValue: valueOfMyPart(), milestone, bookSec, wpfh, bookFH };
  }
  function valueOfMyPart() {
    // on the schedule: the title's net, shared by the words each of you reads
    const T = B.book.titleId && window.LL && LL.tById(B.book.titleId);
    if (T && T.kind !== "author") { const net = LL.moneyOf(T).net, tw = LL.partWords(T), me = (T.stages || []).find(s => s.type === "record" && s.owner === LL.keyOf(B.readingAs)); return net > 0 && tw ? net * ((me && me.words) || B.bookMine) / tw : 0; }
    const words = B.book.chapters.filter(c => c.included).reduce((a, c) => a + c.words, 0);
    const e = Prep.estimate(words, B.book, Store.settings);
    const readers = {}; B.book.chapters.filter(c => c.included).forEach(c => { const w = Prep.wordsByReader(c, B.book); for (const k in w) readers[k] = (readers[k] || 0) + w[k]; });
    const multi = Object.keys(readers).filter(k => k !== "?").length > 1;
    return multi ? e.gross * (B.bookMine / Math.max(1, words)) : e.mine;
  }

  // ======================= the chapter clock (Finished Hour rules) =======================
  // Starts the first time you press Record on a chapter; keeps running through Stop, playback and punches;
  // pauses after 5 idle minutes or when the window is hidden; click to pause/resume; stops when the chapter is marked complete.
  function clockState() {
    if (B.rec && !B.rec.paused) return { on: true, label: "booth" };
    if (!B.bRun[B.ci]) return { on: false, label: "not started" };
    if (B.clockPaused) return { on: false, label: "paused" };
    if (document.hidden) return { on: false, label: "paused" };
    if (!B.player.playing && Date.now() - B.lastAct > IDLE_MIN * 60000) return { on: false, label: "idle" };
    return { on: true, label: "booth" };
  }
  function clockClick() {
    if (!B.bRun[B.ci]) { B.bRun[B.ci] = true; B.clockPaused = false; }
    else B.clockPaused = !B.clockPaused;
    B.lastAct = Date.now(); renderTransport();
  }
  function ensureSession() {
    if (B.session) return;
    const now = new Date();
    B.session = { id: Prep.uid(), person: B.assembling ? (Store.me() || B.readingAs) : B.readingAs, date: Prep.ymd(now), start: now.toISOString(), end: now.toISOString(),
      titleId: B.book.id, title: B.book.title, chapters: [], words: 0, boothSec: 0, recSec: 0, value: 0 };
  }
  function tick() {
    if (!B) return;
    if (B.session && B.session.date !== Prep.ymd(new Date())) { flushSession(); B.session = null; }
    const cs = clockState();
    if (cs.on) {
      prog().boothSec = (prog().boothSec || 0) + 1;
      ensureSession(); B.session.boothSec++; if (B.rec && !B.rec.paused) B.session.recSec++;
      if (!B.session.chapters.includes(B.chap.id)) B.session.chapters.push(B.chap.id);
      if (B.session.boothSec % 30 === 0) { flushSession(); Store.saveBook(B.book); }
    }
    meters();
    const bb = $("#bd-booth"); if (bb) bb.textContent = clock(prog().boothSec);
    const bl = $("#bd-bl"); if (bl && bl.textContent !== cs.label) { bl.textContent = cs.label; const box = bl.parentNode; box.classList.toggle("paused", !cs.on); }
    const tt = $("#bd-time"); if (tt && !B.raf) tt.textContent = clock(len());
    if (cs.on && prog().boothSec % 5 === 0) renderStats();
  }
  async function flushSession() {
    if (!B || !B.session || (!B.session.boothSec && !B.session.words)) return;
    B.session.end = new Date().toISOString();
    try { await Store.saveSession(B.session.person, B.session); const i = B.sessions.findIndex(s => s.id === B.session.id); if (i >= 0) B.sessions[i] = Object.assign({}, B.session); else B.sessions.push(Object.assign({}, B.session)); }
    catch (e) { console.warn("session save", e); }
  }
  function advanced(oldPos, newPos) {
    const p = prog(); p.pos = newPos;
    if (newPos > p.readTo) {
      let n = 0; for (let i = p.readTo; i < newPos; i++) if (B.mine[i]) n++;
      p.readTo = newPos;
      if (B.book.corrections || B.assembling) n = 0;            // fixing a finished book: pickups count as booth time, not words
      if (n) {
        ensureSession();
        const perWord = B.bookMine ? valueOfMyPart() / B.bookMine : 0;
        B.session.words += n; B.session.value += n * perWord;
        if (!B.session.chapters.includes(B.chap.id)) B.session.chapters.push(B.chap.id);
        B.counts[B.ci].done = Math.min(B.counts[B.ci].mine, B.counts[B.ci].done + n); B.bookDone += n;
        if (window.LRCele && B.rec) LRCele.comboWords(n);
        const k0 = Math.floor((B.session.words - n) / 1000), k1 = Math.floor(B.session.words / 1000);
        if (k1 > k0 && window.LRCele) LRCele.celebrate({ title: num(k1 * 1000) + " WORDS", sub: pick(["this sitting. Keep the lamp lit.", "and counting.", "read aloud today, in one sitting.", "The voice holds."]), level: 1 });
        checkGoals();
      }
    }
    Store.saveBook(B.book);
    if (B.f.pos >= B.toks.length && !p.done) chapterComplete(false);
  }

  // ======================= follow-along =======================
  function startListening() {
    if (B.listening || !B.follow) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast("Follow-along needs Chrome's speech recognition — not available here."); return; }
    const r = new SR(); r.continuous = true; r.interimResults = true; r.lang = "en-US";
    const used = {};
    r.onresult = ev => {
      B.lastAct = Date.now();
      for (let k = ev.resultIndex; k < ev.results.length; k++) {
        // every word Chrome gives, as it gives it; a phrase's count is forgotten once Chrome settles it, since after a
        // restart Chrome numbers its phrases from the start again (kept, those first words were being thrown away)
        const res = ev.results[k], words = res[0].transcript.trim().split(/\s+/).filter(Boolean);
        const from = used[k] || 0;
        if (words.length > from) { heard(words.slice(from)); used[k] = words.length; }
        if (res.isFinal) delete used[k];
      }
    };
    r.onerror = e => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { B.follow = false; const cb = $('[data-b="link"]'); if (cb) cb.checked = false; toast("Chrome blocked speech recognition here, so follow-along is off. Click words to move your place."); } };
    r.onend = () => { for (const k in used) delete used[k]; if (B && B.listening) setTimeout(() => { try { B.listening && r.start(); } catch (e) {} }, 250); };
    try { r.start(); B.recog = r; B.listening = true; } catch (e) { console.warn(e); }
  }
  function heard(words) {
    const old = B.f.pos, h0 = B.f.heardTo;
    if (B.f.hear(words)) { advanced(old, B.f.pos); markPos(true); renderStats(); }
    // your pace, from what Chrome actually heard (Tight glides at it)
    const now = Date.now();
    if (B.f.heardTo > h0) {
      let n = 0; for (let i = h0; i < B.f.heardTo; i++) if (B.mine[i]) n++;
      if (B.heardT && now - B.heardT < 5000 && n) { const r = n / ((now - B.heardT) / 1000); B.wps = Math.max(1.5, Math.min(4.5, (B.wps || 2.6) * 0.8 + r * 0.2)); }
      B.heardT = now; B.moveT = now;
    }
  }
  // Tight: while you're recording and the mic hears you, the highlight moves on at your pace when the words are late,
  // within the sentence only (the follower decides how far)
  function glide() {
    if (!B || !B.rec || B.rec.paused || !B.f.tight || B.f.manual) return;
    const now = Date.now();
    if (B.mic && B.mic.isOpen && B.mic.level > -45) B.voiceT = now;
    if (now - (B.voiceT || 0) > 400 || now - (B.moveT || 0) < 1000 / (B.wps || 2.6)) return;
    if (now - (B.heardT || 0) > 1500) return;                 // Chrome has fallen behind: wait for it rather than run on
    const old = B.f.pos;
    if (B.f.glide()) { B.moveT = now; advanced(old, B.f.pos); markPos(true); }
  }
  function stopListening() { if (!B) return; B.listening = false; if (B.recog) { try { B.recog.stop(); } catch (e) {} B.recog = null; } }
  function sampleAnchor() {
    glide();
    if (!B || !B.rec || B.rec.paused) return;
    const w = B.f.tight ? B.f.heardTo : B.f.pos; if (w === B.rec.lastW) return;   // where your voice was heard, not where Tight glided
    const c = B.rec.clip, t = Math.max(B.rec.start, c.at + c.dur - SYNC_LAT);
    B.rec.anchors.push([t, w]); B.rec.lastW = w;
  }

  // ======================= recording =======================
  async function ensureStudio() {
    let st = await Store.studioStatus();
    if (st === "ready") return true;
    return new Promise(res => {
      const ov = document.createElement("div"); ov.className = "overlay";
      ov.innerHTML = `<div class="card reader"><h2>Where should recordings live?</h2><p>Choose a <b>Studio folder</b> on this computer for your audio. Keep it <b>outside</b> Google Drive or Dropbox: recordings are big, and they stay on this machine. Each book gets its own folder inside.</p>
        <div class="row"><div class="spacer"></div><button class="btn quiet" data-x>Not now</button><button class="btn primary" id="pickst">${st === "needs-permission" ? "Reopen my Studio folder" : "Choose Studio folder"}</button></div></div>`;
      document.body.appendChild(ov);
      $("[data-x]", ov).onclick = () => { ov.remove(); res(false); };
      $("#pickst", ov).onclick = async () => { try { if (st === "needs-permission") await Store.reopenStudio(); else await Store.pickStudio(); ov.remove(); res(true); } catch (e) { if (e.name !== "AbortError") toast(e.message); } };
    });
  }
  async function ensureMic() {
    if (B.mic.isOpen) return true;
    try {
      await B.mic.open(localStorage.getItem("lr-mic") || undefined);
      const inf = B.mic.info;
      if (inf.rate && inf.rate !== LRAudio.RATE && !B.rateWarned) { B.rateWarned = true; toast("🎤 Your microphone is running at " + (inf.rate / 1000) + " kHz. For the cleanest takes, " + LRPlat.rateHelp() + "."); }
      return true;
    }
    catch (e) { toast("Couldn't open the microphone: " + e.message); return false; }
  }
  async function chooseMic() {
    await ensureMic();
    const list = await LRAudio.Mic.devices();
    const ov = document.createElement("div"); ov.className = "overlay";
    ov.innerHTML = `<div class="card reader"><h2>Microphone</h2><label>Input<select id="micsel">${list.map(d => `<option value="${esc(d.deviceId)}" ${d.deviceId === B.mic.deviceId ? "selected" : ""}>${esc(d.label || "Microphone")}</option>`).join("")}</select></label>
      <p class="small muted">Recording is 48 kHz, 24-bit, with Chrome's call processing (echo cancelling, noise suppression, auto gain) switched off, so you get the raw signal.</p>
      <div class="row"><div class="spacer"></div><button class="btn primary" data-x>Done</button></div></div>`;
    document.body.appendChild(ov);
    $("#micsel", ov).onchange = async e => { localStorage.setItem("lr-mic", e.target.value); B.mic.close(); await B.mic.open(e.target.value); renderSide(); };
    $("[data-x]", ov).onclick = () => ov.remove();
  }

  // R always carries on from the end of the last clip in the chapter, whichever track that clip is on, and records onto
  // the selected track. (Shift+R is the punch: it records from the playhead.) ⌥1–6 is R onto that track.
  function nextRecStart0() { return len(); }
  async function recordToggle(onTrack) {
    if (B.rec && onTrack == null) { B.rec.paused = !B.rec.paused; if (!B.rec.paused) B.rec.lastW = null; renderTransport(); return; }
    if (B.player.playing) B.player.stop();
    if (onTrack != null) B.track = onTrack;
    return startRecording(len(), false);
  }
  async function punchAt(t) {
    if (B.rec) await stopRecording();
    t = Math.max(0, Math.min(len(), t));
    const w = T().wordAt(B.audio, t); if (w != null) { B.f.set(w); prog().pos = B.f.pos; markPos(true); }
    return startRecording(t, true);
  }
  // ⌥R: a missed line. Room opens at the playhead, you read, and on Stop the chapter closes up to fit: everything after
  // (every track, markers, word timing) moves along by exactly the length of the new read. Put the playhead in a pause.
  // where the manuscript starts for ⌥R: the line you clicked (since you last recorded); otherwise the words skipped right
  // at the playhead (follow-along timed the words either side of it, close together in time but far apart in the text);
  // otherwise the word at the playhead, as a punch does
  function insertWord(t) {
    const pk = B.picked; if (pk && pk.ci === B.ci && Date.now() - pk.at < 30 * 60000) return pk.i;
    const an = B.audio.anchors || []; let a = null, b = null;
    for (const p of an) { if (p[0] <= t) a = p; else { b = p; break; } }
    if (a && b && b[1] - a[1] > 4 && (b[1] - a[1]) / Math.max(0.2, b[0] - a[0]) > 6) return a[1] + 1;
    return T().wordAt(B.audio, t);
  }
  async function insertAt(t) {
    if (B.rec) await stopRecording();
    if (!T().hasAudio(B.audio)) return recordToggle();
    t = Math.max(0, Math.min(len(), t));
    const w = insertWord(t); if (w != null) { B.f.set(w); prog().pos = B.f.pos; markPos(true); }
    B.picked = null;
    const pre = snap();
    if (t < len() - 0.01) { T().insertGap(B.audio, t, 900); B.pendingGap = t + 900; }
    B.pendingMatch = false;
    return startRecording(t, true, pre);
  }
  async function startRecording(at, punched, preSnap) {
    if (B.edit) { B.edit = false; renderManuscript(); renderEditBar(); }
    if (!(await ensureStudio())) return;
    if (!(await ensureMic())) return;
    B.bRun[B.ci] = true; B.clockPaused = false; B.lastAct = Date.now();      // Finished Hour: the clock starts the first time you record on a chapter
    if (preSnap) { B.undo.push(preSnap); B.redo = []; } else pushUndo();
    B.player.stop(); B.sel = null;
    const d = await dir();
    if (punched && B.prerollSec > 0 && at > 0.2 && T().hasAudio(B.audio)) {
      setHint("Pre-roll…");
      await B.player.play(LRAudio.mixer(d, B.audio, trackSet()), Math.max(0, at - B.prerollSec), at);
    }
    const name = "take-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + "-" + Math.random().toString(36).slice(2, 5) + ".wav";
    const writer = await LRAudio.WavWriter.create(d, name, LRAudio.RATE);
    const clip = { file: name, off: 0, dur: 0, at };
    B.audio.tracks[B.track].clips.push(clip);
    delete B.audio.pad;
    const cutsBefore = new Set(B.audio.markers.filter(m => m.cut).map(m => m.id));   // ✂ marks under a re-read go with the old take
    B.rec = { gapEnd: B.pendingGap != null ? B.pendingGap : null, match: !!B.pendingMatch, pickup: B.pendingPickup || null, writer, clip, file: name, paused: false, dir: d, lastW: null, start: at, cutsBefore, track: B.track, punch: !!punched || B.track > 0, anchors: [], clipFlags: 0, lastClipT: -9, pos0: B.f.pos, handled: new Set(), loud: 0, coUntil: 0 };
    B.peaks[name] = { mm: writer.mm };
    B.pendingGap = null; B.pendingMatch = false; B.pendingPickup = null;
    if (proofMode() === "live") B.rec.pf = { buf: [], n: 0, a: at };
    B.mic.onFrames = f => {
      const r = B && B.rec; if (!(r && r.writer === writer && !r.paused)) return;
      if (r.pf) { r.pf.buf.push(f.slice()); r.pf.n += f.length; if (r.pf.n >= PROOF_EVERY * LRAudio.RATE) proofLive(r, false); }
      let hot = 0; for (let i = 0; i < f.length; i++) if (f[i] >= 0.999 || f[i] <= -0.999) hot++;
      writer.push(f); r.clip.dur = writer.duration - r.clip.off;
      let pk = 0; for (let i = 0; i < f.length; i += 4) { const a = f[i] < 0 ? -f[i] : f[i]; if (a > pk) pk = a; } if (pk > 0.012) { r.loud = r.clip.at + r.clip.dur; if (r.drops) for (const dp of r.drops) if (dp.speak == null && r.loud > dp.t + 0.15) dp.speak = r.loud - 0.04; }
      // reading on while their line plays (not waiting for it): they keep their space and you carry on after it
      const cd = r.coNow; if (cd && !cd.skipped) { const now = r.clip.at + r.clip.dur, thr = duetOpt("hear") ? 0.03 : 0.012;
        if (now > cd.t + 0.3 && pk > thr) { if (cd.vStart == null || now - cd.vLast > 0.25) cd.vStart = now - f.length / LRAudio.RATE; cd.vLast = now; if (now - cd.vStart >= 0.3) skipLine(cd.vStart - 0.05, true); } }
      // Finished Hour flagged clipping as you went
      if (hot > 1) { r.clipFlags += hot; const t = r.clip.at + r.clip.dur; if (t - r.lastClipT > 3) { r.lastClipT = t; B.audio.markers.push({ id: Prep.uid(), t, w: B.f.pos, ctx: "", note: "Clipped — too loud here", auto: true, done: false }); } }
    };
    B.mic.onDrop = (ms, why) => {
      const r = B && B.rec; if (!r || r.writer !== writer) return;
      const t = r.clip.at + r.clip.dur; if (r.lastDropT != null && t - r.lastDropT < 2) return; r.lastDropT = t;
      B.audio.markers.push({ id: Prep.uid(), t, w: B.f.pos, ctx: "", note: "Audio dropout — " + why, auto: true, done: false });
      if (!r.dropToast) { r.dropToast = true; toast("⚠️ The microphone audio glitched at " + clock(t) + ". It's flagged in Pickups so you can punch it in again."); }
    };
    B.playhead = null;
    startListening(); startAnim();
    renderEditBar(); renderTransport(); renderStats();
  }
  // ⌥1–6 while recording: the take carries straight on, onto another track, with no gap (same file, new clip)
  function switchTrackLive(ti) {
    const r = B.rec; if (!r || ti === r.track) return;
    while (B.audio.tracks.length <= ti) { if (!addTrack(true)) return; }
    const now = r.clip.at + r.clip.dur;
    r.clip.dur = r.writer.duration - r.clip.off;
    const nc = { file: r.file, off: r.writer.duration, dur: 0, at: now };
    B.audio.tracks[ti].clips.push(nc);
    r.clip = nc; r.track = ti; B.track = ti; r.punch = true;
    notice("🎙 Now recording on track " + (ti + 1) + (trackSet()[ti] ? " · " + trackSet()[ti].name : ""));
    renderEditBar(); renderTransport();
  }
  async function stopRecording() {
    if (!B || !B.rec) return;
    if (B.rec && !B.rec.paused) await B.mic.flush();          // the last few milliseconds still in the capture buffer
    if (!B || !B.rec) return;
    const r = B.rec; B.rec = null; B.mic.onFrames = null; B.mic.onDrop = null;
    afterDuetTake(r); document.body.classList.remove("booth-recording"); drawVoice();
    try { await r.writer.close(); } catch (e) { toast("Saving the take failed: " + e.message); }
    r.clip.dur = r.writer.duration - r.clip.off;
    B.audio.alts = B.audio.alts || [];
    let end = r.start, ti = -1;
    for (const tr of B.audio.tracks) {
      ti++;
      const mine = tr.clips.filter(c => c.file === r.file && c.dur > 0.05);
      tr.clips = tr.clips.filter(c => c.file !== r.file);
      for (const c of mine) {
        // keep what's being replaced so you can swap back to it (Finished Hour kept the last 14)
        const old = T().extract(B.audio, ti, c.at, c.at + c.dur), cov = old.reduce((m, k) => m + k.dur, 0);
        if (cov > 0.3) { B.audio.alts.push({ id: Prep.uid(), track: ti, a: c.at, len: c.dur, clips: old, when: Date.now() }); if (B.audio.alts.length > 14) B.audio.alts.shift(); }
        T().clear(B.audio, [ti], c.at, c.at + c.dur);
        tr.clips.push(c); tr.clips.sort((x, y) => x.at - y.at);
        end = Math.max(end, c.at + c.dur);
      }
    }
    // word timing: the take's anchors replace the old ones under it
    B.audio.anchors = B.audio.anchors.filter(p => !(p[0] >= r.start && p[0] < end)).concat(r.anchors).sort((x, y) => x[0] - y[0]);
    // the same for ✂ marks: one left from a take this replaced would cut your new read in two (yours from this take stay)
    if (r.cutsBefore) B.audio.markers = B.audio.markers.filter(m => !(m.cut && r.cutsBefore.has(m.id) && m.t > r.start + 0.01 && m.t < end + 0.15));
    if (r.gapEnd != null) { if (r.gapEnd > end + 0.01) T().deleteRange(B.audio, end, r.gapEnd); if (r.match) await matchLevel(r, end).catch(() => {}); }
    if (r.pickup) { const k = B.audio.markers.findIndex(x => x.id === r.pickup); if (k >= 0) B.audio.markers.splice(k, 1); }
    B.lastRecEnd = { ci: B.ci, track: r.track, t: end }; B.picked = null;
    if (r.punch && end < len() - 0.05) B.playhead = end;     // Finished Hour: after a punch the playhead sits at the end of it
    if (r.clipFlags) toast("⚠️ That take clipped (" + r.clipFlags + " samples at full scale). The spots are flagged — consider lowering the gain and re-reading them.");
    stopListening();
    renderEditBar(); renderTransport();
    if (trackSet().some(t => t && t.armed && t.armed.length)) {
      B.busy = "armed";
      try { if (await processArmed(r.file)) notice("🎛 Armed effects applied to the new take. Undo takes the take away; the dry recording is kept in your Studio folder."); }
      catch (e) { console.error(e); toast("Armed effects failed: " + e.message + ". The take is kept dry."); }
      B.busy = null; renderTransport();
    }
    Store.saveBook(B.book, true);
    flushSession();
    if (window.LRCele) { LRCele.comboEnd(); setTimeout(() => LRCele.flush(), 300); }
    if (window.flushNotes) setTimeout(flushNotes, 900);
    stopLine(); const db = $("#duet-banner"); if (db) db.remove();
    if (r.pf) proofLive(r, true); else if (proofMode() === "stop") proofTake(r);
  }
  async function flub() {
    if (!T().hasAudio(B.audio) && !B.rec) return;
    if (B.rec) await stopRecording();
    const L = len(), render = await mix();
    const s = B.f.sentenceStart(B.f.pos);
    let t = T().timeOfWord(B.audio, s);
    if (t == null || t > L) t = await LRAudio.lastPause(render, L, 0.6, 0.25);
    t = await LRAudio.quietPoint(render, Math.min(t, L), 0.35, 0.45);
    const pre = snap();
    // their lines: one that comes before this sentence stays whole (the re-read starts after it);
    // one that comes after it is taken out whole, and drops in again when you read up to it
    for (const tr of B.audio.tracks) for (const c of tr.clips) if (c.line && c.at + c.dur > t) {
      if (c.line.from < s) t = Math.max(t, Math.min(L, c.at + c.dur + 0.25));
    }
    for (const tr of B.audio.tracks) tr.clips = tr.clips.filter(c => !(c.line && c.line.from >= s && c.at + c.dur > t));
    B.f.set(s); prog().pos = B.f.pos; markPos(true);
    T().truncate(B.audio, t);
    await startRecording(t, false, pre);
  }
  // ======================= finished audio: correct a book that's already recorded, or assemble on a narrator's audio =======================
  async function origDir(create) { const bd = await Store.studio.getDirectoryHandle(B.book.folder, { create: true }); return bd.getDirectoryHandle("originals", { create: !!create }); }
  const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  function pickAudioFiles() {
    return new Promise(res => { const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = "audio/*,.mp3,.m4a,.wav,.aif,.aiff,.flac"; inp.onchange = () => res([...inp.files]); inp.oncancel = () => res([]); inp.click(); });
  }
  // one file per chapter, in name order, onto the chapters in order; you confirm before anything is copied
  async function bringOriginals(one) {
    if (B.rec || B.busy || !(await ensureStudio())) return;
    const files = (await pickAudioFiles()).sort((a, b) => natural(a.name, b.name)); if (!files.length) return;
    const chs = one ? [B.ci] : B.book.chapters.map((c, i) => i).filter(i => B.book.chapters[i].included);
    const pairs = one ? [[B.ci, files[0]]] : files.slice(0, chs.length).map((f, k) => [chs[k], f]);
    if (!one && !confirm("Match these files to your chapters?\n\n" + pairs.map(([ci, f]) => B.book.chapters[ci].title + "  ←  " + f.name).join("\n") + (files.length > chs.length ? "\n\n" + (files.length - chs.length) + " extra file(s) left out." : files.length < chs.length ? "\n\n" + (chs.length - files.length) + " chapter(s) get no file." : "") + "\n\nIf a pair is wrong, rename the files so they sort in chapter order and try again.")) return;
    B.busy = "orig"; renderSide(); let k = 0;
    try {
      const od = await origDir(true);
      for (const [ci, f] of pairs) {
        busyNote("Copying finished audio… " + (++k) + " / " + pairs.length);
        const name = "ch" + String(ci + 1).padStart(3, "0") + "-" + f.name.replace(/[^\w.\- ]+/g, "");
        const w = await (await od.getFileHandle(name, { create: true })).createWritable(); await w.write(f); await w.close();
        const ch = B.book.chapters[ci]; ch.orig = { file: name, name: f.name, for: B.readingAs }; delete ch.origMap;
      }
      Store.saveBook(B.book, true);
    } finally { B.busy = null; busyNote(""); }
    notice("📼 " + pairs.length + " chapter" + (pairs.length === 1 ? "" : "s") + " of finished audio brought in. Each one opens on its timeline when you go to that chapter.");
    if (B.chap.orig && B.chap.orig.for === B.readingAs && !B.audio.tracks.some(t => t.clips.some(c => c.base))) await unpackOrig();
    renderSide();
  }
  // put this chapter's finished audio on the timeline (unpacked to WAV for this chapter only)
  async function unpackOrig() {
    if (!B.chap.orig || B.rec || B.busy) return;
    if (!(await ensureStudio())) return;
    B.busy = "orig"; busyNote("Opening this chapter's finished audio…");
    try {
      const f = await (await (await origDir(false)).getFileHandle(B.chap.orig.file)).getFile();
      const x = await decodeFile(f), name = "orig-" + B.chap.id + ".wav", d = await dir();
      const w = await LRAudio.WavWriter.create(d, name, LRAudio.RATE); w.push(x); await w.close();
      const dur = x.length / LRAudio.RATE;
      pushUndo();
      T().overwrite(B.audio, 0, [{ file: name, off: 0, dur, at: 0, base: true }], 0);
      origAnchors();
      Store.saveBook(B.book, true); loadPeaks();
    } finally { B.busy = null; busyNote(""); renderEditBar(); renderTransport(); renderSide(); }
  }
  // the map's word timings (in the finished file) → the timeline's, through wherever its pieces sit now; this is what
  // Splice all and the follower go by, so a chapter brought in and then mapped gets them too
  function origAnchors() {
    if (!B.chap.origMap || (B.audio.anchors || []).length) return;
    const base = B.audio.tracks.flatMap(t => t.clips).filter(c => c.base).sort((a, b) => a.off - b.off); if (!base.length) return;
    const out = [];
    for (const [t, i] of B.chap.origMap) { const c = base.find(z => t >= z.off && t < z.off + z.dur); if (c) out.push([+(c.at + t - c.off).toFixed(3), i]); }
    if (out.length) B.audio.anchors = out;
  }
  // map: listen through the finished audio and pin the text to it, so a word can be found in the audio
  async function mapChapter(ci, onP) {
    const ch = B.book.chapters[ci]; if (!ch.orig) return 0;
    const f = await (await (await origDir(false)).getFileHandle(ch.orig.file)).getFile();
    const ab = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await f.arrayBuffer()), x = ab.getChannelData(0), L = x.length / 16000;
    const toks = Prep.tokens(ch), mine = toks.map(t => isMine(t, ch)), out = []; let cur = 0;
    for (let a = 0; a < L - 0.5; a += 30) {
      const seg = x.subarray(Math.round(a * 16000), Math.round(Math.min(L, a + 30) * 16000));
      const chunks = await LRProof.hearTimed(seg, 16000);
      const words = [], when = [];
      for (const c of chunks) { const ws = LRProof.split(c.text || ""), t0 = (c.t && c.t[0]) || 0, t1 = (c.t && c.t[1] != null ? c.t[1] : t0 + 2); ws.forEach((w, k) => { words.push(w); when.push(a + t0 + (t1 - t0) * k / Math.max(1, ws.length)); }); }
      const text = []; for (let i = Math.max(0, cur - 15); i < toks.length && text.length < 260; i++) if (mine[i]) text.push({ w: toks[i].w, i });
      const m = LRProof.matches(text, words);
      let last = -9; for (const p of m) if (p.i > cur - 15 && when[p.h] - last >= 1.5) { out.push([+when[p.h].toFixed(2), p.i]); last = when[p.h]; }
      if (m.length) cur = Math.max(cur, m[m.length - 1].i);
      onP && onP(Math.min(1, (a + 30) / L));
    }
    // keep it in order (a stray match backwards is dropped)
    const clean = []; for (const p of out) if (!clean.length || (p[1] > clean[clean.length - 1][1] && p[0] > clean[clean.length - 1][0])) clean.push(p);
    ch.origMap = clean; ch.origMappedAt = new Date().toISOString();
    if (ci === B.ci && B.audio.tracks.some(t => t.clips.length === 1 && t.clips[0].base && t.clips[0].at === 0 && t.clips[0].off === 0) && B.audio.tracks.every(t => t.clips.every(c => c.base))) B.audio.anchors = clean.map(p => p.slice());
    Store.saveBook(B.book, true);
    return clean.length;
  }
  async function mapBook(onlyThis) {
    if (B.rec || B.busy) return;
    const todo = B.book.chapters.map((c, i) => i).filter(i => B.book.chapters[i].orig && (onlyThis ? i === B.ci : !B.book.chapters[i].origMap));
    if (!todo.length) { toast(onlyThis ? "This chapter has no finished audio yet." : "Every chapter with finished audio is mapped."); return; }
    B.busy = "map"; B.mapStop = false; renderSide(); let k = 0;
    try {
      for (const ci of todo) {
        if (B.mapStop || !B) break;
        await mapChapter(ci, p => busyNote("Mapping " + B.book.chapters[ci].title + " (" + (++k > 0 ? todo.indexOf(ci) + 1 : 1) + " of " + todo.length + ")… " + Math.round(p * 100) + "%"));
      }
    } catch (e) { toast("Mapping stopped: " + e.message); }
    finally { if (B) { B.busy = null; busyNote(""); origAnchors(); Store.saveBook(B.book); renderSide(); } }
    if (B) notice("🗺 Mapped " + todo.filter(ci => B.book.chapters[ci].origMap).length + " chapter" + (todo.length === 1 ? "" : "s") + ". Find in the audio works on them now.");
  }
  // find a word or phrase everywhere in the book; each hit knows roughly where it is in the audio
  function findInBook(q) {
    const want = LRProof.split(q); if (!want.length) return [];
    const hits = [];
    B.book.chapters.forEach((ch, ci) => {
      if (!ch.included) return;
      const toks = ci === B.ci ? B.toks : Prep.tokens(ch), flat = [];
      toks.forEach((t, i) => LRProof.split(t.w).forEach(w => flat.push({ w, i })));
      for (let k = 0; k + want.length <= flat.length; k++) {
        if (!want.every((w, j) => flat[k + j].w === w || flat[k + j].w.replace(/'/g, "") === w.replace(/'/g, ""))) continue;
        const i = flat[k].i, an = ci === B.ci && (B.audio.anchors || []).length ? B.audio.anchors : ch.origMap || [];
        let t = null; for (const p of an) { if (p[1] > i) break; t = p[0]; }
        hits.push({ ci, i, t, ctx: toks.slice(Math.max(0, i - 5), i + want.length + 5).map(z => z.w).join(" ") });
      }
    });
    return hits;
  }
  async function goHit(ci, i) {
    if (B.rec) return;
    if (ci !== B.ci) { await openChapter(ci); await new Promise(r => setTimeout(r, 400)); }
    const t = T().timeOfWord(B.audio, i), an = B.audio.anchors || []; let tt = null; for (const p of an) { if (p[1] > i) break; tt = p[0]; }
    B.f.set(i); prog().pos = B.f.pos; markPos(true);
    if (tt != null || t != null) { B.playhead = Math.max(0, (tt != null ? tt : t) - 0.5); B.sel = null; }
    renderTransport(); drawWave();
  }
  // replace the selection with a new read: the selection goes, room opens, and it closes up to fit when you stop
  async function replaceSel() {
    if (B.rec || !B.sel) { toast("Select the part to replace first (drag across it on the waveform)."); return; }
    const { a, b } = B.sel, pre = snap();
    T().deleteRange(B.audio, a, b); T().insertGap(B.audio, a, 900);
    B.pendingGap = a + 900; B.pendingMatch = !B.pendingPickup && Store.lsGet("lr-matchlvl") !== "0";
    B.sel = null;
    await startRecording(a, true, pre);
  }
  // the new read at the loudness of the audio around it
  async function matchLevel(r, end) {
    const d = await dir(), rms = x => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, x.length)); };
    const others = B.audio.tracks.flatMap((tr, k) => tr.clips.filter(c => c.file !== r.file && !c.line));
    const before = await LRAudio.renderRange(d, others, Math.max(0, r.start - 8), Math.min(8, r.start)), after = await LRAudio.renderRange(d, others, end, 8);
    const voiced = x => { const out = []; const hop = 480; for (let i = 0; i + hop <= x.length; i += hop) { const v = rms(x.subarray(i, i + hop)); if (v > 0.01) out.push(v); } out.sort((p, q) => p - q); return out.length ? out[Math.floor(out.length * 0.6)] : 0; };
    const ref = Math.max(voiced(before), voiced(after)); if (!ref) return;
    for (const tr of B.audio.tracks) for (const c of tr.clips) if (c.file === r.file) {
      const mine = voiced(await LRAudio.renderRange(d, [Object.assign({}, c, { at: 0, g: 1 })], 0, c.dur)); if (!mine) continue;
      const g = Math.max(0.25, Math.min(4, ref / mine)); if (Math.abs(g - 1) > 0.06) c.g = +(g).toFixed(3);
    }
  }
  // assembling: the chapter's timeline is the narrator's (their finished audio), every cast line drops into it; your time is still yours
  async function assemble(on) {
    if (B.rec || B.busy) return;
    const narr = Prep.readerOf("n", B.chap, B.book), me = Store.me() || B.readingAs;
    if (on && (!narr || narr === me)) { toast("You narrate this chapter, so its timeline is already yours."); return; }
    B.assembling = !!on; await switchReader(on ? narr : me);
    B.side = null; B.tab = on ? "duet" : "orig"; act("tools");
    if (on) notice("🧩 Assembling " + B.chap.title + ": the timeline is " + narr + "'s narration. Bring in their chapter audio (📼 Finished audio), map it, then Splice all in Collaborate.");
  }
  function origTabHtml() {
    const dis = B.rec || B.busy ? "disabled" : "", ch = B.chap, withO = B.book.chapters.filter(c => c.orig).length, mapped = B.book.chapters.filter(c => c.origMap).length;
    const q = B.findQ || "", hits = B.findHits || [];
    const narr = Prep.readerOf("n", ch, B.book), me = Store.me() || B.readingAs;
    const asm = B.assembling ? `<div class="bd-sec recut"><b>🧩 Assembling ${esc(ch.title)}</b><div class="stu-note">This timeline is ${esc(B.readingAs)}'s narration. Cast lines (yours too, once you've sent them) drop into it with Splice all in 🤝 Collaborate.</div><div class="fx-chips"><button class="stu-btn" data-p="asmoff" ${dis}>← Back to my lines</button></div></div>`
      : narr && narr !== me ? `<div class="bd-sec"><b>🧩 Assemble this chapter</b><div class="stu-note">${esc(nm(narr))} narrates it. ${myRuns().length ? `1) Read your own lines here as ${esc(me)} and press 📤 Send my lines. 2) Assemble: the timeline becomes ${esc(nm(narr))}'s audio, and every cast member's lines, yours included, splice into it.` : `Assemble: the timeline becomes ${esc(nm(narr))}'s audio. Bring in their chapter (below), map it, then 🤝 Collaborate ▸ Splice all puts everyone's lines in.`} Your booth time still counts as yours; no words count while assembling.</div><div class="fx-chips"><button class="stu-btn stu-rec" data-p="asmon" ${dis}>🧩 Assemble this chapter</button></div></div>` : "";
    return asm + `<div class="bd-sec"><b>Finished audio</b><div class="stu-note">For a book that's already recorded (corrections and pickups), or a chapter someone else narrated (cast assembly). The audio goes on the timeline and you edit it like any take. ${B.book.corrections ? "<b>This is a corrections book:</b> your pickups count as booth time, not words." : ""}</div>
        <div class="co-chips"><span>${withO ? withO + " chapter" + (withO === 1 ? "" : "s") + " brought in" : "None yet"}</span>${withO ? `<span class="${mapped === withO ? "ok" : ""}">${mapped} mapped</span>` : ""}${ch.orig ? `<span class="ok">This chapter: ${esc(ch.orig.name)}</span>` : ""}</div>
        <div class="fx-chips"><button class="stu-btn stu-rec" data-p="oall" ${dis}>📼 Bring in the whole book…</button><button class="stu-btn" data-p="oone" ${dis}>Just this chapter…</button></div>
        <label class="check"><input type="checkbox" data-p2="ocorr" ${B.book.corrections ? "checked" : ""} ${dis}> Corrections book (don't count words)</label></div>
      <div class="bd-sec"><b>Map it to the text</b><div class="stu-note">Listens through the finished audio (on this computer) and pins the text to it, so you can find any word in the audio. Roughly 1–3 hours for a 40-hour book; it can run while you do other things, and picks up where it stopped.</div>
        <div class="fx-chips">${B.busy === "map" ? `<button class="stu-btn" data-p="ostop">Stop after this chapter</button>` : `<button class="stu-btn stu-rec" data-p="omap" ${dis} ${withO > mapped ? "" : "disabled"}>🗺 Map the book (${withO - mapped} to go)</button><button class="stu-btn" data-p="omap1" ${dis} ${ch.orig ? "" : "disabled"}>Map this chapter${ch.origMap ? " again" : ""}</button>`}</div></div>
      <div class="bd-sec"><b>Find in the audio</b><div class="stu-note">Every place a word or name appears in the book: the Japanese words, a character's name. Click one to jump there.</div>
        <div class="fx-chips"><input class="stu-in" id="ofind" placeholder="e.g. ojisan" value="${esc(q)}" style="flex:1;min-width:0" onkeydown="if(event.key==='Enter'){event.preventDefault();this.nextElementSibling.click()}"><button class="stu-btn" data-p="ofind">Find</button></div>
        ${q ? `<div class="stu-note">${hits.length} place${hits.length === 1 ? "" : "s"}${hits.some(h => h.t == null) ? " · times show once a chapter is mapped" : ""}</div>` : ""}
        ${hits.slice(0, 200).map((h, k) => `<div class="co-line"><span class="n">${k + 1}</span><span><b data-p="ohit:${h.ci}:${h.i}" class="lnk">${esc(B.book.chapters[h.ci].title)}${h.t != null ? " · " + clock(h.t) : ""}</b><br><i>“…${esc(h.ctx)}…”</i></span><span></span></div>`).join("")}</div>
      <div class="bd-sec"><b>Replace a bit</b><div class="stu-note">Drag across what's wrong on the waveform, then <b>Replace the selection</b>: it goes, you read the fix, and the chapter closes up to fit when you stop. Record on another track (with its own effects) for a character's new voice.</div>
        <div class="fx-chips"><button class="stu-btn stu-rec" data-p="orepl" ${dis}>🎙 Replace the selection</button></div>
        <label class="check"><input type="checkbox" data-p2="omatch" ${Store.lsGet("lr-matchlvl") !== "0" ? "checked" : ""}> Match the loudness of the audio around it</label></div>`;
  }

  function pacerManual() { return Store.settings.pacer === "manual"; }
  function pacerTight() { return Store.settings.pacerFit === "tight"; }

  // ======================= shared projects: share your takes, and bring in everyone's =======================
  // Everyone on a shared book shares their takes (whole tracks, with where every line sits) to the book's Drive folder,
  // as often as they like: a new share replaces the last, and nothing locks. Anyone can bring in everyone's shares to
  // listen or splice: that timeline is then marked assembled (it's built from shares, so it isn't shared on as yours).
  const nm = r => Store.castName(B.book, r);
  // in a shared book, anyone not on its people list reads outside the Lamp Room: they send a file, and it's dropped in 🤝 Collaborate
  const outsideCast = r => { if (!r || !B.book.shared) return false; const p = (B.book.sharedPeople || []).find(x => Store.samePerson(x.name, r)); return !p || p.role === "outside" || p.role === "editor"; };
  const assembled = () => !!(B && B.book.shared && B.audio && B.audio.assembled);
  async function sharedH(ask) { return B.book.shared ? Store.sharedHandle(B.book, ask) : null; }
  async function connectShared() { let h = await Store.sharedHandle(B.book, true); if (!h) { try { h = await Store.pickSharedFolder(); } catch (e) { return; } const pj = await Store.readProject(h).catch(() => null); if (!pj || pj.id !== B.book.id) { toast("That's not this book's shared folder."); return; } await Store.rememberShared(B.book, h); } B.shReady = true; renderSide(); }
  // who has lines in this chapter: the narrator, and everyone with lines here who reads in the Lamp Room
  function sharedNeeds() {
    const narr = Prep.readerOf("n", B.chap, B.book), out = new Set(narr && !outsideCast(narr) ? [narr] : []);
    for (const x of everyoneRuns()) if (x.r && !outsideCast(x.r)) out.add(x.r);
    return [...out];
  }
  async function sharedStatus() {
    const sends = await Store.sharedSends(B.book, B.chap), covered = new Set();
    for (const sd of Object.values(sends)) for (const t of sd.tracks || []) covered.add(t.actor || sd.person);
    const need = sharedNeeds(), waiting = need.filter(n => !covered.has(n));
    return { sends, need, waiting, ready: Object.keys(sends).length > 0 };
  }
  function outsideNote() {
    const runs = everyoneRuns().filter(x => outsideCast(x.r));
    const out = [...new Set(runs.map(x => x.r))];
    if (!out.length) return "";
    const rows = out.map(r => { const mine = runs.filter(x => x.r === r), inn = mine.filter(x => placedClip(x)).length;
      return `<div class="co-line ${inn === mine.length ? "placed" : ""}"><span class="n">${inn === mine.length ? "✓" : "…"}</span><span><b>${esc(nm(r))}</b>${nm(r) !== r ? ` <span class="muted small">(${esc(r)})</span>` : ""}<br><i>${inn === mine.length ? "all " + mine.length + " lines in" : inn + " of " + mine.length + " lines in · " + (mine.length - inn) + " still missing"}</i></span></div>`; }).join("");
    return `<div class="bd-sec"><b>Outside the Lamp Room</b>${rows}<div class="stu-note">Their lines come as files. Once everyone's takes are in, drop the file they sent you in <b>🤝 Collaborate</b> ▸ 🎧 <i>name</i>'s file… and Splice all.${out.some(r => nm(r) === r && /^Cast \d$/.test(r)) ? " Give Cast 1–4 their real names on the book page (Who reads what)." : ""}</div></div>`;
  }
  async function sharedTabHtmlAsync() {
    const h = await sharedH(false), me = Store.me() || B.readingAs;
    if (!B.book.shared) return `<div class="bd-sec"><b>📦 Shared</b><div class="stu-note">This book isn't shared. Book page ▸ Shared project sets up a Drive folder for co-narrators and cast.</div></div>`;
    if (!h) return `<div class="bd-sec"><b>📦 Shared</b><div class="stu-note">This computer isn't connected to the book's shared folder yet.</div><div class="fx-chips"><button class="stu-btn stu-rec" data-p="shconn">Connect the shared folder…</button></div></div>`;
    const st = await sharedStatus(), dis = B.rec || B.busy ? "disabled" : "", has = T().hasAudio(B.audio), asm = assembled();
    const mineShared = st.sends[me], when = d => new Date(d).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const newer = asm ? Object.values(st.sends).filter(sd => sd.sentAt > B.audio.assembled && !Store.samePerson(sd.person, me)).map(sd => sd.person) : [];
    const rows = [...new Set(st.need.concat(Object.keys(st.sends)))].map(n => { const sd = st.sends[n], inOther = !sd && !st.waiting.includes(n);
      return `<div class="co-line ${sd || inOther ? "placed" : ""}"><span class="n">${sd || inOther ? "✓" : "…"}</span><span><b>${esc(nm(n))}</b><br><i>${sd ? "shared " + esc(when(sd.sentAt)) : inOther ? "in someone else's takes" : "not shared yet"}</i></span><span></span></div>`; }).join("");
    return `<div class="bd-sec"><b>📦 ${esc(B.chap.title)}</b>
        ${B.assembling ? `<div class="stu-note">🧩 You're assembling on ${esc(nm(B.readingAs))}'s narration: this timeline stays yours, and isn't shared on as anyone's takes. Deliver it with ⤓ Export to Finished below.</div>`
          : asm ? `<div class="stu-note">🧩 This timeline is built from everyone's shared takes (${esc(when(B.audio.assembled))}). Edit and splice it freely; it stays yours, and isn't shared on as your takes.</div>`
          : `<div class="stu-note">Share your takes whenever you like: your tracks (with their FX settings), your markers and where every line sits. Sharing again replaces what you shared before. Nothing locks.</div>
            <div class="fx-chips"><button class="stu-btn ${mineShared ? "" : "stu-rec"}" data-p="shsend" ${dis} ${has ? "" : "disabled"}>📤 ${mineShared ? "Share again" : "Share my takes"}</button></div>${mineShared ? `<div class="stu-note">You shared ${esc(when(mineShared.sentAt))}.</div>` : ""}`}</div>
      ${(() => { const n = Prep.readerOf("n", B.chap, B.book); return n && outsideCast(n) && !B.assembling ? `<div class="bd-sec recut"><b>${esc(nm(n))} narrates outside the Lamp Room</b><div class="stu-note">Build this chapter on their narration instead: 📼 Finished audio ▸ <b>🧩 Assemble this chapter</b>, bring in their chapter file and map it, then 🤝 Collaborate ▸ Splice all.</div><div class="fx-chips"><button class="stu-btn stu-rec" data-p="asmon" ${dis}>🧩 Assemble this chapter</button></div></div>` : ""; })()}
      <div class="bd-sec"><b>Everyone's takes</b>${rows}
        ${newer.length ? `<div class="stu-note"><b>${esc(newer.map(nm).join(", "))}</b> shared newer takes since you brought them in.</div>` : ""}
        <div class="stu-note">Bring them in to listen or splice: they become one timeline here, each person's lines in place.${!asm && has ? " Yours are shared first, so nothing of yours is lost; Undo brings back what you had." : ""}</div>
        <div class="fx-chips"><button class="stu-btn ${asm ? "" : "stu-rec"}" data-p="${asm ? "shre" : "shin"}" ${dis} ${st.ready ? "" : "disabled"}>${asm ? "↻ Bring in again" : "Bring in everyone's takes"}</button></div></div>
      ${outsideNote()}
      ${amLead() || asm || B.assembling ? `<div class="bd-sec"><b>Finished</b><div class="stu-note">Exports with your spacing and the delivery name (e.g. 003_Chapter_01) into the shared Finished folder.</div><div class="fx-chips"><button class="stu-btn" data-p="shfin" ${dis} ${has ? "" : "disabled"}>⤓ Export to Finished</button></div></div>` : ""}`;
  }
  function sharedTabHtml() { setTimeout(async () => { const el = document.getElementById("sh-body"); if (el && B) el.innerHTML = await sharedTabHtmlAsync(); }, 0); return `<div id="sh-body"><div class="stu-note">Checking the shared folder…</div></div>`; }
  // send: one WAV per track, the whole chapter long (so positions line up), written before send.json so a half-sent chapter never looks finished
  async function sendToShared(fromDialog) {
    if (B.rec || B.busy) return false;
    const me = Store.me() || B.readingAs;
    if (!(await sharedH(true))) { toast("Connect this computer to the shared folder first (📦 Shared)."); return false; }
    if (assembled()) { toast("This timeline is built from everyone's shares, so it isn't shared on as your takes."); return false; }
    B.busy = "send"; renderSide();
    try {
      const out = await Store.sharedChapterDir(B.book, B.chap, me, true), d = await dir(), L = len(), ts = trackSet(), tracks = [];
      for (let ti = 0; ti < B.audio.tracks.length; ti++) {
        const clips = B.audio.tracks[ti].clips; if (!clips.length) continue;
        const lines = clips.filter(c => c.line), actor = lines.length && lines.length === clips.length ? lines[0].line.r : me;
        const st = ts[ti] || {}, file = LRCredits.cleanName(B.chap.title) + "-" + me.replace(/[^\w]+/g, "") + "-T" + (ti + 1) + ".wav";
        const w = await LRAudio.WavWriter.create(out, file, LRAudio.RATE);
        for (let t = 0; t < L; t += 30) { busyNote("Sending " + B.chap.title + ": track " + (ti + 1) + "… " + Math.round(100 * t / L) + "%"); w.push(await LRAudio.renderRange(d, clips, t, Math.min(30, L - t))); }
        await w.close();
        tracks.push({ file, name: st.name || "Track " + (ti + 1), actor, samples: Math.round(L * LRAudio.RATE), fx: { armed: st.armed || [], chain: LRFx.chainOf(st), vol: st.vol || 0 } });
      }
      // markers go along (flubs, named markers, ✂ line ends, warnings): whoever brings them in splices by them. Slots don't.
      const markers = (B.audio.markers || []).filter(m => !m.slot).map(m => ({ t: m.t, w: m.w, note: m.note || "", ctx: m.ctx || "", cut: !!m.cut, done: !!m.done, auto: !!m.auto }));
      const send = { v: 1, person: me, chapterId: B.chap.id, chapter: B.chap.title, sentAt: new Date().toISOString(), length: L, rate: LRAudio.RATE, tracks, anchors: B.audio.anchors || [], markers, complete: true };
      const fh = await out.getFileHandle("send.json", { create: true }), wr = await fh.createWritable(); await wr.write(JSON.stringify(send, null, 1)); await wr.close();
      B.chap.sent = Object.assign({}, B.chap.sent, { [me]: send.sentAt }); Store.saveBook(B.book, true);
      if (!fromDialog) notice("📤 " + B.chap.title + ": your takes are shared (" + tracks.length + " track" + (tracks.length === 1 ? "" : "s") + "). Share again any time.");
      return true;
    } catch (e) { toast("Couldn't send: " + e.message); return false; }
    finally { B.busy = null; busyNote(""); renderSide(); renderTransport(); }
  }
  // Follow-along sometimes misses a line (short ones: "Yes.") or catches it late, when a reader reads ahead of it.
  // Each reader reads only their own lines, with a pause before each, so the start of such a line can be found in their
  // audio: the first speech after the previous line ends. That start becomes a word timing, so the lines around it splice
  // in the right place, and a flag asks whoever brings it in to give it a listen. Returns the flags as markers on that timeline.
  async function timeLinesByPauses(who, runs, anchors, render, L) {
    const has = r => anchors.find(q => q[1] >= r.from && q[1] <= r.to);
    const todo = runs.filter(r => { const q = has(r); return !q || q[1] - r.from > 3; });
    if (!todo.length || !L) return [];
    const E = await envelope(render, L), flags = [];
    { const all = Array.from(E.env).sort((a, b) => a - b); E.thr = Math.max(all[Math.floor(all.length * 0.1)] * 3.5, 0.0035); }   // the quiet between lines counts, even if it's digital silence
    const thr = E.thr;
    const loudAt = t => (E.env[Math.round(t / 0.01)] || 0) >= thr;
    for (const r of todo) {
      anchors.sort((a, b) => a[0] - b[0]);
      const prev = anchors.filter(q => q[1] < r.from).pop(), next = anchors.find(q => q[1] > r.to), first = has(r);
      const lo = prev ? prev[0] : 0, hi = first ? first[0] : next ? next[0] : L;
      let on = null;
      if (first) on = quietBack(E, first[0], 0.3, lo);                         // late: back to where that stretch of speech began
      else { const end = quietFwd(E, lo + 0.05, 0.35, hi); for (let t = end; t < hi - 0.15; t += 0.01) if (loudAt(t)) { on = t; break; } }   // missed: the next speech after a pause
      if (on == null || on < lo || on >= hi) continue;
      anchors.push([Math.max(0, on - 0.02), r.from]);
      const words = B.toks.slice(r.from, Math.min(r.to + 1, r.from + 6)).map(t => t.w).join(" ");
      flags.push({ t: on, w: r.from, ctx: words, note: who + "'s line “" + words + (r.to - r.from > 5 ? "…" : "") + "” " + (first ? "was caught late" : "wasn't heard") + " by follow-along: placed by its pause. Give it a listen.", auto: true, done: false });
    }
    anchors.sort((a, b) => a[0] - b[0]);
    return flags;
  }
  // bring in: everyone's shares become one timeline, one track per sent track, grouped by actor; separate reads splice in by their words' positions
  async function bringInSends(replace) {
    if (B.rec || B.busy) return;
    const meNow = Store.me() || B.readingAs;
    // my own takes go first, so bringing in never loses them
    if (!assembled() && T().hasAudio(B.audio) && myRuns().length) { if (!(await sendToShared(true))) return; }
    const st = await sharedStatus(); if (!st.ready) { toast("Nobody has shared takes for this chapter yet."); return; }
    if (assembled() && !confirm("Bring everyone's takes in again? This rebuilds the timeline from the latest shares; Undo brings back your edits.")) return;
    B.busy = "bring"; renderSide(); pushUndo();
    try {
      const narr = Prep.readerOf("n", B.chap, B.book), people = Object.keys(st.sends), base = st.sends[narr] ? narr : people[0];
      const ld = await Store.chapterAudioDir(B.book, B.chap), copy = async (sd, t) => {
        const src = await (await sd._dir.getFileHandle(t.file)).getFile();
        if (t.samples && src.size < 44 + t.samples * 3 - 4096) throw new Error(t.file + " is still syncing from Drive. Try again in a minute.");
        const name = "in-" + Prep.uid() + "-" + t.file, w = await (await ld.getFileHandle(name, { create: true })).createWritable(); await w.write(src); await w.close(); return name;
      };
      const tracks = [], ts = []; let anchors = [];
      const addTrack = (actor, t, clips) => { tracks.push({ clips }); ts.push({ name: t.name === actor ? actor : actor + " · " + t.name, group: actor, armed: (t.fx || {}).armed || [], chain: (t.fx || {}).chain, vol: (t.fx || {}).vol || 0 }); return tracks.length - 1; };
      // the base send keeps its timeline
      const bs = st.sends[base]; busyNote("Bringing in " + base + "'s send…");
      for (const t of bs.tracks) { const f = await copy(bs, t); addTrack(t.actor || base, t, [{ file: f, off: 0, dur: bs.length, at: 0 }]); }
      anchors = (bs.anchors || []).map(p => p.slice());
      // everyone's markers come in, tagged with whose they were; the base send's keep their times
      const theirMark = (m, who, t) => Object.assign({}, m, { id: Prep.uid(), t, by: who, note: who + " · " + (m.note || "flub") });
      B.audio.tracks = tracks; B.audio.anchors = anchors; B.audio.markers = (bs.markers || []).map(m => theirMark(m, base, m.t)); B.book.trackSet = B.book.trackSet || {}; B.book.trackSet[B.readingAs] = ts;
      // others' lines (sent, or spliced later from outside cast) go in at the base reader's timings: repair them first
      if (everyoneRuns().some(x => x.r !== base)) { busyNote("Checking " + base + "'s timing…"); const fl = await timeLinesByPauses(base, everyoneRuns().filter(x => x.r === base), B.audio.anchors, await mix(), bs.length); fl.forEach(m => B.audio.markers.push(Object.assign({ id: Prep.uid(), by: base }, m))); }
      // anyone else: cut each of their lines from their read and open room for it before the next word of the narration
      const inBase = p => bs.tracks.some(t => t.actor && t.actor !== base && Store.samePerson(t.actor, p));
      for (const p of people.filter(n => n !== base && !inBase(n))) {
        const sd = st.sends[p], files = []; busyNote("Splicing " + p + "'s lines…");
        for (const t of sd.tracks) files.push(await copy(sd, t));
        const tis = sd.tracks.map(t => addTrack(t.actor || p, t, []));
        while (B.audio.tracks.length < tracks.length) B.audio.tracks.push({ clips: [] });
        const their = (sd.anchors || []).slice().sort((a, b) => a[0] - b[0]);
        { const rr = async (t, d) => { let acc = null; for (const f of files) { const x = await LRAudio.renderRange(ld, [{ file: f, off: 0, dur: sd.length, at: 0 }], t, d); if (!acc) acc = x; else for (let i = 0; i < x.length && i < acc.length; i++) acc[i] += x[i]; } return acc || new Float32Array(0); };
          const fl = await timeLinesByPauses(p, everyoneRuns().filter(x => x.r === p), their, rr, sd.length); sd.markers = (sd.markers || []).concat(fl.map(m => Object.assign({}, m, { note: m.note.replace(/^.*?'s line/, "Line") }))); }
        const timeOf = w => { let x = null; for (const q of their) { if (q[1] >= w) { x = q[0]; break; } } return x; };
        // ✂ line-end marks (C) are the reader's own cut points: a line ends at its mark, not when their next line starts.
        // If follow-along missed a line, the marks between lines place it in order, when there's one mark per gap.
        const cuts = (sd.markers || []).filter(m => m.cut).map(m => m.t).sort((x, y) => x - y), pRuns = everyoneRuns().filter(x => x.r === p);
        const bounds = cuts.length === pRuns.length - 1 || cuts.length === pRuns.length ? [0].concat(cuts.slice(0, pRuns.length - 1), [sd.length]) : null;
        for (const [ri, run] of pRuns.entries()) {
          const a = timeOf(run.from), nx = their.find(q => q[1] > run.to);
          let t0, t1;
          if (a == null) { if (!bounds) continue; t0 = bounds[ri] + 0.05; t1 = bounds[ri + 1] - 0.03; }
          else {
            t0 = Math.max(0, a - 0.15); t1 = Math.min(sd.length, (nx ? nx[0] : a + 3) - 0.05);
            const hi = cuts.find(c => c > a + 0.2), lo = cuts.filter(c => c <= a).pop();
            if (hi != null && (hi < t1 + 0.05 || !nx)) t1 = hi - 0.03;
            if (lo != null) t0 = Math.max(t0, lo + 0.05);
          }
          const dur = Math.max(0.2, t1 - t0);
          // which of their tracks has this line
          let best = 0, most = -1; for (let k = 0; k < sd.tracks.length; k++) { const x = await LRAudio.renderRange(ld, [{ file: files[k], off: 0, dur: sd.length, at: 0 }], t0, dur); let e = 0; for (let i = 0; i < x.length; i += 16) e += x[i] * x[i]; if (e > most) { most = e; best = k; } }
          const ba = (B.audio.anchors || []).find(q => q[1] > run.to), at0 = ba ? ba[0] : len();
          const at = await LRAudio.quietPoint(await mix(), Math.max(0, at0 - 0.05), 0.4, 0.6).catch(() => at0);
          T().insertGap(B.audio, at, dur + 0.3);
          T().overwrite(B.audio, tis[best], [{ file: files[best], off: t0, dur, at: 0, line: { r: p, from: run.from } }], at + 0.15);
          for (const m of (sd.markers || [])) if (m.t >= t0 - 0.05 && m.t <= t1 + 0.05) B.audio.markers.push(theirMark(m, p, at + 0.15 + Math.max(0, m.t - t0)));   // their markers ride with their line
        }
      }
      B.audio.markers.sort((a, b) => a.t - b.t);
      B.audio.assembled = new Date().toISOString();
      edited(); loadPeaks();
      notice("📦 Brought in " + people.length + " " + (people.length === 1 ? "person's takes" : "people's takes") + ": " + B.audio.tracks.length + " tracks, grouped by actor. ⊟ collapses them.");
    } catch (e) { toast("Couldn't bring them in: " + e.message); }
    finally { B.busy = null; busyNote(""); renderSide(); renderTransport(); }
  }

  // ======================= the character guide: yours alone, on this computer, carried through the series =======================
  const slug = x => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
  const seriesOf = bk => (bk.series || "").trim() || (window.LL && LL.S && bk.titleId && ((LL.S.titles || []).find(t => t.id === bk.titleId) || {}).series) || bk.title;
  async function charDir(create) {
    if (!(await ensureStudio())) return null;
    const me = Store.me() || B.readingAs;
    let d = await Store.studio.getDirectoryHandle("_characters", { create: true });
    d = await d.getDirectoryHandle(slug(me), { create: true });
    return d.getDirectoryHandle(slug(seriesOf(B.book)), { create: !!create || true });
  }
  async function charLoad() {
    const key = (Store.me() || B.readingAs) + "|" + seriesOf(B.book);
    if (B.chars && B.chars.key === key) return B.chars;
    B.chars = { key, list: [], loaded: false };
    try { const d = await charDir(); const f = await (await d.getFileHandle("guide.json")).getFile(); B.chars.list = JSON.parse(await f.text()).characters || []; } catch (e) { }
    B.chars.loaded = true; return B.chars;
  }
  async function charSave() {
    const d = await charDir(true); if (!d) return;
    const w = await (await d.getFileHandle("guide.json", { create: true })).createWritable();
    await w.write(JSON.stringify({ series: seriesOf(B.book), person: Store.me() || B.readingAs, characters: B.chars.list }, null, 1)); await w.close();
  }
  const charNames = c => [c.name, ...(c.aka || [])].map(x => String(x).trim()).filter(Boolean);
  function charFind(name) { const n = slug(name); return (B.chars && B.chars.list || []).find(c => charNames(c).some(x => slug(x) === n)); }
  // where each character first turns up in this chapter's text (by name or nickname)
  function charsInChapter() {
    const text = " " + B.toks.map(t => t.w).join(" ").toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ") + " ", out = [];
    for (const c of (B.chars && B.chars.list) || []) {
      let at = Infinity; for (const n of charNames(c)) { const k = text.indexOf(" " + n.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ") + " "); if (k >= 0 && k < at) at = k; }
      if (at < Infinity) out.push({ c, at });
    }
    return out.sort((a, b) => a.at - b.at).map(x => x.c);
  }
  async function charAddOrOpen(name) {
    await charLoad();
    let c = charFind(name);
    if (!c) { c = { id: Prep.uid(), name, aka: [], desc: "", notes: "", samples: [], fx: null, made: new Date().toISOString() }; B.chars.list.push(c); await charSave(); notice("🎭 " + name + " added to your guide for " + seriesOf(B.book) + "."); }
    B.charsOpen = true; B.charOpen = c.id; B.charQ = ""; renderChars();
  }
  async function renderChars() {
    const el = $("#bd-chars"); if (!el || !B) return;
    if (!B.charsOpen) { el.innerHTML = `<button class="bd-chars-tab" data-c="open" title="Your character guide for this chapter">🎭 Characters ‹</button>`; el.onclick = charClick; return; }
    await charLoad(); if (!B || !B.charsOpen) return;
    const q = (B.charQ || "").trim().toLowerCase(), here = charsInChapter(), all = B.chars.list;
    const shown = q ? all.filter(c => charNames(c).some(n => n.toLowerCase().includes(q))) : here;
    const ts = trackSet(), card = c => {
      const open = B.charOpen === c.id;
      if (!open) return `<button class="ch-row" data-c="card:${c.id}"><b>${esc(c.name)}</b>${(c.aka || []).length ? `<span>${esc(c.aka.join(", "))}</span>` : ""}${c.samples && c.samples.length ? `<i>▶ ${c.samples.length}</i>` : ""}${c.fx && (c.fx.armed || []).length ? `<i>FX</i>` : ""}</button>`;
      const fxs = c.fx && (c.fx.armed || []).length ? c.fx.armed.map(e => LRFx.KINDS[e.k] ? LRFx.KINDS[e.k].name + (LRFx.KINDS[e.k].sum ? " (" + LRFx.KINDS[e.k].sum(e.p) + ")" : "") : e.k).join(" · ") : "";
      return `<div class="ch-card" data-id="${c.id}">
        <div class="ch-top"><input class="ch-name" data-cf="name" value="${esc(c.name)}"><button class="stu-btn" data-c="close" title="Close the card">▾</button></div>
        <label class="ch-l">Other names<input data-cf="aka" value="${esc((c.aka || []).join(", "))}" placeholder="the Captain, Cap"></label>
        <label class="ch-l">Description<textarea data-cf="desc" rows="2" placeholder="Who they are, at a glance">${esc(c.desc || "")}</textarea></label>
        <label class="ch-l">Voice notes<textarea data-cf="notes" rows="2" placeholder="Accent, age, pace, quirks">${esc(c.notes || "")}</textarea></label>
        <div class="ch-l">Samples</div>
        ${(c.samples || []).map(sm => `<div class="ch-sm">${audBtn("sm:" + sm.id, `data-c="play:${sm.id}"`, "Play this sample")}<input data-sm="${sm.id}" value="${esc(sm.label || "")}" placeholder="calm, shouting…"><span>${sm.dur ? sm.dur.toFixed(1) + " s" : ""}</span><button class="stu-btn" data-c="smx:${sm.id}" title="Remove this sample">✕</button></div>`).join("") || `<div class="stu-note">None yet.</div>`}
        <div class="fx-chips"><button class="stu-btn" data-c="smsel" title="Select some audio on the waveform (or a take) first">＋ From selection</button><button class="stu-btn" data-c="smup">＋ Upload</button></div>
        <div class="ch-l">FX</div>
        <div class="stu-note">${fxs ? esc(fxs) : "None saved."}</div>
        <div class="fx-chips"><select class="stu-sel" data-c2="trk">${B.audio.tracks.map((_, i) => `<option value="${i}" ${i === B.track ? "selected" : ""}>${i + 1}. ${esc((ts[i] || {}).name || "Track " + (i + 1))}</option>`).join("")}</select>
          <button class="stu-btn stu-rec" data-c="arm" ${c.fx ? "" : "disabled"} title="Put ${esc(c.name)}'s FX on that track and name it after them">Arm on track</button>
          <button class="stu-btn" data-c="grab" title="Save that track's FX into this card">Save track's FX here</button></div>
        <div class="fx-chips" style="margin-top:6px"><button class="stu-btn quiet" data-c="del">Remove from my guide</button></div>
      </div>`;
    };
    el.innerHTML = `<div class="bd-chars-panel"><div class="bd-tools-head"><b>🎭 Characters</b><button class="stu-btn" data-c="shut" title="Close">›</button></div>
      <div class="stu-note">${esc(seriesOf(B.book))}${B.book.series ? "" : ` · <span title="Set a Series on the book page so the guide follows every book in it">set a series</span>`}</div>
      <div class="fx-chips"><input class="stu-in" data-c2="q" placeholder="Find anyone…" value="${esc(B.charQ || "")}" style="flex:1;min-width:0"><button class="stu-btn stu-rec" data-c="add">＋ Add</button></div>
      <div class="ch-sub">${q ? "Matching" : "In this chapter"} <span>${shown.length}${q ? "" : " of " + all.length}</span></div>
      <div class="ch-list">${shown.map(card).join("") || `<div class="stu-note">${all.length ? (q ? "No one by that name." : "None of your characters appear in this chapter.") : "Your guide is empty. Select a name in the text and choose 🎭 Add, or press ＋ Add."}</div>`}</div></div>`;
    el.onclick = charClick; el.onchange = charChange; el.oninput = e => { if (e.target.dataset.c2 === "q") { B.charQ = e.target.value; clearTimeout(B.charQt); B.charQt = setTimeout(() => { const pos = e.target.selectionStart; renderChars().then(() => { const i = el.querySelector('[data-c2="q"]'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }); }, 250); } };
  }
  function charCur() { return B.chars && B.chars.list.find(c => c.id === B.charOpen); }
  async function charClick(e) {
    const b = e.target.closest("[data-c]"); if (!b || b.disabled) return; const [a, x] = b.dataset.c.split(":"); b.blur();
    if (a === "open") { B.charsOpen = true; return renderChars(); }
    if (a === "shut") { B.charsOpen = false; return renderChars(); }
    if (a === "card") { B.charOpen = x; return renderChars(); }
    if (a === "close") { B.charOpen = null; return renderChars(); }
    if (a === "add") { const n = prompt("Character's name:", (B.charQ || "").trim()); if (n && n.trim()) charAddOrOpen(n.trim()); return; }
    const c = charCur(); if (!c) return;
    const d = await charDir(true);
    if (a === "play") { const sm = c.samples.find(z => z.id === x); if (!sm) return; toggleAud("sm:" + x, async () => { try { const f = await (await d.getFileHandle(sm.file)).getFile(); const au = new Audio(URL.createObjectURL(f)); B.charAudio = au; au.onended = () => { if (B && B.charAudio === au) stopSample(); }; await au.play(); } catch (er) { stopSample(); toast("That sample's file is missing."); } }); return; }
    if (a === "smx") { if (!confirm("Remove this sample?")) return; c.samples = c.samples.filter(z => z.id !== x); await charSave(); return renderChars(); }
    if (a === "smsel" || a === "smup") {
      let x48;
      if (a === "smsel") {
        if (!B.sel && !B.selTake) { toast("Select some audio on the waveform first (drag across it), or click a take."); return; }
        let ti = B.track, s0, s1; if (B.sel) { s0 = B.sel.a; s1 = B.sel.b; } else { const k = B.audio.tracks[B.selTake.ti].clips[B.selTake.ci]; ti = B.selTake.ti; s0 = k.at; s1 = k.at + k.dur; }
        if (B.sel) { let most = 0; B.audio.tracks.forEach((tr, i) => { let n = 0; for (const k of tr.clips) n += Math.max(0, Math.min(k.at + k.dur, s1) - Math.max(k.at, s0)); if (n > most) { most = n; ti = i; } }); }
        x48 = await LRAudio.renderRange(await dir(), B.audio.tracks[ti].clips, s0, Math.min(60, s1 - s0));
      } else { const f = await pickAudioFile(); if (!f) return; x48 = await decodeFile(f); }
      const id = Prep.uid(), file = "sample-" + slug(c.name) + "-" + id + ".wav", w = await LRAudio.WavWriter.create(d, file, LRAudio.RATE); w.push(x48); await w.close();
      (c.samples = c.samples || []).push({ id, file, label: "", dur: x48.length / LRAudio.RATE }); await charSave(); notice("🎭 Sample saved to " + c.name + "'s card."); return renderChars();
    }
    const ti = +((document.querySelector('#bd-chars [data-c2="trk"]') || {}).value || B.track), ts = trackSet();
    if (a === "grab") { const st = ts[ti] || {}; c.fx = { armed: JSON.parse(JSON.stringify(st.armed || [])), chain: JSON.parse(JSON.stringify(LRFx.chainOf(st))) }; await charSave(); notice("🎭 " + c.name + "'s FX saved from track " + (ti + 1) + "."); return renderChars(); }
    if (a === "arm") { if (!c.fx) return; const st = ts[ti] = ts[ti] || {}; st.armed = JSON.parse(JSON.stringify(c.fx.armed || [])); st.chain = JSON.parse(JSON.stringify(c.fx.chain || LRFx.CHAIN_DEFAULT())); st.name = c.name; Store.saveBook(B.book); chainChanged(); renderTransport(); renderSide(); notice("🎭 " + c.name + "'s FX armed on track " + (ti + 1) + ". New takes there get them when you press Stop."); return renderChars(); }
    if (a === "del") { if (!confirm("Remove " + c.name + " and their samples from your guide?")) return; for (const sm of c.samples || []) { try { await d.removeEntry(sm.file); } catch (er) { } } B.chars.list = B.chars.list.filter(z => z !== c); B.charOpen = null; await charSave(); return renderChars(); }
  }
  async function charChange(e) {
    const t = e.target, c = charCur(); if (!c) return;
    if (t.dataset.cf) { const f = t.dataset.cf; c[f] = f === "aka" ? t.value.split(",").map(z => z.trim()).filter(Boolean) : t.value; await charSave(); if (f === "name" || f === "aka") renderChars(); return; }
    if (t.dataset.sm) { const sm = c.samples.find(z => z.id === t.dataset.sm); if (sm) { sm.label = t.value; await charSave(); } }
  }
  // ======================= proofing: listen back and flag what doesn't match the text =======================
  const PROOF_EVERY = 20;
  const proofMode = () => { const m = Store.settings.proofMode; return m === "live" || m === "stop" ? m : "off"; };
  const proofKind = live => live ? "fast" : (Store.settings.proofModel === "fast" ? "fast" : "careful");
  const proofIgnore = book => new Set([...(book.proofIgnore || []), ...(Store.settings.proofIgnore || [])].map(w => LRProof.norm(w)));
  function wordAtA(list, t) { let w = null; for (const p of list) { if (p[0] > t + 1e-3) break; w = p[1]; } return w; }
  function proofQueue(job) { B.proofQ = (B.proofQ || Promise.resolve()).then(job).catch(e => { console.warn("proof", e); if (!B.proofWarned) { B.proofWarned = 1; toast("The proofer couldn't run: " + e.message + ". It needs an internet connection the first time, to download."); } }); return B.proofQ; }
  if (window.LRProof) LRProof.onProgress = m => { if (!B) return; if (m.done) busyNote(""); else busyNote("Downloading the proofer (first time only)… " + Math.round(100 * m.loaded / m.total) + "%"); };
  // one stretch of audio x, from timeline time a: what words should it hold, what did the model hear, where do they differ
  // Which words a stretch of audio holds is found from the words themselves: the heard words are matched against the
  // text near where we expect to be, and only the matched span is compared. (Going by follow-along's timing alone put
  // the wrong sentences side by side wherever it had drifted: whole correct sentences came back as "extra".)
  async function proofWindow(x, a, ctx, live) {
    const b = a + x.length / LRAudio.RATE, an = ctx.anchors, mask = ctx.mine;
    let wA = wordAtA(an, a), wB = wordAtA(an, b); if (wA == null) wA = ctx.pos0; if (wB == null) wB = ctx.pos1 != null ? ctx.pos1 : wA + 80; wA -= 30; wB += 40;
    const lo = Math.max(0, wA - 6), hi = Math.min(ctx.toks.length - 1, wB + 15), text = [];
    for (let i = lo; i <= hi; i++) if (mask[i]) text.push({ w: ctx.toks[i].w, i });
    if (!text.length) return 0;
    const heard = await LRProof.hear(x, proofKind(live)), hw = LRProof.split(heard);
    const m = LRProof.matches(text, hw);
    if (m.length < Math.max(3, hw.length * 0.35)) return 0;                               // couldn't tell where this is: no guesses
    const i0 = m[0].i, i1 = m[m.length - 1].i;
    const issues = LRProof.align(text.filter(t => t.i >= i0 && t.i <= i1), heard, proofIgnore(ctx.book))
      .filter(it => !(it.kind === "misread" && it.from !== it.to && it.text.split(" ").length > 6 && it.heard.split(" ").length > 6));   // a long mismatch is lost place, not a misread
    let n = 0;
    for (const it of issues) {
      if (ctx.audio.markers.some(mk => mk.proof && mk.proof.from <= it.to && mk.proof.to >= it.from)) continue;
      const near = m.find(z => z.i >= it.from) || m[m.length - 1], t = a + (b - a) * near.h / Math.max(1, hw.length);
      const ctxTxt = ctx.toks.slice(Math.max(0, it.from - 4), it.to + 4).map(z => z.w).join(" ");
      const pre = "Proof";
      const note = it.kind === "missed" ? pre + ": skipped “" + it.text + "”" : it.kind === "extra" ? pre + ": extra “" + it.heard + "”" : pre + ": heard “" + it.heard + "” for “" + it.text + "”";
      ctx.audio.markers.push({ id: Prep.uid(), t, w: it.from, ctx: ctxTxt, note, proof: it, auto: true, done: false }); n++;
    }
    if (n) { ctx.audio.markers.sort((p, q) => p.t - q.t); Store.saveBook(ctx.book); if (B && B.audio === ctx.audio) { applyProofMarks(); renderSide(); renderTransport(); } }
    return n;
  }
  function proofCtx(r) { return { book: B.book, audio: B.audio, toks: B.toks, mine: B.mine, anchors: (r ? r.anchors : []).concat(B.audio.anchors || []).sort((p, q) => p[0] - q[0]), pos0: r ? r.pos0 : 0, pos1: B.f.pos }; }
  // live: every ~20 s of recording (and what's left when you stop)
  function proofLive(r, last) {
    const pf = r.pf; if (!pf || (!last && pf.busy)) return;
    const n = pf.n; if (n < LRAudio.RATE * 1.5) return;
    const x = new Float32Array(n); let o = 0; for (const c of pf.buf) { x.set(c, o); o += c.length; }
    const a = pf.a, keep = Math.min(n, Math.round(LRAudio.RATE * 2)), ctx = proofCtx(r);
    pf.buf = [x.slice(n - keep)]; pf.n = keep; pf.a = a + (n - keep) / LRAudio.RATE;     // two seconds carry over, so a word on the seam isn't lost
    if (last) r.pf = null;
    pf.busy = true;
    proofQueue(async () => { const k = await proofWindow(x, a, ctx, true); pf.busy = false; if (last) proofSummary(r, null); return k; });
  }
  // at stop: the whole take, half a minute at a time
  function proofTake(r) {
    const ctx = proofCtx(r), file = r.file, off = r.clip.off, dur = r.clip.dur, start = r.start;
    if (dur < 1) return;
    proofQueue(async () => {
      const d = await dir(); let n = 0;
      for (let s = 0; s < dur - 0.5; s += 28) { const len = Math.min(30, dur - s); n += await proofWindow(await LRAudio.renderRange(d, [{ file, off: off + s, dur: len, at: 0 }], 0, len), start + s, ctx, false); }
      proofSummary(r, n);
    });
  }
  function proofSummary(r, n) {
    if (!B) return;
    const open = B.audio.markers.filter(m => m.proof && !m.done && m.t >= r.start - 0.5).length;
    if (open) notice("🔎 Proof: " + open + " spot" + (open === 1 ? "" : "s") + " to check in that take, underlined in the text. Tools ▸ Pickups lists them.");
    else if (n != null) notice("🔎 Proof: that take matches your text ✓");
  }
  function applyProofMarks() {
    const ms = $("#ms"); if (!ms) return; ms.querySelectorAll(".w.proof").forEach(e => e.classList.remove("proof")); ms.querySelectorAll(".w.pk").forEach(e => e.classList.remove("pk"));
    for (const m of (B.audio.markers || [])) if (!m.done && !m.slot && (m.range || !m.proof)) { const sw = pkWords(m); if (sw) for (let i = sw.s; i <= sw.e; i++) { const e = ms.querySelector('.w[data-i="' + i + '"]'); if (e) e.classList.add("pk"); } }
    for (const m of (B.audio.markers || [])) if (m.proof && !m.done) for (let i = m.proof.from; i <= m.proof.to; i++) { const e = ms.querySelector('.w[data-i="' + i + '"]'); if (e) { e.classList.add("proof"); e.title = m.note; } }
  }
  function proofIgnoreWord(id) {
    const m = B.audio.markers.find(z => z.id === id); if (!m || !m.proof) return;
    const words = (m.proof.text || "").split(" ").filter(Boolean); if (!words.length) { removeMarker(id); return; }
    const bk = B.book; Store.settings.proofIgnore = [...new Set([...(Store.settings.proofIgnore || []), ...words])]; Store.saveSettings();
    const ig = proofIgnore(bk), hit = z => z.proof && (z.proof.text || "").split(" ").every(w => ig.has(LRProof.norm(w)));
    let k = 0; pushUndo();
    for (const ch of bk.chapters || []) for (const au of Object.values(ch.audio || {})) if (au && au.markers) { const n = au.markers.length; au.markers = au.markers.filter(z => !hit(z)); k += n - au.markers.length; }
    { const n = B.audio.markers.length; B.audio.markers = B.audio.markers.filter(z => !hit(z)); k += n - B.audio.markers.length; }
    Store.saveBook(bk); renderSide(); renderTransport(); applyProofMarks(); drawWave();
    notice("🔎 “" + words.join(" ") + "” won't be flagged again in any of your books." + (k > 1 ? " " + k + " flags removed." : " Flag removed."));
  }

  function addMarker(note) {
    const t = B.rec ? B.rec.clip.at + B.rec.clip.dur : (B.playhead != null ? B.playhead : len());
    const ctx = B.toks.slice(Math.max(0, B.f.pos - 5), B.f.pos + 3).map(x => x.w).join(" ");
    B.audio.markers.push({ id: Prep.uid(), t, w: B.f.pos, ctx, note: note || "", done: false });
    B.audio.markers.sort((a, b) => a.t - b.t);
    Store.saveBook(B.book);
    notice("⚑ " + (note ? note + " · " : "Marker at ") + clock(t) + " — “…" + ctx + "…”");
    renderTransport();
  }

  // ======================= playhead & playback =======================
  function clickWord(i) {
    if (B.rec) return;
    const t = T().timeOfWord(B.audio, i);
    B.f.set(i); prog().pos = B.f.pos; markPos(false);
    B.picked = { i, ci: B.ci, at: Date.now() };          // ⌥R starts the manuscript here (until you next record)
    if (t != null) B.playhead = t;
    Store.saveBook(B.book);
    renderTransport();
  }
  function seek(t) {
    if (B.rec) return;
    B.playhead = Math.max(0, Math.min(len(), t));
    const w = T().wordAt(B.audio, B.playhead); if (w != null) { B.f.set(w); markPos(true); }
    if (B.player.playing) togglePlay(true);
    renderTransport();
  }
  async function togglePlay(restart) {
    if (B.rec) return;
    if (B.player.playing && !restart) { const t = B.player.time; B.player.stop(); if (!B.sel && t != null) B.playhead = t; renderTransport(); drawWave(); return; }   // stops right where it is
    const L = len(); if (!L) return;
    let from = B.sel ? B.sel.a : B.playhead != null ? B.playhead : Math.max(0, L - 10);
    if (from >= L - 0.1) from = Math.max(0, L - 10);
    const to = B.sel ? B.sel.b : L;
    B.player.play(await mix(), from, to, { onEnd: () => B && renderTransport() });
    renderTransport(); setTimeout(startAnim, 150);
  }

  // ======================= editing =======================
  const snap = () => JSON.stringify({ a: B.audio, pos: B.f.pos, ts: trackSet() });
  // up to 80 steps, and never more than about 30 MB of them (a long chapter's timeline is big)
  function pushUndo() { B.undo.push(snap()); let size = B.undo.reduce((a, u) => a + u.length, 0); while (B.undo.length > 1 && (B.undo.length > 80 || size > 3e7)) size -= B.undo.shift().length; B.redo = []; }
  function restore(json) {
    const x = JSON.parse(json);
    B.chap.audio[B.readingAs] = B.audio = T().normalize(x.a);
    if (x.ts) B.book.trackSet[B.readingAs] = x.ts;
    B.f.set(x.pos); prog().pos = B.f.pos; B.sel = null; B.selTake = null; B.track = Math.min(B.track, B.audio.tracks.length - 1);
    Store.saveBook(B.book); markPos(true); loadPeaks(); renderEditBar(); renderTransport();
  }
  async function undo() { if (B.rec && undoDrop()) return; if (B.rec) await stopRecording(); B.player.stop(); if (!B.undo.length) { toast("Nothing to undo."); return; } B.redo.push(snap()); restore(B.undo.pop()); }
  async function redo() { if (B.rec) return; if (!B.redo.length) { toast("Nothing to redo."); return; } B.undo.push(snap()); restore(B.redo.pop()); }
  function edited() { B.selTake = null; Store.saveBook(B.book); renderEditBar(); renderTransport(); if (B.side === "tools") renderSide(); }
  // the clipboard holds every track's audio in the selected range, so duet lines stay with their narration
  function copy() { if (!B.sel || B.rec) return false; B.clip = B.audio.tracks.map((_, ti) => T().extract(B.audio, ti, B.sel.a, B.sel.b)); B.clipLen = B.sel.b - B.sel.a; notice("Copied " + clock(B.clipLen) + "."); renderEditBar(); return true; }
  function cut() { if (!copy()) return; pushUndo(); T().deleteRange(B.audio, B.sel.a, B.sel.b); B.playhead = B.sel.a; B.sel = null; edited(); }
  function deleteSel() { if (!B.sel || B.rec) return; pushUndo(); T().deleteRange(B.audio, B.sel.a, B.sel.b); B.playhead = B.sel.a; B.sel = null; edited(); }
  function paste(over) {
    if (!B.clip || B.rec) return;
    const at = B.playhead != null ? B.playhead : len();
    pushUndo();
    while (B.audio.tracks.length < B.clip.length) B.audio.tracks.push({ clips: [] });
    if (over) B.clip.forEach((cl, ti) => { if (cl.length) T().overwrite(B.audio, ti, cl, at); });
    else { T().insertGap(B.audio, at, B.clipLen); B.clip.forEach((cl, ti) => { for (const c of cl) B.audio.tracks[ti].clips.push(Object.assign({}, c, { at: c.at + at })); B.audio.tracks[ti].clips.sort((x, y) => x.at - y.at); }); }
    B.playhead = at + B.clipLen; edited();
  }
  function splitHere() { if (B.rec) return; const t = B.playhead; if (t == null) { toast("Click the waveform to place the playhead first."); return; } pushUndo(); T().splitAt(B.audio, B.track, t); edited(); }
  function selectAll() { if (B.rec || !len()) return; B.sel = { a: 0, b: len() }; renderEditBar(); renderTransport(); }
  function nextTrack() { if (B.rec) return; B.track = (B.track + 1) % B.audio.tracks.length; renderEditBar(); renderTransport(); }
  // tracks belong to the book: adding one adds it to every chapter
  function addTrack(quiet) {
    const ts = trackSet(); if (ts.length >= MAX_TRACKS) { if (!quiet) toast("Six tracks is the limit."); return false; }
    if (!quiet) pushUndo();
    ts.push({ name: "Track " + (ts.length + 1), vol: 0, mute: false, solo: false });
    B.book.chapters.forEach(c => { if (c.audio && c.audio[B.readingAs]) { const a = T().normalize(c.audio[B.readingAs]); while (a.tracks.length < ts.length) a.tracks.push({ clips: [] }); } });
    while (B.audio.tracks.length < ts.length) B.audio.tracks.push({ clips: [] });
    if (!quiet) { B.track = ts.length - 1; edited(); }
    return true;
  }
  function removeTrack(ti) {
    const ts = trackSet(); if (ts.length <= 1) return;
    const used = B.book.chapters.some(c => c.audio && c.audio[B.readingAs] && (T().normalize(c.audio[B.readingAs]).tracks[ti] || { clips: [] }).clips.length);
    if (!confirm(`Remove track ${ti + 1} (“${ts[ti].name}”) from every chapter?${used ? " Its audio goes with it (Undo brings it back in this chapter)." : ""}`)) return;
    pushUndo();
    ts.splice(ti, 1);
    B.book.chapters.forEach(c => { if (c.audio && c.audio[B.readingAs]) T().normalize(c.audio[B.readingAs]).tracks.splice(ti, 1); });
    B.track = Math.min(B.track, ts.length - 1); edited();
  }

  // ======================= effects: apply, preview, arm, repeat =======================
  const RATE = () => LRAudio.RATE;
  function fxTarget(ti) {
    if (B.sel) return { ti, a: B.sel.a, b: B.sel.b };
    if (B.selTake) { const c = B.audio.tracks[B.selTake.ti].clips[B.selTake.ci]; if (c) return { ti: B.selTake.ti, a: c.at, b: c.at + c.dur }; }
    const L = T().trackLen(B.audio.tracks[ti]); return L ? { ti, a: 0, b: L } : null;
  }
  const fxTi = () => Math.min(B.fxTrack != null ? B.fxTrack : B.track, B.audio.tracks.length - 1);
  // progress lines ("Splicing…", "Checking…") — hidden while recording, and if you've switched them off
  function busyNote(txt) { B.busyTxt = txt; const n = $("#bd-busy"); if (n) n.textContent = txt && Store.settings.progressNotes !== false && !B.rec ? txt : ""; }
  // process [a, b) of one track and lay the result over it as a new file; tails ring on into silence, never over the next take
  async function processRegion(list, tgt) {
    const d = await dir(), tr = B.audio.tracks[tgt.ti], dur = tgt.b - tgt.a, R = RATE();
    const dry = await LRAudio.renderRange(d, tr.clips, tgt.a, dur);
    const y = await LRFx.runList(list, dry, R, q => busyNote(LRFx.KINDS[list[0].k].name + "… " + Math.round(q * 100) + "%"));
    // the tail may only ring into silence: stop at the next audio on this track after the passage (including a take that runs past it)
    const next = tr.clips.filter(c => c.at + c.dur > tgt.b + 1e-3).reduce((m, c) => Math.min(m, Math.max(c.at, tgt.b)), Infinity);
    const room = Math.max(0, Math.min(LRFx.tailOf(list), next - tgt.b)), n = Math.min(y.length, Math.round((dur + room) * R));
    const fade = Math.min(n, Math.round(R * 0.03)); for (let i = 0; i < fade; i++) y[n - 1 - i] *= i / fade;   // no click where a tail is cut
    const name = "fx-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + "-" + Math.random().toString(36).slice(2, 5) + ".wav";
    const w = await LRAudio.WavWriter.create(d, name, R);
    for (let o = 0; o < n; o += R * 2) w.push(y.slice(o, Math.min(n, o + R * 2)));
    await w.close(); B.peaks[name] = { mm: w.mm };
    return { file: name, off: 0, dur: n / R, at: 0, fx: list.map(e => e.k) };
  }
  // ---- Remove effect: an effect clip keeps a note of the audio it covers (times from the start of its own file), so the
  // original can go back at any time, also after reopening. A piece of a trimmed or cut effect restores just its part. ----
  function underOf(ti, a, b) {
    const out = [];
    for (const c of B.audio.tracks[ti].clips) {
      const s = Math.max(a, c.at), e = Math.min(b, c.at + c.dur); if (e - s <= 1e-3) continue;
      const k = Object.assign({}, c, { off: c.off + (s - c.at), dur: e - s, at: s - a }); if (s > c.at + 1e-3) delete k.fi; if (e < c.at + c.dur - 1e-3) delete k.fo; out.push(k);
    }
    return out;
  }
  // the audio under this piece of an effect clip, where it sits on the timeline
  function piecesUnder(c) {
    return (c.under || []).filter(u => u.at < c.off + c.dur - 1e-3 && u.at + u.dur > c.off + 1e-3).map(u => {
      const s = Math.max(u.at, c.off), e = Math.min(u.at + u.dur, c.off + c.dur), k = Object.assign({}, u, { off: u.off + (s - u.at), dur: e - s, at: c.at + (s - c.off) });
      if (s > u.at + 1e-3) delete k.fi; if (e < u.at + u.dur - 1e-3) delete k.fo; return k;
    });
  }
  function removeFx(ti, ci, all) {
    if (B.rec || B.busy) return; const tr = B.audio.tracks[ti], c = tr && tr.clips[ci]; if (!c || !c.fx) return;
    if (!c.under) { toast("That effect went on before effects could be taken off here. Ask Claude to put the original back from a backup."); return; }
    pushUndo();
    let back = piecesUnder(c);
    if (all) for (let guard = 0; guard < 20 && back.some(k => k.fx && k.under); guard++) back = back.flatMap(k => k.fx && k.under ? piecesUnder(k) : [k]);
    tr.clips.splice(ci, 1); back.forEach(k => tr.clips.push(k)); tr.clips.sort((x, y) => x.at - y.at);
    B.selTake = null; edited(); renderLineEd();
    notice("🎛 " + (all ? "All effects taken off" : (c.fx || []).map(k => (LRFx.KINDS[k] || { name: k }).name).join(" + ") + " taken off") + ": the original is back. ⌘Z puts the effect back.");
  }
  // the pop-up's row for a take with an effect on it
  function fxHtml(c, dis) {
    if (!c || !c.fx) return "";
    const names = c.fx.map(k => (LRFx.KINDS[k] || { name: k }).name).join(" + "), deeper = (c.under || []).some(u => u.fx);
    const b = (a, t, tip) => `<button class="stu-btn" data-le="${a}" title="${esc(tip)}" ${dis}>${t}</button>`;
    return `<div class="le-row"><span class="stu-note">🎛 ${esc(names)} applied${deeper ? " (on top of another effect)" : ""}</span>${b("fxhear", "▶ Play", "Hear it in place")}${c.under ? b("fxoff", "Remove effect", "Put the take back as it was before this effect") + (deeper ? b("fxall", "Remove all effects", "Back to the raw recording") : "") : `<span class="stu-note">(applied before effects could be taken off here)</span>`}</div>`;
  }
  async function applyFx(list, tgt) {
    if (B.rec || B.busy) return;
    tgt = tgt || fxTarget(fxTi());
    if (!tgt || !T().extract(B.audio, tgt.ti, tgt.a, tgt.b).length) { toast("There's no audio there on track " + ((tgt ? tgt.ti : fxTi()) + 1) + " to change."); return; }
    stopPreview(); B.player.stop(); B.busy = "fx"; renderSide();
    try {
      const clip = await processRegion(list, tgt);
      clip.under = underOf(tgt.ti, tgt.a, tgt.a + clip.dur);   // what it covers, so Remove effect can put it back
      pushUndo(); T().overwrite(B.audio, tgt.ti, [clip], tgt.a);
      B.lastFx = list.map(e => ({ k: e.k, p: Object.assign({}, e.p) })); B.sel = { a: tgt.a, b: tgt.a + clip.dur }; B.track = tgt.ti;
      notice("🎛 " + list.map(e => LRFx.KINDS[e.k].name).join(" + ") + " applied. Click the take any time to remove it.");
    } catch (e) { console.error(e); toast("That effect failed: " + e.message); }
    B.busy = null; busyNote(""); edited(); renderSide();
  }
  function fxLast() {
    if (!B.lastFx) { toast("Apply an effect from Tools → Effects first; then " + kl("fxLast") + " repeats it."); return; }
    let tgt = null; const ti = B.track;
    if (B.sel || B.selTake) tgt = fxTarget(ti);
    else { const ci = T().clipAt(B.audio, ti, B.playhead != null ? B.playhead : -1); if (ci >= 0) { const c = B.audio.tracks[ti].clips[ci]; tgt = { ti, a: c.at, b: c.at + c.dur }; } }
    if (!tgt) { toast("Select a passage, or put the playhead on a take, then press " + kl("fxLast") + "."); return; }
    applyFx(B.lastFx, tgt);
  }
  function armFx(kind, on) {
    const st = trackSet()[fxTi()]; st.armed = (st.armed || []).filter(e => e.k !== kind);
    if (on) { st.armed.push({ k: kind, p: Object.assign({}, B.fxp[kind]) }); notice("⏻ " + LRFx.KINDS[kind].name + " armed on " + (st.name || "track " + (fxTi() + 1)) + ": new takes there get it when you press Stop."); }
    Store.saveBook(B.book); renderSide(); renderHeads();
  }
  async function previewFx(kind) {
    if (B.preview) { const was = B.preview.k; stopPreview(); renderSide(); if (was === kind) return; }
    const tgt = fxTarget(fxTi()); if (!tgt) { toast("There's no audio on track " + (fxTi() + 1) + " to preview."); return; }
    B.player.stop(); B.busy = "preview"; renderSide();
    try {
      const a = tgt.a, b = Math.min(tgt.b, tgt.a + 20), list = [{ k: kind, p: Object.assign({}, B.fxp[kind]) }];
      const dry = await LRAudio.renderRange(await dir(), B.audio.tracks[tgt.ti].clips, a, b - a);
      const y = await LRFx.runList(list, dry, RATE(), q => busyNote("Preparing preview… " + Math.round(q * 100) + "%"));
      const ctx = new AudioContext({ sampleRate: RATE() }), buf = ctx.createBuffer(1, y.length, RATE()); buf.copyToChannel(y, 0);
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
      B.preview = { k: kind, ctx }; src.onended = () => { if (B && B.preview && B.preview.ctx === ctx) { stopPreview(); renderSide(); } };
    } catch (e) { toast("Preview failed: " + e.message); }
    B.busy = null; busyNote(""); renderSide();
  }
  function stopPreview() { if (B && B.preview) { B.preview.ctx.close().catch(() => {}); B.preview = null; } }
  // armed effects run on each new take when you press Stop
  async function processArmed(file) {
    const ts = trackSet(); let done = 0;
    for (let ti = 0; ti < B.audio.tracks.length; ti++) {
      const list = (ts[ti] || {}).armed || []; if (!list.length) continue;
      const tr = B.audio.tracks[ti];
      for (const c of tr.clips.filter(c => c.file === file)) {
        B.fxBusy = ti; drawWave();     // a small "🎛 …" on the take's label while it works, nothing else
        const nc = await processRegion(list, { ti, a: c.at, b: c.at + c.dur });
        Object.assign(c, { file: nc.file, off: 0, dur: nc.dur, fx: nc.fx, src: { file: file, off: c.off, dur: c.dur } });
        done++;
      }
    }
    B.fxBusy = null; busyNote(""); if (B) drawWave();
    return done;
  }
  function chainChanged() { if (B.player.playing) { B.playhead = B.player.time; togglePlay(true); } }
  function savePreset() {
    const st = trackSet()[fxTi()], name = (prompt("Name this voice preset (it saves the track's armed effects and track sound):", st.name || "") || "").trim(); if (!name) return;
    const ps = Store.settings.fxPresets = Store.settings.fxPresets || {};
    ps[name] = { armed: JSON.parse(JSON.stringify(st.armed || [])), chain: JSON.parse(JSON.stringify(LRFx.chainOf(st))) };
    Store.saveSettings(); renderSide(); notice("Saved the voice preset “" + name + "”.");
  }
  // a saved voice's effects, run now on a clip that's already recorded (the selection, or the take at the playhead)
  function applyPreset(name) {
    const pr = (Store.settings.fxPresets || {})[name]; if (!pr) return;
    const list = (pr.armed || []).map(e => ({ k: e.k, p: Object.assign({}, e.p) })).filter(e => LRFx.KINDS[e.k]);
    if (!list.length) { toast("“" + name + "” is all track sound, no effects to run: click its name to put it on a track (it applies to everything there)."); return; }
    let tgt = null; const ti = B.track;
    if (B.sel || B.selTake) tgt = fxTarget(ti);
    else { const ci = T().clipAt(B.audio, ti, B.playhead != null ? B.playhead : -1); if (ci >= 0) { const c = B.audio.tracks[ti].clips[ci]; tgt = { ti, a: c.at, b: c.at + c.dur }; } }
    if (!tgt) { toast("Select a passage, or put the playhead on a take, then press ▶ Apply."); return; }
    return applyFx(list, tgt);
  }
  function loadPreset(name) {
    const pr = (Store.settings.fxPresets || {})[name]; if (!pr) return;
    const st = trackSet()[fxTi()]; st.armed = JSON.parse(JSON.stringify(pr.armed || [])); st.chain = JSON.parse(JSON.stringify(pr.chain || LRFx.CHAIN_DEFAULT()));
    Store.saveBook(B.book); chainChanged(); renderSide(); renderHeads(); notice("“" + name + "” is on " + (st.name || "track " + (fxTi() + 1)) + ".");
  }

  // ======================= duets: the co-narrator's lines =======================
  // A "run" is a stretch of one reader's words with nobody else's in between. The chapter's narrator is the lead: they
  // record straight through and their co-narrator's runs drop in as lines. The co-narrator records their runs and sends
  // them: each run is cut from their recording by its word timing and the pauses around it.
  // a timeline built from everyone's shares gets the lead's view (to drop in the cast who don't use the Lamp Room)
  const amLead = () => (Prep.readerOf("n", B.chap, B.book) || B.readingAs) === B.readingAs || assembled();
  const runKey = x => x.r + ":" + x.from;
  function runsOf(pred) {
    const out = []; let cur = null;
    B.toks.forEach((t, i) => {
      const r = pred(i, t);
      if (r && cur && cur.r === r && cur.to === i - 1) cur.to = i;
      else if (r) { cur = { r, from: i, to: i }; out.push(cur); } else cur = null;
    });
    out.forEach(x => { x.text = B.toks.slice(x.from, x.to + 1).map(t => t.w).join(" "); x.words = x.to - x.from + 1; });
    return out;
  }
  // other readers' runs (what the lead waits for)
  // every reader's runs, mine included (what the editor assembles from)
  function everyoneRuns() { return runsOf((i, t) => Prep.readerOf(t.part, B.chap, B.book)); }
  function allRuns() { if (!B.runsCache || B.runsCache.v !== B.toks) B.runsCache = { v: B.toks, runs: runsOf((i, t) => B.mine[i] ? null : Prep.readerOf(t.part, B.chap, B.book)) }; return B.runsCache.runs; }
  // what I bring in by hand: everyone else's lines — or, in a timeline built from shares, only the cast outside the Lamp Room (the rest came in the shares)
  function theirRuns() { const r = allRuns(); return assembled() ? r.filter(x => outsideCast(x.r)) : r; }
  // my runs (what a co-narrator sends) — only in a chapter someone else narrates
  function myRuns() { return runsOf((i) => B.mine[i] ? B.readingAs : null); }
  const duetData = () => (B.audio.duet = B.audio.duet || {});
  const lineFor = x => ((duetData()[x.r] || {}).lines || []).find(l => l.from === x.from);
  function placedClip(x) {
    for (let ti = 0; ti < B.audio.tracks.length; ti++) { const ci = B.audio.tracks[ti].clips.findIndex(c => c.line && c.line.r === x.r && c.line.from === x.from); if (ci >= 0) return { ti, ci }; }
    return null;
  }
  // ---- splice check: is every co-narrator line in, and does each one look like its line? (no listening needed) ----
  // A line far too short for its words is a sliver; far too long has swallowed its neighbours; mostly quiet is no reading;
  // two lines on top of each other, or out of the text's order, are in the wrong place. (Follow-along's word timing around a
  // splice isn't steady enough to judge placement by, so that isn't used.)
  const spQuiet = {};      // file|off|dur → share of the piece that's voiced (worked out in the background)
  function spliceCheck() {
    const runs = theirRuns(), warns = [], A = B.audio; let ok = 0, missing = 0, waiting = 0;
    // a line can be in several pieces (split at its pauses, or parts of different takes): judge the line, not each piece
    const all = []; A.tracks.forEach(t => t.clips.forEach(c => { if (c.line) all.push(c); }));
    const groups = runs.map((x, i) => ({ x, i, cs: all.filter(c => c.line.r === x.r && c.line.from === x.from) })).filter(g => g.cs.length);
    for (const [i, x] of runs.entries()) {
      const g = groups.find(q => q.x === x);
      if (!g) { if (lineFor(x)) waiting++; else missing++; continue; }
      const n = Math.max(1, x.to - x.from + 1), dur = g.cs.reduce((s2, c) => s2 + c.dur, 0), why = [];
      if (n >= 3 && dur < 0.5 + 0.15 * n) why.push("sliver: " + dur.toFixed(1) + " s for " + n + " words");
      if (dur > 4.5 + 0.8 * n) why.push("too long: " + dur.toFixed(1) + " s for " + n + " word" + (n === 1 ? "" : "s") + " (has it swallowed the next line?)");
      const qs = g.cs.map(c => spQuiet[c.file + "|" + c.off + "|" + c.dur]);
      if (qs.every(q => q != null)) { const v = g.cs.reduce((s2, c, k) => s2 + qs[k] * c.dur, 0) / Math.max(0.01, dur); if (v < 0.15) why.push("mostly quiet (" + Math.round(v * 100) + "% voiced)"); }
      if (groups.some(o => o !== g && o.cs.some(c => g.cs.some(k => c.at < k.at + k.dur - 0.3 && c.at + c.dur > k.at + 0.3)))) why.push("on top of another line");
      if (why.length) warns.push({ i, x, at: Math.min(...g.cs.map(c => c.at)), why }); else ok++;
    }
    // out of order: their lines should come in the order of the text
    const first = g => Math.min(...g.cs.map(c => c.at)), byT = groups.slice().sort((p, q) => first(p) - first(q));
    byT.forEach((g, k) => { if (k && g.x.from < byT[k - 1].x.from) { const w = warns.find(v => v.x === g.x); if (w) w.why.push("out of order"); else { warns.push({ i: g.i, x: g.x, at: first(g), why: ["out of order"] }); ok--; } } });
    warns.sort((p, q) => p.i - q.i);
    return { total: runs.length, ok, warns, missing, waiting, quietDone: all.every(c => spQuiet[c.file + "|" + c.off + "|" + c.dur] != null) };
  }
  let spBusy = false;
  async function spliceQuietFill() {
    if (spBusy || !B) return; spBusy = true; let any = false;
    try {
      const d = await dir().catch(() => null); if (!d) return;
      const pieces = []; B.audio.tracks.forEach(t => t.clips.forEach(c => { if (c.line) pieces.push(c); }));
      for (const c of pieces) {
        const k = c.file + "|" + c.off + "|" + c.dur; if (spQuiet[k] != null) continue;
        try {
          const f = await (await d.getFileHandle(c.file)).getFile(), h = await LRAudio.wavInfo(f), y = await LRAudio.readPCM(f, c.off || 0, c.dur);
          const win = Math.max(1, Math.round(h.rate / 100)); let v = 0, t = 0;
          for (let a = 0; a + win <= y.length; a += win) { let e = 0; for (let j = a; j < a + win; j++) e += y[j] * y[j]; t++; if (Math.sqrt(e / win) > 0.01) v++; }
          spQuiet[k] = t ? v / t : 0; any = true;
        } catch (e) { spQuiet[k] = 1; }
        if (!B) return;
      }
    } finally { spBusy = false; }
    if (any && B && B.tab === "duet") renderSide();
  }
  function spliceSummary(st) {
    if (!st.total) return "";
    const bits = [st.ok + " ✓"]; if (st.warns.length) bits.push(st.warns.length + " ⚠"); if (st.missing) bits.push(st.missing + " not arrived"); if (st.waiting) bits.push(st.waiting + " not spliced");
    return "Splices: " + bits.join(" · ");
  }
  function spliceCheckHtml() {
    const st = spliceCheck(); if (!st.total || !(st.ok + st.warns.length)) return "";
    if (!st.quietDone) setTimeout(spliceQuietFill, 0);
    const clean = !st.warns.length && !st.missing && !st.waiting;
    return `<div class="bd-sec splice-check"><details data-spcheck ${Store.lsGet("lr-spcheck") === "1" ? "open" : ""}><summary><b>${clean ? "✓" : "⚠"} Splice check</b> <span class="muted">${esc(spliceSummary(st))}${st.quietDone ? "" : " · checking loudness…"}</span></summary>
      ${st.warns.length ? st.warns.map(w => `<div class="co-line"><span class="n">${w.i + 1}</span><span>${esc(qt(short(w.x.text, 14)))}<br><i class="warn-t">${esc(w.why.join(" · "))}</i></span><span class="fx-chips"><button class="stu-btn" data-p="sphear:${w.i}" title="Play from just before this line, through the join">▶ Hear</button></span></div>`).join("")
        : clean ? `<div class="stu-note">Every line is in, in order, and looks like its line. Still worth a listen where it matters, but nothing stands out.</div>` : ""}
      ${theirRuns().map((x, i) => [x, i]).filter(([x]) => !placedClip(x) && lineFor(x)).map(([x, i]) => `<div class="co-line"><span class="n">${i + 1}</span><span>${esc(qt(short(x.text, 14)))}<br><i>arrived, not spliced: put the playhead in the pause where it goes, then Place</i></span><span class="fx-chips"><button class="stu-btn" data-p="lin:${i}" ${B.rec || B.busy ? "disabled" : ""}>Place</button></span></div>`).join("")}</details></div>`;
  }
  const slotOf = x => B.audio.markers.find(m => m.slot && m.slot.r === x.r && m.slot.from === x.from);
  function coTrack(r) {
    const ts = trackSet(); let i = ts.findIndex((t, k) => k > 0 && t.name === r);
    if (i < 0) { i = ts.findIndex((t, k) => k > 0 && /^Track \d+$/.test(t.name || "") && !(B.audio.tracks[k] || { clips: [] }).clips.length); if (i >= 0) ts[i].name = r; }
    if (i < 0) { if (!addTrack(true)) return -1; i = ts.length - 1; ts[i].name = r; }
    return i;
  }
  const duetOpt = k => { const o = Store.settings.duet || {}; return o[k] !== false; };
  function setDuetOpt(k, v) { Store.settings.duet = Store.settings.duet || {}; Store.settings.duet[k] = v; Store.saveSettings(); }
  // hear a line in the headphones
  async function playLine(l, onEnd, key) {
    stopLine(); if (key) { B.audKey = key; paintAud(); }
    try {
      const x = await LRAudio.renderRange(await dir(), l.clips || [{ file: l.file, off: l.hin || 0, dur: l.dur, at: 0 }], 0, l.dur);
      const ctx = new AudioContext({ sampleRate: LRAudio.RATE }), buf = ctx.createBuffer(1, x.length, LRAudio.RATE); buf.copyToChannel(x, 0);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const gn = ctx.createGain(); gn.gain.value = coVol(); src.connect(gn); gn.connect(ctx.destination); src.start();   // their line, at your headphone level
      B.coPlay = ctx; src.onended = () => { if (B && B.coPlay === ctx) stopLine(); onEnd && onEnd(); };
    } catch (e) { toast("Couldn't play that line: " + e.message); }
  }
  function stopLine() { if (B && B.coPlay) { B.coPlay.close().catch(() => {}); B.coPlay = null; } if (B && B.audKey && !String(B.audKey).startsWith("sm:")) { B.audKey = null; paintAud(); } }
  // a ▶ button that turns into ■ while its clip plays: one clip at a time
  const audBtn = (key, attr, tip) => `<button class="stu-btn${B.audKey === key ? " on" : ""}" ${attr} data-aud="${esc(key)}" title="${B.audKey === key ? "Stop" : tip || "Listen"}">${B.audKey === key ? "■" : "▶"}</button>`;
  function paintAud() { document.querySelectorAll("[data-aud]").forEach(b => { const on = b.dataset.aud === (B && B.audKey); b.textContent = on ? "■" : "▶"; b.classList.toggle("on", on); b.title = on ? "Stop" : (b.dataset.tip || "Listen"); }); }
  function stopSample() { if (B && B.charAudio) { B.charAudio.pause(); B.charAudio = null; } if (B && B.audKey && String(B.audKey).startsWith("sm:")) { B.audKey = null; paintAud(); } }
  function toggleAud(key, start) { const was = B.audKey === key; stopLine(); stopSample(); if (was) return; B.audKey = key; paintAud(); start(); }
  function duetBanner(title, text, secs, go) {
    let b = $("#duet-banner"); if (b) b.remove();
    const mode = Store.settings.duetCues || "full"; if (mode === "off") return null;
    b = document.createElement("div"); b.id = "duet-banner"; b.className = "duet-banner" + (go ? " go" : "") + (mode === "small" ? " small" : "");
    b.innerHTML = `<b>${esc(title)}</b>${text ? `<i>${esc(text)}</i>` : ""}${secs ? `<div class="db-bar"><span style="animation-duration:${secs}s"></span></div>` : ""}`;
    document.body.appendChild(b);
    clearTimeout(B.bannerT); B.bannerT = setTimeout(() => b.remove(), (secs || 2.2) * 1000);
    return b;
  }
  const short = (t, n) => { const w = t.split(" "); return w.length > n ? w.slice(0, n).join(" ") + "…" : t; };
  const qt = t => /^[“"‘']/.test(t) ? t : "“" + t + "”";

  // ---- while recording: drop their line in when you've read up to it and gone quiet ----
  function duetLive() {
    const r = B.rec; if (!r || r.paused || !amLead()) return;
    const cn = r.coNow; if (cn && !cn.skipped && B.f.pos >= cn.pos0 + 2) skipLine(cn.speak != null ? cn.speak : null, true);   // you've read on two words since it dropped
    if (!duetOpt("auto")) return;
    const now = r.clip.at + r.clip.dur;
    if (B.turnAt != null && r.loud > B.turnAt + 0.15) { const bn = $("#duet-banner.go"); if (bn) bn.remove(); B.turnAt = null; }
    if (r.coUntil && now < r.coUntil + 0.2) return;
    const pos = B.f.pos, x = theirRuns().find(x => x.from >= r.pos0 && x.from < pos && !r.handled.has(runKey(x)) && !placedClip(x));
    if (!x) return;
    const l = lineFor(x);
    if (!l) { liveSlot(x, Math.max(r.start, now - SYNC_LAT)); return; }
    if (now - Math.max(r.loud || 0, r.start) < 0.35) return;              // wait until you stop talking
    liveDrop(x, l, Math.min(now, Math.max(r.start, (r.loud || r.start) + 0.3)));
  }
  function liveDrop(x, l, t) {
    const r = B.rec; r.handled.add(runKey(x));
    const ti = coTrack(x.r); if (ti < 0 || ti === r.track) { toast("Their lines need a track of their own: record on track 1 and keep a track free for " + x.r + "."); return; }
    T().overwrite(B.audio, ti, [{ file: l.file, off: l.hin || 0, dur: l.dur, at: 0, line: { r: x.r, from: x.from } }], t);
    r.coUntil = t + l.dur;
    r.drops = r.drops || []; const drop = { t, dur: l.dur, ti, speak: null, x, pos0: B.f.pos }; r.drops.push(drop); r.coNow = drop;
    const sl = slotOf(x); if (sl) B.audio.markers = B.audio.markers.filter(m => m !== sl);
    if (window.LRCele) LRCele.comboHold(l.dur * 1000 + 6000);
    duetBanner(x.r.toUpperCase() + " · " + l.dur.toFixed(1) + " s", qt(short(x.text, 14)), l.dur);
    const yourTurn = () => { if (B && B.rec === r) { const nx = B.toks.slice(x.to + 1).findIndex((_, k) => B.mine[x.to + 1 + k]); const w = nx >= 0 ? B.toks.slice(x.to + 1 + nx, x.to + 1 + nx + 6).map(t => t.w).join(" ") : ""; duetBanner("YOUR TURN", w ? "“" + w + "…”" : "", turnSecs(), true); B.turnAt = r.clip.at + r.clip.dur; } if (r.coNow === drop) r.coNow = null; };
    drop.yourTurn = yourTurn;
    const bn = $("#duet-banner"); if (bn) { bn.classList.add("skippable"); bn.onclick = () => skipLine(); bn.insertAdjacentHTML("beforeend", `<div class="db-skip">Space or click to skip</div>`); }
    if (duetOpt("hear")) playLine(l, () => { if (!drop.skipped) yourTurn(); }); else drop.timer = setTimeout(() => { if (!drop.skipped) yourTurn(); }, l.dur * 1000);
    renderTransport();
  }
  // Space or a click while their line plays: carry on now. When you stop, your audio after this moment moves along by the
  // part you didn't wait for, so the chapter comes out exactly as if you'd waited.
  // at: when you started reading again (defaults to now, or to when you first spoke over it if that was earlier)
  function skipLine(at, auto) {
    const r = B && B.rec, d = r && r.coNow; if (!d || d.skipped) return false;
    const now = r.clip.at + r.clip.dur;
    let t = at != null ? at : now; if (at == null && d.speak != null && d.speak < t) t = d.speak;
    t = Math.max(d.t + 0.05, Math.min(now, t));
    const remain = d.t + d.dur - t; if (remain < 0.05) return false;
    d.skipped = true; clearTimeout(d.timer); stopLine();
    (r.skips = r.skips || []).push({ at: t, need: remain, ti: d.ti });
    r.coUntil = now; if (r.coNow === d) r.coNow = null;
    const bn = $("#duet-banner"); if (bn) bn.remove();
    if (auto) duetBanner("CARRY ON", "their line keeps its place; you land after it", 1.2, true); else d.yourTurn && d.yourTurn();
    return true;
  }
  const notice = m => { if (window.note) window.note(m); };
  const coVol = () => { const v = (Store.settings.duet || {}).vol; return v == null ? 0.6 : Math.max(0, Math.min(1, v)); };
  const turnSecs = () => { const v = (Store.settings.duet || {}).turn; return v == null ? 0.8 : Math.max(0.3, Math.min(3, v)); };
  // ⤓ Place: the line's take goes in at the playhead (snapped to the pause there), with room made for it. A line that's
  // already in comes out of its old spot first (the gap closes where nothing else plays), so this moves it.
  async function placeAt(x, noUndo) {
    if (!x || B.rec || B.busy) return; const l = lineFor(x); if (!l) return;
    if (!noUndo) pushUndo();
    // placing never takes another clip out: if the line is in somewhere already, both stay (its pop-up says so)
    let t = B.playhead != null ? B.playhead : len(); const p = placedClip(x);
    t = await spliceAt(x, l, t, true); B.playhead = t + l.dur + 0.3; edited(); renderSide();
    if (p) twiceNote(x, t);
  }
  function twiceNote(x, t) {
    const o = B.audio.tracks.flatMap(z => z.clips).find(c => c.line && c.line.r === x.r && c.line.from === x.from && Math.abs(c.at - t) > 0.05);
    if (o) notice("“" + short(x.text, 8) + "” is in twice now: the other is at " + clock(o.at) + ". Nothing was taken out; click either clip to Take that one out.");
  }
  // Skip this spot: a C pressed by accident dropped a line where none belongs, so each line after it sits one spot early.
  // This spot is cleared (its gap closes where nothing else plays) and this line and the ones after it each move down into
  // the next spot, sized to fit, up to the end of the chapter or a clip you pick. The last of them has no spot left (the
  // C where it belonged had nothing to drop, so the spot was never kept): it comes out, to ⤓ Place. Pickups stay put.
  function skipSpot(c, upTo) {
    if (!c || !c.line || B.rec || B.busy) return;
    const r = c.line.r, isPk = z => z.pk || /^pk-/.test(z.file || "");
    const all = []; B.audio.tracks.forEach((t, ti) => t.clips.forEach(z => { if (z.line && z.line.r === r && !isPk(z) && z.at >= c.at - 1e-3) all.push({ ti, z }); }));
    all.sort((a, b) => a.z.at - b.z.at);
    let chain = all; if (upTo) { const k = all.findIndex(o => o.z === upTo); if (k < 1) { toast("Pick one of their clips after this one."); return; } chain = all.slice(0, k + 1); }
    if (chain.length < 2) { toast("There's no spot after this one to move into."); return; }
    pushUndo();
    const lines = chain.map(o => o.z.line.from), out = theirRuns().find(z => z.r === r && z.from === lines[lines.length - 1]);
    for (let i = chain.length - 1; i >= 1; i--) {                 // latest first, so a resize never moves an earlier one
      const { ti, z } = chain[i], ci = B.audio.tracks[ti].clips.indexOf(z), x = theirRuns().find(q => q.r === r && q.from === lines[i - 1]), l = x && lineFor(x);
      if (ci < 0) continue; z.line = { r, from: lines[i - 1] }; if (l) swapClip(ti, ci, l);
    }
    const first = chain[0], fi = B.audio.tracks[first.ti].clips.indexOf(first.z);
    if (fi >= 0) { B.audio.tracks[first.ti].clips.splice(fi, 1); const shared = B.audio.tracks.some((_, k) => T().extract(B.audio, k, first.z.at, first.z.at + first.z.dur).length); if (!shared) T().deleteRange(B.audio, first.z.at, first.z.at + first.z.dur); }
    B.selTake = null; B.skipPick = null; edited(); renderSide(); renderEditBar(); renderTransport();
    notice("⤵ Moved " + (chain.length - 1) + " line" + (chain.length === 2 ? "" : "s") + " down one spot." + (out ? " “" + short(out.text, 8) + "” is out: click where it goes and ⤓ Place it." : "") + " ⌘Z puts it all back.");
  }
  // Put here instead: the clip you clicked is the wrong line. The right line's take goes where it sits (what follows moves to
  // fit its length); if that line was in somewhere else, it comes out of there (the gap closes where nothing else plays).
  // The line that was here is left out, to ⤓ Place where it belongs.
  function putHere(c, to) {
    if (!c || !c.line || B.rec || B.busy) return;
    const r = c.line.r, was = theirRuns().find(z => z.r === r && z.from === c.line.from), y = theirRuns().find(z => z.r === r && z.from === to), ly = y && lineFor(y);
    if (!ly) { toast("That line has no take yet."); return; }
    pushUndo();
    const py = placedClip(y), other = py && B.audio.tracks[py.ti].clips[py.ci];   // if it's in elsewhere, that stays (flagged in twice)
    let ti = -1, ci = -1; B.audio.tracks.forEach((t, k) => { const i = t.clips.indexOf(c); if (i >= 0) { ti = k; ci = i; } });
    if (ti < 0) return;
    c.line = { r, from: to }; swapClip(ti, ci, ly);
    B.selTake = { ti, ci: B.audio.tracks[ti].clips.findIndex(z => z.line && z.line.r === r && z.line.from === to) };
    edited(); renderSide(); renderEditBar(); renderTransport();
    notice("“" + short(y.text, 8) + "” is in here now" + (was ? "; “" + short(was.text, 6) + "” is out, to ⤓ Place where it belongs" : "") + (other && other !== c ? ". It's also in at " + clock(other.at) + " (nothing was taken out: click either to Take that one out)" : "") + ". ⌘Z puts it back.");
  }
  // Take that one out (a line in twice): only that clip goes; its silence stays, flagged, so nothing else moves
  function twinOut(c) {
    if (!c || !c.line || B.rec || B.busy) return;
    let ti = -1, ci = -1; B.audio.tracks.forEach((t, k) => { const i = t.clips.indexOf(c); if (i >= 0) { ti = k; ci = i; } }); if (ti < 0) return;
    const x = theirRuns().find(z => z.r === c.line.r && z.from === c.line.from);
    pushUndo(); B.audio.tracks[ti].clips.splice(ci, 1);
    B.audio.markers.push({ id: Prep.uid(), t: c.at, w: x ? x.from : 0, ctx: x ? short(x.text, 8) : "", note: "Gap: " + (x ? "“" + short(x.text, 6) + "”" : "a line") + " taken out of here (" + c.dur.toFixed(1) + " s). Close it if nothing belongs here.", done: false });
    B.audio.markers.sort((a, b) => a.t - b.t);
    B.selTake = null; edited(); renderSide(); renderEditBar(); renderTransport();
    notice("Taken out at " + clock(c.at) + "; its silence is flagged. Nothing else moved. ⌘Z puts it back.");
  }
  // 📍: the line's take at the playhead, on their track. Nothing else moves: its old place is left as it was, without it.
  function placeHere(x, noUndo) {
    if (!x || B.rec || B.busy) return; const l = lineFor(x); if (!l) return;
    if (B.playhead == null) { toast("Click where it goes first (that puts the playhead there), then 📍."); return; }
    const ti = coTrack(x.r); if (ti < 0) { toast("No free track for " + nm(x.r) + "'s lines."); return; }
    if (!noUndo) pushUndo();
    const t = B.playhead, was = placedClip(x), under = B.audio.tracks[ti].clips.some(c => c.at < t + l.dur - 0.01 && c.at + c.dur > t + 0.01);
    if (under) T().insertGap(B.audio, t, l.dur + 0.35);   // never covers another clip: makes room, as ⤓ Place does
    T().overwrite(B.audio, ti, [{ file: l.file, off: l.hin || 0, dur: l.dur, at: 0, line: { r: x.r, from: x.from } }], t);
    const sl = slotOf(x); if (sl) B.audio.markers = B.audio.markers.filter(m => m !== sl);
    edited(); renderSide(); notice("📍 “" + short(x.text, 8) + "” placed at " + clock(t) + (under ? ": a clip was there, so room was made for it" : ". Nothing else moved") + ".");
    if (was) twiceNote(x, t);
  }
  // ⌘Z right after their line dropped in while you record: only that line comes out, and you keep recording
  function undoDrop() {
    const r = B.rec, d = r && r.drops && r.drops[r.drops.length - 1], now = r ? r.clip.at + r.clip.dur : 0;
    if (!d || now > d.t + d.dur + 8) return false;
    const tr = B.audio.tracks[d.ti], ci = tr ? tr.clips.findIndex(c => c.line && c.line.r === d.x.r && c.line.from === d.x.from && Math.abs(c.at - d.t) < 0.05) : -1;
    if (ci >= 0) tr.clips.splice(ci, 1);
    r.drops.pop(); r.skips = (r.skips || []).filter(sk => !(sk.ti === d.ti && sk.at >= d.t - 1e-3 && sk.at <= d.t + d.dur + 1e-3));
    clearTimeout(d.timer); stopLine(); if (r.coNow === d) r.coNow = null; r.coUntil = now; r.handled.delete(runKey(d.x));
    const bn = $("#duet-banner"); if (bn) bn.remove();
    duetBanner("TAKEN OUT", qt(short(d.x.text, 8)) + " · keep reading (M marks it missing)", 1.6, true); renderTransport();
    return d.x;
  }
  // M while you record, with their line due (or just dropped in): it isn't in their recording. It's left empty (the takes
  // after it go to the lines after it), goes on their pickups, and a slot marks the spot. Anywhere else M is a flub marker.
  async function markKey() {
    const r = B.rec;
    if (r && amLead() && theirRuns().length) {
      const d = r.drops && r.drops[r.drops.length - 1], now = r.clip.at + r.clip.dur;
      let x = d && now <= d.t + d.dur + 2 ? d.x : null;
      if (x) undoDrop();
      else { const pos = B.f.pos; x = theirRuns().find(z => !placedClip(z) && !r.handled.has(runKey(z)) && z.to >= pos - 1 && z.from - pos <= 12) || null; }
      if (x) return missingLive(x, now);
    }
    return addMarker();
  }
  async function missingLive(x, t) {
    const rec = duetData()[x.r];
    if (rec && rec.pieces) { lockBefore(x.r, rec, x.from, null); fixOf(rec).u[x.from] = 0; await buildLines(x.r, B.chap, rec); }
    liveSlot(x, t);
    await askPickup(x, "Missing from your recording");
    duetBanner("MISSING → PICKUP", qt(short(x.text, 8)) + " · the next takes move up", 1.8, true);
    Store.saveBook(B.book);
  }
  // move: you pressed C here, so a slot this line already has elsewhere moves to here (the auto-drop leaves it be)
  function liveSlot(x, t, move) {
    const r = B.rec; if (r) r.handled.add(runKey(x));
    const sl = slotOf(x);
    if (sl && !move) return;
    if (sl) { const was = sl.t; sl.t = t; B.audio.markers.sort((a, b) => a.t - b.t); say("SLOT FOR " + x.r.toUpperCase(), qt(short(x.text, 10)) + (Math.abs(was - t) > 0.5 ? " · its slot moved here from " + clock(was) : " · its slot is here") + "; it splices in here later", 2.2); return; }
    B.audio.markers.push({ id: Prep.uid(), t, w: x.from, ctx: short(x.text, 8), note: x.r + "'s line goes here", slot: { r: x.r, from: x.from, to: x.to }, done: false });
    B.audio.markers.sort((a, b) => a.t - b.t);
    say("SLOT FOR " + x.r.toUpperCase(), qt(short(x.text, 10)) + " · their audio isn't in yet; it splices in here later", 2.2);
  }
  // a banner, or a toast when banners are off: C always answers
  function say(title, text, secs) { if (!duetBanner(title, text, secs)) toast(title.charAt(0) + title.slice(1).toLowerCase() + ": " + text); }
  // C: their next line, now (or a slot if it hasn't arrived); not recording: at the playhead
  async function duetClick() {
    if (!amLead() && myRuns().length) {            // reading your own lines: C marks "that line ends here" for the cutter
      const t = B.rec ? B.rec.clip.at + B.rec.clip.dur : B.playhead != null ? B.playhead : len();
      B.audio.markers.push({ id: Prep.uid(), t, w: B.f.pos, ctx: "", note: "✂ line ends", cut: true, done: true });
      B.audio.markers.sort((a, b) => a.t - b.t); if (!B.rec) Store.saveBook(B.book);
      const bn = duetBanner("✂ CUT", "", 0.6); return;
    }
    const runs = theirRuns().filter(x => !placedClip(x));
    if (!runs.length) { toast(theirRuns().length ? "Every co-narrator line in this chapter is already in." : "This chapter has no co-narrator lines."); return; }
    // the next of their lines from where you are; if every one ahead is dealt with, the one nearest to where you are
    const pos = B.f.pos, ahead = runs.filter(x => x.to >= pos - 1 && !(B.rec ? B.rec.handled.has(runKey(x)) : slotOf(x)));   // stopped: the next one without a slot
    const x = ahead.find(x => x.from - pos <= 40) || ahead[0] || runs.slice().sort((a, b) => Math.abs(a.from - pos) - Math.abs(b.from - pos))[0];
    if (B.rec) {
      const r = B.rec, now = r.clip.at + r.clip.dur, l = lineFor(x);
      if (l) liveDrop(x, l, now); else liveSlot(x, now, true);
      return;
    }
    const l = lineFor(x);
    if (!l) { const t = B.playhead != null ? B.playhead : len(); pushUndo(); liveSlot(x, t, true); edited(); renderSide(); return; }   // not in yet: a slot at the playhead
    pushUndo();
    const t = await spliceAt(x, l, B.playhead != null ? B.playhead : len(), true);
    B.playhead = t + l.dur + 0.3; edited(); renderSide();
  }
  // put a line in after the fact: find the pause, open a gap on every track, drop the line into it
  async function spliceAt(x, l, near, exact) {
    const render = await mix(), L = len();
    let t = Math.min(near, L);
    if (!exact || L) t = await LRAudio.quietPoint(render, t, exact ? 0.6 : 0.2, exact ? 0.6 : 1.6);
    t = Math.max(0, Math.min(t, len()));
    const ti = coTrack(x.r);
    T().insertGap(B.audio, t, l.dur + 0.35);
    T().overwrite(B.audio, ti, [{ file: l.file, off: l.hin || 0, dur: l.dur, at: 0, line: { r: x.r, from: x.from } }], t);
    const sl = slotOf(x); if (sl) B.audio.markers = B.audio.markers.filter(m => m !== sl);
    return t;
  }
  async function spliceAll(chained) {
    if (B.rec || B.busy) return;
    const todo = theirRuns().filter(x => !placedClip(x) && lineFor(x));
    if (!todo.length) { if (chained) { edited(); renderSide(); } else toast("Nothing to splice: every line that has arrived is already in."); return; }
    B.busy = "splice"; if (!chained) pushUndo(); let done = 0, missed = 0;
    for (const x of todo) {
      busyNote("Splicing " + x.r + "'s lines… " + (done + missed + 1) + " / " + todo.length);
      const sl = slotOf(x), an = (B.audio.anchors || []).find(p => p[1] > x.from);
      const near = sl ? sl.t : an ? an[0] : null;
      if (near == null || near > len() + 0.5) { missed++; continue; }
      await spliceAt(x, lineFor(x), near, false); done++;
    }
    B.busy = null; busyNote(""); edited(); renderSide();
    notice("⤓ " + done + " line" + (done === 1 ? "" : "s") + " spliced in" + (missed ? ". " + missed + " couldn't be placed (no word timing there yet): put the playhead where each goes and press " + kl("click") + "." : "."));
  }
  function unplace(x) { const p = placedClip(x); if (p) deleteTake(p.ti, p.ci); }

  // ---- the co-narrator's side: cut my runs out of my recording and send them ----
  async function envelope(render, L) {
    const R = LRAudio.RATE, hop = Math.round(R * 0.01), env = new Float32Array(Math.ceil(L / 0.01) + 1);
    for (let t = 0, k = 0; t < L; t += 10) {
      const x = await render(t, Math.min(10, L - t));
      for (let i = 0; i < x.length; i += hop, k++) { let s = 0; const e = Math.min(x.length, i + hop); for (let j = i; j < e; j++) s += x[j] * x[j]; env[k] = Math.sqrt(s / Math.max(1, e - i)); }
      busyNote("Listening through your take… " + Math.round(100 * Math.min(1, (t + 10) / L)) + "%");
    }
    const sorted = Array.from(env).filter(v => v > 1e-6).sort((a, b) => a - b), floor = sorted.length ? sorted[Math.floor(sorted.length * 0.1)] : 1e-4;
    return { env, thr: Math.max(floor * 3.5, 0.0035) };
  }
  // seconds → frames helpers over the envelope: find a quiet stretch of at least `need` seconds
  function quietBack(E, t, need, stop) { const thr = E.thr, n = Math.round(need / 0.01); let k = Math.floor(t / 0.01), run = 0; for (; k > Math.floor(stop / 0.01); k--) { if (E.env[k] < thr) { if (++run >= n) return (k + n) * 0.01; } else run = 0; } return stop; }
  function quietFwd(E, t, need, stop) { const thr = E.thr, n = Math.round(need / 0.01); let k = Math.ceil(t / 0.01), run = 0; const end = Math.min(E.env.length - 1, Math.floor(stop / 0.01)); for (; k < end; k++) { if (E.env[k] < thr) { if (++run >= n) return (k - n) * 0.01; } else run = 0; } return stop; }
  // opts.bulk (Send every chapter): a chapter whose pieces can't be matched by listening isn't sent in order (that would
  // shift every line after a split one); it's reported. opts.quiet: no celebration per chapter.
  async function sendLines(opts) {
    opts = opts || {};
    if (B.rec || B.busy) return;
    if (amLead()) { toast("You narrate this chapter, so you're the lead: their lines come to you."); return; }
    const runs = myRuns(), L = len();
    if (!runs.length) { toast("You have no lines in this chapter."); return; }
    if (!L) { toast("Record your lines first, then send them."); return; }
    // a shared book: the lines must reach the shared folder, so unlock it now, while the click still counts (Chrome forgets the
    // permission after a restart, and only asks with a click). If it won't unlock, the lines still go to your Library, and you're told.
    const shOk = !B.book.shared || !!(await Store.sharedHandle(B.book, true));
    // the send belongs to the chapter it started on, even if you move on while it cuts (and moving on waits for it)
    const ch = B.chap, ci = B.ci, who = B.readingAs, aud = B.audio;
    B.busy = "send"; renderSide();
    try {
      const render = await mix(), E = await envelope(render, L), A = aud.anchors || [];
      const heardAt = w => { const p = A.find(p => p[1] > w); return p ? p[0] : null; };
      // ✂ marks from C cut the take into pieces, and the pieces go to the lead in order: the lead's Booth gives each line its
      // takes one after another (a line written as two quotes back to back takes two). Nothing is matched or guessed.
      // A take with no marks at all is cut line by line by word timing instead.
      const cuts = [...new Set(aud.markers.filter(m => m.cut).map(m => +m.t.toFixed(2)))].sort((a, b) => a - b).filter((t, k, a) => !k || t - a[k - 1] > 0.05);
      const spans = [];
      if (cuts.length) {
        const bounds = [0].concat(cuts.filter(t => t > 0.05 && t < L - 0.05), [L]);
        const loud = (lo, hi) => { let f = Math.round(lo / 0.01), l = Math.min(E.env.length - 1, Math.round(hi / 0.01) - 1); while (f < l && E.env[f] < E.thr) f++; while (l > f && E.env[l] < E.thr) l--; return l - f < 15 ? null : [f * 0.01, (l + 1) * 0.01]; };
        // which of my lines follow-along had me reading in the second half of each take: the lead sees "may be …" where it disagrees
        const heardIn = (a, b) => { const n = new Map(); A.forEach(p => { if (p[0] < (a + b) / 2 || p[0] > b) return; const x = runs.find(z => z.from <= p[1] && p[1] <= z.to); if (x) n.set(x.from, (n.get(x.from) || 0) + 1); }); let best = null, bn = 0; n.forEach((v, f) => { if (v > bn) { bn = v; best = f; } }); return best; };
        // and the first and last word it heard in that take, within that line: the lead combines parts of a line only on this
        const rangeIn = (a, b, f) => { const x = f != null && runs.find(z => z.from === f); if (!x) return undefined; let w0 = Infinity, w1 = -1; A.forEach(p => { if (p[0] < a || p[0] > b || p[1] < x.from || p[1] > x.to) return; w0 = Math.min(w0, p[1]); w1 = Math.max(w1, p[1]); }); return w1 >= 0 ? [w0, w1] : undefined; };
        for (let k = 0; k < bounds.length - 1; k++) { const s2 = loud(bounds[k], bounds[k + 1]); if (s2) { const a = Math.max(bounds[k] + 0.02, s2[0] - 0.12), b = Math.min(bounds[k + 1] - 0.02, s2[1] + 0.2), heard = heardIn(a, b); spans.push({ a, b, heard, hw: rangeIn(a, b, heard) }); } }   // a ✂ with nothing said before it adds nothing
      } else {
        const tm = runs.map(x => ({ x, a: heardAt(x.from), b: heardAt(x.to) })), out = [];
        tm.forEach((t, i) => {
          if (t.a == null || t.b == null) return;
          const prevEnd = out.length ? out[out.length - 1].b : 0, nextA = tm.slice(i + 1).find(z => z.a != null);
          const a = Math.max(0, prevEnd, quietBack(E, Math.max(0, t.a - 0.35), 0.22, Math.max(prevEnd, t.a - 6)) - 0.12);
          const b = Math.min(L, nextA ? nextA.a - 0.6 : L, quietFwd(E, Math.max(t.b - 0.15, a + 0.2), 0.38, Math.min(L, t.b + 6)) + 0.2);
          if (b - a >= 0.25) out.push({ a, b, from: t.x.from, text: t.x.text });
        });
        spans.push(...out);
      }
      // A re-send never reuses a file name and never deletes lines.json: Drive trips over a file deleted and written
      // again under the same name (it makes "piece-008 (1).wav" and can lose the index). New pieces go under a fresh
      // prefix, lines.json is overwritten in place, and only then are the old files cleared away.
      const d = await Store.duetDir(B.book, ch, who, true), sh = await Store.sharedLinesDir(B.book, ch, who, true), dirs = [d, sh].filter(Boolean);
      const R = LRAudio.RATE, pieces = [], tag = Date.now().toString(36);
      for (let i = 0; i < spans.length; i++) {
        // each piece carries up to 0.6 s of handle before and 1.2 s after (the pause to the next piece): hidden, but there
        // to drag an edge out on the lead's side, and to keep the real pause when two pieces make one line
        const o = spans[i], nx = spans[i + 1], hin = Math.min(0.6, o.a), post = Math.min(1.2, L - o.b), tail = nx ? Math.max(0, Math.min(post, nx.a - o.b)) : 0;
        const file = tag + "-piece-" + String(i + 1).padStart(3, "0") + ".wav", x = await render(o.a - hin, o.b - o.a + hin + post);
        const fade = Math.min(x.length >> 1, Math.round(R * 0.012)); for (let k = 0; k < fade; k++) { x[k] *= k / fade; x[x.length - 1 - k] *= k / fade; }
        for (const dd of dirs) { const w = await LRAudio.WavWriter.create(dd, file, R); w.push(x); await w.close(); }
        pieces.push({ n: i + 1, file, dur: +(o.b - o.a).toFixed(4), hin: +hin.toFixed(4), post: +post.toFixed(4), tail: +tail.toFixed(4), from: o.from, text: o.text, heard: o.heard != null ? o.heard : undefined, hw: o.hw });
        busyNote("Cutting take " + (i + 1) + " / " + spans.length);
      }
      const pack = { v: 2, book: B.book.title, bookId: B.book.id, chapter: ch.title, chapterId: ch.id, reader: who, made: new Date().toISOString(), rate: R, pieces };
      for (const dd of dirs) { const fh = await dd.getFileHandle("lines.json", { create: true }), w = await fh.createWritable(); await w.write(JSON.stringify(pack, null, 1)); await w.close(); }
      const keep = new Set(["lines.json"].concat(pieces.map(l => l.file), pieces.map(l => l.file.replace(/\.wav$/, ".peaks2"))));   // each take keeps its waveform
      for (const dd of dirs) {
        const old = [];
        for await (const [name, h] of dd.entries()) {
          if (h.kind !== "file" || keep.has(name) || !/\.(wav|peaks2|json)$/i.test(name)) continue;
          // a Drive copy of the index is cleared only if it's an older send (never this one, renamed under us)
          if (/^lines \(\d+\)\.json$/.test(name)) { try { const p = JSON.parse(await (await h.getFile()).text()); if (!(String(p.made || "") < pack.made)) continue; } catch (e) {} }
          old.push(name);
        }
        for (const n of old) await dd.removeEntry(n).catch(() => {});
      }
      // the same count and length check the lead will see, so a slip can be fixed at the source before they splice
      const ord = runs.map(x => withParts(ch, x)), al = allocate(ord, pieces, null), places = ord.reduce((s2, x) => s2 + (al.wants && al.wants.has(x.from) ? al.wants.get(x.from) : x.units), 0), fit = fitOf(ord, al.take, pieces);
      const firstOff = ord.find(x => fit.has(x.from));
      const where = sh ? "the shared folder ▸ Lines ▸ " + ch.title + " ▸ " + who : B.book.shared ? "your Library only" : "the Library";
      B.sent = { where, shOk: !B.book.shared || !!sh, ci: ci, n: pieces.length, places: cuts.length ? places : null, firstOff: firstOff ? firstOff.text : null, when: Date.now(), marks: cuts.length,
        notFound: cuts.length ? [] : runs.filter(x => !pieces.some(p => p.from === x.from)).map(x => x.text) };
      if (B.book.shared && !sh) notice("⚠️ Not in the shared folder: " + pieces.length + " takes were saved in your Library only, so " + (Prep.readerOf("n", ch, B.book) || "the lead") + " can't get them. " + (shOk ? "The shared folder couldn't be written to." : "This computer hasn't unlocked the book's shared folder.") + " Open 📦 Shared, connect the folder, then press Send my lines again.");
      else if (!opts.quiet) celebrateOrToast(pieces.length + " TAKES SENT", (cuts.length ? pieces.length + " for " + places + " places · " : "") + "to " + (Prep.readerOf("n", ch, B.book) || "the lead") + " · " + ch.title + " · in " + where);
    } catch (e) { if (e.skip) B.sent = { ci, skipped: e.message }; else { console.error(e); if (opts.bulk) B.sent = { ci, skipped: "sending failed: " + e.message }; else toast("Sending failed: " + e.message); } }
    if (B) { B.busy = null; busyNote(""); renderSide(); }
  }
  const celebrateOrToast = (title, sub) => window.LRCele ? LRCele.celebrate({ title, sub, level: 1, noConfetti: true }) : toast(title + " — " + sub);

  // ---- the lead's side: bring their lines in (from the shared Library, or a folder you choose) ----
  // the newest send in a folder: lines.json, or a copy Drive made of it ("lines (1).json") when a send rewrote it while
  // the last one was still uploading. The newest whose recordings are all there wins.
  // log (optional): what was found and why a send was passed over, for the "nothing arrived" message
  async function readPack(d, log) {
    const packs = [], when = p => { try { return new Date(p.made).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return "?"; } };
    try { for await (const [n, h] of d.entries()) if (h.kind === "file" && /^lines(?: \(\d+\))?\.json$/.test(n)) { try { const p = JSON.parse(await (await h.getFile()).text()); if (p && Array.isArray(p.pieces || p.lines)) { p._name = n; packs.push(p); } } catch (e) { if (log) log.push(n + " can't be read"); } } } catch (e) { if (log) log.push("the folder can't be read (" + e.message + ")"); return null; }
    if (!packs.length && log) log.push("no send in it (no lines.json)");
    packs.sort((a, b) => String(b.made || "").localeCompare(String(a.made || "")));
    for (const p of packs) {
      const items = p.pieces || p.lines; let miss = 0; for (const l of items) { try { await d.getFileHandle(l.file); } catch (e) { miss++; } }
      if (!miss) { if (log) log.push(p._name + " from " + when(p) + ", " + items.length + (p.pieces ? " takes" : " lines")); delete p._name; return p; }
      if (log) log.push(p._name + " from " + when(p) + " is missing " + miss + " of its " + items.length + " recordings (still syncing, or cleared)");
    }
    // none complete: an old-style send (one file per line) is taken with what's there; takes in order need every one of them
    if (packs.length && packs[0].lines) { const p = packs[0], miss = new Set(); for (const l of p.lines) { try { await d.getFileHandle(l.file); } catch (e) { miss.add(l.file); } } if (miss.size < p.lines.length) { delete p._name; p._miss = miss; return p; } }
    return null;
  }
  async function bringLines(_, quiet, ask) {
    if (B.book.shared && !Store.sharedOpen[B.book.id]) await Store.sharedHandle(B.book, !quiet || !!ask).catch(() => null);
    const readers = [...new Set(theirRuns().map(x => x.r))]; let got = 0, fresh = 0; const resent = [];
    // their takes are copied into your Studio folder: if Chrome has locked it since the last restart, reopen it (asked by hand),
    // or say so (opening a chapter) instead of failing silently
    if (readers.length && (await Store.studioStatus()) !== "ready") {
      const ok = (!quiet || ask) ? await ensureStudio() : false;
      if (!ok) { for (const r of readers) (B.look = B.look || {})[r] = { ci: B.ci, text: "your Studio folder is locked on this computer, so nothing can be brought in yet. Press Re-splice (or Check for new lines) and choose Reopen my Studio folder" }; renderSide(); return 0; }
    }
    for (const r of readers) {
      let d = null, pack = null;
      // the shared folder's send or the Library's, whichever is newer (a co-narrator in another Library only reaches the shared one)
      const log = [];
      for (const [label, get] of [["the shared folder", () => Store.sharedLinesDir(B.book, B.chap, r, false)], ["the Library", () => Store.duetDir(B.book, B.chap, r, false)]]) {
        try { const dd = await get(); if (!dd) { if (label === "the shared folder" && B.book.shared && !Store.sharedOpen[B.book.id]) log.push("the shared folder: locked on this computer (open 📦 Shared and connect it, or press Re-splice / Check for new lines to unlock it)"); if (label === "the Library") log.push("the Library: no folder for " + r + " in this chapter yet"); continue; }
          const l2 = []; const p = await readPack(dd, l2); log.push(label + ": " + (l2.join("; ") || "nothing")); if (p && (!pack || String(p.made) > String(pack.made))) { pack = p; d = dd; } }
        catch (e) { if (label === "the Library") log.push("the Library: no folder for " + r + " in this chapter yet"); }
      }
      if (pack && pack.chapterId && pack.chapterId !== B.chap.id) log.push("that send is for another chapter (" + (pack.chapter || "?") + ")");
      (B.look = B.look || {})[r] = { ci: B.ci, text: log.join(" · ") };
      if (!d || !pack || (pack.chapterId && pack.chapterId !== B.chap.id)) continue;
      const have = duetData()[r]; if (have && !have.partial && (have.made === pack.made || (have.next && have.next.made === pack.made) || have.done === pack.made)) { got += (have.lines || []).length; continue; }
      // their file, dropped in after this send, already has these lines: an older send never replaces it
      if (have && have.file && pack.made <= have.file) { got += (have.lines || []).length; continue; }
      const cd = await dir(), stamp = Date.now().toString(36), runs = theirRuns().filter(x => x.r === r), tag = "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-";
      const copy = async (from, name) => { const src = await (await d.getFileHandle(from)).getFile(); await src.slice(0, 16).arrayBuffer(); const fh = await cd.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(src); await w.close();
        try { const pk = await (await d.getFileHandle(from.replace(/\.wav$/, ".peaks2"))).getFile(), pw = await (await cd.getFileHandle(name.replace(/\.wav$/, ".peaks2"), { create: true })).createWritable(); await pw.write(pk); await pw.close(); } catch (e) {} };   // and its waveform
      let rec;
      if (pack.pieces) {
        // takes in order: copied in, then laid out over the lines one after another
        const pieces = [];
        try { for (const p of pack.pieces) { const name = tag + String(p.n).padStart(3, "0") + ".wav"; await copy(p.file, name);
          const x = p.from != null ? (runs.find(z => z.from === p.from && z.text === p.text) || runs.find(z => z.text === p.text)) : null;
          pieces.push({ file: name, dur: p.dur, hin: p.hin || 0, post: p.post || 0, tail: p.tail || 0, from: p.from != null ? (x ? x.from : -1) : undefined, heard: p.heard != null && runs.some(z => z.from === p.heard) ? p.heard : undefined, hw: Array.isArray(p.hw) ? p.hw : undefined }); } }
        catch (e) { (B.look = B.look || {})[r] = { ci: B.ci, text: "their send is there, but its recordings can't all be read yet (Drive still downloading them?): it's tried again next time" }; continue; }
        // the same takes sent again (same count and lengths): the fixes and pins made on them still hold
        const same = have && have.fix && have.pieces && have.pieces.length === pieces.length && have.pieces.every((q, k) => Math.abs(q.dur - pieces[k].dur) < 0.05);
        const kept = !same && have && have.fix && have.pieces ? fixUpTo(r, have, pieces) : null;
        rec = await buildLines(r, B.chap, { made: pack.made, got: new Date().toISOString(), pieces, fix: same ? have.fix : kept ? kept.fix : undefined, lines: ((have && have.lines) || []).filter(l => l.pk) });   // pickups that came in stay
        if (have && have.fix && !same) rec.fixCleared = kept ? kept.n : true;
      } else {
        // an old-style send (one file per line), until they send again
        const lines = [];
        for (const l of pack.lines) {
          if (pack._miss && pack._miss.has(l.file)) continue;
          const x = runs.find(z => z.from === l.from && z.text === l.text) || runs.find(z => z.text === l.text) || runs.find(z => z.from === l.from); if (!x) continue;
          const name = tag + String(l.n).padStart(3, "0") + ".wav"; try { await copy(l.file, name); } catch (e) { continue; }
          lines.push({ n: l.n, file: name, from: x.from, to: x.to, text: x.text, dur: l.dur, hin: l.hin || 0, hout: l.hout || 0, check: l.check || undefined });
        }
        if (!lines.length) continue;
        if (have && pack._miss) for (const l0 of have.lines || []) if (!lines.some(z => z.from === l0.from)) lines.push(l0);
        rec = { made: pack.made, got: new Date().toISOString(), lines, partial: pack._miss && pack._miss.size || undefined };
      }
      // A re-send while their lines are already in the chapter doesn't touch it: it waits in Collaborate, where you choose to
      // re-splice this chapter with the new cuts (or keep what you have).
      const placedAny = B.audio.tracks.some(t => t.clips.some(c => c.line && c.line.r === r));
      if (have && placedAny) { have.next = rec; resent.push(r); }
      else { duetData()[r] = rec; got += rec.lines.length; fresh += rec.lines.length; }
      B.peaks = B.peaks || {};
    }
    if (resent.length) { Store.saveBook(B.book); renderSide(); notice("🔁 " + resent.map(nm).join(", ") + " sent new cuts for " + B.chap.title + ". Tools ▸ 🤝 Collaborate: re-splice with the new cuts, or keep what you have."); }
    if (fresh) { Store.saveBook(B.book); renderSide(); notice("👥 " + fresh + " co-narrator line" + (fresh === 1 ? "" : "s") + " arrived for " + B.chap.title + "." + (B.audio.markers.some(m => m.slot) ? " Splice all fills your slots." : "")); }
    else if (!quiet && !resent.length) toast("No new lines yet. When your co-narrator presses Send, they appear here (through the shared Library folder).");
    return got;
  }

  // a re-send whose takes changed part way through: the fixes on the lines before the first changed take still hold
  function fixUpTo(r, have, pieces) {
    let n = 0; while (n < have.pieces.length && n < pieces.length && Math.abs(have.pieces[n].dur - pieces[n].dur) < 0.05) n++;
    if (!n) return null;
    const fx = have.fix, runs = orderRuns(B.chap, r), inside = f => { const l = (have.lines || []).find(z => z.from === +f); return l && l.pieces && l.pieces.every(p => p <= n); };
    let last = -1; runs.forEach((x, i) => { if (inside(x.from)) last = i; });
    if (last < 0) return null;
    const upto = new Set(runs.slice(0, last + 1).map(x => String(x.from))), out = { u: {}, skip: (fx.skip || []).filter(k => k < n), pin: {}, keep: {}, ok: {} };
    for (const f in fx.u || {}) if (upto.has(f)) out.u[f] = fx.u[f];
    for (const f in fx.pin || {}) if (upto.has(f) && fx.pin[f] < n) out.pin[f] = fx.pin[f];
    for (const f in fx.keep || {}) if (upto.has(f) && fx.keep[f].every(k => k < n)) out.keep[f] = fx.keep[f];
    for (const f in fx.ok || {}) if (upto.has(f) && inside(f)) out.ok[f] = fx.ok[f];
    return { fix: out, n };
  }
  // placed lines whose newest version (from a re-send) isn't the one in the chapter
  // a send you've already swapped in (or chosen to keep yours over) stays quiet until a newer one arrives
  function recutOf(r) {
    const out = [], rec = duetData()[r]; if (!rec || rec.done === rec.made) return out;
    B.audio.tracks.forEach((tr, ti) => tr.clips.forEach((c, ci) => { if (!c.line || c.line.r !== r) return; const l = rec.lines.find(z => z.from === c.line.from); if (l && l.file !== c.file) out.push({ ti, ci, l }); }));
    return out;
  }
  // swap a placed line for a new version: the chapter grows or shrinks to fit (your audio moves along with it)
  function swapClip(ti, ci, l) {
    const c = B.audio.tracks[ti].clips[ci], end = c.at + c.dur, d = l.dur - c.dur, tag = Prep.uid(); c.swapTag = tag;
    if (d > 0.005) T().insertGap(B.audio, end, d);
    else if (d < -0.005) { const a = end + d, busy = B.audio.tracks.some((tr, k) => k !== ti && tr.clips.some(z => z.at < end - 0.01 && z.at + z.dur > a + 0.01)); if (!busy) T().deleteRange(B.audio, a, end); }
    const k = B.audio.tracks[ti].clips.find(z => z.swapTag === tag) || B.audio.tracks[ti].clips.find(z => z.line && c.line && z.line.from === c.line.from && z.line.r === c.line.r) || c;
    delete k.swapTag; delete c.swapTag;
    k.file = l.file; k.off = l.hin || 0; k.dur = l.dur; delete k.fi; delete k.fo; delete k.g;
  }
  function swapRecut(r) {
    if (B.rec || B.busy) return;
    const seen = new Set(), todo = recutOf(r).filter(x => { const k = x.l.from; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => B.audio.tracks[b.ti].clips[b.ci].at - B.audio.tracks[a.ti].clips[a.ci].at);   // last first, so earlier times stay put
    if (!todo.length) { toast("Nothing to swap."); return; }
    pushUndo(); for (const x of todo) swapClip(x.ti, x.ci, x.l);
    duetData()[r].done = duetData()[r].made;
    if (B.recut) delete B.recut[r];
    edited(); renderSide(); notice("🔁 " + todo.length + " of " + r + "'s line" + (todo.length === 1 ? "" : "s") + " swapped for the new cut. Undo puts the old ones back.");
  }
  // the new cuts become the list; the clips already in the chapter stay as they are
  function takeNewList(r) { const d = duetData()[r]; if (!d || !d.next) return; pushUndo(); duetData()[r] = d.next; edited(); renderSide(); toast("👥 " + nm(r) + "'s new cuts are the list now. Your placed clips are as you left them."); }
  // take every one of their clips out of the chapter (closing the room each made) and splice the new cuts in afresh
  // fromFile: straight after their file was dropped in (it has made the new list, and pushed the Undo step)
  async function resplice(r, fromFile, bulk) {
    if (B.rec) return;
    if (B.busy) { toast("Busy (" + B.busy + "): try again in a moment."); return; }
    if (!fromFile) await bringLines(null, true, true);          // their newest send first: re-splicing what's already in is pointless
    if (!B) return; const d = duetData()[r];
    if (!d) { const lk = B.look && B.look[r] && B.look[r].ci === B.ci ? B.look[r].text : ""; notice("🔁 No lines from " + nm(r) + " found for " + B.chap.title + ". " + (lk ? "Looked in " + lk + "." : "") + " If " + nm(r) + " sent from this computer, send once more and wait for “sent” before switching."); return; }
    if (!fromFile && !d.next && !recutOf(r).length) {
      if (bulk) return { upToDate: true };
      notice("🔁 " + nm(r) + "'s clips in " + B.chap.title + " are already the cuts from their latest send (" + new Date(d.made).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + "). Nothing new to splice. When " + nm(r) + " sends again, you'll see “sent new cuts” here.");
      return;
    }
    if (!fromFile) {
      if (!bulk && !confirm("Take all of " + nm(r) + "'s clips out of this chapter and splice the new cuts in afresh? Any moves or fixes you made to their clips go; Undo brings them back.")) return;
      pushUndo(); if (d.next) { duetData()[r] = d.next; if (d.next.fixCleared) { const n = d.next.fixCleared; delete d.next.fixCleared; toast(n === true ? "📌 " + nm(r) + "'s takes changed from the first one (new ✂ marks), so the fixes and pins in " + B.chap.title + " were cleared. Check the order again in Collaborate." : "📌 " + nm(r) + "'s takes changed from take " + (n + 1) + " on: the fixes before it still hold; check the order from there in Collaborate."); } }
    }
    // each line's old clip(s), latest line first, so taking one out and putting the new cut in never moves an earlier one
    // every clip of theirs goes (pickups stay): each new cut goes where its line's first old clip started
    const byLine = new Map(); B.audio.tracks.forEach((t, ti) => t.clips.forEach(c => { if (c.line && c.line.r === r) { const k = c.line.from; if (!byLine.has(k)) byLine.set(k, []); byLine.get(k).push({ ti, c }); } }));
    const spares = []; B.audio.tracks.forEach((t, ti) => t.clips.forEach(c => { if (!c.line && c.piece === r) spares.push({ ti, c }); }));
    const groups = [...byLine.entries()].sort((a, b) => Math.min(...b[1].map(z => z.c.at)) - Math.min(...a[1].map(z => z.c.at)));
    const busyIn = (a, b) => B.audio.tracks.some((_, j) => T().extract(B.audio, j, a, b).length), isPkC = c => !!(c.pk || /^pk-/.test(c.file || ""));
    let n = 0, out = 0, kept = 0, old = 0; B.busy = "splice";
    try {
      for (const [from, list] of groups) {
        // keep the first clip of the line where it is (with any moves or fixes); extra copies of the same line go.
        // A pickup is never taken out, and it is the line's clip: the old cuts of that line go
        list.sort((a, b) => (isPkC(b.c) - isPkC(a.c)) || (a.c.at - b.c.at));
        for (const { ti, c } of list.slice(1).filter(z => !isPkC(z.c)).sort((a, b) => b.c.at - a.c.at)) {
          const k = B.audio.tracks[ti].clips.indexOf(c); if (k < 0) continue; B.audio.tracks[ti].clips.splice(k, 1); out++;
          if (!busyIn(c.at, c.at + c.dur)) T().deleteRange(B.audio, c.at, c.at + c.dur);
        }
        const x = theirRuns().find(z => z.r === r && z.from === from), l = x && lineFor(x), keep = list[0];
        const ci = B.audio.tracks[keep.ti].clips.indexOf(keep.c);
        const isPk = keep.c.pk || /^pk-/.test(keep.c.file || "");                 // a pickup stays: it's newer than any cut
        if (isPk) kept++;
        else if (l && ci >= 0) { busyNote("Re-splicing " + nm(r) + "'s lines… " + (++n)); swapClip(keep.ti, ci, l); }
        else if (ci >= 0) {                                                   // the new cuts don't have this line: its old audio goes, and a slot keeps its place
          const c = keep.c; B.audio.tracks[keep.ti].clips.splice(ci, 1); old++;
          if (!busyIn(c.at, c.at + c.dur)) T().deleteRange(B.audio, c.at, c.at + c.dur);
          if (x && !slotOf(x)) { B.audio.markers.push({ id: Prep.uid(), t: c.at, w: x.from, ctx: short(x.text, 8), note: x.r + "'s line goes here (not in the new cuts)", slot: { r: x.r, from: x.from, to: x.to }, done: false }); B.audio.markers.sort((a, b) => a.t - b.t); }
        }
      }
      // their loose takes from before (not labelled as any line) go too
      for (const { ti, c } of spares.sort((a, b) => b.c.at - a.c.at)) { const k = B.audio.tracks[ti].clips.indexOf(c); if (k < 0) continue; B.audio.tracks[ti].clips.splice(k, 1); out++; if (!busyIn(c.at, c.at + c.dur)) T().deleteRange(B.audio, c.at, c.at + c.dur); }
    } finally { B.busy = null; busyNote(""); }
    await spliceAll(true);                       // one Undo step for the whole re-splice
    if (bulk) return { n, kept, out, old };
    notice("🔁 Re-spliced " + nm(r) + "'s lines with " + (fromFile ? "their file" : "the new cuts") + ": " + n + " swapped in where the old ones sat" + (kept ? ", " + kept + " pickup" + (kept === 1 ? "" : "s") + " kept" : "") + (out ? ", " + out + " extra or loose cop" + (out === 1 ? "y" : "ies") + " taken out" : "") + (old ? ", " + old + " not in the new cuts: taken out, with a slot where each was" : "") + ". Undo puts it back as it was.");
  }
  // ---- the whole book in one go: Send every chapter (a co-narrator) / Re-splice every chapter (the lead) ----
  // Each chapter is opened in turn and handled exactly as its own button would, with its own Undo; a report shows at the end.
  const chapterIdle = async () => { await new Promise(r => setTimeout(r, 1200)); while (B && (B.busy || B.rec)) await new Promise(r => setTimeout(r, 200)); };
  function bulkReport(title, intro, rows) {
    const ov = document.createElement("div"); ov.className = "overlay";
    ov.innerHTML = `<div class="card reader bulk-report" style="max-width:760px"><h2>${esc(title)}</h2><p class="small muted">${intro}</p>
      <div class="bulk-rows">${rows.map(r => `<div class="co-line"><span class="n">${esc(r.ch)}</span><span>${r.html}</span><span></span></div>`).join("") || `<p class="small">Nothing to do.</p>`}</div>
      <div class="row"><div class="spacer"></div><button class="btn primary" data-x>Done</button></div></div>`;
    document.body.appendChild(ov); $("[data-x]", ov).onclick = () => ov.remove();
  }
  async function bulkSend() {
    if (B.rec || B.busy) { toast("Wait for the chapter to finish what it’s doing, then try again."); return; }
    // chapters someone else leads where I've recorded my lines
    const back = B.ci, todo = B.book.chapters.map((c, ci) => ci).filter(ci => { const c = B.book.chapters[ci]; if (!c.included) return false; const toks = Prep.tokens(c); const a = c.audio && c.audio[B.readingAs]; return !!a && T().hasAudio(T().normalize(JSON.parse(JSON.stringify(a)))) && toks.some(t => isMine(t, c)) && toks.some(t => !isMine(t, c)); });
    if (!todo.length) { toast("No chapter has recordings of your lines to send."); return; }
    if (!confirm("Send your takes again from all " + todo.length + " chapters you've recorded?\n\nYour recordings aren't changed. Each chapter is cut at your ✂ marks and sent as if you'd pressed Send there; your co-narrator then re-splices.")) return;
    const rows = []; let i = 0;
    for (const ci of todo) {
      if (!B) return;
      if (ci !== B.ci) await openChapter(ci); await chapterIdle(); if (!B) return;
      busyNote("Sending every chapter… " + (++i) + " / " + todo.length + " · " + B.chap.title);
      if (amLead() || !myRuns().length || !len()) continue;
      B.sent = null; await sendLines({ bulk: true, quiet: true });
      const s = B.sent || {};
      if (s.skipped) rows.push({ ch: B.chap.title, html: `<b class="warn-t">Not sent:</b> ${esc(s.skipped)}. Open the chapter, check the ✂ marks, and send it by hand.` });
      else rows.push({ ch: B.chap.title, html: (s.marks ? `${s.n === s.places ? "✓" : "⚠"} ${s.n} take${s.n === 1 ? "" : "s"} for ${s.places} place${s.places === 1 ? "" : "s"}` : `${s.n} line${s.n === 1 ? "" : "s"} sent (no ✂ marks: cut by word timing)`) +
        `${s.firstOff ? ` · <b class="warn-t">first misfit:</b> ${esc(qt(short(s.firstOff, 8)))}` : ""}${(s.notFound || []).length ? ` · <b class="warn-t">not found:</b> ${s.notFound.map(t => esc(qt(short(t, 8)))).join(", ")}` : ""}${s.shOk === false ? ` · <b class="warn-t">saved in your Library only</b>` : ""}` });
    }
    if (B && B.book.shared && await sharedH(false) && !assembled()) await sendToShared(true).catch(() => {});
    if (B && B.ci !== back) await openChapter(back);
    busyNote("");
    bulkReport("Sent every chapter", "Takes go in order. Where the count is off (⚠), a missed or extra ✂ shifts what follows: the first misfit shows roughly where. Fix the ✂ marks in that chapter and send it again, or your co-narrator fixes it in their Collaborate.", rows);
  }
  async function bulkResplice() {
    if (B.rec || B.busy) { toast("Wait for the chapter to finish what it’s doing, then try again."); return; }
    const back = B.ci, todo = B.book.chapters.map((c, ci) => ci).filter(ci => { const c = B.book.chapters[ci]; return c.included && runsIn(c).length; });
    if (!todo.length) { toast("No chapter has co-narrator lines."); return; }
    const ok = prompt("Re-splice co-narrator lines in all " + todo.length + " chapters?\n\nIn each: their newest send is brought in, each of their lines is swapped for its new cut where the old one sat, and lines not in yet are spliced in. Pickups stay; fades or volume changes on their clips go. Your own recordings are never cut, and you can re-splice again at any time.\n\nType RE-SPLICE to go ahead.");
    if ((ok || "").trim().toUpperCase() !== "RE-SPLICE") { if (ok != null) toast("Not re-spliced: type RE-SPLICE to go ahead."); return; }
    const rows = []; let i = 0;
    for (const ci of todo) {
      if (!B) return;
      if (ci !== B.ci) await openChapter(ci); await chapterIdle(); if (!B) return;
      busyNote("Re-splicing every chapter… " + (++i) + " / " + todo.length + " · " + B.chap.title);
      if (!amLead() || assembled()) continue;
      await bringLines(null, true, true); await chapterIdle(); if (!B) return;
      const bits = [];
      for (const r of [...new Set(theirRuns().map(x => x.r))]) {
        const d = duetData()[r]; if (!d) { bits.push(`${esc(nm(r))}: <b class="warn-t">nothing sent yet</b>`); continue; }
        let res = null, placedNow = 0;
        if (d.next || recutOf(r).length) res = await resplice(r, false, true);
        const before = theirRuns().filter(x => x.r === r && placedClip(x)).length;
        if (theirRuns().some(x => x.r === r && !placedClip(x) && lineFor(x))) { pushUndo(); await spliceAll(true); }
        placedNow = theirRuns().filter(x => x.r === r && placedClip(x)).length - before;
        const runs = theirRuns().filter(x => x.r === r), miss = runs.filter(x => !lineFor(x) && !placedClip(x)), oldKept = runs.filter(x => !lineFor(x) && placedClip(x));
        const parts = [];
        if (res && !res.upToDate) parts.push(res.n + " swapped for new cuts");
        if (placedNow) parts.push(placedNow + " spliced in");
        if (!parts.length) parts.push("already up to date");
        if (res && res.kept) parts.push(res.kept + " pickup" + (res.kept === 1 ? "" : "s") + " kept");
        if (res && res.old) parts.push(`<b class="warn-t">${res.old} not in the new send</b>: their old clips taken out, a slot left where each was`);
        if (oldKept.length) parts.push(`<b class="warn-t">${oldKept.length} kept the old cut</b> (not in the new send; listen): ${oldKept.map(x => esc(qt(short(x.text, 6)))).join(", ")}`);
        if (miss.length) parts.push(`<b class="warn-t">${miss.length} missing:</b> ${miss.map(x => esc(qt(short(x.text, 8)))).join(", ")}`);
        const stuck = runs.filter(x => lineFor(x) && !placedClip(x)); if (stuck.length) parts.push(`<b class="warn-t">${stuck.length} arrived but couldn't be placed</b> (no word timing there): in the chapter, put the playhead where each goes and press ${esc(kl("click"))}`);
        const dn = duetData()[r]; if (dn && dn.pieces) { const have = dn.pieces.length - ((dn.fix && dn.fix.skip) || []).length, bad = (dn.lines || []).filter(l => l.check); parts.push(`${have === dn.places && !bad.length ? "✓" : "⚠"} ${have} takes for ${dn.places} places` + (bad.length ? ` · <b class="warn-t">first misfit:</b> ${esc(qt(short(bad[0].text, 8)))}` : "")); }
        bits.push(esc(nm(r)) + ": " + parts.join(" · "));
      }
      if (bits.length) rows.push({ ch: B.chap.title, html: bits.join("<br>") });
    }
    if (B && B.ci !== back) await openChapter(back);
    busyNote("");
    bulkReport("Re-spliced every chapter", "Where the count is off (⚠), open the chapter: Collaborate shows the first misfit, and one fix there re-flows the rest. “Missing” lines have no take: mark them as pickups there.", rows);
  }
  function keepRecut(r) { const d = duetData()[r]; if (!d) return; if (d.next) { d.done = d.next.made; delete d.next; } else d.done = d.made; if (B.recut) delete B.recut[r]; Store.saveBook(B.book); renderSide(); toast("Keeping the lines you have. A newer send from " + r + " will ask again."); }

  // the long line lists fold away (open or closed, remembered per person)
  const coListOpen = () => Store.lsGet("lr-colist") === "1";
  // sections you can fold away (each remembered per person): data-fold="name", open unless you folded it
  const foldOpen = k => Store.lsGet("lr-fold-" + k) !== "0";
  document.addEventListener("toggle", e => { const t = e.target; if (t && t.matches && t.matches("[data-fold]")) Store.lsSet("lr-fold-" + t.dataset.fold, t.open ? "1" : "0"); if (t && t.matches && t.matches("[data-colist]")) Store.lsSet("lr-colist", t.open ? "1" : "0"); if (t && t.matches && t.matches("[data-spcheck]")) Store.lsSet("lr-spcheck", t.open ? "1" : "0"); }, true);
  function duetTabHtml() {
    const dis = B.rec || B.busy ? "disabled" : "";
    if (!amLead()) {
      const runs = myRuns(), lead = Prep.readerOf("n", B.chap, B.book) || "the lead", s = B.sent && B.sent.ci === B.ci ? B.sent : null;
      return `<div class="bd-sec"><b>You're reading for ${esc(lead)}</b><div class="stu-note">${esc(lead)} narrates this chapter. Record your ${runs.length} line${runs.length === 1 ? "" : "s"} (${num(runs.reduce((a, x) => a + x.words, 0))} words) straight through and press <b>${esc(kl("click"))}</b> (✂) after every take you keep, including between two quotes in a row. <b>Send</b> cuts at your ✂ marks and ${esc(lead)}'s Booth puts the takes in, in order.</div>
          <div class="fx-chips"><button class="stu-btn stu-rec" data-p="send" ${dis} ${len() ? "" : "disabled"}>${B.busy === "send" ? "Sending…" : "📤 Send my lines"}</button></div>
          ${s ? `<div class="co-chips"><span class="${s.shOk === false ? "warn" : "ok"}" title="Where they went">${s.n} ${s.shOk === false ? "saved in your Library only, not the shared folder: connect 📦 Shared and send again" : "sent" + (s.where ? " · " + esc(s.where) : "")}</span>${s.marks ? `<span class="${s.n === s.places ? "ok" : "warn"}" title="Takes cut at your ✂ marks, and the places they go (a line that's two quotes in a row is two)">${s.n} take${s.n === 1 ? "" : "s"} for ${s.places} place${s.places === 1 ? "" : "s"}</span>` : `<span class="warn" title="No ✂ marks: cut line by line by word timing. Press ${esc(kl("click"))} after each take (or add marks on the waveform) and send again.">cut by word timing (no ✂ marks)</span>`}${s.firstOff ? `<span class="warn" title="Its length doesn't fit its words: a missed or extra ✂ around here shifts what follows">first misfit: ${esc(qt(short(s.firstOff, 6)))}</span>` : ""}${(s.notFound || []).length ? `<span class="warn">${s.notFound.length} not found</span>` : ""}</div>` : ""}</div>
        <div class="bd-sec"><b>Recorded somewhere else?</b><div class="stu-note">Bring in a file of your lines from Audition or anywhere: it's cut at the markers or clicks between takes (or the pauses), and the takes are laid on your track in order, one line after another. Then it's yours to check and send like a Booth recording. Its words count toward your day; booth time doesn't.</div><div class="fx-chips"><button class="stu-btn" data-p="impmine" ${dis} ${runs.length ? "" : "disabled"}>${B.busy === "import" ? "Bringing in…" : "📥 Bring in my lines from a file…"}</button></div>
        <div class="bd-sec">${runs.length ? `<details class="co-list" data-colist ${coListOpen() ? "open" : ""}><summary><b>Your lines</b> <span class="muted">· ${runs.length}</span></summary>${runs.map((x, i) => `<div class="co-line"><span class="n">${i + 1}</span><span>${esc(qt(short(x.text, 18)))}</span><span></span></div>`).join("")}</details>` : `<b>Your lines</b><div class="stu-note">None in this chapter.</div>`}</div>`;
    }
    const runs = theirRuns();
    if (!runs.length) return `<div class="bd-sec"><b>Collaborate</b><div class="stu-note">No one else reads in this chapter.</div></div>`;
    const arrived = runs.filter(x => lineFor(x)).length, placed = runs.filter(x => placedClip(x)).length, slots = runs.filter(x => !placedClip(x) && slotOf(x)).length, who = [...new Set(runs.map(x => x.r))].join(" & ");
    const nexts = [...new Set(runs.map(x => x.r))].map(r => [r, ((duetData()[r] || {}).next || { lines: [] }).lines.length]).filter(z => z[1]);
    const miss = [...new Set(runs.map(x => x.r))].map(r => [r, runs.filter(x => x.r === r && ((duetData()[r] || {}).missing || []).includes(x.from) && !lineFor(x)).length]).filter(z => z[1]);
    return `${[...new Set(runs.map(x => x.r))].map(r => orderHtml(r, dis) + unusedHtml(r, dis)).join("")}${miss.map(([r, n]) => `<div class="bd-sec recut"><b>⚠ ${n} line${n === 1 ? "" : "s"} missing from ${esc(nm(r))}'s recording</b><div class="stu-note">Their recording had no take of ${n === 1 ? "this line" : "these lines"} (marked below). If a take of theirs went to the wrong line instead, fix the order above (Fix… on the line). Otherwise mark them as pickups and they go on ${esc(r)}'s list${isNarrator(r) ? "" : " for you to send"}.</div><div class="fx-chips"><button class="stu-btn stu-rec" data-p="miss:${esc(r)}" ${dis}>🔁 Mark as pickups</button></div></div>`).join("")}${nexts.map(([r, n]) => `<div class="bd-sec recut"><b>🔁 ${esc(nm(r))} sent new cuts (${n} line${n === 1 ? "" : "s"})</b><div class="stu-note">Their lines are already in this chapter, so nothing has changed yet. <b>Replace the list</b> makes the new cuts the ones listed here and leaves your placed clips as they are. <b>Re-splice with new cuts</b> takes all of ${esc(nm(r))}'s clips out and splices the new ones in afresh (your moves to their clips go; Undo brings them back).</div><div class="fx-chips"><button class="stu-btn" data-p="newlist:${esc(r)}" ${dis}>Replace the list</button><button class="stu-btn stu-rec" data-p="resplice:${esc(r)}" ${dis}>Re-splice with new cuts</button><button class="stu-btn quiet" data-p="recutkeep:${esc(r)}" ${dis}>Keep mine</button></div></div>`).join("")}<div class="bd-sec"><b>${esc(who)}'s lines</b>
        <div class="co-chips"><span>${runs.length} in this chapter</span><span class="${arrived === runs.length ? "ok" : arrived ? "" : "warn"}">${arrived} arrived</span><span class="${placed ? "ok" : ""}">${placed} in</span>${slots ? `<span class="warn">${slots} slots waiting</span>` : ""}</div>
        ${spliceCheckHtml()}
        ${[...new Set(runs.map(x => x.r))].filter(r => !duetData()[r] && B.look && B.look[r] && B.look[r].ci === B.ci).map(r => `<div class="stu-note warn-note">Nothing from ${esc(nm(r))} yet. Looked in ${esc(B.look[r].text)}.</div>`).join("")}
        <label class="check"><input type="checkbox" data-duet="auto" ${duetOpt("auto") ? "checked" : ""}> <b>Auto-place while I record</b></label>
        <div class="stu-note">Read through. When you've finished the line before theirs and gone quiet, their line drops in on their track${duetOpt("hear") ? " and plays in your headphones" : ""}; wait for “Your turn”. If their audio isn't in yet, a slot is marked and it splices in later. <b>${esc(kl("click"))}</b> drops their next line in by hand.</div>
        <label class="check"><input type="checkbox" data-duet="hear" ${duetOpt("hear") ? "checked" : ""}> Play their line in my headphones</label>
        <div class="fx-chips"><button class="stu-btn stu-rec" data-p="spliceall" ${dis} ${arrived > placed ? "" : "disabled"} title="Fill the slots, and place any line not yet in by your word timing">⤓ Splice all</button><button class="stu-btn" data-p="bring" ${dis}>Check for new lines</button></div>
        ${[...new Set(runs.map(x => x.r))].filter(r => B.audio.tracks.some(t => t.clips.some(c => c.line && c.line.r === r)) && lineFor(runs.find(x => x.r === r) || {})).map(r => `<div class="fx-chips" style="margin-top:4px"><button class="stu-btn" data-p="resplice:${esc(r)}" ${dis} title="Take all of ${esc(nm(r))}'s clips out of this chapter and splice the latest cuts in afresh">🔁 Re-splice ${esc(nm(r))}'s lines</button></div>`).join("")}
      </div>
      <div class="bd-sec"><b>🎧 A cast member's file</b><div class="stu-note">One file per chapter from someone who records outside the Lamp Room. Ask for a marker or a clap between takes: the file is cut there (or at the pauses, if it has neither) and the takes go in in order, the same as a send. WAV, MP3, M4A, AIFF or FLAC.</div>
        <div class="fx-chips">${[...new Set(runs.map(x => x.r))].map(r => `<button class="stu-btn" data-p="castdrop:${esc(r)}" ${dis}>🎧 ${esc(nm(r))}'s file…</button><button class="stu-btn" data-p="castall:${esc(r)}" ${dis} title="All their files at once: each matched to its chapter, cut, kept, and spliced in if you like">🎧 ${esc(nm(r))}'s files, every chapter…</button>`).join("")}</div>
        <label class="check"><input type="checkbox" data-duet="spill" ${spillOn() ? "checked" : ""}> The file runs on into the next chapters</label></div>
      <div class="bd-sec"><details class="co-list" data-colist ${coListOpen() ? "open" : ""}><summary><b>All ${runs.length} line${runs.length === 1 ? "" : "s"}</b> <span class="muted">· ${placed} in${arrived < runs.length ? " · " + (runs.length - arrived) + " not arrived" : ""}</span></summary>${runs.map((x, i) => { const l = lineFor(x), p = placedClip(x), sl = !p && slotOf(x), ti = takeInfo(x, l), pc = p && B.audio.tracks[p.ti].clips[p.ci], old = pc && l && pc.file !== l.file && !pc.pk && !/^pk-/.test(pc.file || "");
        return `<div class="co-line ${p ? "placed" : sl ? "slot" : ""}"><span class="n">${i + 1}</span><span>${esc(qt(short(x.text, 16)))}<br><i>${esc(nm(x.r))} · ${!l && !p && ((duetData()[x.r] || {}).missing || []).includes(x.from) ? '<b class="warn-t">missing from their file</b> · ' : ""}${p ? "in · " + clock(B.audio.tracks[p.ti].clips[p.ci].at) : sl ? "slot at " + clock(sl.t) : ""}${l ? (p || sl ? " · " : "") + l.dur.toFixed(1) + " s" + (ti.label ? " · " + ti.label : "") + (l.check ? ' · <b class="warn-t">check</b>' : "") + (ti.other ? ' · <b class="warn-t">may be “' + esc(short(ti.other.text, 6)) + '”</b>' : "") + (ti.dup ? ' · <b class="warn-t">same take as “' + esc(short(ti.dup.text, 6)) + '”</b>' : "") + (old ? ' · <b class="warn-t">old cut</b>' : "") + (isOk(duetData()[x.r], l) ? " · ✓ checked" : "") + (l.pk ? " · pickup" : "") : (p || sl ? "" : "") + (l ? "" : " not arrived")}</i></span>
          <span class="fx-chips">${l ? audBtn("l:" + i, `data-p="lplay:${i}"`, "Listen") : ""}${p ? `<button class="stu-btn" data-p="lgo:${i}" title="Go to it">go</button><button class="stu-btn" data-p="lout:${i}" ${dis} title="Take it back out">↩</button>` : ""}${rowBtns(x, i, dis)}<button class="stu-btn" data-p="lask:${i}" title="Mark as a pickup for ${esc(x.r)}">🔁</button></span></div>`; }).join("")}</details></div>
      <div class="bd-sec"><b>While their lines play</b>
        <div class="fx-chips"><span class="stu-note">Their lines in my headphones</span><input type="range" min="0" max="100" step="5" data-dv="vol" value="${Math.round(coVol() * 100)}"><span class="stu-note">${Math.round(coVol() * 100)}%</span></div>
        <div class="fx-chips"><span class="stu-note">“Your turn” shows for</span><input class="stu-in pz" type="number" min="0.3" max="3" step="0.1" data-dv="turn" value="${turnSecs()}"><span class="stu-note">s</span></div>
        <label class="check"><input type="checkbox" data-dv="clean" ${(Store.settings.duet || {}).clean !== false ? "checked" : ""}> Clean up my track under their lines (removes headphone bleed; stops the moment I start speaking)</label>
        <div class="stu-note">Don't want to wait? Just keep reading, or press Space. Their line keeps its place and what you read lands after it, so you never record over them.</div>
        <div class="stu-note">To fix a line, click it on its track: its pop-up shows which take it is and has the same fixes as the list.</div></div>`;
  }
  // every open flag in the chapter at once (✂ cut marks and partner slots stay): one Undo puts them back
  const isFlag = m => !m.cut && !m.slot;
  function clearFlags() {
    if (B.rec) return; const n = B.audio.markers.filter(isFlag).length; if (!n) return;
    if (!confirm("Clear all " + n + " flag" + (n === 1 ? "" : "s") + " in " + B.chap.title + "? ✂ cut marks and partner slots stay. ⌘Z puts them back.")) return;
    pushUndo(); B.audio.markers = B.audio.markers.filter(m => !isFlag(m)); Store.saveBook(B.book); edited(); renderSide(); renderTransport();
  }
  function pickupsTabHtml() {
    const open = B.audio.markers.filter(m => !m.done && !m.slot);
    return myPkHtml() + pickupsAskedHtml() + `<div class="bd-sec"><b>Pickups</b>${B.audio.markers.some(isFlag) ? ` <button class="stu-btn quiet" data-p="pclearall" ${B.rec ? "disabled" : ""} title="Remove every flag in this chapter (✂ cut marks and slots stay)">Clear all flags</button>` : ""}<div class="stu-note">Your flags in this chapter: flub markers (${esc(kl("marker"))}), named markers (${esc(kl("custom"))}), proofing flags and the spots that clipped. Each is a single flag. To re-record, choose its range: <b>select the words in the text ▸ ⚑ Set as pickup range</b>, or drag across the waveform and press <b>⇔</b>. The range shows <b class="pk-t">red</b> on the waveform; drag its edges to fine-tune. <b>Fix</b> re-records exactly that range and the chapter closes up or opens to fit; it asks first if a partner's line is inside it.</div>
        ${open.length ? open.map(m => { const z = pkRange(m); return `<div class="co-line"><span class="n">⚑</span><span><b data-p="pgo:${m.id}" class="lnk" title="Play it in context">▶ ${clock(z ? z.a : m.t)}</b> ${esc(m.note || "Flub")}${z ? ` <span class="pk-t small">range ${clock(z.a)}–${clock(z.b)}</span>` : ""}<br><i>${m.ctx ? "“…" + esc(m.ctx) + "…”" : ""}</i></span><span class="fx-chips">${assembled() ? (pkAsked(m) ? `<span class="stu-note">asked ${esc(pkAsked(m).to)}</span>` : `<button class="stu-btn stu-rec" data-p="pask:${m.id}" ${B.rec ? "disabled" : ""} title="Send this to whoever read it">🔁 Ask ${esc(whoRead(m) || "…")}</button>`) : `<button class="stu-btn" data-p="prange:${m.id}" ${B.rec ? "disabled" : ""} title="Use what you've dragged across on the waveform as this pickup's range">⇔</button>${z ? `<button class="stu-btn" data-p="pnorange:${m.id}" title="Clear the range (the flag stays)">✕ range</button>` : ""}<button class="stu-btn ${z ? "stu-rec" : ""}" data-p="pfix:${m.id}" ${B.rec ? "disabled" : ""} title="${z ? "Re-record exactly the red range" : "Choose the range first (⚑ Set as pickup range in the text, or ⇔)"}">Fix</button>`}<button class="stu-btn" data-p="pdone:${m.id}" title="It's fine: remove the flag">✓</button>${m.proof && m.proof.text ? `<button class="stu-btn" data-p="pign:${m.id}" title="This is right (a name, a word the proofer doesn't know): never flag it again, in any of your books">Always ignore</button>` : ""}</span></div>`; }).join("") : `<div class="stu-note">No open flags. Clean chapter.</div>`}</div>`;
  }
  // ---- in order: a partner's takes go to their lines one after another, as their ✂ marks (or a cast file's markers or
  // claps) cut them. A line written as two quotes back to back is two takes; a line already filled by a pickup takes none.
  // A slip (a missed ✂, an extra one, a flub left in, a line not recorded) shifts what follows: the length check and the
  // sender's word timing point to it, and one fix (or a pin: "this take is that line") re-flows everything after. ----

  // how many takes a line is: one per quote (a new paragraph, or a quote straight after another)
  // a line's parts: it starts a new one at each new paragraph, and where one quote ends and the next begins ("…” “…")
  function partsOf(c, x) {
    const toks = c === B.chap ? B.toks : Prep.tokens(c), starts = [x.from];
    for (let i = x.from + 1; i <= x.to; i++) { const a = toks[i - 1], b = toks[i]; if (b.p !== a.p || (/[”"]$/.test(a.w) && /^[“"]/.test(b.w))) starts.push(i); }
    return starts;
  }
  const unitsOf = (c, x) => partsOf(c, x).length;
  const withParts = (c, x) => { const parts = partsOf(c, x); return Object.assign({}, x, { parts, units: parts.length }); };
  const orderRuns = (c, r) => runsIn(c).filter(x => x.r === r).map(x => withParts(c, x));
  // lines already filled another way take none of their takes: a pickup dropped where nothing of theirs was (one that
  // replaced a take of theirs keeps its place in the order: that take is in their recording)
  function heldOf(r, c) {
    const s = new Set(); if (c !== B.chap) return s;
    B.audio.tracks.forEach(t => t.clips.forEach(cl => { if (cl.line && cl.line.r === r && (cl.pk || /^pk-/.test(cl.file || "")) && !(cl.pk && cl.pk.old)) s.add(cl.line.from); }));
    return s;
  }
  // pieces → lines: each line takes as many pieces as it has quotes, unless a fix says otherwise (fix.u: takes per line,
  // 0 = left empty; fix.skip: pieces left out; fix.pin: a line starts at this piece, and the lines before it stop short of
  // it). A send with no ✂ marks was cut line by line: each piece knows its line.
  function allocate(runs, pieces, fix, held) {
    const skip = new Set((fix && fix.skip) || []), u = (fix && fix.u) || {}, pin = (fix && fix.pin) || {}, keep = (fix && fix.keep) || {}, take = new Map();
    if (pieces.length && pieces.every(p => p.from != null)) {
      for (const x of runs) { const ks = pieces.map((p, k) => k).filter(k => pieces[k].from === x.from && !skip.has(k)); if (ks.length && u[x.from] !== 0) take.set(x.from, ks.slice(-1)); }
      return { take, left: [], wants: new Map() };
    }
    const order = runs.filter(x => pin[x.from] != null || keep[x.from] || !(held && held.has(x.from))), used = new Set(), wants = new Map();
    // Your ✂ marks decide: each take fills one part of a line (a paragraph, or a quote), in order. The reader's word timing
    // can only combine, and only with proof: one take heard from the start of one part to the end of a later part of the
    // same line, and long enough for those words at the reader's own pace. Then it fills all of them. Missing or unclear
    // timing: one part. Timing never adds a take, never moves one to another line, never skips one, and loses to any fix.
    const W = runs.reduce((n, x) => n + (x.words || 0), 0), S = pieces.reduce((n, p) => n + (p.dur || 0), 0), wps = W > 0 && S > 0 ? W / S : 2.5;
    const covers = (p, x, part) => {
      if (!p.hw || !x.parts || x.parts.length < 2) return 1;
      const [w0, w1] = p.hw, P = x.parts, end = j => (j + 1 < P.length ? P[j + 1] : x.to + 1) - 1;
      if (w0 < x.from || w1 > x.to) return 1;                                       // all of it inside this one line
      const a = P.findIndex((s0, j) => w0 >= s0 && w0 <= end(j)), b = P.findIndex((s0, j) => w1 >= s0 && w1 <= end(j));
      if (a !== part || b <= a) return 1;                                           // it starts at the part that's next
      if (w0 > P[a] + 4 || w1 < end(b) - 4) return 1;                               // heard from (near) that part's start to the later part's end
      const words = end(b) - P[a] + 1;
      if (p.dur < 0.6 * words / wps) return 1;                                      // and long enough to hold them
      return b - a + 1;
    };
    let k = 0;
    order.forEach((x, i) => {
      if (keep[x.from]) {                        // a line before your last fix keeps exactly the takes it had
        const ks = keep[x.from].filter(z => z < pieces.length); if (ks.length) take.set(x.from, ks);
        ks.forEach(z => used.add(z)); if (ks.length) k = Math.max(k, ks[ks.length - 1] + 1); return;
      }
      if (pin[x.from] != null) k = pin[x.from];
      let ceil = pieces.length; for (let j = i + 1; j < order.length; j++) {
        const kj = keep[order[j].from]; if (kj && kj.length) { ceil = Math.min(ceil, kj[0]); break; }   // a locked line further on: a ceiling, like a pin
        if (pin[order[j].from] != null && !kj) { ceil = pin[order[j].from]; break; }
      }
      const got = []; let forced = pin[x.from] != null;   // a pin gets the very take you named, even one a locked line has
      const free = () => { while (k < ceil && (skip.has(k) || (used.has(k) && !forced))) k++; forced = false; };
      if (u[x.from] != null) {                   // a fix says how many takes: exactly that many
        while (got.length < u[x.from]) { free(); if (k >= ceil) break; got.push(k); used.add(k); k++; }
        wants.set(x.from, u[x.from]);
      } else {                                   // one take per part, unless a take is proven to hold several
        let part = 0;
        while (part < x.units) { free(); if (k >= ceil) break; got.push(k); used.add(k); part += covers(pieces[k], x, part); k++; }
        wants.set(x.from, got.length + Math.max(0, x.units - part));
      }
      if (got.length) take.set(x.from, got);
    });
    const left = []; for (let j = 0; j < pieces.length; j++) if (!used.has(j) && !skip.has(j)) left.push(j);
    return { take, left, wants };
  }
  // a line's length from its pieces: each piece's speech, with the pause after it when another piece of the line follows
  const takeLen = (ks, pieces) => ks.reduce((s, k, j) => s + pieces[k].dur + (j < ks.length - 1 ? pieces[k].tail || 0 : 0), 0);
  // too long or too short for its words, against this reader's own pace in the chapter: where a slip shows first
  function fitOf(runs, take, pieces) {
    let W = 0, S = 0; runs.forEach(x => { const ks = take.get(x.from); if (ks) { W += x.words; S += takeLen(ks, pieces); } });
    const wps = S > 0 ? W / S : 2.5, out = new Map();
    runs.forEach(x => { const ks = take.get(x.from); if (!ks) return; const want = x.words / wps, got = takeLen(ks, pieces);
      if (got > want * 1.9 && got - want > 1.2) out.set(x.from, "long"); else if (got < want * 0.5 && want - got > 1.0) out.set(x.from, "short"); });
    return out;
  }
  // make the chapter's lines for reader r from its pieces (one piece: the piece itself; several: joined, pauses kept)
  async function buildLines(r, c, rec) {
    // a pickup that has come in for a line is that line's audio, placed or not: it stays, and takes none of their takes
    const pks = (rec.lines || []).filter(l => l.pk), held = heldOf(r, c); pks.forEach(l => { if (!(rec.fix && rec.fix.pin && rec.fix.pin[l.from] != null)) held.add(l.from); });
    const runs = orderRuns(c, r), P = rec.pieces || [], { take, left, wants } = allocate(runs, P, rec.fix, held), fit = fitOf(runs, take, P);
    const d = c === B.chap ? await dir() : await Store.chapterAudioDir(B.book, c), R = LRAudio.RATE, stamp = Date.now().toString(36), lines = [];
    const had = new Map((rec.lines || []).filter(l => l.sig && l.file).map(l => [l.sig, l.file]));   // lines whose takes haven't changed keep their file
    for (const x of runs) {
      const ks = take.get(x.from); if (!ks) continue;
      const ps = ks.map(k => P[k]), last = ps[ps.length - 1], f = fit.get(x.from);
      let file = ps[0].file; const sig = ps.length > 1 ? ps.map(p => p.file + ":" + p.hin + ":" + p.dur + ":" + (p.tail || 0) + ":" + (p.post || 0)).join("|") : undefined;
      if (ps.length > 1 && had.has(sig)) file = had.get(sig);
      else if (ps.length > 1) {
        file = "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-L" + x.from + ".wav";
        const w = await LRAudio.WavWriter.create(d, file, R);
        for (let j = 0; j < ps.length; j++) { const p = ps[j], a = j ? p.hin : 0, b = p.hin + p.dur + (j < ps.length - 1 ? p.tail || 0 : Math.min(0.6, p.post || 0)); w.push(await LRAudio.readPCM(await (await d.getFileHandle(p.file)).getFile(), a, b - a)); }
        await w.close();
      }
      lines.push({ n: lines.length + 1, file, from: x.from, to: x.to, text: x.text, dur: +takeLen(ks, P).toFixed(4), hin: ps[0].hin || 0, hout: Math.min(0.6, last.post || 0), pieces: ks.map(k => k + 1), sig,
        check: f === "long" ? "longer than its words: a missed ✂, or the next line's take?" : f === "short" ? "shorter than its words: an extra ✂, or the wrong take?" : undefined, src: rec.src });
    }
    for (const pl of pks) if (!lines.some(l => l.from === pl.from)) lines.push(pl);
    rec.lines = lines; rec.left = left.length ? left.map(k => k + 1) : undefined;
    if (c === B.chap) {                          // which takes each line file holds, while a clip or the list uses it (🧩 takes not in)
      const lf = Object.assign({}, rec.lf || {}); lines.forEach(l => { if (l.pieces && l.pieces.length > 1) lf[l.file] = l.pieces.map(n => n - 1); });
      const used = new Set(lines.map(l => l.file)); B.audio.tracks.forEach(t => t.clips.forEach(z => used.add(z.file)));
      for (const f in lf) if (!used.has(f)) delete lf[f];
      rec.lf = Object.keys(lf).length ? lf : undefined;
    }
    const miss = runs.filter(x => !take.has(x.from) && !held.has(x.from)).map(x => x.from); rec.missing = miss.length ? miss : undefined;
    rec.places = runs.reduce((s, x) => s + (held.has(x.from) && !(rec.fix && rec.fix.pin && rec.fix.pin[x.from] != null) ? 0 : (rec.fix && rec.fix.u && rec.fix.u[x.from] != null) ? rec.fix.u[x.from] : wants.has(x.from) ? wants.get(x.from) : x.units), 0);
    rec.held = held.size ? held.size : undefined;
    return rec;
  }
  // the pieces of a recording cut at its marks: [{a, b}] speech spans (with a little air) → piece files with their handles
  async function writePieces(d, prefix, x, spans) {
    const R = LRAudio.RATE, L = x.length / R, out = [];
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i], nx = spans[i + 1], hin = Math.min(0.6, s.a), post = Math.min(1.2, L - s.b), tail = nx ? Math.max(0, Math.min(post, nx.a - s.b)) : 0;
      const file = prefix + "-" + String(i + 1).padStart(3, "0") + ".wav";
      await writeSeg(d, file, x, s.a - hin, s.b + post);
      out.push({ file, dur: +(s.b - s.a).toFixed(4), hin: +hin.toFixed(4), post: +post.toFixed(4), tail: +tail.toFixed(4) });
    }
    return out;
  }
  // ---- ✂ Re-cut at pauses: a send with fewer takes than places (✂ marks missing). Every cut they made stays a cut; inside
  // their takes, the clearest pauses become cuts until there's a take for each place. Cuts fall inside pauses, so every bit
  // of their audio stays in a take. Their clips in the chapter are then re-spliced (one Undo puts it all back). ----
  async function recutSend(r, o) {
    o = o || {};
    if (B.rec || B.busy) return null;
    const rec = duetData()[r]; if (!rec || !rec.pieces) return null;
    const places = rec.places != null ? rec.places : orderRuns(B.chap, r).reduce((s, x) => s + x.units, 0), P = rec.pieces, need = places - P.length;
    if (need <= 0) { if (!o.quiet) toast(nm(r) + " already has a take for each place."); return null; }
    B.busy = "splice"; busyNote("Re-cutting " + nm(r) + "'s takes at the pauses…");
    try {
      const d = await dir(), R = LRAudio.RATE, cands = [], auds = [];
      for (let k = 0; k < P.length; k++) {
        const p = P[k], ab = await d.getFileHandle(p.file).then(h => h.getFile()).then(async f => { const h = await LRAudio.wavInfo(f); return LRAudio.readPCM(f, 0, h.dataLen / (h.bits / 8 * h.ch) / h.rate); }).catch(() => null); auds.push(ab);
        if (!ab) continue;
        const x = ab, E = envOf(x), lo = Math.round((p.hin + 0.3) * 100), hi = Math.round((p.hin + p.dur - 0.3) * 100);
        let s = -1;                                     // pauses of 0.35 s or more inside the speech
        for (let f = lo; f <= hi; f++) { const quiet = f < E.n && E.env[f] < E.thr; if (quiet && s < 0) s = f; else if (!quiet && s >= 0) { if (f - s >= 35) cands.push({ k, a: s / 100, b: f / 100, len: f - s }); s = -1; } }
      }
      const pick = cands.sort((a, b) => b.len - a.len).slice(0, need);
      if (!pick.length) { if (!o.quiet) toast("No clear pauses in " + nm(r) + "'s takes to cut at."); return { added: 0, need }; }
      const stamp = Date.now().toString(36), out = [];
      for (let k = 0; k < P.length; k++) {
        const cuts = pick.filter(c => c.k === k).sort((a, b) => a.a - b.a), p = P[k], ab = auds[k];
        if (!cuts.length || !ab) { out.push(p); continue; }
        const x = ab, spans = []; let a = p.hin;
        for (const c of cuts) { spans.push({ a, b: c.a + 0.05 }); a = c.b - 0.05; }   // each span keeps a breath of its pause
        spans.push({ a, b: p.hin + p.dur });
        const ps = await writePieces(d, "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-r" + (k + 1), new Float32Array(x), spans);
        ps[0].heard = p.heard; ps[ps.length - 1].tail = p.tail || 0;
        out.push(...ps);
      }
      const had = B.audio.tracks.some(t => t.clips.some(c => c.line && c.line.r === r));
      if (!o.noUndo) pushUndo();
      rec.pieces = out; rec.fix = undefined; rec.lf = undefined; rec.recut = (rec.recut || 0) + pick.length;
      await buildLines(r, B.chap, rec);
      B.busy = null;
      if (had) await resplice(r, true);
      Store.saveBook(B.book); B.peaks = B.peaks || {}; loadPeaks(); edited(); renderSide();
      if (!o.quiet) notice("✂ " + nm(r) + ": " + pick.length + " cut" + (pick.length === 1 ? "" : "s") + " added at pauses, keeping every cut of theirs: " + out.length + " takes for " + places + " places" + (out.length < places ? " (no more clear pauses: the rest by ✂ by hand)" : "") + (had ? ", re-spliced" : "") + ". Nothing was thrown away. ⌘Z undoes it.");
      return { added: pick.length, need, takes: out.length, places, had };
    } catch (e) { console.error(e); toast("Couldn't re-cut: " + e.message); return null; }
    finally { B.busy = null; busyNote(""); }
  }
  // ---- fixing a slip: the line's pieces change, everything after re-flows, and the chapter is re-spliced for that reader ----
  // a fix on a line changes that line and the ones after it, and nothing before it: the lines before keep the takes they
  // have (fix.keep), and only clips from the line on are swapped, where they sit. Lines with no clip aren't put in.
  function freezeBefore(r, rec, from) {
    const fix = fixOf(rec), runs = orderRuns(B.chap, r), at = runs.findIndex(z => z.from === from); if (at < 0) return;
    fix.keep = fix.keep || {};
    runs.forEach((x, i) => {
      if (i >= at) { delete fix.keep[x.from]; return; }
      if (fix.keep[x.from]) return;
      const l = (rec.lines || []).find(z => z.from === x.from); fix.keep[x.from] = l && l.pieces ? l.pieces.map(n => n - 1) : [];
    });
  }
  // A fix works on the clip you're on: every clip that starts before it is locked, whatever line it is (and so is a line
  // you've ticked ✓ Good, wherever it is). Fixing a locked clip directly works on it: it becomes the clip you're on.
  const clipOf = (r, from) => { let best = null; B.audio.tracks.forEach(t => t.clips.forEach(c => { if (c.line && c.line.r === r && c.line.from === from && (!best || c.at < best.at)) best = c; })); return best; };
  const takesOf = (rec, f) => { const l = (rec.lines || []).find(z => z.from === f); return l && l.pieces ? l.pieces.map(n => n - 1) : []; };
  function lockBefore(r, rec, from, t0) {
    freezeBefore(r, rec, from);
    const fix = fixOf(rec);
    if (t0 != null) B.audio.tracks.forEach(t => t.clips.forEach(c => { if (c.line && c.line.r === r && c.at < t0 - 0.01 && c.line.from !== from && !fix.keep[c.line.from]) fix.keep[c.line.from] = takesOf(rec, c.line.from); }));
    if (fix.ok) { delete fix.ok[from]; for (const f in fix.ok) if (!fix.keep[f]) { const l = (rec.lines || []).find(z => z.from === +f); if (isOk(rec, l)) fix.keep[f] = takesOf(rec, +f); } }
    if (t0 != null) fix.lockAt = +t0.toFixed(3);
  }
  // what's before the clip you're on, as it stands: checked again after the fix
  const lockSig = t0 => t0 == null ? "" : JSON.stringify(B.audio.tracks.map(t => t.clips.filter(c => c.at < t0 - 0.01).map(c => [c.file, +c.at.toFixed(3), +(c.off || 0).toFixed(3), c.line ? c.line.from : null])));
  async function reflow(r, rec, from, opts) {
    opts = opts || {};                           // the caller has pushed Undo before changing anything
    const t0 = opts.t0, before = lockSig(t0);
    B.busy = "splice"; busyNote("Re-flowing " + nm(r) + "'s lines…"); let n = 0;
    try { await buildLines(r, B.chap, rec); n = respliceFrom(r, rec, from, opts.empty, t0); } finally { B.busy = null; busyNote(""); }
    if (t0 != null && lockSig(t0) !== before) {  // the safety net: nothing before the clip you're on may change
      restore(B.undo.pop()); toast("⚠ That fix would have moved clips before " + clock(t0) + ", so it was undone. Nothing changed. (Tell Claude which fix it was.)");
      renderSide(); renderEditBar(); renderTransport(); return false;
    }
    Store.saveBook(B.book); edited(); renderSide();
    if (t0 != null) notice("🔒 " + (n ? n + " clip" + (n === 1 ? "" : "s") + " from " + clock(t0) + " on changed" : "No clips changed") + "; nothing before " + clock(t0) + " moved. ⌘Z undoes it.");
    return true;
  }
  function respliceFrom(r, rec, from, emptyLine, t0) {
    const runs = orderRuns(B.chap, r), at = Math.max(0, runs.findIndex(z => z.from === from)), after = new Set(runs.slice(at).map(z => z.from)), todo = [];
    B.audio.tracks.forEach((t, ti) => t.clips.forEach(c => {
      if (!c.line || c.line.r !== r || !after.has(c.line.from) || c.pk || /^pk-/.test(c.file || "")) return;
      if (t0 != null && c.at < t0 - 0.01) return;                                  // before the clip you're on: locked
      const l = (rec.lines || []).find(z => z.from === c.line.from);
      if (emptyLine && c.line.from === from && !l) todo.push({ ti, c, out: true });   // Empty: its wrong take comes out, nothing moves
      else if (l && c.file !== l.file) todo.push({ ti, c, l });
    }));
    todo.sort((a, b) => b.c.at - a.c.at);       // latest first, so swapping one never moves an earlier one
    for (const z of todo) { const ci = B.audio.tracks[z.ti].clips.indexOf(z.c); if (ci < 0) continue; if (z.out) B.audio.tracks[z.ti].clips.splice(ci, 1); else swapClip(z.ti, ci, z.l); }
    return todo.length;
  }
  const fixOf = rec => { const f = rec.fix = rec.fix || {}; f.u = f.u || {}; f.skip = f.skip || []; f.pin = f.pin || {}; f.keep = f.keep || {}; return f; };
  async function orderFix(r, from, op, clip) {
    if (B.rec || B.busy) return;
    const rec = duetData()[r]; if (!rec || !rec.pieces) return;
    if (op === "which") return whichLine(r, from, clip);
    const runs = orderRuns(B.chap, r), x = runs.find(z => z.from === from); if (!x) return;
    const src = clip || clipOf(r, from), t0 = src ? src.at : null;
    pushUndo(); lockBefore(r, rec, from, t0);
    const fix = fixOf(rec), { take } = allocate(runs, rec.pieces, fix, heldOf(r, B.chap)), ks = take.get(from) || [], cur = fix.u[from] != null ? fix.u[from] : ks.length || x.units;
    if (op === "more") fix.u[from] = cur + 1;
    else if (op === "fewer") fix.u[from] = Math.max(0, Math.min(cur, ks.length) - 1);
    else if (op === "empty") fix.u[from] = 0;
    else if (op === "skip") { if (!ks.length) return; fix.skip.push(ks[0]); }
    else if (op === "split") { if (!ks.length) return; if (!(await splitPiece(r, rec, ks[ks.length - 1]))) { toast("No pause in that take to split it at: use Cut by hand, and click where the cut goes."); return; } }
    else if (op === "reset") { delete fix.u[from]; delete fix.pin[from]; }
    await reflow(r, rec, from, { empty: op === "empty", t0 });
  }
  // "this take is that line": take k (0-based) starts line `from`, and the lines after it follow on in order from there.
  // The lines before keep what they have. A pin further on that no longer fits after it gives way, and says so.
  async function orderPin(r, from, k, o) {
    if (B.rec || B.busy) return;
    const rec = duetData()[r]; if (!rec || !rec.pieces || k < 0 || k >= rec.pieces.length) return;
    const runs = orderRuns(B.chap, r), at = runs.findIndex(z => z.from === from); if (at < 0) return;
    o = o || {}; const src = o.src || clipOf(r, from), t0 = o.t0 != null ? o.t0 : src ? src.at : null;
    pushUndo(); if (o.src && o.src.line.from !== from) o.src.line = { r, from }; lockBefore(r, rec, from, t0);
    const fix = fixOf(rec), gone = [];
    for (const f in fix.pin) { const j = runs.findIndex(z => z.from === +f); if (j < 0 || (j > at && fix.pin[f] <= k)) { delete fix.pin[f]; if (j > at) gone.push(runs[j]); } }
    fix.pin[from] = k; fix.skip = fix.skip.filter(z => z !== k); if (fix.u[from] === 0) delete fix.u[from];
    if (!(await reflow(r, rec, from, { t0 }))) return;
    notice("📌 Take " + (k + 1) + " is now “" + short(runs[at].text, 8) + "”; the lines after it follow on, nothing before it moved." + (gone.length ? " The pin on “" + short(gone[0].text, 6) + "” came before this take, so it was lifted." : ""));
  }
  // "This take is…": the clip you're on is that line. Only its label changes: no audio, and no other clip. The line it was
  // labelled is left without a take (to ⤓ Place where it belongs). ↪ Line up the rest from here then re-flows what follows.
  async function labelAs(r, to, src) {
    if (B.rec || B.busy || !src || !src.line) return;
    const rec = duetData()[r], old = src.line.from; if (!rec || !rec.pieces || old === to) return;
    const lo = (rec.lines || []).find(z => z.from === old); if (!lo || !lo.pieces) { toast("That clip has no take to say which line it is."); return; }
    const y = orderRuns(B.chap, r).find(z => z.from === to); if (!y) return;
    pushUndo();
    const fix = fixOf(rec);
    orderRuns(B.chap, r).forEach(x => { fix.keep[x.from] = takesOf(rec, x.from); });   // every other line keeps what it has
    fix.keep[to] = lo.pieces.map(n => n - 1); fix.keep[old] = [];
    delete fix.pin[to]; delete fix.pin[old]; delete fix.u[to]; delete fix.u[old]; if (fix.ok) { delete fix.ok[to]; delete fix.ok[old]; }
    src.line = { r, from: to };
    await buildLines(r, B.chap, rec);
    const ln = (rec.lines || []).find(z => z.from === to); if (ln && ln.file !== src.file && Math.abs(ln.dur - src.dur) < 0.02) { src.file = ln.file; src.off = ln.hin || 0; }
    fix.lockAt = +src.at.toFixed(3); B.lastLabel = { r, from: to, clip: src };
    const twice = B.audio.tracks.some(t => t.clips.some(c => c !== src && c.line && c.line.r === r && c.line.from === to));
    Store.saveBook(B.book); edited(); renderSide();
    notice("🏷 This clip is “" + short(y.text, 8) + "” now. Nothing else changed." + (twice ? " That line is in twice: check its other clip." : "") + " ↪ Line up the rest from here (in its pop-up) re-flows the clips after it.");
  }
  // the takes after a labelled clip go to the lines after its line, from the clip on (nothing before it changes)
  async function lineUpRest(r, from, clip) {
    const rec = duetData()[r]; if (!rec || !rec.pieces || !clip) return;
    const runs = orderRuns(B.chap, r), i = runs.findIndex(z => z.from === from), y = runs[i + 1], l = (rec.lines || []).find(z => z.from === from);
    if (!y || !l || !l.pieces) { toast("No lines after this one to line up."); return; }
    const k = l.pieces[l.pieces.length - 1];     // the take after this line's last
    if (k >= rec.pieces.length) { toast("No takes after this one."); return; }
    B.lastLabel = null;
    return orderPin(r, y.from, k, { t0: clip.at + clip.dur - 0.05 });
  }
  // the same after a labelled clip, by word timing: from the line after it, starting with the take after its own
  async function restByTiming(r, from, clip) {
    const rec = duetData()[r]; if (!rec || !rec.pieces || !clip) return;
    const runs = orderRuns(B.chap, r), i = runs.findIndex(z => z.from === from), y = runs[i + 1], l = (rec.lines || []).find(z => z.from === from);
    if (!y || !l || !l.pieces) { toast("No lines after this one to line up."); return; }
    return alignFrom(r, y.from, null, { k0: l.pieces[l.pieces.length - 1], t0: clip.at + clip.dur - 0.05 });
  }
  // a take named by its number (the lists): the clip it's on is relabelled; a take not in yet is pinned
  async function labelTake(r, k, to, from) {
    const rec = duetData()[r]; if (!rec || !rec.pieces) return;
    if (from == null) { const l = (rec.lines || []).find(z => z.pieces && z.pieces[0] === k + 1); from = l ? l.from : null; }
    const src = from != null ? clipOf(r, from) : null;
    if (src) return labelAs(r, to, src);
    return orderPin(r, to, k);
  }
  // a piece holding two takes (a missed ✂): cut it at its longest pause, or where you clicked (at: seconds into its file)
  async function splitPiece(r, rec, k, at) {
    const d = await dir(), p = rec.pieces[k], f = await (await d.getFileHandle(p.file)).getFile(), x = await LRAudio.readPCM(f, 0, p.hin + p.dur + (p.post || 0));
    let cutA, cutB;
    if (at != null) { if (at < p.hin + 0.15 || at > p.hin + p.dur - 0.15) return false; cutA = cutB = at; }
    else {
      const E = envOf(x), lo = Math.round((p.hin + 0.4) * 100), hi = Math.round((p.hin + p.dur - 0.4) * 100); let best = null, s0 = -1;
      for (let f2 = lo; f2 <= hi + 1; f2++) { const q = f2 <= hi && E.env[f2] < E.thr; if (q && s0 < 0) s0 = f2; if (!q && s0 >= 0) { if (!best || f2 - s0 > best[1] - best[0]) best = [s0, f2]; s0 = -1; } }
      if (!best || best[1] - best[0] < 15) return false;
      cutA = best[0] * 0.01 + 0.2; cutB = best[1] * 0.01 - 0.12;
    }
    const stamp = Date.now().toString(36), one = { a: p.hin, b: cutA }, two = { a: cutB, b: p.hin + p.dur };
    const ps = await writePieces(d, "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-split", x, [one, two]);
    ps[1].tail = p.tail; ps[1].post = Math.min(ps[1].post, p.post || 0); if (p.heard != null) ps[0].heard = ps[1].heard = p.heard;
    rec.pieces.splice(k, 1, ps[0], ps[1]);
    if (rec.fix) { if (rec.fix.skip) rec.fix.skip = rec.fix.skip.map(z => z > k ? z + 1 : z); if (rec.fix.pin) for (const f2 in rec.fix.pin) if (rec.fix.pin[f2] > k) rec.fix.pin[f2]++;
      if (rec.fix.keep) for (const f2 in rec.fix.keep) rec.fix.keep[f2] = rec.fix.keep[f2].map(z => z > k ? z + 1 : z); }
    if (rec.lf) for (const f2 in rec.lf) rec.lf[f2] = rec.lf[f2].flatMap(z => z > k ? [z + 1] : z === k ? [k, k + 1] : [z]);
    return true;
  }
  // ✂ by hand: the line's clip is selected and marked on the waveform, and a red line follows the mouse over it. A click
  // inside the clip cuts there: the line keeps the part before, the part after goes to the next line and the rest follow
  // on (the pop-up offers the other way round). A click outside cuts nothing. Esc or Cancel leaves it.
  // the clip ✂ by hand works on: the one you clicked (a line can have two clips, after 📍, ⤓ Place or a pickup)
  function cutClip(cp) {
    if (!cp) return null;
    for (let ti = 0; ti < B.audio.tracks.length; ti++) { const ci = B.audio.tracks[ti].clips.indexOf(cp.clip); if (ci >= 0) return { ti, ci, c: cp.clip }; }
    return null;
  }
  function cutByHand(x, clip) {
    if (B.rec || B.busy) return;
    const rec = duetData()[x.r], l = lineFor(x), p = placedClip(x), c = clip || (p && B.audio.tracks[p.ti].clips[p.ci]);
    if (!rec || !rec.pieces || !l || !l.pieces) { toast("Only takes cut at ✂ marks can be cut here."); return; }
    if (!c) { toast("Place the line first (📍 or ⤓), then cut it where you hear the join."); return; }
    if (c.file !== l.file) { toast("That clip isn't this line's take any more (an old cut): ⤓ Place or 🔁 it first."); return; }
    B.cutPick = { r: x.r, from: x.from, clip: c, hover: null }; B.lastCut = null;
    const at = cutClip(B.cutPick); if (at) B.selTake = { ti: at.ti, ci: at.ci };
    renderEditBar(); renderTransport();
  }
  async function cutAim(t) {
    const cp = B.cutPick, at = cutClip(cp); if (!at) { B.cutPick = null; drawWave(); return; }
    const c = at.c, miss = msg => { cp.miss = Date.now(); cp.msg = msg; drawWave(); setTimeout(() => B && drawWave(), 2600); };   // the banner says why, in red
    if (t <= c.at + 0.05 || t >= c.at + c.dur - 0.05) return miss("Click inside the red clip");
    const r = await cutPicked(t);
    if (typeof r === "string") { B.cutPick = cp; return miss(r); }       // refused: still on, so you can click again
    reselectLine(cp.r, cp.from);
  }
  // the cut itself. A line made of several takes, clicked at (or near) the join between two of them: the takes after the
  // join go to the next line (as − take would). Anywhere else the take is cut in two where you clicked.
  // Returns a reason (a string) when it can't cut there.
  async function cutPicked(t) {
    const cp = B.cutPick; B.cutPick = null; if (!cp) return false;
    const x = theirRuns().find(z => z.r === cp.r && z.from === cp.from), rec = duetData()[cp.r], l = x && lineFor(x), pc = x && placedClip(x), at = cutClip(cp) || (pc && { c: B.audio.tracks[pc.ti].clips[pc.ci] }); if (!l || !at || !rec) return true;
    const c = at.c; if (t < c.at || t > c.at + c.dur || c.file !== l.file) return "Click inside the red clip";
    let pos = c.off + (t - c.at), k = -1, s = 0, join = -1;
    for (let j = 0; j < l.pieces.length; j++) {
      const P = rec.pieces[l.pieces[j] - 1], last = j === l.pieces.length - 1, a = j ? P.hin : 0, b = P.hin + P.dur + (last ? Math.min(0.6, P.post || 0) : P.tail || 0);
      const speechEnd = s + (P.hin + P.dur - a);                           // where this take's words end, in the line's audio
      if (!last && pos >= speechEnd - 0.3 && pos <= s + (b - a) + 0.3) { join = j + 1; break; }
      if (j && pos <= s + 0.3) { join = j; break; }                        // just after the join, at the next take's start
      if (pos <= s + (b - a) || last) { k = l.pieces[j] - 1; pos = a + (pos - s); break; }
      s += b - a;
    }
    const t0 = c.at; pushUndo(); lockBefore(cp.r, rec, cp.from, t0);
    if (join > 0) { fixOf(rec).u[cp.from] = join; await reflow(cp.r, rec, cp.from, { t0 }); notice("✂ Cut at the join: this line keeps " + (join === 1 ? "its first take" : "its first " + join + " takes") + ", and the takes after it go to the next lines."); return true; }
    if (k < 0) return true;
    const P = rec.pieces[k];
    if (pos < P.hin + 0.15 || pos > P.hin + P.dur - 0.15) { B.undo.pop(); return "Too close to the start or end of a take: click a little further in"; }
    await splitPiece(cp.r, rec, k, pos);
    await reflow(cp.r, rec, cp.from, { t0 }); B.lastCut = { r: cp.r, from: cp.from, k };
    return true;
  }
  // Which line is this? Listen to the line's take, find the line of theirs it matches, and pin it there. A short line that
  // could be several gets a choice instead of a guess.
  async function whichLine(r, from, clip) {
    const rec = duetData()[r], l = (rec && rec.lines || []).find(z => z.from === from); if (!l || !l.pieces) { toast("No take on that line to listen to."); return; }
    const k = l.pieces[0] - 1, p = rec.pieces[k], runs = orderRuns(B.chap, r), here = runs.findIndex(z => z.from === from);
    B.busy = "listen"; busyNote("Listening to take " + (k + 1) + "…");
    let heard = "";
    try { const f = await (await (await dir()).getFileHandle(p.file)).getFile(); heard = await LRProof.hear(await LRAudio.readPCM(f, p.hin, p.dur), "careful"); }
    catch (e) { toast("Couldn't listen to it: " + e.message); return; } finally { B.busy = null; busyNote(""); }
    const key = w => Prep.matchKey(w), hw = LRProof.split(heard).map(key).filter(Boolean);
    if (!hw.length) { toast("Heard nothing in take " + (k + 1) + "."); return; }
    const score = x => { const rw = x.text.split(/\s+/).map(key).filter(Boolean), bag = new Map(); rw.forEach(w => bag.set(w, (bag.get(w) || 0) + 1)); let n = 0; hw.forEach(w => { if (bag.get(w)) { n++; bag.set(w, bag.get(w) - 1); } }); return 2 * n / (hw.length + rw.length); };
    const ranked = runs.map((x, i) => ({ x, s: score(x) - Math.abs(i - here) * 0.004 })).sort((a, b) => b.s - a.s);
    const best = ranked[0], second = ranked[1] || { s: 0 };
    if (best.s >= 0.5 && best.s - second.s >= 0.2) { if (best.x.from === from) { notice("👂 Take " + (k + 1) + " is this line (“" + short(heard, 10) + "”): it's in the right place."); return; } const src = clip || clipOf(r, from); return src ? labelAs(r, best.x.from, src) : orderPin(r, best.x.from, k); }
    B.which = { r, k, from, clip: clip || clipOf(r, from), heard, opts: ranked.slice(0, 3).filter(z => z.s > 0.15).map(z => z.x.from) };
    renderSide(); notice("👂 Take " + (k + 1) + ": “" + short(heard, 12) + "”. Pick its line in Collaborate.");
  }
  function whichHtml(r, dis) {
    const w = B.which; if (!w || w.r !== r) return "";
    const runs = orderRuns(B.chap, r);
    return `<div class="stu-note warn-note">👂 Take ${w.k + 1} sounds like “${esc(short(w.heard, 14))}”. Which line is it?</div><div class="fx-chips">${w.opts.map(f => { const x = runs.find(z => z.from === f); return x ? `<button class="stu-btn" data-p="opin:${esc(r)}:${f}:${w.k}" ${dis}>${esc(qt(short(x.text, 8)))}</button>` : ""; }).join("")}<button class="stu-btn quiet" data-p="owhichx" title="Leave it as it is">None of these</button></div>`;
  }
  // the review: a count, then any line whose length doesn't fit, with its fixes (every line's fixes are in All lines)
  function orderFixBtns(r, x, dis) {
    const e = esc(r), f = x.from;
    return `<button class="stu-btn" data-p="ofix:${e}:${f}:more" ${dis} title="This line takes the next take too (an extra ✂ cut it in two)">+ take</button><button class="stu-btn" data-p="ofix:${e}:${f}:fewer" ${dis} title="This line gives its last take to the next line">− take</button><button class="stu-btn" data-p="ofix:${e}:${f}:split" ${dis} title="Its take holds two lines (a missed ✂): cut it at the pause">✂ Split</button><button class="stu-btn" data-p="ofix:${e}:${f}:skip" ${dis} title="Leave its first take out (a flub or a stray)">Skip take</button><button class="stu-btn" data-p="ofix:${e}:${f}:empty" ${dis} title="Not recorded: leave it empty (mark it as a pickup)">Empty</button><button class="stu-btn" data-p="ofix:${e}:${f}:which" ${dis} title="Listen to its take and put it on the line it matches; the rest follow on">👂 Which line?</button>`;
  }
  const orderFixSel = (x, dis) => `<select class="stu-in" data-ofix="${esc(x.r)}:${x.from}" ${dis} title="Fix the order from this line on"><option value="">Fix…</option><option value="more">+ take (an extra ✂ cut it)</option><option value="fewer">− take (it has the next line's)</option><option value="split">✂ Split its take (a missed ✂)</option><option value="skip">Skip its take (a flub)</option><option value="empty">Empty (not recorded)</option><option value="which">👂 Which line is this? (listens)</option><option value="reset">As written</option></select>`;
  // the row's take, and whether the sender's word timing says it was read during another line of theirs
  function takeInfo(x, l) {
    const rec = duetData()[x.r]; if (!rec || !rec.pieces || !l || !l.pieces) return { label: "" };
    const label = (l.pieces.length === 1 ? "take " : "takes ") + l.pieces.join("+"), hs = l.pieces.map(n => (rec.pieces[n - 1] || {}).heard).filter(h => h != null);
    const other = hs.length && !hs.includes(x.from) ? theirRuns().find(z => z.r === x.r && z.from === hs[0]) : null;
    const twin = (rec.lines || []).find(z => z.from !== x.from && z.pieces && z.pieces.some(n => l.pieces.includes(n))), dup = twin ? theirRuns().find(z => z.r === x.r && z.from === twin.from) : null;
    return { label, other, dup };
  }
  // what every row of their lines can do: place it at the playhead (nothing else moves), cut it by hand, say which line its take is
  function rowBtns(x, i, dis, noSel) {
    const l = lineFor(x), rec = duetData()[x.r], ordered = rec && rec.pieces && l && l.pieces;
    const near = ordered ? orderRuns(B.chap, x.r) : [], at = near.findIndex(z => z.from === x.from);
    return (l ? `<button class="stu-btn" data-p="lin:${i}" ${dis} title="Place it at the playhead: snaps to the pause there and makes room (a line that's in moves there)">⤓ Place</button><button class="stu-btn" data-p="lhere:${i}" ${dis} title="Place this take at the playhead. Nothing else moves">📍</button>` : "") +
      (ordered ? `<button class="stu-btn" data-p="lcut:${i}" ${dis} title="Cut by hand: click on its clip where the cut goes (two takes stuck together)">✂ by hand</button>` +
        lineSearch(x.r, `data-opin="${esc(x.r)}:${l.pieces[0] - 1}:${x.from}"`, dis, "This take is… (type to search)", "This take is another line: type a few of its words. Only its label changes") : "") +
      (rec && rec.pieces && !noSel ? orderFixSel(x, dis) : "");
  }
  // ---- finding a line by its words: a box that searches every line of theirs in the chapter (its list: lineList) ----
  const lineVal = (i, x) => (i + 1) + " · " + qt(short(x.text, 10));
  const listId = r => "ln-" + String(r).replace(/[^\w-]+/g, "");
  function lineList(r) { return `<datalist id="${listId(r)}">${orderRuns(B.chap, r).map((x, i) => `<option value="${esc(lineVal(i, x))}"></option>`).join("")}</datalist>`; }
  const lineSearch = (r, attr, dis, ph, tip, val) => `<input class="stu-in ln-find" list="${listId(r)}" ${attr} ${dis} placeholder="${esc(ph)}" title="${esc(tip)}" value="${esc(val || "")}">`;
  // the line a search box names (its number), or null
  function lineFrom(r, v) { const m = /^\s*(\d+)\s*·/.exec(v || "") || /^\s*(\d+)\s*$/.exec(v || ""); const x = m && orderRuns(B.chap, r)[+m[1] - 1]; if (x) return x.from;
    const q = String(v || "").toLowerCase().replace(/[“”"]/g, "").trim(); if (q.length < 3) return null; const hit = orderRuns(B.chap, r).filter(z => z.text.toLowerCase().replace(/[“”"]/g, "").includes(q)); return hit.length === 1 ? hit[0].from : null; }

  // ---- 🎯 by word timing: from this line on, each take goes to the line their word timing heard it on (a take with none
  // goes with the one before it). Nothing before the clip you're on moves; ✓ Good lines keep theirs. Only when you ask. ----
  async function alignFrom(r, from, clip, o) {
    if (B.rec || B.busy) return; o = o || {};
    const rec = duetData()[r]; if (!rec || !rec.pieces) return;
    const P = rec.pieces; if (!P.some(p => p.heard != null)) { toast("This send has no word timing to line up by."); return; }
    const runs = orderRuns(B.chap, r), at = runs.findIndex(z => z.from === from); if (at < 0) return;
    const l = (rec.lines || []).find(z => z.from === from), k0 = o.k0 != null ? o.k0 : l && l.pieces ? l.pieces[0] - 1 : null;
    if (k0 == null) { toast("This line has no take to start from."); return; }
    const src = clip || clipOf(r, from), t0 = o.t0 != null ? o.t0 : src ? src.at : null;
    pushUndo(); lockBefore(r, rec, from, t0);
    const fix = fixOf(rec), after = runs.slice(at).filter(x => !fix.keep[x.from]), keys = new Set(after.map(x => x.from)), locked = new Set(Object.values(fix.keep).flat());
    const groups = new Map(); let cur = null;
    for (let k = k0; k < P.length; k++) {
      if (fix.skip.includes(k) || locked.has(k)) continue;
      const h = P[k].heard; if (h != null) cur = keys.has(h) ? h : null;
      if (cur == null) continue; if (!groups.has(cur)) groups.set(cur, []); groups.get(cur).push(k);
    }
    let n = 0; after.forEach(x => { const ks = groups.get(x.from) || []; fix.keep[x.from] = ks; delete fix.u[x.from]; delete fix.pin[x.from]; if (ks.length) n++; });
    if (!(await reflow(r, rec, from, { t0 }))) return;
    const empty = after.length - n;
    notice("🎯 Lined up by word timing from “" + short(runs[at].text, 6) + "”: " + n + " line" + (n === 1 ? "" : "s") + " got the takes heard on them" + (empty ? "; " + empty + " heard none (left empty, to check)" : "") + ". Nothing before it moved. ⌘Z undoes it.");
  }
  // where several takes in a row sound like other lines: the first of them (null when it all agrees)
  function driftAt(r) {
    const rec = duetData()[r]; if (!rec || !rec.pieces) return null;
    const runs = orderRuns(B.chap, r); let run = 0;
    for (let i = 0; i < runs.length; i++) {
      const x = runs[i], l = (rec.lines || []).find(z => z.from === x.from), ti = l && l.pieces && !isOk(rec, l) ? takeInfo(x, l) : null;
      if (ti && ti.other) { if (++run >= 2) { for (let j = i - 1; j >= 0; j--) { const y = runs[j], ly = (rec.lines || []).find(z => z.from === y.from), tj = ly && ly.pieces ? takeInfo(y, ly) : null; if (!tj || !tj.other) return runs[j + 1]; } return runs[0]; } }
      else if (l && l.pieces) run = 0;
    }
    return null;
  }

  // ---- 🧩 takes not in the chapter: every take of theirs whose audio no clip holds, with what it sounds like ----
  function clipTakes(rec, c) {
    const P = rec.pieces || [], k = P.findIndex(p => p.file === c.file); if (k >= 0) return [k];
    const l = (rec.lines || []).find(z => z.file === c.file && z.pieces); if (l) return l.pieces.map(n => n - 1);
    if (rec.lf && rec.lf[c.file]) return rec.lf[c.file].slice();
    // an older line file: the run of takes as long as it (when only one run is)
    if (c.line && /-L\d+\.wav$/.test(c.file)) { const hits = []; for (let a = 0; a < P.length; a++) for (let b = a + 1; b < Math.min(P.length, a + 5); b++) { const ks = []; for (let z = a; z <= b; z++) ks.push(z); if (Math.abs(takeLen(ks, P) - c.dur) < 0.03) hits.push(ks); } if (hits.length === 1) return hits[0]; }
    return null;
  }
  function unusedTakes(r) {
    const rec = duetData()[r]; if (!rec || !rec.pieces) return [];
    const inn = new Set(); B.audio.tracks.forEach(t => t.clips.forEach(c => { if (c.line ? c.line.r === r : c.piece === r) (clipTakes(rec, c) || []).forEach(k => inn.add(k)); }));
    const out = []; rec.pieces.forEach((p, k) => { if (inn.has(k)) return; const g = out[out.length - 1];
      if (g && g.ks[g.ks.length - 1] === k - 1 && p.heard != null && g.heard === p.heard) g.ks.push(k); else out.push({ ks: [k], heard: p.heard }); });
    return out;
  }
  async function playTakes(r, ks, key) {
    const rec = duetData()[r], P = rec && rec.pieces; if (!P) return; let at = 0;
    const clips = ks.map((k, j) => { const p = P[k], c = { file: p.file, off: p.hin || 0, dur: p.dur + (j < ks.length - 1 ? p.tail || 0 : 0), at }; at += c.dur; return c; });
    return playLine({ clips, dur: at }, null, key);
  }
  // these takes are line `to` (every other line keeps what it has), then: just that ("use": swapped in where the line
  // sits, if it's in), 📍 at the playhead ("here"), ⤓ placed at the playhead ("place"), or onto a clip you've selected ("clip")
  async function useTakes(r, ks, to, how) {
    if (B.rec || B.busy) return;
    const rec = duetData()[r], x = orderRuns(B.chap, r).find(z => z.from === to); if (!rec || !rec.pieces) return;
    const st = B.selTake, sel = st && B.audio.tracks[st.ti] && B.audio.tracks[st.ti].clips[st.ci];
    if (how === "clip") { if (!sel || !sel.line || sel.line.r !== r) { toast("Click one of " + nm(r) + "'s clips first: its line gets these takes."); return; } to = sel.line.from; }
    const y = orderRuns(B.chap, r).find(z => z.from === to) || x; if (!y) { toast("Type the line first: a few of its words, or pick it from the list."); return; }
    if (how === "here" && B.playhead == null) { toast("Click where it goes first (that puts the playhead there)."); return; }
    pushUndo();
    const fix = fixOf(rec);
    orderRuns(B.chap, r).forEach(z => { fix.keep[z.from] = takesOf(rec, z.from).filter(k => !ks.includes(k)); });
    fix.keep[y.from] = ks.slice(); fix.skip = fix.skip.filter(k => !ks.includes(k)); delete fix.pin[y.from]; delete fix.u[y.from]; if (fix.ok) delete fix.ok[y.from];
    const p0 = placedClip(y), c0 = p0 && B.audio.tracks[p0.ti].clips[p0.ci], l0 = lineFor(y), real = !!(c0 && l0 && c0.file === l0.file);   // is it really that line (label and audio agree)?
    await buildLines(r, B.chap, rec);
    const l = lineFor(y), tk = "take" + (ks.length > 1 ? "s " : " ") + ks.map(k => k + 1).join("+");
    if (how === "clip") { const ci = B.audio.tracks[st.ti].clips.indexOf(sel); if (ci >= 0 && l) swapClip(st.ti, ci, l); edited(); renderSide(); notice("🧩 " + tk + " now play" + (ks.length > 1 ? "" : "s") + " on this clip (“" + short(y.text, 6) + "”). Its old take is back in the list. ⌘Z undoes it."); return; }
    if (how === "here") { placeHere(y, true); return; }
    if (how === "place") { await placeAt(y, true); notice("🧩 " + tk + " placed as “" + short(y.text, 6) + "”. ⌘Z undoes it."); return; }
    const p = real ? placedClip(y) : null; if (p && l) swapClip(p.ti, p.ci, l);   // a clip placed by ear under that label is left alone
    edited(); renderSide(); notice("🧩 " + tk + " " + (ks.length > 1 ? "are" : "is") + " now “" + short(y.text, 6) + "”" + (p ? ", swapped in where it sits" : c0 ? ": its clip at " + clock(c0.at) + " plays other audio, so it was left alone. ⤓ Place this where it goes" : ": ⤓ Place it where it goes") + ". ⌘Z undoes it.");
  }
  function unusedHtml(r, dis) {
    const rec = duetData()[r], gs = unusedTakes(r); if (!rec || !gs.length) return "";
    const runs = orderRuns(B.chap, r), skip = new Set((rec.fix && rec.fix.skip) || []);
    return `<div class="bd-sec"><details class="fold" data-fold="unused" ${foldOpen("unused") ? "open" : ""}><summary><b>🧩 ${gs.length} take${gs.length === 1 ? "" : "s"} of ${esc(nm(r))}'s not in the chapter</b></summary>
      <div class="stu-note">Every take no clip plays. Listen; type its line (or keep the one their word timing heard), then <b>Use</b> it (swapped in where that line sits), 📍 / ⤓ <b>Place</b> it at the playhead, or put it <b>on the selected clip</b>.</div>${lineList(r)}
      ${gs.map(g => { const i = runs.findIndex(z => z.from === g.heard), x = runs[i], key = "tk:" + r + ":" + g.ks[0], ks = g.ks.join("-"), e = esc(r), len = takeLen(g.ks, rec.pieces);
        return `<div class="co-line"><span class="n">🧩</span><span>take${g.ks.length > 1 ? "s" : ""} ${g.ks.map(k => k + 1).join("+")} · ${len.toFixed(1)} s${g.ks.some(k => skip.has(k)) ? " · skipped" : ""}<br><i>${x ? "sounds like " + esc(qt(short(x.text, 8))) : "no word timing"}</i></span>
          <span class="fx-chips">${audBtn(key, `data-p="tkplay:${e}:${ks}"`, "Listen")}${lineSearch(r, `data-tkline="${e}:${ks}"`, dis, "Its line… (type to search)", "Which line these takes are", x ? lineVal(i, x) : "")}<button class="stu-btn" data-p="tkuse:${e}:${ks}" ${dis} title="Make it that line: swapped in where the line sits (if it's in)">Use</button><button class="stu-btn" data-p="tkhere:${e}:${ks}" ${dis} title="Place it at the playhead as that line. Nothing else moves">📍</button><button class="stu-btn" data-p="tkplace:${e}:${ks}" ${dis} title="Place it at the playhead as that line: snaps to the pause and makes room">⤓ Place</button><button class="stu-btn" data-p="tkclip:${e}:${ks}" ${dis} title="The clip you've selected plays this take instead (its old take comes back to this list)">On selected clip</button></span></div>`; }).join("")}
    </details></div>`;
  }
  // ✓ on a line you've checked: it leaves the To look at list until its take changes
  const okSig = l => l && l.pieces ? l.pieces.join("+") : "";
  const isOk = (rec, l) => !!(rec && rec.fix && rec.fix.ok && l && rec.fix.ok[l.from] && rec.fix.ok[l.from] === okSig(l));
  function orderOk(x) {
    if (!x || B.rec || B.busy) return; const rec = duetData()[x.r], l = lineFor(x); if (!rec || !l || !l.pieces) return;
    pushUndo(); const f = fixOf(rec); f.ok = f.ok || {};
    if (isOk(rec, l)) delete f.ok[x.from]; else f.ok[x.from] = okSig(l);
    Store.saveBook(B.book); edited(); renderSide(); renderLineEd();
  }
  function orderHtml(r, dis) {
    const rec = duetData()[r]; if (!rec || !rec.pieces) return "";
    const runs = orderRuns(B.chap, r), fix = rec.fix || {}, skipped = (fix.skip || []).length, have = rec.pieces.length - skipped, places = rec.places != null ? rec.places : runs.reduce((s, x) => s + x.units, 0);
    const bad = (rec.lines || []).filter(l => { if (isOk(rec, l)) return false; const t = takeInfo(runs.find(z => z.from === l.from) || { r, from: l.from }, l); return l.check || t.other || t.dup; }), first = bad[0], ok = have === places && !bad.length;
    const pins = Object.keys(fix.pin || {}).length, fixes = Object.keys(fix.u || {}).length + skipped + pins;
    return `<div class="bd-sec ${ok ? "" : "recut"}"><details class="fold" data-fold="order" ${foldOpen("order") ? "open" : ""}><summary><b>${ok ? "✓" : "⚠"} ${esc(nm(r))}: ${have} take${have === 1 ? "" : "s"} for ${places} place${places === 1 ? "" : "s"}</b> <span class="muted">· in order${bad.length ? " · " + bad.length + " to look at" : ""}</span></summary>
      <div class="stu-note">Their takes go in one after another, as their ✂ marks cut them.${rec.held ? " " + rec.held + " line" + (rec.held === 1 ? " has" : "s have") + " a pickup already, so take" + (rec.held === 1 ? "s" : "") + " skip " + (rec.held === 1 ? "it" : "them") + "." : ""} ${have > places ? (have - places) + " more than the lines: an extra ✂ or a flub left in." : have < places ? (places - have) + " fewer than the lines: a missed ✂ or a line not recorded." : ""} ${first ? "The first line to look at is below: fix it there (or say which line its take is) and everything after re-flows." : ""}${rec.left ? " Not used: take" + (rec.left.length === 1 ? " " : "s ") + rec.left.join(", ") + "." : ""}</div>
      ${have < places ? `<div class="stu-note warn-note">⚠ ${places - have} fewer takes than places: some takes hold several lines (✂ marks missing).</div><div class="fx-chips"><button class="stu-btn" data-p="recut:${esc(r)}" ${dis} title="Keeps every cut they made, and cuts their long takes at the clearest pauses until there's a take for each place. Nothing is thrown away">✂ Re-cut at pauses</button></div>` : ""}
      ${whichHtml(r, dis)}
      ${(() => { const d = driftAt(r); return d ? `<div class="stu-note warn-note">⚠ From “${esc(short(d.text, 8))}” on, several takes in a row sound like other lines (more takes than lines there: retakes or extra ✂).</div><div class="fx-chips"><button class="stu-btn" data-p="oalign:${esc(r)}:${d.from}" ${dis} title="From that line on, each take goes to the line their word timing heard it on. Nothing before it moves">🎯 Line up by word timing from there</button></div>` : ""; })()}
      ${(() => { const n = unusedTakes(r).length; return n ? `<div class="stu-note">🧩 ${n} take${n === 1 ? "" : "s"} not in the chapter: listed below${rec.missing ? "" : ", though every line has a take (some may have the wrong one: 🎯 helps)"}.</div>` : ""; })()}
      ${bad.slice(0, 3).map(l => { const x = runs.find(z => z.from === l.from), i = theirRuns().findIndex(z => z.r === r && z.from === l.from), ti = x ? takeInfo(x, l) : {};
        return x ? `<div class="co-line slot"><span class="n">⚠</span><span>${esc(qt(short(x.text, 14)))}<br><i>${ti.label} · ${l.dur.toFixed(1)} s${l.check ? " · " + esc(l.check) : ""}${ti.other ? ' · <b class="warn-t">may be “' + esc(short(ti.other.text, 6)) + '”</b>' : ""}${ti.dup ? ' · <b class="warn-t">same take as “' + esc(short(ti.dup.text, 6)) + '”</b>' : ""}</i></span><span class="fx-chips">${audBtn("l:" + i, `data-p="lplay:${i}"`, "Listen")}<button class="stu-btn" data-p="lok:${i}" ${dis} title="It's good: off this list (until its take changes)">✓ Good</button>${orderFixBtns(r, x, dis)}${rowBtns(x, i, dis, true)}</span></div>` : ""; }).join("")}
      ${fixes ? `<div class="fx-chips"><button class="stu-btn" data-p="ofixclear:${esc(r)}" ${dis} title="Back to one take per quote: no pins, nothing skipped">Undo all fixes${pins ? " and pins" : ""}</button></div>` : ""}</details></div>`;
  }
  async function orderClear(r) {
    const rec = duetData()[r]; if (!rec || !rec.pieces || B.rec || B.busy) return;
    pushUndo(); const ok = rec.fix && rec.fix.ok; delete rec.fix; if (ok) rec.fix = { ok }; B.which = null;   // your ✓ checks stay
    const first = orderRuns(B.chap, r)[0]; await reflow(r, rec, first ? first.from : -1);
  }
  // ---- pickups: a flag is a single marker; the range Fix replaces is one you choose (from the text or the waveform) ----
  // the range is stored relative to the flag (m.range {da, db}), so ripple edits carry it; m.rw = the words it holds
  function pkSentence(m) {
    const w = m.w != null ? m.w : T().wordAt(B.audio, m.t); if (w == null) return null;
    const s = B.f.sentenceStart(w); let e = Math.max(s, w);
    while (e < B.toks.length - 1 && !B.toks[e].end && B.toks[e + 1].p === B.toks[e].p) e++;
    return { s, e };
  }
  function pkRange(m) { return m.range ? { a: Math.max(0, m.t + m.range.da), b: m.t + m.range.db } : null; }
  // the words a flag is about: your range, else the proof's words, else the word at the flag
  function pkWords(m) {
    if (m.range && m.rw) return m.rw;
    if (m.proof) return { s: m.proof.from, e: m.proof.to };
    const w = m.w != null ? m.w : T().wordAt(B.audio, m.t); return w == null ? null : { s: w, e: w };
  }
  // for asking a cast member (and placing what they send back): your range if you set one, else the flag's sentence
  function pkZone(m) {
    const r = pkRange(m); if (r) return r;
    if (m.zone) return { a: Math.max(0, m.t + m.zone.da), b: m.t + m.zone.db };
    const sw = pkSentence(m), an = B.audio.anchors || [];
    let a = null, b = null;
    if (sw) { a = T().timeOfWord(B.audio, sw.s); const nx = an.find(p => p[1] > sw.e); b = nx ? nx[0] : null; }
    if (a == null || a > m.t + 0.5) a = Math.max(0, m.t - 2.5);
    if (b == null || b <= m.t) b = Math.min(len(), Math.max(m.t + 0.8, a + 3));
    m.zone = { da: +(a - m.t).toFixed(3), db: +(b - m.t).toFixed(3) };
    return { a, b };
  }
  async function pkSnap(m) {        // tidy the asked zone's edges into the nearest quiet
    if (m.range) return; const z = pkZone(m); if (!z) return; const r = await mix();
    const a = await LRAudio.quietPoint(r, z.a, 0.3, 0.35), b = await LRAudio.quietPoint(r, z.b, 0.3, 0.35);
    if (b - a > 0.3) m.zone = { da: +(a - m.t).toFixed(3), db: +(b - m.t).toFixed(3) };
  }
  const pkOpen = () => (B.audio.markers || []).filter(m => !m.done && !m.slot);
  function pkSetRange(m, a, b, rw) {
    m.range = { da: +(a - m.t).toFixed(3), db: +(b - m.t).toFixed(3) };
    m.rw = rw || { s: T().wordAt(B.audio, a + 0.25) ?? (m.w ?? 0), e: Math.max(T().wordAt(B.audio, Math.max(a, b - 0.25)) ?? 0, T().wordAt(B.audio, a + 0.25) ?? 0) };
    delete m.zone;
  }
  function pkDone(m, a, b) {
    Store.saveBook(B.book); applyProofMarks(); renderSide(); renderTransport(); drawWave();
    notice("⚑ Pickup range " + clock(a) + "–" + clock(b) + ": “" + B.toks.slice(m.rw.s, m.rw.e + 1).map(t => t.w).join(" ").slice(0, 90) + "”. Drag its red edges on the waveform to fine-tune. Fix re-records exactly this.");
  }
  // from the text: the words you selected, from where the first one starts to where the next word after the last one starts, tidied into the nearest quiet
  async function pkRangeFromText(from, to) {
    if (B.rec) return;
    const an = B.audio.anchors || [], a0 = T().timeOfWord(B.audio, from), nx = an.find(p => p[1] > to);
    if (a0 == null || !T().hasAudio(B.audio)) { toast("Those words have no timing in this chapter's audio" + (B.chap.orig && !B.chap.origMap ? " (map the finished audio first, 📼 Finished audio)" : "") + ". Drag across them on the waveform instead, then press ⇔ on the flag in 🤝 Collaborate ▸ Pickups."); return; }
    let a = Math.max(0, a0 - 0.3), b = nx ? Math.max(a + 0.4, nx[0] - 0.15) : Math.min(len(), a + 0.6 + (to - from + 1) * 0.4);
    const r = await mix(); a = await LRAudio.quietPoint(r, a, 0.6, 0.25); b = await LRAudio.quietPoint(r, b, 0.45, 0.35);
    if (b - a < 0.3) b = Math.min(len(), a + 0.3);
    pushUndo();
    let m = pkOpen().find(z => { const w = pkWords(z); return w && w.s <= to && w.e >= from; }) || pkOpen().find(z => z.t >= a - 0.5 && z.t <= b + 0.5);
    if (!m) { m = { id: Prep.uid(), t: +a.toFixed(3), w: from, ctx: B.toks.slice(Math.max(0, from - 5), to + 3).map(x => x.w).join(" "), note: "Pickup", done: false }; B.audio.markers.push(m); B.audio.markers.sort((p, q) => p.t - q.t); }
    pkSetRange(m, a, b, { s: from, e: to }); pkDone(m, a, b);
  }
  // from the waveform: what you dragged across, exactly
  function pkRangeFromSel(id) {
    const m = B.audio.markers.find(x => x.id === id); if (!m || B.rec) return;
    if (!B.sel || B.sel.b - B.sel.a < 0.2) { notice("⚑ To set this pickup's range: select the words in the text and choose ⚑ Set as pickup range, or drag across the waveform and press ⇔ here."); return; }
    pushUndo(); const { a, b } = B.sel; pkSetRange(m, a, b); B.sel = null; pkDone(m, a, b);
  }
  function pkClearRange(id) { const m = B.audio.markers.find(x => x.id === id); if (!m || !m.range) return; pushUndo(); delete m.range; delete m.rw; Store.saveBook(B.book); applyProofMarks(); renderSide(); drawWave(); }
  function pkTrack(z) {             // the track the original is on: the one with the most audio (not a partner line) in the zone
    let best = B.track, most = 0;
    B.audio.tracks.forEach((tr, ti) => { let n = 0; for (const c of tr.clips) if (!c.line) n += Math.max(0, Math.min(c.at + c.dur, z.b) - Math.max(c.at, z.a)); if (n > most) { most = n; best = ti; } });
    return best;
  }
  // anything on another track inside the range: Fix removes the range on every track, so these would go too
  function pkOthers(z, ti) {
    const out = [];
    B.audio.tracks.forEach((tr, k) => { if (k === ti) return; for (const c of tr.clips) if (Math.min(c.at + c.dur, z.b) - Math.max(c.at, z.a) > 0.05) { const who = c.line ? nm(c.line.r) + "'s line" : c.ai ? "a clone line (" + c.ai.voice + ")" : (tr.name || "Track " + (k + 1)) + " audio"; if (!out.includes(who + " on track " + (k + 1))) out.push(who + " on track " + (k + 1)); } });
    return out;
  }
  async function pickupPlay(id) {
    const m = B.audio.markers.find(x => x.id === id); if (!m || B.rec) return; const z = pkRange(m) || { a: m.t - 1, b: m.t + 1.5 };
    B.sel = { a: Math.max(0, z.a - 2), b: Math.min(len(), z.b + 0.6) }; await togglePlay(true); B.sel = null; drawWave();
  }
  async function pickupFix(id) {
    if (B.rec) return; const m = B.audio.markers.find(x => x.id === id); if (!m) return;
    const z = pkRange(m);
    if (!z) { notice("⚑ Pick what to re-record first: select the words in the text and choose ⚑ Set as pickup range, or drag across the waveform and press ⇔ on this flag. Fix replaces exactly that range."); return; }
    const ti = pkTrack(z), others = pkOthers(z, ti);
    if (others.length && !confirm("Also inside this pickup range: " + others.join(", ") + ".\n\nFix replaces everything in the range on every track, so that goes too (Undo brings it back).\n\nOK: replace it too.\nCancel: stop, so you can drag the range's edges in.")) return;
    B.track = ti;
    const w = pkWords(m); if (w) { B.f.set(w.s); prog().pos = B.f.pos; markPos(true); }
    B.pendingPickup = m.id; B.sel = { a: z.a, b: z.b };
    await replaceSel();
  }
  // who read the words a flag sits in (the editor sends the pickup to them)
  function whoRead(m) { const sw = pkSentence(m); if (!sw) return null; const t = B.toks[sw.s]; return t && t.part && t.part !== "n" ? Prep.readerOf(t.part, B.chap, B.book) : Prep.readerOf("n", B.chap, B.book); }
  const pkAsked = m => pkMine().find(q => q.mark === m.id && q.status !== "cancelled");
  async function pickupAsk(id) {
    const m = B.audio.markers.find(x => x.id === id); if (!m) return; const who = whoRead(m); if (!who) { toast("Couldn't tell who read that."); return; }
    if (!m.zone) await pkSnap(m);
    const sw = pkSentence(m), list = pkMine().map(q => Object.assign({}, q)), text = sw ? B.toks.slice(sw.s, sw.e + 1).map(t => t.w).join(" ") : (m.ctx || "");
    const note = prompt("Note for " + who + " (optional):", m.note && m.note !== "Flub" ? m.note : "");
    if (note === null) return;
    list.push({ id: Prep.uid(), to: who, r: who, chapterId: B.chap.id, chapter: B.chap.title, w0: sw ? sw.s : null, w1: sw ? sw.e : null, text, ctx: sw ? B.toks.slice(Math.max(0, sw.s - 12), sw.s).map(t => t.w).join(" ") : "", note, mark: m.id, made: new Date().toISOString(), status: "open" });
    await saveMine(list); Store.saveBook(B.book); renderSide(); notice("🔁 Asked " + who + " for that pickup. When they send it, it goes back into this red zone.");
  }
  function removeMarker(id) { const k = B.audio.markers.findIndex(x => x.id === id); if (k >= 0) { pushUndo(); B.audio.markers.splice(k, 1); Store.saveBook(B.book); applyProofMarks(); renderSide(); renderTransport(); drawWave(); } }

  // ======================= takes, gain, checks =======================
  function selectTake(ti, ci) { const c = B.audio.tracks[ti] && B.audio.tracks[ti].clips[ci]; B.selTake = { ti, ci }; B.sel = null; if (!(c && c.line)) B.track = ti;   // a partner's line doesn't make their track yours to record on
    renderEditBar(); renderTransport(); if (B.side === "tools" && B.tab === "takes") renderSide(); }
  function deleteTake(ti, ci) {
    if (B.rec) return; const c = B.audio.tracks[ti] && B.audio.tracks[ti].clips[ci]; if (!c) return;
    pushUndo();
    B.audio.tracks[ti].clips.splice(ci, 1);
    const shared = B.audio.tracks.some((_, k) => T().extract(B.audio, k, c.at, c.at + c.dur).length);
    if (!shared) T().deleteRange(B.audio, c.at, c.at + c.dur);
    B.selTake = null; B.sel = null; B.playhead = c.at;
    edited(); renderSide();
    notice("🗑 Take deleted" + (shared ? " (left as silence so the other tracks stay in sync)" : "") + ". Undo brings it back.");
  }


  // ======================= who reads what: select words, pick a reader =======================
  function readersForPop() {
    const S = Store.settings, set = new Set(S.narrators.map(n => n.name)); Object.values(B.book.parts || {}).forEach(r => r && set.add(r)); set.add(B.readingAs);
    ["Cast 1", "Cast 2", "Cast 3", "Cast 4"].forEach(n => set.add(n));
    // a person the cast list gives a slot is offered once, as that slot (the slot is what the colour is saved as)
    const cn = B.book.castNames || {}, named = Object.keys(cn).filter(k => cn[k] && set.has(k));
    return [...set].filter(n => !named.some(k => k !== n && Store.samePerson(cn[k], n)));
  }
  // "Beau Evans · Cast 1": the actor this book's cast list names for a slot, so you know who you're picking
  const popLabel = n => { const c = (B.book.castNames || {})[n]; return c && c !== n ? c + " · " + n : n; };
  const isMeR = n => n === B.readingAs || Store.samePerson(Store.castName(B.book, n), B.readingAs);
  function showPartPop() {
    if (B.edit) return;
    const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const ms = $("#ms"), r = sel.getRangeAt(0); if (!ms || !ms.contains(r.commonAncestorContainer)) return;
    const ws = $$(".w", ms).filter(w => r.intersectsNode(w)); if (!ws.length) return;
    const from = +ws[0].dataset.i, to = +ws[ws.length - 1].dataset.i, rect = r.getBoundingClientRect();
    hidePartPop();
    const pop = document.createElement("div"); pop.className = "part-pop"; pop.id = "part-pop";
    const words = B.toks.slice(from, to + 1).map(t => t.w), txt = words.length > 6 ? words.slice(0, 3).join(" ") + " … " + words.slice(-2).join(" ") : words.join(" ");
    const leadHere = Store.isLead(B.book), leadName = Store.leadOf(B.book);
    const ownHere = !leadHere && B.toks.slice(from, to + 1).some(t => t.own);
    pop.innerHTML = `<div class="pp-q">Who reads <i>“${esc(txt)}”</i>?${leadHere ? "" : ` <span class="muted small">(in your copy)</span>`}</div><div class="fx-chips">${readersForPop().map(n => `<button class="stu-btn ${isMeR(n) ? "stu-rec" : ""}" data-who="${esc(n)}">${esc(popLabel(n))}${isMeR(n) ? " (me)" : ""}</button>`).join("")}<button class="stu-btn" data-who="__n" title="Narration: read by whoever narrates this chapter">Narration</button><button class="stu-btn" data-who="__x">✕</button></div>`;
    if (!leadHere) pop.insertAdjacentHTML("beforeend", `<div class="fx-chips" style="margin-top:6px">${ownHere ? `<button class="stu-btn" data-unown>↩ Back to ${esc(leadName)}'s highlighting</button>` : ""}<button class="stu-btn quiet" data-asklead>Ask ${esc(leadName)} to change it for everyone</button></div>`);
    const run = theirRuns().find(x => from >= x.from && to <= x.to);
    if (run && amLead()) pop.insertAdjacentHTML("beforeend", `<div class="fx-chips" style="margin-top:6px"><button class="stu-btn" data-ask="1">🔁 Ask ${esc(nm(run.r))} for a pickup of this line</button></div>`);
    const cname = words.map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'’-]+$/gu, "").replace(/['’]s$/, "")).join(" ").trim();
    if (words.length <= 4 && cname) { const known = charFind(cname); pop.insertAdjacentHTML("beforeend", `<div class="fx-chips" style="margin-top:6px"><button class="stu-btn" data-char="${esc(cname)}">🎭 ${known ? "Open " + esc(known.name) + "'s card" : "Add “" + esc(cname) + "” to my characters"}</button></div>`); }
    if (!B.rec && T().hasAudio(B.audio) && !B.assembling) pop.insertAdjacentHTML("beforeend", `<div class="fx-chips" style="margin-top:6px"><button class="stu-btn" data-pkr="1" title="What Fix re-records: from where these words start to where they end, shown in red on the waveform">⚑ Set as pickup range</button></div>`);
    if (window.LREleven && LREleven.key() && LREleven.cards().length) pop.insertAdjacentHTML("beforeend", `<div class="fx-chips" style="margin-top:6px"><button class="stu-btn" data-voice="1" title="Have your clone say these words (🗣 Voice)">🗣 Say it with my clone</button></div>`);
    document.body.appendChild(pop);
    pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, rect.left + rect.width / 2 - pop.offsetWidth / 2)) + "px";
    pop.style.top = Math.max(8, rect.top - pop.offsetHeight - 8) + "px";
    pop.onmousedown = e => e.preventDefault();
    pop.onclick = e => { if (e.target.closest("[data-pkr]")) { hidePartPop(); window.getSelection().removeAllRanges(); pkRangeFromText(from, to); return; } if (e.target.closest("[data-voice]")) { hidePartPop(); window.getSelection().removeAllRanges(); voiceFromText(from, to); return; } if (e.target.closest("[data-asklead]")) { hidePartPop(); window.getSelection().removeAllRanges(); window.LRAskLead && LRAskLead(B.book, leadName, B.ci, "“" + txt + "” should be read by "); return; } const cb = e.target.closest("[data-char]"); if (cb) { hidePartPop(); window.getSelection().removeAllRanges(); charAddOrOpen(cb.dataset.char); return; } if (e.target.closest("[data-ask]")) { hidePartPop(); window.getSelection().removeAllRanges(); askPickupPrompt(run); return; } if (e.target.closest("[data-unown]")) { hidePartPop(); window.getSelection().removeAllRanges(); setOwnReader(from, to, "__undo"); return; } const b = e.target.closest("[data-who]"); if (!b) return; const w = b.dataset.who; hidePartPop(); window.getSelection().removeAllRanges(); if (w !== "__x") setReader(from, to, w); };
  }
  // not the Lead: the change goes in my copy only (my people file), over the Lead's highlighting
  function setOwnReader(from, to, who) {
    const c = B.chap, me = B.readingAs; c.mine = c.mine || {};
    const base = Prep.viewer; Prep.viewer = "\u0000"; const plain = Prep.tokens(c); Prep.viewer = base;           // the Lead's words, without my changes
    const list = (c.mine[me] || []).filter(o => o.to < from || o.from > to);
    if (who !== "__undo") list.push({ from, to, part: who === "__n" ? "n" : "@" + who, text: plain.slice(from, to + 1).map(t => t.k).join(" ") });
    c.mine[me] = list; if (!list.length) delete c.mine[me];
    refreshReaders();
  }
  function refreshReaders() {
    const pos = B.f.pos; B.toks = Prep.tokens(B.chap); B.mine = B.toks.map(t => isMine(t, B.chap)); B.f = Prep.makeFollower(B.toks, B.mine, pos); B.f.setManual(pacerManual()); B.f.setTight(pacerTight());
    B.runsCache = null; const wrap = $("#ms-wrap"), top = wrap ? wrap.scrollTop : 0;
    Store.saveBook(B.book); renderManuscript(); if (wrap) wrap.scrollTop = top; renderSide(); renderStats();
  }
  function hidePartPop() { const p = $("#part-pop"); if (p) p.remove(); }
  function setReader(from, to, who) {
    if (!Store.isLead(B.book)) return setOwnReader(from, to, who);
    const parts = B.book.parts = B.book.parts || {};
    let part = "n";
    if (who !== "__n") { part = Object.keys(parts).find(k => k !== "n" && parts[k] === who); if (!part) { part = "r:" + who; parts[part] = who; } }
    Prep.setPart(B.chap, from, to, part);
    const pos = B.f.pos; B.toks = Prep.tokens(B.chap); B.mine = B.toks.map(t => isMine(t, B.chap)); B.f = Prep.makeFollower(B.toks, B.mine, pos); B.f.setManual(pacerManual()); B.f.setTight(pacerTight());
    // stay where you are on the page (R, or recording, brings you back to your line)
    const wrap = $("#ms-wrap"), top = wrap ? wrap.scrollTop : 0;
    Store.saveBook(B.book); bookCounts(); B.holdScroll = true; try { renderManuscript(); } finally { B.holdScroll = false; } if (wrap) wrap.scrollTop = top; renderStats();
    notice((to - from + 1) + " word" + (to > from ? "s" : "") + " now read by " + (who === "__n" ? "the narrator" : who) + ". Select them again to change it.");
  }

  // ======================= the voice waveform over the page while you record (Finished Hour drew one too) =======================
  // Full-width, like Finished Hour's: the live mic signal drawn as a line of electricity across the screen, near the bottom of
  // the page. Three passes give the glow (a wide haze, the coloured line, a white-hot core); loud moments crackle and throw sparks.
  function drawVoice() {
    const cv = $("#voice-wave"), an = B.mic && B.mic.analyser;
    if (!cv) return;
    const on = !!(B.rec && !B.rec.paused && an) && Store.settings.voiceWave !== false;
    cv.classList.toggle("on", on); if (!on) { B.sparks = []; return; }
    const dock = $("#booth-dock"), dockTop = dock ? dock.getBoundingClientRect().top : innerHeight, W = innerWidth, H = 360, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + "px"; cv.style.height = H + "px"; }
    cv.style.top = Math.round(dockTop - 120 - H / 2) + "px";          // the centre line rides about 120 px above the dock
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const buf = B.vbuf = B.vbuf && B.vbuf.length === an.fftSize ? B.vbuf : new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf);
    let pk = 0; for (let i = 0; i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > pk) pk = a; }
    const vol = Math.min(1, pk * 3), cs = getComputedStyle(document.body), col = (cs.getPropertyValue("--accent") || "#c9a45a").trim(), col2 = (cs.getPropertyValue("--accent2") || cs.getPropertyValue("--accent-hi") || "#fff").trim();
    const N = buf.length, mid = H / 2;
    const pts = new Array(N); let px = 0, py = mid;
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1) * W, e = Math.min(1, i / (N * 0.03), (N - 1 - i) / (N * 0.03));   // ease in/out over the last 3% at each edge
      const y = mid + H * 0.32 * Math.tanh(buf[i] * 2.4) * e; pts[i] = [x, y];   // soft-limited so loud lines never clip the frame
      if (Math.abs(y - mid) > Math.abs(py - mid)) { px = x; py = y; }
    }
    const line = (w, c, blur, alpha, jitter) => {
      g.globalAlpha = alpha; g.lineWidth = w; g.strokeStyle = c; g.shadowColor = c; g.shadowBlur = blur; g.lineJoin = "round"; g.lineCap = "round"; g.beginPath();
      for (let i = 0; i < N; i++) { const [x, y] = pts[i], j = jitter ? (Math.random() - 0.5) * jitter * Math.abs(y - mid) / 20 : 0; i ? g.lineTo(x, y + j) : g.moveTo(x, y + j); }
      g.stroke();
    };
    line(12, col, 40 + vol * 40, 0.22, 0);                 // haze
    line(4.5, col, 14 + vol * 26, 0.95, 0);                // the line
    if (vol > 0.25) line(1.5, col2, 10, 0.5 * vol, 6 + vol * 10);   // crackle: a second arc that won't sit still
    line(1.6, "#ffffff", 6, 0.85, 0);                      // white-hot core
    g.shadowBlur = 0; g.globalAlpha = 1;
    const sp = B.sparks = B.sparks || [];
    if (vol > 0.28 && Math.random() < vol * 0.6) for (let k = 0; k < 1 + Math.floor(Math.random() * 4); k++) sp.push({ x: px + (Math.random() - .5) * 40, y: py + (Math.random() - .5) * 24, vx: (Math.random() - .5) * 3.5, vy: -Math.random() * 2.6 - .4, life: 1, d: .018 + Math.random() * .025, s: 1.2 + Math.random() * 2.6, c: Math.random() < 0.3 ? col2 : col });
    for (let k = sp.length - 1; k >= 0; k--) { const q = sp[k]; q.x += q.vx; q.y += q.vy; q.vy += .03; q.life -= q.d; if (q.life <= 0) { sp.splice(k, 1); continue; }
      g.globalAlpha = q.life; g.fillStyle = q.c; g.shadowColor = q.c; g.shadowBlur = 10; g.beginPath(); g.arc(q.x, q.y, q.s, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.shadowBlur = 0;
  }


  // ======================= waveform: a zoomed window that follows the head, one lane per track =======================
  async function loadPeaks() {
    if (!B) return;
    if (!T().hasAudio(B.audio) || (await Store.studioStatus()) !== "ready") { if (B) drawWave(); return; }
    if (!B) return; const a = B.audio, d = await dir();
    for (const tr of a.tracks) for (const c of tr.clips) if (B && !B.peaks[c.file]) { const p = await LRAudio.loadPeaks(d, c); if (p && B) B.peaks[c.file] = p; }
    if (B) drawWave();
  }
  const view = () => B.view || (B.view = { t0: 0, pps: num0(Store.lsGet("lr-pps"), 40) });
  function head() { return B.rec ? B.rec.clip.at + B.rec.clip.dur : B.player.playing ? B.player.time : B.playhead; }
  function follow(W) {
    const v = view(), span = W / v.pps, h = head(), L = len();
    if (B.dragging) return;
    // free look: you scrolled the waveform while stopped, so it stays put until the playhead moves or you play or record
    if (B.freeLook != null && !B.rec && !B.player.playing && B.playhead === B.freeLook) return;
    B.freeLook = null;
    if (h == null) { if (v.t0 > Math.max(0, L - span * 0.2)) v.t0 = Math.max(0, L - span * 0.8); return; }
    if (B.rec || B.player.playing) { if (h - v.t0 > span * 0.8 || h < v.t0) v.t0 = Math.max(0, h - span * 0.8); }
    else if (h < v.t0 || h > v.t0 + span) v.t0 = Math.max(0, h - span / 2);
  }
  function ticks(pps) { const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800]; const major = steps.find(x => x * pps >= 78) || 3600; return { major, minor: major >= 60 ? major / 6 : major === 15 ? 5 : major / 5 }; }
  const rulerLabel = t => { const m = Math.floor(t / 60), x = Math.round(t % 60); return m + ":" + String(x).padStart(2, "0"); };
  // fades: the faded part is shaded with its curve, and a small dot at each bottom corner to drag
  // lane geometry: each track is B.laneH tall, or a thin strip when it's collapsed
  const COLLAPSED_H = 16;
  function laneHs() { const ts = trackSet(); return B.audio.tracks.map((_, i) => (ts[i] || {}).collapsed ? COLLAPSED_H : B.laneH); }
  function laneTop(i, hs) { hs = hs || laneHs(); let y = RULER; for (let k = 0; k < i; k++) y += hs[k]; return y; }
  function laneAt(y, hs) { hs = hs || laneHs(); let top = RULER; for (let k = 0; k < hs.length; k++) { if (y < top + hs[k]) return k; top += hs[k]; } return hs.length - 1; }
  const lanesH = () => laneHs().reduce((a, b) => a + b, 0);
  function drawFades(g, c, xa, xb, top, LH, pps) {
    const fi = c.fi || 0, fo = c.fo || 0, bot = top + LH - 2, h = LH - 4;
    g.save(); g.strokeStyle = "rgba(255,255,255,.7)"; g.fillStyle = "rgba(0,0,0,.28)"; g.lineWidth = 1;
    const curve = (x0, w, rising) => { g.beginPath(); g.moveTo(x0, bot); for (let k = 0; k <= 24; k++) { const u = k / 24, y = bot - h * LRAudio.fadeCurve(rising ? u : 1 - u); g.lineTo(x0 + w * u, y); } return g; };
    if (fi > 0) { const w = fi * pps; curve(xa, w, true).stroke(); g.beginPath(); g.moveTo(xa, top + 2); curve(xa, w, true); g.lineTo(xa + w, top + 2); g.closePath(); g.fill(); }
    if (fo > 0) { const w = fo * pps, x0 = xb - w; curve(x0, w, false).stroke(); g.beginPath(); g.moveTo(x0, top + 2); curve(x0, w, false); g.lineTo(xb, top + 2); g.closePath(); g.fill(); }
    if (LH >= 30 && xb - xa > 44) {
      g.fillStyle = "rgba(255,255,255,.85)";
      for (const x of [xa + 10 + fi * pps, xb - 10 - fo * pps]) { g.beginPath(); g.arc(x, top + LH - 8, 3.5, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }
  // where the other tracks are quiet (from the waveform peaks): pauses a co-narrator line can drop into
  function quietRanges(exceptTi) {
    const L = len(), N = Math.ceil(L * 100) + 1, amp = new Float32Array(N);
    B.audio.tracks.forEach((tr, ti) => { if (ti === exceptTi) return; for (const c of tr.clips) { const pk = B.peaks[c.file]; const k0 = Math.max(0, Math.floor(c.at * 100)), k1 = Math.min(N, Math.ceil((c.at + c.dur) * 100));
      for (let k = k0; k < k1; k++) { let v = pk ? 0 : 1; if (pk) { const j = Math.floor((c.off + k / 100 - c.at) * LRAudio.PEAKS_PER_SEC); if (pk.mm) { const n = pk.mm.length / 2; if (j >= 0 && j < n) v = Math.max(Math.abs(pk.mm[2 * j]), Math.abs(pk.mm[2 * j + 1])) / 127; } else if (pk.abs && j >= 0 && j < pk.abs.length) v = pk.abs[j] / 255; } if (v > amp[k]) amp[k] = v; } } });
    const nz = Array.from(amp).filter(v => v > 0.001).sort((a, b) => a - b), thr = Math.max(0.02, (nz[Math.floor(nz.length * 0.1)] || 0) * 3);
    const out = []; let s0 = -1; for (let k = 0; k <= N; k++) { const q = k < N && amp[k] < thr; if (q && s0 < 0) s0 = k; if (!q && s0 >= 0) { if (k - s0 >= 25) out.push({ a: s0 / 100, b: k / 100 }); s0 = -1; } }
    return out;
  }
  // how long a clip's whole recording is (from its waveform peaks), so an edge can't be dragged past it
  function srcDurOf(file) { const p = B.peaks[file]; return p ? (p.mm ? p.mm.length / 2 : p.abs.length) / LRAudio.PEAKS_PER_SEC : null; }
  function drawWave() { const t0 = performance.now(); try { return drawWave0(); } finally { if (window.LRHealth) LRHealth.note("drawing the waveform", t0, performance.now()); } }
  function drawWave0() {
    const cv = $("#wave"); if (!cv || !B) return;
    const W = cv.clientWidth || 800, H = cv.clientHeight || (RULER + B.laneH), dpr = window.devicePixelRatio || 2;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    follow(W);
    const v = view(), t0 = v.t0, pps = v.pps, X = t => (t - t0) * pps, n = B.audio.tracks.length, HS = laneHs(), C = colors();
    g.fillStyle = C.lane; g.fillRect(0, 0, W, H);
    g.fillStyle = C.lane2; g.fillRect(0, 0, W, RULER);
    const { major, minor } = ticks(pps); g.font = "600 9px system-ui"; g.textBaseline = "middle";
    for (let t = Math.floor(t0 / minor) * minor; t <= t0 + W / pps; t += minor) {
      const x = X(t); if (x < 0) continue; const isMaj = Math.abs(t / major - Math.round(t / major)) < 1e-6;
      g.fillStyle = C.tick; g.globalAlpha = isMaj ? 1 : 0.55; g.fillRect(Math.round(x), isMaj ? RULER - 6 : RULER - 3, 1, isMaj ? 6 : 3); g.globalAlpha = 1;
      if (isMaj) { g.fillStyle = C.tickInk; g.fillText(rulerLabel(t), x + 3, RULER / 2); }
    }
    const ts = trackSet(), solo = ts.some(s => s && s.solo);
    B.audio.tracks.forEach((tr, ti) => {
      const LH = HS[ti], top = laneTop(ti, HS), mid = top + LH / 2, amp = LH / 2 * 0.88, st = ts[ti] || {}, audible = !st.mute && (!solo || st.solo);
      if (ti === B.track && n > 1) { g.fillStyle = `rgba(${C.w1.join(",")},.08)`; g.fillRect(0, top, W, LH); }
      if (ti > 0) { g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(0, top, W, 1); }
      g.fillStyle = "rgba(255,255,255,.07)"; g.fillRect(0, mid, W, 1);
      const base = ti === 0 ? C.w1 : C.w2, col = `rgb(${base.join(",")})`;
      g.save(); g.beginPath(); g.rect(0, top, W, LH); g.clip();
      const order = tr.clips.map((c, ci) => [c, ci]).sort((x, y) => (B.rec && B.rec.file === x[0].file ? 1 : 0) - (B.rec && B.rec.file === y[0].file ? 1 : 0));
      order.forEach(([c, ci]) => {
        const live = B.rec && B.rec.clip === c;
        const x0 = Math.max(0, Math.floor(X(c.at))), x1 = Math.min(W, Math.ceil(X(c.at + c.dur))); if (x1 <= x0) return;
        if (live) { g.fillStyle = C.lane; g.fillRect(x0, top + 1, x1 - x0, LH - 1); }
        const pk = (B.rec && B.rec.file === c.file) ? { mm: B.rec.writer.mm } : B.peaks[c.file];
        g.fillStyle = live ? "#e5473b" : !audible ? "#7a7568" : col;
        if (!pk) { g.globalAlpha = .3; g.fillRect(x0, mid - 2, x1 - x0, 4); g.globalAlpha = 1; }
        else for (let x = x0; x < x1; x++) {
          const a = Math.max(0, Math.floor((c.off + t0 + x / pps - c.at) * LRAudio.PEAKS_PER_SEC)), b = Math.max(a + 1, Math.ceil((c.off + t0 + (x + 1) / pps - c.at) * LRAudio.PEAKS_PER_SEC));
          let mn = 0, mx = 0;
          if (pk.mm) { const nn = pk.mm.length / 2; for (let k = a; k < Math.min(b, nn); k++) { const lo = pk.mm[2 * k] / 127, hi = pk.mm[2 * k + 1] / 127; if (lo < mn) mn = lo; if (hi > mx) mx = hi; } }
          else { for (let k = a; k < Math.min(b, pk.abs.length); k++) { const m = pk.abs[k] / 255; if (m > mx) mx = m; } mn = -mx; }
          if (c.g) { const gg = Math.pow(10, c.g / 20); mx = Math.min(1, mx * gg); mn = Math.max(-1, mn * gg); }
          if (mx - mn < 0.004) continue;
          g.fillRect(x, mid - mx * amp, 1, Math.max(1, (mx - mn) * amp));
        }
        if (live) { const tw = Math.min(110, x1 - x0), tg = g.createLinearGradient(x1 - tw, 0, x1, 0); tg.addColorStop(0, "rgba(255,59,87,0)"); tg.addColorStop(1, "rgba(255,59,87,.32)"); g.fillStyle = tg; g.fillRect(x1 - tw, top, tw, LH); }
        const xa = X(c.at), xb = X(c.at + c.dur), picked = B.selTake && B.selTake.ti === ti && B.selTake.ci === ci, frame = live ? "255,59,87" : picked ? "255,244,214" : base.join(",");
        if (picked) { g.fillStyle = "rgba(255,244,214,.10)"; g.fillRect(xa, top + 1, xb - xa, LH - 2); }
        g.strokeStyle = `rgba(${frame},.7)`; g.lineWidth = 1; g.strokeRect(Math.round(xa) + .5, top + 1.5, Math.max(2, Math.round(xb - xa)), LH - 3);
        g.fillStyle = `rgba(${frame},.55)`; g.fillRect(Math.round(xa), top + 2, 3, LH - 4); g.fillRect(Math.round(xb) - 2, top + 2, 3, LH - 4);
        if (LH >= 30 && xb - xa > 46) { g.fillStyle = "rgba(255,255,255,.55)"; g.font = "10px system-ui"; g.fillText(live ? "● Recording" : (B.fxBusy === ti && ci === B.audio.tracks[ti].clips.length - 1 ? "🎛 … " : c.fx ? "🎛 " : "") + (c.line ? "👥 " + c.line.r : c.ai ? "🗣 " + c.ai.voice : "Take " + (ci + 1)) + (c.g ? "  " + (c.g > 0 ? "+" : "") + c.g + " dB" : ""), Math.max(xa, 0) + 6, top + 10); }
        if (!live) drawFades(g, c, xa, xb, top, LH, pps);
      });
      g.restore();
    });
    if (!B.rec) for (const m of B.audio.markers) if (!m.done && !m.slot && m.range) {       // pickup ranges you've set: exactly what Fix will replace
      const z = pkRange(m), xa = X(z.a), xb = X(z.b); if (xb < 0 || xa > W) continue;
      g.fillStyle = "rgba(255,59,79,.16)"; g.fillRect(xa, RULER, xb - xa, H - RULER);
      g.fillStyle = "rgba(255,59,79,.9)"; g.fillRect(xa - 1, RULER, 2, H - RULER); g.fillRect(xb - 1, RULER, 2, H - RULER);
      g.fillRect(xa - 4, RULER, 8, 6); g.fillRect(xb - 4, RULER, 8, 6);
      if (xb - xa > 46) { g.font = "600 10px system-ui"; g.fillText("PICKUP", xa + 5, RULER + 15); }
    }
    if (B.sel) { const xa = X(B.sel.a), xb = X(B.sel.b); g.fillStyle = "rgba(245,236,214,.16)"; g.fillRect(xa, RULER, xb - xa, H - RULER); g.fillStyle = "rgba(245,236,214,.7)"; g.fillRect(xa, RULER, 1, H - RULER); g.fillRect(xb - 1, RULER, 1, H - RULER); }
    if (B.ghost) { const gx = X(B.ghost.at), gw = B.ghost.dur * pps, top = laneTop(B.ghost.ti, HS), LH = HS[B.ghost.ti]; g.strokeStyle = "rgba(245,236,214,.9)"; g.setLineDash([4, 3]); g.strokeRect(gx, top + 1, gw, LH - 2); g.setLineDash([]);
      if (B.ghost.mode) { g.fillStyle = B.ghost.mode === "snap" ? "rgba(90,200,190,.25)" : "rgba(255,190,90,.22)"; g.fillRect(gx, top + 1, gw, LH - 2); g.fillStyle = "#fff"; g.font = "11px system-ui"; g.fillText(B.ghost.mode === "snap" ? "👥 drops into this pause" : B.ghost.mode === "move" ? "👥 slides the line (nothing else moves)" : "👥 opens space here", Math.max(4, gx + 6), top + 14); } }
    if (B.trimView) { const tv = B.trimView, xa = X(tv.a), xb = X(tv.b);
      g.fillStyle = tv.open ? "rgba(70,200,190,.32)" : "rgba(229,71,59,.35)";
      for (const ln of tv.lanes) g.fillRect(Math.min(xa, xb), laneTop(ln, HS), Math.max(2, Math.abs(xb - xa)), HS[ln]);
      const ex = X(tv.edge); g.strokeStyle = "rgba(255,255,255,.75)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(ex + .5, RULER); g.lineTo(ex + .5, H); g.stroke(); g.setLineDash([]);
      g.font = "600 12px system-ui"; const txt = tv.label, tw = g.measureText(txt).width + 12, lx = Math.min(W - tw - 4, Math.max(4, X(tv.cursor) + 10));
      g.fillStyle = "rgba(10,10,10,.82)"; g.fillRect(lx, RULER + 4, tw, 20); g.fillStyle = tv.open ? "#7fe3d8" : "#ff8a7a"; g.fillText(txt, lx + 6, RULER + 18); }
    if (B.audio.duet) for (const r in B.audio.duet) { const lk = B.audio.duet[r] && B.audio.duet[r].fix && B.audio.duet[r].fix.lockAt; if (lk == null) continue;   // 🔒 where your last fix was: before it is locked
      const x = X(lk); if (x < -8 || x > W + 8) continue; g.fillStyle = "rgba(245,236,214,.28)"; g.fillRect(x - 0.5, RULER, 1, H - RULER); g.font = "10px system-ui"; g.fillText("🔒", x - 14, H - 4); }
    for (const m of B.audio.markers) { const x = X(m.t); if (x < -8 || x > W + 8) continue;
      if (m.cut) { g.fillStyle = "#b7a1ff"; g.fillRect(x - 0.5, RULER, 1, H - RULER); g.font = "11px system-ui"; g.fillText("✂", x - 5, RULER + 10); continue; }   // your ✂: its own flag
      g.fillStyle = "#e5473b"; g.fillRect(x - 1, RULER, 2, H - RULER); g.beginPath(); g.moveTo(x, RULER); g.lineTo(x + 8, RULER + 4.5); g.lineTo(x, RULER + 9); g.fill(); }
    const cp = B.cutPick, cpc = cutClip(cp);
    if (cpc) {                                   // ✂ by hand is on: the clip it will cut, the line under the mouse, the cut you set
      const c = B.audio.tracks[cpc.ti].clips[cpc.ci], xa = X(c.at), xb = X(c.at + c.dur), y0 = laneTop(cpc.ti, HS), inC = t => t > c.at + 0.05 && t < c.at + c.dur - 0.05;
      g.fillStyle = "rgba(255,70,70,.14)"; g.fillRect(xa, y0, xb - xa, HS[cpc.ti]); g.strokeStyle = "rgba(255,90,90,.9)"; g.lineWidth = 1.5; g.strokeRect(xa + .5, y0 + .5, xb - xa - 1, HS[cpc.ti] - 1); g.lineWidth = 1;
      if (cp.hover != null) { const hx = X(cp.hover); g.strokeStyle = inC(cp.hover) ? "rgba(255,90,90,.95)" : "rgba(160,160,160,.7)"; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(hx + .5, RULER); g.lineTo(hx + .5, H); g.stroke(); g.setLineDash([]); }
      const miss = cp.miss && Date.now() - cp.miss < 2000;
      g.font = "600 12px system-ui"; const txt = miss ? "✂ " + (cp.msg || "Click inside the red clip") + " · Esc cancels" : "✂ BY HAND · click where the cut goes · Esc cancels", tw = g.measureText(txt).width + 12;
      g.fillStyle = miss ? "rgba(140,20,20,.92)" : "rgba(10,10,10,.85)"; g.fillRect(6, RULER + 4, tw, 20); g.fillStyle = miss ? "#fff" : "#ff8a7a"; g.fillText(txt, 12, RULER + 18);
    }
    if (B.skipPick) { g.font = "600 12px system-ui"; const txt = "⤵ SKIP THIS SPOT · click the last clip to move down · Esc cancels", tw = g.measureText(txt).width + 12; g.fillStyle = "rgba(10,10,10,.85)"; g.fillRect(6, RULER + 4, tw, 20); g.fillStyle = "#ffcf6b"; g.fillText(txt, 12, RULER + 18); }
    const ph = head();
    if (ph != null) { const x = X(ph); g.fillStyle = B.rec ? "#ff5a4d" : "#f5ecd6"; g.fillRect(x - 1, 0, 2, H); if (B.rec) { g.shadowColor = "#ff3b57"; g.shadowBlur = 12; g.fillRect(x - 1, 0, 2, H); g.shadowBlur = 0; } }
  }
  // lane colours come from the theme (read once per theme)
  function colors() {
    const th = document.documentElement.dataset.theme || "ledger";
    if (B.col && B.col.th === th) return B.col;
    const cs = getComputedStyle(document.body), v = k => cs.getPropertyValue(k).trim();
    const rgb = h => { h = (h || "#c9a45a").replace("#", ""); if (h.length === 3) h = h.split("").map(c => c + c).join(""); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
    return B.col = { th, lane: v("--lane") || "#1d1810", lane2: v("--lane2") || "#241d14", tick: v("--tick") || "#6b5a44", tickInk: v("--tick-ink") || "#b8a98c", w1: rgb(v("--wave")), w2: rgb(v("--wave2")) };
  }
  // mouse on the waveform: click = playhead, drag = select, drag a take's label strip (or ⌥-drag) = move the take
  function bindWave(cv) {
    if (cv._bound) return; cv._bound = true;
    const pos = e => { const r = cv.getBoundingClientRect(), v = view(), hs = laneHs(); const y = e.clientY - r.top, ti = laneAt(y, hs); return { t: v.t0 + (e.clientX - r.left) / v.pps, ti, y, LH: hs[ti], ly: y - laneTop(ti, hs) }; };
    // what's under the pointer: a fade dot, a clip edge, or nothing special
    const hitTest = e => {
      const r = cv.getBoundingClientRect(), v = view(), hs = laneHs(), x = e.clientX - r.left, y = e.clientY - r.top;
      // a marker's flag, on the ruler: drag it along, right-click to remove
      if (y < RULER + 12) { let mk = null; for (const m of B.audio.markers) { const d = Math.abs(x - (m.t - v.t0) * v.pps); if (d <= 6 && (!mk || d < mk.d)) mk = { kind: "mk", id: m.id, d }; } if (mk) return mk; }
      if (y < RULER) return null;
      const ti = laneAt(y, hs), LH = hs[ti], top = laneTop(ti, hs), clips = B.audio.tracks[ti].clips, X = t => (t - v.t0) * v.pps;
      for (const m of B.audio.markers) if (!m.done && !m.slot && m.range) { const z = pkRange(m); if (Math.abs(x - X(z.a)) <= 5) return { kind: "pz", side: "a", id: m.id }; if (Math.abs(x - X(z.b)) <= 5) return { kind: "pz", side: "b", id: m.id }; }
      if (LH >= 30 && Math.abs(y - (top + LH - 8)) <= 8) for (let ci = 0; ci < clips.length; ci++) {
        const c = clips[ci], xa = X(c.at), xb = X(c.at + c.dur); if (xb - xa <= 44) continue;
        if (Math.abs(x - (xa + 10 + (c.fi || 0) * v.pps)) <= 7) return { kind: "fade", side: "in", ti, ci, xa, xb };
        if (Math.abs(x - (xb - 10 - (c.fo || 0) * v.pps)) <= 7) return { kind: "fade", side: "out", ti, ci, xa, xb };
      }
      let best = null;
      for (let ci = 0; ci < clips.length; ci++) for (const edge of ["start", "end"]) {
        const px = X(edge === "start" ? clips[ci].at : clips[ci].at + clips[ci].dur), d = Math.abs(x - px);
        if (d <= 5 && (!best || d < best.d)) best = { kind: "edge", edge, ti, ci, d };
      }
      return best;
    };
    // snap a dragged edge to other clips' edges and the markers (within 8 px)
    const snapTo = (t, ti, ci) => { const v = view(), pts = [0]; B.audio.tracks.forEach((tr, k) => tr.clips.forEach((c, j) => { if (k === ti && j === ci) return; pts.push(c.at, c.at + c.dur); })); B.audio.markers.forEach(m => pts.push(m.t)); let best = t, bd = 8 / v.pps; for (const q of pts) { const d = Math.abs(q - t); if (d < bd) { bd = d; best = q; } } return best; };
    cv.onpointerdown = e => {
      if (!B || B.rec) return;
      if (B.cutPick) { cutAim(pos(e).t); return; }          // ✂ by hand: this click is where the take is cut
      if (B.skipPick) {                                      // ⤵ Skip this spot, up to a clip: this click picks that clip
        const p = pos(e), sp = B.skipPick, tr = B.audio.tracks[p.ti], hit = tr && tr.clips.find(z => z.line && z.line.r === sp.r && p.t >= z.at && p.t <= z.at + z.dur);
        if (!hit) { toast("Click one of their clips after this one (Esc cancels)."); return; }
        skipSpot(sp.clip, hit); return;
      }
      const p = pos(e), ci = T().clipAt(B.audio, p.ti, p.t), inStrip = p.ly < 16, h = hitTest(e);
      cv.setPointerCapture(e.pointerId);
      if (h && h.kind === "mk") { if (e.button === 2) return; pushUndo(); B.dragging = Object.assign(h, { x0: e.clientX, moved: false }); return; }
      if (h && h.kind === "pz") { pushUndo(); B.dragging = Object.assign(h, { x0: e.clientX, moved: false }); return; }
      if (h && h.kind === "fade") { pushUndo(); B.dragging = Object.assign(h, { x0: e.clientX, moved: false }); B.track = h.ti; return; }
      if (h && h.kind === "edge") { const c = B.audio.tracks[h.ti].clips[h.ci]; pushUndo(); B.dragging = Object.assign(h, { x0: e.clientX, moved: false, orig: JSON.stringify(B.audio), src: srcDurOf(c.file), t0: h.edge === "start" ? c.at : c.at + c.dur }); B.track = h.ti; return; }
      if (ci >= 0 && (inStrip || e.altKey)) {
        const c = B.audio.tracks[p.ti].clips[ci];
        B.dragging = { kind: "move", ti: p.ti, ci, grab: p.t - c.at, x0: e.clientX, co: !!c.line };
        B.ghost = { at: c.at, ti: p.ti, dur: c.dur };
        if (c.line) B.dragging.pz = quietRanges(p.ti);
      } else B.dragging = { kind: "sel", a: p.t, x0: e.clientX, ti: p.ti };
      drawWave();
    };
    cv.onpointermove = e => {
      if (B && B.cutPick && !B.dragging) { B.cutPick.hover = pos(e).t; cv.style.cursor = "crosshair"; drawWave(); return; }
      const d = B && B.dragging; if (!d) { if (B && !B.rec) { const p = pos(e), ci = T().clipAt(B.audio, p.ti, p.t), h = hitTest(e); cv.style.cursor = h ? (h.kind === "fade" ? "grab" : h.kind === "mk" ? "col-resize" : "ew-resize") : ci >= 0 && (p.ly < 16 || e.altKey) ? "grab" : "crosshair"; } return; }
      const p = pos(e);
      if (d.kind === "mk") {
        const m = B.audio.markers.find(x => x.id === d.id); if (!m) return; if (Math.abs(e.clientX - d.x0) > 2) d.moved = true; if (!d.moved) return;
        m.t = +Math.max(0, Math.min(len(), p.t)).toFixed(3); cv.style.cursor = "ew-resize"; drawWave(); return;
      }
      if (d.kind === "pz") {
        const m = B.audio.markers.find(x => x.id === d.id); if (!m || !m.range) return; d.moved = true; cv.style.cursor = "ew-resize";
        const t = Math.max(0, Math.min(len(), p.t));
        if (d.side === "a") m.range.da = +Math.min(m.range.db - 0.2, t - m.t).toFixed(3); else m.range.db = +Math.max(m.range.da + 0.2, t - m.t).toFixed(3);
        const z = pkRange(m); pkSetRange(m, z.a, z.b);
        drawWave(); return;
      }
      if (d.kind === "fade") {
        const v = view(), c = B.audio.tracks[d.ti].clips[d.ci], r = cv.getBoundingClientRect(), x = e.clientX - r.left; if (!c) return; d.moved = true;
        const f = d.side === "in" ? (x - (d.xa + 10)) / v.pps : ((d.xb - 10) - x) / v.pps, val = +Math.max(0, Math.min(10, c.dur / 2, f)).toFixed(3);
        if (d.side === "in") { if (val) c.fi = val; else delete c.fi; } else { if (val) c.fo = val; else delete c.fo; }
        drawWave(); return;
      }
      if (d.kind === "edge") {
        if (Math.abs(e.clientX - d.x0) > 2) d.moved = true; if (!d.moved) return;
        const v = view(); let dd = (e.clientX - d.x0) / v.pps; dd = snapTo(d.t0 + dd, d.ti, d.ci) - d.t0;
        B.chap.audio[B.readingAs] = B.audio = T().normalize(JSON.parse(d.orig));
        d.applied = T().trimEdge(B.audio, d.ti, d.ci, d.edge, dd, !e.altKey, d.src); cv.style.cursor = "ew-resize";
        { const ap = d.applied, oe = d.t0, open = d.edge === "end" ? ap > 0 : ap < 0, a = d.edge === "end" ? oe : oe, b = d.edge === "end" ? oe + ap : oe - ap;
          B.trimView = Math.abs(ap) < 0.005 ? null : { a: Math.min(a, b), b: Math.max(a, b), open, lanes: e.altKey ? [d.ti] : B.audio.tracks.map((_, i) => i), edge: oe, cursor: view().t0 + (e.clientX - cv.getBoundingClientRect().left) / view().pps,
            label: (open ? "+" : "−") + Math.abs(ap).toFixed(2) + " s" + (e.altKey ? " · this take only" : " · everything after moves") }; }
        drawWave(); return;
      }
      if (d.kind === "move") {
        let at = Math.max(0, p.t - d.grab); B.ghost.ti = p.ti; cv.style.cursor = "grabbing";
        if (d.co) { B.ghost.ti = d.ti; const v = view(), pz = (d.pz || []).filter(q => Math.abs((q.a + q.b) / 2 - at) < Math.max(1, 30 / v.pps)).sort((x, y) => Math.abs((x.a + x.b) / 2 - at) - Math.abs((y.a + y.b) / 2 - at))[0];
          const c0 = B.audio.tracks[d.ti].clips[d.ci], near = c0 && at > c0.at - c0.dur && at < c0.at + c0.dur;
          if (near) B.ghost.mode = "move"; else if (pz) { at = (pz.a + pz.b) / 2; B.ghost.mode = "snap"; } else B.ghost.mode = "open"; }
        B.ghost.at = at;
      }
      else if (Math.abs(e.clientX - d.x0) > 3) { B.selTake = null; B.sel = { a: Math.max(0, Math.min(d.a, p.t)), b: Math.min(len(), Math.max(d.a, p.t)) }; }
      drawWave();
    };
    cv.addEventListener("contextmenu", e => { if (!B || B.rec) return; const h = hitTest(e); if (!h || h.kind !== "mk") return; e.preventDefault();
      const k = B.audio.markers.findIndex(m => m.id === h.id); if (k < 0) return; pushUndo(); const m = B.audio.markers.splice(k, 1)[0];
      Store.saveBook(B.book); drawWave(); renderSide(); toast((m.cut ? "✂ mark" : "Marker") + " removed. Undo brings it back."); });
    cv.onpointerup = e => {
      const d = B && B.dragging; if (!d) return; B.dragging = null;
      const p = pos(e);
      if (d.kind === "mk") { if (!d.moved) { B.undo.pop(); return; } B.audio.markers.sort((a, b) => a.t - b.t); Store.saveBook(B.book); renderSide(); return; }
      if (d.kind === "pz") { if (!d.moved) { B.undo.pop(); return; } Store.saveBook(B.book); applyProofMarks(); renderSide(); return; }
      if (d.kind === "fade" || d.kind === "edge") {
        B.trimView = null;
        if (!d.moved) { B.undo.pop(); if (d.kind === "edge") { const c = B.audio.tracks[d.ti].clips[d.ci]; if (c) selectTake(d.ti, d.ci); } return; }
        edited(); B.peaks = B.peaks || {};
        if (d.kind === "edge" && d.applied) notice((d.applied > 0 ? "Opened " : "Tightened ") + Math.abs(d.applied).toFixed(2) + " s" + (e.altKey ? " on this track only." : ", everything after moved with it."));
        return;
      }
      if (d.kind === "move" && d.co && Math.abs(e.clientX - d.x0) > 3) {     // a co-narrator line: lift it out, drop it into a pause, open room for it
        const g = B.ghost; B.ghost = null; pushUndo();
        const c0 = B.audio.tracks[d.ti].clips[d.ci], oa = c0.at, ob = c0.at + c0.dur; let at = g.at;
        if (g.mode === "move") { T().moveClip(B.audio, d.ti, d.ci, d.ti, at); edited(); notice("👥 Line moved " + (at > oa ? "later" : "earlier") + " by " + Math.abs(at - oa).toFixed(2) + " s."); return; }
        const c = B.audio.tracks[d.ti].clips.splice(d.ci, 1)[0];
        if ((d.pz || []).some(q => q.a <= oa + 0.05 && q.b >= ob - 0.05)) { T().deleteRange(B.audio, oa, ob); if (at >= ob) at -= c.dur; }
        T().insertGap(B.audio, at, c.dur); T().overwrite(B.audio, d.ti, [Object.assign({}, c, { at: 0 })], at);
        edited(); notice("👥 Line moved to " + clock(at) + (g.mode === "snap" ? ", into the pause." : ", with room opened for it."));
        return;
      }
      if (d.kind === "move") {
        const g = B.ghost; B.ghost = null;
        if (Math.abs(e.clientX - d.x0) > 3 || g.ti !== d.ti) { pushUndo(); T().moveClip(B.audio, d.ti, d.ci, g.ti, g.at); B.track = g.ti; edited(); }
        else selectTake(d.ti, d.ci);
        return;
      }
      if (Math.abs(e.clientX - d.x0) <= 3) { B.sel = null; B.selTake = null; B.track = d.ti; seek(p.t); renderEditBar(); return; }
      if (B.sel && B.sel.b - B.sel.a < 0.02) B.sel = null;
      B.track = d.ti; renderEditBar(); renderTransport();
    };
    cv.ondblclick = e => { if (!B || B.rec) return; const p = pos(e), ci = T().clipAt(B.audio, p.ti, p.t); if (ci >= 0) { const c = B.audio.tracks[p.ti].clips[ci]; selectTake(p.ti, ci); B.sel = { a: c.at, b: c.at + c.dur }; renderTransport(); } };
    cv.onwheel = e => { e.preventDefault(); if (e.ctrlKey || e.metaKey) { setZoom(e.deltaY < 0 ? 1.2 : 1 / 1.2); return; } const v = view(); v.t0 = Math.max(0, v.t0 + (e.deltaX || e.deltaY) / v.pps); B.dragging = null; if (!B.rec && !B.player.playing) B.freeLook = B.playhead; drawWave(); };
  }
  function animate() {
    if (!B) return;
    drawWave(); drawVoice(); if (B.rec) duetLive();
    const tt = $("#bd-time"); if (tt) tt.textContent = clock(B.rec ? B.rec.clip.at + B.rec.clip.dur : B.player.playing ? B.player.time : len());
    meters();
    if (B.rec || B.player.playing) B.raf = requestAnimationFrame(animate); else B.raf = null;
  }
  function meters() {
    const db = B.mic.isOpen ? B.mic.level : -90, pct = Math.max(0, Math.min(100, (db + 60) / 60 * 100)), cls = db > -3 ? "hot" : db > -12 ? "ok" : "";
    const lv = $("#bd-lvl"); if (lv) { lv.style.width = pct + "%"; lv.className = cls; }
    const lf = $("#lm-fill"); if (lf) { lf.style.width = (B.lmOn || B.rec ? pct : 0) + "%"; lf.className = "lm-fill " + cls; }
    const lm = $("#lm-msg"); if (lm && (B.lmOn || B.rec)) { const h = B.mic.peakHold; lm.textContent = B.mic.clip ? "Clipping — lower the gain" : h < -40 ? "Say a line…" : h > -3 ? "Too hot" : h > -12 ? "Good level" : "Too quiet"; if (Date.now() - (B.lmT || 0) > 2500) { B.mic.peakHold = -90; B.mic.clip = false; B.lmT = Date.now(); } }
  }
  function startAnim() { if (B && !B.raf) B.raf = requestAnimationFrame(animate); }
  // ↓ / ↑: the start of your next / previous line (a run of your words, or a new paragraph of them)
  // manual pacing (per person): the text only moves on past a sentence when you say so
  function nextSentence() {
    const old = B.f.pos; B.f.next(); prog().pos = B.f.pos;
    if (B.rec) { advanced(old, B.f.pos); B.rec.lastW = null; }
    markPos(true); renderStats();
    if (!B.rec) { const t = T().timeOfWord(B.audio, B.f.pos); if (t != null && t <= len()) seek(Math.max(0, t - 0.3)); }
  }
  function renderPacer() {
    let el = document.getElementById("fnext");
    if (!B || !pacerManual()) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("button"); el.id = "fnext"; el.className = "fnext"; el.onclick = () => { el.blur(); nextSentence(); }; document.body.appendChild(el); }
    const done = B.f.atEnd();
    el.classList.toggle("ready", done);
    el.innerHTML = (done ? "Next sentence ▶" : "Skip to next ▶") + ` <span>${esc(kl("nextLine").replace("ArrowDown", "↓").replace("ArrowRight", "→"))}</span>`;
    el.title = done ? "Done with this sentence? Move on (re-read it as often as you like first)." : "Move on without finishing this sentence";
  }
  function jumpLine(dir) {
    const toks = B.toks, mine = B.mine, isStart = i => mine[i] && (i === 0 || !mine[i - 1] || toks[i].p !== toks[i - 1].p);
    let cur = B.f.pos; while (cur > 0 && !isStart(cur) && mine[cur]) cur--;
    let i = dir > 0 ? B.f.pos + 1 : cur - 1;
    while (i >= 0 && i < toks.length && !isStart(i)) i += dir;
    if (i < 0 || i >= toks.length) return;
    B.f.set(i); prog().pos = B.f.pos; markPos(true);
    if (!B.rec) { const t = T().timeOfWord(B.audio, i); if (t != null && t <= len()) seek(Math.max(0, t - 0.3)); }
    if (B.rec) B.rec.lastW = null;
  }
  // ⌥← / ⌥→: slide the selected take (handy for a co-narrator line that landed a hair early or late)
  function nudge(d) {
    if (B.rec || !B.selTake) return; const { ti, ci } = B.selTake, c = B.audio.tracks[ti] && B.audio.tracks[ti].clips[ci]; if (!c) return;
    pushUndo(); const at = Math.max(0, c.at + d); T().moveClip(B.audio, ti, ci, ti, at);
    const k = B.audio.tracks[ti].clips.findIndex(x => Math.abs(x.at - at) < 1e-4); B.selTake = k >= 0 ? { ti, ci: k } : null; Store.saveBook(B.book); drawWave();
  }
  function setZoom(f) { const v = view(); v.pps = Math.max(0.2, Math.min(400, v.pps * f)); Store.lsSet("lr-pps", v.pps.toFixed(2)); drawWave(); }
  function fitZoom() { const cv = $("#wave"), v = view(), W = cv ? cv.getBoundingClientRect().width : 1000, L = Math.max(10, len() + (B.audio.pad || 0)); v.pps = Math.max(0.2, (W - 24) / L); v.t0 = 0; Store.lsSet("lr-pps", v.pps.toFixed(2)); drawWave(); }
  function laneSize(f) { B.laneH = Math.max(34, Math.min(200, Math.round(B.laneH * f))); Store.lsSet("lr-laneh", B.laneH); renderTransport(); }
  function setHint(s) { const h = $(`.trk-head[data-t="${B.track}"] .th-sub`); if (h) h.textContent = s; }

  // ======================= export =======================
  // who owns a clip: a spliced line is its reader's; in a timeline built from shares, the track's person; else mine
  const ownerOf = (c, ti) => (c.line && c.line.r) || ((trackSet()[ti] || {}).group) || B.readingAs;
  function aupReaders() { const s = new Set(); B.audio.tracks.forEach((t, ti) => { const st = trackSet()[ti] || {}; if (st.mute) return; t.clips.forEach(c => s.add(ownerOf(c, ti))); }); return [...s]; }
  function aupPanel(st) {
    if (!LRAuphonic.key()) return `<div class="xwarn">Add your Auphonic API key in <b>Settings ▸ This computer ▸ Auphonic</b> first. It stays on this computer.</div>`;
    const list = LRAuphonic.cachedPresets(), rd = aupReaders(), job = LRAuphonic.jobFor(B.book.id, B.chap.id);
    const pick = n => (list.find(p => p.name === n) || {}).uuid;
    st.aupMain = st.aupMain || Store.lsGet("lr-aup-main") || pick("Audiobooks_Normal Breath") || (list[0] || {}).uuid;
    st.aupBy = st.aupBy || {}; rd.forEach(r => { st.aupBy[r] = st.aupBy[r] || Store.lsGet("lr-aup-r-" + r) || st.aupMain; });
    const opts = sel => list.filter(p => !p.multitrack).map(p => `<option value="${esc(p.uuid)}" ${p.uuid === sel ? "selected" : ""}>${esc(p.name)}</option>`).join("") || `<option value="">Loading your presets…</option>`;
    return `<div class="aup">${job ? `<div class="small" style="margin:6px 0">⏳ This chapter is already at Auphonic: <b>${esc(job.state || "working")}</b>. Sending again replaces it.</div>` : ""}
      <div class="aup-row" style="margin-top:8px"><span>Preset</span><select id="aupmain">${opts(st.aupMain)}</select><button class="btn small quiet" id="aupref" title="Get your presets from Auphonic again">↻</button></div>
      ${rd.length > 1 ? `<label class="check" style="margin-top:8px"><input type="checkbox" id="aupmulti" ${st.multi ? "checked" : ""}> 💞 Each reader as their own track (multitrack): a different breath setting per reader</label>
        ${st.multi ? `<div class="aup-tracks">${rd.map(r => `<div class="aup-row"><span>${esc(Store.castName(B.book, r))}</span><select data-aupr="${esc(r)}">${opts(st.aupBy[r])}</select></div>`).join("")}
          <p class="small muted">Each track takes the noise and breath settings of its preset; the mix, loudness and output files come from the Preset above.</p></div>` : ""}` : ""}
      <p class="small muted">It goes up in the background as a lossless FLAC (with the ticks below applied first) and comes back to <b>Studio ▸ Mastered ▸ ${esc(B.book.folder)}</b> as <b>${esc(LRExport.fileName(st.pat || "{seq}_{name}", B.book, B.chap, B.ci))}</b>, in your preset's format. The chapter is marked Mastered.</p></div>`;
  }
  function wireAup(st, draw) {
    const m = document.getElementById("aupmain"); if (m) m.onchange = () => { st.aupMain = m.value; Store.lsSet("lr-aup-main", m.value); };
    const mu = document.getElementById("aupmulti"); if (mu) mu.onchange = () => { st.multi = mu.checked; draw(); };
    document.querySelectorAll("[data-aupr]").forEach(s => s.onchange = () => { st.aupBy[s.dataset.aupr] = s.value; Store.lsSet("lr-aup-r-" + s.dataset.aupr, s.value); });
    const rf = document.getElementById("aupref"); const refresh = () => LRAuphonic.presets().then(() => draw()).catch(e => toast(e.message));
    if (rf) rf.onclick = refresh;
    if (LRAuphonic.key() && !st.aupFetched) { st.aupFetched = true; refresh(); }
  }
  // auto: export at once with the settings you used last (Send and save), unless it's an Auphonic send; onDone runs after
  function exportDialog(afterComplete, auto, onDone) {
    if (B.rec) return;
    const S = Store.settings, pat0 = () => (window.LRCredits && LRCredits.pattern(B.book)) || (S.namePattern && S.namePattern !== "{book} - {nn} - {chapter}" ? S.namePattern : "{seq}_{name}");
    let pat = pat0(); const sname = LRCredits.seriesName(B.book), me = B.readingAs || Store.me() || "";
    const toShared = !!B.expShared; B.expShared = false;
    const st = B.exp = B.exp || { fmt: localStorage.getItem("lr-xfmt") || "wav", dest: "folder" };
    if (st.patBook !== B.book.id) { st.pat = ""; st.patBook = B.book.id; }   // a pattern typed for one book's export doesn't follow you to another
    const ov = document.createElement("div"); ov.className = "overlay";
    const draw = () => {
      pat = pat0(); const base = LRExport.fileName(st.pat || pat, B.book, B.chap, B.ci, me), ext = st.fmt === "mp3" ? ".mp3" : ".wav", aup = st.fmt === "auphonic";
      const spc = amLead() ? spliceCheck() : { total: 0 }, spBad = spc.total && (spc.warns.length || spc.missing || spc.waiting);
      ov.innerHTML = `<div class="card reader" style="max-width:600px"><h2>⤓ Export ${esc(B.chap.title)}</h2>
        ${spc.total ? `<p class="small ${spBad ? "warn-t" : "muted"}" style="margin:0 0 8px">${spBad ? "⚠" : "✓"} ${esc(spliceSummary(spc))}${spBad ? " · see 🤝 Collaborate for which ones" : ""}</p>` : ""}
        <div class="xfmt">${[["wav", "WAV · 44.1 kHz, 16-bit", "ACX-ready delivery"], ["mp3", "MP3 · 192 kbps, 44.1 kHz", "ACX-ready delivery"], ["raw", "Raw WAV · 48 kHz, 24-bit", "Untouched, for Auphonic or your editor"], ["auphonic", "🎚 Master with Auphonic", "Your preset, back to Studio ▸ Mastered"]]
          .map(([k, l, s]) => `<button class="xopt ${st.fmt === k ? "on" : ""}" data-f="${k}"><b>${l}</b><span>${s}</span></button>`).join("")}</div>
        <label style="display:flex;margin-top:12px">File name<input id="xname" value="${esc(base)}"></label>
        <label style="display:flex;margin-top:8px">Naming pattern<input id="xpat" value="${esc(st.pat || pat)}"></label>
        ${sname ? `<label class="check small" style="margin-top:4px"><input type="checkbox" id="xser" ${LRCredits.seriesNaming(B.book) && LRCredits.seriesNaming(B.book).pattern ? "checked" : ""}> The pattern for every book in <b>${esc(sname)}</b> (for both of you). Unticked: its client's or the Library's, and a pattern you type is for this export only.</label>` : ""}
        ${sname && /\{(part|me)\}/i.test(st.pat || pat) ? `<div class="row" style="margin-top:6px"><label style="flex:1">Your part, for {part}<input data-xwho="part" value="${esc(LRCredits.filePart(B.book, me))}" placeholder="e.g. Females"></label><label style="flex:1">Your name, for {me}<input data-xwho="me" value="${esc(LRCredits.fileMe(B.book, me))}"></label></div>` : ""}
        <p class="small muted">{seq} {name} {book} {chapter} {title} {n} {nn} {nnn} · {ch} the chapter's own number · {series} {si} its initials · {bn} the book's number · {part} {me} yours, kept per series. ${B.audio.tracks.length > 1 && !(aup && st.multi) ? "All audible tracks are mixed down at their volumes. " : ""}${!aup && st.fmt !== "mp3" && B.audio.markers.some(m => m.note) ? "Named markers are written into the WAV." : ""}</p>
        ${aup ? aupPanel(st) : ""}
        <div id="xmsg"></div>
        <div class="row ${aup ? "hidden" : ""}" style="margin-top:6px"><label class="check"><input type="radio" name="xd" value="folder" ${st.dest === "folder" ? "checked" : ""}> Your exports folder for this book (Studio ▸ book ▸ exports ▸ ${esc(safeName(B.readingAs || Store.me() || "Me"))})</label><label class="check"><input type="radio" name="xd" value="choose" ${st.dest === "choose" ? "checked" : ""}> Choose where to save…</label></div>
        <div id="xprog" class="bar hidden" style="margin-top:12px"><i style="width:0;background:var(--accent)"></i></div>
        <div class="row" style="margin-top:12px"><div class="spacer"></div><button class="btn quiet" data-x>Cancel</button><button class="btn primary" id="xgo" ${aup && !LRAuphonic.key() ? "disabled" : ""}>${aup ? "Send to Auphonic" : "Export " + esc(ext.slice(1).toUpperCase())}</button></div></div>`;
      $$("[data-f]", ov).forEach(b => b.onclick = () => { st.fmt = b.dataset.f; localStorage.setItem("lr-xfmt", st.fmt); draw(); });
      $("#xpat", ov).onchange = e => {
        st.pat = e.target.value.trim();
        const xs0 = $("#xser", ov);
        if (sname && xs0 && xs0.checked) { const sn = LRCredits.seriesNaming(B.book, true); sn.pattern = st.pat; st.pat = ""; Store.saveSettings(); }   // this series' own pattern
        else if (!sname) { Store.settings.namePattern = st.pat; Store.saveSettings(); }                                                                  // no series: the Library's, as before
        // (a series book, unticked: this export only)
        draw();
      };
      const xs = $("#xser", ov); if (xs) xs.onchange = () => { const sn = LRCredits.seriesNaming(B.book, true); sn.pattern = xs.checked ? (st.pat || pat) : ""; if (!xs.checked) st.pat = ""; Store.saveSettings(); draw(); };
      $$("[data-xwho]", ov).forEach(i => i.onchange = () => { const sn = LRCredits.seriesNaming(B.book, true), w = sn.who[me] = sn.who[me] || {}; w[i.dataset.xwho] = i.value.trim(); Store.saveSettings(); draw(); });
      $$("[name=xd]", ov).forEach(r => r.onchange = () => { st.dest = r.value; });
      $("[data-x]", ov).onclick = () => ov.remove();
      $("#xgo", ov).onclick = () => { const name = $("#xname", ov).value.trim() || base; return st.fmt === "auphonic" ? goAuphonic(name) : go(name, ext); };
      if (aup) wireAup(st, draw);
    };
    // ---- Auphonic: one file, or a track per reader; it comes back to Studio ▸ Mastered on its own ----
    const goAuphonic = async name => {
      name = name.replace(/[\\/:*?"<>|]+/g, "").replace(/\.(wav|mp3)$/i, "");
      const bt = $("#xgo", ov), msg = $("#xmsg", ov), bar = $("#xprog", ov), fill = $("#xprog i", ov);
      const main = st.aupMain; if (!main) { toast("Pick a preset first."); return; }
      if ((await Store.studioStatus()) !== "ready") { toast("The Studio folder isn't open on this computer yet."); return; }
      bt.disabled = true; bar.classList.remove("hidden");
      const tmp = await (await Store.studio.getDirectoryHandle(B.book.folder, { create: true })).getDirectoryHandle("auphonic-upload", { create: true }), made = [];
      const title = B.book.title + " · " + B.chap.title, L = len() + (B.audio.pad || 0);
      // a lossless FLAC, held in memory for the upload so the temporary file can go at once
      const write = async (render, file, label) => { bt.textContent = "Preparing " + label + "…"; const fh = await tmp.getFileHandle(file, { create: true }); made.push(file); await LRExport.exportChapter(render, L, "flac", fh, [], p => { fill.style.width = Math.round(p * 100) + "%"; }); const f = await fh.getFile(); return new File([await f.arrayBuffer()], file, { type: "audio/flac" }); };
      try {
        let uuid;
        if (st.multi && aupReaders().length > 1) {
          const narr = Prep.readerOf("n", B.chap, B.book), d = await dir(), tracks = [];
          for (const r of aupReaders()) {
            const audioR = { tracks: B.audio.tracks.map((t, ti) => ({ clips: t.clips.filter(c => ownerOf(c, ti) === r) })), pad: B.audio.pad || 0, markers: [] };
            const render = LRAudio.mixer(d, audioR, trackSet(), { end: L });
            const id = (Store.castName(B.book, r) || r).replace(/[^\w .-]+/g, "").trim() || r;
            tracks.push({ id, file: await write(render, name + " - " + id + ".flac", id), presetUuid: (st.aupBy || {})[r] || main });
          }
          bt.textContent = "Starting the upload…"; uuid = await LRAuphonic.send({ files: tracks, mainUuid: main, title, name, bookId: B.book.id, chapId: B.chap.id });
        } else {
          const file = await write(await mix(), name + ".flac", "the chapter");
          bt.textContent = "Starting the upload…"; uuid = await LRAuphonic.send({ files: [{ id: "main", file, presetUuid: main }], mainUuid: main, title, name, bookId: B.book.id, chapId: B.chap.id });
        }
        B.chap.exportedAt = new Date().toISOString(); Store.saveBook(B.book, true);
        ov.remove(); note("🎚 " + B.chap.title + " is uploading to Auphonic in the background; keep working. Progress shows on the Dashboard (Heads up). The mastered file comes back to Studio ▸ Mastered ▸ " + B.book.folder + " by itself.");
      } catch (e) { msg.innerHTML = `<div class="xwarn">${esc(e.message)}</div>`; bt.disabled = false; bt.textContent = "Try again"; bar.classList.add("hidden"); }
      finally { for (const f of made) await tmp.removeEntry(f).catch(() => {}); }
    };
    const go = async (name, ext) => {
      name = name.replace(/[\\/:*?"<>|]+/g, "").replace(/\.(wav|mp3)$/i, "") + ext;
      let fh;
      try {
        if (toShared) { const fd = await Store.sharedFinishedDir(B.book); if (!fd) throw new Error("Connect this computer to the shared folder first."); fh = await fd.getFileHandle(name, { create: true }); }
        else if (st.dest === "choose" && window.showSaveFilePicker) fh = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: ext === ".mp3" ? "MP3 audio" : "WAV audio", accept: ext === ".mp3" ? { "audio/mpeg": [".mp3"] } : { "audio/wav": [".wav"] } }] });
        else { const bd = await Store.studio.getDirectoryHandle(B.book.folder, { create: true }); const xd = await (await bd.getDirectoryHandle("exports", { create: true })).getDirectoryHandle(safeName(B.readingAs || Store.me() || "Me"), { create: true }); fh = await xd.getFileHandle(name, { create: true }); }
      } catch (e) { if (e.name !== "AbortError") toast(e.message); return; }
      const bar = $("#xprog", ov), fill = $("#xprog i", ov); bar.classList.remove("hidden"); $("#xgo", ov).disabled = true; $("#xgo", ov).textContent = "Exporting…";
      try {
        await LRExport.exportChapter(await mix(), len() + (B.audio.pad || 0), st.fmt, fh, B.audio.markers, p => { fill.style.width = Math.round(p * 100) + "%"; });
        B.chap.exportedAt = new Date().toISOString();
        const order = ["todo", "recorded", "edited", "mastered", "proofed", "delivered"];
        // the chapter moves on only once everyone's part is recorded: exporting your part alone doesn't finish it
        if (order.indexOf(B.chap.status) < 2 && everyoneDone()) B.chap.status = "edited";
        Store.saveBook(B.book, true);
        ov.remove(); if (onDone) setTimeout(onDone, 600); notice("Exported " + name + (toShared ? " to the shared Finished folder." : st.dest === "folder" ? " to your exports folder for this book (Studio ▸ " + B.book.folder + " ▸ exports ▸ " + safeName(B.readingAs || Store.me() || "Me") + ")." : "."));
      } catch (e) { toast("Export failed: " + e.message); $("#xgo", ov).disabled = false; $("#xgo", ov).textContent = "Try again"; }
    };
    draw(); document.body.appendChild(ov);
    if (auto && st.fmt !== "auphonic") { const b = $("#xgo", ov); if (b) setTimeout(() => b.click(), 50); }
  }

  // ======================= chapter complete =======================
  // daily goals: each one celebrated once a day, the first time it's reached (goals already met when you open the Booth stay quiet)
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function goalsNow() {
    const S = Store.settings, pace = LRPace.paceOf(B.readingAs, B.book), hrs = LRPace.hoursPerDay(B.readingAs);   // measured pace, planner hours
    return { words: Math.round(pace * hrs), booth: hrs * 3600, earn: +S.goalEarn || 0, pace };
  }
  function checkGoals(prime) {
    if (!B || !window.LRCele) return;
    let st; try { st = statsNow(); } catch (e) { return; }
    const G = goalsNow(), today = new Date().toISOString().slice(0, 10), key = "lr-goals-" + B.readingAs;
    let met = {}; try { met = JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) {}
    if (met.day !== today) met = { day: today, primed: false };
    const hit = { words: G.words && st.wordsToday >= G.words, booth: G.booth && st.boothToday >= G.booth, earn: G.earn && st.earnedToday >= G.earn };
    const msg = { words: ["DAILY WORDS: DONE", num(st.wordsToday) + " of your own words today"], booth: ["BOOTH GOAL HIT", hm(st.boothToday) + " in the booth today"], earn: ["EARNINGS GOAL HIT", "$" + Math.round(st.earnedToday) + " earned today"] };
    for (const k in hit) if (hit[k] && !met[k]) { met[k] = true; if (met.primed && !prime) LRCele.celebrate({ title: msg[k][0], sub: msg[k][1], level: 2 }); }
    met.primed = true;
    try { localStorage.setItem(key, JSON.stringify(met)); } catch (e) {}
  }
  function paceCheer() {
    const p = prog(), words = B.counts[B.ci].mine, sec = p.boothSec || 0;
    if (!window.LRCele || sec < 600 || !words) return;
    const pace = Math.round(words / (sec / 3600)), G = goalsNow(), bestKey = "lr-bestpace-" + B.readingAs, best = +localStorage.getItem(bestKey) || 0;
    if (pace > best && best) { LRCele.celebrate({ title: "PERSONAL BEST PACE", sub: num(pace) + " words an hour on " + B.chap.title, level: 2 }); }
    else if (pace >= G.pace * 1.05) LRCele.celebrate({ title: "PACE " + num(pace), sub: "words an hour, " + Math.round((pace / G.pace - 1) * 100) + "% over your usual", level: 1, noConfetti: true });
    if (pace > best) try { localStorage.setItem(bestKey, String(pace)); } catch (e) {}
  }
  // co-narrating: your lines can go to the lead from here (not a shared book, not the lead, something of yours recorded)
  const canSend = () => T().hasAudio(B.audio) && !B.book.shared && !amLead() && myRuns().length > 0;
  const nextMine = () => B.book.chapters.findIndex((c, i) => i > B.ci && c.included && myCount(B.book, c).mine > 0);
  // Send and save: your lines to the lead, the chapter exported as last time, then on to your next chapter
  async function sendAndSave(btn) {
    if (B.rec || B.busy) return;
    const ci = B.ci, next = nextMine();
    if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
    await sendLines(); if (!B || B.ci !== ci) return;
    render();
    exportDialog(true, true, next >= 0 ? () => { if (B && B.ci === ci && !B.rec) { notice("📤 Sent and saved. On to " + B.book.chapters[next].title + "."); openChapter(next); } } : null);
  }
  function everyoneDone() {
    // the readers who record on this computer (hired cast record elsewhere: their lines come in by Collaborate)
    const here = r => (Store.settings.narrators || []).some(x => x.name === r) || r === B.readingAs;
    const readers = Object.keys(Prep.wordsByReader(B.chap, B.book)).filter(r => r !== "?" && here(r));
    return !readers.length || readers.every(r => ((B.chap.prog || {})[r] || {}).done);
  }
  async function chapterComplete(manual) {
    const p = prog();
    if (p.done && !manual) return;
    if (pz().onComplete && len() && !B.rec) await evenPauses(false);
    p.done = true; p.readTo = Math.max(p.readTo, B.toks.length);
    delete B.bRun[B.ci];                         // Finished Hour: marking the chapter complete stops its booth clock
    const allDone = everyoneDone();
    const order = ["todo", "recorded", "edited", "mastered", "proofed", "delivered"];
    if (allDone && order.indexOf(B.chap.status) < 1) B.chap.status = "recorded";
    Store.saveBook(B.book, true); bookCounts();
    const finish = async () => {
      if (B.rec) await stopRecording();
      bookCounts();
      const bookMineDone = B.counts.every((k, i) => !B.book.chapters[i].included || !k.mine || ((B.book.chapters[i].prog || {})[B.readingAs] || {}).done);
      if (window.LRCele) {
        LRCele.celebrate({ title: "CHAPTER DONE", sub: B.chap.title + " · " + num(B.counts[B.ci].mine) + " words" + (prog().boothSec ? " in " + hm(prog().boothSec) : ""), level: 2 });
        paceCheer();
        if (bookMineDone) LRCele.celebrate({ title: "BOOK RECORDED", sub: "Every one of your lines in " + B.book.title + ". Go outside. Briefly.", level: 3 });
      } else cheer("chapterRecorded");
      const next = B.book.chapters.findIndex((c, i) => i > B.ci && c.included && myCount(B.book, c).mine > 0);
      const has = T().hasAudio(B.audio), sendable = has && !B.book.shared && !amLead() && myRuns().length > 0, lead = has && B.book.shared && amLead(), shSend = has && B.book.shared && !assembled() && !lead;
      if (lead) return leadCard(next, allDone);
      const ov = document.createElement("div"); ov.className = "overlay";
      ov.innerHTML = `<div class="card reader" style="max-width:480px;text-align:center"><div style="font-size:2.2rem">🎉</div><h2>${esc(B.chap.title)} is done!</h2>
        ${!allDone ? `<p class="muted">Your part is done. It's marked Recorded once every reader has finished theirs.</p>` : ""}
        ${sendable ? `<p class="small" style="margin:4px 0 10px">You're co-narrating: send your lines to ${esc(Prep.readerOf("n", B.chap, B.book) || "the lead")} so they drop into the chapter.</p>` : ""}
        ${shSend ? `<p class="small" style="margin:4px 0 10px"><b>Share my takes</b> puts them in the book's shared folder${amLead() ? "" : " and sends your lines to " + esc(Prep.readerOf("n", B.chap, B.book) || "the lead") + " to drop in as they read"}. Anyone on the book can bring them in to listen or splice. Share again any time; nothing locks.</p>` : ""}
        <div class="row" style="justify-content:center">${shSend ? `<button class="btn primary" data-shs>📤 Share my takes</button>` : ""}${sendable ? `<button class="btn primary" data-sendsave title="Send your lines to ${esc(Prep.readerOf("n", B.chap, B.book) || "the lead")}, export the chapter (${esc((localStorage.getItem("lr-xfmt") || "wav").toUpperCase())}, as last time) to your Studio folder${next >= 0 ? ", then go on to " + esc(B.book.chapters[next].title) : ""}">📤 Send and save${next >= 0 ? " →" : ""}</button><button class="btn" data-send>📤 Send my lines</button><button class="btn" data-exp>⤓ Export</button>` : ""}</div><div class="row" style="justify-content:center;margin-top:8px">${next >= 0 ? `<button class="btn ${sendable || shSend ? "" : "primary"}" data-next>Next chapter →</button>` : ""}<button class="btn quiet" data-stay>Stay here</button></div>${has && !sendable ? `<p class="small" style="margin:12px 0 0"><button class="lnk" data-exp>${B.chap.exportedAt ? "Export again" : "Export this chapter"}</button> <span class="muted">(a WAV to your Studio folder, if you want one)</span></p>` : ""}</div>`;
      document.body.appendChild(ov);
      $("[data-stay]", ov).onclick = () => { ov.remove(); render(); };
      const nb = $("[data-next]", ov); if (nb) nb.onclick = () => { ov.remove(); openChapter(next); };
      const xb = $("[data-exp]", ov); if (xb) xb.onclick = () => { ov.remove(); render(); exportDialog(true); };
      const ss = $("[data-shs]", ov); if (ss) ss.onclick = async () => { ss.disabled = true; ss.textContent = "Sharing…"; if (!amLead() && myRuns().length) await sendLines(); ss.textContent = (await sendToShared(true)) ? "Shared ✓" : "Not shared"; };
      const sv = $("[data-sendsave]", ov); if (sv) sv.onclick = async () => { ov.remove(); sendAndSave(); };
      const sb = $("[data-send]", ov); if (sb) sb.onclick = async () => { sb.disabled = true; sb.textContent = "Sending…"; await sendLines(); sb.textContent = "Sent ✓"; };
    };
    finish();
  }
  // the Lead on a shared book assembles, so the end of a chapter is: are everyone's lines in? then export or master it.
  // Sharing your own takes stays as a small option (an editor assembling, or a co-narrator who wants to hear the scene).
  function leadStatus() {
    const runs = theirRuns(), st = { total: runs.length, placed: 0, ready: 0, waiting: 0, who: [] };
    for (const x of runs) { if (placedClip(x)) st.placed++; else if (lineFor(x)) st.ready++; else { st.waiting++; if (!st.who.includes(x.r)) st.who.push(x.r); } }
    return st;
  }
  function leadCard(next, allDone) {
    const ov = document.createElement("div"); ov.className = "overlay"; document.body.appendChild(ov);
    const names = a => a.map(r => esc(nm(r))).join(", ").replace(/, ([^,]*)$/, " and $1");
    const draw = () => {
      const st = leadStatus(), complete = st.placed === st.total, busy = !!B.busy;
      const spc = complete && st.total ? spliceCheck() : null, spw = spc ? spc.warns.length : 0;
      const lines = !st.total ? "" : complete ? `<p class="small" style="margin:4px 0 10px">✓ All ${st.total} co-narrator line${st.total === 1 ? " is" : "s are"} in.${spw ? ` <b class="warn-t">⚠ ${spw} look${spw === 1 ? "s" : ""} wrong (see 🤝 Collaborate ▸ Splice check).</b>` : " Splice check: nothing stands out."}</p>`
        : `<p class="small" style="margin:4px 0 10px"><b>Co-narrator lines:</b> ${st.placed} of ${st.total} in${st.ready ? ` · <b>${st.ready} arrived</b>, ready to splice` : ""}${st.waiting ? ` · waiting for ${names(st.who)} (${st.waiting})` : ""}.</p>`;
      const main = !complete && st.ready ? `<button class="btn primary" data-lsplice ${busy ? "disabled" : ""}>⤓ Splice all (${st.ready})</button>` : "";
      const out = `<button class="btn ${complete ? "primary" : ""}" data-lexp>⤓ Export</button><button class="btn ${complete ? "primary" : ""}" data-laup>🎚 Master with Auphonic</button>`;
      ov.innerHTML = `<div class="card reader" style="max-width:480px;text-align:center"><div style="font-size:2.2rem">🎉</div><h2>${esc(B.chap.title)} is done!</h2>
        ${!allDone ? `<p class="muted">Your part is done. It's marked Recorded once every reader has finished theirs.</p>` : ""}${lines}
        <div class="row" style="justify-content:center;flex-wrap:wrap;gap:6px">${main}${out}</div>
        ${st.waiting ? `<p class="small" style="margin:8px 0 0"><button class="lnk" data-llook ${busy ? "disabled" : ""}>🔁 Look for new lines</button>${!complete ? ` <span class="muted">· you can export now and again once they're in</span>` : ""}</p>` : ""}
        <div class="row" style="justify-content:center;margin-top:8px">${next >= 0 ? `<button class="btn" data-next>Next chapter →</button>` : ""}<button class="btn quiet" data-stay>Stay here</button></div>
        <p class="small" style="margin:12px 0 0"><button class="lnk" data-lshare>📤 Share my takes</button> <span class="muted">(only if someone else needs your reads: an editor assembling, or a co-narrator who wants to hear the scene)</span></p></div>`;
      $("[data-stay]", ov).onclick = () => { ov.remove(); render(); };
      const nb = $("[data-next]", ov); if (nb) nb.onclick = () => { ov.remove(); openChapter(next); };
      const xf = () => { const f = localStorage.getItem("lr-xfmt") || "wav"; return f === "auphonic" ? "wav" : f; };
      $("[data-lexp]", ov).onclick = () => { ov.remove(); render(); B.exp = { fmt: xf(), dest: "folder" }; exportDialog(true); };
      $("[data-laup]", ov).onclick = () => { ov.remove(); render(); B.exp = { fmt: "auphonic", dest: "folder" }; exportDialog(true); };
      const sp = $("[data-lsplice]", ov); if (sp) sp.onclick = async () => { sp.disabled = true; sp.textContent = "Splicing…"; await spliceAll(); draw(); };
      const lk = $("[data-llook]", ov); if (lk) lk.onclick = async () => { lk.disabled = true; lk.textContent = "Looking…"; await bringLines(null, true, true).catch(() => {}); draw(); };
      const sh = $("[data-lshare]", ov); sh.onclick = async () => { sh.disabled = true; sh.textContent = "Sharing…"; sh.textContent = (await sendToShared(true)) ? "Shared ✓" : "Not shared"; };
    };
    draw();
  }

  // ======================= keys =======================
  function onKey(e) {
    if (!B) return;
    const t = e.target;
    const typing = t && (t.isContentEditable || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !/^(checkbox|radio|button|range|color)$/i.test(t.type)));
    if (typing) return;
    if (document.querySelector(".overlay")) return;
    const code = e.code || "", mod = e.metaKey || e.ctrlKey;
    if (t && /^(BUTTON|SELECT|INPUT|A)$/.test(t.tagName) && !mod) t.blur();
    // fixed keys: 1–6 pick a track (while recording, carry the take onto it); ⌥1–6 record on that track
    if (!mod && /^Digit[1-6]$/.test(code) && !e.shiftKey) {
      e.preventDefault(); B.lastAct = Date.now(); const ti = +code.slice(5) - 1;
      if (e.altKey) return B.rec ? switchTrackLive(ti) : recordToggle(ti);
      if (B.rec) return switchTrackLive(ti);
      if (ti < B.audio.tracks.length) { B.track = ti; renderEditBar(); renderTransport(); } else toast("Track " + (ti + 1) + " doesn't exist yet. Add it with + Track (" + kl("addTrack") + ").");
      return;
    }
    const combo = comboOf(e); if (!combo) return;
    const K = keys(), name = Object.keys(ACTIONS).find(a => K[a] === combo); if (!name) return;
    if (name === "copy" && !B.sel) return;                // nothing selected: let the browser copy text
    e.preventDefault(); B.lastAct = Date.now();
    if (e.repeat && !["bigger", "smaller", "zoomIn", "zoomOut", "nextFlag", "prevFlag", "textSmaller", "textBigger"].includes(name)) return;
    act(name);
  }

  // ======================= fades, space, room tone, pauses =======================
  const PAUSE_DEF = { head: 0.8, heading: 2.0, scene: 1.5, tail: 3.5, cap: 0.7, space: 0.5, onComplete: false };
  const pz = () => Object.assign({}, PAUSE_DEF, Store.settings.pauses || {});
  function setPause(k, v) { Store.settings.pauses = Object.assign({}, pz(), { [k]: v }); Store.saveSettings(); }
  // the take a fade or gain applies to: the selected one, or the one under the playhead on the current track
  function targetClip() {
    if (B.selTake) { const c = B.audio.tracks[B.selTake.ti] && B.audio.tracks[B.selTake.ti].clips[B.selTake.ci]; if (c) return { c, ti: B.selTake.ti, ci: B.selTake.ci }; }
    const t = B.playhead != null ? B.playhead : null; if (t == null) return null;
    const ci = T().clipAt(B.audio, B.track, t); return ci >= 0 ? { c: B.audio.tracks[B.track].clips[ci], ti: B.track, ci } : null;
  }
  function setFades(fiMs, foMs) {
    const tg = targetClip(); if (!tg || B.rec) { toast("Select a take (click its label strip, or double-click it), or put the playhead inside one."); return; }
    pushUndo(); const c = tg.c, mx = c.dur / 2;
    if (fiMs != null) { const v = Math.min(mx, fiMs / 1000); if (v > 0) c.fi = +v.toFixed(3); else delete c.fi; }
    if (foMs != null) { const v = Math.min(mx, foMs / 1000); if (v > 0) c.fo = +v.toFixed(3); else delete c.fo; }
    edited(); notice("Fades set on that take. Drag the white dots to adjust them.");
  }
  function resetGainFades() {
    const tg = targetClip(); if (!tg || B.rec) { toast("Select a take first, or put the playhead inside one."); return; }
    pushUndo(); delete tg.c.g; delete tg.c.fi; delete tg.c.fo; edited(); notice("Gain and fades reset on that take.");
  }
  // G: open some space at the playhead (every track moves along; room tone fills it if you've taught it your room)
  function addSpace(sec) {
    if (B.rec) return; sec = sec || pz().space; const t = B.playhead != null ? B.playhead : len();
    pushUndo(); T().insertGap(B.audio, t, sec); B.playhead = t + sec; edited();
    notice("Added " + sec.toFixed(2) + " s at " + clock(t) + ".");
  }
  // ---- pauses: find them in what's actually recorded (all tracks, no room tone), then set each to its length ----
  async function findPauses() {
    const L = len(); if (!L) return null;
    const render = LRAudio.mixer(await dir(), B.audio, trackSet(), { bypass: true }), E = await envelope(render, L), n = Math.min(E.env.length, Math.floor(L / 0.01));
    let f = 0; while (f < n && E.env[f] < E.thr) f++;
    let l = n - 1; while (l > f && E.env[l] < E.thr) l--;
    if (f >= n) return null;
    const pauses = []; let s0 = -1;
    for (let k = f; k <= l; k++) { const q = E.env[k] < E.thr; if (q && s0 < 0) s0 = k; if (!q && s0 >= 0) { if (k - s0 >= 20) pauses.push({ a: s0 * 0.01, b: k * 0.01 }); s0 = -1; } }
    return { L, first: f * 0.01, last: (l + 1) * 0.01, pauses };
  }
  // which pause follows the chapter heading, and which ones sit at scene breaks (from the follow-along word timing)
  function classify(P) {
    const toks = B.toks, paras = B.chap.paras, an = B.audio.anchors || [], have = an.length > 2, tw = w => T().timeOfWord(B.audio, w);
    let hp = 0; const p0 = paras[0] ? Prep.paraText(paras[0]).trim() : "";
    if (p0 && p0.length <= 120) { hp = 1; const p1 = paras[1] ? Prep.paraText(paras[1]).trim() : ""; if (p1 && B.chap.title.includes(": ") && B.chap.title.endsWith(p1)) hp = 2; }
    const hEnd = toks.reduce((m, t, i) => t.p < hp ? i : m, -1), out = { heading: null, scenes: [], guessed: false, missedScenes: 0 };
    if (hEnd >= 0 && hEnd < toks.length - 1) {
      const hT = have ? tw(hEnd + 1) : null;
      if (hT != null) out.heading = P.pauses.filter(p => p.b <= hT + 1.2 && p.a >= P.first).pop() || null;
      if (!out.heading) { out.heading = P.pauses.find(p => p.a - P.first < 5 && p.b - p.a >= 0.3) || null; out.guessed = !!out.heading; }
    }
    for (let i = 0; i < toks.length - 1; i++) {
      let scene = false; for (let q = toks[i].p + 1; q < toks[i + 1].p; q++) if (paras[q] === "⁂") scene = true;
      if (!scene) continue;
      const sT = have ? tw(i + 1) : null, p = sT != null ? P.pauses.filter(x => x.b <= sT + 1.2 && x.b >= sT - 4).pop() : null;
      if (p && p !== out.heading) out.scenes.push(p); else out.missedScenes++;
    }
    return out;
  }
  // the plan for this chapter, as a list of changes (nothing is touched until it's applied)
  async function pausePlan() {
    const P = await findPauses(); if (!P) return null;
    const S = pz(), C = classify(P), plan = [];
    plan.push({ kind: "head", a: 0, b: P.first, target: S.head });
    for (const p of P.pauses) {
      const kind = p === C.heading ? "heading" : C.scenes.includes(p) ? "scene" : "pause", target = kind === "heading" ? S.heading : kind === "scene" ? S.scene : S.cap, cur = p.b - p.a;
      if (kind === "pause" && cur <= target + 0.02) continue;
      if (Math.abs(cur - target) < 0.03) continue;
      plan.push({ kind, a: p.a, b: p.b, target });
    }
    plan.push({ kind: "tail", a: P.last, b: P.L, target: S.tail });
    return { P, C, plan };
  }
  async function evenPauses(preview) {
    if (B.rec || B.busy) return null;
    if (!(await ensureStudio())) return null;
    B.busy = "pauses"; renderSide();
    try {
      const r = await pausePlan(); if (!r) { toast("Nothing recorded in this chapter yet."); return null; }
      const { plan, C } = r, n = { capped: 0, cut: 0, added: 0 };
      for (const x of plan) { const cur = x.b - x.a; if (x.kind === "pause") { n.capped++; n.cut += cur - x.target; } }
      const head = plan[0], tail = plan[plan.length - 1], hd = plan.find(x => x.kind === "heading"), sc = plan.filter(x => x.kind === "scene");
      const summary = `Head ${(head.b - head.a).toFixed(1)}→${head.target} s · ` + (hd ? `after the heading ${(hd.b - hd.a).toFixed(1)}→${hd.target} s${C.guessed ? " (guessed)" : ""} · ` : C.heading ? "" : "no heading pause found · ") +
        (sc.length ? sc.length + " scene break" + (sc.length === 1 ? "" : "s") + " → " + pz().scene + " s · " : "") + (C.missedScenes ? C.missedScenes + " scene break" + (C.missedScenes === 1 ? "" : "s") + " not found (no word timing there) · " : "") +
        `${n.capped} pause${n.capped === 1 ? "" : "s"} over ${pz().cap} s shortened (−${n.cut.toFixed(1)} s) · tail ${(tail.b - tail.a).toFixed(1)}→${tail.target} s`;
      B.pausePreview = { ci: B.ci, summary, applied: !preview };
      if (preview) return r;
      pushUndo(); const a = B.audio;
      for (const x of plan.slice().sort((p, q) => q.a - p.a)) {          // back to front, so earlier times stay put
        const cur = x.b - x.a;
        if (x.kind === "tail") { if (cur > x.target) { T().deleteRange(a, x.a + x.target, x.b); delete a.pad; } else a.pad = +(x.target - cur).toFixed(3); continue; }
        if (x.kind === "head") { if (cur > x.target) T().deleteRange(a, 0, cur - x.target); else T().insertGap(a, 0, x.target - cur); continue; }
        if (cur > x.target) T().deleteRange(a, x.a + x.target / 2, x.b - x.target / 2);
        else T().insertGap(a, (x.a + x.b) / 2, x.target - cur);
      }
      edited(); notice("⏱ Pauses evened: " + summary + ". Undo puts them back.");
      return r;
    } catch (e) { console.error(e); toast("Couldn't even out the pauses: " + e.message); return null; }
    finally { B.busy = null; busyNote(""); renderSide(); }
  }
  function spacingHtml() {
    const dis = B.rec || B.busy ? "disabled" : "", S = pz(), tg = targetClip(), num = (k, v, st, mn) => `<input class="stu-in pz" type="number" step="${st || 0.1}" min="${mn || 0}" data-pz="${k}" value="${v}">`;
    return `<div class="bd-sec"><b>Fades</b><div class="stu-note">Drag the white dots at a take's bottom corners, or set them here for ${tg ? "the " + (B.selTake ? "selected take" : "take at the playhead") : "a take (select one first)"}. Every cut already gets an 8 ms fade so it never clicks.</div>
        <div class="fx-chips"><span class="stu-note">In</span><input class="stu-in pz" type="number" step="10" min="0" id="fz-in" value="${tg && tg.c.fi ? Math.round(tg.c.fi * 1000) : 0}"><span class="stu-note">ms · Out</span><input class="stu-in pz" type="number" step="10" min="0" id="fz-out" value="${tg && tg.c.fo ? Math.round(tg.c.fo * 1000) : 0}"><span class="stu-note">ms</span>
        <button class="stu-btn" data-p="fzset" ${dis} ${tg ? "" : "disabled"}>Set</button><button class="stu-btn" data-p="fzreset" ${dis} ${tg ? "" : "disabled"}>Reset gain &amp; fades</button></div></div>
      <div class="bd-sec"><b>Even out pauses</b><div class="stu-note">Sets the head, the pause after the chapter heading, scene breaks and the tail to your lengths, and shortens any other pause that runs long. Shorter pauses are left alone. Uses follow-along's word timing to find the heading and the scene breaks.</div>
        <div class="pz-grid"><span>Head</span>${num("head", S.head)}<span>After the heading</span>${num("heading", S.heading)}<span>Scene breaks</span>${num("scene", S.scene)}<span>Tail</span>${num("tail", S.tail)}<span>Any other pause, at most</span>${num("cap", S.cap)}</div>
        ${B.pausePreview && B.pausePreview.ci === B.ci ? `<div class="stu-note pz-sum">${B.pausePreview.applied ? "Done: " : "Plan: "}${esc(B.pausePreview.summary)}</div>` : ""}
        <div class="fx-chips"><button class="stu-btn" data-p="pzprev" ${dis} ${len() ? "" : "disabled"}>${B.busy === "pauses" ? "Listening…" : "Preview"}</button><button class="stu-btn stu-rec" data-p="pzapply" ${dis} ${len() ? "" : "disabled"}>Even out this chapter</button></div>
        <label class="check"><input type="checkbox" data-pzc="onComplete" ${S.onComplete ? "checked" : ""}> Do it when I mark a chapter complete</label></div>`;
  }

  // ======================= 🗣 Voice: your clones =======================
  // Two ways in. Corrections: select a few words in the text (a French name, a term), 🗣 in the pop, and the clone says
  // them; Replace the selection on the waveform (it closes up to fit) or drop them in at the playhead. Or the whole
  // chapter or essay: each reader's lines in that reader's voice, paragraph by paragraph, onto the timeline.
  // What the clone says never counts as your words; it's marked on the clip (c.ai).
  const V = () => (B.voice = B.voice || { text: "", from: null, to: null, card: null, lang: "", takes: [], pick: 0, busy: false, map: {}, stop: false });
  const vCards = () => (window.LREleven ? LREleven.cards() : []);
  const sayList = () => (B.book.sayAs = B.book.sayAs || []);
  function voiceForReader(r) { const v = V(); if (v.map[r] && vCards().some(c => c.id === v.map[r])) return v.map[r];
    const cs = vCards(), byOwner = cs.find(c => Store.samePerson(c.owner, r) && !c.character), any = cs.find(c => Store.samePerson(c.owner, Store.me() || B.readingAs)) || cs[0];
    return (byOwner || any || {}).id || null; }
  // select words in the text → 🗣 → here, with them filled in
  function voiceFromText(from, to) {
    const v = V(); v.from = from; v.to = to; v.text = B.toks.slice(from, to + 1).map(t => t.w).join(" ");
    const r = Prep.readerOf(B.toks[from].part, B.chap, B.book); v.card = v.card || voiceForReader(r); v.takes = []; v.pick = 0;
    B.side = "tools"; B.tab = "voice"; renderSide(); layout();
  }
  // the waveform selection over where those words are read now (from the timing the follower kept)
  function selectWhereRead() {
    const v = V(); if (v.from == null) return toast("Select the words in the text first.");
    const a = T().timeOfWord(B.audio, v.from), b = T().timeOfWord(B.audio, v.to + 1);
    if (a == null) return toast("The Lamp Room doesn't know where those words are read yet: drag across them on the waveform.");
    B.sel = { a: Math.max(0, a - 0.15), b: b != null && b > a ? b : a + 0.4 * (v.to - v.from + 1) }; B.playhead = B.sel.a; renderTransport(); drawWave(); renderSide();
  }
  async function withFx(x, card) {
    const pr = card && card.fx && (Store.settings.fxPresets || {})[card.fx]; if (!pr) return x;
    const R = LRAudio.RATE, armed = pr.armed || [], tail = LRFx.tailOf(armed), y0 = new Float32Array(x.length + Math.round(tail * R)); y0.set(x);
    let y = armed.length ? await LRFx.runList(armed, y0, R) : y0; const ch = LRFx.chainOf(pr);
    if (LRFx.chainActive(ch)) { y = Float32Array.from(y); new LRFx.Chain(ch, R).process(y); }
    return y;
  }
  async function voiceSpeak(text, card, opts) {
    const said = LREleven.sayAs(text, sayList());
    const { x } = await LREleven.speak(said, Object.assign({ card, language: V().lang }, opts || {}));
    return withFx(LREleven.trim(x), card);
  }
  async function voiceGenerate() {
    const v = V(), card = LREleven.card(v.card); if (!card) return toast("Choose a voice.");
    const text = (v.text || "").trim(); if (!text) return toast("Type the words, or select them in the text.");
    v.busy = true; renderSide();
    try {
      const prev = v.from != null ? B.toks.slice(Math.max(0, v.from - 40), v.from).map(t => t.w).join(" ") : "", next = v.to != null ? B.toks.slice(v.to + 1, v.to + 41).map(t => t.w).join(" ") : "";
      const x = await voiceSpeak(text, card, { previous: prev, next });
      v.takes.unshift({ x, text, card: card.id, name: card.name, dur: x.length / LRAudio.RATE }); v.takes = v.takes.slice(0, 4); v.pick = 0;
      LREleven.subscription().catch(() => {});
    } catch (e) { toast(e.message); } finally { v.busy = false; renderSide(); }
  }
  let vPlayer = null;
  function voicePlay(k) {
    const t = V().takes[k]; if (!t) return; try { vPlayer && vPlayer.stop(); } catch (e) {}
    const ac = vPlayer && vPlayer.context && vPlayer.context.state !== "closed" ? vPlayer.context : new AudioContext(), ab = ac.createBuffer(1, t.x.length, LRAudio.RATE); ab.copyToChannel(t.x, 0);
    vPlayer = ac.createBufferSource(); vPlayer.buffer = ab; vPlayer.connect(ac.destination); vPlayer.start();
  }
  async function writeTts(x) {
    const d = await dir(), name = "tts-" + Prep.uid() + ".wav", w = await LRAudio.WavWriter.create(d, name, LRAudio.RATE); w.push(x); await w.close();
    return { file: name, dur: x.length / LRAudio.RATE };
  }
  // put the picked take in: over the selection (closes up to fit), or in at the playhead (opens room for it)
  async function voicePlace(how) {
    const v = V(), t = v.takes[v.pick]; if (!t || B.rec || B.busy) return;
    if (how === "replace" && !B.sel) return toast("Drag across the part to replace on the waveform first (or press Select where it's read now).");
    if (!(await ensureStudio())) return;
    const ti = Math.min(B.track || 0, B.audio.tracks.length - 1), f = await writeTts(t.x), ai = { voice: t.name, text: t.text.slice(0, 200) };
    pushUndo();
    let at;
    if (how === "replace") { at = B.sel.a; T().deleteRange(B.audio, B.sel.a, B.sel.b); }
    else at = Math.min(B.playhead || 0, len());
    T().insertGap(B.audio, at, f.dur);
    T().overwrite(B.audio, ti, [{ file: f.file, off: 0, dur: f.dur, at: 0, ai }], at);
    if (how === "replace" && Store.lsGet("lr-matchlvl") !== "0") { try { await matchLevel({ file: f.file, start: at }, at + f.dur); } catch (e) {} }
    B.sel = null; B.playhead = at; edited(); drawWave(); renderSide();
    toast("🗣 In, in " + t.name + "'s voice. Undo takes it out.");
  }
  // the whole chapter: each reader's lines, paragraph by paragraph, in that reader's voice
  function voiceRuns() {
    const runs = []; let cur = null;
    B.toks.forEach((t, i) => { const r = Prep.readerOf(t.part, B.chap, B.book);
      if (!cur || cur.r !== r || cur.p !== t.p) { cur = { r, p: t.p, from: i, to: i, w: [] }; runs.push(cur); }
      cur.to = i; cur.w.push(t.w); });
    return runs.map(x => Object.assign(x, { text: x.w.join(" ") }));
  }
  function voiceChapterCost() { const v = V(); return voiceRuns().reduce((n, x) => { const c = LREleven.card(voiceForReader(x.r)); return n + LREleven.cost(LREleven.sayAs(x.text, sayList()), c && c.model); }, 0); }
  async function voiceChapter() {
    const v = V(), runs = voiceRuns(); if (!runs.length || B.rec || B.busy || !(await ensureStudio())) return;
    const miss = [...new Set(runs.map(x => x.r))].filter(r => !LREleven.card(voiceForReader(r))); if (miss.length) return toast("Choose a voice for " + miss.map(nm).join(", ") + ".");
    const cost = voiceChapterCost(), sub = LREleven.cachedSub(), left = sub && sub.limit ? sub.limit - sub.used : null;
    if (!confirm("Voice “" + B.chap.title + "” with your clone" + (new Set(runs.map(x => x.r)).size > 1 ? "s" : "") + "?\n\n" + runs.length + " passage" + (runs.length === 1 ? "" : "s") + ", about " + cost.toLocaleString() + " credits" + (left != null ? " (you have " + left.toLocaleString() + " left this month)" : "") + ".\n\nIt goes in after anything already on the timeline. Undo takes it all out.")) return;
    pushUndo(); v.busy = true; v.stop = false; B.busy = "voice"; renderSide();
    let at = len() ? len() + 0.8 : 0.5, n = 0;
    try {
      for (let k = 0; k < runs.length; k++) {
        if (v.stop) break;
        const x = runs[k], card = LREleven.card(voiceForReader(x.r)), gap = k && runs[k - 1].p !== x.p ? 0.9 : k ? 0.35 : 0;
        busyNote("🗣 Voicing " + (k + 1) + " of " + runs.length + "…");
        const y = await voiceSpeak(x.text, card, { previous: k ? runs[k - 1].text : "", next: runs[k + 1] ? runs[k + 1].text : "" });
        const f = await writeTts(y), ti = voiceTrack(x.r); at += gap;
        T().overwrite(B.audio, ti, [{ file: f.file, off: 0, dur: f.dur, at: 0, ai: { voice: card.name, text: x.text.slice(0, 200) } }], at);
        at += f.dur; n++;
        if (n % 5 === 0) { Store.saveBook(B.book); drawWave(); }
      }
    } catch (e) { toast(e.message + (n ? " (" + n + " passage" + (n === 1 ? "" : "s") + " are in; Undo takes them out)" : "")); }
    finally { v.busy = false; B.busy = null; busyNote(""); edited(); drawWave(); renderSide(); LREleven.subscription().catch(() => {}); }
    if (n) toast("🗣 " + n + " passage" + (n === 1 ? "" : "s") + " voiced" + (v.stop ? " (stopped)" : "") + ". Undo takes them out.");
  }
  // a reader's track: one named after them, or the track you're on
  function voiceTrack(r) { const ts = trackSet(); const k = ts.findIndex(t => t && t.name && Store.samePerson(t.name, nm(r))); return k >= 0 && k < B.audio.tracks.length ? k : Math.min(B.track || 0, B.audio.tracks.length - 1); }

  function voiceTabHtml() {
    if (!window.LREleven || !LREleven.key()) return `<div class="bd-sec"><b>🗣 Voice</b><div class="stu-note">Add your ElevenLabs key in Settings ▸ This computer ▸ ElevenLabs, then your clone to the Voice Library.</div></div>`;
    const cs = vCards(), v = V(); if (!cs.length) return `<div class="bd-sec"><b>🗣 Voice</b><div class="stu-note">No voices in your Voice Library yet: Settings ▸ This computer ▸ ElevenLabs ▸ Load my voices.</div></div>`;
    if (!v.card || !LREleven.card(v.card)) v.card = voiceForReader(Prep.readerOf("n", B.chap, B.book));
    const card = LREleven.card(v.card), sub = LREleven.cachedSub(), dis = v.busy || B.rec ? "disabled" : "";
    const opt = (id, sel) => cs.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}${c.character ? " · " + esc(c.character) : ""}</option>`).join("");
    const t = v.takes[v.pick], readers = [...new Set(voiceRuns().map(x => x.r))];
    let h = `<div class="bd-sec"><b>Just these words</b><div class="stu-note">Select words in the text and press 🗣 in the pop, or type them here. Then hear it, and put it in.</div>
      <div class="row" style="gap:6px;margin-top:6px"><label class="small" style="flex:1">Voice<select class="stu-sel" data-vset="card" ${dis}>${opt(null, v.card)}</select></label>
        <label class="small">Language<select class="stu-sel" data-vset="lang" ${dis} title="${card && !LREleven.takesLanguage(card.model) ? "Multilingual v2 works the language out by itself" : "Name the language if it guesses wrong"}">${LREleven.LANGS.map(([k, l]) => `<option value="${k}" ${k === v.lang ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <textarea class="stu-in" data-vset="text" rows="3" style="width:100%;margin-top:6px" placeholder="${card && LREleven.isV4(card.model) ? "The words to say. Direct them with [tags]: [whispers] Stay close. [sighs] Fine." : "The words to say, e.g. “la belle époque”"}" ${dis}>${esc(v.text)}</textarea>
      <div class="fx-chips" style="margin-top:6px"><button class="stu-btn stu-rec" data-p="v:gen" ${dis}>${v.busy ? "Asking ElevenLabs…" : v.takes.length ? "↻ Another take" : "🗣 Say it"}</button><span class="small muted">≈ ${LREleven.cost(LREleven.sayAs(v.text || "", sayList()), card && card.model).toLocaleString()} credits</span></div>
      ${v.takes.length ? `<div class="vo-takes">${v.takes.map((z, k) => `<label class="vo-take ${k === v.pick ? "on" : ""}"><input type="radio" name="vo-pick" data-vpick="${k}" ${k === v.pick ? "checked" : ""}> <button class="stu-btn" data-p="v:play:${k}">▶</button> <span class="small">${esc(z.name)} · ${z.dur.toFixed(1)} s</span></label>`).join("")}</div>
        <div class="fx-chips" style="margin-top:6px">${v.from != null ? `<button class="stu-btn" data-p="v:where" ${dis}>Select where it's read now</button>` : ""}
          <button class="stu-btn ${B.sel ? "stu-rec" : ""}" data-p="v:replace" ${dis} title="${B.sel ? "Replaces " + (B.sel.b - B.sel.a).toFixed(1) + " s and closes up to fit" : "Drag across the part to replace on the waveform first"}">Replace the selection</button>
          <button class="stu-btn" data-p="v:insert" ${dis}>Put it in at the playhead</button></div>
        <div class="stu-note">On the track you're on (${esc((trackSet()[B.track || 0] || {}).name || "Track " + ((B.track || 0) + 1))}). Replacing matches the loudness around it. ${t ? "" : ""}</div>` : ""}</div>`;
    h += `<div class="bd-sec"><b>Say-as list</b> <span class="small muted">(this book)</span><div class="stu-note">Names and terms respelled the way the voice should say them, applied every time.</div>
      ${sayList().map((r, k) => `<div class="vo-say"><input class="stu-in" data-vsay="word:${k}" value="${esc(r.word)}" placeholder="Written"><span>→</span><input class="stu-in" data-vsay="say:${k}" value="${esc(r.say)}" placeholder="Say it as"><button class="stu-btn quiet" data-p="v:saydel:${k}" title="Remove">✕</button></div>`).join("")}
      <div class="fx-chips" style="margin-top:4px"><button class="stu-btn" data-p="v:sayadd">＋ Add a word</button></div></div>`;
    h += `<div class="bd-sec"><b>The whole chapter</b><div class="stu-note">Every line in its reader's voice, paragraph by paragraph, after anything already on the timeline. Splice, even out pauses and proof it like any other take.</div>
      ${readers.map(r => `<label class="small" style="display:flex;gap:6px;align-items:center;margin-top:4px"><span style="min-width:90px">${esc(nm(r))}</span><select class="stu-sel" data-vmap="${esc(r)}" ${dis} style="flex:1">${opt(null, voiceForReader(r))}</select></label>`).join("")}
      <div class="fx-chips" style="margin-top:6px">${B.busy === "voice" ? `<button class="stu-btn" data-p="v:stop">Stop after this passage</button>` : `<button class="stu-btn stu-rec" data-p="v:chapter" ${dis}>🗣 Voice this chapter</button>`}<span class="small muted">≈ ${voiceChapterCost().toLocaleString()} credits${sub && sub.limit ? " · " + (sub.limit - sub.used).toLocaleString() + " left this month" : ""}</span></div></div>`;
    return h;
  }
  function voiceAct(x, y) {
    const v = V();
    switch (x) {
      case "gen": return voiceGenerate();
      case "play": return voicePlay(+y);
      case "where": return selectWhereRead();
      case "replace": return voicePlace("replace");
      case "insert": return voicePlace("insert");
      case "chapter": return voiceChapter();
      case "stop": v.stop = true; return;
      case "sayadd": sayList().push({ word: v.text && v.text.split(/\s+/).length <= 3 ? v.text.trim() : "", say: "" }); Store.saveBook(B.book); return renderSide();
      case "saydel": sayList().splice(+y, 1); Store.saveBook(B.book); return renderSide();
    }
  }
  function voiceChange(t) {
    const v = V();
    if (t.dataset.vset) { v[t.dataset.vset] = t.value; if (t.dataset.vset === "text") { v.from = v.to = null; } if (t.dataset.vset !== "text") renderSide(); return true; }
    if (t.dataset.vpick != null) { v.pick = +t.dataset.vpick; renderSide(); return true; }
    if (t.dataset.vmap) { v.map[t.dataset.vmap] = t.value; renderSide(); return true; }
    if (t.dataset.vsay) { const [f, k] = t.dataset.vsay.split(":"); const r = sayList()[+k]; if (r) { r[f] = t.value.trim(); Store.saveBook(B.book); } return true; }
    return false;
  }
  // ======================= 📝 My pickup list =======================
  const MYPK_GAP = 1.5;                                                   // silence between pickups in the file
  function myPk() { const me = Store.me() || B.readingAs; B.book.myPk = B.book.myPk || {}; return B.book.myPk[me] || null; }
  function setMyPk(v) { const me = Store.me() || B.readingAs; B.book.myPk = Object.assign({}, B.book.myPk || {}); if (v) B.book.myPk[me] = v; else delete B.book.myPk[me]; Store.saveBook(B.book); }
  const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  function chapNum(title) {
    const t = String(title || "").toLowerCase(), d = t.match(/\b(\d{1,3})\b/); if (d) return +d[1];
    const w = t.match(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]?(one|two|three|four|five|six|seven|eight|nine)?\b|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/);
    if (!w) return null; return w[3] ? NUMW[w[3]] : NUMW[w[1]] + (w[2] ? NUMW[w[2]] : 0);
  }
  // one line of the editor's list → { chapter, n, time, t, character, text, note }
  function parsePkLine(line) {
    const cols = line.split("\t").map(x => x.trim()), raw = line.trim(); if (!raw) return null;
    const ch = raw.match(/\bch(?:apter|\.)?\s*\.?\s*(\d{1,3})/i), tm = raw.match(/\b(\d{1,2}):(\d{2}):(\d{2})\b|\b(\d{1,3}):(\d{2})\b/);
    const t = tm ? (tm[1] != null ? +tm[1] * 3600 + +tm[2] * 60 + +tm[3] : +tm[4] * 60 + +tm[5]) : null;
    const q = raw.match(/["“”]([^"“”]+)["“”]/);
    let text = q ? q[1].trim() : "", note = q ? raw.slice(raw.indexOf(q[0]) + q[0].length).trim().replace(/^[(\[]|[)\]]$/g, "").trim() : "";
    const ti = tm ? cols.findIndex(c => c.includes(tm[0])) : -1, character = ti >= 0 && cols[ti + 1] && !/["“]/.test(cols[ti + 1]) ? cols[ti + 1] : "";
    if (!text) { const rest = cols.filter((c, i) => i > ti + 2 && c); text = (rest.pop() || (cols.length > 1 ? cols[cols.length - 1] : raw)).replace(/^["“]|["”]$/g, ""); }
    return { chapter: ch ? "Ch " + ch[1] : "", n: ch ? +ch[1] : null, time: tm ? tm[0] : "", t, character, text, note };
  }
  // the chapter it names: the one whose title carries that number, or that many chapters in
  function pkChapterFor(n) {
    const inc = B.book.chapters.filter(c => c.included); if (n == null) return null;
    return inc.find(c => chapNum(c.title) === n) || inc[n - 1] || null;
  }
  // every place the words are said in that chapter; the one nearest the timecode (at your pace) comes first
  function pkFind(chap, text, t) {
    const toks = Prep.tokens(chap), nt = toks.map(z => LRProof.norm(z.w)), want = LRProof.split(text);
    if (!want.length) return [];
    const L = want.length, need = L <= 3 ? L : Math.ceil(L * 0.7), hits = [];
    for (let i = 0; i + L <= nt.length; i++) { let eq = 0; for (let k = 0; k < L; k++) if (nt[i + k] === want[k]) eq++; if (eq >= need) hits.push({ i, to: i + L - 1, score: eq }); }
    const best = []; for (const h of hits) { const near = best.find(b => Math.abs(b.i - h.i) < L); if (!near) best.push(h); else if (h.score > near.score) Object.assign(near, h); }
    const wps = (window.LRPace ? LRPace.wpfh() : 9300) / 3600, est = t != null ? t * wps : null;
    return best.sort((a, b) => b.score - a.score || (est != null ? Math.abs(a.i - est) - Math.abs(b.i - est) : a.i - b.i)).map(h => ({ from: h.i, to: h.to }));
  }
  function pkReadList(text) {
    const rows = String(text || "").split(/\r?\n/).map(parsePkLine).filter(Boolean).filter(r => r.text);
    const items = rows.map(r => { const chap = pkChapterFor(r.n), cands = chap ? pkFind(chap, r.text, r.t) : [];
      return Object.assign(r, { id: Prep.uid(), chapterId: chap ? chap.id : null, chapterTitle: chap ? chap.title : "", cands, k: 0 }); });
    // keep the list's own order: chapter, then time
    items.sort((a, b) => (a.n == null ? 1e9 : a.n) - (b.n == null ? 1e9 : b.n) || (a.t || 0) - (b.t || 0));
    return items;
  }
  // ---- a character script (someone's whole part, say, when you take it over): every line, in script order, as pickups ----
  const titleCase = w => String(w || "").toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase());
  function pkFromScript(sc) {
    const inc = B.book.chapters.filter(c => c.included !== false), from = new Map(), items = [];
    const chFor = ch => { const k = LRCues.key(ch); return inc.find(c => LRCues.key(c.title) === k) || inc.find(c => LRCues.key(c.title).startsWith(k + " ")) || pkChapterFor(chapNum(ch)); };
    for (const l of LRCues.tidyLines(sc.lines)) {
      if (!String(l.text || "").trim()) continue;
      const chap = chFor(l.ch); let cands = [];
      if (chap) { const p = LRCues.place(Prep.tokens(chap), l.text, from.get(chap.id) || 0); if (p) { cands = [{ from: p.a, to: p.b }]; from.set(chap.id, p.b + 1); } else cands = pkFind(chap, l.text, null); }
      items.push({ id: Prep.uid(), chapter: l.ch || "", n: chapNum(l.ch), time: "", t: null, character: l.whoName || titleCase(l.who) || sc.char || "", text: l.text,
        note: [l.tone, l.fx ? "FX: " + l.fx : ""].filter(Boolean).join(" · "), chapterId: chap ? chap.id : null, chapterTitle: chap ? chap.title : "", cands, k: 0 });
    }
    return items;
  }
  function pkScriptButtons(add) {
    const scs = (B.book.cues && B.book.cues.scripts) || [];
    return `<div class="fx-chips" style="margin-top:6px"><span class="small muted">or ${add ? "add" : "take"} every line of a character script:</span>${scs.map(sc => `<button class="stu-btn" data-p="mypk:sc:${sc.id}${add ? ":add" : ""}" title="${esc(sc.file || "")}">🎭 ${esc(sc.char || "Script")} (${(sc.lines || []).length})</button>`).join("")}<button class="stu-btn" data-p="mypk:scfile${add ? "::add" : ""}" title="A character script (.docx): chapter headings, then NAME, (tone) and the line">📄 From a character script…</button></div>`;
  }
  async function pkLoadScript(sc, add) {
    const items = pkFromScript(sc); if (!items.length) { toast("No lines in that script."); return; }
    const L = myPk(), char = titleCase(sc.char) || items[0].character;
    const list = add && L ? Object.assign(L, { items: L.items.concat(items) }) : { made: new Date().toISOString(), items, char };
    setMyPk(list); Store.lsSet("lr-mypk-open-" + B.book.id, "1"); renderSide(); const miss = items.filter(z => !z.cands.length).length;
    notice("📝 " + char + ": " + items.length + " line" + (items.length === 1 ? "" : "s") + ", in script order." + (miss ? " " + miss + " not found in the text: you'll read those from the script's words." : " All found in the text.") + " Each records with its scene and tone; Save makes one file.");
  }
  function pkSpan(it) { const c = it.cands[it.k]; if (!c) return null; const chap = B.book.chapters.find(z => z.id === it.chapterId); return chap ? { chap, toks: Prep.tokens(chap), from: c.from, to: c.to } : null; }
  function pkText(it) { const sp = pkSpan(it); return sp ? sp.toks.slice(sp.from, sp.to + 1).map(z => z.w).join(" ") : it.text; }
  function pkCtx(it) { const sp = pkSpan(it); return sp ? sp.toks.slice(Math.max(0, sp.from - 24), sp.from).map(z => z.w).join(" ") : ""; }
  async function pkDir(create) { const b = await Store.studio.getDirectoryHandle(B.book.folder, { create: true }); return b.getDirectoryHandle("my-pickups", { create }); }
  const pkFxKey = it => "lr-mypk-fx-" + B.book.id + "-" + (it.character || "").toLowerCase();

  // ---- the scene and the character, so a pickup isn't a line out of nowhere ----
  // which card a pickup is: the one you picked for it, the one you picked for that label before, else by name or other names
  // (each part of a label like "Misc Female/Sasha"). Nothing found: you pick, and it's remembered for that label.
  const pkCharKey = label => "lr-mypk-char-" + slug(seriesOf(B.book)) + "-" + slug(label);
  function pkCharFor(it) {
    const list = (B.chars && B.chars.list) || []; if (!list.length) return null;
    if (it.charId) { const c = list.find(z => z.id === it.charId); if (c) return c; }
    const lab = (it.character || "").trim(); if (!lab) return null;
    const rem = Store.lsGet(pkCharKey(lab)); if (rem) { const c = list.find(z => z.id === rem); if (c) return c; }
    for (const part of [lab, ...lab.split(/\s*[\/,&|;]\s*|\s+-\s+|\s*\(\s*|\s*\)\s*/)]) { const c = part && charFind(part.trim()); if (c) return c; }
    return null;
  }
  // a couple of paragraphs before the line, its own paragraph with the line marked, and the paragraph after
  function pkScene(it) {
    const sp = pkSpan(it); if (!sp) return null;
    const { toks, from, to } = sp, p0 = toks[from].p, p1 = toks[to].p;
    let a = from; while (a > 0 && toks[a - 1].p >= p0 - 2 && from - a < 220) a--;
    let b = to; while (b < toks.length - 1 && toks[b + 1].p <= p1 + 1 && b - to < 140) b++;
    let h = "<p>", lastP = toks[a].p;
    for (let i = a; i <= b; i++) { const t = toks[i]; if (t.p !== lastP) { h += "</p><p>"; lastP = t.p; } h += (i >= from && i <= to ? `<b class="pk-here">${esc(t.w)}</b>` : esc(t.w)) + " "; }
    return h + "</p>";
  }
  let pkAud = null, pkCtxPlay = null;
  function pkQuiet() { if (pkAud) { try { pkAud.pause(); URL.revokeObjectURL(pkAud.src); } catch (e) {} pkAud = null; } if (pkCtxPlay) { pkCtxPlay.close().catch(() => {}); pkCtxPlay = null; } }
  async function pkPlaySample(c, smId) {
    pkQuiet(); const sm = (c.samples || []).find(z => z.id === smId); if (!sm) return;
    try { const d = await charDir(), f = await (await d.getFileHandle(sm.file)).getFile(), au = new Audio(URL.createObjectURL(f)); pkAud = au; au.onended = () => { if (pkAud === au) pkQuiet(); }; await au.play(); }
    catch (e) { pkQuiet(); toast("That sample's file is missing."); }
  }
  // the chapter as you read it, the few seconds before the line (only where that chapter has your audio with word timing)
  function pkBeforeAt(it) {
    const sp = pkSpan(it); if (!sp) return null; const me = Store.me() || B.readingAs;
    const au = sp.chap.id === B.chap.id ? B.audio : sp.chap.audio && sp.chap.audio[me]; if (!au || !(au.anchors || []).length || !T().hasAudio(au)) return null;
    const t = T().timeOfWord(au, sp.from); return t == null ? null : { au, t, chap: sp.chap };
  }
  async function pkHearBefore(it) {
    pkQuiet(); const at = pkBeforeAt(it); if (!at) return;
    try {
      const from = Math.max(0, at.t - 6), dur = at.t + 0.6 - from;
      const x = at.chap.id === B.chap.id ? await (await mix())(from, dur) : await LRAudio.renderRange(await Store.chapterAudioDir(B.book, at.chap), at.au.tracks.flatMap(tr => tr.clips.filter(c => !c.line)), from, dur);
      const ctx = new AudioContext({ sampleRate: LRAudio.RATE }), buf = ctx.createBuffer(1, x.length, LRAudio.RATE); buf.copyToChannel(x, 0); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); pkCtxPlay = ctx;
      s.onended = () => { if (pkCtxPlay === ctx) pkQuiet(); };
    } catch (e) { pkQuiet(); toast("Couldn't play the chapter around it: " + e.message); }
  }
  function pkCharHtml(it) {
    const list = (B.chars && B.chars.list) || [], c = pkCharFor(it), lab = it.character || "", before = pkBeforeAt(it);
    const pick = list.length ? `<select data-pkx="char" title="Which character card this pickup is (remembered for “${esc(lab || "this line")}”)"><option value="">${c ? "Not " + esc(c.name) + "? Pick…" : "Pick the character…"}</option>${list.map(z => `<option value="${esc(z.id)}" ${c && z.id === c.id ? "selected" : ""}>${esc(z.name)}</option>`).join("")}</select>` : "";
    const hear = before ? `<button class="btn small" data-pkx="before" title="The few seconds of the chapter before this line, as you read it">▶ The scene before it</button>` : "";
    if (!c) return `<div class="pk-char none"><div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><span class="muted small">${list.length ? (lab ? "No card matches “" + esc(lab) + "”." : "Which character is this?") : "No character cards for " + esc(seriesOf(B.book)) + " yet (🎭 Characters, beside the text). Add samples there and they'll play here."}</span>${pick}${hear}</div></div>`;
    return `<div class="pk-char"><div class="row" style="gap:8px;align-items:baseline;flex-wrap:wrap"><b>🎭 ${esc(c.name)}</b>${(c.aka || []).length ? `<span class="small muted">${esc(c.aka.join(", "))}</span>` : ""}<div class="spacer"></div>${pick}</div>
      ${c.desc ? `<div class="small">${esc(c.desc)}</div>` : ""}${c.notes ? `<div class="small muted">${esc(c.notes)}</div>` : ""}
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${(c.samples || []).map(sm => `<button class="btn small" data-pkx="sample" data-v="${esc(sm.id)}">▶ ${esc(sm.label || "Sample")}${sm.dur ? " · " + sm.dur.toFixed(1) + " s" : ""}</button>`).join("") || `<span class="small muted">No samples on this card yet.</span>`}${hear}</div></div>`;
  }
  async function myPkGoTo(k) {
    const it = ((myPk() || {}).items || [])[k]; const sp = it && pkSpan(it); if (!sp) { toast("That line wasn't found in the text."); return; }
    await goHit(chIndex(sp.chap.id), sp.from);
    const ms = $("#ms"); if (ms) for (let i = sp.from; i <= sp.to; i++) { const e = ms.querySelector('.w[data-i="' + i + '"]'); if (e) { e.classList.add("pk-flash"); setTimeout(() => e.classList.remove("pk-flash"), 4000); if (i === sp.from) e.scrollIntoView({ block: "center", behavior: "smooth" }); } }
  }

  async function recordMyPk(k) {
    const L = myPk(); if (!L || !L.items[k] || B.rec) return;
    const it = L.items[k], n = L.items.length;
    await charLoad(); if (!B || B.rec) return;
    const cards = (B.chars.list || []).filter(c => c.fx).map(c => ({ id: "c:" + c.id, label: "🎭 " + c.name, fx: c.fx }));
    const card = pkCharFor(it), cardVoice = card && card.fx ? "c:" + card.id : null;
    pickupRecorder({ id: it.id, text: pkText(it), ctx: pkCtx(it), chapter: (it.chapterTitle || it.chapter) + (it.time ? " · " + it.time : ""), note: it.note, asker: L.char ? "the script" : "your editor" },
      { title: "📝 Pickup " + (k + 1) + " of " + n + (it.character ? " · " + it.character : ""), sendLabel: L.items.some((z, j) => j > k && !z.take) ? "✓ Keep it, next" : "✓ Keep it",
        scene: pkScene(it), extra: () => pkCharHtml(it), voices: cards, onQuiet: pkQuiet,
        onAction: (name, v, api) => {
          if (name === "sample") { const c = pkCharFor(it); if (c) pkPlaySample(c, v); return; }
          if (name === "before") return pkHearBefore(it);
          if (name === "char") { if (!v) return; it.charId = v; if (it.character) Store.lsSet(pkCharKey(it.character), v); setMyPk(L); const c = pkCharFor(it); if (c && c.fx) api.setVoice("c:" + c.id); api.redraw(); renderSide(); }
        },
        voice: it.fx != null && it.fx !== "" ? it.fx : cardVoice || Store.lsGet(pkFxKey(it)),
        onSave: async (y, voice) => { if (!(await ensureStudio())) throw new Error("No Studio folder."); const d = await pkDir(true), name = it.id + ".wav", w = await LRAudio.WavWriter.create(d, name, LRAudio.RATE); w.push(y); await w.close();
          it.take = { file: name, dur: +(y.length / LRAudio.RATE).toFixed(2), made: new Date().toISOString() }; it.fx = voice; Store.lsSet(pkFxKey(it), voice || ""); setMyPk(L); },
        after: () => { renderSide(); const nx = L.items.findIndex((z, j) => j > k && !z.take); if (nx >= 0) setTimeout(() => recordMyPk(nx), 250); else notice("📝 All " + n + " pickups recorded. Save the pickups file when you're ready."); } });
  }
  async function playMyPk(k) {
    const it = (myPk() || {}).items[k]; if (!it || !it.take) return;
    try { const d = await pkDir(false), x = await LRAudio.renderRange(d, [{ file: it.take.file, off: 0, dur: it.take.dur, at: 0 }], 0, it.take.dur); stopLine();
      const ctx = new AudioContext({ sampleRate: LRAudio.RATE }), buf = ctx.createBuffer(1, x.length, LRAudio.RATE); buf.copyToChannel(x, 0); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); B.coPlay = ctx;
      s.onended = () => { if (B && B.coPlay === ctx) stopLine(); }; } catch (e) { toast("Couldn't play it: " + e.message); }
  }
  const pkClock = s => { const t = Math.max(0, s); return Math.floor(t / 3600) + ":" + String(Math.floor(t / 60) % 60).padStart(2, "0") + ":" + (t % 60).toFixed(1).padStart(4, "0"); };
  const pkNameKey = () => { const ch = (myPk() || {}).char; return "lr-mypk-name-" + B.book.id + (ch ? "-" + slug(ch) : ""); };
  function pkDefaultName() {
    const ab = (B.book.title || "Book").split(/\s+/).filter(Boolean).map(w => /^\d+$/.test(w) ? w : w[0].toUpperCase()).join("");
    const ch = (myPk() || {}).char, who = Store.me() || B.readingAs;
    return Store.lsGet(pkNameKey()) || ab + "_" + (ch ? ch.replace(/[^\p{L}\p{N}]+/gu, "") : "Pickups") + "_" + who + "_" + Prep.ymd(new Date());
  }
  // all the pickups in one file, in list order, with silence between; and where each one starts
  async function buildMyPkFile() {
    const L = myPk(), R = LRAudio.RATE, d = await pkDir(false), done = L.items.filter(z => z.take);
    const parts = [], starts = []; let at = 0;
    for (const it of done) { const x = await LRAudio.renderRange(d, [{ file: it.take.file, off: 0, dur: it.take.dur, at: 0 }], 0, it.take.dur); if (parts.length) at += MYPK_GAP; starts.push(at); parts.push({ x, at }); at += x.length / R; }
    const y = new Float32Array(Math.ceil(at * R)); for (const p of parts) y.set(p.x, Math.round(p.at * R));
    return { y, done, starts };
  }
  function myPkRows(done, starts) { return done.map((it, k) => [k + 1, it.chapterTitle || it.chapter, it.time, it.character, pkText(it), pkClock(starts[k])]); }
  async function saveMyPkFile() {
    const L = myPk(); if (!L || !L.items.some(z => z.take)) return;
    const nameIn = document.querySelector("#mypk-name"), base = ((nameIn && nameIn.value.trim()) || pkDefaultName()).replace(/[\\/:*?"<>|]+/g, "").replace(/\.wav$/i, "");
    Store.lsSet(pkNameKey(), base);
    const { y, done, starts } = await buildMyPkFile(), blob = LRBench.wav({ ch: [y], rate: LRAudio.RATE, bits: 24 }), name = base + ".wav";
    let where = "downloaded";
    // the picker opens at each person's own last folder (its id is per person)
    if (window.showDirectoryPicker && !Store.testMode) {
      try { const dir = await window.showDirectoryPicker({ id: ("lr-mypk-" + slug(Store.me() || B.readingAs)).slice(0, 32), mode: "readwrite" }); const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(blob); await w.close(); where = "saved to " + dir.name; }
      catch (e) { if (e.name === "AbortError") return; where = null; }
    } else where = null;
    if (!where) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); where = "downloaded"; }
    L.sent = new Date().toISOString(); L.file = name; L.starts = Object.fromEntries(done.map((it, k) => [it.id, starts[k]])); setMyPk(L); renderSide();
    notice("📝 " + name + ": " + done.length + " pickup" + (done.length === 1 ? "" : "s") + ", " + where + ". 📋 Copy the list for the sheet next.");
    return { name, blob, starts };
  }
  async function copyMyPkList() {
    const L = myPk(); if (!L) return; const done = L.items.filter(z => z.take);
    const starts = done.map((it, k) => (L.starts && L.starts[it.id] != null) ? L.starts[it.id] : null);
    const rows = done.map((it, k) => [k + 1, it.chapterTitle || it.chapter, it.time, it.character, pkText(it), starts[k] != null ? pkClock(starts[k]) : ""]);
    const head = (document.querySelector("#mypk-head") || {}).checked ? [["#", "Chapter", "Time", "Character", "Line", "In " + (L.file || "the pickups file")]] : [];
    const t = head.concat(rows).map(r => r.map(v => String(v == null ? "" : v).replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n");
    try { await navigator.clipboard.writeText(t); } catch (e) { const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    notice("📋 " + rows.length + " row" + (rows.length === 1 ? "" : "s") + " copied: click the first empty row of your sheet and paste."); return t;
  }

  function myPkHtml() {
    const L = myPk();
    if (L && !(B.chars && B.chars.loaded) && !B.pkCharsAsked) { B.pkCharsAsked = 1; Store.studioStatus().then(st => st === "ready" && charLoad()).then(() => B && B.side === "tools" && renderSide()).catch(() => {}); }
    // folds away: most pickups go between you two in the Lamp Room; this is for a list someone sends you
    const fk = "lr-mypk-open-" + B.book.id, fo = Store.lsGet(fk), open = fo != null ? fo === "1" : !!(L && L.items.length);
    const n0 = L ? L.items.length : 0, r0 = L ? L.items.filter(z => z.take).length : 0;
    const head = `<b class="lnk" data-p="mypk:fold" title="${open ? "Fold it away" : "Paste a pickup list someone sent you"}">${open ? "▾" : "▸"} 📝 My pickup list</b>${L ? ` <span class="small muted">${r0} of ${n0} recorded</span>` : ` <span class="small muted">for a list someone sends you</span>`}`;
    if (!open) return `<div class="bd-sec">${head}</div>`;
    if (!L) return `<div class="bd-sec">${head}<div class="stu-note">Paste the list your editor sent (straight from the sheet is fine: chapter, time, character, "the line"). Each line is found in the manuscript, you record them one after another, and they go back as one file, in order. Your chapters aren't touched.</div>
      <textarea class="stu-in" id="mypk-paste" rows="5" style="width:100%;margin-top:6px" placeholder="Ch. 08 → 0:16:22 → Misc. Female → &quot;That isn't fair&quot;"></textarea>
      <div class="fx-chips" style="margin-top:6px"><button class="stu-btn stu-rec" data-p="mypk:read">Read the list</button></div>${pkScriptButtons(false)}</div>`;
    const n = L.items.length, rec = L.items.filter(z => z.take).length, dis = B.rec ? "disabled" : "";
    return `<div class="bd-sec">${head}
      <div class="fx-chips" style="margin-top:6px">${rec < n ? `<button class="stu-btn stu-rec" data-p="mypk:go" ${dis}>● Record ${rec ? "the rest" : "them"} in order</button>` : ""}</div>
      <div class="mypk-list">${L.items.map((it, k) => { const found = it.cands.length, txt = pkText(it);
        return `<div class="co-line ${it.take ? "placed" : found ? "" : "slot"}"><span class="n">${it.take ? "✓" : found ? k + 1 : "?"}</span><span><b>${esc(it.chapterTitle || it.chapter || "No chapter")}</b>${it.time ? " · " + esc(it.time) : ""}${it.character ? " · " + esc(it.character) : ""}${(() => { const c = pkCharFor(it); return c && slug(c.name) !== slug(it.character || "") ? ` <span class="small muted">(🎭 ${esc(c.name)})</span>` : ""; })()}<br>${esc(qt(short(txt, 16)))}
          ${!found ? `<br><i class="warn-t">Not found in ${it.chapterTitle ? "that chapter" : "the book"}: you'll read it from the list.</i>` : found > 1 ? `<br><i class="small muted">${found} places say this: using ${it.k + 1} of ${found}${it.k === 0 ? " (nearest the time)" : ""}</i>` : ""}${it.note ? `<br><i class="small muted">${esc(it.note)}</i>` : ""}</span>
          <span class="fx-chips">${found ? `<button class="stu-btn" data-p="mypk:goto:${k}" title="Open it in the text">📖</button>` : ""}${found > 1 ? `<button class="stu-btn" data-p="mypk:alt:${k}" title="Another place in the chapter that says this">↻</button>` : ""}<button class="stu-btn ${it.take ? "" : "stu-rec"}" data-p="mypk:rec:${k}" ${dis}>${it.take ? "Redo" : "●"}</button>${it.take ? `<button class="stu-btn" data-p="mypk:play:${k}">▶ ${it.take.dur.toFixed(1)} s</button>` : ""}<button class="stu-btn quiet" data-p="mypk:del:${k}" title="Take it off the list">✕</button></span></div>`; }).join("")}</div>
      ${rec ? `<div class="mypk-out"><label class="small">File name<input class="stu-in" id="mypk-name" value="${esc((L.file || "").replace(/\.wav$/, "") || pkDefaultName())}"></label>
        <div class="fx-chips" style="margin-top:6px"><button class="stu-btn stu-rec" data-p="mypk:save" ${dis}>💾 Save the pickups file${rec < n ? " (" + rec + " of " + n + ")" : ""}</button><button class="stu-btn" data-p="mypk:copy">📋 Copy the list for the sheet</button><label class="small"><input type="checkbox" id="mypk-head"> header row</label></div>
        <div class="stu-note">One WAV, the pickups in this order with ${MYPK_GAP} s of silence between. The list gives each one's chapter, time, character, line and where it starts in the file.${L.sent ? " Last saved " + new Date(L.sent).toLocaleString() + "." : ""}</div></div>` : ""}
      <details class="small" style="margin-top:6px"><summary>Add more, or start over</summary><textarea class="stu-in" id="mypk-paste" rows="3" style="width:100%;margin-top:4px" placeholder="Paste more lines to add"></textarea>
        <div class="fx-chips" style="margin-top:4px"><button class="stu-btn" data-p="mypk:add">Add them</button><div class="spacer"></div><button class="stu-btn quiet" data-p="mypk:clear">Clear the list</button></div>${pkScriptButtons(true)}</details></div>`;
  }
  async function myPkAct(x, y, z0) {
    const L = myPk();
    switch (x) {
      case "read": case "add": {
        const t = (document.querySelector("#mypk-paste") || {}).value || ""; const items = pkReadList(t);
        if (!items.length) return toast("No lines there: paste the rows from the sheet (each with the line in quotes).");
        const list = x === "add" && L ? Object.assign(L, { items: L.items.concat(items) }) : { made: new Date().toISOString(), items };
        setMyPk(list); renderSide(); const miss = items.filter(z => !z.cands.length).length;
        return notice("📝 " + items.length + " pickup" + (items.length === 1 ? "" : "s") + " read." + (miss ? " " + miss + " not found in the text: you'll read those from the list." : " All found in the text."));
      }
      case "go": { const k = L.items.findIndex(z => !z.take); return recordMyPk(k); }
      case "rec": return recordMyPk(+y);
      case "goto": return myPkGoTo(+y);
      case "sc": { const sc = ((B.book.cues && B.book.cues.scripts) || []).find(z => z.id === y); if (!sc) return; if (L && L.items.length && z0 !== "add" && !confirm("Replace your pickup list with " + sc.char + "'s lines?" + (L.items.some(z => z.take) ? " Its recordings go too (save the pickups file first if you need it)." : ""))) return; if (L && z0 !== "add") for (const it of L.items) if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} } return pkLoadScript(sc, z0 === "add"); }
      case "scfile": {
        const f = await new Promise(res => { const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".docx"; inp.onchange = () => res(inp.files[0]); inp.click(); }); if (!f) return;
        let sc; try { sc = LRCues.parse(await window.readDocx(await f.arrayBuffer(), {}), f.name); } catch (e) { return toast("Couldn't read that file: " + e.message); }
        if (!sc.lines.length) return toast("No lines found. A character script has a chapter heading, then NAME, (tone) and the line.");
        if (L && L.items.length && z0 !== "add" && !confirm("Replace your pickup list with " + sc.char + "'s lines?" + (L.items.some(z => z.take) ? " Its recordings go too (save the pickups file first if you need it)." : ""))) return;
        if (L && z0 !== "add") for (const it of L.items) if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} }
        return pkLoadScript(sc, z0 === "add");
      }
      case "fold": { const fk = "lr-mypk-open-" + B.book.id, fo = Store.lsGet(fk), open = fo != null ? fo === "1" : !!(L && L.items.length); Store.lsSet(fk, open ? "0" : "1"); return renderSide(); }
      case "play": return playMyPk(+y);
      case "alt": { const it = L.items[+y]; it.k = (it.k + 1) % it.cands.length; setMyPk(L); return renderSide(); }
      case "del": { const it = L.items[+y]; if (it.take && !confirm("Take “" + short(pkText(it), 8) + "” off the list? Its recording goes too.")) return; L.items.splice(+y, 1); if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} } setMyPk(L); return renderSide(); }
      case "clear": { if (!confirm("Clear your pickup list? " + (L.items.some(z => z.take) ? "Its recordings go too (save the pickups file first if you need it)." : ""))) return;
        for (const it of L.items) if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} } setMyPk(null); return renderSide(); }
      case "save": return saveMyPkFile().catch(e => toast("Couldn't save it: " + e.message));
      case "copy": return copyMyPkList();
    }
  }
  // ======================= outside cast & pickups =======================
  // other readers' runs in any chapter (the same rule theirRuns uses for the open one)
  function runsIn(chap) {
    if (chap === B.chap) return allRuns();
    const toks = Prep.tokens(chap), out = []; let cur = null;
    toks.forEach((t, i) => { const r = isMine(t, chap) ? null : Prep.readerOf(t.part, chap, B.book);
      if (r && cur && cur.r === r && cur.to === i - 1) cur.to = i; else if (r) { cur = { r, from: i, to: i }; out.push(cur); } else cur = null; });
    out.forEach(x => { x.text = toks.slice(x.from, x.to + 1).map(t => t.w).join(" "); x.words = x.to - x.from + 1; });
    return out;
  }
  // any audio file Chrome can read (WAV, MP3, M4A, AIFF, FLAC…) → mono at the studio rate
  async function decodeFile(file) {
    const ab = await new OfflineAudioContext(1, 1, LRAudio.RATE).decodeAudioData(await file.arrayBuffer());
    const n = ab.length, ch = ab.numberOfChannels, x = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / ch; }
    return x;
  }
  // 10 ms loudness frames over a whole buffer
  function envOf(x) {
    const hop = Math.round(LRAudio.RATE * 0.01), n = Math.floor(x.length / hop), env = new Float32Array(n), pk = new Float32Array(n);
    for (let k = 0; k < n; k++) { let s = 0, p = 0; for (let j = k * hop, e = j + hop; j < e; j++) { const v = x[j]; s += v * v; const a = v < 0 ? -v : v; if (a > p) p = a; } env[k] = Math.sqrt(s / hop); pk[k] = p; }
    const sorted = Array.from(env).filter(v => v > 1e-6).sort((a, b) => a - b), floor = sorted.length ? sorted[Math.floor(sorted.length * 0.1)] : 1e-4;
    let top = 0; for (let k = 0; k < n; k++) if (env[k] > top) top = env[k];
    // very clean audio (digital silence between lines) puts the floor at the voice itself: cap the threshold under the loudest speech
    return { env, pk, n, thr: Math.max(Math.min(floor * 3.5, top * 0.3), 0.0035) };
  }
  // Cut a cast member's file into lines. A click or clap between lines is the cleanest marker; with none, the pauses decide
  // (and if there are more stretches of speech than lines, the shortest pauses are joined until the count fits).
  function cutTakes(x, want) {
    const E = envOf(x), { env, pk, n, thr } = E, q = k => k < 0 || k >= n || env[k] < thr;
    // clicks: a burst of at most 0.1 s, sharp, with at least 0.25 s of quiet either side
    const clicks = [];
    for (let k = 1; k < n; k++) {
      if (env[k] < thr || !q(k - 1) || pk[k] < Math.max(0.05, thr * 12)) continue;
      let e = k; while (e < n && env[e] >= thr) e++;
      if (e - k > 10) { k = e; continue; }
      let ok = true; for (let j = 1; j <= 25 && ok; j++) ok = q(k - j - 1) && q(e + j - 1);
      if (ok) clicks.push([k, e]); k = e;
    }
    const isClick = k => clicks.some(([a, b]) => k >= a && k < b);
    // stretches of speech (gaps under 0.35 s don't split)
    const st = []; let a = -1, lastLoud = -1;
    for (let k = 0; k < n; k++) {
      const loud = env[k] >= thr && !isClick(k);
      if (loud) { if (a < 0) a = k; else if (k - lastLoud > 35) { st.push([a, lastLoud + 1]); a = k; } lastLoud = k; }
    }
    if (a >= 0) st.push([a, lastLoud + 1]);
    const speech = st;                                                    // every sound is kept, however short (a stray blip joins its neighbours)
    let groups, mode;
    if (clicks.length) {
      mode = "clicks"; groups = [];
      const bounds = clicks.map(c => c[0]).concat([n + 1]); let gi = 0, cur = [];
      for (const s of speech) { while (s[0] >= bounds[gi]) { if (cur.length) groups.push(cur); cur = []; gi++; } cur.push(s); }
      if (cur.length) groups.push(cur);
    } else {
      mode = "pauses";
      groups = []; for (const s of speech) { const g = groups[groups.length - 1]; if (g && s[0] - g[g.length - 1][1] < 70) g.push(s); else groups.push([s]); }
      while (want && groups.length > want) {           // join across the shortest pause
        let bi = 0, bg = Infinity; for (let i = 0; i < groups.length - 1; i++) { const gap = groups[i + 1][0][0] - groups[i][groups[i].length - 1][1]; if (gap < bg) { bg = gap; bi = i; } }
        groups.splice(bi, 2, groups[bi].concat(groups[bi + 1]));
      }
    }
    const segs = groups.map(g => {
      let parts = g, check = "";
      if (mode === "clicks") {                          // a re-read inside one click-section: all of it stays in the take, flagged to trim
        const reads = [[g[0]]]; for (let i = 1; i < g.length; i++) { if (g[i][0] - g[i - 1][1] >= 150) reads.push([]); reads[reads.length - 1].push(g[i]); }
        if (reads.length > 1) check = reads.length + " reads in this take: listen and trim";
      }
      return { a: parts[0][0] * 0.01, b: parts[parts.length - 1][1] * 0.01, check };
    });
    const L = x.length / LRAudio.RATE;
    segs.forEach((s, i) => { const lo = i ? segs[i - 1].b : 0, hi = i < segs.length - 1 ? segs[i + 1].a : L;
      let a2 = Math.max(lo, s.a - 0.12), b2 = Math.min(hi, s.b + 0.25);
      for (const [c0, c1] of clicks) { const ct0 = c0 * 0.01, ct1 = c1 * 0.01 + 0.05; if (ct1 <= s.a && ct1 > a2) a2 = ct1; if (ct0 >= s.b && ct0 < b2) b2 = ct0; }
      s.a = a2; s.b = b2; });
    if (want && segs.length !== want) segs.forEach(s => { if (!s.check) s.check = "count off"; });
    return { segs, mode, clicks: clicks.length };
  }
  async function writeSeg(d, name, x, a, b) {
    const R = LRAudio.RATE, seg = x.slice(Math.round(a * R), Math.round(b * R)), fade = Math.min(seg.length >> 1, Math.round(R * 0.012));
    for (let k = 0; k < fade; k++) { seg[k] *= k / fade; seg[seg.length - 1 - k] *= k / fade; }
    const w = await LRAudio.WavWriter.create(d, name, R); w.push(seg); await w.close();
    return seg.length / R;
  }
  function pickAudioFile() {
    return new Promise(res => {
      let inp = document.getElementById("lr-audio-in"); if (inp) inp.remove();
      inp = document.createElement("input"); inp.type = "file"; inp.id = "lr-audio-in"; inp.accept = "audio/*,.wav,.mp3,.m4a,.aif,.aiff,.flac,.ogg"; inp.style.display = "none";
      inp.onchange = () => res(inp.files[0] || null); document.body.appendChild(inp); inp.click();
    });
  }
  const spillOn = () => (Store.settings.duet || {}).spill === true;
  // a recording from outside the Lamp Room → that reader's lines, in this chapter (and on into the next ones if it runs on)
  async function castDrop(r, file, spill, o) {
    if (B.rec || B.busy || !file) return;
    if (!(await ensureStudio())) return;
    o = o || {}; if (spill == null) spill = o.quiet ? false : spillOn();
    // they've sent their takes from the Lamp Room (cut at their ✂ marks): a file can't see those marks, so ask first
    try { const dd = await Store.duetDir(B.book, B.chap, r, false), pk = dd && await readPack(dd); if (pk && !o.quiet && !confirm(nm(r) + " sent their takes from the Lamp Room, cut at their ✂ marks. A file can't see those marks: its cuts are guessed from claps and pauses.\n\nUse the file anyway?")) return; } catch (e) {}
    // their lines already in the chapter: this file can replace all of them in one go (one Undo puts it back)
    const replaceAll = B.audio.tracks.some(t => t.clips.some(c => c.line && c.line.r === r)) && (o.quiet ? !!o.splice : confirm("Replace all of " + nm(r) + "'s lines in this chapter with this file?\n\nEach of their clips is swapped for the file's cut where it sits; a line the file doesn't have keeps what's there, and pickups stay. Undo puts it all back.\n\nCancel: just bring the file's lines in (the chapter stays as it is)."));
    if (replaceAll) pushUndo();
    B.busy = "cast"; renderSide(); busyNote("Reading " + file.name + "…");
    try {
      const x = await decodeFile(file);
      if (!runsIn(B.chap).some(z => z.r === r)) { toast(r + " has no lines here."); return; }
      busyNote("Finding " + r + "'s takes…");
      // takes in order over the lines: each chapter (the file may run on into the next ones) gets the takes for its lines
      const chs = []; for (let ci = B.ci; ci < B.book.chapters.length; ci++) { const c = B.book.chapters[ci]; if (!c.included) continue; if (ci !== B.ci && !spill) break; const rs = orderRuns(c, r); if (rs.length) chs.push({ ci, c, rs, want: rs.reduce((n, x) => n + x.units, 0) }); }
      const places = chs.reduce((n, z) => n + z.want, 0);
      const marks = await wavMarkers(file), stamp = Date.now().toString(36), made = new Date().toISOString();
      let segs, mode, clicks = 0;
      if (marks.length) { segs = cutAtMarks(x, marks); mode = "markers"; clicks = marks.length; }   // markers saved in the file decide the cuts
      else ({ segs, mode, clicks } = cutTakes(x, places));
      let k = 0, n = 0, miss = 0; const per = [];
      for (let q = 0; q < chs.length; q++) {
        const { ci, c, want } = chs[q], mine = segs.slice(k, q === chs.length - 1 ? segs.length : k + want); k += mine.length;   // what's left over stays with the last chapter
        if (!mine.length) continue;
        const d = await Store.chapterAudioDir(B.book, c), a = c === B.chap ? B.audio : (c.audio = c.audio || {}, c.audio[B.readingAs] = T().normalize(c.audio[B.readingAs])), du = a.duet = a.duet || {};
        busyNote("Cutting " + r + "'s takes… " + c.title);
        const pieces = await writePieces(d, "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-c" + ci, x, mine);
        const old = du[r], rec = await buildLines(r, c, { made, got: made, file: made, src: file.name, pieces, lines: ((old && old.lines) || []).filter(l => l.pk) });
        du[r] = rec; n += rec.lines.length; miss += (rec.missing || []).length; per.push(c.title.replace(/^Chapter\s+/i, "Ch ") + ": " + rec.lines.length);
      }
      Store.saveBook(B.book); B.peaks = B.peaks || {}; loadPeaks();
      const off = segs.length - places, here = duetData()[r], bad = here && (here.lines || []).filter(l => l.check).length;
      notice(`🎧 ${r}: ${segs.length} take${segs.length === 1 ? "" : "s"} cut ${mode === "markers" ? "at your " + clicks + " marker" + (clicks === 1 ? "" : "s") : mode === "clicks" ? "at " + clicks + " click" + (clicks === 1 ? "" : "s") : "at the pauses"} for ${places} place${places === 1 ? "" : "s"}, in order${per.length > 1 ? " (" + per.join(", ") + ")" : ""}.` +
        (off > 0 ? ` ${off} more than the lines (an extra marker or a retake left in).` : off < 0 ? ` ${-off} fewer than the lines (a missed marker or a line not recorded).` : "") +
        (bad ? ` ${bad} line${bad === 1 ? "" : "s"} to look at in Collaborate.` : "") + (miss ? ` ${miss} line${miss === 1 ? "" : "s"} without a take.` : "") + (B.audio.markers.some(m => m.slot) ? " Splice all fills your slots." : ""));
      if (replaceAll) { B.busy = null; await resplice(r, true); }
      return { n, mode, clicks, segs: segs.length, want: places };
    } catch (e) { console.error(e); toast("Couldn't read that file: " + e.message); }
    finally { B.busy = null; busyNote(""); renderSide(); }
  }
  // listen to each stretch and line them up with the script: in order, skipping missed lines, keeping the last of several takes
  // audioOf(i): the audio of stretch i (a file's slice, or a piece of a take being sent)
  async function markMissing(r) {
    const runs = theirRuns().filter(x => x.r === r && ((duetData()[r] || {}).missing || []).includes(x.from) && !lineFor(x));
    if (!runs.length) return;
    const list = pkMine().map(q => Object.assign({}, q)); let n = 0;
    for (const run of runs) { if (list.some(q => q.chapterId === B.chap.id && q.r === run.r && q.w0 === run.from && q.status === "open")) continue;
      list.push({ id: Prep.uid(), to: run.r, r: run.r, chapterId: B.chap.id, chapter: B.chap.title, w0: run.from, w1: run.to, text: run.text, ctx: B.toks.slice(Math.max(0, run.from - 12), run.from).map(t => t.w).join(" "), note: "Missing from your file", made: new Date().toISOString(), status: "open" }); n++; }
    await saveMine(list);
    toast("🔁 " + n + " missing line" + (n === 1 ? "" : "s") + " added to " + r + "'s pickups." + (isNarrator(r) ? "" : " Pickups ▸ Copy the list to send them."));
    renderSide();
  }
  // markers saved inside a WAV (Audition: Include markers and other metadata), in seconds
  async function wavMarkers(file) {
    try {
      const v = new DataView(await file.arrayBuffer()); if (v.getUint32(0, false) !== 0x52494646 || v.getUint32(8, false) !== 0x57415645) return [];
      let sr = 0, out = [], i = 12;
      while (i + 8 <= v.byteLength) {
        const id = String.fromCharCode(v.getUint8(i), v.getUint8(i + 1), v.getUint8(i + 2), v.getUint8(i + 3)), sz = v.getUint32(i + 4, true);
        if (id === "fmt ") sr = v.getUint32(i + 12, true);
        if (id === "cue ") { const n = v.getUint32(i + 8, true); for (let k = 0; k < n; k++) { const o = i + 12 + k * 24; if (o + 24 > v.byteLength) break; const pos = v.getUint32(o + 4, true), so = v.getUint32(o + 20, true); out.push(so || pos); } }
        i += 8 + sz + (sz & 1);
      }
      return sr ? out.map(x => x / sr).sort((a, b) => a - b) : [];
    } catch (e) { return []; }
  }
  // A file with markers (Audition) is cut at the markers and nowhere else: each section is one take, trimmed to its speech.
  // A pause inside a line never splits it, so a line read with a breath in the middle stays whole.
  function cutAtMarks(x, marks) {
    const R = LRAudio.RATE, hop = Math.round(R / 100), n = Math.floor(x.length / hop), env = new Float32Array(n), L = x.length / R;
    for (let k = 0; k < n; k++) { let e = 0; for (let j = k * hop, m = j + hop; j < m; j++) e += x[j] * x[j]; env[k] = Math.sqrt(e / hop); }
    const sorted = Float32Array.from(env).sort(), thr = Math.max(0.0035, Math.min(sorted[Math.floor(n * 0.1)] * 3.5, sorted[Math.floor(n * 0.9)] * 0.3));   // above the room, below the voice
    const bounds = [0].concat(marks.filter(m => m > 0.05 && m < L - 0.05), [L]), segs = [];
    for (let k = 0; k < bounds.length - 1; k++) {
      const lo = bounds[k], hi = bounds[k + 1]; let f = Math.ceil(lo * 100), l = Math.min(n - 1, Math.floor(hi * 100) - 1);
      while (f < l && env[f] < thr) f++; while (l > f && env[l] < thr) l--;
      if (l - f < 15) continue;                                     // nothing said in this section
      segs.push({ a: Math.max(lo, f * 0.01 - 0.12), b: Math.min(hi, (l + 1) * 0.01 + 0.25), check: "" });
    }
    return segs;
  }
  // my own lines, recorded somewhere else: cut at its markers (or clicks, or pauses), laid on my track in order with word timing and ✂ marks, so Send works as usual
  async function importMine(file) {
    if (B.rec || B.busy || !file) return;
    if (!(await ensureStudio())) return;
    const runs = myRuns(); if (!runs.length) { toast("You have no lines in this chapter."); return; }
    if (T().hasAudio(B.audio) && !confirm("This chapter already has audio. Replace it with the lines from " + file.name + "? (Undo brings it back.)")) return;
    B.busy = "import"; renderSide(); busyNote("Reading " + file.name + "…"); pushUndo();
    try {
      const R = LRAudio.RATE, x = await decodeFile(file), marks = await wavMarkers(file), L0 = x.length / R;
      // in order: each line takes as many takes as it has quotes
      const ord = runs.map(x => Object.assign({}, x, { units: unitsOf(B.chap, x) })), places = ord.reduce((n, x) => n + x.units, 0);
      let segs, mode; if (marks.length) { segs = cutAtMarks(x, marks); mode = "markers"; } else ({ segs, mode } = cutTakes(x, places));
      const { take, left } = allocate(ord, segs.map(z => ({ dur: z.b - z.a })), null);
      const d = await Store.chapterAudioDir(B.book, B.chap), stamp = Date.now().toString(36), clips = [], anchors = [], marks2 = [];
      let at = 0.5, last = -1, k = 0;
      for (const run of ord) {
        const ks = take.get(run.from); if (!ks) continue;
        const s = { a: segs[ks[0]].a, b: segs[ks[ks.length - 1]].b }, h0 = Math.min(0.15, s.a), h1 = Math.min(0.15, L0 - s.b);
        busyNote("Placing your lines… " + (++k) + " / " + take.size);
        const piece = x.slice(Math.round((s.a - h0) * R), Math.round((s.b + h1) * R)), name = "imp-" + stamp + "-" + String(k).padStart(3, "0") + ".wav";
        const w = await LRAudio.WavWriter.create(d, name, R); w.push(piece); await w.close();
        const dur = piece.length / R; clips.push({ file: name, off: 0, dur, at });
        anchors.push([at + h0, run.from], [at + dur - h1, run.to + 1]);
        // a ✂ after each of its takes, where it sits on your track, so Send cuts them as you'd have marked them
        for (const kk of ks) marks2.push({ id: Prep.uid(), t: +(at + h0 + (segs[kk].b - s.a) + 0.05).toFixed(3), w: run.to + 1, ctx: "", note: "✂ line ends", cut: true, done: true });
        at += dur + 0.6; last = Math.max(last, run.to + 1);
      }
      B.audio.tracks = [{ clips }]; B.audio.anchors = anchors; B.audio.markers = marks2;
      const missing = ord.filter(x => !take.has(x.from)), extra = left.length;
      if (last > 0) { const p = prog(); advanced(p.readTo || 0, Math.max(p.readTo || 0, last)); p.pos = last; }
      flushSession(); edited(); loadPeaks();
      notice("📥 " + segs.length + " takes for your " + places + " places brought in from " + file.name + (marks.length ? " (" + marks.length + " marker" + (marks.length === 1 ? "" : "s") + " used)" : "") + ", in order." +
        (extra ? " " + extra + " left over at the end (an extra marker or a retake?)." : "") + (missing.length ? " No take for: " + missing.map(t => "“" + short(t.text, 6) + "”").join(", ") + ". Record those here, then send." : " Check it over, then send."));
    } catch (e) { console.error(e); toast("Couldn't bring that file in: " + e.message); }
    finally { B.busy = null; busyNote(""); renderSide(); renderTransport(); }
  }
  async function castDropPick(r) { const f = await pickAudioFile(); if (f) return castDrop(r, f); }
  // ---- 🎧 a cast member's files for every chapter: each file matched to its chapter (by the number in its name, which
  // you can change), cut as the single-chapter 🎧 does, kept with its chapter, and spliced in if you like ----
  function fileChapter(name, chs) {
    const base = name.replace(/\.[^.]+$/, ""), num = c => { const m = /(\d+)/.exec(c.title || ""); return m ? +m[1] : null; };
    const m = /(?:\bch(?:apter)?|\bep(?:isode)?)[\s._-]*0*(\d+)/i.exec(base);
    if (m) { const c = chs.find(z => num(z.c) === +m[1]); if (c) return c.ci; }
    const word = chs.find(z => num(z.c) == null && (z.c.title || "").length > 3 && base.toLowerCase().includes(z.c.title.toLowerCase().replace(/[^a-z ]/g, "").trim()));
    if (word) return word.ci;
    const ns = (base.match(/\d+/g) || []).map(Number).reverse();   // the last number that is a chapter's
    for (const n of ns) { const hit = chs.filter(z => num(z.c) === n); if (hit.length === 1) return hit[0].ci; }
    return null;
  }
  // ✂ every chapter whose takes from someone are fewer than its places: re-cut at the pauses, then a report
  async function recutAll() {
    if (B.rec || B.busy) { toast("Wait for the chapter to finish what it's doing, then try again."); return; }
    const back = B.ci, rows = []; let i = 0, done = 0;
    const list = B.book.chapters.map((c, ci) => ({ c, ci })).filter(z => z.c.included);
    for (const { ci } of list) {
      if (!B) return;
      if (ci !== B.ci) await openChapter(ci); await chapterIdle(); if (!B) return;
      busyNote("Re-cutting short sends… " + (++i) + " / " + list.length);
      for (const [r, rec] of Object.entries(duetData())) {
        if (!rec || !rec.pieces) continue;
        const places = rec.places != null ? rec.places : 0; if (rec.pieces.length >= places) continue;
        const was = rec.pieces.length, res = await recutSend(r, { quiet: true }); if (!B) return;
        if (!res) continue; done++;
        rows.push({ ch: B.chap.title, html: `${res.takes >= res.places ? "✓" : "⚠"} ${esc(nm(r))}: ${was} → ${res.takes || was} takes for ${res.places || places} places${res.had ? " · re-spliced" : ""}${res.takes < res.places ? ` · <b class="warn-t">${res.places - res.takes} short</b> (no more clear pauses: ✂ by hand)` : ""}` });
      }
    }
    busyNote("");
    if (B && back !== B.ci) await openChapter(back);
    bulkReport("✂ Re-cut at pauses, every chapter", done ? done + " send" + (done === 1 ? "" : "s") + " re-cut. Every cut they made was kept, and nothing was thrown away. Each chapter has its own Undo." : "Every send already has a take for each place.", rows);
  }
  async function castFilesAll(r, files0) {
    if (B.rec || B.busy) { toast("Wait for the chapter to finish what it's doing, then try again."); return; }
    if (!(await ensureStudio())) return;
    const all = [...new Set(B.book.chapters.filter(c => c.included).flatMap(c => runsIn(c).map(x => x.r)))];
    if (!r) { if (!all.length) { toast("No chapter has lines for someone else."); return; } r = all.length === 1 ? all[0] : null; }
    const files = (files0 || await pickAudioFiles()).slice().sort((a, b) => natural(a.name, b.name)); if (!files.length) return;
    const ov = document.createElement("div"); ov.className = "overlay";
    const draw = () => {
      const chs = B.book.chapters.map((c, ci) => ({ c, ci })).filter(z => z.c.included && (!r || runsIn(z.c).some(x => x.r === r)));
      const pick = new Map(); files.forEach((f, k) => { const ci = fileChapter(f.name, chs); if (ci != null && !pick.has(ci)) pick.set(ci, k); });
      ov.innerHTML = `<div class="card reader" style="max-width:720px"><h2>🎧 Files for every chapter</h2>
        <label style="display:flex;gap:8px;align-items:center">Whose lines<select id="cfwho">${r ? "" : `<option value="">Pick…</option>`}${all.map(n => `<option value="${esc(n)}" ${n === r ? "selected" : ""}>${esc(nm(n))}</option>`).join("")}</select></label>
        <p class="small muted">Each file is matched by the chapter number in its name: change any that's wrong. Each is cut at its markers (or claps, or pauses) and kept with its chapter, ready to drop in.</p>
        <div class="bulk-rows" style="max-height:52vh;overflow:auto">${r ? chs.map(z => `<div class="co-line"><span class="n">${esc(z.c.title.replace(/^Chapter\s+/i, "Ch "))}</span><span><select data-cf="${z.ci}" class="stu-sel"><option value="">— none —</option>${files.map((f, k) => `<option value="${k}" ${pick.get(z.ci) === k ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></span><span></span></div>`).join("") : ""}</div>
        <label class="check" style="margin-top:8px"><input type="checkbox" id="cfsplice" checked> Splice them in too (their old clips are replaced; pickups stay)</label>
        <div class="row" style="margin-top:10px"><span class="small muted">${files.length} file${files.length === 1 ? "" : "s"}</span><div class="spacer"></div><button class="btn quiet" data-x>Cancel</button><button class="btn primary" id="cfgo" ${r ? "" : "disabled"}>Bring them in</button></div></div>`;
      $("#cfwho", ov).onchange = e => { r = e.target.value || null; draw(); };
      $("[data-x]", ov).onclick = () => ov.remove();
      const go = $("#cfgo", ov); if (go) go.onclick = () => { const pairs = $$("[data-cf]", ov).filter(sel => sel.value !== "").map(sel => [+sel.dataset.cf, files[+sel.value]]); const sp = $("#cfsplice", ov).checked; ov.remove(); run(pairs, sp); };
    };
    const run = async (pairs, splice) => {
      if (!pairs.length) { toast("No files matched to chapters."); return; }
      const back = B.ci, rows = []; let i = 0;
      for (const [ci, f] of pairs.sort((a, b) => a[0] - b[0])) {
        if (!B) return;
        if (ci !== B.ci) await openChapter(ci); await chapterIdle(); if (!B) return;
        busyNote("Files for every chapter… " + (++i) + " / " + pairs.length + " · " + B.chap.title);
        const had = B.audio.tracks.some(t => t.clips.some(c => c.line && c.line.r === r));
        const res = await castDrop(r, f, false, { quiet: true, splice });
        if (!B) return;
        if (!res) { rows.push({ ch: B.chap.title, html: `<b class="warn-t">Couldn't read</b> ${esc(f.name)}` }); continue; }
        let placed = 0;
        if (splice && !had) { const before = theirRuns().filter(x => x.r === r && placedClip(x)).length; pushUndo(); await spliceAll(true); placed = theirRuns().filter(x => x.r === r && placedClip(x)).length - before; }
        const d = duetData()[r], bad = d ? (d.lines || []).filter(l => l.check).length : 0, miss = d ? (d.missing || []).length : 0;
        rows.push({ ch: B.chap.title, html: `${res.segs === res.want && !bad ? "✓" : "⚠"} ${res.segs} take${res.segs === 1 ? "" : "s"} for ${res.want} place${res.want === 1 ? "" : "s"} (${res.mode === "markers" ? "at markers" : res.mode === "clicks" ? "at claps" : "at pauses"}) · ${esc(f.name)}` +
          (splice ? (had ? " · re-spliced" : placed ? " · " + placed + " spliced in" : " · <b class=\"warn-t\">none placed</b> (no word timing or slots: place them in the chapter)") : " · kept, ready to drop") +
          (bad ? ` · <b class="warn-t">${bad} to look at</b>` : "") + (miss ? ` · <b class="warn-t">${miss} without a take</b>` : "") });
        Store.saveBook(B.book);
      }
      busyNote("");
      if (B && back !== B.ci) await openChapter(back);
      bulkReport("🎧 " + nm(r) + "'s files, every chapter", pairs.length + " chapter" + (pairs.length === 1 ? "" : "s") + ". Each chapter has its own Undo. Open one to check it; Collaborate has its lines and 🧩 any takes not in.", rows);
    };
    document.body.appendChild(ov); draw();
  }

  // ---- pickups: the lead asks, the reader re-records and sends, it replaces the old line in the timeline ----
  const isNarrator = name => Store.settings.narrators.some(n => n.name === name);
  const pkAll = () => Store.pickupReqs(B.book);
  const pkMine = () => pkAll().filter(q => q.asker === B.readingAs);
  const pkForMe = () => pkAll().filter(q => q.to === B.readingAs && q.status === "open");
  const chIndex = id => B.book.chapters.findIndex(c => c.id === id);
  async function saveMine(list) { await Store.savePickupReqs(B.book, B.readingAs, list); }
  async function askPickup(run, note) {
    if (!run) return;
    const list = pkMine().map(q => Object.assign({}, q)), have = list.find(q => q.chapterId === B.chap.id && q.r === run.r && q.w0 === run.from && q.status === "open");
    if (have) { have.note = note || have.note; await saveMine(list); toast("Already asked: note updated."); return renderSide(); }
    const ctx = B.toks.slice(Math.max(0, run.from - 12), run.from).map(t => t.w).join(" ");
    list.push({ id: Prep.uid(), to: run.r, r: run.r, chapterId: B.chap.id, chapter: B.chap.title, w0: run.from, w1: run.to, text: run.text, ctx, note: note || "", made: new Date().toISOString(), status: "open" });
    await saveMine(list);
    toast(isNarrator(run.r) ? "🔁 Asked " + run.r + " for a pickup. It shows up on their Dashboard and in their Booth." : "🔁 Added to " + run.r + "'s pickup list. Pickups ▸ Copy the list to send it to them.");
    renderSide();
  }
  function askPickupPrompt(run) { if (!run) return; const note = window.prompt("Pickup for " + run.r + ":\n“" + short(run.text, 20) + "”\n\nA note for them (optional):", ""); if (note === null) return; return askPickup(run, note.trim()); }
  // the one asked: "not needed" (it's fine as it is, or already fixed) is a reply with no recording
  async function skipPickup(id, undo) {
    const q = pkForMe().find(z => z.id === id); if (!q) return;
    if (undo) { const rep = Store.pickupReply(B.book, q); if (rep && rep.skip) await Store.savePickupReply(B.book, B.readingAs, id, null); }
    else await Store.savePickupReply(B.book, B.readingAs, id, { skip: true, made: new Date().toISOString(), by: Store.me() || B.readingAs });
    renderSide(); if (!undo) toast("Marked not needed: " + q.asker + " will see it. Nothing in their chapter changes.");
  }
  // the whole list at once: done ones cleared away (the audio stays in the chapter), or everything still waiting cancelled
  async function pkClearAll(r, what) {
    const list = pkMine().map(q => Object.assign({}, q)), rep = q => Store.pickupReply(B.book, q);
    const hit = q => q.to === r && (what === "done" ? (q.status === "in" || q.status === "skipped" || (rep(q) && rep(q).skip)) && !(q.status === "in" && q.chapterId === B.chap.id && !pkClipOf(q)) : q.status === "open" && !rep(q));
    const n = list.filter(hit).length; if (!n) return;
    if (!confirm(what === "done" ? "Clear " + n + " done pickup" + (n === 1 ? "" : "s") + " off the list? Their audio stays in the chapters." : "Cancel " + n + " pickup" + (n === 1 ? "" : "s") + " still waiting for " + nm(r) + "? They leave " + nm(r) + "'s list too.")) return;
    list.forEach(q => { if (hit(q)) q.status = what === "done" ? "cleared" : "cancelled"; });
    await saveMine(list.filter(q => q.status !== "cancelled" || hit(q))); renderSide();
    notice((what === "done" ? "✓ Cleared " : "Cancelled ") + n + " pickup" + (n === 1 ? "" : "s") + ".");
  }
  async function cancelPickup(id) { const list = pkMine().map(q => Object.assign({}, q)), q = list.find(z => z.id === id); if (!q) return; q.status = "cancelled"; await saveMine(list.filter(z => z.status !== "cancelled" || z.id === id)); renderSide(); }
  // where a pickup sits in this chapter: { ti, ci, c }, or null if it isn't there (taken out, or replaced later)
  function pkClipOf(q) {
    for (let ti = 0; ti < B.audio.tracks.length; ti++) { const ci = B.audio.tracks[ti].clips.findIndex(c => (c.pk && c.pk.id === q.id) || c.file === "pk-" + q.id + ".wav"); if (ci >= 0) return { ti, ci, c: B.audio.tracks[ti].clips[ci] }; }
    return null;
  }
  // go to a pickup: select it on its track, bring it into view and play it from a moment before
  function goPickup(id) {
    const q = pkAll().find(z => z.id === id); if (!q) return;
    if (q.chapterId !== B.chap.id) { const k = chIndex(q.chapterId); if (k >= 0) openChapter(k); return; }
    const p = pkClipOf(q); if (!p) { toast("That pickup isn't in this chapter now."); return; }
    const v = view(), cv = document.getElementById("wave"), W = cv ? cv.clientWidth : 800;
    v.t0 = Math.max(0, p.c.at - (W / v.pps) * 0.3);
    seek(Math.max(0, p.c.at - 1.5)); selectTake(p.ti, p.ci); drawWave(); togglePlay(true);
  }
  // a pickup marked in that's no longer in the chapter: put it in again over the line's current read
  async function putPickupAgain(id) {
    const list = pkMine().map(q => Object.assign({}, q)), q = list.find(z => z.id === id); if (!q) return;
    q.status = "open"; delete q.in; await saveMine(list); const n = await applyPickups();
    if (!n) toast("Couldn't put it in: their line isn't in this chapter. Place the line first (🤝 Collaborate), then press Put in again.");
  }
  // swap one placed line for its pickup: the timeline grows or shrinks by the difference, on every track
  function replaceClip(ti, ci, file, dur, id) {
    const a = B.audio, c = a.tracks[ti].clips[ci], at = c.at, od = c.dur;
    a.tracks[ti].clips.splice(ci, 1);
    if (dur > od) T().insertGap(a, at + od, dur - od); else if (dur < od) T().deleteRange(a, at + dur, at + od);
    T().overwrite(a, ti, [{ file, off: 0, dur, at: 0, line: c.line, pk: { id, old: { file: c.file, off: c.off, dur: c.dur } } }], at);
  }
  async function applyPickups(quiet) {
    if (!B || B.rec || B.busy) return 0;
    // a pickup marked in whose audio is no longer in the chapter (no clip, and not among the lines) comes in again
    const lost = q => { if (q.status !== "in" || q.mark) return false; const run = theirRuns().find(x => x.r === q.to && x.from === q.w0); if (!run || placedClip(run)) return false; const l = lineFor(run); return !(l && l.pk === q.id); };
    const todo = pkMine().filter(q => (q.status === "open" || lost(q)) && q.chapterId === B.chap.id && Store.pickupReply(B.book, q));
    if (!todo.length) return 0;
    const list = pkMine().map(q => Object.assign({}, q)), cd = await dir(); let put = 0, undone = false;
    let skipped = 0;
    for (const q of todo) {
      const rep = Store.pickupReply(B.book, q);
      if (rep.skip) { const lq = list.find(z => z.id === q.id); lq.status = "skipped"; lq.in = new Date().toISOString(); skipped++; continue; }   // "not needed": nothing to put in
      try {
        const sd = await Store.pickupsDir(B.book, q.to), name = "pk-" + q.id + ".wav";
        const src = await (await sd.getFileHandle(rep.file)).getFile(), fh = await cd.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(src); await w.close();
        try { const ps = await (await sd.getFileHandle(rep.file.replace(/\.wav$/, ".peaks2"))).getFile(), ph = await cd.getFileHandle(name.replace(/\.wav$/, ".peaks2"), { create: true }), pw = await ph.createWritable(); await pw.write(ps); await pw.close(); } catch (e) {}
        const mk = q.mark && B.audio.markers.find(m => m.id === q.mark);
        if (mk) {            // a pickup asked from an assembled timeline: it replaces the red zone on that actor's track, and the chapter fits around it
          if (!undone) { pushUndo(); undone = true; }
          const z = pkZone(mk), ti = pkTrack(z);
          T().deleteRange(B.audio, z.a, z.b); T().insertGap(B.audio, z.a, rep.dur);
          T().overwrite(B.audio, ti, [{ file: name, off: 0, dur: rep.dur, at: 0, pk: q.id }], z.a);
          B.audio.markers = B.audio.markers.filter(m => m.id !== mk.id);
        }
        const run = !mk && (theirRuns().find(x => x.r === q.to && x.from === q.w0) || theirRuns().find(x => x.r === q.to && x.text === q.text));
        if (run) {
          const p = placedClip(run);
          if (p) { if (!undone) { pushUndo(); undone = true; } replaceClip(p.ti, p.ci, name, rep.dur, q.id); }
          const du = duetData(), rec = du[run.r] = du[run.r] || { lines: [] }, pl = { n: 0, file: name, from: run.from, to: run.to, text: run.text, dur: rep.dur, pk: q.id };
          rec.lines = rec.lines.filter(l => l.from !== run.from); rec.lines.push(pl);
          const sl = !p && slotOf(run);                  // the line was marked missing (a slot): the pickup goes in there
          if (sl) { if (!undone) { pushUndo(); undone = true; } await spliceAt(run, pl, sl.t, true); }
        }
        const lq = list.find(z => z.id === q.id); lq.status = "in"; lq.in = new Date().toISOString(); put++;
      } catch (e) { console.warn("pickup", q.id, e); }
    }
    if (skipped && !put) { await saveMine(list); renderSide(); }
    if (put) { await saveMine(list); B.peaks = B.peaks || {}; loadPeaks(); edited(); renderSide(); if (!quiet || put) notice("🔁 " + put + " pickup" + (put === 1 ? "" : "s") + " in, replacing the old read" + (put === 1 ? "" : "s") + (undone ? ". Undo takes them out." : ".")); }
    return put;
  }
  // the reader's side: record one pickup in a small booth of its own, then send it
  // the voices a pickup can wear: my tracks in this book (their armed effects and track sound), and my saved voice presets
  function pickupVoices() {
    const out = [{ id: "", label: "No effect", fx: null }], ts = trackSet();
    B.audio.tracks.forEach((_, i) => { const st = ts[i] || {}; const fx = { armed: st.armed || [], chain: LRFx.chainOf(st) }; if (fx.armed.length || LRFx.chainActive(fx.chain)) out.push({ id: "t" + i, label: (st.name || "Track " + (i + 1)) + (fx.armed.length ? " · " + fx.armed.map(e => LRFx.KINDS[e.k].name).join(", ") : ""), fx }); });
    for (const [name, pr] of Object.entries(Store.settings.fxPresets || {})) out.push({ id: "p:" + name, label: "Preset · " + name, fx: { armed: pr.armed || [], chain: LRFx.chainOf(pr) } });
    return out;
  }
  // which of my tracks holds the line being picked up, in that chapter (from my word timing)
  function pickupTrackOf(q) {
    const ch = B.book.chapters.find(c => c.id === q.chapterId), au = ch && ch.audio && ch.audio[B.readingAs]; if (!au || !au.anchors) return null;
    const p = au.anchors.find(a => a[1] >= q.w0); if (!p) return null;
    const ti = (au.tracks || []).findIndex(t => (t.clips || []).some(c => c.at <= p[0] && c.at + c.dur >= p[0])); return ti >= 0 ? "t" + ti : null;
  }
  async function voiced(x, fx) {
    if (!fx) return x;
    const R = LRAudio.RATE, tail = LRFx.tailOf(fx.armed || []), y0 = new Float32Array(x.length + Math.round(tail * R)); y0.set(x);
    let y = fx.armed && fx.armed.length ? await LRFx.runList(fx.armed, y0, R) : y0;
    if (LRFx.chainActive(fx.chain)) { y = Float32Array.from(y); new LRFx.Chain(fx.chain, R).process(y); }
    return y;
  }
  // opts (your own pickup list uses it): { title, sendLabel, voice, onSave(y, voice) → after saving, after(),
  //   scene (html: the scene around the line), extra() (html: the character card), voices (more effect choices),
  //   onAction(name, value, api) for [data-pkx] controls, onQuiet() (stop anything playing: you're about to record or close) }
  function pickupRecorder(q, opts) {
    if (B.rec) return; opts = opts || {};
    const voices = (opts.voices || []).concat(pickupVoices()).sort((a, b) => (a.id === "" ? -1 : b.id === "" ? 1 : 0)), remembered = Store.lsGet("lr-pkfx-" + B.book.id), guess = opts.onSave ? null : pickupTrackOf(q);
    let voice = [opts.voice, guess, opts.onSave ? null : remembered].find(v => v != null && v !== "" && voices.some(o => o.id === v)) || "";
    const ov = document.createElement("div"); ov.className = "overlay pk-ov";
    let chunks = [], rec = false, t0 = 0, raf = 0, playCtx = null; const prevFrames = B.mic.onFrames;
    const total = () => chunks.reduce((a, c) => a + c.length, 0), joined = () => { const x = new Float32Array(total()); let o = 0; for (const c of chunks) { x.set(c, o); o += c.length; } return x; };
    let draw = () => {
      const has = total() > 0;
      ov.innerHTML = `<div class="card reader pk-card"><div class="pk-head"><b>${opts.title ? esc(opts.title) : "🔁 Pickup for " + esc(q.asker)}</b><span class="muted">${esc(q.chapter || "")}</span></div>
        ${opts.scene ? `<div class="pk-scene">${opts.scene}</div>` : q.ctx ? `<div class="pk-ctx">…${esc(q.ctx)}</div>` : ""}<div class="pk-line">${esc(q.text)}</div>
        ${q.note ? `<div class="pk-note">“${esc(q.note)}” — ${esc(q.asker)}</div>` : ""}
        ${opts.extra ? opts.extra() : ""}
        ${voices.length > 1 ? `<label class="pk-fx">Effect<select id="pk-voice">${voices.map(o => `<option value="${esc(o.id)}" ${o.id === voice ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>` : ""}
        <div class="pk-meter"><i id="pk-lvl"></i></div><div class="pk-time" id="pk-time">${(total() / LRAudio.RATE).toFixed(1)} s</div>
        <div class="row pk-btns"><button class="btn ${rec ? "" : "primary"}" data-k="rec">${rec ? "■ Stop (S)" : has ? "● Record again (R)" : "● Record (R)"}</button><button class="btn" data-k="play" ${has && !rec ? "" : "disabled"}>▶ Listen</button>
          <div class="spacer"></div><button class="btn quiet" data-k="x">Close</button><button class="btn primary" data-k="send" ${has && !rec ? "" : "disabled"}>${opts.sendLabel ? esc(opts.sendLabel) : "✓ Send to " + esc(q.asker)}</button></div></div>`;
    };
    const book = B.book, me = B.readingAs;
    const tick = () => { if (!B) { close(); return; } const l = $("#pk-lvl", ov), t = $("#pk-time", ov); if (l) l.style.width = Math.max(0, Math.min(100, (B.mic.level + 60) / 60 * 100)) + "%"; if (t && rec) t.textContent = (total() / LRAudio.RATE).toFixed(1) + " s"; raf = requestAnimationFrame(tick); };
    const stopPlay = () => { if (playCtx) { playCtx.close().catch(() => {}); playCtx = null; } if (opts.onQuiet) opts.onQuiet(); };
    const start = async () => { if (!(await ensureMic())) return; stopPlay(); chunks = []; rec = true; B.mic.onFrames = f => { if (rec) chunks.push(new Float32Array(f)); }; draw(); };
    const stop = () => { rec = false; B.mic.onFrames = prevFrames; draw(); };
    const close = () => { rec = false; stopPlay(); cancelAnimationFrame(raf); document.removeEventListener("keydown", key, true); if (B) B.mic.onFrames = prevFrames; ov.remove(); };
    let sending = false;
    const play = async () => { stopPlay(); const x = await voiced(joined(), (voices.find(o => o.id === voice) || {}).fx); if (!x.length) return; playCtx = new AudioContext({ sampleRate: LRAudio.RATE }); const buf = playCtx.createBuffer(1, x.length, LRAudio.RATE); buf.copyToChannel(x, 0); const s = playCtx.createBufferSource(); s.buffer = buf; s.connect(playCtx.destination); s.start(); };
    const send = async () => {
      if (sending) return; sending = true; const sb = $("[data-k=send]", ov); if (sb) { sb.disabled = true; sb.textContent = "Sending…"; }
      const x = joined(), E = envOf(x); let f = 0, l = E.n - 1; while (f < E.n && E.env[f] < E.thr) f++; while (l > f && E.env[l] < E.thr) l--;
      if (f >= E.n) { sending = false; draw(); toast("That take is silent. Check the microphone and record again."); return; }
      const a = Math.max(0, f * 0.01 - 0.15), b = Math.min(x.length / LRAudio.RATE, (l + 1) * 0.01 + 0.3);
      try { const R = LRAudio.RATE, fx = (voices.find(o => o.id === voice) || {}).fx, y = await voiced(x.slice(Math.round(a * R), Math.round(b * R)), fx);
        if (opts.onSave) { await opts.onSave(y, voice); close(); if (B && opts.after) opts.after(); return; }
        const d = await Store.pickupsDir(book, me, true), name = q.id + ".wav", dur = await writeSeg(d, name, y, 0, y.length / R);
        await Store.savePickupReply(book, me, q.id, { file: name, dur, made: new Date().toISOString() });
        close(); if (!B) return; renderSide(); const left = pkForMe().filter(z => !Store.pickupReply(B.book, z)).length;
        if (window.LRCele && !left) LRCele.celebrate({ title: "PICKUPS SENT", sub: "All of them, to " + q.asker, level: 1, noConfetti: true }); else notice("✓ Sent to " + q.asker + "." + (left ? " " + left + " to go." : ""));
      } catch (e) { sending = false; toast("Couldn't send it: " + e.message); if (B) draw(); }
    };
    const api = { redraw: () => draw(), setVoice: v => { if (voices.some(o => o.id === v)) voice = v; }, stopPlay };
    const key = e => { if (e.target.closest && e.target.closest("input,textarea")) return; const k = e.key.toLowerCase();
      if (k === "r" && !rec) { e.preventDefault(); e.stopImmediatePropagation(); start(); } else if ((k === "s" || k === " ") && rec) { e.preventDefault(); e.stopImmediatePropagation(); stop(); }
      else if (k === "escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); } else if (["r", "s", " ", "f", "m", "n", "c", "e"].includes(k)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    ov.onchange = e => { if (e.target.tagName === "SELECT") e.target.blur();          // R and S go back to recording once you've chosen
      if (e.target.dataset && e.target.dataset.pkx && opts.onAction) return opts.onAction(e.target.dataset.pkx, e.target.value, api); if (e.target.id === "pk-voice") { voice = e.target.value; if (!opts.onSave) Store.lsSet("lr-pkfx-" + B.book.id, voice); } };
    ov.onclick = e => { const xb = e.target.closest("button[data-pkx]"); if (xb && opts.onAction) return opts.onAction(xb.dataset.pkx, xb.dataset.v, api); const b = e.target.closest("[data-k]"); if (!b || b.disabled) return; ({ rec: () => rec ? stop() : start(), play, send, x: close })[b.dataset.k](); };
    document.addEventListener("keydown", key, true);
    let placed = false; const draw0 = draw;
    draw = () => { const sc = $(".pk-scene", ov), top = sc ? sc.scrollTop : 0; draw0(); const n = $(".pk-scene", ov); if (!n) return;
      if (placed) { n.scrollTop = top; return; } if (!ov.isConnected) return; placed = true;
      const h = $(".pk-here", n); if (h) n.scrollTop = Math.max(0, h.getBoundingClientRect().top - n.getBoundingClientRect().top - 70); };
    draw(); document.body.appendChild(ov); draw(); tick();
    return { start, stop, send, close, get chunks() { return chunks; } };
  }
  // outside cast: a list to send them, and their pickups file back in
  function castPickupList(r) {
    const qs = pkMine().filter(q => q.to === r && q.status === "open" && !Store.pickupReply(B.book, q)).sort((a, b) => chIndex(a.chapterId) - chIndex(b.chapterId) || a.w0 - b.w0);
    return { qs, text: `Pickups for ${B.book.title} — ${r}\nRecord them in this order, with a click (or a clap) between each one.\n\n` + qs.map((q, i) => `${i + 1}. ${q.chapter}: ${qt(q.text)}${q.note ? "\n   Note: " + q.note : ""}`).join("\n") };
  }
  async function copyCastList(r) { const { qs, text } = castPickupList(r); if (!qs.length) { toast("Nothing waiting for " + r + "."); return; } try { await navigator.clipboard.writeText(text); notice("📋 " + qs.length + " pickup" + (qs.length === 1 ? "" : "s") + " for " + r + " copied. Paste it into an email or message."); } catch (e) { toast("Couldn't copy: " + e.message); } return text; }
  async function castPickupDrop(r, file) {
    if (!(await ensureStudio())) return;
    const { qs } = castPickupList(r); if (!qs.length || !file || B.busy) { if (!qs.length) toast("No open pickups for " + r + "."); return; }
    B.busy = "cast"; renderSide(); busyNote("Reading " + file.name + "…");
    try {
      const x = await decodeFile(file), { segs, mode } = cutTakes(x, qs.length), d = await Store.pickupsDir(B.book, r, true), n = Math.min(segs.length, qs.length);
      for (let i = 0; i < n; i++) { const name = qs[i].id + ".wav", dur = await writeSeg(d, name, x, segs[i].a, segs[i].b); await Store.savePickupReply(B.book, r, qs[i].id, { file: name, dur, made: new Date().toISOString(), src: file.name }); }
      notice(`🔁 ${n} of ${qs.length} pickup${qs.length === 1 ? "" : "s"} from ${r} cut ${mode === "clicks" ? "at the clicks" : "at the pauses"}.` + (segs.length !== qs.length ? ` The file had ${segs.length}: listen to them.` : "") + " Each goes in when you open its chapter.");
    } catch (e) { toast("Couldn't read that file: " + e.message); }
    finally { B.busy = null; busyNote(""); renderSide(); }
    await applyPickups();
  }
  async function playPickupReply(q, key) {
    const rep = Store.pickupReply(B.book, q); if (!rep) return;
    try { const d = await Store.pickupsDir(B.book, q.to); const x = await LRAudio.renderRange(d, [{ file: rep.file, off: 0, dur: rep.dur, at: 0 }], 0, rep.dur); stopLine();
      const ctx = new AudioContext({ sampleRate: LRAudio.RATE }), buf = ctx.createBuffer(1, x.length, LRAudio.RATE); buf.copyToChannel(x, 0); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); B.coPlay = ctx;
      if (key) { B.audKey = key; paintAud(); } s.onended = () => { if (B && B.coPlay === ctx) stopLine(); }; } catch (e) { stopLine(); toast(e.message); }
  }
  function pickupsAskedHtml() {
    const dis = B.rec || B.busy ? "disabled" : "";
    const forMe = pkForMe().sort((a, b) => chIndex(a.chapterId) - chIndex(b.chapterId) || a.w0 - b.w0);
    let h = "";
    if (forMe.length) {
      const left = forMe.filter(q => !Store.pickupReply(B.book, q)).length, row = q => { const sent = Store.pickupReply(B.book, q), skip = sent && sent.skip; return `<div class="co-line ${sent ? "placed" : ""}"><span class="n">${skip ? "–" : sent ? "✓" : "🔁"}</span><span>${esc(qt(short(q.text, 16)))}<br><i>${esc(q.chapter || "")}${q.note ? " · “" + esc(short(q.note, 12)) + "”" : ""}${skip ? " · not needed" : sent ? " · sent" : ""}</i></span>
          <span class="fx-chips"><button class="stu-btn ${sent ? "" : "stu-rec"}" data-p="pkrec:${q.id}" ${dis}>${skip ? "🎙 Record anyway" : sent ? "Redo" : "🎙 Record"}</button>${sent ? (skip ? `<button class="stu-btn" data-p="pkunskip:${q.id}" title="Put it back on your list">↩</button>` : "") : `<button class="stu-btn" data-p="pkskip:${q.id}" ${dis} title="It's fine as it is (or already fixed): tell ${esc(q.asker)} without recording. Nothing in their chapter changes.">Not needed</button>`}</span></div>`; };
      const todo = forMe.filter(q => !Store.pickupReply(B.book, q)), done = forMe.filter(q => Store.pickupReply(B.book, q));   // sent ones file away
      h += `<div class="bd-sec pk-sec"><b>Asked of you (${left} to do)</b><div class="stu-note">Re-record each one and press Send. It goes straight into ${esc(forMe[0].asker)}'s chapter.</div>
        ${todo.map(row).join("")}${done.length ? `<details class="fold" data-fold="pksent" ${Store.lsGet("lr-fold-pksent") === "1" ? "open" : ""}><summary><b>✓ Sent (${done.length})</b> <span class="muted">· filed away; they leave once ${esc(forMe[0].asker)} puts them in</span></summary>${done.map(row).join("")}</details>` : ""}</div>`;
    }
    const mine = pkMine().filter(q => q.status !== "cancelled" && q.status !== "cleared");
    if (mine.length) {
      const by = {}; mine.forEach(q => (by[q.to] = by[q.to] || []).push(q));
      const waitingAll = mine.filter(q => q.status === "open" && !Store.pickupReply(B.book, q)).length;
      h += `<div class="bd-sec pk-sec"><details class="fold" data-fold="pkothers" ${foldOpen("pkothers") ? "open" : ""}><summary><b>Asked of others</b> <span class="muted">· ${waitingAll ? waitingAll + " waiting" : "nothing waiting"}</span></summary>` + Object.keys(by).map(r => {
        const qs = by[r].sort((a, b) => chIndex(a.chapterId) - chIndex(b.chapterId) || a.w0 - b.w0), waiting = qs.filter(q => q.status === "open" && !Store.pickupReply(B.book, q)).length;
        // done (in the chapter, or not needed) files away into its own fold; one that went missing from this chapter stays out
        const isDone = q => { const rep = Store.pickupReply(B.book, q); if (q.status === "skipped" || (rep && rep.skip)) return true; return q.status === "in" && !(q.chapterId === B.chap.id && !pkClipOf(q)); };
        const rowO = q => { const rep = Store.pickupReply(B.book, q), here = q.chapterId === B.chap.id, st = q.status === "in" ? "in" : rep ? "arrived" : "waiting";
            if (q.status === "skipped" || (rep && rep.skip)) return `<div class="co-line placed"><span class="n">–</span><span>${esc(qt(short(q.text, 14)))}<br><i>${esc(q.chapter || "")} · not needed (${esc(nm(q.to))})</i></span><span class="fx-chips">${q.status === "open" ? `<button class="stu-btn" data-p="pkcancel:${q.id}" title="Take it off the list">✓ OK</button>` : ""}</span></div>`;
            const at = st === "in" && here ? pkClipOf(q) : null, lost = st === "in" && here && !at;
            return `<div class="co-line ${st === "in" && !lost ? "placed" : st === "arrived" ? "" : "slot"}"><span class="n">${lost ? "⚠" : st === "in" ? "✓" : st === "arrived" ? "⬇" : "…"}</span><span>${esc(qt(short(q.text, 14)))}<br><i>${esc(q.chapter || "")} · ${at ? "in at " + clock(at.c.at) : lost ? "<b class=\"warn-t\">not in the chapter now</b> (replaced later)" : st}${q.note ? " · “" + esc(short(q.note, 10)) + "”" : ""}</i></span>
              <span class="fx-chips">${at ? `<button class="stu-btn" data-p="pkgo:${q.id}" title="Go to it: selects it on its track and plays it in place">go</button>` : ""}${lost && rep ? `<button class="stu-btn stu-rec" data-p="pkagain:${q.id}" ${dis}>Put in again</button>` : ""}${rep ? audBtn("pk:" + q.id, `data-p="pkplay:${q.id}"`, "Listen") : ""}${st === "arrived" ? (here ? `<button class="stu-btn stu-rec" data-p="pkin" ${dis}>Put in</button>` : `<button class="stu-btn" data-ci="${chIndex(q.chapterId)}" title="Open that chapter: it goes in">go</button>`) : ""}${q.status === "open" ? `<button class="stu-btn" data-p="pkcancel:${q.id}" title="Never mind">✕</button>` : ""}</span></div>`; }, active = qs.filter(q => !isDone(q)), done = qs.filter(isDone);
        return `<div class="pk-who"><b>${esc(nm(r))}</b> <span class="muted">${waiting ? waiting + " waiting" : "nothing waiting"}</span><div class="fx-chips">${isNarrator(r) ? "" : `<button class="stu-btn" data-p="pkcopy:${esc(r)}" ${waiting ? "" : "disabled"}>📋 Copy the list</button><button class="stu-btn" data-p="pkdrop:${esc(r)}" ${dis} ${waiting ? "" : "disabled"}>🎧 Drop in their pickups…</button>`}${waiting ? `<button class="stu-btn quiet" data-p="pkcancelall:${esc(r)}" ${dis} title="Take every pickup still waiting for ${esc(nm(r))} off the list">Cancel everything still waiting</button>` : ""}</div></div>` +
          active.map(rowO).join("") + (done.length ? `<details class="fold" data-fold="pkdone" ${Store.lsGet("lr-fold-pkdone") === "1" ? "open" : ""}><summary><b>✓ Done (${done.length})</b> <span class="muted">· in the chapter, or not needed</span></summary>${done.map(rowO).join("")}<div class="fx-chips"><button class="stu-btn quiet" data-p="pkcleardone:${esc(r)}" ${dis} title="Take the done ones off this list for good (the audio stays in the chapter)">Clear the done ones</button></div></details>` : "");
      }).join("") + `</details></div>`;
    }
    return h;
  }

  window.Booth = { open, close, get state() { return B; }, ACTIONS, keyLabel: a => kl(a) };
  // Test hooks exist only in ?test mode, so the everyday app carries no back door.
  if (/[?&]test\b/.test(location.search)) window.Booth._test = { dir: () => dir(), pkFromScript, pkLoadScript, pkDefaultName, pkCharFor, pkScene, myPkGoTo, pkRange, pkRangeFromText, pkRangeFromSel, pkWords, pkReadList, parsePkLine, myPk, recordMyPk, saveMyPkFile, copyMyPkList, buildMyPkFile, undo, voiceFromText, voicePlace, voiceChapter, voiceRuns, V, markPos, everyoneRuns, duetData, view, RULER, drawWave, resplice, takeNewList, keepRecut, renderCueWin, importMine, wavMarkers, sendToShared, bringInSends, trackSet, pkZone, heard, nextSentence, chapterComplete, mapChapter, findInBook, goHit, replaceSel, unpackOrig, skipLine, recutOf, swapRecut, selLine, renderLineEd, liveDrop, selectTake: (a,b) => selectTake(a,b), act, cutTakes, findPauses, evenPauses, addSpace, drawWave,  castDrop, orderFix, orderClear, unitsOf, orderPin, placeHere, placeAt, orderOk, clearFlags, pkClearAll, togglePlay, loadPeaks, allocate, putHere, skipSpot, applyFx, removeFx, twinOut, castFilesAll, fileChapter, recutSend, recutAll, writePieces, buildLines, startListening, stopListening, markPos, labelAs, labelTake, lineUpRest, clipOf, alignFrom, driftAt, unusedTakes, useTakes, lineFrom, restByTiming, fixUpTo, placeAtX: x => placeAt(x), cutByHand, cutPicked, cutAim, whichLine, markKey, undoDrop, takeInfo, castPickupDrop, askPickup, applyPickups, pickupRecorder, pkForMe, pkMine, copyCastList, castPickupList, runsIn, decodeFile, theirRuns, myRuns, sendLines, bringLines, spliceAll, duetClick, checkGoals, chapterComplete, amLead, applyFx, armFx, previewFx, deleteTake, selectTake, setReader, fxLast, act, keys, swapAlt, nextRecStart0, undo, redo, heard, glide, flub, applyPreset, bulkSend, bulkResplice, placedClip, punchAt, insertAt, insertWord, leadStatus, openChapter, spliceCheck, statsNow, stopRecording, startRecording, recordToggle, addMarker, clickWord, switchTrackLive, cut, copy, paste, deleteSel, splitHere, selectAll, addTrack, exportDialog, mix, len, seek, clockState, renderSide: () => renderSide(), edited: () => edited(), pkClipOf };
})();
