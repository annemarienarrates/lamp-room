# 📝 My pickup list with context (made-up book and characters): the recorder shows the scene around the line with the
# line marked, the character's card (matched by a part of the list's label, "Misc female/Queen Ann" → Queen Ann) with
# its samples to play, and the card's effect chosen. A label that matches no card: you pick one, it's remembered for
# that label (the next pickup with it gets it too). 📖 opens the line in the text.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8672","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8672/index.html?test"
FILL = " ".join(["The hall was cold and the banners hung still above the long tables."] * 12)
BOOK = "\n\n".join([
  "Chapter 1", FILL, "The doors opened and the court fell silent.", "\"Kneel,\" the queen said. \"All of you.\"", "Nobody moved at first. " + FILL,
  "Chapter 2", FILL, "\"That isn't fair,\" the girl said.", FILL, "\"It never is,\" the girl said again.", FILL,
])
LIST = "\n".join([
  "Ch. 01\t0:00:40\tMisc female/Queen Ann\tAnne\t\"Kneel,\"",
  "Ch. 02\t0:00:30\tMisc girl\tAnne\t\"That isn't fair\"",
  "Ch. 02\t0:01:10\tMisc girl\tAnne\t\"It never is\"",
])
WAV = """(()=>{const r=48000,x=new Float32Array(r);for(let i=0;i<x.length;i++)x[i]=0.2*Math.sin(i/7);return LRBench.wav({ch:[x],rate:r,bits:16})})()"""
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.fill("#paste", BOOK); await pg.click("#usepaste"); await pg.wait_for_selector("#create"); await pg.fill("#it","Ember Court 1"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1000)
    # two character cards: the queen with a sample and an effect, the girl's card named differently from the list
    await pg.evaluate("Store.studioStatus()")
    await pg.evaluate(f"""(async()=>{{
      const st = await Store.studio.getDirectoryHandle('_characters',{{create:true}}); const me = await st.getDirectoryHandle('anne',{{create:true}}); const se = await me.getDirectoryHandle('ember-court-1',{{create:true}});
      const w = await (await se.getFileHandle('q1.wav',{{create:true}})).createWritable(); await w.write({WAV}); await w.close();
      const g = await (await se.getFileHandle('guide.json',{{create:true}})).createWritable();
      await g.write(JSON.stringify({{characters:[
        {{id:'cq',name:'Queen Ann',aka:['the queen'],desc:'Cold, clipped, never raises her voice.',notes:'Low and slow.',samples:[{{id:'s1',file:'q1.wav',label:'calm',dur:1}}],fx:{{armed:[{{k:'pitch',p:{{semis:-2}}}}],chain:{{}}}}}},
        {{id:'cg',name:'Lisbet',aka:[],desc:'Fourteen, furious.',notes:'',samples:[],fx:null}}]}})); await g.close(); Booth.state.chars=null; }})()""")
    await pg.evaluate("Booth.state.side='tools';Booth.state.tab='pickups';Booth._test.renderSide()"); await pg.wait_for_selector("[data-p='mypk:fold']")
    if await pg.query_selector("#mypk-paste"): ERR.append("My pickup list should start folded away")
    await pg.click("[data-p='mypk:fold']"); await pg.wait_for_selector("#mypk-paste")
    await pg.fill("#mypk-paste", LIST); await pg.click("[data-p='mypk:read']"); await pg.wait_for_selector(".mypk-list"); await pg.wait_for_timeout(600)
    await pg.click("[data-p='mypk:rec:0']"); await pg.wait_for_selector(".pk-ov .pk-scene", timeout=8000); await pg.wait_for_timeout(300)
    scene = await pg.inner_text(".pk-scene"); here = await pg.evaluate("[...document.querySelectorAll('.pk-here')].map(e=>e.textContent).join(' ')")
    print("scene:", scene[:80].replace("\n"," | "), "… | marked:", here)
    if "court fell silent" not in scene or "Nobody moved" not in scene or here != '"Kneel,"': ERR.append("the scene should show the lines around it with the pickup marked")
    await pg.screenshot(path=SHOTS+"/mypk-context.png")
    vis = await pg.evaluate("(()=>{const n=document.querySelector('.pk-scene'),h=document.querySelector('.pk-here');const a=n.getBoundingClientRect(),b=h.getBoundingClientRect();return b.top>=a.top&&b.bottom<=a.bottom})()")
    if not vis: ERR.append("the marked line should be in view in the scene")
    card = await pg.inner_text(".pk-char"); print("card:", card.replace("\n"," | ")[:120])
    if "Queen Ann" not in card or "Cold, clipped" not in card or "calm" not in card: ERR.append("the queen's card, with her sample, should show")
    if await pg.input_value("#pk-voice") != "c:cq": ERR.append("the queen's effect should be chosen")
    await pg.click(".pk-char [data-pkx=sample]"); await pg.wait_for_timeout(500)
    await pg.keyboard.press("r"); await pg.wait_for_timeout(600); await pg.keyboard.press("s"); await pg.wait_for_timeout(200)
    await pg.click(".pk-ov [data-k=send]"); await pg.wait_for_timeout(600)
    # the next: "Misc girl" matches no card: pick Lisbet, and it's remembered for the one after
    await pg.wait_for_selector(".pk-ov .pk-char.none", timeout=8000)
    print("no card:", (await pg.inner_text(".pk-char")).replace("\n"," | "))
    await pg.select_option(".pk-char select", "cg"); await pg.wait_for_timeout(300)
    if "Lisbet" not in await pg.inner_text(".pk-char"): ERR.append("picking a card should show it")
    await pg.click(".pk-ov [data-k=x]"); await pg.wait_for_timeout(300)
    third = await pg.evaluate("Booth._test.pkCharFor(Booth._test.myPk().items[2])?.name"); print("third gets:", third)
    if third != "Lisbet": ERR.append("the card picked for a label should be remembered for that label")
    # 📖 opens the line in the text
    await pg.evaluate("Booth.state.side='tools';Booth.state.tab='pickups';Booth._test.renderSide()"); await pg.wait_for_timeout(300)
    await pg.click("[data-p='mypk:goto:2']"); await pg.wait_for_timeout(1600)
    where = await pg.evaluate("[Booth.state.chap.title, Booth.state.toks[Booth.state.f.pos].w]"); print("📖 →", where)
    if where[0] != "Chapter 2" or "never" not in " ".join(await pg.evaluate("Booth.state.toks.slice(Booth.state.f.pos, Booth.state.f.pos+3).map(t=>t.w)")): ERR.append("📖 should open the chapter at the line")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
