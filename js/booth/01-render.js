/* booth/01-render.js — Drawing the Booth (Finished Hour layout) and the partner-line editor.
   Part of the Booth. The parts are joined in order into js/booth.js by dev/tools/build_booth.py:
   they share one scope, so a function here can call any function in another part. */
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

