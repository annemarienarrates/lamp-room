  // ---- in order: a partner's takes go to their lines one after another, as their ✂ marks (or a cast file's markers or
  // claps) cut them. A line written as two quotes back to back is two takes; a line already filled by a pickup takes none.
  // A slip (a missed ✂, an extra one, a flub left in, a line not recorded) shifts what follows: the length check and the
  // sender's word timing point to it, and one fix (or a pin: "this take is that line") re-flows everything after. ----

  // how many takes a line is: one per quote (a new paragraph, or a quote straight after another)
  function unitsOf(c, x) {
    const toks = c === B.chap ? B.toks : Prep.tokens(c); let n = 1;
    for (let i = x.from + 1; i <= x.to; i++) { const a = toks[i - 1], b = toks[i]; if (b.p !== a.p || (/[”"]$/.test(a.w) && /^[“"]/.test(b.w))) n++; }
    return n;
  }
  const orderRuns = (c, r) => runsIn(c).filter(x => x.r === r).map(x => Object.assign({}, x, { units: unitsOf(c, x) }));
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
    // a line written as several paragraphs or quotes is often read as one take: where the sender's word timing says so
    // (the takes from here on heard as this line), it gets that many, never more than it has parts
    const timed = pieces.some(p => p.heard != null);
    const heardUnits = (x, k0, ceil) => {
      if (!timed || x.units <= 1) return x.units;
      let n = 0; for (let j = k0; j < ceil && n < x.units; j++) { if (skip.has(j)) continue; if (pieces[j].heard !== x.from) break; n++; }
      return Math.max(1, n);
    };
    let k = 0;
    order.forEach((x, i) => {
      if (keep[x.from]) {                        // a line before your last fix keeps exactly the takes it had
        const ks = keep[x.from].filter(z => z < pieces.length); if (ks.length) take.set(x.from, ks);
        ks.forEach(z => used.add(z)); if (ks.length) k = Math.max(k, ks[ks.length - 1] + 1); return;
      }
      if (pin[x.from] != null) k = pin[x.from];
      let ceil = pieces.length; for (let j = i + 1; j < order.length; j++) if (pin[order[j].from] != null && !keep[order[j].from]) { ceil = pin[order[j].from]; break; }
      const want = u[x.from] != null ? u[x.from] : heardUnits(x, k, ceil), got = []; wants.set(x.from, want);
      while (got.length < want) { while (k < ceil && skip.has(k)) k++; if (k >= ceil) break; got.push(k); used.add(k); k++; }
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
    for (const x of runs) {
      const ks = take.get(x.from); if (!ks) continue;
      const ps = ks.map(k => P[k]), last = ps[ps.length - 1], f = fit.get(x.from);
      let file = ps[0].file;
      if (ps.length > 1) {
        file = "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-L" + x.from + ".wav";
        const w = await LRAudio.WavWriter.create(d, file, R);
        for (let j = 0; j < ps.length; j++) { const p = ps[j], a = j ? p.hin : 0, b = p.hin + p.dur + (j < ps.length - 1 ? p.tail || 0 : Math.min(0.6, p.post || 0)); w.push(await LRAudio.readPCM(await (await d.getFileHandle(p.file)).getFile(), a, b - a)); }
        await w.close();
      }
      lines.push({ n: lines.length + 1, file, from: x.from, to: x.to, text: x.text, dur: +takeLen(ks, P).toFixed(4), hin: ps[0].hin || 0, hout: Math.min(0.6, last.post || 0), pieces: ks.map(k => k + 1),
        check: f === "long" ? "longer than its words: a missed ✂, or the next line's take?" : f === "short" ? "shorter than its words: an extra ✂, or the wrong take?" : undefined, src: rec.src });
    }
    for (const pl of pks) if (!lines.some(l => l.from === pl.from)) lines.push(pl);
    rec.lines = lines; rec.left = left.length ? left.map(k => k + 1) : undefined;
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
  async function reflow(r, rec, from, opts) {
    opts = opts || {};                           // the caller has pushed Undo before changing anything
    B.busy = "splice"; busyNote("Re-flowing " + nm(r) + "'s lines…");
    try { await buildLines(r, B.chap, rec); respliceFrom(r, rec, from, opts.empty); } finally { B.busy = null; busyNote(""); }
    Store.saveBook(B.book); edited(); renderSide();
  }
  function respliceFrom(r, rec, from, emptyLine) {
    const runs = orderRuns(B.chap, r), at = Math.max(0, runs.findIndex(z => z.from === from)), after = new Set(runs.slice(at).map(z => z.from)), todo = [];
    B.audio.tracks.forEach((t, ti) => t.clips.forEach(c => {
      if (!c.line || c.line.r !== r || !after.has(c.line.from) || c.pk || /^pk-/.test(c.file || "")) return;
      const l = (rec.lines || []).find(z => z.from === c.line.from);
      if (emptyLine && c.line.from === from && !l) todo.push({ ti, c, out: true });   // Empty: its wrong take comes out, nothing moves
      else if (l && c.file !== l.file) todo.push({ ti, c, l });
    }));
    todo.sort((a, b) => b.c.at - a.c.at);       // latest first, so swapping one never moves an earlier one
    for (const z of todo) { const ci = B.audio.tracks[z.ti].clips.indexOf(z.c); if (ci < 0) continue; if (z.out) B.audio.tracks[z.ti].clips.splice(ci, 1); else swapClip(z.ti, ci, z.l); }
  }
  const fixOf = rec => { const f = rec.fix = rec.fix || {}; f.u = f.u || {}; f.skip = f.skip || []; f.pin = f.pin || {}; f.keep = f.keep || {}; return f; };
  async function orderFix(r, from, op) {
    if (B.rec || B.busy) return;
    const rec = duetData()[r]; if (!rec || !rec.pieces) return;
    if (op === "which") return whichLine(r, from);
    const runs = orderRuns(B.chap, r), x = runs.find(z => z.from === from); if (!x) return;
    pushUndo(); freezeBefore(r, rec, from);
    const fix = fixOf(rec), { take } = allocate(runs, rec.pieces, fix, heldOf(r, B.chap)), ks = take.get(from) || [], cur = fix.u[from] != null ? fix.u[from] : ks.length || x.units;
    if (op === "more") fix.u[from] = cur + 1;
    else if (op === "fewer") fix.u[from] = Math.max(0, Math.min(cur, ks.length) - 1);
    else if (op === "empty") fix.u[from] = 0;
    else if (op === "skip") { if (!ks.length) return; fix.skip.push(ks[0]); }
    else if (op === "split") { if (!ks.length) return; if (!(await splitPiece(r, rec, ks[ks.length - 1]))) { toast("No pause in that take to split it at: use Cut by hand, and click where the cut goes."); return; } }
    else if (op === "reset") { delete fix.u[from]; delete fix.pin[from]; }
    await reflow(r, rec, from, { empty: op === "empty" });
  }
  // "this take is that line": take k (0-based) starts line `from`, and the lines after it follow on in order from there.
  // The lines before keep what they have. A pin further on that no longer fits after it gives way, and says so.
  async function orderPin(r, from, k) {
    if (B.rec || B.busy) return;
    const rec = duetData()[r]; if (!rec || !rec.pieces || k < 0 || k >= rec.pieces.length) return;
    const runs = orderRuns(B.chap, r), at = runs.findIndex(z => z.from === from); if (at < 0) return;
    pushUndo(); freezeBefore(r, rec, from);
    const fix = fixOf(rec), gone = [];
    for (const f in fix.pin) { const j = runs.findIndex(z => z.from === +f); if (j < 0 || (j > at && fix.pin[f] <= k)) { delete fix.pin[f]; if (j > at) gone.push(runs[j]); } }
    fix.pin[from] = k; fix.skip = fix.skip.filter(z => z !== k); if (fix.u[from] === 0) delete fix.u[from];
    await reflow(r, rec, from);
    notice("📌 Take " + (k + 1) + " is now “" + short(runs[at].text, 8) + "”; the lines after it follow on, the lines before stay as they are." + (gone.length ? " The pin on “" + short(gone[0].text, 6) + "” came before this take, so it was lifted." : ""));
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
    pushUndo(); freezeBefore(cp.r, rec, cp.from);
    if (join > 0) { fixOf(rec).u[cp.from] = join; await reflow(cp.r, rec, cp.from); notice("✂ Cut at the join: this line keeps " + (join === 1 ? "its first take" : "its first " + join + " takes") + ", and the takes after it go to the next lines."); return true; }
    if (k < 0) return true;
    const P = rec.pieces[k];
    if (pos < P.hin + 0.15 || pos > P.hin + P.dur - 0.15) { B.undo.pop(); return "Too close to the start or end of a take: click a little further in"; }
    await splitPiece(cp.r, rec, k, pos);
    await reflow(cp.r, rec, cp.from); B.lastCut = { r: cp.r, from: cp.from, k };
    return true;
  }
  // Which line is this? Listen to the line's take, find the line of theirs it matches, and pin it there. A short line that
  // could be several gets a choice instead of a guess.
  async function whichLine(r, from) {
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
    if (best.s >= 0.5 && best.s - second.s >= 0.2) { if (best.x.from === from) { notice("👂 Take " + (k + 1) + " is this line (“" + short(heard, 10) + "”): it's in the right place."); return; } return orderPin(r, best.x.from, k); }
    B.which = { r, k, from, heard, opts: ranked.slice(0, 3).filter(z => z.s > 0.15).map(z => z.x.from) };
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
        `<select class="stu-in" data-opin="${esc(x.r)}:${l.pieces[0] - 1}" ${dis} title="This take is another line: everything after follows on from there"><option value="">This take is…</option>${near.slice(Math.max(0, at - 6), at + 7).map(z => `<option value="${z.from}">${z.from === x.from ? "• this line: " : ""}${esc(qt(short(z.text, 6)))}</option>`).join("")}</select>` : "") +
      (rec && rec.pieces && !noSel ? orderFixSel(x, dis) : "");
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
      ${whichHtml(r, dis)}
      ${bad.slice(0, 3).map(l => { const x = runs.find(z => z.from === l.from), i = theirRuns().findIndex(z => z.r === r && z.from === l.from), ti = x ? takeInfo(x, l) : {};
        return x ? `<div class="co-line slot"><span class="n">⚠</span><span>${esc(qt(short(x.text, 14)))}<br><i>${ti.label} · ${l.dur.toFixed(1)} s${l.check ? " · " + esc(l.check) : ""}${ti.other ? ' · <b class="warn-t">may be “' + esc(short(ti.other.text, 6)) + '”</b>' : ""}${ti.dup ? ' · <b class="warn-t">same take as “' + esc(short(ti.dup.text, 6)) + '”</b>' : ""}</i></span><span class="fx-chips">${audBtn("l:" + i, `data-p="lplay:${i}"`, "Listen")}<button class="stu-btn" data-p="lok:${i}" ${dis} title="It's good: off this list (until its take changes)">✓ Good</button>${orderFixBtns(r, x, dis)}${rowBtns(x, i, dis, true)}</span></div>` : ""; }).join("")}
      ${fixes ? `<div class="fx-chips"><button class="stu-btn" data-p="ofixclear:${esc(r)}" ${dis} title="Back to one take per quote: no pins, nothing skipped">Undo all fixes${pins ? " and pins" : ""}</button></div>` : ""}</details></div>`;
  }
  async function orderClear(r) {
    const rec = duetData()[r]; if (!rec || !rec.pieces || B.rec || B.busy) return;
    pushUndo(); const ok = rec.fix && rec.fix.ok; delete rec.fix; if (ok) rec.fix = { ok }; B.which = null;   // your ✓ checks stay
    const first = orderRuns(B.chap, r)[0]; await reflow(r, rec, first ? first.from : -1);
  }
