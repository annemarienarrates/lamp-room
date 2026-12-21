  // ---- in order: a partner's takes go to their lines one after another, as their ✂ marks (or a cast file's markers or
  // claps) cut them. Nothing is guessed. A line written as two quotes back to back is two takes. A slip (a missed ✂, an
  // extra one, a flub left in, a line not recorded) shifts what follows; the length check points to it, and one fix
  // re-flows everything after. ----

  // how many takes a line is: one per quote (a new paragraph, or a quote straight after another)
  function unitsOf(c, x) {
    const toks = c === B.chap ? B.toks : Prep.tokens(c); let n = 1;
    for (let i = x.from + 1; i <= x.to; i++) { const a = toks[i - 1], b = toks[i]; if (b.p !== a.p || (/[”"]$/.test(a.w) && /^[“"]/.test(b.w))) n++; }
    return n;
  }
  const orderRuns = (c, r) => runsIn(c).filter(x => x.r === r).map(x => Object.assign({}, x, { units: unitsOf(c, x) }));
  // pieces → lines: each line takes as many pieces as it has quotes, unless a fix says otherwise (fix.u: takes per line,
  // 0 = left empty; fix.skip: pieces left out). A send with no ✂ marks was cut line by line: each piece knows its line.
  function allocate(runs, pieces, fix) {
    const skip = new Set((fix && fix.skip) || []), u = (fix && fix.u) || {}, take = new Map();
    if (pieces.length && pieces.every(p => p.from != null)) {
      for (const x of runs) { const ks = pieces.map((p, k) => k).filter(k => pieces[k].from === x.from && !skip.has(k)); if (ks.length && u[x.from] !== 0) take.set(x.from, ks.slice(-1)); }
      return { take, left: [] };
    }
    let k = 0; const next = () => { while (k < pieces.length && skip.has(k)) k++; return k < pieces.length ? k++ : -1; };
    for (const x of runs) {
      const want = u[x.from] != null ? u[x.from] : x.units, got = [];
      for (let j = 0; j < want; j++) { const p = next(); if (p < 0) break; got.push(p); }
      if (got.length) take.set(x.from, got);
    }
    const left = []; for (; k < pieces.length; k++) if (!skip.has(k)) left.push(k);
    return { take, left };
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
    const runs = orderRuns(c, r), P = rec.pieces || [], { take, left } = allocate(runs, P, rec.fix), fit = fitOf(runs, take, P);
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
    rec.lines = lines; rec.left = left.length ? left.map(k => k + 1) : undefined;
    const miss = runs.filter(x => !take.has(x.from)).map(x => x.from); rec.missing = miss.length ? miss : undefined;
    rec.places = runs.reduce((s, x) => s + ((rec.fix && rec.fix.u && rec.fix.u[x.from] != null) ? rec.fix.u[x.from] : x.units), 0);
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
  async function orderFix(r, from, op) {
    if (B.rec || B.busy) return;
    const rec = duetData()[r]; if (!rec || !rec.pieces) return;
    const runs = orderRuns(B.chap, r), x = runs.find(z => z.from === from); if (!x) return;
    const fix = rec.fix = rec.fix || {}; fix.u = fix.u || {}; fix.skip = fix.skip || [];
    const { take } = allocate(runs, rec.pieces, fix), ks = take.get(from) || [], cur = fix.u[from] != null ? fix.u[from] : x.units;
    if (op === "more") fix.u[from] = cur + 1;
    else if (op === "fewer") fix.u[from] = Math.max(0, Math.min(cur, ks.length) - 1);
    else if (op === "empty") fix.u[from] = 0;
    else if (op === "skip") { if (!ks.length) return; fix.skip.push(ks[0]); }
    else if (op === "split") { if (!ks.length) return; if (!(await splitPiece(r, rec, ks[ks.length - 1]))) { toast("No pause in that take to split it at."); return; } }
    else if (op === "reset") { delete fix.u[from]; }
    pushUndo(); B.busy = "splice"; busyNote("Re-flowing " + nm(r) + "'s lines…");
    try { await buildLines(r, B.chap, rec); } finally { B.busy = null; busyNote(""); }
    await resplice(r, true, true);
    Store.saveBook(B.book); edited(); renderSide();
  }
  // a piece holding two takes (a missed ✂): cut it at its longest pause into two pieces
  async function splitPiece(r, rec, k) {
    const d = await dir(), p = rec.pieces[k], f = await (await d.getFileHandle(p.file)).getFile(), x = await LRAudio.readPCM(f, 0, p.hin + p.dur + (p.post || 0)), R = LRAudio.RATE;
    const E = envOf(x), lo = Math.round((p.hin + 0.4) * 100), hi = Math.round((p.hin + p.dur - 0.4) * 100); let best = null, s0 = -1;
    for (let f2 = lo; f2 <= hi + 1; f2++) { const q = f2 <= hi && E.env[f2] < E.thr; if (q && s0 < 0) s0 = f2; if (!q && s0 >= 0) { if (!best || f2 - s0 > best[1] - best[0]) best = [s0, f2]; s0 = -1; } }
    if (!best || best[1] - best[0] < 15) return false;
    const cutA = best[0] * 0.01 + 0.2, cutB = best[1] * 0.01 - 0.12, stamp = Date.now().toString(36);
    const one = { a: p.hin, b: cutA }, two = { a: cutB, b: p.hin + p.dur };
    const ps = await writePieces(d, "co-" + r.replace(/[^\w-]+/g, "") + "-" + stamp + "-split", x, [one, two]);
    ps[1].tail = p.tail; ps[1].post = Math.min(ps[1].post, p.post || 0);
    rec.pieces.splice(k, 1, ps[0], ps[1]);
    if (rec.fix && rec.fix.skip) rec.fix.skip = rec.fix.skip.map(z => z > k ? z + 1 : z);
    return true;
  }
  // the review: a count, then any line whose length doesn't fit, with its fixes (every line's fixes are in All lines)
  function orderFixBtns(r, x, dis) {
    const e = esc(r), f = x.from;
    return `<button class="stu-btn" data-p="ofix:${e}:${f}:more" ${dis} title="This line takes the next take too (an extra ✂ cut it in two)">+ take</button><button class="stu-btn" data-p="ofix:${e}:${f}:fewer" ${dis} title="This line gives its last take to the next line">− take</button><button class="stu-btn" data-p="ofix:${e}:${f}:split" ${dis} title="Its take holds two lines (a missed ✂): cut it at the pause">✂ Split</button><button class="stu-btn" data-p="ofix:${e}:${f}:skip" ${dis} title="Leave its first take out (a flub or a stray)">Skip take</button><button class="stu-btn" data-p="ofix:${e}:${f}:empty" ${dis} title="Not recorded: leave it empty (mark it as a pickup)">Empty</button>`;
  }
  const orderFixSel = (x, dis) => `<select class="stu-in" data-ofix="${esc(x.r)}:${x.from}" ${dis} title="Fix the order from this line on"><option value="">Fix…</option><option value="more">+ take (an extra ✂ cut it)</option><option value="fewer">− take (it has the next line's)</option><option value="split">✂ Split its take (a missed ✂)</option><option value="skip">Skip its take (a flub)</option><option value="empty">Empty (not recorded)</option><option value="reset">As written</option></select>`;
  function orderHtml(r, dis) {
    const rec = duetData()[r]; if (!rec || !rec.pieces) return "";
    const runs = orderRuns(B.chap, r), skipped = ((rec.fix && rec.fix.skip) || []).length, have = rec.pieces.length - skipped, places = rec.places || runs.reduce((s, x) => s + x.units, 0);
    const bad = (rec.lines || []).filter(l => l.check), first = bad[0], ok = have === places && !bad.length;
    return `<div class="bd-sec ${ok ? "" : "recut"}"><details class="fold" data-fold="order" ${foldOpen("order") ? "open" : ""}><summary><b>${ok ? "✓" : "⚠"} ${esc(nm(r))}: ${have} take${have === 1 ? "" : "s"} for ${places} place${places === 1 ? "" : "s"}</b> <span class="muted">· in order${bad.length ? " · " + bad.length + " to look at" : ""}</span></summary>
      <div class="stu-note">Their takes go in one after another, as their ✂ marks cut them. ${have > places ? (have - places) + " more than the lines: an extra ✂ or a flub left in." : have < places ? (places - have) + " fewer than the lines: a missed ✂ or a line not recorded." : ""} ${first ? "The first line that doesn't fit is below: fix it there and everything after re-flows." : ""}${rec.left ? " Left over at the end: take" + (rec.left.length === 1 ? " " : "s ") + rec.left.join(", ") + "." : ""}</div>
      ${bad.slice(0, 3).map(l => { const x = runs.find(z => z.from === l.from), i = theirRuns().findIndex(z => z.r === r && z.from === l.from);
        return x ? `<div class="co-line slot"><span class="n">⚠</span><span>${esc(qt(short(x.text, 14)))}<br><i>take${l.pieces.length === 1 ? "" : "s"} ${l.pieces.join("+")} · ${l.dur.toFixed(1)} s · ${esc(l.check)}</i></span><span class="fx-chips">${audBtn("l:" + i, `data-p="lplay:${i}"`, "Listen")}${orderFixBtns(r, x, dis)}</span></div>` : ""; }).join("")}
      ${rec.fix && (Object.keys(rec.fix.u || {}).length || skipped) ? `<div class="fx-chips"><button class="stu-btn" data-p="ofixclear:${esc(r)}" ${dis} title="Back to one take per quote, nothing skipped">Undo all fixes</button></div>` : ""}</details></div>`;
  }
  async function orderClear(r) {
    const rec = duetData()[r]; if (!rec || !rec.pieces || B.rec || B.busy) return;
    pushUndo(); delete rec.fix; B.busy = "splice";
    try { await buildLines(r, B.chap, rec); } finally { B.busy = null; }
    await resplice(r, true, true); Store.saveBook(B.book); edited(); renderSide();
  }
