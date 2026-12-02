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
  // ---- a character script (someone's whole part, say, when you take it over): every line, in script order, as pickups ----
  const titleCase = w => String(w || "").toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase());
  function pkFromScript(sc) {
    const inc = B.book.chapters.filter(c => c.included !== false), from = new Map(), items = [];
    const chFor = ch => { const k = LRCues.key(ch); return inc.find(c => LRCues.key(c.title) === k) || inc.find(c => LRCues.key(c.title).startsWith(k + " ")) || pkChapterFor(chapNum(ch)); };
    for (const l of LRCues.tidyLines(sc.lines)) {
      if (!String(l.text || "").trim()) continue;
      const chap = chFor(l.ch); let cands = [];
      if (chap) { const p = LRCues.place(Prep.tokens(chap), l.text, from.get(chap.id) || 0); if (p) { cands = [{ from: p.a, to: p.b }]; from.set(chap.id, p.b + 1); } else cands = pkFind(chap, l.text, null); }
      items.push({ id: Prep.uid(), chapter: l.ch || "", n: chapNum(l.ch), time: "", t: null, character: l.whoName || titleCase(l.who) || sc.char || "", text: l.text,
        note: [l.tone, l.fx ? "FX: " + l.fx : ""].filter(Boolean).join(" · "), chapterId: chap ? chap.id : null, chapterTitle: chap ? chap.title : "", cands, k: 0 });
    }
    return items;
  }
  function pkScriptButtons(add) {
    const scs = (B.book.cues && B.book.cues.scripts) || [];
    return `<div class="fx-chips" style="margin-top:6px"><span class="small muted">or ${add ? "add" : "take"} every line of a character script:</span>${scs.map(sc => `<button class="stu-btn" data-p="mypk:sc:${sc.id}${add ? ":add" : ""}" title="${esc(sc.file || "")}">🎭 ${esc(sc.char || "Script")} (${(sc.lines || []).length})</button>`).join("")}<button class="stu-btn" data-p="mypk:scfile${add ? "::add" : ""}" title="A character script (.docx): chapter headings, then NAME, (tone) and the line">📄 From a character script…</button></div>`;
  }
  async function pkLoadScript(sc, add) {
    const items = pkFromScript(sc); if (!items.length) { toast("No lines in that script."); return; }
    const L = myPk(), char = titleCase(sc.char) || items[0].character;
    const list = add && L ? Object.assign(L, { items: L.items.concat(items) }) : { made: new Date().toISOString(), items, char };
    setMyPk(list); Store.lsSet("lr-mypk-open-" + B.book.id, "1"); renderSide(); const miss = items.filter(z => !z.cands.length).length;
    notice("📝 " + char + ": " + items.length + " line" + (items.length === 1 ? "" : "s") + ", in script order." + (miss ? " " + miss + " not found in the text: you'll read those from the script's words." : " All found in the text.") + " Each records with its scene and tone; Save makes one file.");
  }
  function pkSpan(it) { const c = it.cands[it.k]; if (!c) return null; const chap = B.book.chapters.find(z => z.id === it.chapterId); return chap ? { chap, toks: Prep.tokens(chap), from: c.from, to: c.to } : null; }
  function pkText(it) { const sp = pkSpan(it); return sp ? sp.toks.slice(sp.from, sp.to + 1).map(z => z.w).join(" ") : it.text; }
  function pkCtx(it) { const sp = pkSpan(it); return sp ? sp.toks.slice(Math.max(0, sp.from - 24), sp.from).map(z => z.w).join(" ") : ""; }
  async function pkDir(create) { const b = await Store.studio.getDirectoryHandle(B.book.folder, { create: true }); return b.getDirectoryHandle("my-pickups", { create }); }
  const pkFxKey = it => "lr-mypk-fx-" + B.book.id + "-" + (it.character || "").toLowerCase();

  // ---- the scene and the character, so a pickup isn't a line out of nowhere ----
  // which card a pickup is: the one you picked for it, the one you picked for that label before, else by name or other names
  // (each part of a label like "Misc Female/Sasha"). Nothing found: you pick, and it's remembered for that label.
  const pkCharKey = label => "lr-mypk-char-" + slug(seriesOf(B.book)) + "-" + slug(label);
  function pkCharFor(it) {
    const list = (B.chars && B.chars.list) || []; if (!list.length) return null;
    if (it.charId) { const c = list.find(z => z.id === it.charId); if (c) return c; }
    const lab = (it.character || "").trim(); if (!lab) return null;
    const rem = Store.lsGet(pkCharKey(lab)); if (rem) { const c = list.find(z => z.id === rem); if (c) return c; }
    for (const part of [lab, ...lab.split(/\s*[\/,&|;]\s*|\s+-\s+|\s*\(\s*|\s*\)\s*/)]) { const c = part && charFind(part.trim()); if (c) return c; }
    return null;
  }
  // a couple of paragraphs before the line, its own paragraph with the line marked, and the paragraph after
  function pkScene(it) {
    const sp = pkSpan(it); if (!sp) return null;
    const { toks, from, to } = sp, p0 = toks[from].p, p1 = toks[to].p;
    let a = from; while (a > 0 && toks[a - 1].p >= p0 - 2 && from - a < 220) a--;
    let b = to; while (b < toks.length - 1 && toks[b + 1].p <= p1 + 1 && b - to < 140) b++;
    let h = "<p>", lastP = toks[a].p;
    for (let i = a; i <= b; i++) { const t = toks[i]; if (t.p !== lastP) { h += "</p><p>"; lastP = t.p; } h += (i >= from && i <= to ? `<b class="pk-here">${esc(t.w)}</b>` : esc(t.w)) + " "; }
    return h + "</p>";
  }
  let pkAud = null, pkCtxPlay = null;
  function pkQuiet() { if (pkAud) { try { pkAud.pause(); URL.revokeObjectURL(pkAud.src); } catch (e) {} pkAud = null; } if (pkCtxPlay) { pkCtxPlay.close().catch(() => {}); pkCtxPlay = null; } }
  async function pkPlaySample(c, smId) {
    pkQuiet(); const sm = (c.samples || []).find(z => z.id === smId); if (!sm) return;
    try { const d = await charDir(), f = await (await d.getFileHandle(sm.file)).getFile(), au = new Audio(URL.createObjectURL(f)); pkAud = au; au.onended = () => { if (pkAud === au) pkQuiet(); }; await au.play(); }
    catch (e) { pkQuiet(); toast("That sample's file is missing."); }
  }
  // the chapter as you read it, the few seconds before the line (only where that chapter has your audio with word timing)
  function pkBeforeAt(it) {
    const sp = pkSpan(it); if (!sp) return null; const me = Store.me() || B.readingAs;
    const au = sp.chap.id === B.chap.id ? B.audio : sp.chap.audio && sp.chap.audio[me]; if (!au || !(au.anchors || []).length || !T().hasAudio(au)) return null;
    const t = T().timeOfWord(au, sp.from); return t == null ? null : { au, t, chap: sp.chap };
  }
  async function pkHearBefore(it) {
    pkQuiet(); const at = pkBeforeAt(it); if (!at) return;
    try {
      const from = Math.max(0, at.t - 6), dur = at.t + 0.6 - from;
      const x = at.chap.id === B.chap.id ? await (await mix())(from, dur) : await LRAudio.renderRange(await Store.chapterAudioDir(B.book, at.chap), at.au.tracks.flatMap(tr => tr.clips.filter(c => !c.line)), from, dur);
      const ctx = new AudioContext({ sampleRate: LRAudio.RATE }), buf = ctx.createBuffer(1, x.length, LRAudio.RATE); buf.copyToChannel(x, 0); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); pkCtxPlay = ctx;
      s.onended = () => { if (pkCtxPlay === ctx) pkQuiet(); };
    } catch (e) { pkQuiet(); toast("Couldn't play the chapter around it: " + e.message); }
  }
  function pkCharHtml(it) {
    const list = (B.chars && B.chars.list) || [], c = pkCharFor(it), lab = it.character || "", before = pkBeforeAt(it);
    const pick = list.length ? `<select data-pkx="char" title="Which character card this pickup is (remembered for “${esc(lab || "this line")}”)"><option value="">${c ? "Not " + esc(c.name) + "? Pick…" : "Pick the character…"}</option>${list.map(z => `<option value="${esc(z.id)}" ${c && z.id === c.id ? "selected" : ""}>${esc(z.name)}</option>`).join("")}</select>` : "";
    const hear = before ? `<button class="btn small" data-pkx="before" title="The few seconds of the chapter before this line, as you read it">▶ The scene before it</button>` : "";
    if (!c) return `<div class="pk-char none"><div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><span class="muted small">${list.length ? (lab ? "No card matches “" + esc(lab) + "”." : "Which character is this?") : "No character cards for " + esc(seriesOf(B.book)) + " yet (🎭 Characters, beside the text). Add samples there and they'll play here."}</span>${pick}${hear}</div></div>`;
    return `<div class="pk-char"><div class="row" style="gap:8px;align-items:baseline;flex-wrap:wrap"><b>🎭 ${esc(c.name)}</b>${(c.aka || []).length ? `<span class="small muted">${esc(c.aka.join(", "))}</span>` : ""}<div class="spacer"></div>${pick}</div>
      ${c.desc ? `<div class="small">${esc(c.desc)}</div>` : ""}${c.notes ? `<div class="small muted">${esc(c.notes)}</div>` : ""}
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${(c.samples || []).map(sm => `<button class="btn small" data-pkx="sample" data-v="${esc(sm.id)}">▶ ${esc(sm.label || "Sample")}${sm.dur ? " · " + sm.dur.toFixed(1) + " s" : ""}</button>`).join("") || `<span class="small muted">No samples on this card yet.</span>`}${hear}</div></div>`;
  }
  async function myPkGoTo(k) {
    const it = ((myPk() || {}).items || [])[k]; const sp = it && pkSpan(it); if (!sp) { toast("That line wasn't found in the text."); return; }
    await goHit(chIndex(sp.chap.id), sp.from);
    const ms = $("#ms"); if (ms) for (let i = sp.from; i <= sp.to; i++) { const e = ms.querySelector('.w[data-i="' + i + '"]'); if (e) { e.classList.add("pk-flash"); setTimeout(() => e.classList.remove("pk-flash"), 4000); if (i === sp.from) e.scrollIntoView({ block: "center", behavior: "smooth" }); } }
  }

  async function recordMyPk(k) {
    const L = myPk(); if (!L || !L.items[k] || B.rec) return;
    const it = L.items[k], n = L.items.length;
    await charLoad(); if (!B || B.rec) return;
    const cards = (B.chars.list || []).filter(c => c.fx).map(c => ({ id: "c:" + c.id, label: "🎭 " + c.name, fx: c.fx }));
    const card = pkCharFor(it), cardVoice = card && card.fx ? "c:" + card.id : null;
    pickupRecorder({ id: it.id, text: pkText(it), ctx: pkCtx(it), chapter: (it.chapterTitle || it.chapter) + (it.time ? " · " + it.time : ""), note: it.note, asker: L.char ? "the script" : "your editor" },
      { title: "📝 Pickup " + (k + 1) + " of " + n + (it.character ? " · " + it.character : ""), sendLabel: L.items.some((z, j) => j > k && !z.take) ? "✓ Keep it, next" : "✓ Keep it",
        scene: pkScene(it), extra: () => pkCharHtml(it), voices: cards, onQuiet: pkQuiet,
        onAction: (name, v, api) => {
          if (name === "sample") { const c = pkCharFor(it); if (c) pkPlaySample(c, v); return; }
          if (name === "before") return pkHearBefore(it);
          if (name === "char") { if (!v) return; it.charId = v; if (it.character) Store.lsSet(pkCharKey(it.character), v); setMyPk(L); const c = pkCharFor(it); if (c && c.fx) api.setVoice("c:" + c.id); api.redraw(); renderSide(); }
        },
        voice: it.fx != null && it.fx !== "" ? it.fx : cardVoice || Store.lsGet(pkFxKey(it)),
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
  const pkNameKey = () => { const ch = (myPk() || {}).char; return "lr-mypk-name-" + B.book.id + (ch ? "-" + slug(ch) : ""); };
  function pkDefaultName() {
    const ab = (B.book.title || "Book").split(/\s+/).filter(Boolean).map(w => /^\d+$/.test(w) ? w : w[0].toUpperCase()).join("");
    const ch = (myPk() || {}).char, who = Store.me() || B.readingAs;
    return Store.lsGet(pkNameKey()) || ab + "_" + (ch ? ch.replace(/[^\p{L}\p{N}]+/gu, "") : "Pickups") + "_" + who + "_" + Prep.ymd(new Date());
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
    Store.lsSet(pkNameKey(), base);
    const { y, done, starts } = await buildMyPkFile(), blob = LRBench.wav({ ch: [y], rate: LRAudio.RATE, bits: 24 }), name = base + ".wav";
    let where = "downloaded";
    // the picker opens at each person's own last folder (its id is per person)
    if (window.showDirectoryPicker && !Store.testMode) {
      try { const dir = await window.showDirectoryPicker({ id: ("lr-mypk-" + slug(Store.me() || B.readingAs)).slice(0, 32), mode: "readwrite" }); const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(blob); await w.close(); where = "saved to " + dir.name; }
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
    if (L && !(B.chars && B.chars.loaded) && !B.pkCharsAsked) { B.pkCharsAsked = 1; Store.studioStatus().then(st => st === "ready" && charLoad()).then(() => B && B.side === "tools" && renderSide()).catch(() => {}); }
    // folds away: most pickups go between you two in the Lamp Room; this is for a list someone sends you
    const fk = "lr-mypk-open-" + B.book.id, fo = Store.lsGet(fk), open = fo != null ? fo === "1" : !!(L && L.items.length);
    const n0 = L ? L.items.length : 0, r0 = L ? L.items.filter(z => z.take).length : 0;
    const head = `<b class="lnk" data-p="mypk:fold" title="${open ? "Fold it away" : "Paste a pickup list someone sent you"}">${open ? "▾" : "▸"} 📝 My pickup list</b>${L ? ` <span class="small muted">${r0} of ${n0} recorded</span>` : ` <span class="small muted">for a list someone sends you</span>`}`;
    if (!open) return `<div class="bd-sec">${head}</div>`;
    if (!L) return `<div class="bd-sec">${head}<div class="stu-note">Paste the list your editor sent (straight from the sheet is fine: chapter, time, character, "the line"). Each line is found in the manuscript, you record them one after another, and they go back as one file, in order. Your chapters aren't touched.</div>
      <textarea class="stu-in" id="mypk-paste" rows="5" style="width:100%;margin-top:6px" placeholder="Ch. 08 → 0:16:22 → Misc. Female → &quot;That isn't fair&quot;"></textarea>
      <div class="fx-chips" style="margin-top:6px"><button class="stu-btn stu-rec" data-p="mypk:read">Read the list</button></div>${pkScriptButtons(false)}</div>`;
    const n = L.items.length, rec = L.items.filter(z => z.take).length, dis = B.rec ? "disabled" : "";
    return `<div class="bd-sec">${head}
      <div class="fx-chips" style="margin-top:6px">${rec < n ? `<button class="stu-btn stu-rec" data-p="mypk:go" ${dis}>● Record ${rec ? "the rest" : "them"} in order</button>` : ""}</div>
      <div class="mypk-list">${L.items.map((it, k) => { const found = it.cands.length, txt = pkText(it);
        return `<div class="co-line ${it.take ? "placed" : found ? "" : "slot"}"><span class="n">${it.take ? "✓" : found ? k + 1 : "?"}</span><span><b>${esc(it.chapterTitle || it.chapter || "No chapter")}</b>${it.time ? " · " + esc(it.time) : ""}${it.character ? " · " + esc(it.character) : ""}${(() => { const c = pkCharFor(it); return c && slug(c.name) !== slug(it.character || "") ? ` <span class="small muted">(🎭 ${esc(c.name)})</span>` : ""; })()}<br>${esc(qt(short(txt, 16)))}
          ${!found ? `<br><i class="warn-t">Not found in ${it.chapterTitle ? "that chapter" : "the book"}: you'll read it from the list.</i>` : found > 1 ? `<br><i class="small muted">${found} places say this: using ${it.k + 1} of ${found}${it.k === 0 ? " (nearest the time)" : ""}</i>` : ""}${it.note ? `<br><i class="small muted">${esc(it.note)}</i>` : ""}</span>
          <span class="fx-chips">${found ? `<button class="stu-btn" data-p="mypk:goto:${k}" title="Open it in the text">📖</button>` : ""}${found > 1 ? `<button class="stu-btn" data-p="mypk:alt:${k}" title="Another place in the chapter that says this">↻</button>` : ""}<button class="stu-btn ${it.take ? "" : "stu-rec"}" data-p="mypk:rec:${k}" ${dis}>${it.take ? "Redo" : "●"}</button>${it.take ? `<button class="stu-btn" data-p="mypk:play:${k}">▶ ${it.take.dur.toFixed(1)} s</button>` : ""}<button class="stu-btn quiet" data-p="mypk:del:${k}" title="Take it off the list">✕</button></span></div>`; }).join("")}</div>
      ${rec ? `<div class="mypk-out"><label class="small">File name<input class="stu-in" id="mypk-name" value="${esc((L.file || "").replace(/\.wav$/, "") || pkDefaultName())}"></label>
        <div class="fx-chips" style="margin-top:6px"><button class="stu-btn stu-rec" data-p="mypk:save" ${dis}>💾 Save the pickups file${rec < n ? " (" + rec + " of " + n + ")" : ""}</button><button class="stu-btn" data-p="mypk:copy">📋 Copy the list for the sheet</button><label class="small"><input type="checkbox" id="mypk-head"> header row</label></div>
        <div class="stu-note">One WAV, the pickups in this order with ${MYPK_GAP} s of silence between. The list gives each one's chapter, time, character, line and where it starts in the file.${L.sent ? " Last saved " + new Date(L.sent).toLocaleString() + "." : ""}</div></div>` : ""}
      <details class="small" style="margin-top:6px"><summary>Add more, or start over</summary><textarea class="stu-in" id="mypk-paste" rows="3" style="width:100%;margin-top:4px" placeholder="Paste more lines to add"></textarea>
        <div class="fx-chips" style="margin-top:4px"><button class="stu-btn" data-p="mypk:add">Add them</button><div class="spacer"></div><button class="stu-btn quiet" data-p="mypk:clear">Clear the list</button></div>${pkScriptButtons(true)}</details></div>`;
  }
  async function myPkAct(x, y, z0) {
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
      case "goto": return myPkGoTo(+y);
      case "sc": { const sc = ((B.book.cues && B.book.cues.scripts) || []).find(z => z.id === y); if (!sc) return; if (L && L.items.length && z0 !== "add" && !confirm("Replace your pickup list with " + sc.char + "'s lines?" + (L.items.some(z => z.take) ? " Its recordings go too (save the pickups file first if you need it)." : ""))) return; if (L && z0 !== "add") for (const it of L.items) if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} } return pkLoadScript(sc, z0 === "add"); }
      case "scfile": {
        const f = await new Promise(res => { const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".docx"; inp.onchange = () => res(inp.files[0]); inp.click(); }); if (!f) return;
        let sc; try { sc = LRCues.parse(await window.readDocx(await f.arrayBuffer(), {}), f.name); } catch (e) { return toast("Couldn't read that file: " + e.message); }
        if (!sc.lines.length) return toast("No lines found. A character script has a chapter heading, then NAME, (tone) and the line.");
        if (L && L.items.length && z0 !== "add" && !confirm("Replace your pickup list with " + sc.char + "'s lines?" + (L.items.some(z => z.take) ? " Its recordings go too (save the pickups file first if you need it)." : ""))) return;
        if (L && z0 !== "add") for (const it of L.items) if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} }
        return pkLoadScript(sc, z0 === "add");
      }
      case "fold": { const fk = "lr-mypk-open-" + B.book.id, fo = Store.lsGet(fk), open = fo != null ? fo === "1" : !!(L && L.items.length); Store.lsSet(fk, open ? "0" : "1"); return renderSide(); }
      case "play": return playMyPk(+y);
      case "alt": { const it = L.items[+y]; it.k = (it.k + 1) % it.cands.length; setMyPk(L); return renderSide(); }
      case "del": { const it = L.items[+y]; if (it.take && !confirm("Take “" + short(pkText(it), 8) + "” off the list? Its recording goes too.")) return; L.items.splice(+y, 1); if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} } setMyPk(L); return renderSide(); }
      case "clear": { if (!confirm("Clear your pickup list? " + (L.items.some(z => z.take) ? "Its recordings go too (save the pickups file first if you need it)." : ""))) return;
        for (const it of L.items) if (it.take) { try { await (await pkDir(false)).removeEntry(it.take.file); } catch (e) {} } setMyPk(null); return renderSide(); }
      case "save": return saveMyPkFile().catch(e => toast("Couldn't save it: " + e.message));
      case "copy": return copyMyPkList();
    }
  }
