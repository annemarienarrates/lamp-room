# (1) ⌥R, a missed line: on a made-up duet chapter with audio, markers and word timing, the playhead goes in a pause
# and ⌥R records there; on Stop everything after it (the other track, markers, anchors) has moved along by exactly the
# length of the new read, and nothing before it has moved. (2) The Lead's end-of-chapter card on a shared book:
# no "Share my takes" as the main button; it reports the co-narrator's lines (waiting / arrived / all in), offers
# Splice all while lines are waiting to go in, and Export / Master with Auphonic as the main buttons once they're in.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8683","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8683/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Insert Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Wren', f:'Wren', m:'Tobin'}); Store.settings.narrators=[{name:'Wren',pace:4035},{name:'Tobin',pace:2000}]; Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Wren')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    # 12 s of narration on track 1, a co-narrator line on track 2 at 7 s, markers at 4 and 9 s, word timing throughout
    await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, x=new Float32Array(R*12); for(let i=0;i<x.length;i++) x[i]=(i%R<R*0.8)?0.3*Math.sin(i/9):0;
      const d=await Booth._test.dir(); for (const nm of ['n.wav','t.wav']) { const w=await (await d.getFileHandle(nm,{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close(); }
      while (B.audio.tracks.length<2) Booth._test.addTrack(true);
      B.audio.tracks[0].clips=[{file:'n.wav',at:0,off:0,dur:12}]; B.audio.tracks[1].clips=[{file:'t.wav',at:7,off:0,dur:1.5}];
      B.audio.anchors=[[1,2],[3,6],[5.5,10],[8,14],[11,18]]; B.audio.markers=[{id:'m1',t:4,w:7,ctx:'',note:'flub',done:false},{id:'m2',t:9,w:15,ctx:'',note:'flub',done:false}];
      B.track=0; B.prerollSec=0; Store.saveBook(B.book,true); Booth._test.edited(); })()""")
    before = await pg.evaluate("JSON.stringify({L:Booth._test.len(), m:Booth.state.audio.markers.map(m=>m.t), a:Booth.state.audio.anchors.map(p=>p[0]), t2:Booth.state.audio.tracks[1].clips.map(c=>c.at)})")
    print("before:", before)
    await pg.evaluate("Booth.state.playhead=5; Booth.state.sel=null; document.activeElement&&document.activeElement.blur()")
    await pg.keyboard.press("Alt+r"); await pg.wait_for_function("!!Booth.state.rec", timeout=10000); await pg.wait_for_timeout(1600)
    await pg.keyboard.press("s"); await pg.wait_for_function("!Booth.state.rec", timeout=10000); await pg.wait_for_timeout(600)
    r = await pg.evaluate("""(()=>{ const A=Booth.state.audio, nc=A.tracks[0].clips.find(c=>c.file.startsWith('take-')); return JSON.stringify({L:Booth._test.len(), m:A.markers.filter(m=>!m.auto).map(m=>m.t), a:A.anchors.map(p=>p[0]), t2:A.tracks[1].clips.map(c=>c.at), nc: nc&&[nc.at,nc.dur], t1:A.tracks[0].clips.map(c=>[c.file.slice(0,4),+c.at.toFixed(3),+c.dur.toFixed(3)])}); })()""")
    print("after:", r)
    import json; r = json.loads(r); d = r["nc"][1] if r["nc"] else 0
    check(r["nc"] and abs(r["nc"][0]-5) < 0.01 and d > 0.8, "the new read sits at the playhead (5 s), %.2f s long" % d)
    check(abs(r["L"] - (12 + d)) < 0.02, "the chapter grew by exactly the read (%.2f → %.2f)" % (12, r["L"]))
    check(abs(r["m"][0]-4) < 0.01 and abs(r["m"][1]-(9+d)) < 0.02, "the marker before stays; the one after moves along")
    check(abs(r["t2"][0]-(7+d)) < 0.02, "the co-narrator line on track 2 moves along")
    check([round(x,2) for x in r["a"][:2]] == [1,3] and abs(r["a"][-1]-(11+d)) < 0.02 and abs(r["a"][-2]-(8+d)) < 0.02, "word timing after the insert moves along; before it stays")
    tail = [c for c in r["t1"] if c[0]=="n.wa" and c[1] > 5]
    check(len(tail)==1 and abs(tail[0][1]-(5+d)) < 0.02 and abs(tail[0][2]-7) < 0.02, "the rest of the narration follows straight after the new read")
    check(await pg.evaluate("Booth._test.keys().insert") == "Alt+R", "⌥R is the default key")
    # where the manuscript starts: the clicked line; else the words skipped at the playhead; else the word at the playhead
    w = await pg.evaluate("""(()=>{ const B=Booth.state, keep=B.audio.anchors; const r={};
      B.picked=null; B.audio.anchors=[[1,2],[4.8,9],[5.3,30],[8,40]]; r.gap=Booth._test.insertWord(5);
      B.picked={i:25,ci:B.ci,at:Date.now()}; r.clicked=Booth._test.insertWord(5);
      B.picked={i:25,ci:B.ci+1,at:Date.now()}; r.otherChapter=Booth._test.insertWord(5);
      B.picked=null; B.audio.anchors=[[1,2],[3,6],[5.5,10],[8,14]]; r.none=Booth._test.insertWord(5); r.wordAt=Booth._test.T ? null : null;
      B.audio.anchors=keep; return r; })()""")
    print("start words:", w)
    check(w["gap"] == 10, "with no click, ⌥R starts at the words skipped right at the playhead")
    check(w["clicked"] == 25, "a line clicked in the manuscript wins")
    check(w["otherChapter"] == 10, "a click in another chapter doesn't count")
    check(w["none"] not in (10, 25) and w["none"] is not None, "with no gap and no click, it's the word at the playhead, as before")
    # ---- (2) the Lead's card on a shared book ----
    await pg.evaluate("Booth.state.book.shared = Booth.state.book.shared || {name:'Insert Duet (shared)'}")
    check(await pg.evaluate("Booth._test.amLead()"), "Wren leads this chapter")
    total = await pg.evaluate("Booth._test.theirRuns().length"); print("Tobin's lines:", total)
    CARD = "(()=>{ const o=[...document.querySelectorAll('.overlay')].pop(); if(!o) return null; return { prim:[...o.querySelectorAll('.btn.primary')].map(b=>b.textContent.trim()), txt:o.textContent.replace(/\\s+/g,' ') }; })()"
    async def complete():
      await pg.evaluate("document.querySelectorAll('.overlay').forEach(o=>o.remove()); Booth.state.book.chapters[Booth.state.ci].prog[Booth.state.readingAs] && (Booth.state.book.chapters[Booth.state.ci].prog[Booth.state.readingAs].done=false)")
      await pg.evaluate("Booth._test.chapterComplete(true)"); await pg.wait_for_selector(".overlay [data-lexp]", timeout=8000); await pg.wait_for_timeout(200)
      return await pg.evaluate(CARD)
    c = await complete(); print("waiting:", c)
    check("Share my takes" not in " ".join(c["prim"]) and "Share my takes" in c["txt"], "Share my takes is only a small option for the Lead")
    check("waiting for Tobin" in c["txt"] and "0 of %d in" % total in c["txt"], "it says it's waiting for Tobin's lines")
    # Tobin's lines arrive (not yet spliced)
    await pg.evaluate("(()=>{ const D=Booth._test.duetData(); Booth._test.theirRuns().forEach(x=>{ (D[x.r]=D[x.r]||{lines:[]}).lines.push({from:x.from, file:'t.wav', dur:1}); }); })()")
    c = await complete(); print("arrived:", c)
    check(c["prim"] == ["⤓ Splice all (%d)" % total], "Splice all is the main button while lines wait to go in")
    # all in
    await pg.evaluate("(()=>{ const A=Booth.state.audio; Booth._test.theirRuns().forEach((x,k)=>A.tracks[1].clips.push({file:'t.wav',off:0,dur:0.5,at:40+k,line:{r:x.r,from:x.from}})); })()")
    c = await complete(); print("all in:", c)
    check(c["prim"] == ["⤓ Export", "🎚 Master with Auphonic"] and "All %d co-narrator" % total in c["txt"], "Export and Master with Auphonic are the main buttons once everything's in")
    await pg.click(".overlay [data-laup]"); await pg.wait_for_selector(".overlay #xgo", timeout=5000)
    check(await pg.evaluate("Booth.state.exp.fmt") == "auphonic", "Master with Auphonic opens the export on Auphonic")
    check(await pg.evaluate("localStorage.getItem('lr-xfmt')") != "auphonic", "without changing your usual export format")
    print("ERRORS:", errs); await b.close()
asyncio.run(main()); srv.terminate()
