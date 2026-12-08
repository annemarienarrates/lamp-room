# Heads up: an Auphonic job that's mastered but couldn't come home (or failed) can be dismissed (×, which stops
# watching it), and "Clear all" clears everything dismissable, beyond the seven shown too; a job still on its way stays.
# And a send whose index Drive copied ("lines (1).json") is still found: the newest send with its recordings wins.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8681","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8681/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(800)
    await pg.evaluate("""(()=>{ LRAuphonic.key=()=> 'k'; LRAuphonic.poll=()=>{};
      const jobs=[{uuid:'u1',title:'Rig Runners 1 · Previously',state:"Mastered, but it couldn't come home (Failed to fetch). Set up the Drive return in Settings ▸ This computer ▸ Auphonic, or download it from your Auphonic account."},
                  {uuid:'u2',title:'Rig Runners 1 · Chapter 2',state:'Error at Auphonic: bad file',error:true},
                  {uuid:'u3',title:'Rig Runners 1 · Chapter 3',state:'Working'}];
      const real=LRAuphonic.jobs; let J=jobs; LRAuphonic.jobs=()=>J; LRAuphonic.remove=u=>{ J=J.filter(j=>j.uuid!==u); }; })()""")
    await pg.goto(U+"#/calc"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(800)
    rows = await pg.evaluate("[...document.querySelectorAll('.head-row')].map(r=>[r.innerText.slice(0,40), !!r.querySelector('.head-x')])"); print("heads:", rows)
    aup = [r for r in rows if "🎚" in r[0]]
    if not any("Previously" in r[0] and r[1] for r in aup): ERR.append("a job that couldn't come home should have a ×")
    if any("Chapter 3" in r[0] and r[1] for r in aup): ERR.append("a job still on its way keeps no ×")
    await pg.click("[data-headaup='u1']"); await pg.wait_for_timeout(500)
    if await pg.evaluate("LRAuphonic.jobs().some(j=>j.uuid==='u1')"): ERR.append("× should stop watching that job")
    if await pg.query_selector("[data-headall]"):
      await pg.click("[data-headall]"); await pg.wait_for_timeout(500)
    left = await pg.evaluate("[...document.querySelectorAll('.head-row')].map(r=>r.innerText.slice(0,40))"); print("after Clear all:", left)
    if any("Chapter 2" in r for r in left) or not any("Chapter 3" in r for r in left): ERR.append("Clear all should clear the failed job and keep the one on its way")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
