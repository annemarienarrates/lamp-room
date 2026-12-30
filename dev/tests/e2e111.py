# ✂ Re-cut at pauses (made-up book and cast, synthetic audio): a send cut only once for many lines gets cut at its
# pauses too, keeping the cut it had; the cuts fall inside pauses so nothing is thrown away; ⌘Z puts it back.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8711","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8711/index.html?test"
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
    await pg.fill("#it","Recut Cast"); await pg.click("#create"); await pg.wait_for_timeout(1300)
    # a second and third chapter like the first
    await pg.evaluate("""(()=>{ const b=Store.books.find(b=>b.title==='Recut Cast'), c=b.chapters.find(c=>c.included); c.title='Chapter 1';
      for (const n of [2,3]) b.chapters.push(Object.assign(JSON.parse(JSON.stringify(c)), { id: 'cx'+n+Prep.uid(), title: 'Chapter '+n, audio: {} }));
      b.chapters.filter(c=>c.included).forEach((c,i)=>{ c.title='Chapter '+(i+1); }); Store.saveBook(b,true); })()""")
    bid = await pg.evaluate("Store.books.find(b=>b.title==='Recut Cast').id")
    ci1 = await pg.evaluate("Store.books.find(b=>b.title==='Recut Cast').chapters.findIndex(c=>c.title==='Chapter 1')")
    await pg.goto(U+f"#/booth/{bid}/{ci1}"); await pg.wait_for_timeout(1500)
    # a send with one ✂ in the middle: two long takes for all of their lines
    info = await pg.evaluate(f"""(async()=>{{ const f = await {FILE('cast1_pauses.wav','c1.wav')}, ab = await new OfflineAudioContext(1, 1, LRAudio.RATE).decodeAudioData(await f.arrayBuffer()), x = ab.getChannelData(0), L = x.length / LRAudio.RATE;
      const d = await Booth._test.dir(), ps = await Booth._test.writePieces(d, 'co-Cast1-test', new Float32Array(x), [{{a: 0.3, b: L/2}}, {{a: L/2, b: L - 0.3}}]);
      const a = Booth.state.audio, du = a.duet = a.duet || {{}}; du['Cast 1'] = await Booth._test.buildLines('Cast 1', Booth.state.chap, {{ made: new Date().toISOString(), pieces: ps, lines: [] }});
      return {{ L, n: ps.length, places: du['Cast 1'].places }}; }})()""")
    print(info)
    await pg.evaluate("Booth.state.side='tools'; Booth.state.tab='duet'; Booth._test.renderSide()"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("!!document.querySelector('[data-p^=recut]')"), "Collaborate offers ✂ Re-cut at pauses when there are fewer takes than places")
    await pg.evaluate("Booth._test.recutSend('Cast 1')"); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(500)
    r = await pg.evaluate("""(async()=>{ const P=Booth.state.audio.duet['Cast 1'].pieces, d=await Booth._test.dir(); let ok=true;
      for (const p of P) { const f=await (await d.getFileHandle(p.file)).getFile(), h=await LRAudio.wavInfo(f), len=h.dataLen/(h.bits/8*h.ch)/h.rate; if (Math.abs(len-(p.hin+p.dur+p.post))>0.01) ok=false; }
      return { n:P.length, files:ok, src:P.map(p=>/-r1-|test-001/.test(p.file)?1:/-r2-|test-002/.test(p.file)?2:0) }; })()""")
    print(r)
    check(r["n"] > info["n"] and r["n"] <= info["places"], "the long takes are cut at their pauses, toward a take for each place")
    first2 = r["src"].index(2) if 2 in r["src"] else -1
    check(first2 > 0 and all(v == 1 for v in r["src"][:first2]) and all(v == 2 for v in r["src"][first2:]), "the cut they made stays a cut: nothing is joined across it")
    check(r["files"], "each new take's file holds all of its audio (its lead-in, the take, and what follows it)")
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("Booth.state.audio.duet['Cast 1'].pieces.length") == info["n"], "⌘Z puts the send back as it came")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
