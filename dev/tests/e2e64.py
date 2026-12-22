# ElevenLabs (faked): the key and Voice Library in Settings; in the Booth, select words → 🗣 Say it with my clone → a take
# (PCM refused below Pro, so it falls back to MP3), Put it in at the playhead / Replace the selection, the say-as list
# respells, Undo, and the whole chapter in passages; what the clone says never counts as words.
from _env import *
import asyncio, subprocess, sys, json, struct, math
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8664","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8664/index.html?test"
def wav(secs, rate=44100):
  n = int(secs*rate); pad = int(0.3*rate); d = bytearray()
  for i in range(n + 2*pad):
    v = 0 if i < pad or i >= pad+n else int(8000*math.sin(i/7))
    d += struct.pack("<h", v)
  return b"RIFF" + struct.pack("<I", 36+len(d)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate*2, 2, 16) + b"data" + struct.pack("<I", len(d)) + bytes(d)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    calls = []; tiers = ["creator"]
    async def api(route):
      r = route.request; u = r.url; calls.append((r.method, u, r.post_data))
      if r.headers.get("xi-api-key") != "sk-test": return await route.fulfill(status=401, json={"detail": {"status": "invalid_api_key"}})
      if "/v1/user/subscription" in u: return await route.fulfill(json={"tier": tiers[-1], "character_count": 1000, "character_limit": 121000})
      if "/v1/history" in u and r.method == "GET": return await route.fulfill(json={"history": [{"history_item_id": "h1", "date_unix": 1000, "text": "old"}, {"history_item_id": "h2", "date_unix": 2000, "text": "old too"}, {"history_item_id": "h3", "date_unix": 4102444800, "text": "new"}], "has_more": False, "last_history_item_id": "h3"})
      if "/v1/history/" in u and r.method == "DELETE": return await route.fulfill(json={"status": "ok"})
      if "/v1/voices" in u: return await route.fulfill(json={"voices": [{"voice_id": "vAnne", "name": "Anne clone", "category": "cloned"}, {"voice_id": "vStock", "name": "Rachel", "category": "premade"}]})
      if "/v1/text-to-speech/" in u:
        if "pcm_44100" in u: return await route.fulfill(status=403, json={"detail": {"status": "output_format_not_allowed", "message": "pcm_44100 needs the Pro tier"}})
        text = json.loads(r.post_data)["text"]; return await route.fulfill(body=wav(min(6, 0.05*len(text) + 0.3)), headers={"Content-Type": "audio/mpeg", "Access-Control-Allow-Origin": "*"})
      await route.fulfill(status=404, json={})
    await ctx.route("https://api.elevenlabs.io/**", api)
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create"); await pg.fill("#it","Tidewater"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    # Settings: key, check, Voice Library
    await pg.goto(U+"#/settings?tab=computer"); await pg.wait_for_selector("#elvkey")
    await pg.fill("#elvkey", "sk-wrong"); await pg.click("#elvsave"); await pg.wait_for_timeout(500)
    bad = await pg.inner_text("#elvstat"); print("wrong key:", bad)
    if "didn't accept" not in bad: ERR.append("a wrong key should say so")
    await pg.fill("#elvkey", "sk-test"); await pg.click("#elvsave"); await pg.wait_for_selector("#elvpick"); st = await pg.inner_text("#elvstat"); print("status:", st)
    if "creator" not in st or "1,000 of 121,000" not in st: ERR.append("status should show the plan and credits")
    if await pg.evaluate("JSON.stringify(Store.settings).includes('sk-test')"): ERR.append("the key must never be in the shared settings")
    await pg.focus("#elvpick"); await pg.wait_for_timeout(500)
    opts = await pg.evaluate("[...document.querySelectorAll('#elvpick optgroup')].map(g=>g.label+': '+[...g.children].map(o=>o.textContent).join(','))"); print("voices:", opts)
    await pg.select_option("#elvpick", "vAnne"); await pg.click("#elvadd"); await pg.wait_for_selector(".elv-card")
    await pg.evaluate("document.querySelector('.elv-card').open=true"); cid = await pg.evaluate("LREleven.cards()[0].id")
    await pg.fill(f"[data-elv='stability:{cid}']", "0.35"); await pg.dispatch_event(f"[data-elv='stability:{cid}']", "change"); await pg.wait_for_timeout(200)
    if await pg.evaluate("LREleven.cards()[0].stability") != 0.35: ERR.append("card settings should save")
    # the Booth
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    words0 = await pg.evaluate("JSON.stringify(Booth.state.counts[Booth.state.ci])")
    bar = await pg.inner_text("#stats-bar"); print("bar has Pages Today:", "Pages Today" in bar)
    if "Pages Today" not in bar: ERR.append("the Booth bar should show Pages Today")
    # select words in the text: the pop offers 🗣
    await pg.evaluate("""(()=>{const ws=[...document.querySelectorAll('#ms .w')].slice(4,7),r=document.createRange();r.setStartBefore(ws[0]);r.setEndAfter(ws[2]);const s=getSelection();s.removeAllRanges();s.addRange(r);document.getElementById('ms').dispatchEvent(new MouseEvent('mouseup',{bubbles:true}))})()""")
    await pg.wait_for_timeout(300)
    if not await pg.query_selector("#part-pop [data-voice]"): ERR.append("the text pop should offer 🗣 Say it with my clone")
    else: await pg.click("#part-pop [data-voice]"); await pg.wait_for_timeout(300)
    v = await pg.evaluate("(({text,from,to,card})=>({text,from,to,card}))(Booth._test.V())"); tab = await pg.evaluate("Booth.state.tab"); print("voice tab:", tab, v)
    if tab != "voice" or not v["text"] or v["card"] != cid: ERR.append("the Voice tab should open with the words and my voice")
    await pg.click("[data-p='v:gen']"); await pg.wait_for_function("Booth._test.V().takes.length===1", timeout=8000)
    tts = [c for c in calls if "/text-to-speech/" in c[1]]; print("tts calls:", [c[1].split("?")[1] for c in tts])
    if len(tts) != 2 or "mp3_44100_192" not in tts[1][1]: ERR.append("PCM refused should fall back to MP3")
    body = json.loads(tts[1][2]); print("sent:", body["text"], body["voice_settings"]["stability"], "prev:", bool(body.get("previous_text")))
    if body["text"] != v["text"] or body["voice_settings"]["stability"] != 0.35 or body["model_id"] != "eleven_v4" or "style" in body["voice_settings"] or "speed" in body["voice_settings"]: ERR.append("request body (a new voice is v4: stability and similarity only)")
    d0 = await pg.evaluate("Booth._test.V().takes[0].dur"); print("take:", round(d0,2), "s (trimmed)")
    if not (0.1 < d0 < 0.05*len(v["text"]) + 0.3 + 0.3): ERR.append("take should be trimmed of ElevenLabs' silence")
    # put it in at the playhead
    await pg.click("[data-p='v:insert']"); await pg.wait_for_timeout(600)
    cl = await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).map(c=>({f:c.file,d:+c.dur.toFixed(2),ai:!!c.ai}))"); print("clips:", cl)
    if len(cl) != 1 or not cl[0]["ai"] or not cl[0]["f"].startswith("tts-"): ERR.append("the take should go in as a marked clip")
    # say-as respells
    await pg.click("[data-p='v:sayadd']"); await pg.wait_for_timeout(200)
    await pg.fill("[data-vsay='word:0']", v["text"].split()[0].strip(".,;:!?“”\"'")); await pg.dispatch_event("[data-vsay='word:0']","change")
    await pg.fill("[data-vsay='say:0']", "Zzyzx"); await pg.dispatch_event("[data-vsay='say:0']","change"); await pg.wait_for_timeout(200)
    await pg.click("[data-p='v:gen']"); await pg.wait_for_function("Booth._test.V().takes.length===2", timeout=8000)
    last = json.loads([c for c in calls if "/text-to-speech/" in c[1]][-1][2])["text"]; print("say-as sent:", last)
    if "Zzyzx" not in last: ERR.append("the say-as list should respell before sending")
    # replace a selection: it closes up to fit
    L0 = await pg.evaluate("Booth.state.audio.tracks.reduce((m,t)=>Math.max(m,...t.clips.map(c=>c.at+c.dur),0),0)")
    await pg.evaluate("Booth.state.sel={a:0.05,b:0.25};Booth._test.renderSide()"); await pg.click("[data-p='v:replace']"); await pg.wait_for_timeout(700)
    L1 = await pg.evaluate("Booth.state.audio.tracks.reduce((m,t)=>Math.max(m,...t.clips.map(c=>c.at+c.dur),0),0)"); d1 = await pg.evaluate("Booth._test.V().takes[0].dur")
    print("length:", round(L0,2), "->", round(L1,2), "expected", round(L0-0.2+d1,2))
    if abs(L1 - (L0 - 0.2 + d1)) > 0.05: ERR.append("Replace the selection should close up to fit")
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(400)
    L2 = await pg.evaluate("Booth.state.audio.tracks.reduce((m,t)=>Math.max(m,...t.clips.map(c=>c.at+c.dur),0),0)")
    if abs(L2 - L0) > 0.01: ERR.append("Undo should put it back")
    # the whole chapter
    runs = await pg.evaluate("Booth._test.voiceRuns().length"); n0 = len([c for c in calls if "/text-to-speech/" in c[1]])
    await pg.click("[data-p='v:chapter']"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(400)
    n1 = len([c for c in calls if "/text-to-speech/" in c[1]]); ai = await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.ai).length")
    print("chapter:", runs, "passages,", n1-n0, "requests,", ai, "clone clips")
    if n1 - n0 != runs or ai != runs + 1: ERR.append("every passage should be voiced and placed")
    if await pg.evaluate("JSON.stringify(Booth.state.counts[Booth.state.ci])") != words0: ERR.append("what the clone says must not count as words")
    await pg.screenshot(path="/tmp/voice.png")
    # history clean-up at ElevenLabs: only the old ones
    await pg.goto(U+"#/settings?tab=computer"); await pg.wait_for_selector("#elvhscan"); await pg.click("#elvhscan"); await pg.wait_for_selector("#elvhdel")
    print("history:", await pg.inner_text("#elvhout")); await pg.click("#elvhdel"); await pg.wait_for_function("document.querySelector('#elvhout').innerText.includes('Deleted')")
    dels = [c[1].split("/v1/history/")[1] for c in calls if c[0] == "DELETE"]; print("deleted:", dels)
    if dels != ["h1","h2"]: ERR.append("only history older than the cut-off should be deleted")
    # a new plan: try uncompressed audio again
    fmt0 = await pg.evaluate("LREleven.format()")
    await pg.evaluate("(async()=>{const r=await fetch('https://api.elevenlabs.io/v1/user/subscription',{headers:{'xi-api-key':'sk-test'}});})()")
    tiers.append("pro"); await pg.evaluate("LREleven.subscription()"); fmt1 = await pg.evaluate("LREleven.format()"); print("format:", fmt0, "->", fmt1)
    if fmt0 != "mp3_44100_192" or fmt1 != "pcm_44100": ERR.append("moving to a new plan should try uncompressed audio again")
    print("ERR:", ERR); print("ERRORS:", errs); await br.close()
asyncio.run(main()); srv.terminate()
