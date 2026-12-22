# A fix stays where you make it (made-up duet, synthetic reads): Jack's lines are placed, and Anne's hand work early in the
# chapter (a line taken out, a line moved and trimmed) survives a pin further on: only the pinned line and the ones after
# it change, swapped where they sit; a line taken out isn't put back. A later fix leaves the pin and everything before it
# alone; ⌘Z undoes a fix, takes and clips alike. Pinning a take an earlier line already has leaves that line be, and both
# rows say "same take as".
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8702","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8702/index.html?test"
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
    L = """(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; const clip=x=>{ for (const t of Booth.state.audio.tracks) { const c=t.clips.find(c=>c.line&&c.line.from===x.from); if (c) return [+c.at.toFixed(2), +c.dur.toFixed(2), c.file]; } return null; };
      return { p: R.map(x=>{ const l=d.lines.find(z=>z.from===x.from); return l ? l.pieces[0] : null; }), c: R.map(clip), dup: R.map(x=>{ const t=Booth._test.takeInfo(x, d.lines.find(z=>z.from===x.from)); return t.dup ? R.indexOf(t.dup)+1 : 0; }) }; })()"""
    # every line of his placed at 10 s apart; then hand work early in the chapter: line 2 taken out, line 3 moved and trimmed
    await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(); R.forEach((x,i)=>{ if (i) { Booth.state.playhead = 10*i; Booth._test.placeHere(x); } }); })()"); await pg.wait_for_timeout(300)
    await pg.evaluate("""(()=>{ const R=Booth._test.theirRuns(), A=Booth.state.audio;
      A.tracks.forEach(t=>{ t.clips = t.clips.filter(c=>!(c.line&&c.line.from===R[1].from)); });
      A.tracks.forEach(t=>t.clips.forEach(c=>{ if (c.line&&c.line.from===R[2].from) { c.at = 23.3; c.dur -= 0.2; } })); Booth._test.edited(); })()""")
    d0 = await pg.evaluate(L); print("before:", d0)
    # pin line 5's real take (5) to line 5: lines 5 on re-flow; lines 1-4 stay exactly as they are
    await pg.evaluate("Booth._test.orderPin('Jack', Booth._test.theirRuns()[4].from, 4)"); await pg.wait_for_timeout(1000)
    d1 = await pg.evaluate(L); print("after the pin:", d1)
    check(d1["c"][:4] == d0["c"][:4], "the lines before the pin stay exactly as they were: line 2 still out, line 3 still moved and trimmed")
    check(d1["p"][4] == 5 and d1["p"][5] == 6 and d1["c"][5][2] != d0["c"][5][2], "the pinned line and the ones after it take their new takes, swapped where they sit")
    check(d1["c"][1] is None, "a line you took out isn't put back")
    # a later fix (Skip take on line 9) leaves everything before line 9, the pin included, as it is
    await pg.evaluate("Booth._test.orderFix('Jack', Booth._test.theirRuns()[8].from, 'skip')"); await pg.wait_for_timeout(1000)
    d2 = await pg.evaluate(L); print("after Skip on line 9:", d2)
    check(d2["c"][:8] == d1["c"][:8] and d2["p"][:8] == d1["p"][:8], "a fix further on leaves every line before it, and the pin, in place")
    # Undo: back to before the Skip, fixes included
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(600)
    d3 = await pg.evaluate(L); print("after ⌘Z:", d3)
    check(d3["p"] == d1["p"] and d3["c"] == d1["c"], "⌘Z puts the Skip back, clips and takes alike")
    # pin a take an earlier line already has: the earlier line keeps it, both rows say "same take as"
    await pg.evaluate("Booth._test.orderPin('Jack', Booth._test.theirRuns()[6].from, 2)"); await pg.wait_for_timeout(1000)
    d4 = await pg.evaluate(L); print("pinning take 3 (line 4's) to line 7:", d4)
    check(d4["p"][3] == 3 and d4["p"][6] == 3 and d4["dup"][3] == 7 and d4["dup"][6] == 4 and d4["c"][:6] == d3["c"][:6], "line 4 keeps its take; lines 4 and 7 both say “same take as” the other; nothing before line 7 moved")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
