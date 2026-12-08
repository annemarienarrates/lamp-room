# Dashboard: Audio projects in two sections, Clients and Ours (made-up titles). A planner title ticked "Our own
# project" or paid in royalties (no check) is Ours; the rest are Clients. ↔ moves one across without touching its
# scheduling (the "Our own project" box stays as it was); a book with no planner title moves by your own choice.
# A folded section stays folded.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8682","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8682/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":1000}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(1000)
    await pg.evaluate("""(async()=>{ const mk=(id,name,o)=>LL.put('titles',id,Object.assign({name,short:name,kind:'narration',status:'active',category:'S',stages:[],words:50000},o));
      await mk('t-cl','Rig Runners 3',{client:'Acme Press',rate:150});
      await mk('t-own','Dust Saints',{client:'Our imprint',rate:0,ownProject:true});
      await mk('t-roy','Ember Court 2',{client:'A. Author',rate:0}); })()""")
    await pg.goto(U+"#/calc"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(1200)
    async def groups():
      return await pg.evaluate("Object.fromEntries([...document.querySelectorAll('details.proj-grp')].map(d=>[d.querySelector('summary').textContent.trim().split(' ')[0], [...d.querySelectorAll('.pc-title')].map(e=>e.childNodes[0].textContent.trim())]))")
    g = await groups(); print("sections:", g); await pg.hover(".project-card"); await pg.screenshot(path=SHOTS+"/dash-groups.png", clip={"x":0,"y":0,"width":1440,"height":1000}, full_page=True)
    if g.get("Clients") != ["Rig Runners 3"] or sorted(g.get("Ours", [])) != ["Dust Saints","Ember Court 2"]: ERR.append("own and royalty-share titles should be Ours, the paid one Clients")
    await pg.click("[data-grp='t:t-roy']"); await pg.wait_for_timeout(900)
    g = await groups(); print("after ↔ on the royalty share:", g)
    t = await pg.evaluate("[LL.tById('t-roy').group, !!LL.tById('t-roy').ownProject]")
    if "Ember Court 2" not in g.get("Clients", []) or t != ["clients", False]: ERR.append("↔ should move it to Clients and leave its scheduling alone")
    await pg.click("[data-grp='t:t-cl']"); await pg.wait_for_timeout(900)
    if "Rig Runners 3" not in (await groups()).get("Ours", []) or await pg.evaluate("!!LL.tById('t-cl').ownProject"): ERR.append("↔ Ours on a client title shouldn't tick 'Our own project'")
    # fold Clients: it stays folded after a redraw
    await pg.click("details.proj-grp summary >> text=Clients"); await pg.wait_for_timeout(300)
    await pg.goto(U+"#/calc"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(1000)
    op = await pg.evaluate("[...document.querySelectorAll('details.proj-grp')].map(d=>[d.querySelector('summary').textContent.trim().split(' ')[0], d.open])"); print("open:", op)
    if dict(op).get("Clients") is not False: ERR.append("a folded section should stay folded")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
