# Planner (made-up title): "Work overtime" on a late title adds an hour a day and weekends for the people picked,
# previews the new dates without changing anything, runs only until the title forecasts on its due date, and
# turns off cleanly.
from _env import *
import asyncio, subprocess, sys, time
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8691","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8691/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(900)
    far = await pg.evaluate("LL.addDays(LL.TODAY(), 200)")
    await pg.evaluate(f"""LL.put('titles','t-gale',{{kind:'narration',status:'active',name:'Glass Gale',client:'Harbor Lane Press',category:'A',rateModel:'pfh',rate:300,due:'{far}',software:0,color:'#4f7a8c',
      stages:[{{id:'rec',type:'record',owner:'anne',words:600000}},{{id:'edit',type:'edit',owner:'anne',after:['rec']}},{{id:'deliver',type:'deliver',owner:'anne',after:['edit']}}]}})""")
    await pg.wait_for_timeout(300); await pg.goto(U+"#/almanac"); await pg.wait_for_timeout(1200)
    fin = await pg.evaluate("(LL.compute(), LL.S.sim.out['t-gale'].finish)")
    due = await pg.evaluate(f"LL.addDays('{fin}', -6)")
    await pg.evaluate(f"LL.patch('titles','t-gale',{{due:'{due}'}})"); await pg.wait_for_timeout(500)
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(300); await pg.goto(U+"#/almanac"); await pg.wait_for_timeout(1200)
    r = await pg.evaluate("(LL.compute(), {late:LL.S.sim.out['t-gale'].late, finish:LL.S.sim.out['t-gale'].finish, cfg:(LL.S.cfg.overtime||[]).length})")
    print(r); check(r["late"], "the made-up title forecasts late (%s, due %s)" % (r["finish"], due))
    btn = pg.locator('[data-act="ot-pop"][data-id="t-gale"]').first
    check(await btn.count() == 1, "its late notice offers ⏱ Work overtime")
    await btn.click(); await pg.wait_for_timeout(600)
    prev = await pg.inner_text("#ot-prev"); print(prev)
    check("through" in prev and ("due date" in prev.lower() or "on aim" in prev.lower()), "the preview shows how long overtime runs and the title back on time")
    r2 = await pg.evaluate("({cfg:(LL.S.cfg.overtime||[]).length, late:LL.S.sim.out['t-gale'].late})")
    check(r2["cfg"] == 0 and r2["late"], "previewing changes nothing")
    await pg.locator('[data-otp="anne"]').uncheck(); await pg.wait_for_timeout(400)
    check("Pick who" in await pg.inner_text("#ot-prev"), "unticking everyone asks who works it")
    await pg.locator('[data-otp="anne"]').check(); await pg.wait_for_timeout(400)
    await pg.click('[data-act="ot-start"]'); await pg.wait_for_timeout(1200)
    t0=time.time()
    r3 = await pg.evaluate("""(()=>{LL.compute();const S=LL.S,i=S.otInfo['t-gale'],o=S.sim.out['t-gale'],A=S.sim.alloc,h=S.cfg.people.anne.hours;
      const days=Object.keys(A).filter(d=>d>=LL.TODAY()&&d<=i.until);const dow=d=>new Date(d+'T12:00').getDay();
      const sum=d=>(A[d]||[]).filter(a=>a.p==='anne').reduce((x,a)=>x+a.h,0);
      const wk=days.filter(d=>dow(d)===0||dow(d)===6&&!LL.holidayName(d)).map(sum);const wd=days.filter(d=>LL.isWorkday('anne',d)&&d>LL.TODAY()&&d<i.until).map(sum);
      const after=LL.addDays(i.until,1);let n=after;while(!(LL.isWorkday('anne',n)))n=LL.addDays(n,1);
      return {cfg:S.cfg.overtime, i, late:o.late, finish:o.finish, wk, wd, h, capIn:LL.capacity('anne',days.find(d=>LL.isWorkday('anne',d))), capAfter:LL.capacity('anne',n),
        notice:document.body.innerText.includes('Overtime for Glass Gale')};})()""")
    print({k:v for k,v in r3.items() if k not in ("wk","wd")}, r3["wk"][:4], r3["wd"][:4]); print("compute took %.2fs" % (time.time()-t0))
    check(len(r3["cfg"]) == 1 and r3["cfg"][0]["people"] == ["anne"], "starting saves one overtime push for Anne in the planner settings")
    check(not r3["late"] and r3["finish"] <= due, "with overtime the title forecasts on its due date (%s)" % r3["finish"])
    check(r3["i"]["until"] and r3["i"]["until"] < r3["finish"], "overtime stops by itself before delivery (through %s)" % r3["i"]["until"])
    check(r3["capIn"] == r3["h"] + 1 and r3["capAfter"] == r3["h"], "+1 hour a day during overtime, normal hours after")
    check(any(x > 0 for x in r3["wk"]), "weekends are booked during overtime")
    check(r3["notice"], "a notice says overtime is on")
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(1500)
    dash = await pg.inner_text("body")
    check("Overtime for" in dash, "the Dashboard shows overtime is on")
    await pg.goto(U+"#/almanac"); await pg.wait_for_timeout(1200)
    await pg.click('[data-act="ot-stop"][data-id="t-gale"]'); await pg.wait_for_timeout(1200)
    r5 = await pg.evaluate("(LL.compute(), {cfg:(LL.S.cfg.overtime||[]).length, late:LL.S.sim.out['t-gale'].late, cap:LL.capacity('anne', LL.addDays(LL.TODAY(),1))})")
    check(r5["cfg"] == 0 and r5["late"], "Turn off removes it and the title is late again")
    # delivered past its due date (waiting only on pickups): no late or overtime notice any more
    await pg.evaluate("""(async()=>{ const t=LL.tById('t-gale'); const st=t.stages.map(s=>Object.assign({}, s, { done:true, doneDate: LL.TODAY() })); st.push({id:'pk',type:'pickups',owner:'anne',after:['deliver']}); await LL.patch('titles','t-gale',{stages:st, due: LL.addDays(LL.TODAY(), -10)}); })()"""); await pg.wait_for_timeout(500)
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(300); await pg.goto(U+"#/almanac"); await pg.wait_for_timeout(1200)
    r6 = await pg.evaluate("(LL.compute(), {late:LL.S.sim.out['t-gale'].late, ot:LL.S.sim.out['t-gale'].ot, status:LL.tById('t-gale').status, note:[...document.querySelectorAll('.alert')].some(a=>/Glass Gale<\\/b> forecasts/.test(a.innerHTML))})")
    print(r6); check(not r6["late"] and r6["ot"] == 0 and r6["status"] == "active" and not r6["note"], "delivered after its due date and waiting on pickups: still active, but no late or overtime notice")
    print("ERRORS:", errs); check(not errs, "no page errors"); await br.close()
asyncio.run(main()); srv.terminate()
