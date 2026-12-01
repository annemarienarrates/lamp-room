# 🔔 Recent messages: hidden when there's nothing; messages, quiet confirmations and celebration banners are kept;
# the bell opens them newest first; closing clears them; a day-old one drops off. And every theme is in the Booth's list.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8667","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8667/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(600)
    await pg.evaluate("localStorage.removeItem('lr-msgs'); LRMessages.close()")
    if await pg.is_visible("#msgbell"): ERR.append("no bell when there's nothing to read")
    await pg.evaluate("toast('12 LINES SENT to Jack'); note('Fades set'); LRCele.celebrate({title:'CHAPTER DONE', sub:'Chapter 3 · 4,210 words', level:1, noConfetti:true})"); await pg.wait_for_timeout(300)
    await pg.evaluate("(()=>{const l=JSON.parse(localStorage.getItem('lr-msgs'));l.unshift({t:Date.now()-2*864e5,m:'old news'});localStorage.setItem('lr-msgs',JSON.stringify(l))})()")
    if not await pg.is_visible("#msgbell"): ERR.append("the bell should show when there's something")
    await pg.click("#msgbell"); await pg.wait_for_selector("#msgpop"); await pg.wait_for_timeout(100)
    ms = await pg.evaluate("[...document.querySelectorAll('.msgpop-m')].map(m=>m.innerText.split('\\n').pop())"); print("messages:", ms)
    if ms != ["CHAPTER DONE · Chapter 3 · 4,210 words", "Fades set", "12 LINES SENT to Jack"]: ERR.append("newest first, confirmations and banners kept, the day-old one gone")
    await pg.mouse.click(5, 880); await pg.wait_for_timeout(200)
    if await pg.query_selector("#msgpop") or await pg.is_visible("#msgbell") or await pg.evaluate("localStorage.getItem('lr-msgs')"): ERR.append("closing should clear them and hide the bell")
    # every theme in the Booth's Mic & reading list
    themes = await pg.evaluate("window.LR_THEMES.map(t=>t[0])")
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(400)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create"); await pg.fill("#it","Tidewater"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(300)
    bid = await pg.evaluate("Store.books[0].id"); await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(800)
    await pg.evaluate("Booth.state.side='tools';Booth.state.tab='mic';Booth._test.renderSide()"); await pg.wait_for_timeout(300)
    booth = await pg.evaluate("[...document.querySelectorAll('[data-pref=theme] option')].map(o=>o.value)"); print("booth themes:", booth)
    if booth != themes or "firmament" not in booth: ERR.append("the Booth should list every theme")
    print("ERR:", ERR); print("ERRORS:", errs); await br.close()
asyncio.run(main()); srv.terminate()
