# Planner (made-up title): delivery is the last recording day plus the edits-and-submission window (in-house edits
# ride along with recording, they aren't a block of hours waiting for free time), and its admin hour sits on that day.
# The tail stays planned after delivery: pickups start the set number of workdays after it, the check follows the
# client's clearing days, and neither moves the delivery date.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8690","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8690/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(900)
    due = await pg.evaluate("LL.addDays(LL.TODAY(), 120)")
    await pg.evaluate(f"""LL.put('titles','t-tide',{{kind:'narration',status:'active',name:'Tin Tide',client:'Harbor Lane Press',category:'A',rateModel:'pfh',rate:300,due:'{due}',software:0,color:'#4f7a8c',
      stages:[{{id:'rec',type:'record',owner:'anne',words:40000}},{{id:'edit',type:'edit',owner:'anne',after:['rec']}},{{id:'deliver',type:'deliver',owner:'anne',after:['edit']}},{{id:'pickups',type:'pickups',owner:'anne',after:['deliver']}}]}})""")
    await pg.wait_for_timeout(300); await pg.goto(U+"#/ledger"); await pg.wait_for_timeout(1200)
    r = await pg.evaluate("""(()=>{ LL.compute && LL.compute(); const S=LL.S, sim=S.sim, by=k=>sim.st.find(o=>o.t.id==='t-tide'&&o.s.id===k), c=S.cfg;
      const pk=by('pickups'); return { rec:by('rec').finish, edit:by('edit').finish, del:by('deliver').finish, delAlloc:(sim.alloc[by('deliver').finish]||[]).filter(a=>a.tid==='t-tide'&&a.type==='deliver').length,
        editHours:Object.values(sim.alloc).flat().filter(a=>a.tid==='t-tide'&&a.type==='edit').length, pkStart:pk.start, pkFinish:pk.finish, finish:sim.out['t-tide'].finish, check:sim.out['t-tide'].check,
        tailIn:+c.tailIn, delay:+c.pickupDelay, want:LL.addBD(by('rec').finish, +c.tailIn), wantPk:LL.addBD(by('deliver').finish, +c.pickupDelay) }; })()""")
    print(r)
    check(r["del"] == r["want"] and r["edit"] == r["want"], "delivery is the last recording day + %d workdays (%s → %s)" % (r["tailIn"], r["rec"], r["del"]))
    check(r["editHours"] == 0, "in-house edits aren't a separate block of hours after recording")
    check(r["delAlloc"] == 1, "the delivery hour sits on the delivery day")
    check(r["finish"] == r["del"], "the title's completion date is the delivery date")
    check(r["pkStart"] and r["pkStart"] >= r["wantPk"] and r["pkFinish"] >= r["pkStart"], "pickups are still planned, starting %d workdays after delivery" % r["delay"])
    check(r["check"] and r["check"] > r["del"], "the check is still expected after delivery")
    print("ERRORS:", errs); await br.close()
asyncio.run(main()); srv.terminate()
