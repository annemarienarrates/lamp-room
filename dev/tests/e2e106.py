# Nothing before the clip you fix moves (made-up duet, synthetic reads): eight lines placed (one moved and trimmed, a later
# line dropped early), then every fix on the ninth clip leaves every clip before it exactly as it was; a ✓ Good line further
# on keeps its take; This take is… only relabels; ↪ Line up the rest; ⤓ Place leaves an earlier gap (flagged); resends
# keep the fixes before the first changed take.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8706","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8706/index.html?test"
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
    await pg.fill("#it","Lock Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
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
    # the lines before line 9's clip (at 80 s), as they are: clips on every track, takes and labels
    S = """(()=>{ const A=Booth.state.audio; return JSON.stringify(A.tracks.map(t=>t.clips.filter(c=>c.at<79.99).map(c=>[c.file,+c.at.toFixed(3),+c.dur.toFixed(3),+(c.off||0).toFixed(3),c.line?c.line.from:null]))); })()"""
    C9 = "(()=>{ const x=Booth._test.theirRuns()[8]; let c=null; Booth.state.audio.tracks.forEach(t=>t.clips.forEach(z=>{ if (z.line&&z.line.from===x.from&&Math.abs(z.at-80)<0.5) c=z; })); return c; })()"
    T = "(()=>{ const x=Booth._test.theirRuns()[%d]; let c=null; Booth.state.audio.tracks.forEach(t=>t.clips.forEach(z=>{ if (z.line&&z.line.from===x.from&&(!c||z.at<c.at)) c=z; })); return c ? [z=>0, c.file, +c.at.toFixed(2)].slice(1) : null; })()"
    s0 = await pg.evaluate(S)
    # line 11 ticked ✓ Good: locked, wherever it is
    await pg.evaluate("Booth._test.orderOk(Booth._test.theirRuns()[10])"); await pg.wait_for_timeout(200)
    l11 = await pg.evaluate(T % 10)
    for op in ["more", "fewer", "skip", "empty", "split"]:
      await pg.evaluate("Booth._test.orderFix('Jack', Booth._test.theirRuns()[8].from, '%s', %s)" % (op, C9)); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(300)
      s1 = await pg.evaluate(S); c85 = await pg.evaluate("Booth.state.audio.tracks.some(t=>t.clips.some(c=>Math.abs(c.at-85)<0.01&&c.line))")
      check(s1 == s0, op + " on the 9th clip: every clip before it stays exactly as it was (even line 10's clip that sits earlier, and the moved and trimmed line 3)")
      if op in ("more", "fewer", "skip"): check((await pg.evaluate(T % 10))[0] == l11[0], op + ": the ✓ Good line further on keeps its take (it may move along in time)")
      await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(400)
      check(await pg.evaluate(S) == s0, op + ": ⌘Z puts it back")
    # 📌 Pin on the 9th clip, and This take is… an earlier line: only the label changes, nothing else
    await pg.evaluate("Booth._test.orderPin('Jack', Booth._test.theirRuns()[8].from, 9, { src: %s })" % C9); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(300)
    check(await pg.evaluate(S) == s0, "📌 Pin on the 9th clip: nothing before it moves"); await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(400)
    files0 = await pg.evaluate("JSON.stringify(Booth.state.audio.tracks.map(t=>t.clips.map(c=>[c.file,+c.at.toFixed(3),+c.dur.toFixed(3)])))")
    await pg.evaluate("Booth._test.labelAs('Jack', Booth._test.theirRuns()[3].from, %s)" % C9); await pg.wait_for_timeout(600)
    lab = await pg.evaluate("(()=>{ const c=" + C9.replace("[8]","[3]").replace("Math.abs(z.at-80)<0.5","Math.abs(z.at-80)<0.5") + "; return [!!c, JSON.stringify(Booth.state.audio.tracks.map(t=>t.clips.map(c=>[c.file,+c.at.toFixed(3),+c.dur.toFixed(3)])))]; })()")
    check(lab[0] and lab[1] == files0, "This take is (an earlier line): the clip is that line now, and no clip anywhere moved or changed its audio")
    ed = await pg.evaluate("(()=>{ const c=" + C9.replace("[8]","[3]") + "; for (let ti=0;ti<Booth.state.audio.tracks.length;ti++){ const ci=Booth.state.audio.tracks[ti].clips.indexOf(c); if (ci>=0) Booth._test.selectTake(ti,ci); } return (document.querySelector('#line-ed')||{}).innerText||''; })()")
    check("in twice" in ed and "Line up the rest" in ed, "its pop-up says the line is in twice and offers ↪ Line up the rest from here")
    await pg.click("#line-ed [data-le='rest']"); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(500)
    check(await pg.evaluate(S) == s0, "↪ Line up the rest: nothing before the clip moves")
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(300); await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(300)
    check(await pg.evaluate(S) == s0, "⌘Z twice: back as it was")
    # ⤓ Place a line that's in earlier, at a later spot: nothing is taken out (both stay, in twice), nothing before it moves
    B4 = "Booth.state.audio.tracks.map(t=>t.clips.map(c=>[c.file,+c.at.toFixed(3),+c.dur.toFixed(3)]))"
    pre = await pg.evaluate(B4)
    await pg.evaluate("Booth.state.playhead = 125; Booth._test.placeAtX(Booth._test.theirRuns()[4])"); await pg.wait_for_timeout(600)
    two = await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.from===Booth._test.theirRuns()[4].from).map(c=>+c.at.toFixed(1))")
    print("line 5 now at:", two)
    cut = lambda A, t: [[c for c in tr if c[1] < t - 0.01] for tr in A]
    post = await pg.evaluate(B4)
    check(cut(post, max(two)) == cut(pre, max(two)) and len(two) == 2 and min(two) == 40, "⤓ Place a line that's in earlier: both copies stay, and nothing before the new one moves")
    # its pop-up: in twice, Take this one out (only that clip goes; its silence is flagged)
    ed = await pg.evaluate("(()=>{ const x=Booth._test.theirRuns()[4]; for (let ti=0;ti<Booth.state.audio.tracks.length;ti++){ const ci=Booth.state.audio.tracks[ti].clips.findIndex(c=>c.line&&c.line.from===x.from&&c.at>100); if (ci>=0) Booth._test.selectTake(ti,ci); } return (document.querySelector('#line-ed')||{}).innerText||''; })()")
    check("in twice" in ed and "Take this one out" in ed, "its pop-up says it's in twice, with Take this one out")
    whole = await pg.evaluate("JSON.stringify(Booth.state.audio.tracks.map(t=>t.clips.filter(c=>!(c.line&&c.line.from===Booth._test.theirRuns()[4].from&&c.at>100)).map(c=>[c.file,+c.at.toFixed(3),+c.dur.toFixed(3)])))")
    await pg.click("#line-ed [data-le='twinout']"); await pg.wait_for_timeout(400)
    after = await pg.evaluate("[JSON.stringify(Booth.state.audio.tracks.map(t=>t.clips.map(c=>[c.file,+c.at.toFixed(3),+c.dur.toFixed(3)]))), Booth.state.audio.markers.some(m=>/^Gap:/.test(m.note||''))]")
    check(after[0] == whole and after[1], "Take this one out: only that clip goes, nothing else moves, and its silence is flagged")
    # a resend whose takes change part way: the fixes before the first changed take still hold
    fx = await pg.evaluate("""(()=>{ const d=Booth._test.duetData().Jack, R=Booth._test.theirRuns(); d.fix={u:{},skip:[],pin:{},keep:{},ok:{}}; d.fix.keep[R[2].from]=[1]; d.fix.u[R[3].from]=1; d.fix.u[R[9].from]=2;
      const p2=d.pieces.map(p=>Object.assign({},p)); p2[8].dur+=0.5; const k=Booth._test.fixUpTo('Jack', d, p2); return k ? [k.n, Object.keys(k.fix.keep).length, R.findIndex(x=>String(x.from) in k.fix.u)+1, String(R[9].from) in k.fix.u] : null; })()""")
    print("resend kept:", fx)
    check(fx and fx[0] == 8 and fx[1] == 1 and fx[2] == 4 and not fx[3], "a resend changed from take 9 on: the fixes on the lines before it are kept, the ones after are cleared")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
