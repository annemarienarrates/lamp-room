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
