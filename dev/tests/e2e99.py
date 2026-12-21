# The whole book in one go (made-up duet, synthetic reads): Jack's "Send every chapter" sends each chapter he's recorded,
# with a report: a chapter whose ✂ count is off is flagged (⚠ takes for places); with no ✂ marks, word timing cuts
# each line and an unread line is reported as not found. Anne's "Re-splice every chapter" (typed RE-SPLICE) brings each
# send in, splices lines not in yet, swaps in new cuts after a re-send, and reports a line that has no recording as missing.
# Both buttons live on the Book page, folded under "Whole book".
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8689","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8689/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: asyncio.ensure_future(d.accept("RE-SPLICE") if d.type == "prompt" else d.accept()))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Bulk Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Anne', f:'Anne', m:'Jack'}); Store.saveBook(b,true);})()")
    nch = await pg.evaluate("Store.books[0].chapters.length"); print("chapters:", nch)
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    # a read of every line but `skip` (by word timing, no ✂ marks): line k is a burst at 1+2k
    MAKE = """(async(skip)=>{ const B=Booth.state, R=48000, rs=Booth._test.myRuns(), n=rs.length, L=2*n+2, x=new Float32Array(R*L);
      const burst=(a,d)=>{ for(let i=Math.round(a*R);i<Math.round((a+d)*R);i++) x[i]=0.4*Math.sin(i/9)*(0.6+0.4*Math.sin(i/2000)); };
      const d=await Booth._test.dir(), name='synth-'+B.ci+'-'+Date.now()+'.wav';
      B.audio.anchors=[]; B.audio.markers=[];
      rs.forEach((r,k)=>{ if(k===skip) return; burst(1+2*k,0.8); B.audio.anchors.push([1+2*k+0.2, r.from+1], [1+2*k+0.6, r.to]); });
      const w=await (await d.getFileHandle(name,{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      B.audio.tracks[0].clips=[{file:name,at:0,off:0,dur:L}]; Store.saveBook(B.book,true); Booth._test.edited(); return n; })"""
    jch = []
    for ci in range(nch):
      await pg.goto(U+f"#/booth/{bid}/{ci}"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(700)
      n = await pg.evaluate("Booth._test.myRuns().length")
      if n >= 2 and len(jch) < 2:
        jch.append(ci); await pg.evaluate(MAKE + ("(1)" if len(jch) == 2 else "(-1)")); await pg.wait_for_timeout(400)
    print("Jack's recorded chapters:", jch)
    # the second chapter also gets a ✂ mark that makes the pieces one more than the lines; listening off: not sent
    await pg.evaluate("0")
    await pg.goto(U+f"#/booth/{bid}/{jch[1]}"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(800)
    # (and no word timing to check the marks by: follow-along was off)
    await pg.evaluate("(()=>{ const B=Booth.state; window._an=B.audio.anchors; B.audio.anchors=[]; B.audio.markers=[{id:'c1',t:2.9,w:0,ctx:'',note:'✂ line ends',cut:true,done:true},{id:'c2',t:6.9,w:0,ctx:'',note:'✂ line ends',cut:true,done:true}]; Store.saveBook(B.book,true); })()")
    await pg.evaluate("Booth._test.bulkSend()"); await pg.wait_for_selector(".bulk-report", timeout=120000)
    rep = await pg.inner_text(".bulk-report"); print(rep)
    check("⚠" in rep and "takes for" in rep, "a chapter whose count is off is sent and flagged with its count")
    await pg.click(".bulk-report [data-x]")
    # fixed: no marks in that chapter; everything sends
    await pg.goto(U+f"#/booth/{bid}/{jch[1]}"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(800)
    await pg.evaluate("(()=>{ const B=Booth.state; B.audio.markers=[]; B.audio.anchors=window._an; Store.saveBook(B.book,true); })()")
    await pg.evaluate("Booth._test.bulkSend()"); await pg.wait_for_selector(".bulk-report", timeout=120000)
    rep = await pg.inner_text(".bulk-report"); print(rep)
    check("Not sent" not in rep and rep.count("lines sent") >= 2 and "not found: “Now.”" in rep, "both chapters sent by word timing; the unread line is reported as not found")
    await pg.click(".bulk-report [data-x]")
    # Anne: the whole book
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    # Anne's own narration in those chapters (word timing is where Jack's lines go)
    for ci in jch:
      await pg.goto(U+f"#/booth/{bid}/{ci}"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1500)
      await pg.evaluate(MAKE + "(-1)"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    await pg.evaluate("Booth._test.bulkResplice()"); await pg.wait_for_selector(".bulk-report", timeout=180000)
    rep = await pg.inner_text(".bulk-report"); print(rep)
    check("spliced in" in rep, "lines not in yet are spliced in")
    check("1 missing" in rep, "the line with no recording is reported missing")
    await pg.click(".bulk-report [data-x]")
    placed = await pg.evaluate(f"""(async()=>{{ const out=[]; for (const ci of {jch}) {{ await Booth._test.openChapter(ci); await new Promise(r=>setTimeout(r,900)); out.push([Booth._test.theirRuns().filter(x=>Booth._test.placedClip(x)).length, Booth._test.theirRuns().length]); }} return out; }})()""")
    print("placed per chapter:", placed)
    check(placed[0][0] == placed[0][1] and placed[1][0] == placed[1][1] - 1, "every sent line is in; only the missing one isn't")
    side = await pg.inner_text("body")
    await pg.evaluate("Booth._test.act && 0")
    # Jack sends again: Anne's whole-book re-splice swaps the new cuts in
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/{jch[0]}"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    await pg.wait_for_timeout(1100)
    await pg.evaluate("Booth._test.bulkSend()"); await pg.wait_for_selector(".bulk-report", timeout=120000); await pg.click(".bulk-report [data-x]")
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    await pg.evaluate("Booth._test.bulkResplice()"); await pg.wait_for_selector(".bulk-report", timeout=180000)
    rep = await pg.inner_text(".bulk-report"); print(rep)
    check("swapped for new cuts" in rep, "a re-send is swapped in across the book")
    # the Whole book buttons are on the Book page, not in Collaborate
    await pg.goto(U+f"#/book/{bid}"); await pg.wait_for_timeout(800)
    check(await pg.evaluate("!!document.querySelector('[data-bulk=send]') && !!document.querySelector('[data-bulk=resplice]')"), "Send / Re-splice every chapter are on the Book page")
    # the button itself, as Jack, with Anne shown as having the book open: it opens the Booth, waits for it, and sends
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/book/{bid}"); await pg.wait_for_timeout(800)
    await pg.evaluate("document.querySelectorAll('.overlay').forEach(o=>o.remove()); document.querySelectorAll('details').forEach(d=>d.open=true)"); await pg.click("[data-bulk=send]")
    await pg.wait_for_selector(".bulk-report", timeout=120000); rep = await pg.inner_text(".bulk-report")
    check("Sent every chapter" in rep, "the Book page button runs the whole-book send")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
