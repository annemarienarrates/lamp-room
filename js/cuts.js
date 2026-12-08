/* ✂ marks → which piece of a read is which line.
   The marks split the recording into pieces. Each piece is given to the line whose words follow-along heard in it.
   - a line heard in two or more pieces that re-read the same words: a retake, so the last take is used
   - a line heard in two or more pieces that cover different parts of it (a mark inside the line): kept whole,
     from the start of its first piece to the end of its last
   - a line with no word timing: the piece nothing else claims, between its neighbours' pieces, in order
   - a piece nothing was heard in, that no line needs: left out
   Pure: no audio, no DOM, so it can be checked against a real chapter's marks and timing on its own. */
(function () {
  // pieces: [{ lo, hi, a, b }] in time order (a/b: where the sound starts and ends between the marks lo..hi)
  // runs:   [{ from, to }] the reader's lines, in text order; anchors: [[t, word]] follow-along timing
  // returns: per line, null (no piece: word timing decides) or { lo, hi, a, b, how: "piece" | "retake" | "whole" | "order" }
  // split(piece, n): optional; cuts one piece into n at its longest pauses (needs the audio), or returns null
  function assign(pieces, runs, anchors, split) {
    const runOf = w => { for (let i = 0; i < runs.length; i++) if (w >= runs[i].from && w <= runs[i].to + 1) return i; return -1; };
    // follow-along logs a word a little after it's said, so the first moments after a mark can still show the end of
    // the line before it: those are ignored
    const LAG = 0.6;
    pieces.forEach((p, pi) => {
      const prev = pi ? pieces[pi - 1].ri : -1, prevHi = pi ? pieces[pi - 1].wHi : null, n = new Map(), lo = new Map(), hi = new Map();
      for (const [t, w] of anchors) {
        if (t < p.lo || t >= p.hi) continue; const r = runOf(w); if (r < 0) continue;
        if (t < p.lo + LAG && r === prev && r >= 0 && prevHi != null && w >= prevHi - 1) continue;   // the tail of the line before, logged late (a retake starts again from the beginning instead)
        n.set(r, (n.get(r) || 0) + 1); lo.set(r, Math.min(lo.has(r) ? lo.get(r) : Infinity, w)); hi.set(r, Math.max(hi.has(r) ? hi.get(r) : -1, w));
      }
      let ri = -1, most = 0; for (const [r, k] of n) if (k > most) { most = k; ri = r; }
      p.ri = ri; p.wLo = ri >= 0 ? lo.get(ri) : null; p.wHi = ri >= 0 ? hi.get(ri) : null;
    });
    // a piece whose line is earlier than the line of a piece before it is out of order (timing leaking across a
    // mark): it can't be that line, so it's treated as unheard
    let best = -1; for (const p of pieces) { if (p.ri >= 0 && p.ri < best) p.ri = -1; else if (p.ri > best) best = p.ri; }
    const out = runs.map(() => null), by = new Map();
    pieces.forEach((p, k) => { if (p.ri >= 0) { if (!by.has(p.ri)) by.set(p.ri, []); by.get(p.ri).push(k); } });
    for (const [ri, ks] of by) {
      const ps = ks.map(k => pieces[k]);
      if (ps.length === 1) { out[ri] = Object.assign({ how: "piece", k: ks }, pick(ps[0])); continue; }
      // re-read: a later piece starts on words at or before where an earlier one had got to
      let retake = false; for (let j = 1; j < ps.length; j++) if (ps[j].wLo != null && ps[j - 1].wHi != null && ps[j].wLo <= ps[j - 1].wHi - 1) retake = true;
      if (retake) { let j = ps.length - 1; while (j > 0 && !(ps[j].wLo <= ps[j - 1].wHi - 1)) j--; const from = j, last = ps.length - 1;
        out[ri] = { lo: ps[from].lo, hi: ps[last].hi, a: ps[from].a, b: ps[last].b, how: "retake", k: ks.slice(from) }; }
      else out[ri] = { lo: ps[0].lo, hi: ps[ps.length - 1].hi, a: ps[0].a, b: ps[ps.length - 1].b, how: "whole", k: ks };
    }
    // lines with no piece: an unclaimed piece between the neighbours' pieces (the last such, if there are several)
    const used = new Set(); out.forEach(o => o && o.k.forEach(k => used.add(k)));
    for (let ri = 0; ri < runs.length; ri++) {
      if (out[ri]) continue;
      let after = -1; for (let j = ri - 1; j >= 0; j--) if (out[j]) { after = Math.max(...out[j].k); break; }
      let before = pieces.length; for (let j = ri + 1; j < runs.length; j++) if (out[j]) { before = Math.min(...out[j].k); break; }
      const free = []; for (let k = after + 1; k < before; k++) if (!used.has(k) && pieces[k].ri < 0) free.push(k);
      // as many free pieces as lines waiting between the neighbours: one each, in order
      let waiting = []; for (let j = ri; j < runs.length && !out[j]; j++) waiting.push(j);
      if (free.length && free.length === waiting.length) { waiting.forEach((j, n) => { out[j] = Object.assign({ how: "order", k: [free[n]] }, pick(pieces[free[n]])); used.add(free[n]); }); ri = waiting[waiting.length - 1]; }
      else if (free.length && waiting.length === 1) { const k = free[free.length - 1]; out[ri] = Object.assign({ how: "order", k: [k] }, pick(pieces[k])); used.add(k); }
      // more lines than free pieces: one free piece holds them all, cut at its longest pauses
      else if (free.length === 1 && waiting.length > 1 && split) {
        const subs = split(pieces[free[0]], waiting.length);
        if (subs && subs.length === waiting.length) { waiting.forEach((j, n) => { out[j] = Object.assign({ how: "split", k: [free[0]] }, subs[n]); }); used.add(free[0]); ri = waiting[waiting.length - 1]; }
      }
    }
    return out;
  }
  const pick = p => ({ lo: p.lo, hi: p.hi, a: p.a, b: p.b });
  const api = { assign };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.LRCuts = api;
})();
