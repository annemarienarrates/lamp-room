# Remove effect (made-up book, a synthetic take): an effect remembers the audio it covers, so it can come off at any time,
# also after the page is reopened. Clicking a take with an effect opens a pop-up (what's on it, ▶ Play, Remove effect,
# and Remove all effects when it's stacked). A cut piece of an effect restores just its part; the originals stay referenced
# so Tidy can't sweep them away.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8705","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8705/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
CL = "JSON.stringify(Booth.state.audio.tracks[0].clips.map(c=>[+c.at.toFixed(2), +c.dur.toFixed(2), c.file.startsWith('fx-')?'fx':c.file, +(c.off||0).toFixed(2)]))"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/sample.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","FX Undo Book"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_function("Store.books.length>0")
    bid = await pg.evaluate("Store.books[0].id")
    await pg.goto(U+f"#/booth/{bid}/1"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(800)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, x=new Float32Array(R*6); for(let i=0;i<x.length;i++) x[i]=0.3*Math.sin(i/11);
      const d=await Booth._test.dir(), w=await (await d.getFileHandle('a.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      B.audio.tracks[0].clips=[{file:'a.wav',at:0,off:0,dur:6}]; LRFx.runList = async (list, y) => y.map(v=>v*0.5); Store.saveBook(B.book,true); Booth._test.edited(); })()""")
    # one effect on 1–3 s, then a second on 1.5–2.5 s (on top of it)
    await pg.evaluate("(async()=>{ Booth.state.track=0; Booth.state.sel={a:1,b:3}; await Booth._test.applyFx([{k:'pitch',p:{semis:-3,cents:0}}]); })()"); await pg.wait_for_timeout(800)
    one = await pg.evaluate(CL); print("one effect:", one)
    await pg.evaluate("(async()=>{ Booth.state.sel={a:1.5,b:2.5}; await Booth._test.applyFx([{k:'pitch',p:{semis:-3,cents:0}}]); })()"); await pg.wait_for_timeout(800)
    two = await pg.evaluate(CL); print("stacked:", two)
    # clicking the top effect opens the pop-up with Remove effect / Remove all effects
    await pg.evaluate("(()=>{ const c=Booth.state.audio.tracks[0].clips; Booth._test.selectTake(0, c.findIndex(z=>Math.abs(z.at-1.5)<0.01)); })()"); await pg.wait_for_timeout(300)
    ed = await pg.evaluate("(document.querySelector('#line-ed')||{}).innerText||''"); print("pop-up:", ed.replace(chr(10)," | ")[:200])
    check("Pitch shift applied" in ed and "Remove effect" in ed and "Remove all effects" in ed, "clicking a take with effects shows what's on it, Remove effect and Remove all effects")
    # reopen the page: the note survives; cut the top effect at 2.0 s and take the effect off the first piece only
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(300); await pg.goto(U+f"#/booth/{bid}/1"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900); await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    await pg.evaluate("(()=>{ LRTimeline.splitAt(Booth.state.audio, 0, 2.0); const c=Booth.state.audio.tracks[0].clips; Booth._test.removeFx(0, c.findIndex(z=>Math.abs(z.at-1.5)<0.01), false); })()"); await pg.wait_for_timeout(300)
    part = await pg.evaluate(CL); print("after reopening, the first piece's effect off:", part)
    check(any(c[0] == 1.5 and c[2] == "fx" and c[3] == 0.5 for c in json.loads(part)) and any(c[0] == 2.0 and c[2] == "fx" for c in json.loads(part)), "after reopening, Remove effect on one piece of a cut effect puts back just that part (the effect under it)")
    # Remove all effects on the other piece: back to the raw recording there
    await pg.evaluate("(()=>{ const c=Booth.state.audio.tracks[0].clips; Booth._test.removeFx(0, c.findIndex(z=>Math.abs(z.at-2.0)<0.01), true); })()"); await pg.wait_for_timeout(300)
    raw = await pg.evaluate(CL); print("Remove all effects on the other piece:", raw)
    check(any(c[0] == 2.0 and c[2] == "a.wav" and c[3] == 2.0 and c[1] == 0.5 for c in json.loads(raw)), "Remove all effects goes straight back to the raw take, right where it was")
    # ⌘Z puts it back; and an effect over the whole take keeps the original referenced (Tidy leaves it)
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(300)
    check(await pg.evaluate(CL) == part, "⌘Z puts the effect back")
    await pg.evaluate("(async()=>{ Booth.state.sel={a:0,b:6}; await Booth._test.applyFx([{k:'pitch',p:{semis:-3,cents:0}}]); })()"); await pg.wait_for_timeout(800)
    kept = await pg.evaluate("[Booth.state.audio.tracks[0].clips.every(c=>c.file!=='a.wav'), JSON.stringify(Booth.state.audio).includes('a.wav')]")
    check(kept[0] and kept[1], "with an effect over the whole take, the original is still referenced (so Tidy keeps it)")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await br.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
