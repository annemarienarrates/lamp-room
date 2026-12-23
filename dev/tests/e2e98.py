# Two quotes back to back (made-up book): one "line" of Cast 1's is written as two quotes, so it takes two takes, read
# with a pause and a marker between them; both make that line, the pause kept. A stumble on the next line is one take
# too many: everything after shifts until Skip take on that line re-flows them. A missed ✂ (two reads in one take) is
# fixed with Split; – take / + take move a take between lines. The order check folds away.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8699","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8699/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: asyncio.ensure_future(d.dismiss()))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/cast.docx"); await pg.wait_for_selector("#create")
    for k,v in [("c:cyan","Jack"),("c:magenta","Cast 1"),("c:yellow","Cast 2"),("c:green","Cast 3"),("c:darkCyan","Cast 4")]:
      await pg.select_option(f"[data-ipart='{k}']", v)
    await pg.fill("#it","Join Test"); await pg.click("#create"); await pg.wait_for_timeout(1300)
    bid = await pg.evaluate("Store.books.find(b=>b.title==='Join Test').id")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_timeout(1500)
    # the file: line 1 in two halves (a marker between), a stumble on line 2 (its first words), line 2, then the rest;
    # tones as long as the words take at 2.5 words a second, 1.2 s of quiet and a marker between every piece
    info = await pg.evaluate("""(()=>{
      const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'), w=x=>x.text.split(/\\s+/);
      const a=w(R[0]), h=Math.ceil(a.length/2);
      const P=[a.slice(0,h).join(' '), a.slice(h).join(' '), w(R[1]).slice(0,3).join(' '), R[1].text].concat(R.slice(2).map(x=>x.text));
      // line 1 is two quotes: a new paragraph halfway through it
      for (let i=R[0].from+h; i<Booth.state.toks.length; i++) Booth.state.toks[i].p += 0.5;
      window._build=nomark=>{
      const rate=LRAudio.RATE, sil=Math.round(1.2*rate), parts=[], marks=[]; let at=0;
      const push=n=>{ const s=new Float32Array(n); for(let i=0;i<n;i++) s[i]=(Math.random()-.5)*0.0004; parts.push(s); at+=n; };
      push(sil);
      P.forEach((t,k)=>{ const n=Math.round(t.split(' ').length/2.5*rate), s=new Float32Array(n); for(let i=0;i<n;i++) s[i]=0.3*Math.sin(i*2*Math.PI*220/rate)*(0.6+0.4*Math.sin(i/rate*7)); parts.push(s); at+=n; push(Math.round(0.6*rate)); if (k!==nomark) marks.push(at); push(Math.round(0.6*rate)); });
      const len=parts.reduce((a,s)=>a+s.length,0), pcm=new Int16Array(len); let o=0; for(const s of parts){ for(let i=0;i<s.length;i++) pcm[o+i]=Math.max(-1,Math.min(1,s[i]))*32767; o+=s.length; }
      const cue=12+24*marks.length, buf=new ArrayBuffer(44+pcm.length*2+8+cue), v=new DataView(buf), S=(p,t)=>{for(let i=0;i<4;i++)v.setUint8(p+i,t.charCodeAt(i));};
      S(0,'RIFF'); v.setUint32(4,buf.byteLength-8,true); S(8,'WAVE'); S(12,'fmt '); v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true); v.setUint32(24,rate,true); v.setUint32(28,rate*2,true); v.setUint16(32,2,true); v.setUint16(34,16,true);
      S(36,'data'); v.setUint32(40,pcm.length*2,true); new Int16Array(buf,44,pcm.length).set(pcm);
      let c=44+pcm.length*2; S(c,'cue '); v.setUint32(c+4,cue-8+8,true); v.setUint32(c+8,marks.length,true);
      marks.forEach((m,k)=>{ const q=c+12+k*24; v.setUint32(q,k+1,true); v.setUint32(q+4,m,true); S(q+8,'data'); v.setUint32(q+12,0,true); v.setUint32(q+16,0,true); v.setUint32(q+20,m,true); });
      window._file=new File([buf],'join.wav',{type:'audio/wav'}); };
      window._build(-1);
      return {runs:R.length, w0:a.length, w1:w(R[1]).length, pieces:P.length};
    })()""")
    print(info)
    await pg.evaluate("Booth._test.castDrop('Cast 1', window._file, false)"); await pg.wait_for_timeout(2500)
    L = """(()=>{ const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'), d=Booth._test.duetData()['Cast 1'];
      const f=x=>d.lines.find(l=>l.from===x.from); return { units: Booth._test.unitsOf(Booth.state.chap, R[0]), l: R.map(x=>f(x) ? +f(x).dur.toFixed(2) : null), p: R.map(x=>f(x) ? f(x).pieces : null), left: d.left||null }; })()"""
    d = await pg.evaluate(L); print("in order:", d)
    w0, w1 = info["w0"], info["w1"]
    check(d["units"] == 2 and d["p"][0] == [1, 2], "line 1 is two quotes, so it takes the first two takes")
    # ✂ by hand at the join between line 1's two takes: the second goes to the next line (as − take), then ⌘Z puts it back
    j = await pg.evaluate("""(async()=>{ const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'), d=Booth._test.duetData()['Cast 1'], l=d.lines.find(z=>z.from===R[0].from), P=d.pieces[l.pieces[0]-1];
      let c=null; const find=()=>Booth.state.audio.tracks.forEach(t=>t.clips.forEach(z=>{ if (z.line&&z.line.from===R[0].from) c=z; }));
      find(); if (!c) { Booth.state.playhead = 5; Booth._test.placeHere(R[0]); find(); } if (!c) return 'not placed';
      Booth._test.cutByHand(R[0], c); await Booth._test.cutAim(c.at + (P.hin + P.dur - c.off) + 0.1);
      const d2=Booth._test.duetData()['Cast 1']; return R.slice(0,3).map(x=>(d2.lines.find(z=>z.from===x.from)||{}).pieces); })()""")
    print("cut at the join:", j)
    check(j != "not placed" and j[0] == [1] and j[1] == [2], "✂ by hand at the join between two takes gives the second to the next line")
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(500)
    d = await pg.evaluate(L); check(d["p"][0] == [1, 2], "⌘Z puts the join back")
    check(d["l"][0] and d["l"][0] > w0/2.5 + 0.8, "the two takes of line 1 make one line, the pause between kept (%.1f s for %d words)" % (d["l"][0] or 0, w0))
    check(d["p"][1] == [3], "in order, line 2 first gets the stumble")
    await pg.evaluate("(async()=>{ const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'); await Booth._test.orderFix('Cast 1', R[1].from, 'skip'); })()"); await pg.wait_for_timeout(800)
    d = await pg.evaluate(L); print("after Skip take:", d)
    check(d["p"][1] == [4] and abs(d["l"][1] - w1/2.5) < 1.0, "Skip take: line 2 gets its full take, everything after re-flows")
    check(not d["left"] and all(v is not None for v in d["l"]), "every line has a take and nothing is left over")
    # a missed ✂ (none between line 2's read and line 3's): Skip the stumble, then Split the take holding both reads
    await pg.evaluate("window._build(3)"); await pg.evaluate("Booth._test.castDrop('Cast 1', window._file, false)"); await pg.wait_for_timeout(2500)
    d = await pg.evaluate(L); print("a missed ✂:", d)
    check(d["p"][2] == [4] and d["l"][2] > w1/2.5 + 1.0, "with a ✂ missed, line 3 gets line 2's read and its own in one take")
    await pg.evaluate("(async()=>{ const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'); await Booth._test.orderFix('Cast 1', R[1].from, 'skip'); await Booth._test.orderFix('Cast 1', R[1].from, 'split'); })()"); await pg.wait_for_timeout(1000)
    d = await pg.evaluate(L); print("after Skip and Split:", d)
    check(abs(d["l"][1] - w1/2.5) < 1.0 and not d["left"] and all(v is not None for v in d["l"]), "Split cuts the take at its pause: line 2 and line 3 each get their own read")
    # + take / – take on line 1 (two quotes): back to one take shifts the rest, + take puts it back
    await pg.evaluate("(async()=>{ const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'); await Booth._test.orderFix('Cast 1', R[0].from, 'fewer'); })()"); await pg.wait_for_timeout(800)
    d1 = await pg.evaluate(L)
    await pg.evaluate("(async()=>{ const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'); await Booth._test.orderFix('Cast 1', R[0].from, 'more'); })()"); await pg.wait_for_timeout(800)
    d2 = await pg.evaluate(L); print("– take then + take on line 1:", d1["p"][:2], d2["p"][:2])
    check(d1["p"][0] == [1] and d1["p"][1] == [2] and d2["p"][0] == [1, 2], "– take gives line 1 one take (the rest shift); + take puts the second back")
    # the order check folds away, and stays folded
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(500)
    check(await pg.evaluate("!!document.querySelector('details[data-fold=order][open]')"), "the order check shows, open")
    await pg.click("details[data-fold=order] > summary"); await pg.wait_for_timeout(200)
    await pg.evaluate("Booth._test.renderSide()"); await pg.wait_for_timeout(200)
    check(await pg.evaluate("!!document.querySelector('details[data-fold=order]') && !document.querySelector('details[data-fold=order][open]')"), "folded away, it stays folded when the panel redraws")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
