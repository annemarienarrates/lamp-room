# ✂ marks stay honest (made-up duet, Jack reading his lines): re-recording over a take removes the ✂ that was under it
# (one left there would cut the new read in two) and keeps the one pressed during the new take; moving a take carries
# its ✂ along; two ✂ with nothing said between them add no extra take, and drawing them is safe.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8700","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8700/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Cut Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Anne', f:'Anne', m:'Jack'}); Store.settings.narrators=[{name:'Anne',pace:4035},{name:'Jack',pace:2000}]; Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    # a first take with its ✂, then re-read over it from the start, pressing C once during the new take
    await pg.evaluate("Booth.state.prerollSec=0"); await pg.evaluate("Booth._test.recordToggle()"); await pg.wait_for_function("Booth.state.rec && !Booth.state.rec.paused", timeout=15000)
    await pg.wait_for_timeout(2500); await pg.keyboard.press("c"); await pg.wait_for_timeout(300); await pg.evaluate("Booth._test.stopRecording()"); await pg.wait_for_timeout(800)
    first = await pg.evaluate("Booth.state.audio.markers.filter(m=>m.cut).map(m=>[m.id, +m.t.toFixed(2)])"); print("first take's ✂:", first)
    await pg.evaluate("Booth._test.punchAt(0.3)"); await pg.wait_for_function("Booth.state.rec && !Booth.state.rec.paused", timeout=15000)
    await pg.wait_for_timeout(1500); await pg.keyboard.press("c"); await pg.wait_for_timeout(1700); await pg.evaluate("Booth._test.stopRecording()"); await pg.wait_for_timeout(800)
    after = await pg.evaluate("Booth.state.audio.markers.filter(m=>m.cut).map(m=>[m.id, +m.t.toFixed(2)])"); print("after re-reading over it:", after)
    check(first and first[0][0] not in [x[0] for x in after], "the ✂ under the take you re-read is gone")
    check(len(after) == 1, "the ✂ you pressed during the new take stays (and only that one)")
    # move a take: its ✂ comes along
    mv = await pg.evaluate("""(()=>{ const B=Booth.state, c=B.audio.tracks[0].clips[0], m=B.audio.markers.find(z=>z.cut); m.t=c.at+c.dur; const t0=m.t;
      LRTimeline.moveClip(B.audio, 0, 0, 0, c.at+10); return [t0, m.t]; })()""")
    print("moved take, its ✂:", mv); check(abs(mv[1] - mv[0] - 10) < 0.01, "a moved take carries its ✂ along")
    # two ✂ a hair apart: no extra take (a synthetic read: three bursts, a ✂ after the first two)
    await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, x=new Float32Array(R*8);
      for (const a of [1,3.5,6]) for(let i=Math.round(a*R);i<Math.round((a+1)*R);i++) x[i]=0.4*Math.sin(i/9);
      const d=await Booth._test.dir(), w=await (await d.getFileHandle('synth.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      B.audio.tracks.forEach(t=>t.clips=[]); B.audio.tracks[0].clips=[{file:'synth.wav',at:0,off:0,dur:8}];
      B.audio.markers=[{id:'k1',t:2.6,w:0,ctx:'',note:'✂',cut:true,done:true},{id:'k2',t:5.1,w:0,ctx:'',note:'✂',cut:true,done:true}]; Store.saveBook(B.book,true); Booth._test.edited(); })()""")
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(300)
    n0 = await pg.evaluate("Booth.state.sent.n")
    await pg.evaluate("(()=>{ const B=Booth.state; B.audio.markers.push({id:'k3',t:2.75,w:0,ctx:'',note:'✂',cut:true,done:true}); })()")
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(300)
    n1 = await pg.evaluate("Booth.state.sent.n"); print("takes, single ✂ then double ✂:", n0, n1)
    check(n0 == 3 and n1 == 3, "three reads make three takes, and a second ✂ with nothing said before it adds none")
    # ✂ marks are drawn as their own flag
    await pg.evaluate("Booth._test.drawWave && Booth._test.drawWave()"); await pg.wait_for_timeout(200)
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
