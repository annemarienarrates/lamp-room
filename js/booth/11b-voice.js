/* booth/11b-voice.js — 🗣 Voice: text to speech with your own cloned voices (ElevenLabs).
   Part of the Booth. The parts are joined in order into js/booth.js by dev/tools/build_booth.py:
   they share one scope, so a function here can call any function in another part. */
  // ======================= 🗣 Voice: your clones =======================
  // Two ways in. Corrections: select a few words in the text (a French name, a term), 🗣 in the pop, and the clone says
  // them; Replace the selection on the waveform (it closes up to fit) or drop them in at the playhead. Or the whole
  // chapter or essay: each reader's lines in that reader's voice, paragraph by paragraph, onto the timeline.
  // What the clone says never counts as your words; it's marked on the clip (c.ai).
  const V = () => (B.voice = B.voice || { text: "", from: null, to: null, card: null, lang: "", takes: [], pick: 0, busy: false, map: {}, stop: false });
  const vCards = () => (window.LREleven ? LREleven.cards() : []);
  const sayList = () => (B.book.sayAs = B.book.sayAs || []);
  function voiceForReader(r) { const v = V(); if (v.map[r] && vCards().some(c => c.id === v.map[r])) return v.map[r];
    const cs = vCards(), byOwner = cs.find(c => Store.samePerson(c.owner, r) && !c.character), any = cs.find(c => Store.samePerson(c.owner, Store.me() || B.readingAs)) || cs[0];
    return (byOwner || any || {}).id || null; }
  // select words in the text → 🗣 → here, with them filled in
  function voiceFromText(from, to) {
    const v = V(); v.from = from; v.to = to; v.text = B.toks.slice(from, to + 1).map(t => t.w).join(" ");
    const r = Prep.readerOf(B.toks[from].part, B.chap, B.book); v.card = v.card || voiceForReader(r); v.takes = []; v.pick = 0;
    B.side = "tools"; B.tab = "voice"; renderSide(); layout();
  }
  // the waveform selection over where those words are read now (from the timing the follower kept)
  function selectWhereRead() {
    const v = V(); if (v.from == null) return toast("Select the words in the text first.");
    const a = T().timeOfWord(B.audio, v.from), b = T().timeOfWord(B.audio, v.to + 1);
    if (a == null) return toast("The Lamp Room doesn't know where those words are read yet: drag across them on the waveform.");
    B.sel = { a: Math.max(0, a - 0.15), b: b != null && b > a ? b : a + 0.4 * (v.to - v.from + 1) }; B.playhead = B.sel.a; renderTransport(); drawWave(); renderSide();
  }
  async function withFx(x, card) {
    const pr = card && card.fx && (Store.settings.fxPresets || {})[card.fx]; if (!pr) return x;
    const R = LRAudio.RATE, armed = pr.armed || [], tail = LRFx.tailOf(armed), y0 = new Float32Array(x.length + Math.round(tail * R)); y0.set(x);
    let y = armed.length ? await LRFx.runList(armed, y0, R) : y0; const ch = LRFx.chainOf(pr);
    if (LRFx.chainActive(ch)) { y = Float32Array.from(y); new LRFx.Chain(ch, R).process(y); }
    return y;
  }
  async function voiceSpeak(text, card, opts) {
    const said = LREleven.sayAs(text, sayList());
    const { x } = await LREleven.speak(said, Object.assign({ card, language: V().lang }, opts || {}));
    return withFx(LREleven.trim(x), card);
  }
  async function voiceGenerate() {
    const v = V(), card = LREleven.card(v.card); if (!card) return toast("Choose a voice.");
    const text = (v.text || "").trim(); if (!text) return toast("Type the words, or select them in the text.");
    v.busy = true; renderSide();
    try {
      const prev = v.from != null ? B.toks.slice(Math.max(0, v.from - 40), v.from).map(t => t.w).join(" ") : "", next = v.to != null ? B.toks.slice(v.to + 1, v.to + 41).map(t => t.w).join(" ") : "";
      const x = await voiceSpeak(text, card, { previous: prev, next });
      v.takes.unshift({ x, text, card: card.id, name: card.name, dur: x.length / LRAudio.RATE }); v.takes = v.takes.slice(0, 4); v.pick = 0;
      LREleven.subscription().catch(() => {});
    } catch (e) { toast(e.message); } finally { v.busy = false; renderSide(); }
  }
  let vPlayer = null;
  function voicePlay(k) {
    const t = V().takes[k]; if (!t) return; try { vPlayer && vPlayer.stop(); } catch (e) {}
    const ac = vPlayer && vPlayer.context && vPlayer.context.state !== "closed" ? vPlayer.context : new AudioContext(), ab = ac.createBuffer(1, t.x.length, LRAudio.RATE); ab.copyToChannel(t.x, 0);
    vPlayer = ac.createBufferSource(); vPlayer.buffer = ab; vPlayer.connect(ac.destination); vPlayer.start();
  }
  async function writeTts(x) {
    const d = await dir(), name = "tts-" + Prep.uid() + ".wav", w = await LRAudio.WavWriter.create(d, name, LRAudio.RATE); w.push(x); await w.close();
    return { file: name, dur: x.length / LRAudio.RATE };
  }
  // put the picked take in: over the selection (closes up to fit), or in at the playhead (opens room for it)
  async function voicePlace(how) {
    const v = V(), t = v.takes[v.pick]; if (!t || B.rec || B.busy) return;
    if (how === "replace" && !B.sel) return toast("Drag across the part to replace on the waveform first (or press Select where it's read now).");
    if (!(await ensureStudio())) return;
    const ti = Math.min(B.track || 0, B.audio.tracks.length - 1), f = await writeTts(t.x), ai = { voice: t.name, text: t.text.slice(0, 200) };
    pushUndo();
    let at;
    if (how === "replace") { at = B.sel.a; T().deleteRange(B.audio, B.sel.a, B.sel.b); }
    else at = Math.min(B.playhead || 0, len());
    T().insertGap(B.audio, at, f.dur);
    T().overwrite(B.audio, ti, [{ file: f.file, off: 0, dur: f.dur, at: 0, ai }], at);
    if (how === "replace" && Store.lsGet("lr-matchlvl") !== "0") { try { await matchLevel({ file: f.file, start: at }, at + f.dur); } catch (e) {} }
    B.sel = null; B.playhead = at; edited(); drawWave(); renderSide();
    toast("🗣 In, in " + t.name + "'s voice. Undo takes it out.");
  }
  // the whole chapter: each reader's lines, paragraph by paragraph, in that reader's voice
  function voiceRuns() {
    const runs = []; let cur = null;
    B.toks.forEach((t, i) => { const r = Prep.readerOf(t.part, B.chap, B.book);
      if (!cur || cur.r !== r || cur.p !== t.p) { cur = { r, p: t.p, from: i, to: i, w: [] }; runs.push(cur); }
      cur.to = i; cur.w.push(t.w); });
    return runs.map(x => Object.assign(x, { text: x.w.join(" ") }));
  }
  function voiceChapterCost() { const v = V(); return voiceRuns().reduce((n, x) => { const c = LREleven.card(voiceForReader(x.r)); return n + LREleven.cost(LREleven.sayAs(x.text, sayList()), c && c.model); }, 0); }
  async function voiceChapter() {
    const v = V(), runs = voiceRuns(); if (!runs.length || B.rec || B.busy || !(await ensureStudio())) return;
    const miss = [...new Set(runs.map(x => x.r))].filter(r => !LREleven.card(voiceForReader(r))); if (miss.length) return toast("Choose a voice for " + miss.map(nm).join(", ") + ".");
    const cost = voiceChapterCost(), sub = LREleven.cachedSub(), left = sub && sub.limit ? sub.limit - sub.used : null;
    if (!confirm("Voice “" + B.chap.title + "” with your clone" + (new Set(runs.map(x => x.r)).size > 1 ? "s" : "") + "?\n\n" + runs.length + " passage" + (runs.length === 1 ? "" : "s") + ", about " + cost.toLocaleString() + " credits" + (left != null ? " (you have " + left.toLocaleString() + " left this month)" : "") + ".\n\nIt goes in after anything already on the timeline. Undo takes it all out.")) return;
    pushUndo(); v.busy = true; v.stop = false; B.busy = "voice"; renderSide();
    let at = len() ? len() + 0.8 : 0.5, n = 0;
    try {
      for (let k = 0; k < runs.length; k++) {
        if (v.stop) break;
        const x = runs[k], card = LREleven.card(voiceForReader(x.r)), gap = k && runs[k - 1].p !== x.p ? 0.9 : k ? 0.35 : 0;
        busyNote("🗣 Voicing " + (k + 1) + " of " + runs.length + "…");
        const y = await voiceSpeak(x.text, card, { previous: k ? runs[k - 1].text : "", next: runs[k + 1] ? runs[k + 1].text : "" });
        const f = await writeTts(y), ti = voiceTrack(x.r); at += gap;
        T().overwrite(B.audio, ti, [{ file: f.file, off: 0, dur: f.dur, at: 0, ai: { voice: card.name, text: x.text.slice(0, 200) } }], at);
        at += f.dur; n++;
        if (n % 5 === 0) { Store.saveBook(B.book); drawWave(); }
      }
    } catch (e) { toast(e.message + (n ? " (" + n + " passage" + (n === 1 ? "" : "s") + " are in; Undo takes them out)" : "")); }
    finally { v.busy = false; B.busy = null; busyNote(""); edited(); drawWave(); renderSide(); LREleven.subscription().catch(() => {}); }
    if (n) toast("🗣 " + n + " passage" + (n === 1 ? "" : "s") + " voiced" + (v.stop ? " (stopped)" : "") + ". Undo takes them out.");
  }
  // a reader's track: one named after them, or the track you're on
  function voiceTrack(r) { const ts = trackSet(); const k = ts.findIndex(t => t && t.name && Store.samePerson(t.name, nm(r))); return k >= 0 && k < B.audio.tracks.length ? k : Math.min(B.track || 0, B.audio.tracks.length - 1); }

  function voiceTabHtml() {
    if (!window.LREleven || !LREleven.key()) return `<div class="bd-sec"><b>🗣 Voice</b><div class="stu-note">Add your ElevenLabs key in Settings ▸ This computer ▸ ElevenLabs, then your clone to the Voice Library.</div></div>`;
    const cs = vCards(), v = V(); if (!cs.length) return `<div class="bd-sec"><b>🗣 Voice</b><div class="stu-note">No voices in your Voice Library yet: Settings ▸ This computer ▸ ElevenLabs ▸ Load my voices.</div></div>`;
    if (!v.card || !LREleven.card(v.card)) v.card = voiceForReader(Prep.readerOf("n", B.chap, B.book));
    const card = LREleven.card(v.card), sub = LREleven.cachedSub(), dis = v.busy || B.rec ? "disabled" : "";
    const opt = (id, sel) => cs.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}${c.character ? " · " + esc(c.character) : ""}</option>`).join("");
    const t = v.takes[v.pick], readers = [...new Set(voiceRuns().map(x => x.r))];
    let h = `<div class="bd-sec"><b>Just these words</b><div class="stu-note">Select words in the text and press 🗣 in the pop, or type them here. Then hear it, and put it in.</div>
      <div class="row" style="gap:6px;margin-top:6px"><label class="small" style="flex:1">Voice<select class="stu-sel" data-vset="card" ${dis}>${opt(null, v.card)}</select></label>
        <label class="small">Language<select class="stu-sel" data-vset="lang" ${dis} title="${card && !LREleven.takesLanguage(card.model) ? "Multilingual v2 works the language out by itself" : "Name the language if it guesses wrong"}">${LREleven.LANGS.map(([k, l]) => `<option value="${k}" ${k === v.lang ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <textarea class="stu-in" data-vset="text" rows="3" style="width:100%;margin-top:6px" placeholder="${card && LREleven.isV4(card.model) ? "The words to say. Direct them with [tags]: [whispers] Stay close. [sighs] Fine." : "The words to say, e.g. “la belle époque”"}" ${dis}>${esc(v.text)}</textarea>
      <div class="fx-chips" style="margin-top:6px"><button class="stu-btn stu-rec" data-p="v:gen" ${dis}>${v.busy ? "Asking ElevenLabs…" : v.takes.length ? "↻ Another take" : "🗣 Say it"}</button><span class="small muted">≈ ${LREleven.cost(LREleven.sayAs(v.text || "", sayList()), card && card.model).toLocaleString()} credits</span></div>
      ${v.takes.length ? `<div class="vo-takes">${v.takes.map((z, k) => `<label class="vo-take ${k === v.pick ? "on" : ""}"><input type="radio" name="vo-pick" data-vpick="${k}" ${k === v.pick ? "checked" : ""}> <button class="stu-btn" data-p="v:play:${k}">▶</button> <span class="small">${esc(z.name)} · ${z.dur.toFixed(1)} s</span></label>`).join("")}</div>
        <div class="fx-chips" style="margin-top:6px">${v.from != null ? `<button class="stu-btn" data-p="v:where" ${dis}>Select where it's read now</button>` : ""}
          <button class="stu-btn ${B.sel ? "stu-rec" : ""}" data-p="v:replace" ${dis} title="${B.sel ? "Replaces " + (B.sel.b - B.sel.a).toFixed(1) + " s and closes up to fit" : "Drag across the part to replace on the waveform first"}">Replace the selection</button>
          <button class="stu-btn" data-p="v:insert" ${dis}>Put it in at the playhead</button></div>
        <div class="stu-note">On the track you're on (${esc((trackSet()[B.track || 0] || {}).name || "Track " + ((B.track || 0) + 1))}). Replacing matches the loudness around it. ${t ? "" : ""}</div>` : ""}</div>`;
    h += `<div class="bd-sec"><b>Say-as list</b> <span class="small muted">(this book)</span><div class="stu-note">Names and terms respelled the way the voice should say them, applied every time.</div>
      ${sayList().map((r, k) => `<div class="vo-say"><input class="stu-in" data-vsay="word:${k}" value="${esc(r.word)}" placeholder="Written"><span>→</span><input class="stu-in" data-vsay="say:${k}" value="${esc(r.say)}" placeholder="Say it as"><button class="stu-btn quiet" data-p="v:saydel:${k}" title="Remove">✕</button></div>`).join("")}
      <div class="fx-chips" style="margin-top:4px"><button class="stu-btn" data-p="v:sayadd">＋ Add a word</button></div></div>`;
    h += `<div class="bd-sec"><b>The whole chapter</b><div class="stu-note">Every line in its reader's voice, paragraph by paragraph, after anything already on the timeline. Splice, even out pauses and proof it like any other take.</div>
      ${readers.map(r => `<label class="small" style="display:flex;gap:6px;align-items:center;margin-top:4px"><span style="min-width:90px">${esc(nm(r))}</span><select class="stu-sel" data-vmap="${esc(r)}" ${dis} style="flex:1">${opt(null, voiceForReader(r))}</select></label>`).join("")}
      <div class="fx-chips" style="margin-top:6px">${B.busy === "voice" ? `<button class="stu-btn" data-p="v:stop">Stop after this passage</button>` : `<button class="stu-btn stu-rec" data-p="v:chapter" ${dis}>🗣 Voice this chapter</button>`}<span class="small muted">≈ ${voiceChapterCost().toLocaleString()} credits${sub && sub.limit ? " · " + (sub.limit - sub.used).toLocaleString() + " left this month" : ""}</span></div></div>`;
    return h;
  }
  function voiceAct(x, y) {
    const v = V();
    switch (x) {
      case "gen": return voiceGenerate();
      case "play": return voicePlay(+y);
      case "where": return selectWhereRead();
      case "replace": return voicePlace("replace");
      case "insert": return voicePlace("insert");
      case "chapter": return voiceChapter();
      case "stop": v.stop = true; return;
      case "sayadd": sayList().push({ word: v.text && v.text.split(/\s+/).length <= 3 ? v.text.trim() : "", say: "" }); Store.saveBook(B.book); return renderSide();
      case "saydel": sayList().splice(+y, 1); Store.saveBook(B.book); return renderSide();
    }
  }
  function voiceChange(t) {
    const v = V();
    if (t.dataset.vset) { v[t.dataset.vset] = t.value; if (t.dataset.vset === "text") { v.from = v.to = null; } if (t.dataset.vset !== "text") renderSide(); return true; }
    if (t.dataset.vpick != null) { v.pick = +t.dataset.vpick; renderSide(); return true; }
    if (t.dataset.vmap) { v.map[t.dataset.vmap] = t.value; renderSide(); return true; }
    if (t.dataset.vsay) { const [f, k] = t.dataset.vsay.split(":"); const r = sayList()[+k]; if (r) { r[f] = t.value.trim(); Store.saveBook(B.book); } return true; }
    return false;
  }
