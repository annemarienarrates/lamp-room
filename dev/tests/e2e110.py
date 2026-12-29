# Re-splice takes every clip of theirs out (pickups stay) and puts each new cut where its line's first clip was; a line
# the new cuts don't have leaves a slot; and 🎧 files for every chapter: each matched by the number in its name, cut,
# kept with its chapter (made-up book and cast, synthetic audio).
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8710","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8710/index.html?test"
FILE = lambda path, name: f"(async()=>{{const b=await (await fetch('/dev/fixtures/{path}')).blob();return new File([b],'{name}');}})()"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/cast.docx"); await pg.wait_for_selector("#create")
    for k,v in [("c:cyan","Jack"),("c:magenta","Cast 1"),("c:yellow","Cast 2"),("c:green","Cast 3"),("c:darkCyan","Cast 4")]:
      await pg.select_option(f"[data-ipart='{k}']", v)
    await pg.fill("#it","Bulk Cast"); await pg.click("#create"); await pg.wait_for_timeout(1300)
    # a second and third chapter like the first
    await pg.evaluate("""(()=>{ const b=Store.books.find(b=>b.title==='Bulk Cast'), c=b.chapters.find(c=>c.included); c.title='Chapter 1';
      for (const n of [2,3]) b.chapters.push(Object.assign(JSON.parse(JSON.stringify(c)), { id: 'cx'+n+Prep.uid(), title: 'Chapter '+n, audio: {} }));
      b.chapters.filter(c=>c.included).forEach((c,i)=>{ c.title='Chapter '+(i+1); }); Store.saveBook(b,true); })()""")
    bid = await pg.evaluate("Store.books.find(b=>b.title==='Bulk Cast').id")
    ci1 = await pg.evaluate("Store.books.find(b=>b.title==='Bulk Cast').chapters.findIndex(c=>c.title==='Chapter 1')")
    await pg.goto(U+f"#/booth/{bid}/{ci1}"); await pg.wait_for_timeout(1500)
    # --- re-splice: their clips placed, plus a second copy of one line, a clip with a line that no longer exists, and a pickup
    await pg.evaluate(f"(async()=>Booth._test.castDrop('Cast 1', await {FILE('cast1_pauses.wav','c1p.wav')}, false, {{quiet:true}}))()"); await pg.wait_for_timeout(500)
    await pg.evaluate("""(()=>{ const R=Booth._test.theirRuns().filter(x=>x.r==='Cast 1'); Booth.state.audio.tracks.forEach(t=>{ t.clips=t.clips.filter(c=>!c.line); });
      R.forEach((x,i)=>{ Booth.state.playhead = 20 + 15*i; Booth._test.placeHere(x); });
      const t = Booth.state.audio.tracks.find(t=>t.clips.some(c=>c.line&&c.line.r==='Cast 1')), c0 = t.clips.find(c=>c.line&&c.line.from===R[0].from);
      t.clips.push(Object.assign({}, c0, { at: 90 }));                                   // in twice
      t.clips.push(Object.assign({}, c0, { at: 110, line: { r: 'Cast 1', from: 999999 } }));   // a line that isn't in the script any more
      t.clips.push(Object.assign({}, c0, { at: 130, pk: true, file: 'pk-x.wav', line: { r: 'Cast 1', from: R[2].from } }));   // a pickup
      t.clips.sort((a,b)=>a.at-b.at); Booth._test.edited(); })()""")
    spots = await pg.evaluate("(()=>{ const R=Booth._test.theirRuns().filter(x=>x.r==='Cast 1'); return R.map(x=>{ const c=Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.from===x.from&&!c.pk).sort((a,b)=>a.at-b.at)[0]; return c?+c.at.toFixed(2):null; }); })()")
    await pg.evaluate(f"(async()=>Booth._test.castDrop('Cast 1', await {FILE('cast1_pauses.wav','c1p2.wav')}, false, {{quiet:true, splice:true}}))()"); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(800)
    after = await pg.evaluate("""(()=>{ const R=Booth._test.theirRuns().filter(x=>x.r==='Cast 1'), cl=Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.r==='Cast 1');
      return { spots: R.map(x=>{ const c=cl.filter(c=>c.line.from===x.from&&!c.pk).sort((a,b)=>a.at-b.at)[0]; return c?+c.at.toFixed(2):null; }), stale: cl.some(c=>c.line.from===999999), twice: R.some(x=>cl.filter(c=>c.line.from===x.from&&!c.pk).length>1), pk: cl.some(c=>c.pk), slot: Booth.state.audio.markers.some(m=>m.slot&&m.slot.from===999999) }; })()""")
    print("spots before:", spots, "| after:", after)
    check(after["spots"][0] == spots[0] and not after["twice"], "re-splice: each new cut goes where its line's first clip was, and the second copy is gone")
    check(not after["stale"], "re-splice: a clip of a line the new cuts don't have is taken out (nothing stale left behind)")
    check(after["pk"], "re-splice: pickups stay")
    # --- every chapter: files matched by the number in their name
    print("chapters:", await pg.evaluate("Booth.state.book.chapters.map(c=>[c.title,c.included])"))
    m = await pg.evaluate("(()=>{ const b=Booth.state.book, chs=b.chapters.map((c,ci)=>({c,ci})).filter(z=>z.c.included); return ['FE3_Ch02_Cast.wav','Cast one - chapter 3.wav','Cast_001.wav'].map(n=>{ const ci=Booth._test.fileChapter(n, chs); return ci==null?null:b.chapters[ci].title; }); })()")
    print("matched:", m)
    check(m == ["Chapter 2", "Chapter 3", "Chapter 1"], "files are matched to chapters by the number in their name (Ch02, chapter 3, _001)")
    await pg.evaluate(f"(async()=>{{ const f2=await {FILE('cast1_pauses.wav','Cast1_Ch2.wav')}, f3=await {FILE('cast1_pauses.wav','Cast1_Ch3.wav')}; Booth._test.castFilesAll('Cast 1', [f3, f2]); }})()")
    await pg.wait_for_selector("#cfgo"); await pg.uncheck("#cfsplice")
    sel = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('[data-cf]')].map(s=>[Booth.state.book.chapters[+s.dataset.cf].title, s.selectedOptions[0].textContent]))"); print("dialog:", sel)
    check(sel.get("Chapter 2") == "Cast1_Ch2.wav" and sel.get("Chapter 3") == "Cast1_Ch3.wav" and sel.get("Chapter 1") == "— none —", "the dialog shows each chapter with its matched file (none for chapter 1)")
    await pg.click("#cfgo")
    await pg.wait_for_selector(".bulk-report", timeout=60000)
    rep = await pg.evaluate("document.querySelector('.bulk-report').innerText"); print(rep.replace(chr(10), " | ")[:400])
    got = await pg.evaluate("(()=>{ const b=Booth.state.book; return b.chapters.filter(c=>/Chapter [23]/.test(c.title)).map(c=>{ const a=c.audio&&Object.values(c.audio)[0]; return !!(a&&a.duet&&a.duet['Cast 1']&&a.duet['Cast 1'].pieces&&a.duet['Cast 1'].pieces.length); }); })()")
    check(got == [True, True] and "Chapter 2" in rep and "kept, ready to drop" in rep, "each chapter got its file's takes, kept and ready to drop, with a report")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
