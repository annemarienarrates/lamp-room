# Book progress counts each reader's recorded lines, not the chapter's status (made-up duet): one reader exporting
# their part doesn't make the whole chapter count; a chapter counts as recorded once everyone's part is; the card's
# percentage shows each reader's share on hover; the Booth shows My Progress; exporting with a partner's part still
# to record leaves the status alone; a chapter marked by hand with no recording here still counts by its status.
from _env import *
import asyncio, subprocess, sys, re
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8689","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8689/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--autoplay-policy=no-user-gesture-required"])
    pg = await (await b.new_context(viewport={"width":1440,"height":900})).new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Progress Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    info = await pg.evaluate("""(()=>{ const b=Store.books[0]; b.parts={n:'Wren', f:'Wren', m:'Tobin'}; Store.settings.narrators=[{name:'Wren',pace:4035},{name:'Tobin',pace:2000}];
      const inc=b.chapters.filter(c=>c.included); inc.forEach(c=>{ c.status='todo'; c.prog={}; }); const c=inc[0], w=Prep.wordsByReader(c,b), T=Prep.tokens(c);
      // Wren has finished her part of chapter 1 and exported it ("edited"); Tobin is half way through his
      let tob=[]; T.forEach((t,i)=>{ if (Prep.readerOf(t.part,c,b)==='Tobin') tob.push(i); }); const half=tob[Math.floor(tob.length/2)];
      c.prog={Wren:{done:true,readTo:T.length,pos:T.length,boothSec:60}, Tobin:{done:false,readTo:half,pos:half,boothSec:30}}; c.status='edited';
      Store.saveBook(b,true); return {w, tobHalf:tob.filter(i=>i<half).length, total:inc.reduce((a,x)=>a+x.words,0), n:inc.length, ch1:c.words}; })()""")
    print("setup:", info)
    async def card():
      await pg.goto(U+"#/goals"); await pg.wait_for_timeout(200); await pg.goto(U+"#/library"); await pg.wait_for_selector(f".project-card[data-id='{bid}']"); await pg.wait_for_timeout(300)
      for _ in range(20):
        r = await pg.evaluate(f"""(()=>{{ const c=document.querySelector(".project-card[data-id='{bid}']"); return c && {{ txt:c.innerText, tip:[...c.querySelectorAll('.project-meta span[title]')].map(s=>s.title).join('|') }}; }})()""")
        if r and "words" in r["txt"]: return r
        await pg.wait_for_timeout(250)
      return r
    c = await card(); print("card:", c["txt"].replace("\n"," | ")[:300], "| hover:", c["tip"])
    rec = int(re.search(r"([\d,]+) / [\d,]+ words", c["txt"]).group(1).replace(",",""))
    expect = info["w"]["Wren"] + info["tobHalf"]
    check(rec == expect, "recorded = Wren's whole part + Tobin's half of his (%d), not the whole chapter (%d)" % (expect, info["ch1"]))
    check("0 / %d chapters recorded" % info["n"] in c["txt"], "the chapter doesn't count as recorded until everyone's part is")
    check("Wren 100%" not in c["tip"] and "Wren" in c["tip"] and "Tobin" in c["tip"], "hovering the percentage shows each reader's own progress")
    # Tobin finishes: the whole chapter counts, with its status
    await pg.evaluate("(()=>{ const b=Store.books[0], c=b.chapters.filter(c=>c.included)[0]; c.prog.Tobin.done=true; Store.saveBook(b,true); return Store.flushAll && Store.flushAll(); })()")
    print("prog in memory:", await pg.evaluate("JSON.stringify(Store.books[0].chapters.filter(c=>c.included)[0].prog)"))
    c = await card(); print("prog after reload:", await pg.evaluate("JSON.stringify(Store.books[0].chapters.filter(c=>c.included)[0].prog)")); print("after:", c["txt"].replace("\n"," | ")[:200]); rec = int(re.search(r"([\d,]+) / [\d,]+ words", c["txt"]).group(1).replace(",",""))
    check(rec == info["ch1"] and "1 / %d chapters recorded" % info["n"] in c["txt"], "once both have finished, the whole chapter counts")
    # a chapter marked by hand, nobody recording it here: still counts by its status
    await pg.evaluate("(()=>{ const b=Store.books[0], c=b.chapters.filter(c=>c.included)[1]; if(c){ c.status='recorded'; c.prog={}; Store.saveBook(b,true);} })()")
    if info["n"] > 1:
      c = await card(); check("2 / %d chapters recorded" % info["n"] in c["txt"], "a chapter marked recorded with no Lamp Room recording still counts")
    # the Booth: My Progress; exporting with Tobin's part not done leaves the status alone
    await pg.evaluate("(()=>{ const b=Store.books[0], c=b.chapters.filter(c=>c.included)[0]; c.prog.Tobin.done=false; c.status='todo'; Store.saveBook(b,true); localStorage.setItem('lr-me','Wren'); })()")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    bar = await pg.evaluate("document.querySelector('#stats-bar').innerText"); print("bar:", bar.replace("\n"," ")[:160])
    mp = await pg.evaluate("Math.floor(100*Booth.state.bookDone/Booth.state.bookMine)")
    check("My Progress" in bar and ("%d%%" % mp) in bar, "the Booth shows My Progress (%d%%)" % mp)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, d=await Booth._test.dir(), x=new Float32Array(R*3); for(let i=0;i<x.length;i++) x[i]=0.2*Math.sin(i/9); const w=await (await d.getFileHandle('n.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close(); B.audio.tracks[0].clips=[{file:'n.wav',at:0,off:0,dur:3}]; Booth._test.edited(); })()""")
    await pg.evaluate("Booth.state.exp={fmt:'wav',dest:'folder'}; Booth._test.exportDialog()"); await pg.wait_for_selector(".overlay #xgo", timeout=5000)
    await pg.click(".overlay #xgo"); await pg.wait_for_function("!document.querySelector('.overlay #xgo')", timeout=20000); await pg.wait_for_timeout(500)
    st = await pg.evaluate("Booth.state.chap.status"); print("status after Wren's export:", st)
    check(st == "todo", "exporting her part while Tobin's isn't recorded leaves the chapter's status alone")
    print("ERRORS:", errs); await b.close()
asyncio.run(main()); srv.terminate()
