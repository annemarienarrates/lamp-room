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
      const x = await LRAudio.renderRange(await dir(), [{ file: l.file, off: l.hin || 0, dur: l.dur, at: 0 }], 0, l.dur);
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
  function liveSlot(x, t) {
    const r = B.rec; r.handled.add(runKey(x));
    if (slotOf(x)) return;
    B.audio.markers.push({ id: Prep.uid(), t, w: x.from, ctx: short(x.text, 8), note: x.r + "'s line goes here", slot: { r: x.r, from: x.from, to: x.to }, done: false });
    B.audio.markers.sort((a, b) => a.t - b.t);
    duetBanner("SLOT FOR " + x.r.toUpperCase(), qt(short(x.text, 10)) + " · their audio isn't in yet; it splices in here later", 2.2);
  }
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
    const pos = B.f.pos, ahead = runs.filter(x => x.to >= pos - 1 && !(B.rec && B.rec.handled.has(runKey(x)))), x = ahead.find(x => x.from - pos <= 40) || ahead[0] || runs[0];
    if (B.rec) {
      const r = B.rec, now = r.clip.at + r.clip.dur, l = lineFor(x);
      if (l) liveDrop(x, l, now); else liveSlot(x, now);
      return;
    }
    const l = lineFor(x); if (!l) { toast(x.r + "'s line “" + short(x.text, 8) + "” hasn't arrived yet."); return; }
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
  async function sendLines(copyTo, opts = {}) {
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
      // where each run sits in my recording, from my word timing; refined to the pauses around it
      const spans = runs.map(x => ({ x, a: heardAt(x.from), b: heardAt(x.to) }));
      let timed = spans.filter(s => s.a != null && s.b != null).length;
      if (timed < spans.length) {
        // no follow-along timing for some: fall back to the stretches of speech, in order
        const segs = []; let inS = false, s0 = 0;
        for (let k = 0; k < E.env.length; k++) { const loud = E.env[k] >= E.thr; if (loud && !inS) { inS = true; s0 = k * 0.01; } if (!loud && inS) { const q = quietFwd(E, k * 0.01, 0.7, k * 0.01 + 0.7); if (q < k * 0.01 + 0.69) continue; inS = false; segs.push([s0, k * 0.01]); } }
        if (inS) segs.push([s0, L]);
        const merged = segs.filter(s => s[1] - s[0] > 0.25);
        spans.forEach((s, i) => { if (s.a == null || s.b == null) { const g = merged[i]; if (g) { s.a = g[0] + 0.3; s.b = g[1] - 0.05; s.guess = true; } } });
      }
      // ✂ marks from C (one after each line) cut the take into pieces. As many pieces as lines: one each, in order. Any other
      // count (a retake, a missed mark, a stray bit): each piece is listened to and matched to its line by its words, as a
      // cast member's file is (the last good take of a line wins); without the listener, in order, marked "check".
      // Word timing cuts only a take with no marks at all.
      const cuts = [...new Set(aud.markers.filter(m => m.cut).map(m => +m.t.toFixed(2)))].sort((a, b) => a - b).filter((t, k, a) => !k || t - a[k - 1] > 0.05);
      let how = ""; const spares = [];
      if (cuts.length) {
        const bounds = [0].concat(cuts.filter(t => t > 0.05 && t < L - 0.05), [L]), pieces = [];
        const loud = (lo, hi) => { let f = Math.round(lo / 0.01), l = Math.min(E.env.length - 1, Math.round(hi / 0.01) - 1); while (f < l && E.env[f] < E.thr) f++; while (l > f && E.env[l] < E.thr) l--; return l - f < 15 ? null : [f * 0.01, (l + 1) * 0.01]; };
        for (let k = 0; k < bounds.length - 1; k++) { const s2 = loud(bounds[k], bounds[k + 1]); if (s2) pieces.push({ lo: bounds[k], hi: bounds[k + 1], a: s2[0], b: s2[1] }); }
        // Word timing (follow-along) says roughly where each line was read. The ✂ marks cut; the timing checks them: a
        // missed ✂ leaves two lines in one piece (split at the pause between them), and a line the listener can't make
        // out ("Mm,") takes the piece its timing points to. A line is "not found" only with no piece and no timing.
        // a line's reading: from the first to the last moment follow-along was inside it (a one-word line: when it moved past)
        const tA = [], tB = [];
        runs.forEach((x, i) => { const inRun = A.filter(p => p[1] > x.from && p[1] <= x.to + 1); if (inRun.length) { tA[i] = inRun[0][0]; tB[i] = inRun[inRun.length - 1][0]; } else { tA[i] = tB[i] = heardAt(x.from); } });
        const mid = i => tA[i] != null && tB[i] != null ? (tA[i] + tB[i]) / 2 : null;
        const pieceOf = t => pieces.findIndex(p => t >= p.lo && t < p.hi);
        const timedN = runs.filter((_, i) => mid(i) != null).length;
        const orderOK = pieces.length === runs.length && runs.every((_, i) => mid(i) == null || pieceOf(mid(i)) === i);
        let pairs = null, jn = null; how = "order";
        if (orderOK) pairs = pieces.map((p, i) => [i, i]);
        else if (window.LRProof && Store.lsGet("lr-castwords") !== "0") {
          try { busyNote("Listening to your pieces…"); pairs = await matchByWords(i => render(pieces[i].a, pieces[i].b - pieces[i].a), pieces, runs.map(run => ({ run })), who); how = "words"; } catch (e) { console.warn(e); }
          if (pairs) jn = joinTails(pairs, pieces, runs.map(run => ({ run })));   // two quotes back to back, cut apart: one line
        }
        if (!pairs && timedN >= runs.length * 0.8) { pairs = []; how = "timing"; }
        if (!pairs && opts.bulk) { const e = new Error(pieces.length + " pieces for " + runs.length + " lines, and they couldn't be listened to"); e.skip = true; throw e; }
        if (!pairs) { pairs = pieces.slice(0, runs.length).map((p, i) => [i, i]); pieces.forEach(p => { p.check = "count off"; }); }
        const usedP = new Set(pairs.map(z => z[0])); if (jn) jn.used.forEach(k => usedP.add(k));
        const ends = new Map(pairs.map(([k]) => [k, (jn && jn.joined.get(k)) ?? k]));            // a line's piece → its last piece (joins)
        const own = new Map(pairs.map(([k, ri]) => [ri, k]));
        const setSpan = (ri, a, b, check) => Object.assign(spans[ri], { a, b, cut: true, guess: false, check });
        for (const [k, ri] of pairs) { const p = pieces[k], q = pieces[ends.get(k)]; setSpan(ri, Math.max(p.lo + 0.03, p.a - 0.12), Math.min(q.hi - 0.03, q.b + 0.2), p.check); }
        if (how !== "order") {
          const overl = (i, k) => tA[i] == null || tB[i] == null || (Math.min(tA[i], tB[i]) < pieces[k].hi && Math.max(tA[i], tB[i]) > pieces[k].lo);
          // the listener gave a line a piece nowhere near where it was read: not trusted (a retake overlaps its reading, so stays)
          for (const [k, ri] of pairs.slice()) if (!overl(ri, k)) { own.delete(ri); spans[ri].a = spans[ri].b = null; if (!pairs.some(z => z[0] === k && own.get(z[1]) === k)) { for (let z = k; z <= ends.get(k); z++) usedP.delete(z); ends.delete(k); } }
          const inPiece = pieces.map(() => []); runs.forEach((_, i) => { const m = mid(i); if (m == null) return; const k = pieceOf(m); if (k >= 0) inPiece[k].push(i); });
          // the longest pause between two lines read in one piece (no pause: halfway between, and say so)
          const splitAt = (t0, t1, lo, hi) => {
            const f0 = Math.max(Math.round(lo / 0.01), Math.round(Math.min(t0, t1) / 0.01) - 30), f1 = Math.min(Math.round(hi / 0.01), Math.round(Math.max(t0, t1) / 0.01) + 30);
            let best = null, run0 = -1; for (let f = f0; f <= f1 + 1; f++) { const q = f <= f1 && E.env[f] < E.thr; if (q && run0 < 0) run0 = f; if (!q && run0 >= 0) { if (!best || f - run0 > best[1] - best[0]) best = [run0, f]; run0 = -1; } }
            return best && best[1] - best[0] >= 10 ? { t: (best[0] + best[1]) / 2 * 0.01 } : { t: Math.max(lo, Math.min(hi, (t0 + t1) / 2)), none: true };
          };
          pieces.forEach((p, k) => {
            const orphans = inPiece[k].filter(i => !own.has(i)); if (!orphans.length) return;
            // the piece is a later part of another line (a join): that line ends before it, and the piece is free
            for (const [k0, last] of ends) if (k0 < k && last >= k) { const ri = pairs.find(z => z[0] === k0)[1]; if (own.get(ri) !== k0) continue; spans[ri].b = Math.min(pieces[k - 1].hi - 0.03, pieces[k - 1].b + 0.2); ends.set(k0, k - 1); for (let z = k; z <= last; z++) usedP.delete(z); }
            const holders = pairs.filter(z => z[0] === k && own.get(z[1]) === k).map(z => z[1]);
            const group = [...new Set(holders.concat(orphans))].sort((x, y) => runs[x].from - runs[y].from);
            let lo = p.lo;
            group.forEach((ri, g) => {
              const nx = group[g + 1], cut2 = nx != null ? splitAt(tB[ri] != null ? tB[ri] : mid(ri), tA[nx] != null ? tA[nx] : mid(nx), lo, p.hi) : { t: p.hi };
              const s2 = loud(lo, cut2.t);
              if (s2) { setSpan(ri, Math.max(lo + 0.02, s2[0] - 0.12), Math.min(cut2.t - 0.02, s2[1] + 0.2), cut2.none || (g && group[g - 1] != null && spans[group[g - 1]].noPause) ? "split by word timing (no pause between lines)" : undefined); own.set(ri, k); }
              if (cut2.none) spans[ri].noPause = true;
              lo = cut2.t;
            });
            usedP.add(k);
          });
        }
        // a line no piece belongs to isn't guessed at: it's reported as not found
        runs.forEach((_, i) => { if (!own.has(i)) { spans[i].a = null; spans[i].b = null; } });
        // pieces no line took (a stray bit, a take the listener missed): sent as spares, with where they fall, so the lead
        // can hear them next to a line that didn't arrive instead of asking for a pickup
        const byPiece = [...own].map(([ri, k]) => [k, ri]).sort((p, q) => p[0] - q[0]);
        pieces.forEach((p, k) => { if (usedP.has(k)) return; const pr = byPiece.filter(q => q[0] < k).pop(), nx = byPiece.find(q => q[0] > k);
          spares.push({ a: Math.max(p.lo + 0.03, p.a - 0.12), b: Math.min(p.hi - 0.03, p.b + 0.2), prevFrom: pr ? runs[pr[1]].from : null, nextFrom: nx ? runs[nx[1]].from : null }); });
      }
      // a line far too short for its words can't be that line (the splice check's own rule)
      const sliver = (x, d) => { const n = x.to - x.from + 1; return n >= 3 && d < 0.5 + 0.15 * n; };
      const out = [];
      spans.forEach((s, i) => {
        if (s.a == null) return;
        if (s.cut) { out.push({ x: s.x, a: s.a, b: s.b, check: s.check || (sliver(s.x, s.b - s.a) ? "too short for its words" : undefined) }); return; }
        if (cuts.length) return;        // with marks, a line no piece belongs to isn't guessed at: it's reported as not found
        const prevEnd = out.length ? out[out.length - 1].b : 0, nextA = spans.slice(i + 1).find(z => z.a != null);
        const a = Math.max(0, prevEnd, quietBack(E, Math.max(0, s.a - 0.35), 0.22, Math.max(prevEnd, s.a - 6)) - 0.12);
        const b = Math.min(L, nextA ? nextA.a - 0.6 : L, quietFwd(E, Math.max(s.b - 0.15, a + 0.2), 0.38, Math.min(L, s.b + 6)) + 0.2);
        if (b - a < 0.25) return;                          // nothing there: not found, so the lead sees it's missing
        out.push({ x: s.x, a, b, check: sliver(s.x, b - a) ? "too short for its words" : s.guess ? "placed by pauses" : undefined });
      });
      // A re-send never reuses a file name and never deletes lines.json: Drive trips over a file deleted and written
      // again under the same name (it makes "line-008 (1).wav" and can lose the index). New lines go under a fresh
      // prefix, lines.json is overwritten in place, and only then are the old files cleared away.
      const d = await Store.duetDir(B.book, ch, who, true), sh = await Store.sharedLinesDir(B.book, ch, who, true);
      copyTo = [copyTo, sh].filter(Boolean);
      const R = LRAudio.RATE, lines = [], tag = Date.now().toString(36);
      for (let i = 0; i < out.length; i++) {
        // each line carries ~0.6 s of handle either side, hidden: drag its edge out on the lead's side to get a clipped word back
        const o = out[i], n = i + 1, file = tag + "-line-" + String(n).padStart(3, "0") + ".wav", hin = Math.min(0.6, o.a), hout = Math.min(0.6, Math.max(0, L - o.b)), x = await render(o.a - hin, o.b - o.a + hin + hout);
        const fade = Math.min(x.length, Math.round(R * 0.012)); for (let k = 0; k < fade; k++) { x[k] *= k / fade; x[x.length - 1 - k] *= k / fade; }
        for (const dd of [d].concat(copyTo)) { const w = await LRAudio.WavWriter.create(dd, file, R); w.push(x); await w.close(); }
        lines.push({ n, file, from: o.x.from, to: o.x.to, text: o.x.text, dur: +(o.b - o.a).toFixed(4), hin: +hin.toFixed(4), hout: +hout.toFixed(4), check: o.check });
        busyNote("Cutting line " + n + " / " + out.length);
      }
      const spare = [];
      for (let i = 0; i < spares.length; i++) {
        const o = spares[i], file = tag + "-spare-" + String(i + 1).padStart(3, "0") + ".wav", hin = Math.min(0.6, o.a), hout = Math.min(0.6, Math.max(0, L - o.b)), x = await render(o.a - hin, o.b - o.a + hin + hout);
        const fade = Math.min(x.length, Math.round(R * 0.012)); for (let k = 0; k < fade; k++) { x[k] *= k / fade; x[x.length - 1 - k] *= k / fade; }
        for (const dd of [d].concat(copyTo)) { const w = await LRAudio.WavWriter.create(dd, file, R); w.push(x); await w.close(); }
        spare.push({ file, dur: +(o.b - o.a).toFixed(4), hin: +hin.toFixed(4), hout: +hout.toFixed(4), prevFrom: o.prevFrom, nextFrom: o.nextFrom });
      }
      const pack = { v: 1, book: B.book.title, bookId: B.book.id, chapter: ch.title, chapterId: ch.id, reader: who, made: new Date().toISOString(), rate: R, lines, spare: spare.length ? spare : undefined };
      for (const dd of [d].concat(copyTo)) { const fh = await dd.getFileHandle("lines.json", { create: true }), w = await fh.createWritable(); await w.write(JSON.stringify(pack, null, 1)); await w.close(); }
      const keep = new Set(["lines.json"].concat(lines.map(l => l.file), spare.map(l => l.file)));
      for (const dd of [d].concat(copyTo)) {
        const old = [];
        for await (const [name, h] of dd.entries()) {
          if (h.kind !== "file" || keep.has(name) || !/\.(wav|peaks2|json)$/i.test(name)) continue;
          // a Drive copy of the index is cleared only if it's an older send (never this one, renamed under us)
          if (/^lines \(\d+\)\.json$/.test(name)) { try { const p = JSON.parse(await (await h.getFile()).text()); if (!(String(p.made || "") < pack.made)) continue; } catch (e) {} }
          old.push(name);
        }
        for (const n of old) await dd.removeEntry(n).catch(() => {});
      }
      const where = sh ? "the shared folder ▸ Lines ▸ " + ch.title + " ▸ " + who : B.book.shared ? "your Library only" : "the Library";
      B.sent = { where, shOk: !B.book.shared || !!sh, ci: ci, n: lines.length, checks: lines.filter(l => l.check).map(l => l.n), missing: runs.length - lines.length, when: Date.now(), marks: cuts.length, how };
      if (B.book.shared && !sh) notice("⚠️ Not in the shared folder: " + lines.length + " lines were saved in your Library only, so " + (Prep.readerOf("n", ch, B.book) || "the lead") + " can't get them. " + (shOk ? "The shared folder couldn't be written to." : "This computer hasn't unlocked the book's shared folder.") + " Open 📦 Shared, connect the folder, then press Send my lines again.");
      else if (!opts.quiet) celebrateOrToast(lines.length + " LINES SENT", "to " + (Prep.readerOf("n", ch, B.book) || "the lead") + " · " + ch.title + " · in " + where);
      B.sent.notFound = runs.filter(x => !lines.some(l => l.from === x.from)).map(x => x.text);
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
    try { for await (const [n, h] of d.entries()) if (h.kind === "file" && /^lines(?: \(\d+\))?\.json$/.test(n)) { try { const p = JSON.parse(await (await h.getFile()).text()); if (p && Array.isArray(p.lines)) { p._name = n; packs.push(p); } } catch (e) { if (log) log.push(n + " can't be read"); } } } catch (e) { if (log) log.push("the folder can't be read (" + e.message + ")"); return null; }
    if (!packs.length && log) log.push("no send in it (no lines.json)");
    packs.sort((a, b) => String(b.made || "").localeCompare(String(a.made || "")));
    for (const p of packs) {
      let miss = 0; for (const l of p.lines) { try { await d.getFileHandle(l.file); } catch (e) { miss++; } }
      if (!miss) { if (log) log.push(p._name + " from " + when(p) + ", " + p.lines.length + " lines"); delete p._name; return p; }
      if (log) log.push(p._name + " from " + when(p) + " is missing " + miss + " of its " + p.lines.length + " recordings (still syncing, or cleared)");
    }
    // none complete: the newest, with what's there (the missing ones are tried again next time)
    if (packs.length) { const p = packs[0], miss = new Set(); for (const l of p.lines) { try { await d.getFileHandle(l.file); } catch (e) { miss.add(l.file); } } if (miss.size < p.lines.length) { delete p._name; p._miss = miss; return p; } }
    return null;
  }
  async function bringLines(picked, quiet, ask) {
    if (!picked && B.book.shared && !Store.sharedOpen[B.book.id]) await Store.sharedHandle(B.book, !quiet || !!ask).catch(() => null);
    const readers = [...new Set(theirRuns().map(x => x.r))]; let got = 0, fresh = 0; const resent = [];
    // their lines are copied into your Studio folder: if Chrome has locked it since the last restart, reopen it (asked by hand),
    // or say so (opening a chapter) instead of failing silently
    if (readers.length && (await Store.studioStatus()) !== "ready") {
      const ok = (!quiet || ask) ? await ensureStudio() : false;
      if (!ok) { for (const r of readers) (B.look = B.look || {})[r] = { ci: B.ci, text: "your Studio folder is locked on this computer, so nothing can be brought in yet. Press Re-splice (or Bring in) and choose Reopen my Studio folder" }; renderSide(); return 0; }
    }
    for (const r of readers) {
      let d = null, pack = null;
      if (picked) { pack = await readPack(picked); if (pack && pack.reader === r) d = picked; else { try { d = await picked.getDirectoryHandle(r); pack = await readPack(d); } catch (e) { d = null; } } }
      else {
        // the shared folder's pack or the Library's, whichever is newer (a co-narrator in another Library only reaches the shared one)
        const log = [];
        for (const [label, get] of [["the shared folder", () => Store.sharedLinesDir(B.book, B.chap, r, false)], ["the Library", () => Store.duetDir(B.book, B.chap, r, false)]]) {
          try { const dd = await get(); if (!dd) { if (label === "the shared folder" && B.book.shared && !Store.sharedOpen[B.book.id]) log.push("the shared folder: locked on this computer (open 📦 Shared and connect it, or press Re-splice / Bring in to unlock it)"); if (label === "the Library") log.push("the Library: no folder for " + r + " in this chapter yet"); continue; } const sub = []; const pk = await readPack(dd, sub); log.push(label + ": " + sub.join("; ")); if (pk && (!pack || pk.made > pack.made)) { d = dd; pack = pk; } }
          catch (e) { if (label === "the Library") log.push("the Library: no folder for " + r + " in this chapter yet"); }
        }
        if (pack && pack.chapterId && pack.chapterId !== B.chap.id) {
          const rs = theirRuns().filter(x => x.r === r), hits = pack.lines.filter(l => rs.some(z => z.text === l.text)).length;
          if (hits >= Math.max(1, Math.ceil(pack.lines.length * 0.6))) { log.push("stamped " + (pack.chapter || "?") + " but its lines are this chapter's (" + hits + " of " + pack.lines.length + " match), so taken"); pack.chapterId = B.chap.id; }
          else log.push("that send is for another chapter (" + (pack.chapter || "?") + ")");
        }
        (B.look = B.look || {})[r] = { ci: B.ci, text: log.join(" · ") };
      }
      if (!d || !pack || (pack.chapterId && pack.chapterId !== B.chap.id && !picked)) continue;
      const have = duetData()[r]; if (have && !have.partial && !(have.next && have.next.partial) && (have.made === pack.made || (have.next && have.next.made === pack.made) || have.done === pack.made) && !picked) { got += have.lines.length; continue; }
      // their file, dropped in after this send, already has these lines: an older send never replaces it
      if (have && have.file && !picked && pack.made <= have.file) { got += have.lines.length; continue; }
      const cd = await dir(), stamp = Date.now().toString(36), runs = theirRuns().filter(x => x.r === r), lines = [];
      for (const l of pack.lines) {
        if (pack._miss && pack._miss.has(l.file)) continue;            // not here (yet): its old version stays
        // match to my text: same word positions if the manuscripts agree, otherwise find the words
        let x = runs.find(z => z.from === l.from && z.text === l.text) || runs.find(z => z.text === l.text) || runs.find(z => z.from === l.from);
        if (!x) continue;
        const name = "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-" + String(l.n).padStart(3, "0") + ".wav";
        let src; try { src = await (await d.getFileHandle(l.file)).getFile(); await src.slice(0, 16).arrayBuffer(); } catch (e) { pack._miss = pack._miss || new Set(); pack._miss.add(l.file); continue; }   // Drive hasn't downloaded it yet
        const fh = await cd.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(src); await w.close();
        try { const ps = await (await d.getFileHandle(l.file.replace(/\.wav$/, ".peaks2"))).getFile(), ph = await cd.getFileHandle(name.replace(/\.wav$/, ".peaks2"), { create: true }), pw = await ph.createWritable(); await pw.write(ps); await pw.close(); } catch (e) {}
        lines.push({ n: l.n, file: name, from: x.from, to: x.to, text: x.text, dur: l.dur, hin: l.hin || 0, hout: l.hout || 0, check: l.check || undefined });
      }
      // their spare pieces, placed by the lines around them (mapped to my word positions through those lines)
      const at = f => { if (f == null) return null; const l = pack.lines.find(z => z.from === f); const x = l && (runs.find(z => z.text === l.text) || runs.find(z => z.from === l.from)); return x ? x.from : null; };
      const spare = [];
      for (const sp of pack.spare || []) {
        let src; try { src = await (await d.getFileHandle(sp.file)).getFile(); await src.slice(0, 16).arrayBuffer(); } catch (e) { continue; }
        const name = "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-" + sp.file.replace(/^.*-(spare-\d+\.wav)$/, "$1"), fh = await cd.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(src); await w.close();
        spare.push({ file: name, dur: sp.dur, hin: sp.hin || 0, hout: sp.hout || 0, prevFrom: at(sp.prevFrom), nextFrom: at(sp.nextFrom) });
      }
      // A re-send while their lines are already in the chapter doesn't touch it: it waits in Collaborate, where you choose
      // to replace the list (your placed clips stay as they are) or re-splice the chapter with the new cuts.
      const missing = pack._miss ? pack._miss.size : 0;
      if (missing === pack.lines.length) { (B.look = B.look || {})[r] = { ci: B.ci, text: "a send from " + new Date(pack.made).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " is there, but none of its recordings could be read yet (Drive still downloading them to this computer?)" }; continue; }
      const placedAny = B.audio.tracks.some(t => t.clips.some(c => c.line && c.line.r === r));
      // lines missing from a partial send keep the version already here
      if (missing && have) for (const l0 of have.lines) if (!lines.some(z => z.from === l0.from)) lines.push(l0);
      // and lines that came from their file stay for any line this send doesn't have (a send never takes them away)
      if (have && have.file) for (const l0 of have.lines) if (l0.src && !lines.some(z => z.from === l0.from)) lines.push(l0);
      const keptSpare = have && have.file ? (have.spare || []).filter(z => z.src) : [];
      const notIn = missing ? undefined : runs.filter(x => !lines.some(l => l.from === x.from)).map(x => x.from);
      const rec = { made: pack.made, got: new Date().toISOString(), lines, missing: notIn && notIn.length ? notIn : undefined, partial: missing || undefined, spare: spare.concat(keptSpare).length ? spare.concat(keptSpare) : undefined, file: have && have.file || undefined };
      if (missing) toast(nm(r) + "'s send is missing " + missing + " recording" + (missing === 1 ? "" : "s") + " (Drive still syncing or downloading them?). The rest are in; those lines keep their old version for now.");
      if (have && placedAny && !picked) { have.next = rec; resent.push(r); }
      else { duetData()[r] = rec; got += lines.length; fresh += lines.length; }
      B.peaks = B.peaks || {};
    }
    if (resent.length) { Store.saveBook(B.book); renderSide(); notice("🔁 " + resent.map(nm).join(", ") + " sent new cuts for " + B.chap.title + ". Tools ▸ 🤝 Collaborate: replace the list, or re-splice with the new cuts."); }
    if (fresh) { Store.saveBook(B.book); renderSide(); notice("👥 " + fresh + " co-narrator line" + (fresh === 1 ? "" : "s") + " arrived for " + B.chap.title + "." + (B.audio.markers.some(m => m.slot) ? " Splice all fills your slots." : "")); }
    else if (!quiet) toast(picked ? "No lines for this chapter in that folder." : "No new lines yet. When your co-narrator presses Send, they appear here (through the shared Library folder).");
    return got;
  }
  // spare pieces (stretches of their recording no line took) that fall where this line should be
  // lines a spare piece could become: ones their recording didn't have, or that haven't arrived
  const spareTargets = r => theirRuns().map((x, i) => [x, i]).filter(([x]) => x.r === r && (((duetData()[r] || {}).missing || []).includes(x.from) || (!lineFor(x) && !placedClip(x))));
  // a spare piece becomes this line: it arrives, and goes in where an old version sits, or by your word timing
  async function useSpare(r, k, i) {
    if (B.rec || B.busy) return;
    const x = theirRuns()[i], d = duetData()[r], sp = d && d.spare && d.spare[k]; if (!sp || !x || x.r !== r) return;
    pushUndo();
    d.spare = d.spare.filter(z => z !== sp); if (!d.spare.length) delete d.spare;
    const nl = { n: d.lines.length + 1, file: sp.file, from: x.from, to: x.to, text: x.text, dur: sp.dur, hin: sp.hin || 0, hout: sp.hout || 0, src: sp.src };
    d.lines = d.lines.filter(l => l.from !== x.from).concat([nl]);
    d.missing = (d.missing || []).filter(f => f !== x.from);
    const p = placedClip(x);
    if (p) { swapClip(p.ti, p.ci, nl); edited(); renderSide(); }          // an old version is in the chapter: this piece takes its place
    else await spliceAll(true);
    notice("🧩 That piece is now " + nm(r) + "'s line “" + short(x.text, 8) + "”. Undo takes it back out.");
  }
  // a spare piece goes on their track at the playhead (snapped to the pause), as an ordinary clip: the end of a line cut
  // short, or a take to trim. Everything after it moves along, so nothing is recorded over.
  async function placeSpare(r, k) {
    if (B.rec || B.busy) return;
    const d = duetData()[r], sp = d && d.spare && d.spare[k]; if (!sp) return;
    pushUndo();
    const render = await mix(); let t = B.playhead != null ? Math.min(B.playhead, len()) : len();
    if (len()) t = await LRAudio.quietPoint(render, t, 0.6, 0.6);
    t = Math.max(0, Math.min(t, len()));
    const ti = coTrack(r); if (ti < 0) return;
    T().insertGap(B.audio, t, sp.dur + 0.2);
    T().overwrite(B.audio, ti, [{ file: sp.file, off: sp.hin || 0, dur: sp.dur, at: 0, piece: r }], t);
    d.spare = d.spare.filter(z => z !== sp); if (!d.spare.length) delete d.spare;
    B.playhead = t + sp.dur; edited(); renderSide();
    notice("🧩 Piece placed on " + nm(r) + "'s track at " + clock(t) + ". Trim or move it like any clip; Undo takes it back out.");
  }
  function sparesHtml(r, dis) {
    const d = duetData()[r], sp = (d && d.spare) || []; if (!sp.length) return "";
    const runs = theirRuns(), txt = f => { const x = runs.find(z => z.r === r && z.from === f); return x ? "“" + short(x.text, 5) + "”" : null; }, tg = spareTargets(r);
    return `<div class="bd-sec"><details class="fold" data-fold="spares" ${foldOpen("spares") ? "open" : ""}><summary><b>🧩 ${sp.length} unused piece${sp.length === 1 ? "" : "s"} from ${esc(nm(r))}'s recording</b></summary><div class="stu-note">Stretches no line took. Listen; put the playhead where one goes and <b>Place</b> it (it snaps to the pause), or make it a line their recording didn't have.</div>
      ${sp.map((z, k) => { const a = txt(z.prevFrom), b = txt(z.nextFrom);
        return `<div class="co-line"><span class="n">🧩</span><span>${z.dur.toFixed(1)} s<br><i>${a && b ? "between " + esc(a) + " and " + esc(b) : a ? "after " + esc(a) : b ? "before " + esc(b) : "in their recording"}</i></span>
          <span class="fx-chips">${audBtn("sp:" + r + ":" + k, `data-p="spplay:${esc(r)}:${k}"`, "Listen")}<button class="stu-btn" data-p="spplace:${esc(r)}:${k}" ${dis} title="Put it on ${esc(nm(r))}'s track at the playhead">Place</button>${tg.length ? `<select class="stu-in" data-spuse="${esc(r)}:${k}" ${dis}><option value="">Use as line…</option>${tg.map(([x, i]) => `<option value="${i}">${i + 1}. ${esc(short(x.text, 6))}</option>`).join("")}</select>` : ""}</span></div>`; }).join("")}</details></div>`;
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
      pushUndo(); if (d.next) duetData()[r] = d.next;
    }
    // each line's old clip(s), latest line first, so taking one out and putting the new cut in never moves an earlier one
    const byLine = new Map(); B.audio.tracks.forEach((t, ti) => t.clips.forEach(c => { if (c.line && c.line.r === r) { const k = c.line.from; if (!byLine.has(k)) byLine.set(k, []); byLine.get(k).push({ ti, c }); } }));
    const groups = [...byLine.entries()].sort((a, b) => Math.min(...b[1].map(z => z.c.at)) - Math.min(...a[1].map(z => z.c.at)));
    const busyIn = (a, b) => B.audio.tracks.some((_, j) => T().extract(B.audio, j, a, b).length);
    let n = 0, out = 0, kept = 0, old = 0; B.busy = "splice";
    try {
      for (const [from, list] of groups) {
        // keep the first clip of the line where it is (with any moves or fixes); extra copies of the same line go
        list.sort((a, b) => a.c.at - b.c.at);
        for (const { ti, c } of list.slice(1).reverse()) {
          const k = B.audio.tracks[ti].clips.indexOf(c); if (k < 0) continue; B.audio.tracks[ti].clips.splice(k, 1); out++;
          if (!busyIn(c.at, c.at + c.dur)) T().deleteRange(B.audio, c.at, c.at + c.dur);
        }
        const x = theirRuns().find(z => z.r === r && z.from === from), l = x && lineFor(x), keep = list[0];
        const ci = B.audio.tracks[keep.ti].clips.indexOf(keep.c);
        const isPk = keep.c.pk || /^pk-/.test(keep.c.file || "");                 // a pickup stays: it's newer than any cut
        if (isPk) kept++;
        else if (l && ci >= 0) { busyNote("Re-splicing " + nm(r) + "'s lines… " + (++n)); swapClip(keep.ti, ci, l); }
        else if (!l) old++;                                                   // the new cuts don't have this line: its old clip stays, to be checked
      }
    } finally { B.busy = null; busyNote(""); }
    await spliceAll(true);                       // one Undo step for the whole re-splice
    if (bulk) return { n, kept, out, old };
    notice("🔁 Re-spliced " + nm(r) + "'s lines with " + (fromFile ? "their file" : "the new cuts") + ": " + n + " swapped in where the old ones sat" + (kept ? ", " + kept + " pickup" + (kept === 1 ? "" : "s") + " kept" : "") + (out ? ", " + out + " extra cop" + (out === 1 ? "y" : "ies") + " taken out" : "") + ". Undo puts it back as it was.");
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
    if (B.rec || B.busy) return;
    // chapters someone else leads where I've recorded my lines
    const back = B.ci, todo = B.book.chapters.map((c, ci) => ci).filter(ci => { const c = B.book.chapters[ci]; if (!c.included) return false; const toks = Prep.tokens(c); const a = c.audio && c.audio[B.readingAs]; return !!a && T().hasAudio(T().normalize(JSON.parse(JSON.stringify(a)))) && toks.some(t => isMine(t, c)) && toks.some(t => !isMine(t, c)); });
    if (!todo.length) { toast("No chapter has recordings of your lines to send."); return; }
    if (!confirm("Send your lines again from all " + todo.length + " chapters you've recorded, cut with today's rules?\n\nYour recordings aren't changed. Each chapter's lines are cut and sent as if you'd pressed Send there; your co-narrator then re-splices (they can do the whole book in one go).")) return;
    const rows = []; let i = 0;
    for (const ci of todo) {
      if (!B) return;
      if (ci !== B.ci) await openChapter(ci); await chapterIdle(); if (!B) return;
      busyNote("Sending every chapter… " + (++i) + " / " + todo.length + " · " + B.chap.title);
      if (amLead() || !myRuns().length || !len()) continue;
      B.sent = null; await sendLines(null, { bulk: true, quiet: true });
      const s = B.sent || {};
      if (s.skipped) rows.push({ ch: B.chap.title, html: `<b class="warn-t">Not sent:</b> ${esc(s.skipped)}. Open the chapter, check the ✂ marks, and send it by hand.` });
      else rows.push({ ch: B.chap.title, html: `${s.n} line${s.n === 1 ? "" : "s"} sent${(s.notFound || []).length ? ` · <b class="warn-t">not found in your recording:</b> ${s.notFound.map(t => esc(qt(short(t, 8)))).join(", ")}` : ""}${(s.checks || []).length ? ` · ${s.checks.length} to check` : ""}${s.shOk === false ? ` · <b class="warn-t">saved in your Library only</b>` : ""}` });
    }
    if (B && B.book.shared && await sharedH(false) && !assembled()) await sendToShared(true).catch(() => {});
    if (B && B.ci !== back) await openChapter(back);
    busyNote("");
    bulkReport("Sent every chapter", "Lines “not found” had no take your recording could be matched to: they're the ones to record as pickups (they show as missing on your co-narrator's side too).", rows);
  }
  async function bulkResplice() {
    if (B.rec || B.busy) return;
    const back = B.ci, todo = B.book.chapters.map((c, ci) => ci).filter(ci => { const c = B.book.chapters[ci]; return c.included && runsIn(c).length; });
    if (!todo.length) { toast("No chapter has co-narrator lines."); return; }
    if (!confirm("Re-splice co-narrator lines in all " + todo.length + " chapters?\n\nIn each: their newest send is brought in, each of their lines is swapped for its new cut where the old one sat, and lines not in yet are spliced in. Pickups stay. Fades or volume changes on their clips go. Each chapter gets its own Undo, and a report shows what's missing.")) return;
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
        if (oldKept.length) parts.push(`<b class="warn-t">${oldKept.length} kept the old cut</b> (not in the new send; listen): ${oldKept.map(x => esc(qt(short(x.text, 6)))).join(", ")}`);
        if (miss.length) parts.push(`<b class="warn-t">${miss.length} missing:</b> ${miss.map(x => esc(qt(short(x.text, 8)))).join(", ")}`);
        const stuck = runs.filter(x => lineFor(x) && !placedClip(x)); if (stuck.length) parts.push(`<b class="warn-t">${stuck.length} arrived but couldn't be placed</b> (no word timing there): in the chapter, put the playhead where each goes and press ${esc(kl("click"))}`);
        const sp = (d.spare || []).length; if (sp) parts.push(sp + " unused piece" + (sp === 1 ? "" : "s") + " to listen to (Collaborate)");
        bits.push(esc(nm(r)) + ": " + parts.join(" · "));
      }
      if (bits.length) rows.push({ ch: B.chap.title, html: bits.join("<br>") });
    }
    if (B && B.ci !== back) await openChapter(back);
    busyNote("");
    bulkReport("Re-spliced every chapter", "Each chapter has its own Undo (open it, then Undo). “Missing” lines have no recording yet: in that chapter, Collaborate ▸ ⚠ missing ▸ mark them as pickups.", rows);
  }
  function keepRecut(r) { const d = duetData()[r]; if (!d) return; if (d.next) { d.done = d.next.made; delete d.next; } else d.done = d.made; if (B.recut) delete B.recut[r]; Store.saveBook(B.book); renderSide(); toast("Keeping the lines you have. A newer send from " + r + " will ask again."); }
  async function pickLinesFolder() { try { const d = await window.showDirectoryPicker({ id: "lamp-room-lines", mode: "read" }); await bringLines(d); } catch (e) { if (e.name !== "AbortError") toast(e.message); } }
  async function pickCopyFolder() { try { const d = await window.showDirectoryPicker({ id: "lamp-room-lines-out", mode: "readwrite" }); const sub = await d.getDirectoryHandle((B.book.folder + " - " + B.chap.title + " - " + B.readingAs).replace(/[\\/:*?"<>|]+/g, "-"), { create: true }); await sendLines(sub); } catch (e) { if (e.name !== "AbortError") toast(e.message); } }

  // the long line lists fold away (open or closed, remembered per person)
  const coListOpen = () => Store.lsGet("lr-colist") === "1";
  // sections you can fold away (each remembered per person): data-fold="name", open unless you folded it
  const foldOpen = k => Store.lsGet("lr-fold-" + k) !== "0";
  document.addEventListener("toggle", e => { const t = e.target; if (t && t.matches && t.matches("[data-fold]")) Store.lsSet("lr-fold-" + t.dataset.fold, t.open ? "1" : "0"); if (t && t.matches && t.matches("[data-colist]")) Store.lsSet("lr-colist", t.open ? "1" : "0"); if (t && t.matches && t.matches("[data-spcheck]")) Store.lsSet("lr-spcheck", t.open ? "1" : "0"); }, true);
  function duetTabHtml() {
    const dis = B.rec || B.busy ? "disabled" : "";
    if (!amLead()) {
      const runs = myRuns(), lead = Prep.readerOf("n", B.chap, B.book) || "the lead", s = B.sent && B.sent.ci === B.ci ? B.sent : null;
      return `<div class="bd-sec"><b>You're reading for ${esc(lead)}</b><div class="stu-note">${esc(lead)} narrates this chapter. Record your ${runs.length} line${runs.length === 1 ? "" : "s"} (${num(runs.reduce((a, x) => a + x.words, 0))} words) straight through, with a breath between lines. Then <b>Send</b>: each line is cut out by your word timing and the pauses around it, and lands in the shared Library where ${esc(lead)}'s Booth picks it up.</div>
          <div class="fx-chips"><button class="stu-btn stu-rec" data-p="send" ${dis} ${len() ? "" : "disabled"}>${B.busy === "send" ? "Sending…" : "📤 Send my lines"}</button><button class="stu-btn" data-p="bulksend" ${dis} title="Cut and send your lines again from every chapter you've recorded, with a report">📤 Send every chapter</button></div>
          <details class="co-more"><summary>More…</summary><div class="fx-chips"><button class="stu-btn" data-p="sendcopy" ${dis} ${len() ? "" : "disabled"} title="Also save the lines in a folder you choose (to share another way)">Send + save a copy…</button></div><div class="stu-note">Only for a lead with their own Lamp Room on a book that isn't a shared project: the lines are also saved in a folder you choose, to send them another way. Otherwise Send is all it takes.</div></details>
          ${s ? `<div class="co-chips"><span class="${s.shOk === false ? "warn" : "ok"}" title="Where they went">${s.n} ${s.shOk === false ? "saved in your Library only, not the shared folder: connect 📦 Shared and send again" : "sent" + (s.where ? " · " + esc(s.where) : "")}</span>${s.marks ? `<span class="ok">cut at your ${s.marks} ✂ mark${s.marks === 1 ? "" : "s"}${s.how === "words" ? ", matched by their words" : ""}</span>` : `<span class="warn" title="No ✂ marks: cut by word timing. Press C after each line (or add marks on the waveform) and send again.">cut by word timing (no ✂ marks)</span>`}${s.checks && s.checks.length ? `<span class="warn" title="Marked “check” for the lead: listen to these">Check line${s.checks.length === 1 ? "" : "s"} ${s.checks.join(", ")}</span>` : ""}${s.missing ? `<span class="warn">${s.missing} not found in the recording</span>` : ""}</div>` : ""}</div>
        <div class="bd-sec"><b>Recorded somewhere else?</b><div class="stu-note">Bring in a file of your lines from Audition or anywhere: it's cut at the clicks, markers or pauses between lines, each piece matched to its line by the words, and laid on your track in order. Then it's yours to check and send like a Booth recording. Its words count toward your day; booth time doesn't.</div><div class="fx-chips"><button class="stu-btn" data-p="impmine" ${dis} ${runs.length ? "" : "disabled"}>${B.busy === "import" ? "Bringing in…" : "📥 Bring in my lines from a file…"}</button></div>
          <label class="check"><input type="checkbox" data-p2="castwords" ${Store.lsGet("lr-castwords") !== "0" ? "checked" : ""}> Match lines by their words (handles retakes, breaths and missed lines; the first time, it downloads its listening model)</label></div>
        <div class="bd-sec">${runs.length ? `<details class="co-list" data-colist ${coListOpen() ? "open" : ""}><summary><b>Your lines</b> <span class="muted">· ${runs.length}</span></summary>${runs.map((x, i) => `<div class="co-line"><span class="n">${i + 1}</span><span>${esc(qt(short(x.text, 18)))}</span><span></span></div>`).join("")}</details>` : `<b>Your lines</b><div class="stu-note">None in this chapter.</div>`}</div>`;
    }
    const runs = theirRuns();
    if (!runs.length) return `<div class="bd-sec"><b>Collaborate</b><div class="stu-note">No one else reads in this chapter.</div></div>`;
    const arrived = runs.filter(x => lineFor(x)).length, placed = runs.filter(x => placedClip(x)).length, slots = runs.filter(x => !placedClip(x) && slotOf(x)).length, who = [...new Set(runs.map(x => x.r))].join(" & ");
    const nexts = [...new Set(runs.map(x => x.r))].map(r => [r, ((duetData()[r] || {}).next || { lines: [] }).lines.length]).filter(z => z[1]);
    const miss = [...new Set(runs.map(x => x.r))].map(r => [r, runs.filter(x => x.r === r && ((duetData()[r] || {}).missing || []).includes(x.from) && !lineFor(x)).length]).filter(z => z[1]);
    return `${[...new Set(runs.map(x => x.r))].map(r => sparesHtml(r, dis)).join("")}${miss.map(([r, n]) => `<div class="bd-sec recut"><b>⚠ ${n} line${n === 1 ? "" : "s"} missing from ${esc(nm(r))}'s recording</b><div class="stu-note">Their recording had no take of ${n === 1 ? "this line" : "these lines"} (marked below). Listen to any 🧩 unused pieces above first: one may be the line (Use as line…). Otherwise mark them as pickups and they go on ${esc(r)}'s list${isNarrator(r) ? "" : " for you to send"}.</div><div class="fx-chips"><button class="stu-btn stu-rec" data-p="miss:${esc(r)}" ${dis}>🔁 Mark as pickups</button></div></div>`).join("")}${nexts.map(([r, n]) => `<div class="bd-sec recut"><b>🔁 ${esc(nm(r))} sent new cuts (${n} line${n === 1 ? "" : "s"})</b><div class="stu-note">Their lines are already in this chapter, so nothing has changed yet. <b>Replace the list</b> makes the new cuts the ones listed here and leaves your placed clips as they are. <b>Re-splice with new cuts</b> takes all of ${esc(nm(r))}'s clips out and splices the new ones in afresh (your moves to their clips go; Undo brings them back).</div><div class="fx-chips"><button class="stu-btn" data-p="newlist:${esc(r)}" ${dis}>Replace the list</button><button class="stu-btn stu-rec" data-p="resplice:${esc(r)}" ${dis}>Re-splice with new cuts</button><button class="stu-btn quiet" data-p="recutkeep:${esc(r)}" ${dis}>Keep mine</button></div></div>`).join("")}<div class="bd-sec"><b>${esc(who)}'s lines</b>
        <div class="co-chips"><span>${runs.length} in this chapter</span><span class="${arrived === runs.length ? "ok" : arrived ? "" : "warn"}">${arrived} arrived</span><span class="${placed ? "ok" : ""}">${placed} in</span>${slots ? `<span class="warn">${slots} slots waiting</span>` : ""}</div>
        ${spliceCheckHtml()}
        ${[...new Set(runs.map(x => x.r))].filter(r => !duetData()[r] && B.look && B.look[r] && B.look[r].ci === B.ci).map(r => `<div class="stu-note warn-note">Nothing from ${esc(nm(r))} yet. Looked in ${esc(B.look[r].text)}.</div>`).join("")}
        <label class="check"><input type="checkbox" data-duet="auto" ${duetOpt("auto") ? "checked" : ""}> <b>Auto-place while I record</b></label>
        <div class="stu-note">Read through. When you've finished the line before theirs and gone quiet, their line drops in on their track${duetOpt("hear") ? " and plays in your headphones" : ""}; wait for “Your turn”. If their audio isn't in yet, a slot is marked and it splices in later. <b>${esc(kl("click"))}</b> drops their next line in by hand.</div>
        <label class="check"><input type="checkbox" data-duet="hear" ${duetOpt("hear") ? "checked" : ""}> Play their line in my headphones</label>
        <div class="fx-chips"><button class="stu-btn stu-rec" data-p="spliceall" ${dis} ${arrived > placed ? "" : "disabled"} title="Fill the slots, and place any line not yet in by your word timing">⤓ Splice all</button><button class="stu-btn" data-p="bring" ${dis}>Check for new lines</button></div>
        ${[...new Set(runs.map(x => x.r))].filter(r => B.audio.tracks.some(t => t.clips.some(c => c.line && c.line.r === r)) && lineFor(runs.find(x => x.r === r) || {})).map(r => `<div class="fx-chips" style="margin-top:4px"><button class="stu-btn" data-p="resplice:${esc(r)}" ${dis} title="Take all of ${esc(nm(r))}'s clips out of this chapter and splice the latest cuts in afresh">🔁 Re-splice ${esc(nm(r))}'s lines</button></div>`).join("")}
        <div class="fx-chips" style="margin-top:4px"><button class="stu-btn" data-p="bulkresplice" ${dis} title="Every chapter: bring in the newest sends, swap in the new cuts, splice in what's not in yet, with a report of what's missing">🔁 Re-splice every chapter</button></div>
        <details class="co-more"><summary>More…</summary><div class="fx-chips"><button class="stu-btn" data-p="bringfrom" ${dis}>Load from a folder…</button></div><div class="stu-note">Only for a co-narrator with their own Lamp Room on a book that isn't a shared project: load the folder of lines they sent you. Lines from your Library or a shared project arrive by themselves.</div></details></div>
      <div class="bd-sec"><b>A recording from outside the Lamp Room</b><div class="stu-note">Cast who don't use the Lamp Room send you a file. Drop it here and it's cut into their lines: at the clicks or claps between lines if there are any, otherwise at the pauses. WAV, MP3, M4A, AIFF or FLAC.</div>
        <div class="fx-chips">${[...new Set(runs.map(x => x.r))].map(r => `<button class="stu-btn" data-p="castdrop:${esc(r)}" ${dis}>🎧 ${esc(nm(r))}'s file…</button>`).join("")}</div>
        <label class="check"><input type="checkbox" data-duet="spill" ${spillOn() ? "checked" : ""}> The file runs on into the next chapters</label>
        <label class="check"><input type="checkbox" data-p2="castwords" ${Store.lsGet("lr-castwords") !== "0" ? "checked" : ""}> Match lines by their words (handles retakes and missed lines; uses the proofer)</label></div>
      <div class="bd-sec"><details class="co-list" data-colist ${coListOpen() ? "open" : ""}><summary><b>All ${runs.length} line${runs.length === 1 ? "" : "s"}</b> <span class="muted">· ${placed} in${arrived < runs.length ? " · " + (runs.length - arrived) + " not arrived" : ""}</span></summary>${runs.map((x, i) => { const l = lineFor(x), p = placedClip(x), sl = !p && slotOf(x);
        return `<div class="co-line ${p ? "placed" : sl ? "slot" : ""}"><span class="n">${i + 1}</span><span>${esc(qt(short(x.text, 16)))}<br><i>${esc(nm(x.r))} · ${!l && !p && ((duetData()[x.r] || {}).missing || []).includes(x.from) ? '<b class="warn-t">missing from their file</b> · ' : ""}${p ? "in · " + clock(B.audio.tracks[p.ti].clips[p.ci].at) : sl ? "slot at " + clock(sl.t) : ""}${l ? (p || sl ? " · " : "") + l.dur.toFixed(1) + " s" + (l.check ? ' · <b class="warn-t">check</b>' : "") + (l.pk ? " · pickup" : "") : (p || sl ? "" : "") + (l ? "" : " not arrived")}</i></span>
          <span class="fx-chips">${l ? audBtn("l:" + i, `data-p="lplay:${i}"`, "Listen") : ""}${p ? `<button class="stu-btn" data-p="lgo:${i}" title="Go to it">go</button><button class="stu-btn" data-p="lout:${i}" ${dis} title="Take it back out">↩</button>` : l ? `<button class="stu-btn" data-p="lin:${i}" ${dis} title="Put it in at the playhead (snaps to the pause)">Place</button>` : ""}<button class="stu-btn" data-p="lask:${i}" title="Mark as a pickup for ${esc(x.r)}">🔁</button></span></div>`; }).join("")}</details></div>
      <div class="bd-sec"><b>While their lines play</b>
        <div class="fx-chips"><span class="stu-note">Their lines in my headphones</span><input type="range" min="0" max="100" step="5" data-dv="vol" value="${Math.round(coVol() * 100)}"><span class="stu-note">${Math.round(coVol() * 100)}%</span></div>
        <div class="fx-chips"><span class="stu-note">“Your turn” shows for</span><input class="stu-in pz" type="number" min="0.3" max="3" step="0.1" data-dv="turn" value="${turnSecs()}"><span class="stu-note">s</span></div>
        <label class="check"><input type="checkbox" data-dv="clean" ${(Store.settings.duet || {}).clean !== false ? "checked" : ""}> Clean up my track under their lines (removes headphone bleed; stops the moment I start speaking)</label>
        <div class="stu-note">Don't want to wait? Just keep reading, or press Space. Their line keeps its place and what you read lands after it, so you never record over them.</div>
        <div class="stu-note">To fix a line that cut badly, click it on its track: a small editor opens to trim, extend, nudge or re-cut it.</div></div>`;
  }
  function pickupsTabHtml() {
    const open = B.audio.markers.filter(m => !m.done && !m.slot);
    return myPkHtml() + pickupsAskedHtml() + `<div class="bd-sec"><b>Pickups</b><div class="stu-note">Your flags in this chapter: flub markers (${esc(kl("marker"))}), named markers (${esc(kl("custom"))}), proofing flags and the spots that clipped. Each is a single flag. To re-record, choose its range: <b>select the words in the text ▸ ⚑ Set as pickup range</b>, or drag across the waveform and press <b>⇔</b>. The range shows <b class="pk-t">red</b> on the waveform; drag its edges to fine-tune. <b>Fix</b> re-records exactly that range and the chapter closes up or opens to fit; it asks first if a partner's line is inside it.</div>
        ${open.length ? open.map(m => { const z = pkRange(m); return `<div class="co-line"><span class="n">⚑</span><span><b data-p="pgo:${m.id}" class="lnk" title="Play it in context">▶ ${clock(z ? z.a : m.t)}</b> ${esc(m.note || "Flub")}${z ? ` <span class="pk-t small">range ${clock(z.a)}–${clock(z.b)}</span>` : ""}<br><i>${m.ctx ? "“…" + esc(m.ctx) + "…”" : ""}</i></span><span class="fx-chips">${assembled() ? (pkAsked(m) ? `<span class="stu-note">asked ${esc(pkAsked(m).to)}</span>` : `<button class="stu-btn stu-rec" data-p="pask:${m.id}" ${B.rec ? "disabled" : ""} title="Send this to whoever read it">🔁 Ask ${esc(whoRead(m) || "…")}</button>`) : `<button class="stu-btn" data-p="prange:${m.id}" ${B.rec ? "disabled" : ""} title="Use what you've dragged across on the waveform as this pickup's range">⇔</button>${z ? `<button class="stu-btn" data-p="pnorange:${m.id}" title="Clear the range (the flag stays)">✕ range</button>` : ""}<button class="stu-btn ${z ? "stu-rec" : ""}" data-p="pfix:${m.id}" ${B.rec ? "disabled" : ""} title="${z ? "Re-record exactly the red range" : "Choose the range first (⚑ Set as pickup range in the text, or ⇔)"}">Fix</button>`}<button class="stu-btn" data-p="pdone:${m.id}" title="It's fine: remove the flag">✓</button>${m.proof && m.proof.text ? `<button class="stu-btn" data-p="pign:${m.id}" title="This is right (a name, a word the proofer doesn't know): never flag it again, in any of your books">Always ignore</button>` : ""}</span></div>`; }).join("") : `<div class="stu-note">No open flags. Clean chapter.</div>`}</div>`;
  }
