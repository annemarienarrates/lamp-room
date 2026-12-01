# Settings while typing: a redraw from elsewhere (the other computer, a pace update) waits while you're in a box, so a
# half-written credit template isn't lost; when it comes, you keep your place and the client card stays open.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8669","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8669/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":800}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/settings?tab=money"); await pg.wait_for_selector("#addcl")
    await pg.click("#addcl"); await pg.wait_for_timeout(400)
    await pg.evaluate("document.querySelectorAll('.cl-card').forEach(d=>d.open=false); const l=[...document.querySelectorAll('.cl-card')].pop(); l.open=true; l.id='newcl'"); await pg.wait_for_timeout(100)
    ta = "#newcl textarea[data-k='opening']"
    await pg.locator(ta).scroll_into_view_if_needed(); y0 = await pg.evaluate("scrollY")
    await pg.click(ta); await pg.keyboard.press("Control+A"); await pg.keyboard.type("Pivot Lane presents {Title}, half writ")
    await pg.evaluate("document.dispatchEvent(new CustomEvent('lr-external',{detail:['settings']})); document.dispatchEvent(new CustomEvent('lr-pace'))"); await pg.wait_for_timeout(400)
    v = await pg.input_value(ta); y1 = await pg.evaluate("scrollY"); print("while typing:", v, "| scroll", y0, "->", y1)
    if not v.endswith("half writ") or abs(y1 - y0) > 5: ERR.append("a redraw must wait while you're typing")
    await pg.keyboard.type("ten."); await pg.evaluate("document.activeElement.blur()"); await pg.wait_for_timeout(700)
    ta = ".cl-card:last-of-type textarea[data-k='opening']"
    v2 = await pg.evaluate("[...document.querySelectorAll('.cl-card')].pop().querySelector('textarea[data-k=opening]').value"); y2 = await pg.evaluate("scrollY"); op = await pg.evaluate("[...document.querySelectorAll('.cl-card')].pop().open"); print("after:", v2, "| scroll", y2, "| card open", op)
    if v2 != "Pivot Lane presents {Title}, half written." or abs(y2 - y0) > 40 or not op: ERR.append("after clicking out: saved, same place, card still open")
    if await pg.evaluate("Store.settings.clients[Store.settings.clients.length-1].opening") != v2: ERR.append("the template should be saved")
    print("ERR:", ERR); print("ERRORS:", errs); await br.close()
asyncio.run(main()); srv.terminate()
