# Pickups: a flag is a single marker with no range until you choose one. Fix without a range asks for one and records
# nothing. A range from selected text (⚑ Set as pickup range), shown in red, drives Fix on the right track; a range dragged
# on the waveform (⇔) works too; Fix asks before taking a partner's line in the range, and Cancel changes nothing.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8627","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8627/index.html?test"
C = "Booth.state.audio.tracks.map((t,i)=>'T'+(i+1)+':'+t.clips.map(c=>'['+c.at.toFixed(2)+'–'+(c.at+c.dur).toFixed(2)+']').join('')).join('  ')"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type=="error" and errs.append("console:"+m.text))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/sample.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","PK"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_function("Store.books.length>0")
    bid = await pg.evaluate("Store.books[0].id")
    await pg.goto(U+f"#/booth/{bid}/1"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1000)
    # two tracks: record 6 s on track 2 (so the original is NOT on the selected track 1)
    await pg.evaluate("Booth._test.act('addTrack')"); await pg.wait_for_timeout(200)
    await pg.evaluate("Booth.state.track=1; Booth.state.prerollSec=0"); await pg.keyboard.press("r"); await pg.wait_for_timeout(6000); await pg.keyboard.press("s"); await pg.wait_for_timeout(800)
    await pg.evaluate("(()=>{const B=Booth.state; B.audio.anchors=[[0.2,0],[1.5,8],[3.0,16],[4.5,24],[5.6,32]]; B.audio.markers.push({id:'m1',t:3.4,w:18,note:'Flub',ctx:'x'}); B.audio.markers.push({id:'m2',t:5.0,w:27,note:'Proof',proof:{text:'Hikaru',from:27,to:27},ctx:'y'}); B.audio.markers.push({id:'old',t:1,done:true}); B.track=0; })()")
    ERR=[]; dlg=[]; pg.on("dialog", lambda d: (dlg.append(d.message), asyncio.ensure_future(d.dismiss() if len(dlg)==1 else d.accept())))
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='pickups'; Booth._test.act('tools')"); await pg.wait_for_timeout(300)
    print("layout:", await pg.evaluate(C))
    if await pg.evaluate("Booth._test.pkRange(Booth.state.audio.markers.find(m=>m.id==='m1'))") is not None: ERR.append("a new flag should have no range")
    red = await pg.evaluate("[...document.querySelectorAll('#ms .w.pk')].map(e=>+e.dataset.i)"); print("red words (single flags):", red)
    if 18 not in red or any(17 <= i <= 22 and i != 18 for i in red): ERR.append("a flag without a range should mark just its word")
    await pg.click("[data-p='pfix:m1']"); await pg.wait_for_timeout(400)
    if await pg.evaluate("!!Booth.state.rec"): ERR.append("Fix without a range must not record")
    # range from the text: words 16–20
    await pg.evaluate("(async()=>{await Booth._test.pkRangeFromText(16,20)})()"); await pg.wait_for_timeout(600)
    z = await pg.evaluate("JSON.stringify(Booth._test.pkRange(Booth.state.audio.markers.find(m=>m.id==='m1')))"); print("range from text:", z)
    zz = await pg.evaluate("Booth._test.pkRange(Booth.state.audio.markers.find(m=>m.id==='m1'))")
    if not zz or not (2.0 <= zz["a"] <= 3.1 and 3.8 <= zz["b"] <= 4.9): ERR.append("the text range should run from word 16 (~3.0 s) to the next word after 20 (~4.5 s)")
    red = await pg.evaluate("[...document.querySelectorAll('#ms .w.pk')].map(e=>+e.dataset.i)")
    if not (16 in red and 20 in red and 18 in red and 15 not in red): ERR.append("the range's words should be red in the text")
    await pg.screenshot(path=SHOTS+"/pk-range.png")
    await pg.click("[data-p='pgo:m1']"); await pg.wait_for_timeout(300); print("playing in context:", await pg.evaluate("[Booth.state.player.playing, Booth.state.player.time.toFixed(2)]"))
    await pg.wait_for_timeout(3000)
    L0 = await pg.evaluate("Booth._test.len()")
    await pg.click("[data-p='pfix:m1']"); await pg.wait_for_timeout(300)
    tr = await pg.evaluate("Booth.state.rec && Booth.state.rec.track"); print("fix records on track:", tr)
    if tr != 1: ERR.append("Fix should record on the track the original is on (track 2)")
    if dlg: ERR.append("no partner line in the range: Fix shouldn't ask")
    await pg.wait_for_timeout(1200); await pg.keyboard.press("s"); await pg.wait_for_timeout(1200)
    print("after fix:", await pg.evaluate(C), "| len", round(L0,2), "→", round(await pg.evaluate("Booth._test.len()"),2))
    left = await pg.evaluate("Booth.state.audio.markers.map(m=>m.id)"); print("markers left:", left)
    if "m1" in left: ERR.append("the fixed flag should be cleared")
    # a partner's line inside a waveform range: Fix asks; Cancel changes nothing, OK replaces it
    await pg.evaluate("(()=>{const B=Booth.state; B.audio.tracks[0].clips.push({file:'x.wav',at:4.6,off:0,dur:0.8,line:{r:'Cast 2'}}); B.sel={a:4.4,b:5.6}; })()")
    await pg.evaluate("Booth._test.act('tools')"); await pg.evaluate("Booth.state.side=null; Booth.state.tab='pickups'; Booth._test.act('tools')"); await pg.wait_for_timeout(300)
    await pg.click("[data-p='prange:m2']"); await pg.wait_for_timeout(300)
    z2 = await pg.evaluate("Booth._test.pkRange(Booth.state.audio.markers.find(m=>m.id==='m2'))"); print("range from waveform:", z2)
    if not z2 or abs(z2["a"]-4.4) > 0.01 or abs(z2["b"]-5.6) > 0.01: ERR.append("⇔ should take the waveform selection exactly")
    before = await pg.evaluate(C)
    await pg.click("[data-p='pfix:m2']"); await pg.wait_for_timeout(500)
    print("asked:", dlg[:1])
    if not dlg or "line" not in dlg[0]: ERR.append("Fix should warn about the partner's line in the range")
    if await pg.evaluate("!!Booth.state.rec") or await pg.evaluate(C) != before: ERR.append("Cancel should leave everything as it was")
    await pg.click("[data-p='pnorange:m2']"); await pg.wait_for_timeout(200)
    if await pg.evaluate("Booth._test.pkRange(Booth.state.audio.markers.find(m=>m.id==='m2'))") is not None: ERR.append("✕ range should clear it")
    await pg.click("[data-p='pign:m2']"); await pg.wait_for_timeout(300)
    print("after ignore:", await pg.evaluate("JSON.stringify(Booth.state.audio.markers.map(m=>m.id))"), "| my ignore list:", await pg.evaluate("JSON.stringify(Store.settings.proofIgnore)"))
    errs += ERR
    print("ERRORS:", errs); await b.close()
asyncio.run(main()); srv.terminate()
