/* The Lamp Room — ElevenLabs: your own cloned voices, for text to speech in the Booth (a whole chapter or essay, or just
   a few words: a French name, a term in another language) and the Voice Library that keeps them.
   The API key stays in this browser on this computer (never in the Library or the shared folder), like Auphonic's.
   Voice cards (which clone is whose, its settings) live in the shared settings, per person: no key in them. */
(function () {
  "use strict";
  const API = "https://api.elevenlabs.io", KEY = "lr-eleven-key", FMT = "lr-eleven-fmt", SUB = "lr-eleven-sub";
  const ls = { get: k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
  const key = () => ls.get(KEY), setKey = k => ls.set(KEY, (k || "").trim());
  const MODELS = [
    ["eleven_v4", "v4: the newest and best; [whispers], [sighs]… in square brackets direct the delivery (and you can name the language)"],
    ["eleven_multilingual_v2", "Multilingual v2: the most natural for narration; picks up French, Japanese… by itself"],
    ["eleven_v3", "v3: the most expressive (and you can name the language)"],
    ["eleven_flash_v2_5", "Flash v2.5: half the credits, a little flatter"]];
  const LANGS = [["", "By itself"], ["en", "English"], ["fr", "French"], ["de", "German"], ["es", "Spanish"], ["it", "Italian"], ["pt", "Portuguese"], ["ja", "Japanese"], ["zh", "Chinese"], ["ko", "Korean"], ["el", "Greek"], ["ar", "Arabic"], ["he", "Hebrew"], ["hi", "Hindi"], ["ru", "Russian"], ["nl", "Dutch"], ["pl", "Polish"], ["sv", "Swedish"], ["tr", "Turkish"]];
  const takesLanguage = m => m !== "eleven_multilingual_v2";      // multilingual v2 works the language out for itself
  const isV4 = m => /^eleven_v4/.test(m || "");

  function fail(status, j) {
    const d = j && (j.detail || j);
    const msg = d && (d.message || d.status || (typeof d === "string" ? d : ""));
    if (status === 401) return new Error("ElevenLabs didn't accept the API key. Check it in Settings ▸ This computer ▸ ElevenLabs.");
    if (status === 429) return new Error("ElevenLabs is busy (too many at once). Wait a moment and try again.");
    if (d && /quota|credits|character_limit/i.test(JSON.stringify(d))) return new Error("Not enough ElevenLabs credits left this month for that.");
    return Object.assign(new Error("ElevenLabs: " + (msg || status)), { status, detail: d });
  }
  async function call(path, opts) {
    let res;
    try { res = await fetch(API + path, Object.assign({}, opts, { headers: Object.assign({ "xi-api-key": key() }, (opts || {}).headers || {}) })); }
    catch (e) { throw new Error("Couldn't reach ElevenLabs (" + e.message + ")."); }
    if (!res.ok) { let j = null; try { j = await res.json(); } catch (e) {} throw fail(res.status, j); }
    return res;
  }
  // the account: plan and credits this month
  async function subscription() {
    const j = await (await call("/v1/user/subscription")).json();
    const s = { tier: j.tier || "", used: j.character_count || 0, limit: j.character_limit || 0, resets: j.next_character_count_reset_unix || null };
    const was = cachedSub(); if (!was || was.tier !== s.tier) ls.set(FMT, "");        // a new plan: try uncompressed again
    ls.set(SUB, JSON.stringify(s)); return s;
  }
  const cachedSub = () => { try { return JSON.parse(ls.get(SUB) || "null"); } catch (e) { return null; } };
  async function voices() {
    const j = await (await call("/v1/voices")).json();
    return (j.voices || []).map(v => ({ voiceId: v.voice_id, name: v.name, category: v.category || "" }));
  }

  // ---------- the Voice Library: cards per person ----------
  const me = () => Store.me() || "";
  function cards(who) { const all = (Store.settings.elevenVoices || {}); return (all[who || me()] || []).slice(); }
  function saveCards(list, who) { Store.settings.elevenVoices = Object.assign({}, Store.settings.elevenVoices || {}, { [who || me()]: list }); Store.saveSettings(); }
  const card = id => cards().find(c => c.id === id) || null;
  function newCard(v) {
    return { id: Prep.uid(), name: v.name, voiceId: v.voiceId, owner: me(), character: "", series: "", notes: "",
      model: "eleven_v4", stability: 0.5, similarity: 0.75, style: 0, speed: 1, boost: true, fx: "" };
  }

  // ---------- speaking ----------
  // the book's say-as list: names and terms respelled for the voice ("Kaelthas" → "Kale-thoss")
  function sayAs(text, list) {
    for (const r of list || []) { if (!r.word || !r.say) continue; const w = r.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); text = text.replace(new RegExp("(^|[^\\p{L}\\p{N}])" + w + "(?=$|[^\\p{L}\\p{N}])", "giu"), (m, p) => p + r.say); }
    return text;
  }
  const cost = (text, model) => Math.ceil(String(text || "").length * (model === "eleven_flash_v2_5" ? 0.5 : 1));
  // text → audio at the Booth's rate (Float32Array, mono). opts: { card, language, previous, next }
  async function speak(text, opts) {
    const c = opts.card; if (!c || !c.voiceId) throw new Error("Choose a voice first (Settings ▸ This computer ▸ ElevenLabs ▸ Voice Library).");
    const model = c.model || "eleven_v4", v4 = isV4(model);
    // v4 takes only stability and similarity (no style or speed), and directions go in the text itself as [tags]
    const body = { text, model_id: model,
      voice_settings: v4 ? { stability: +c.stability, similarity_boost: +c.similarity } : { stability: +c.stability, similarity_boost: +c.similarity, style: +c.style, use_speaker_boost: !!c.boost, speed: +c.speed || 1 } };
    if (opts.previous && !v4) body.previous_text = opts.previous.slice(-600);
    if (opts.next && !v4) body.next_text = opts.next.slice(0, 600);
    if (opts.language && takesLanguage(body.model_id)) body.language_code = opts.language;
    let fmt = ls.get(FMT) || "pcm_44100";
    const go = f => call("/v1/text-to-speech/" + encodeURIComponent(c.voiceId) + "?output_format=" + f, { method: "POST", headers: { "Content-Type": "application/json", Accept: "audio/*" }, body: JSON.stringify(body) });
    let res;
    try { res = await go(fmt); }
    catch (e) { if (fmt === "pcm_44100" && (e.status === 403 || e.status === 422 || e.status === 400) && /format|pcm|tier|plan|subscription/i.test(JSON.stringify(e.detail || e.message))) { fmt = "mp3_44100_192"; ls.set(FMT, fmt); res = await go(fmt); } else throw e; }
    const buf = await res.arrayBuffer();
    return { x: await toBooth(buf, fmt), fmt };
  }
  // ElevenLabs' raw 44.1 kHz PCM or its MP3, into the Booth's 48 kHz
  async function toBooth(buf, fmt) {
    const R = LRAudio.RATE;
    if (/^pcm_/.test(fmt)) {
      const sr = +fmt.split("_")[1], n = buf.byteLength >> 1, dv = new DataView(buf), x = new Float32Array(n);
      for (let i = 0; i < n; i++) x[i] = dv.getInt16(i * 2, true) / 32768;
      if (sr === R) return x;
      const oc = new OfflineAudioContext(1, Math.ceil(n * R / sr), R), ab = oc.createBuffer(1, n, sr); ab.copyToChannel(x, 0);
      const src = oc.createBufferSource(); src.buffer = ab; src.connect(oc.destination); src.start();
      return (await oc.startRendering()).getChannelData(0).slice();
    }
    const ab = await new OfflineAudioContext(1, 1, R).decodeAudioData(buf);
    return ab.getChannelData(0).slice();
  }
  // trim the silence ElevenLabs leaves at the ends, keeping a breath of room
  function trim(x) {
    const R = LRAudio.RATE, th = 0.004; let a = 0, b = x.length - 1;
    while (a < b && Math.abs(x[a]) < th) a++; while (b > a && Math.abs(x[b]) < th) b--;
    a = Math.max(0, a - Math.round(R * 0.04)); b = Math.min(x.length - 1, b + Math.round(R * 0.12));
    const y = x.slice(a, b + 1), f = Math.min(y.length >> 1, Math.round(R * 0.008));
    for (let k = 0; k < f; k++) { y[k] *= k / f; y[y.length - 1 - k] *= k / f; }
    return y;
  }

  // ---------- History: what's been generated on the account (kept by ElevenLabs until deleted) ----------
  async function historyOlderThan(days, onP) {
    const cut = days > 0 ? Date.now() / 1000 - days * 86400 : Infinity, out = []; let after = null, pages = 0;
    do {
      const j = await (await call("/v1/history?page_size=1000" + (after ? "&start_after_history_item_id=" + encodeURIComponent(after) : ""))).json();
      for (const h of j.history || []) if ((h.date_unix || 0) < cut) out.push({ id: h.history_item_id, date: h.date_unix, chars: (h.text || "").length, voice: h.voice_name || "" });
      after = j.has_more ? j.last_history_item_id : null; onP && onP(out.length); pages++;
    } while (after && pages < 50);
    return out;
  }
  async function deleteHistory(ids, onP) {
    let n = 0;
    for (const id of ids) { try { await call("/v1/history/" + encodeURIComponent(id), { method: "DELETE" }); n++; } catch (e) { if (e.status === 401) throw e; } onP && onP(n, ids.length); }
    return n;
  }

  window.LREleven = { historyOlderThan, deleteHistory, key, setKey, subscription, cachedSub, voices, cards, saveCards, card, newCard, speak, sayAs, cost, trim, MODELS, LANGS, takesLanguage, isV4, format: () => ls.get(FMT) || "pcm_44100" };
})();
