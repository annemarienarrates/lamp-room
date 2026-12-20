# Two quotes back to back (made-up book, faked listening): one "line" to the Lamp Room, read with a pause and a marker
# between them, so the file brings it as two pieces. Both pieces now make that line, with the pause between kept, instead
# of the second going to the unused pieces. A retake of the next line (its words again) still isn't joined, and the next
# line's own piece is never swallowed.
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
      window._P=P; window._n=0; LRProof._mock=async()=>P[Math.min(P.length-1, window._n++)];
      const rate=LRAudio.RATE, sil=Math.round(1.2*rate), parts=[], marks=[]; let at=0;
      const push=n=>{ const s=new Float32Array(n); for(let i=0;i<n;i++) s[i]=(Math.random()-.5)*0.0004; parts.push(s); at+=n; };
      push(sil);
      P.forEach((t,k)=>{ const n=Math.round(t.split(' ').length/2.5*rate), s=new Float32Array(n); for(let i=0;i<n;i++) s[i]=0.3*Math.sin(i*2*Math.PI*220/rate)*(0.6+0.4*Math.sin(i/rate*7)); parts.push(s); at+=n; push(Math.round(0.6*rate)); marks.push(at); push(Math.round(0.6*rate)); });
      const len=parts.reduce((a,s)=>a+s.length,0), pcm=new Int16Array(len); let o=0; for(const s of parts){ for(let i=0;i<s.length;i++) pcm[o+i]=Math.max(-1,Math.min(1,s[i]))*32767; o+=s.length; }
      const cue=12+24*marks.length, buf=new ArrayBuffer(44+pcm.length*2+8+cue), v=new DataView(buf), S=(p,t)=>{for(let i=0;i<4;i++)v.setUint8(p+i,t.charCodeAt(i));};
      S(0,'RIFF'); v.setUint32(4,buf.byteLength-8,true); S(8,'WAVE'); S(12,'fmt '); v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true); v.setUint32(24,rate,true); v.setUint32(28,rate*2,true); v.setUint16(32,2,true); v.setUint16(34,16,true);
      S(36,'data'); v.setUint32(40,pcm.length*2,true); new Int16Array(buf,44,pcm.length).set(pcm);
      let c=44+pcm.length*2; S(c,'cue '); v.setUint32(c+4,cue-8+8,true); v.setUint32(c+8,marks.length,true);
      marks.forEach((m,k)=>{ const q=c+12+k*24; v.setUint32(q,k+1,true); v.setUint32(q+4,m,true); S(q+8,'data'); v.setUint32(q+12,0,true); v.setUint32(q+16,0,true); v.setUint32(q+20,m,true); });
      window._file=new File([buf],'join.wav',{type:'audio/wav'});
      return {runs:R.length, w0:a.length, w1:w(R[1]).length, pieces:P.length};
    })()""")
    print(info)
    await pg.evaluate("Booth._test.castDrop('Cast 1', window._file, false)"); await pg.wait_for_timeout(2500)
    d = await pg.evaluate("""(()=>{ const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'), d=Booth._test.duetData()['Cast 1'];
      const L=f=>d.lines.find(l=>l.from===f); return { l0: L(R[0].from)&&+L(R[0].from).dur.toFixed(2), l1: L(R[1].from)&&+L(R[1].from).dur.toFixed(2), l2: R[2]&&L(R[2].from)&&+L(R[2].from).dur.toFixed(2),
        lines: d.lines.length, spare: (d.spare||[]).map(s=>+s.dur.toFixed(2)) }; })()""")
    print(d)
    w0, w1 = info["w0"], info["w1"]
    check(d["l0"] and d["l0"] > w0/2.5 + 0.8, "the two halves of line 1 make one line, the pause between kept (%.1f s for %d words)" % (d["l0"] or 0, w0))
    check(d["l1"] and abs(d["l1"] - w1/2.5) < 1.0, "line 2 is its own full take, not joined to the stumble before it")
    check(d["lines"] == info["runs"], "every line arrived")
    check(len(d["spare"]) == 1 and d["spare"][0] < 2.0, "only the stumble is left over as an unused piece")
    # the unused pieces fold away, and stay folded
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(500)
    check(await pg.evaluate("!!document.querySelector('details[data-fold=spares][open]')"), "the unused pieces show, open")
    await pg.click("details[data-fold=spares] > summary"); await pg.wait_for_timeout(200)
    await pg.evaluate("Booth._test.renderSide()"); await pg.wait_for_timeout(200)
    check(await pg.evaluate("!!document.querySelector('details[data-fold=spares]') && !document.querySelector('details[data-fold=spares][open]')"), "folded away, they stay folded when the panel redraws")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
