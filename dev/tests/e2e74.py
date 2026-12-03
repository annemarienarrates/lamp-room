# Someone else's Library (a co-narrator on their own computer): the planner, ledger, log, key and help use the names in
# their Settings ▸ Who works in this Library, and an empty second slot reads "Narrator 2". Nowhere says Anne or Jack.
# And the same pages with the names Anne and Jack still say Anne and Jack.
from _env import *
import asyncio, subprocess, sys, re
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8674","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8674/index.html?test"
PAGES = ["library","settings","calc","almanac","titles","log","ledger","key","help"]
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.setItem('lr-me','Rowan')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(800)
    await pg.evaluate("(async()=>{Store.settings.narrators=[{name:'Rowan',pace:4000}]; await Store.saveSettings();})()")
    seen = {}
    for name in PAGES:
      await pg.goto(U+"#/"+name); await pg.wait_for_timeout(700)
      t = await pg.inner_text("body"); h = await pg.content()
      hits = sorted(set(re.findall(r"\b(Anne|Jack)\b", t)))
      seen[name] = ("Rowan" in t, "Narrator 2" in t)
      if hits: ERR.append(f"{name} shows {hits}: " + t[max(0,t.find(hits[0])-60):t.find(hits[0])+40].replace("\n"," "))
    print("Rowan / Narrator 2 shown:", seen)
    if not any(v[0] for v in seen.values()): ERR.append("the planner should use the Library's own name")
    if not any(v[1] for v in seen.values()): ERR.append("an empty second slot should read Narrator 2")
    # a household with Anne and Jack still sees them
    await pg.evaluate("(async()=>{Store.settings.narrators=[{name:'Anne',pace:4000},{name:'Jack',pace:3000}]; await Store.saveSettings();})()")
    await pg.goto(U+"#/key"); await pg.wait_for_timeout(700); t = await pg.inner_text("body")
    print("key with Anne & Jack:", "Anne" in t and "Jack" in t, "| Narrator 2 left:", "Narrator 2" in t)
    if not ("Anne" in t and "Jack" in t) or "Narrator 2" in t: ERR.append("with Anne and Jack in Settings, the pages should say Anne and Jack")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
