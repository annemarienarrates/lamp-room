/* booth/11c-my-pickups.js — 📝 My pickup list: lines you were asked to pick up (missed in your script, say), read
   from the list your editor sent, found in the manuscript, recorded one after another with the right character's
   effect, and handed over as ONE file with all of them in order (plus the list, with where each one starts, for the
   sheet). Separate from your chapters: no timeline is touched, and nothing here counts as words.
   Part of the Booth. The parts are joined in order into js/booth.js by dev/tools/build_booth.py:
   they share one scope, so a function here can call any function in another part. */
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
  function pkSpan(it) { const c = it.cands[it.k]; if (!c) return null; const chap = B.book.chapters.find(z => z.id === it.chapterId); return chap ? { chap, toks: Prep.tokens(chap), from: c.from, to: c.to } : null; }
  function pkText(it) { const sp = pkSpan(it); return sp ? sp.toks.slice(sp.from, sp.to + 1).map(z => z.w).join(" ") : it.text; }
  function pkCtx(it) { const sp = pkSpan(it); return sp ? sp.toks.slice(Math.max(0, sp.from - 24), sp.from).map(z => z.w).join(" ") : ""; }
  async function pkDir(create) { const b = await Store.studio.getDirectoryHandle(B.book.folder, { create: true }); return b.getDirectoryHandle("my-pickups", { create }); }
  const pkFxKey = it => "lr-mypk-fx-" + B.book.id + "-" + (it.character || "").toLowerCase();

  function recordMyPk(k) {
    const L = myPk(); if (!L || !L.items[k] || B.rec) return;
    const it = L.items[k], n = L.items.length;
    pickupRecorder({ id: it.id, text: pkText(it), ctx: pkCtx(it), chapter: (it.chapterTitle || it.chapter) + (it.time ? " · " + it.time : ""), note: it.note, asker: "your editor" },
      { title: "📝 Pickup " + (k + 1) + " of " + n + (it.character ? " · " + it.character : ""), sendLabel: L.items.some((z, j) => j > k && !z.take) ? "✓ Keep it, next" : "✓ Keep it",
        voice: it.fx != null ? it.fx : Store.lsGet(pkFxKey(it)),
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
  function pkDefaultName() {
    const ab = (B.book.title || "Book").split(/\s+/).filter(Boolean).map(w => /^\d+$/.test(w) ? w : w[0].toUpperCase()).join("");
    return Store.lsGet("lr-mypk-name-" + B.book.id) || ab + "_Pickups_" + (Store.me() || B.readingAs) + "_" + Prep.ymd(new Date());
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
    Store.lsSet("lr-mypk-name-" + B.book.id, base);
    const { y, done, starts } = await buildMyPkFile(), blob = LRBench.wav({ ch: [y], rate: LRAudio.RATE, bits: 24 }), name = base + ".wav";
    let where = "downloaded";
    if (window.showDirectoryPicker && !Store.testMode) {
      try { const dir = await window.showDirectoryPicker({ id: "lr-mypk", mode: "readwrite" }); const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(blob); await w.close(); where = "saved to " + dir.name; }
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
    if (!L) return `<div class="bd-sec"><b>📝 My pickup list</b><div class="stu-note">Paste the list your editor sent (straight from the sheet is fine: chapter, time, character, "the line"). Each line is found in the manuscript, you record them one after another, and they go back as one file, in order. Your chapters aren't touched.</div>
      <textarea class="stu-in" id="mypk-paste" rows="5" style="width:100%;margin-top:6px" placeholder="Ch. 08 → 0:16:22 → Misc. Female → &quot;That isn't fair&quot;"></textarea>
      <div class="fx-chips" style="margin-top:6px"><button class="stu-btn stu-rec" data-p="mypk:read">Read the list</button></div></div>`;
    const n = L.items.length, rec = L.items.filter(z => z.take).length, dis = B.rec ? "disabled" : "";
    return `<div class="bd-sec"><b>📝 My pickup list</b> <span class="small muted">${rec} of ${n} recorded</span>
      <div class="fx-chips" style="margin-top:6px">${rec < n ? `<button class="stu-btn stu-rec" data-p="mypk:go" ${dis}>● Record ${rec ? "the rest" : "them"} in order</button>` : ""}</div>
      <div class="mypk-list">${L.items.map((it, k) => { const found = it.cands.length, txt = pkText(it);
        return `<div class="co-line ${it.take ? "placed" : found ? "" : "slot"}"><span class="n">${it.take ? "✓" : found ? k + 1 : "?"}</span><span><b>${esc(it.chapterTitle || it.chapter || "No chapter")}</b>${it.time ? " · " + esc(it.time) : ""}${it.character ? " · " + esc(it.character) : ""}<br>${esc(qt(short(txt, 16)))}
          ${!found ? `<br><i class="warn-t">Not found in ${it.chapterTitle ? "that chapter" : "the book"}: you'll read it from the list.</i>` : found > 1 ? `<br><i class="small muted">${found} places say this: using ${it.k + 1} of ${found}${it.k === 0 ? " (nearest the time)" : ""}</i>` : ""}${it.note ? `<br><i class="small muted">${esc(it.note)}</i>` : ""}</span>
          <span class="fx-chips">${found > 1 ? `<button class="stu-btn" data-p="mypk:alt:${k}" title="Another place in the chapter that says this">↻</button>` : ""}<button class="stu-btn ${it.take ? "" : "stu-rec"}" data-p="mypk:rec:${k}" ${dis}>${it.take ? "Redo" : "●"}</button>${it.take ? `<button class="stu-btn" data-p="mypk:play:${k}">▶ ${it.take.dur.toFixed(1)} s</button>` : ""}<button class="stu-btn quiet" data-p="mypk:del:${k}" title="Take it off the list">✕</button></span></div>`; }).join("")}</div>
      ${rec ? `<div class="mypk-out"><label class="small">File name<input class="stu-in" id="mypk-name" value="${esc((L.file || "").replace(/\.wav$/, "") || pkDefaultName())}"></label>
        <div class="fx-chips" style="margin-top:6px"><button class="stu-btn stu-rec" data-p="mypk:save" ${dis}>💾 Save the pickups file${rec < n ? " (" + rec + " of " + n + ")" : ""}</button><button class="stu-btn" data-p="mypk:copy">📋 Copy the list for the sheet</button><label class="small"><input type="checkbox" id="mypk-head"> header row</label></div>
        <div class="stu-note">One WAV, the pickups in this order with ${MYPK_GAP} s of silence between. The list gives each one's chapter, time, character, line and where it starts in the file.${L.sent ? " Last saved " + new Date(L.sent).toLocaleString() + "." : ""}</div></div>` : ""}
      <details class="small" style="margin-top:6px"><summary>Add more, or start over</summary><textarea class="stu-in" id="mypk-paste" rows="3" style="width:100%;margin-top:4px" placeholder="Paste more lines to add"></textarea>
        <div class="fx-chips" style="margin-top:4px"><button class="stu-btn" data-p="mypk:add">Add them</button><div class="spacer"></div><button class="stu-btn quiet" data-p="mypk:clear">Clear the list</button></div></details></div>`;
  }
  async function myPkAct(x, y) {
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
      case "play": return playMyPk(+y);
      case "alt": { const it = L.items[+y]; it.k = (it.k + 1) % it.cands.length; setMyPk(L); return renderSide(); }
      case "del": { const it = L.items[+y]; if (it.take && !confirm("Take “" + short(pkText(it), 8) + "” off the list? Its recording goes too.")) return; L.items.splice(+y, 1); if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} } setMyPk(L); return renderSide(); }
      case "clear": { if (!confirm("Clear your pickup list? " + (L.items.some(z => z.take) ? "Its recordings go too (save the pickups file first if you need it)." : ""))) return;
        for (const it of L.items) if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} } setMyPk(null); return renderSide(); }
      case "save": return saveMyPkFile().catch(e => toast("Couldn't save it: " + e.message));
      case "copy": return copyMyPkList();
    }
  }
