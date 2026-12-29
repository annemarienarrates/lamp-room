# Tight following and steady saves while recording (made-up book and names). Jack's setting is his own; Steady stays as
# it was. Tight: a mangled name in the sentence doesn't stall, the glide moves at your pace only while the mic hears you,
# never into the next sentence and never far past what was heard. Saves while recording happen every 30 s even when
# the highlight moves every few seconds (each move used to push the save back).
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8697","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8697/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await br.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(600)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.click("#create"); await pg.wait_for_function("Store.books.length>0"); await pg.wait_for_timeout(500)
    # one chapter of invented names, all read by one person
    await pg.evaluate("""(()=>{ const b=Store.books[0], c=b.chapters[0];
      c.paras=['The ship drifted past Xylathra Prime and the long dark beyond it. Captain Vorrik said the crew was ready for the jump. She looked at the stars and said the crew was ready again.'];
      b.parts=Object.assign({}, b.parts, {n:'Jack', f:'Jack', m:'Jack'}); Store.saveBook(b,true); })()""")
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("localStorage.setItem('lr-me','Jack')")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(800)
    W = "(i=>Booth.state.toks[i]?Booth.state.toks[i].w:'END')"
    await pg.evaluate("Booth.state.f.set(0)")
    # Steady by default
    check(await pg.evaluate("!Booth.state.f.tight"), "Steady is the default")
    await pg.evaluate("Booth._test.heard(['the','ship','drifted','past','zillah','thra'])")
    check(await pg.evaluate(f"{W}(Booth.state.f.pos)") == "Xylathra", "Steady waits at a mangled name")
    # Jack turns on Tight in the Booth's Reading settings: kept as his, not Anne's
    await pg.evaluate("Store.settings.pacerFit='tight'; Store.saveSettings(); Booth.state.f.setTight(true)")
    await pg.evaluate("Booth._test.heard(['zillah','thra'])")
    check(await pg.evaluate(f"{W}(Booth.state.f.pos)") == "Prime", "Tight hears the name by how it sounds")
    await pg.evaluate("Booth._test.heard(['and','the','mumble','dark'])")
    check(await pg.evaluate(f"{W}(Booth.state.f.pos)") == "beyond", "one heard word inside the sentence moves past a mumble")
    # record, and glide while the mic hears a voice
    await pg.evaluate("Booth.state.prerollSec=0"); await pg.evaluate("Booth._test.recordToggle()"); await pg.wait_for_function("Booth.state.rec && !Booth.state.rec.paused", timeout=15000)
    p0 = await pg.evaluate("Booth.state.f.pos")
    await pg.evaluate("window._lvl=-90; Object.defineProperty(Booth.state.mic,'level',{get:()=>window._lvl,set:()=>{},configurable:true}); Booth.state.voiceT=0; Booth.state.moveT=0"); await pg.wait_for_timeout(1200)
    check(await pg.evaluate("Booth.state.f.pos") == p0, "no glide while the mic is quiet")
    await pg.evaluate("Booth.state.wps=10; window._lvl=-20; Booth.state.heardT=Date.now()-5000"); await pg.wait_for_timeout(1200)
    check(await pg.evaluate("Booth.state.f.pos") == p0, "no glide while Chrome has fallen behind (nothing heard for a while)")
    await pg.evaluate("Booth.state.heardT=Date.now()+1e7"); await pg.wait_for_timeout(2500)
    end = await pg.evaluate(f"{W}(Booth.state.f.pos)")
    check(end == "it.", "the glide moves on while speaking and stops on the sentence's last word (at " + end + ")")
    # long quiet: re-read words behind the glide don't pull it back; the next sentence needs heard words
    await pg.evaluate("Booth._test.heard(['beyond'])")
    check(await pg.evaluate(f"{W}(Booth.state.f.pos)") == "it.", "a word behind the glide doesn't move it back")
    await pg.evaluate("Booth._test.heard(['it','captain','vorrik'])")
    check(await pg.evaluate(f"{W}(Booth.state.f.pos)") == "said", "heard words carry it into the next sentence")
    # saves while recording: every 30 s although the highlight keeps moving
    await pg.evaluate("window._saves=0; document.addEventListener('lr-saved',()=>window._saves++)")
    for k in range(7):
      await pg.evaluate("Store.saveBook(Booth.state.book)"); await pg.wait_for_timeout(5000)
    n = await pg.evaluate("window._saves"); print("saves in 35 s of steady moves:", n)
    check(n >= 1, "a steady read still saves every 30 s")
    await pg.evaluate("Booth._test.recordToggle()"); await pg.wait_for_timeout(800)
    check(await pg.evaluate("Store.settings.pacerFit") == "tight", "Jack's Tight is kept")
    # Anne's own setting is untouched
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.reload(); await pg.wait_for_timeout(1200)
    check(await pg.evaluate("Store.settings.pacerFit") != "tight", "Anne keeps Steady")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await br.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
