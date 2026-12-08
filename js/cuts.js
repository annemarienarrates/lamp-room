/* ✂ marks → which piece of a read is which line.
   The marks split the recording into pieces, and the pieces come in the same order as the lines. So pieces are
   matched to lines IN ORDER, every line getting a piece where it can. Follow-along's word timing is only evidence for
   which way to lean: it often misses short lines, logs a word a moment late, or jumps ahead, so it never decides alone.
   - a line with two or more pieces that re-read the same words: a retake, so the last take is used
   - a line with two or more pieces covering different parts of it (two quotes the book counts as one line, with a
     mark between them): kept whole, from its first piece to its last
   - a piece that belongs to no line (a cough, a false start of something else): left out
   - one piece holding two or three lines (a mark missed): split at its longest pauses, when the audio allows
   Pure: no audio, no DOM, so it can be checked against a real chapter's marks and timing on its own. */
(function () {
  const LAG = 0.6, OTHER = 1.0, BASE = 2, EXTRA = -1.2, SKIP_LINE = -6, SHARE = -3, DROP = -2.5;
  // pieces: [{ lo, hi, a, b }] in time order; runs: [{ from, to }] the reader's lines in text order; anchors: [[t, word]]
  // split(piece, n): optional, cuts one piece into n at its pauses (needs the audio), or null
  // returns, per line: null (word timing decides) or { lo, hi, a, b, how: "piece" | "retake" | "whole" | "split" }
  function assign(pieces, runs, anchors, split) {
    const P = pieces.length, R = runs.length; if (!P || !R) return runs.map(() => null);
    const runOf = w => { for (let i = 0; i < R; i++) if (w >= runs[i].from && w <= runs[i].to + 1) return i; return -1; };
    // what follow-along heard in each piece, per line (count, first and last word); the end of the line before,
    // logged just after the mark, is set aside
    const heard = pieces.map(p => { const m = new Map(); for (const [t, w] of anchors) { if (t < p.lo || t >= p.hi) continue; const r = runOf(w); if (r < 0) continue; const e = m.get(r) || { n: 0, lo: Infinity, hi: -1, early: 0 }; e.n++; e.lo = Math.min(e.lo, w); e.hi = Math.max(e.hi, w); if (t < p.lo + LAG) e.early++; m.set(r, e); } return m; });
    for (let k = 1; k < P; k++) for (const [r, e] of [...heard[k]]) { const prev = heard[k - 1].get(r); if (prev && e.early === e.n && e.lo >= prev.hi - 1) heard[k].delete(r); }
    const total = k => { let n = 0; for (const [, e] of heard[k]) n += e.n; return n; };
    const ev = (k, r) => { const mine = (heard[k].get(r) || { n: 0 }).n; return mine - OTHER * (total(k) - mine); };
    // S[k][r+1]: best score once piece k is placed and r is the last line holding a piece (−1: none yet)
    const NEG = -1e15, S = [], back = [];
    let prev = new Float64Array(R + 1).fill(NEG); prev[0] = 0;
    for (let k = 0; k < P; k++) {
      const cur = new Float64Array(R + 1).fill(NEG), bk = new Array(R + 1);
      for (let q = -1; q < R; q++) {
        const v = prev[q + 1]; if (v <= NEG / 2) continue;
        const set = (r, val, act) => { if (val > cur[r + 1]) { cur[r + 1] = val; bk[r + 1] = { q, act }; } };
        set(q, v + DROP - 0.5 * total(k), "drop");                                    // a piece of nothing (or noise)
        if (q >= 0) set(q, v + BASE + ev(k, q) + EXTRA, "more");                     // another piece of the same line
        for (let r = q + 1; r < R; r++) {
          const skipped = r - q - 1, g = v + BASE + ev(k, r);
          set(r, g + SKIP_LINE * skipped, "new");
          // this piece also holds the lines before (a mark missed); less likely the more of this line was heard in it
          if (skipped >= 1 && skipped <= 2) set(r, g + SHARE * skipped - 0.5 * (heard[k].get(r) || { n: 0 }).n, "share");
          if (skipped > 6) break;
        }
      }
      S.push(cur); back.push(bk); prev = cur;
    }
    let end = -1, endV = NEG; for (let r = -1; r < R; r++) { const v = prev[r + 1] + SKIP_LINE * (R - 1 - r); if (v > endV) { endV = v; end = r; } }
    const give = new Array(P).fill(-1), shared = new Map();
    for (let k = P - 1, r = end; k >= 0; k--) { const b = back[k][r + 1]; if (!b) break; if (b.act !== "drop") give[k] = r; if (b.act === "share") shared.set(k, { first: b.q + 1, last: r }); r = b.q; }
    const out = runs.map(() => null), by = new Map(), pick = p => ({ lo: p.lo, hi: p.hi, a: p.a, b: p.b });
    give.forEach((r, k) => { if (r >= 0) { if (!by.has(r)) by.set(r, []); by.get(r).push(k); } });
    for (const [r, ks] of by) {
      if (ks.some(k => shared.has(k))) continue;
      const ps = ks.map(k => pieces[k]), hs = ks.map(k => heard[k].get(r) || null);
      if (ks.length === 1) { out[r] = Object.assign({ how: "piece" }, pick(ps[0])); continue; }
      // a retake: a later piece starts on words at or before where an earlier piece had got to; use the last take
      let j = -1; for (let x = 1; x < ks.length; x++) { const a = hs[x], b = hs.slice(0, x).filter(Boolean).pop(); if (a && b && a.lo <= b.hi - 1) j = x; }
      if (j > 0) out[r] = { lo: ps[j].lo, hi: ps[ps.length - 1].hi, a: ps[j].a, b: ps[ps.length - 1].b, how: "retake" };
      else out[r] = { lo: ps[0].lo, hi: ps[ps.length - 1].hi, a: ps[0].a, b: ps[ps.length - 1].b, how: "whole" };
    }
    for (const [k, s] of shared) {
      const n = s.last - s.first + 1, subs = split ? split(pieces[k], n) : null;
      if (subs && subs.length === n) for (let x = 0; x < n; x++) out[s.first + x] = Object.assign({ how: "split" }, subs[x]);
    }
    return out;
  }
  const api = { assign };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.LRCuts = api;
})();
