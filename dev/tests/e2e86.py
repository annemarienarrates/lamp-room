# Proof this chapter, whole mix (made-up duet): every track and every voice is proofed against everyone's words, and
# each stretch is placed by matching the heard words to the text, not by follow-along's timing. With the word timing
# deliberately wrong, a chapter read correctly gives no flags; one misread in the co-narrator's line gives one flag that
# says whose line it is. Also: "19th" is the same as "nineteenth".
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8686","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8686/index.html?test"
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
    await pg.fill("#it","Proof Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Wren', f:'Wren', m:'Tobin'}); Store.settings.narrators=[{name:'Wren',pace:4035},{name:'Tobin',pace:2000}]; Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Wren')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("LRProof.align([{w:'the',i:0},{w:'nineteenth',i:1},{w:'day',i:2}], 'the 19th day', new Set(), 'all').length") == 0, "“19th” is the same as “nineteenth”")
    # 80 s of audio: narration on track 1, a co-narrator line on track 2; the word timing deliberately wrong
    await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, d=await Booth._test.dir(), x=new Float32Array(R*80); for(let i=0;i<x.length;i++) x[i]=0.2*Math.sin(i/9);
      for (const nm of ['n.wav','t.wav']) { const w=await (await d.getFileHandle(nm,{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close(); }
      while (B.audio.tracks.length<2) Booth._test.addTrack(true);
      const rs=Booth._test.theirRuns();
      B.audio.tracks[0].clips=[{file:'n.wav',at:0,off:0,dur:80}]; B.audio.tracks[1].clips=[{file:'t.wav',at:20,off:0,dur:2,line:{r:rs[0].r,from:rs[0].from}}];
      B.audio.anchors=[[1, B.toks.length-5],[60, 3]]; B.audio.markers=[]; Store.saveBook(B.book,true); Booth._test.edited(); })()""")
    # the "proofer": each 30 s window hears the next third of the chapter (everyone's words), in order
    MOCK = """(bad)=>{ const B=Booth.state, T=B.toks, n=T.length, rs=Booth._test.theirRuns(); window._wrongAt=(()=>{ for (const x of rs) for (let i=x.from;i<=x.to;i++) if (T[i].w.replace(/[^A-Za-z]/g,'').length>=5) return i; })(); window._k=0; window._seen=[];
      const _rr=LRAudio.renderRange; LRAudio.renderRange=async(d,clips,t,len)=>{ window._seen.push(clips.some(c=>c.line)); return _rr(d,clips,t,len); };
      LRProof._mock=async()=>{ const k=window._k++, a=Math.floor(k*n/3), z=Math.min(n, Math.floor((k+1)*n/3)+6); return T.slice(a,z).map((t,i)=> bad && a+i===window._wrongAt ? 'zebra' : t.w).join(' '); }; }"""
    await pg.evaluate(f"({MOCK})(false)")
    n0 = await pg.evaluate("Booth._test.proofChapter()"); print("clean read flags:", n0, await pg.evaluate("Booth.state.audio.markers.map(m=>m.note)"))
    check(n0 == 0, "a chapter read correctly gives no flags, even with follow-along's timing all wrong")
    check(all(await pg.evaluate("window._seen")), "the co-narrator's track is part of what's proofed")
    await pg.evaluate("Booth.state.audio.markers=[]")
    await pg.evaluate(f"({MOCK})(true)")
    n1 = await pg.evaluate("Booth._test.proofChapter()"); notes = await pg.evaluate("Booth.state.audio.markers.filter(m=>m.proof).map(m=>m.note)"); print("one misread:", n1, notes)
    who = await pg.evaluate("Store.castName(Booth.state.book, Prep.readerOf(Booth.state.toks[window._wrongAt].part, Booth.state.chap, Booth.state.book))")
    check(n1 == 1 and (who + "'s line") in notes[0] and "zebra" in notes[0] and who != "Wren", "one misread in a co-narrator's line: one flag, saying whose line it is (%s)" % who)
    print("ERRORS:", errs); await b.close()
asyncio.run(main()); srv.terminate()
