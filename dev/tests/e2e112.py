# C always answers (made-up book and cast): with their line not in yet, C leaves a slot at the playhead; pressed again
# somewhere else, the slot moves there; with every line ahead dealt with, C still acts on the nearest one and says so.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8712","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8712/index.html?test"
FILE = lambda path, name: f"(async()=>{{const b=await (await fetch('/dev/fixtures/{path}')).blob();return new File([b],'{name}');}})()"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/cast.docx"); await pg.wait_for_selector("#create")
    for k,v in [("c:cyan","Jack"),("c:magenta","Cast 1"),("c:yellow","Cast 2"),("c:green","Cast 3"),("c:darkCyan","Cast 4")]:
      await pg.select_option(f"[data-ipart='{k}']", v)
    await pg.fill("#it","Slot Cast"); await pg.click("#create"); await pg.wait_for_timeout(1300)
    # a second and third chapter like the first
    await pg.evaluate("""(()=>{ const b=Store.books.find(b=>b.title==='Slot Cast'), c=b.chapters.find(c=>c.included); c.title='Chapter 1';
      for (const n of [2,3]) b.chapters.push(Object.assign(JSON.parse(JSON.stringify(c)), { id: 'cx'+n+Prep.uid(), title: 'Chapter '+n, audio: {} }));
      b.chapters.filter(c=>c.included).forEach((c,i)=>{ c.title='Chapter '+(i+1); }); Store.saveBook(b,true); })()""")
    bid = await pg.evaluate("Store.books.find(b=>b.title==='Slot Cast').id")
    ci1 = await pg.evaluate("Store.books.find(b=>b.title==='Slot Cast').chapters.findIndex(c=>c.title==='Chapter 1')")
    await pg.goto(U+f"#/booth/{bid}/{ci1}"); await pg.wait_for_timeout(1500)
    await pg.evaluate("Booth.state.playhead = 5; Booth.state.f.set(0)")
    await pg.keyboard.press("c"); await pg.wait_for_timeout(300)
    s1 = await pg.evaluate("Booth.state.audio.markers.filter(m=>m.slot).map(m=>[+m.t.toFixed(1), m.slot.from])"); print("first C:", s1)
    b1 = await pg.evaluate("(document.querySelector('#duet-banner')||{}).innerText||''")
    check(len(s1) == 1 and s1[0][0] == 5 and "SLOT FOR" in b1, "C with their line not in yet leaves a slot at the playhead, and says so")
    await pg.evaluate("Booth.state.playhead = 12"); await pg.keyboard.press("c"); await pg.wait_for_timeout(300)
    s2 = await pg.evaluate("Booth.state.audio.markers.filter(m=>m.slot).map(m=>[+m.t.toFixed(1), m.slot.from])"); b2 = await pg.evaluate("(document.querySelector('#duet-banner')||{}).innerText||''"); print("second C:", s2, b2.replace(chr(10), ' | '))
    check(len(s2) == 2 and s2[1][0] == 12 and s2[1][1] != s2[0][1], "C again: the next of their lines gets a slot here")
    n = await pg.evaluate("Booth._test.theirRuns().length")
    for k in range(n - 2): await pg.evaluate(f"Booth.state.playhead = {20 + k}"); await pg.keyboard.press("c"); await pg.wait_for_timeout(150)
    await pg.evaluate("Booth.state.playhead = 60; Booth.state.f.set(0)"); await pg.keyboard.press("c"); await pg.wait_for_timeout(300)
    s3 = await pg.evaluate("Booth.state.audio.markers.filter(m=>m.slot).map(m=>[+m.t.toFixed(1), m.slot.from])"); b3 = await pg.evaluate("(document.querySelector('#duet-banner')||{}).innerText||''"); print("every line slotted, C again:", s3[:3], b3.replace(chr(10), ' | '))
    check(len(s3) == n and any(t == 60 for t, _ in s3) and "moved here" in b3, "with every line already slotted, C still answers: the nearest line's slot moves here, and it says so")
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(200)
    check(not any(t == 60 for t, _ in await pg.evaluate("Booth.state.audio.markers.filter(m=>m.slot).map(m=>[+m.t.toFixed(1), m.slot.from])")), "⌘Z puts the slot back")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
