# Royalty estimates (made-up titles): per-day and range estimates on cards, the monthly forecast = estimates + other
# royalties above them (never both), the drift notice at 25%, and 12 months of estimate in Net / per hour, marked est.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8692","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8692/index.html?test"
def LL_now_ok(w, now):
  return now not in (w.get('l3') or [])
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(900)
    ym = await pg.evaluate("(()=>{const t=LL.TODAY(),d=k=>{const x=new Date(+t.slice(0,4),+t.slice(5,7)-1+k,1,12);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0');};return {f:d(-4),a:d(-3),b:d(-2),c:d(-1),n:d(1)};})()")
    st = "[{id:'rec-anne',type:'record',owner:'anne',words:8000,done:true,doneDate:'%s-02'},{id:'edit',type:'edit',owner:'anne',after:['rec-anne'],done:true,doneDate:'%s-02'},{id:'deliver',type:'deliver',owner:'anne',after:['edit'],done:true,doneDate:'%s-02'}]" % (ym["f"],ym["f"],ym["f"])
    await pg.evaluate(f"""LL.put('titles','t-moth',{{kind:'narration',status:'done',name:'Moth Choir',client:'Our own',category:'S',rateModel:'pfh',rate:0,software:0,color:'#4f7a8c',invoiceDate:'{ym["f"]}-02',
      royalty:{{low:8,high:null,per:'day',from:'{ym["f"]}-01'}},stages:{st}}})""")
    await pg.evaluate(f"""LL.put('titles','t-salt',{{kind:'narration',status:'done',name:'Salt Psalm',client:'Wren Hollis',category:'S',rateModel:'pfh',rate:0,software:0,color:'#9c6b8e',invoiceDate:'{ym["f"]}-02',
      royalty:{{low:25,high:50,per:'month',from:'{ym["f"]}-01'}},stages:{st}}})""")
    await pg.evaluate(f"LL.put('logs','l-moth',{{date:'{ym['f']}-02',person:'anne',raw:'',entries:[{{person:'anne',titleId:'t-moth',hours:4,kind:'work'}}]}})")
    await pg.wait_for_timeout(400); await pg.goto(U+"#/ledger"); await pg.wait_for_timeout(1200)
    q = """(()=>{LL.compute();const S=LL.S,f=LL.views&&0;const fc=LL._roy.forecasts(LL.TODAY(),LL.addDays(LL.TODAY(),40));
      return {est:LL._roy.month('%s'),fc,drift:LL._roy.drift(),real:LL._roy.real('t-moth')};})()""" % ym["n"]
    r = await pg.evaluate(q); print(r)
    check(abs(r["est"] - (8*30.4 + 37.5)) < 0.01, "estimates: $8 a day = $243.20 a month, plus $25–$50 planned at $37.50")
    check(r["fc"] and r["fc"][0]["amount"] == 281 and r["fc"][0]["other"] == 0, "with no deposits the forecast is the estimates alone ($281)")
    check(abs(r["real"]["roy"] - 8*30.4*12) < 0.01 and r["real"]["net"] == 0 and r["real"]["hourlyEst"] > 0 and r["real"]["hourly"] == 0, "Net / per hour add 12 months of estimate; the real figures stay real")
    for m in ("a","b","c"): await pg.evaluate(f"LL.put('deposits','dep-{m}',{{date:'{ym[m]}-20',amount:100,kind:'royalty',note:'',by:'Anne'}})")
    await pg.wait_for_timeout(500); r = await pg.evaluate(q); print(r)
    check(r["fc"][0]["amount"] == 281 and r["fc"][0]["other"] == 0, "deposits below the estimates don't add anything on top")
    check(r["drift"] and r["drift"]["act"] == 100, "running 64%% below the estimates raises the drift flag")
    for m in ("a","b","c"): await pg.evaluate(f"LL.patch('deposits','dep-{m}',{{amount:400}})")
    await pg.wait_for_timeout(500); r = await pg.evaluate(q); print(r)
    check(r["fc"][0]["amount"] == 400 and r["fc"][0]["other"] == 119, "deposits above the estimates come in as other royalties, counted once ($281 + $119)")
    check(r["drift"] and r["drift"]["act"] == 400, "running 42% above also raises it")
    for m in ("a","b","c"): await pg.evaluate(f"LL.patch('deposits','dep-{m}',{{amount:300}})")
    await pg.wait_for_timeout(500); r = await pg.evaluate(q)
    check(not r["drift"], "within 25% there's no flag")
    for m in ("a","b","c"): await pg.evaluate(f"LL.patch('deposits','dep-{m}',{{amount:100}})")
    # weekly checks this month: each adds (none replaces another), this month's forecast is what's still to come, and the
    # unfinished month stays out of the average
    now = await pg.evaluate("LL.TODAY().slice(0,7)")
    await pg.evaluate(f"LL.put('deposits','dep-w1',{{date:'{now}-01',amount:94,kind:'royalty',note:'',by:'Anne'}})")
    await pg.evaluate(f"LL.put('deposits','dep-w2',{{date:'{now}-01',amount:50,kind:'royalty',note:'',by:'Anne'}})"); await pg.wait_for_timeout(500)
    w = await pg.evaluate("""(()=>{LL.compute();const S=LL.S,got=S.deposits.filter(d=>d.date.slice(0,7)===LL.TODAY().slice(0,7)).reduce((a,d)=>a+d.amount,0),f=LL._roy.forecasts(LL.TODAY(),LL.addDays(LL.TODAY(),60)),m=LL._roy.model();
      return {got, first:f[0], avg:m&&m.amount, l3:m&&m.l3};})()"""); print(w)
    check(w["got"] == 144, "two checks in the same week add up ($94 + $50 = $144)")
    check(w["avg"] == 100 and LL_now_ok(w, now), "the unfinished month stays out of the three-month average")
    check(w["first"]["date"][:7] == now and w["first"]["amount"] == 281 - 144 and w["first"]["got"] == 144, "this month's forecast is what's still expected ($281 − $144 = $137)")
    for k in ("w1","w2"): await pg.evaluate(f"LL.del('deposits','dep-{k}')")
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(300); await pg.goto(U+"#/almanac"); await pg.wait_for_timeout(1200)
    body = await pg.inner_text("body")
    check("Royalties are running" in body, "the drift notice shows in the planner")
    await pg.goto(U+"#/titles"); await pg.wait_for_timeout(1200)
    body = await pg.inner_text("body")
    check("est." in body, "Finished titles mark the estimate")
    await pg.evaluate("LL.titleForm(LL.tById('t-salt'),'narration')"); await pg.wait_for_timeout(400)
    vals = await pg.evaluate("['f-rlo','f-rhi','f-rper'].map(i=>document.getElementById(i).value)")
    check(vals == ["25","50","month"], "the card's form shows the estimate")
    await pg.fill("#f-rhi", "60"); await pg.click('[data-act="save-title"]'); await pg.wait_for_timeout(900)
    rr = await pg.evaluate("LL.tById('t-salt').royalty")
    check(rr["low"] == 25 and rr["high"] == 60 and rr["per"] == "month", "saving keeps the estimate (now $25–$60)")
    await pg.evaluate("LL.patch('titles','t-salt',{status:'active'})"); await pg.wait_for_timeout(600)
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(300); await pg.goto(U+"#/titles"); await pg.wait_for_timeout(1200)
    check("$25–$60 a month" in await pg.inner_text("body"), "the card shows the range")
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(1500)
    dtx = await pg.inner_text("body")
    check("👑 Next 12 months (est.) · $510" in dtx, "the Dashboard card shows the next 12 months ($42.50 a month × 12 = $510)")
    await pg.goto(U+"#/titles"); await pg.wait_for_timeout(1200)
    body = await pg.inner_text("body")
    check("Next 12 months (est.)" in body and "$300–$720 (~$510)" in body, "the card shows the next 12 months like a check (range $300–$720, ~$510)")
    await pg.evaluate("LL.saveCfg({goals:Object.assign({},LL.S.cfg.goals,{royalty:3600})})"); await pg.wait_for_timeout(800)
    await pg.goto(U+"#/goals"); await pg.wait_for_timeout(1800)
    g = await pg.evaluate("""(()=>({txt:document.body.innerText, roy:!!document.querySelector('.gl-roy'), royf:!!document.querySelector('.gl-royf'), bars:document.querySelectorAll('.gl-rbar').length, goal:document.querySelector('[data-gcfg="goals.royalty"]')?.value}))()""")
    i=g["txt"].lower().find("👑 royalties"); print(g["txt"][i:i+400])
    check(g["goal"] == "3600", "Goals has a royalty goal tile")
    check("👑 royalties" in g["txt"].lower() and "by Dec 31" in g["txt"] and "$300" in g["txt"], "the Royalties card shows received this year and the year-end outlook")
    check(g["roy"] and g["royf"] and g["bars"] == 12, "The year has a royalties line and its forecast; the card has 12 months of bars")
    import os
    if os.environ.get("SHOT"):
      el = pg.locator("section.card", has_text="Royalties by month").first; await el.screenshot(path="/tmp/roycard.png")
      el = pg.locator("section.card:has(svg[aria-label^=\"Earned this year\"])").first; await el.screenshot(path="/tmp/royyear.png")
    print("ERRORS:", errs); check(not errs, "no page errors"); await br.close()
asyncio.run(main()); srv.terminate()
