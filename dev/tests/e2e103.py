# Pickups for a co-narrator's lines (made-up duet): a line not in his recording is left Empty and asked of him; his
# pickup comes in as that line's audio. A fix earlier in the chapter, or his next send, keeps it (and it takes none of his
# takes). A pickup marked in but no longer in the chapter (lost to an older version) comes in again, into its slot if the
# line has one.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8703","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8703/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Pin Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Anne', f:'Anne', m:'Jack'}); Store.settings.narrators=[{name:'Anne',pace:4035},{name:'Jack',pace:2000}]; Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    # Jack's read: line k (k ≥ 1) a 0.8 s burst at 1+2k with a ✂ after it; line 1 not read; a 0.5 s flub of line 5 at 8.3 s
    n = await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, rs=Booth._test.myRuns(), n=rs.length, L=2*n+3, x=new Float32Array(R*L);
      const burst=(a,d)=>{ for(let i=Math.round(a*R);i<Math.round((a+d)*R);i++) x[i]=0.4*Math.sin(i/9)*(0.6+0.4*Math.sin(i/2000)); };
      const at=k=> 1+2*k+(k>=4?0.8:0);
      B.audio.anchors=[]; B.audio.markers=[];
      for (let k=1;k<n;k++) { burst(at(k),0.8); B.audio.anchors.push([at(k)+0.2, rs[k].from+1], [at(k)+0.7, rs[k].to]); B.audio.markers.push({id:'c'+k,t:at(k)+0.9,w:rs[k].to,ctx:'',note:'✂',cut:true,done:true}); }
      burst(8.3,0.5); B.audio.anchors.push([8.4, rs[4].from], [8.7, rs[4].from+1]); B.audio.markers.push({id:'cf',t:8.9,w:rs[4].from,ctx:'',note:'✂',cut:true,done:true});
      B.audio.anchors.sort((a,b)=>a[0]-b[0]);
      const d=await Booth._test.dir(), w=await (await d.getFileHandle('synth.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      B.audio.tracks[0].clips=[{file:'synth.wav',at:0,off:0,dur:L}]; Store.saveBook(B.book,true); Booth._test.edited(); return n; })()""")
    print("Jack's lines:", n)
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(400)
    heard = await pg.evaluate("(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); const p=JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()), R=Booth._test.myRuns(); return p.pieces.map(q=>R.findIndex(x=>x.from===q.heard)+1); })()")
    print("takes, and the line his word timing heard in each:", heard)
    check(len(heard) == n and heard[3] == 5 and heard[4] == 5, "each take carries the line he was reading (the flub and line 5's take both heard as line 5)")
    # Anne: line 1 already has a pickup (dropped where nothing of his was)
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1500)
    await pg.evaluate("""(()=>{ const B=Booth.state, R=Booth._test.theirRuns(); Booth._test.addTrack(true); const t=B.audio.tracks[B.audio.tracks.length-1]; t.clips.push({file:'pk-test.wav',at:30,off:0,dur:2,line:{r:'Jack',from:R[0].from}}); Booth._test.duetData().Jack && delete Booth._test.duetData().Jack; })()""")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(1500)
    L = """(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; return { p: R.map(x=>{ const l=d.lines.find(z=>z.from===x.from); return l ? (l.pk ? 'pk' : l.pieces[0]) : null; }), clip8: Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.from===R[7].from).map(c=>c.file) }; })()"""
    # line 8 wasn't in his recording: Anne marks it Empty and asks him for a pickup; he records it (his reply, faked)
    await pg.evaluate("Booth._test.orderFix('Jack', Booth._test.theirRuns()[7].from, 'empty')"); await pg.wait_for_timeout(800)
    await pg.evaluate("Booth._test.askPickup(Booth._test.theirRuns()[7], 'Missing from your recording')"); await pg.wait_for_timeout(600)
    await pg.evaluate("""(async()=>{ const B=Booth.state, q=Booth._test.pkMine().find(z=>z.w0===Booth._test.theirRuns()[7].from), R=48000, x=new Float32Array(R*2); for (let i=0;i<R;i++) x[i+R/2]=0.3*Math.sin(i/7);
      const d=await Store.pickupsDir(B.book, 'Jack', true), w=await (await d.getFileHandle('pk1.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      await Store.savePickupReply(B.book, 'Jack', q.id, { file:'pk1.wav', dur:2, made:new Date().toISOString() }); })()""")
    await pg.evaluate("Booth._test.applyPickups(true)"); await pg.wait_for_timeout(800)
    d0 = await pg.evaluate(L); print("pickup in:", d0)
    check(d0["p"][7] == "pk", "his pickup comes in as line 8's audio")
    # a fix earlier in the chapter re-flows the takes: the pickup stays, and takes none of his takes
    await pg.evaluate("Booth._test.orderFix('Jack', Booth._test.theirRuns()[2].from, 'skip')"); await pg.wait_for_timeout(800)
    d1 = await pg.evaluate(L); print("after Skip on line 3:", d1)
    check(d1["p"][7] == "pk" and "pk" not in [v for i, v in enumerate(d1["p"]) if i != 7], "after a fix the pickup is still line 8's, and the takes flow around it")
    # Jack sends again (same takes): the pickup is still there
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(1200)
    d2 = await pg.evaluate(L); print("after his send comes in again:", d2)
    check(d2["p"][7] == "pk", "a new send doesn't lose the pickup")
    # lost (an older version dropped it): marked in, but not in the chapter. It comes in again, and into its slot when it has one
    await pg.evaluate("""(()=>{ const B=Booth.state, R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; d.lines = d.lines.filter(l=>!l.pk); B.audio.markers.push({ id:'sl8', t: 12, w:0, ctx:'', note:'slot', slot:{ r:'Jack', from:R[7].from }, done:false }); })()""")
    await pg.evaluate("Booth._test.applyPickups(true)"); await pg.wait_for_timeout(1200)
    d3 = await pg.evaluate(L); print("a lost pickup, after opening the chapter:", d3)
    check(d3["p"][7] == "pk" and len(d3["clip8"]) == 1 and d3["clip8"][0].startswith("pk-"), "a pickup marked in but missing from the chapter comes back, and goes into its slot")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
