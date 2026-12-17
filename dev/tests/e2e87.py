# (1) Bringing in a co-narrator's file from outside the Lamp Room: markers saved in the WAV (Audition's cue markers)
# split it there, even with no pause between the lines, and only there (a breath mid-line never splits it). (2) Free look: scrolling the waveform while stopped keeps the
# view where you scrolled; moving the playhead (or playing) brings it back. Made-up duet and audio only.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8687","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8687/index.html?test"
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
    await pg.fill("#it","Marker Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Wren', f:'Wren', m:'Tobin'}); Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Wren'); localStorage.setItem('lr-castwords','0')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    n = await pg.evaluate("Booth._test.theirRuns().filter(x=>x.r==='Tobin').length"); print("Tobin's lines:", n)
    # one continuous read (no pauses at all), with a cue marker between each line
    res = await pg.evaluate("""(async(n)=>{ const R=48000, per=2, x=new Float32Array(R*(per*n+1)); for(let i=R*0.5;i<R*(per*n+0.5);i++) x[i]=0.3*Math.sin(i/7);
      const wav=new Uint8Array(await LRBench.wav({ch:[x],rate:R,bits:16}).arrayBuffer()); const cues=[]; for(let k=1;k<n;k++) cues.push(Math.round(R*(0.5+per*k)));
      const cue=new DataView(new ArrayBuffer(12+24*cues.length)); [99,117,101,32].forEach((c,i)=>cue.setUint8(i,c)); cue.setUint32(4,4+24*cues.length,true); cue.setUint32(8,cues.length,true);
      cues.forEach((s,k)=>{ const o=12+24*k; cue.setUint32(o,k+1,true); cue.setUint32(o+4,s,true); [100,97,116,97].forEach((c,i)=>cue.setUint8(o+8+i,c)); cue.setUint32(o+20,s,true); });
      const out=new Uint8Array(wav.length+cue.byteLength); out.set(wav); out.set(new Uint8Array(cue.buffer), wav.length); new DataView(out.buffer).setUint32(4, out.length-8, true);
      const f=new File([out],'tobin-chapter.wav',{type:'audio/wav'}); const marks=await Booth._test.wavMarkers(f);
      await Booth._test.castDrop('Tobin', f, false); const D=Booth._test.duetData().Tobin; return {marks:marks.length, lines:D?D.lines.length:0, durs:D?D.lines.map(l=>+l.dur.toFixed(2)):[]}; })(%d)""" % n)
    print("cast drop:", res)
    check(res["marks"] == n - 1, "the file's markers are read (%d)" % res["marks"])
    check(res["lines"] == n and all(1.5 < d < 2.5 for d in res["durs"]), "one continuous read is split at its markers into each line (%d pieces of about 2 s)" % res["lines"])
    # each line read with a long breath in the middle: with markers, it's still one piece per line (a pause never splits it)
    res2 = await pg.evaluate("""(async(n)=>{ const R=48000, per=3, x=new Float32Array(R*(per*n+1)); for(let k=0;k<n;k++){ const s=R*(0.5+per*k); for(let i=0;i<R*0.9;i++){ x[s+i]=0.3*Math.sin(i/7); x[s+R*1.9+i]=0.3*Math.sin(i/5); } }
      const wav=new Uint8Array(await LRBench.wav({ch:[x],rate:R,bits:16}).arrayBuffer()); const cues=[]; for(let k=1;k<n;k++) cues.push(Math.round(R*(0.25+per*k)));
      const cue=new DataView(new ArrayBuffer(12+24*cues.length)); [99,117,101,32].forEach((c,i)=>cue.setUint8(i,c)); cue.setUint32(4,4+24*cues.length,true); cue.setUint32(8,cues.length,true);
      cues.forEach((s,k)=>{ const o=12+24*k; cue.setUint32(o,k+1,true); cue.setUint32(o+4,s,true); [100,97,116,97].forEach((c,i)=>cue.setUint8(o+8+i,c)); cue.setUint32(o+20,s,true); });
      const out=new Uint8Array(wav.length+cue.byteLength); out.set(wav); out.set(new Uint8Array(cue.buffer), wav.length); new DataView(out.buffer).setUint32(4, out.length-8, true);
      const f=new File([out],'tobin-breaths.wav',{type:'audio/wav'});
      await Booth._test.castDrop('Tobin', f, false); const D=Booth._test.duetData().Tobin; return {lines:D.lines.length, spare:(D.spare||[]).length, durs:D.lines.map(l=>+l.dur.toFixed(2))}; })(%d)""" % n)
    print("with breaths:", res2)
    check(res2["lines"] == n and res2["spare"] == 0 and all(d > 2.5 for d in res2["durs"]), "a breath inside a marked line doesn't split it: one whole piece per line, nothing left over")
    # ---- free look ----
    await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, d=await Booth._test.dir(), x=new Float32Array(R*300); for(let i=0;i<x.length;i++) x[i]=0.2*Math.sin(i/9);
      const w=await (await d.getFileHandle('long.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      B.audio.tracks[0].clips=[{file:'long.wav',at:0,off:0,dur:300}]; Booth._test.edited(); const v=Booth._test.view(); v.pps=40; Booth._test.seek(10); Booth._test.drawWave(); })()""")
    t0 = await pg.evaluate("Booth._test.view().t0"); print("view starts at", t0)
    box = await pg.evaluate("(()=>{ const r=document.querySelector('#wave').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]; })()")
    await pg.mouse.move(*box); await pg.mouse.wheel(0, 4000); await pg.wait_for_timeout(300)
    await pg.evaluate("Booth._test.drawWave(); Booth._test.drawWave()"); await pg.wait_for_timeout(200)
    t1 = await pg.evaluate("Booth._test.view().t0"); print("after scrolling:", t1)
    check(t1 > t0 + 50, "scrolling while stopped moves the view, and it stays there (%.0f s → %.0f s)" % (t0, t1))
    await pg.evaluate("Booth._test.seek(12); Booth._test.drawWave()"); await pg.wait_for_timeout(200)
    t2 = await pg.evaluate("Booth._test.view().t0"); print("after moving the playhead:", t2)
    check(t2 <= 12 <= t2 + 60, "moving the playhead brings the view back to it")
    print("ERRORS:", errs); await b.close()
asyncio.run(main()); srv.terminate()
