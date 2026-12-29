# Follow-along keeps every word Chrome gives across its restarts (made-up text, a stand-in for Chrome speech recognition):
# a phrase settled before a restart, then the first words after it still move the highlight; interim words move it at
# once; a common word further ahead does not drag it; the read marks follow only the words that changed.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8709","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8709/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await br.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    await ctx.add_init_script("""window.SpeechRecognition = class { start(){ window.__sr = this; this.on = true; } stop(){ this.on = false; } };
      window.__say = (k, text, fin) => { const r = window.__sr, results = []; results[k] = Object.assign([{ transcript: text }], { isFinal: !!fin }); for (let j = 0; j < k; j++) results[j] = Object.assign([{ transcript: '' }], { isFinal: true }); r.onresult({ resultIndex: k, results }); };""")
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
    await pg.evaluate("Booth.state.f.set(0); Booth.state.follow = true; Booth._test.startListening()"); await pg.wait_for_timeout(200)
    await pg.evaluate("__say(0, 'the ship', false)")
    check(await pg.evaluate(f"{W}(Booth.state.f.pos)") == "drifted", "words still being heard (not settled yet) move the highlight at once")
    await pg.evaluate("__say(0, 'the ship drifted past', true)")
    a = await pg.evaluate(f"{W}(Booth.state.f.pos)"); print("after the first phrase:", a)
    # Chrome restarts listening: its phrases are numbered from 0 again
    await pg.evaluate("window.__sr.onend()"); await pg.wait_for_timeout(400)
    await pg.evaluate("__say(0, 'xylathra', false)"); await pg.evaluate("__say(0, 'xylathra prime and', false)")
    b = await pg.evaluate(f"{W}(Booth.state.f.pos)"); print("after the restart:", b)
    check(a == "Xylathra" and b == "the", "after Chrome restarts, the first words heard still move the highlight (they used to be thrown away)")
    # a phrase that never settled before a restart doesn't block the next one either
    await pg.evaluate("__say(1, 'the long', false)"); await pg.evaluate("window.__sr.onend()"); await pg.wait_for_timeout(400)
    await pg.evaluate("__say(0, 'dark', false)")
    check(await pg.evaluate(f"{W}(Booth.state.f.pos)") == "beyond", "a phrase cut off by a restart doesn't hold back the next one")
    # one common word heard further ahead (past six of the reader's words) doesn't drag it
    p0 = await pg.evaluate("Booth.state.f.pos")
    await pg.evaluate("__say(1, 'ready', true)")
    check(await pg.evaluate("Booth.state.f.pos") == p0, "a common word from further on doesn't drag the highlight ahead")
    # read marks: only the words that changed are touched, and they match where you are
    rd = await pg.evaluate("(()=>{ const ms=document.querySelector('#ms'), pos=Booth.state.f.pos; return [...ms.querySelectorAll('.w.mine')].every(e => e.classList.contains('read') === (+e.dataset.i < pos)); })()")
    await pg.evaluate("Booth.state.f.set(2); Booth._test.markPos(false)")
    rd2 = await pg.evaluate("(()=>{ const ms=document.querySelector('#ms'), pos=Booth.state.f.pos; return [...ms.querySelectorAll('.w.mine')].every(e => e.classList.contains('read') === (+e.dataset.i < pos)); })()")
    check(rd and rd2, "the read marks follow you, forwards and back")
    await pg.evaluate("Booth._test.stopListening()")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await br.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
