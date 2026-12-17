# Cast files (made-up book, faked listening): a stretch of the file no line took is kept as a spare piece, shown under
# the missing line it sits beside, and "Use this" makes it that line; dropping a file for a reader whose lines are
# already in the chapter can replace them all in one go; an older send never undoes a dropped file, and a newer send
# keeps the file's lines for any line it doesn't have.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8694","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8694/index.html?test"
FILE = lambda path, name: f"(async()=>{{const b=await (await fetch('/dev/fixtures/{path}')).blob();return new File([b],'{name}');}})()"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    answer = {"v": False}
    async def on_dialog(d): await (d.accept() if answer["v"] else d.dismiss())
    pg.on("dialog", lambda d: asyncio.ensure_future(on_dialog(d)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/cast.docx"); await pg.wait_for_selector("#create")
    for k,v in [("c:cyan","Jack"),("c:magenta","Cast 1"),("c:yellow","Cast 2"),("c:green","Cast 3"),("c:darkCyan","Cast 4")]:
      await pg.select_option(f"[data-ipart='{k}']", v)
    await pg.fill("#it","Spare Test"); await pg.click("#create"); await pg.wait_for_timeout(1300)
    bid = await pg.evaluate("Store.books.find(b=>b.title==='Spare Test').id")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_timeout(1500)
    # faked listening: stretch 0 = line 1, stretch 1 = nothing usable (a spare), then stretch k = line k+1 (line 2 missing)
    mock = """(()=>{const R=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1'); window._n=0;
      LRProof._mock = async ()=>{ const k=window._n++; return k===0?R[0].text:k===1?'zzz qqq':R[Math.min(R.length-1,k)].text; }; })()"""
    await pg.evaluate(mock)
    r = await pg.evaluate(f"(async()=>Booth._test.castDrop('Cast 1', await {FILE('cast1_pauses.wav','c1p.wav')}, false))()")
    st = await pg.evaluate("""(()=>{const d=Booth.state.audio.duet['Cast 1'], R=Booth._test.theirRuns(), i=R.findIndex(x=>x.r==='Cast 1'&&(d.missing||[]).includes(x.from));
      return {file:!!d.file, spare:(d.spare||[]).length, missingIdx:i, lines:d.lines.length};})()""")
    print(r, st)
    check(st["file"], "the dropped file is recorded on the reader's lines")
    check(st["spare"] >= 1 and st["missingIdx"] >= 0, "the stretch no line took is kept as a spare piece, and line 2 is missing")
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools'); Booth._test.renderSide()"); await pg.wait_for_timeout(400)
    ok = await pg.evaluate("!!document.querySelector('[data-p=\"spplace:Cast 1:0\"]') && !!document.querySelector('[data-spuse=\"Cast 1:0\"]')")
    check(ok, "the unused piece is listed at the top with Place and Use as line…")
    i = st["missingIdx"]
    await pg.select_option("[data-spuse='Cast 1:0']", str(i)); await pg.wait_for_timeout(1200)
    u = await pg.evaluate(f"""(()=>{{const d=Booth.state.audio.duet['Cast 1'], x=Booth._test.theirRuns()[{i}]; return {{arrived:d.lines.some(l=>l.from===x.from), missing:(d.missing||[]).includes(x.from), spare:(d.spare||[]).length}};}})()""")
    print(u)
    check(u["arrived"] and not u["missing"] and u["spare"] == st["spare"] - 1, "Use this makes the piece that line (it arrives and the piece is used up)")
    # an older send never undoes the dropped file
    before = await pg.evaluate("JSON.stringify(Booth.state.audio.duet['Cast 1'].lines.map(l=>[l.from,l.file]))")
    await pg.evaluate("""(async()=>{ const B=Booth.state, d=await Store.duetDir(B.book,B.chap,'Cast 1',true), src=await Booth._test.dir(), f=B.audio.duet['Cast 1'].lines[0];
      const blob=await (await src.getFileHandle(f.file)).getFile(); const w=await (await d.getFileHandle('old-line-001.wav',{create:true})).createWritable(); await w.write(blob); await w.close();
      const pack={v:1,chapterId:B.chap.id,reader:'Cast 1',made:'2000-01-01T00:00:00.000Z',lines:[{n:1,file:'old-line-001.wav',from:f.from,to:f.to,text:f.text,dur:f.dur,hin:f.hin,hout:f.hout}]};
      const w2=await (await d.getFileHandle('lines.json',{create:true})).createWritable(); await w2.write(JSON.stringify(pack)); await w2.close(); })()""")
    await pg.evaluate("Booth._test.bringLines(null, true)"); await pg.wait_for_timeout(500)
    after = await pg.evaluate("JSON.stringify(Booth.state.audio.duet['Cast 1'].lines.map(l=>[l.from,l.file]))")
    check(before == after, "an older send doesn't replace the lines from the dropped file")
    # replace all: their lines are in the chapter; a new drop, answered yes, swaps every clip for the new file's cut
    # (no narration recorded in this made-up chapter, so their lines are laid in by hand, as Place would)
    await pg.evaluate("""(()=>{const B=Booth.state; B.audio.tracks[0].clips=B.audio.duet['Cast 1'].lines.map((l,k)=>({file:l.file,off:l.hin||0,dur:l.dur,at:k*20,line:{r:'Cast 1',from:l.from}})); Booth._test.edited();})()""")
    placed = await pg.evaluate("Booth.state.audio.tracks.reduce((n,t)=>n+t.clips.filter(c=>c.line&&c.line.r==='Cast 1').length,0)")
    print("placed:", placed)
    await pg.evaluate(mock); answer["v"] = True
    await pg.evaluate(f"(async()=>Booth._test.castDrop('Cast 1', await {FILE('cast1_pauses.wav','c1p2.wav')}, false))()"); await pg.wait_for_timeout(1500)
    rr = await pg.evaluate("""(()=>{const d=Booth.state.audio.duet['Cast 1'], files=new Set(d.lines.map(l=>l.file)); const cl=Booth.state.audio.tracks.flatMap(t=>t.clips.filter(c=>c.line&&c.line.r==='Cast 1'));
      const per={}; cl.forEach(c=>per[c.line.from]=(per[c.line.from]||0)+1); return {n:cl.length, fromNew:cl.filter(c=>files.has(c.file)).length, dup:Object.values(per).some(v=>v>1)};})()""")
    print(rr)
    check(placed > 0 and rr["n"] >= placed and not rr["dup"], "replacing all keeps one clip per line, nothing doubled")
    check(rr["fromNew"] >= placed - 1, "every line the new file has is now its cut (the line from the spare keeps its piece)")
    # the file didn't find line 2 this time, though an older version of it is in the chapter: its spare piece still shows
    # (near it, then the rest of the recording), and Use this swaps it in where the old one sits
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools'); Booth._test.renderSide()"); await pg.wait_for_timeout(400)
    top = await pg.evaluate("document.querySelector('#booth-side, .bd-side, body').innerText")
    check("unused piece" in top.lower(), "Collaborate says there are unused pieces")
    opts = await pg.evaluate("[...((document.querySelector('[data-spuse=\"Cast 1:0\"]')||{}).options||[])].map(o=>o.value)")
    check(str(i) in opts, "a line the file didn't find is offered even though an older version is in the chapter")
    await pg.select_option("[data-spuse='Cast 1:0']", str(i)); await pg.wait_for_timeout(1000)
    sw = await pg.evaluate(f"""(()=>{{const B=Booth.state, x=Booth._test.theirRuns()[{i}], cl=B.audio.tracks.flatMap(t=>t.clips.filter(c=>c.line&&c.line.r==='Cast 1'&&c.line.from===x.from)), l=B.audio.duet['Cast 1'].lines.find(l=>l.from===x.from); return {{n:cl.length, same:cl.length&&cl[0].file===l.file, spare:(B.audio.duet['Cast 1'].spare||[]).length}};}})()""")
    print(sw)
    check(sw["n"] == 1 and sw["same"], "Use this swaps the piece in where the old version sat (one clip, the piece)")
    # Place at the playhead: an ordinary clip on their track, everything after it moves along
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(600)
    pl = await pg.evaluate("""(async()=>{ const B=Booth.state, L0=Booth._test.len(); Booth._test.seek(20.5); await Booth._test.placeSpare('Cast 1', 0);
      const c=B.audio.tracks.flatMap(t=>t.clips).find(c=>c.piece==='Cast 1'); return {placed:!!c, grew:Booth._test.len()-L0, spare:(B.audio.duet['Cast 1'].spare||[]).length}; })()""")
    print(pl)
    check(pl["placed"] and pl["grew"] > 0.5 and pl["spare"] == 0, "Place puts the piece on their track at the playhead, and the chapter makes room")
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(600)
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(600)
    back = await pg.evaluate("JSON.stringify(Booth.state.audio.duet['Cast 1'].lines.map(l=>[l.from,l.file]))")
    check(back == after, "Undo puts the lines back as they were before the drop")
    print("ERRORS:", errs); check(not errs, "no page errors"); await b.close()
asyncio.run(main()); srv.terminate()
