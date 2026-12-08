# The planner keeps what you're typing through a redraw: a note half-typed in "Today I…" (and its caret) survives the
# planner redrawing because something changed on disk.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8677","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8677/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1300,"height":800}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/log"); await pg.wait_for_selector("#qlog"); await pg.wait_for_timeout(1500)
    await pg.click("#qlog"); await pg.keyboard.type("Recorded RR1 for two hours and")
    await pg.evaluate("document.dispatchEvent(new CustomEvent('lr-external',{detail:['config']}))"); await pg.wait_for_timeout(600)
    v = await pg.evaluate("[document.getElementById('qlog').value, document.activeElement && document.activeElement.id]"); print("after a redraw:", v)
    if v[0] != "Recorded RR1 for two hours and" or v[1] != "qlog": ERR.append("the note being typed (and its focus) should survive a redraw")
    await pg.keyboard.type(" edited one."); v2 = await pg.input_value("#qlog"); print("typing on:", v2)
    if v2 != "Recorded RR1 for two hours and edited one.": ERR.append("typing should carry on where it was")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
