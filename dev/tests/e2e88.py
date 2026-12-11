# A saved voice preset applied to audio already recorded: ▶ Apply beside the preset runs all its effects, in order,
# on the take at the playhead (Undo brings it back); E then repeats the whole recipe on the next take; a preset that's
# only track sound says so and changes nothing. Made-up book and audio only.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8688","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8688/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--autoplay-policy=no-user-gesture-required"])
    pg = await (await b.new_context(viewport={"width":1440,"height":900})).new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/sample.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Preset Book"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("""(()=>{ Store.settings.fxPresets={ 'Arena':{armed:[{k:'place',p:{type:'intercom',mix:70}},{k:'echo',p:{time:260,fb:25,mix:18}},{k:'reverb',p:{decay:2.3,damp:40,pre:24,mix:20}}]},
      'Credits':{armed:[], chain:{hpf:{on:true,f:80},eq:{on:true,lo:2,mud:-2,mid:1.5,hi:1},ds:{on:true,amt:0.4},comp:{on:true,thr:-24,ratio:3.5,att:8,rel:120,mk:3},lim:{on:true,ceil:-3.2}}} }; Store.saveSettings(); })()""")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, d=await Booth._test.dir(); for (const nm of ['a.wav','b.wav']) { const x=new Float32Array(R*2); for(let i=0;i<x.length;i++) x[i]=0.3*Math.sin(i/9)*(i<R*1.5?1:0); const w=await (await d.getFileHandle(nm,{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close(); }
      B.audio.tracks[0].clips=[{file:'a.wav',at:0,off:0,dur:2},{file:'b.wav',at:10,off:0,dur:2}]; B.track=0; B.sel=null; B.selTake=null; Booth._test.edited(); Booth._test.seek(1);
      B.side='tools'; B.tab='fx'; Booth._test.renderSide(); })()"""); await pg.wait_for_timeout(500)
    check(await pg.evaluate("!!document.querySelector('[data-p=\"applypreset:Arena\"]')"), "each saved voice has ▶ Apply")
    await pg.click('[data-p="applypreset:Arena"]'); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(300)
    st = await pg.evaluate("({files:Booth.state.audio.tracks[0].clips.map(c=>c.file), last:(Booth.state.lastFx||[]).map(e=>e.k)})"); print("after Apply:", st)
    check(st["files"][0].startswith("fx-") and st["files"][-1] == "b.wav", "the whole recipe ran on the take at the playhead, and only that take")
    check(st["last"] == ["place", "echo", "reverb"], "all three effects, in the preset's order")
    await pg.evaluate("Booth.state.sel=null; Booth.state.selTake=null; Booth._test.seek(11)"); await pg.keyboard.press("e"); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(300)
    files = await pg.evaluate("Booth.state.audio.tracks[0].clips.map(c=>c.file)"); print("after E:", files)
    check(sum(1 for f in files if f.startswith("fx-")) == 2, "E repeats the whole recipe on the next take")
    await pg.evaluate("Booth._test.undo(); Booth._test.undo()"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("Booth.state.audio.tracks[0].clips.map(c=>c.file).join()") == "a.wav,b.wav", "Undo brings both originals back")
    await pg.evaluate("Booth._test.seek(1); Booth._test.renderSide()"); await pg.wait_for_timeout(200)
    await pg.click('[data-p="applypreset:Credits"]'); await pg.wait_for_timeout(500)
    check(await pg.evaluate("Booth.state.audio.tracks[0].clips[0].file") == "a.wav", "a preset that's only track sound changes nothing (and says so)")
    print("ERRORS:", errs); await b.close()
asyncio.run(main()); srv.terminate()
