/* booth/12-cast-pickups.js — Outside cast and pickups; the Booth's public face (window.Booth).
   Part of the Booth. The parts are joined in order into js/booth.js by dev/tools/build_booth.py:
   they share one scope, so a function here can call any function in another part. */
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
