/* booth/07-duets.js — Duets: dropping the co-narrator's lines in, sending mine, bringing theirs in.
   Part of the Booth. The parts are joined in order into js/booth.js by dev/tools/build_booth.py:
   they share one scope, so a function here can call any function in another part. */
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
