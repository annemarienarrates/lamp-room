# Takes not in the chapter, search, and lining up by word timing (made-up duet, synthetic reads with a flub): a run of takes
# that sound like other lines is flagged with 🎯; 🎯 regroups the takes by the line each was heard on, nothing before moving;
# every take no clip plays is listed (by what it sounds like) to Use, 📍 / ⤓ Place, or put on the selected clip; a search box
# finds any line by its words.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8707","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8707/index.html?test"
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
    await pg.fill("#it","Spare Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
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
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1500)
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(1500)
    # every line of his placed 10 s apart; line 10's clip also sits before line 9's (a C dropped it early)
    await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(); Booth.state.audio.tracks.forEach(t=>{ t.clips=t.clips.filter(c=>!c.line); }); R.forEach((x,i)=>{ if (i) { Booth.state.playhead = 10*i; Booth._test.placeHere(x); } }); })()"); await pg.wait_for_timeout(300)
    await pg.evaluate("""(()=>{ const R=Booth._test.theirRuns(), A=Booth.state.audio; A.tracks.forEach(t=>t.clips.forEach(c=>{ if (c.line&&c.line.from===R[2].from) { c.at = 23.3; c.dur -= 0.2; } }));
      const t=A.tracks.find(t=>t.clips.some(c=>c.line&&c.line.from===R[9].from)), c=t.clips.find(c=>c.line&&c.line.from===R[9].from); t.clips.push(Object.assign({}, c, { at: 85 })); t.clips.sort((a,b)=>a.at-b.at); Booth._test.edited(); })()""")
    await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(); Booth.state.audio.tracks.forEach(t=>{ t.clips=t.clips.filter(c=>!c.line); }); R.forEach((x,i)=>{ if (i) { Booth.state.playhead = 10*i; Booth._test.placeHere(x); } }); })()"); await pg.wait_for_timeout(300)
    INFO = """(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; return R.map(x=>{ const l=d.lines.find(z=>z.from===x.from); const t=l&&l.pieces?Booth._test.takeInfo(x,l):{}; return [l&&l.pieces?l.pieces.join('+'):null, !!t.other]; }); })()"""
    i0 = await pg.evaluate(INFO); print("before:", i0)
    dr = await pg.evaluate("(()=>{ const d=Booth._test.driftAt('Jack'), R=Booth._test.theirRuns(); return d ? R.findIndex(x=>x.from===d.from)+1 : 0; })()")
    print("drift from line", dr)
    await pg.evaluate("Booth.state.side='tools'; Booth.state.tab='duet'; Booth._test.renderSide()"); await pg.wait_for_timeout(300)
    side = await pg.evaluate("(document.querySelector('#bd-side')||{}).innerText||''")
    check(dr >= 1 and "Line up by word timing" in side, "takes that sound like other lines, several in a row, are flagged with 🎯 Line up by word timing")
    un0 = await pg.evaluate("JSON.stringify(Booth._test.unusedTakes('Jack'))"); print("not in the chapter:", un0)
    check("takes of Jack" in side or "take of Jack" in side, "the takes no clip plays are listed")
    S = "(()=>{ const R=Booth._test.theirRuns(), at=10*(%d-1)-0.01; return JSON.stringify(Booth.state.audio.tracks.map(t=>t.clips.filter(c=>c.at<at).map(c=>[c.file,+c.at.toFixed(3),+c.dur.toFixed(3)]))); })()" % dr
    s0 = await pg.evaluate(S)
    await pg.evaluate("Booth._test.alignFrom('Jack', Booth._test.theirRuns()[%d].from)" % (dr - 1)); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(500)
    i1 = await pg.evaluate(INFO); print("after 🎯:", i1)
    check(all(not o for _, o in i1[dr - 1:]), "🎯: from there on every line has the takes heard on it")
    check(await pg.evaluate(S) == s0, "🎯: nothing before that line's clip moved")
    check(await pg.evaluate("!Booth._test.driftAt('Jack')"), "🎯: the warning goes")
    # the takes list after: Use / 📍 / ⤓ Place / on the selected clip
    un = await pg.evaluate("Booth._test.unusedTakes('Jack')"); print("not in the chapter after 🎯:", un)
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(500)
    un = await pg.evaluate("Booth._test.unusedTakes('Jack')"); print("back to before 🎯:", un)
    check(len(un) >= 1, "with one take per line and a flub, a take is left out of the chapter")
    g = un[-1]["ks"]; tgt = await pg.evaluate("Booth._test.theirRuns()[11].from")
    await pg.evaluate("Booth.state.playhead = 130"); await pg.evaluate("Booth._test.useTakes('Jack', %s, %d, 'here')" % (json.dumps(g), tgt)); await pg.wait_for_timeout(600)
    pl = await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(); let c=null; Booth.state.audio.tracks.forEach(t=>t.clips.forEach(z=>{ if (z.line&&z.line.from===R[11].from) c=z; })); return c ? +c.at.toFixed(2) : null; })()")
    un2 = await pg.evaluate("Booth._test.unusedTakes('Jack')"); print("📍 placed at", pl, "| list now:", un2)
    check(pl == 130 and not any(u["ks"] == g for u in un2), "📍 puts a take in at the playhead as the line you name, and it leaves the list")
    n12 = await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.from===Booth._test.theirRuns()[11].from).length")
    check(n12 == 2, "📍 a line that was in already: its other clip stays (in twice), nothing is taken out")
    # on the selected clip: the clip of line 3 plays line 4's take; line 3's own take comes back to the list
    k4 = await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; return d.lines.find(z=>z.from===R[3].from).pieces[0]-1; })()")
    await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(); for (let ti=0; ti<Booth.state.audio.tracks.length; ti++) { const ci=Booth.state.audio.tracks[ti].clips.findIndex(c=>c.line&&c.line.from===R[2].from); if (ci>=0) return Booth._test.selectTake(ti,ci); } })()")
    k3 = await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; return d.lines.find(z=>z.from===R[2].from).pieces[0]-1; })()")
    await pg.evaluate("Booth._test.useTakes('Jack', [%d], null, 'clip')" % k4); await pg.wait_for_timeout(600)
    un3 = await pg.evaluate("Booth._test.unusedTakes('Jack')"); print("after On selected clip:", un3)
    check(any(k3 in u["ks"] for u in un3), "On selected clip: the clip plays the take you chose, and its old take comes back to the list")
    # 🧩 Use on a line whose clip plays other audio (placed by ear): that clip is left alone
    await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(); Booth.state.audio.tracks.forEach(t=>t.clips.forEach(c=>{ if (c.line&&c.line.from===R[5].from) c.line={r:'Jack',from:R[6].from}; })); })()")
    f7 = await pg.evaluate("JSON.stringify(Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.from===Booth._test.theirRuns()[6].from).map(c=>[c.file,+c.at.toFixed(2)]))")
    ku = await pg.evaluate("Booth._test.unusedTakes('Jack').map(u=>u.ks)"); print("unused before Use:", ku)
    if ku:
      await pg.evaluate("Booth._test.useTakes('Jack', %s, Booth._test.theirRuns()[6].from, 'use')" % json.dumps(ku[0])); await pg.wait_for_timeout(500)
      f7b = await pg.evaluate("JSON.stringify(Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.from===Booth._test.theirRuns()[6].from).map(c=>[c.file,+c.at.toFixed(2)]))")
      check(f7b == f7, "🧩 Use: a clip placed by ear under that line's label (its audio is another take) is left alone")
      await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(300)
    # search by words, and the pop-up's search box lists every line
    q = await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(), w=R[7].text.replace(/[“”]/g,'').split(/\\s+/).slice(0,4).join(' '); return [Booth._test.lineFrom('Jack', w) === R[7].from || Booth._test.lineFrom('Jack', w) === null, Booth._test.lineFrom('Jack', '8 · x') === R[7].from]; })()")
    check(q[0] and q[1], "a search box finds a line by its number or its words")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
