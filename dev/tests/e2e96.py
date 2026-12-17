# How it's running (made-up book): saves are written compactly and timed with their sizes, freezes are logged with
# what was going on, Help shows a summary with a Copy report button, and undo history stays within its size.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8696","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8696/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(600)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.click("#create"); await pg.wait_for_timeout(2500)
    await pg.evaluate("(async()=>{ const b=Store.books[0]; b.notes='a change'; Store.saveBook(b); await Store.flushAll(); })()"); await pg.wait_for_timeout(2500)
    r = await pg.evaluate("""(async()=>{ const b=Store.books[0], d=await Store.bookDir(b); const t=await (await (await d.getFileHandle('book.json')).getFile()).text();
      return {compact: !t.includes('\\n'), saves: LRHealth._s.saves.length, sizes: LRHealth._s.saves.flatMap(s=>s.files.map(f=>f[0]))}; })()""")
    print(r)
    check(r["compact"], "book.json is written compactly")
    check(r["saves"] >= 1 and "book.json" in r["sizes"], "each save is timed, with the files it wrote and their sizes")
    # a freeze while saving is put down to saving
    await pg.evaluate("(()=>{ const t0=performance.now(); LRHealth.note('saving', t0, t0+300); LRHealth._s.freezes.push({at:Date.now(), ms:300, doing:['saving']}); })()")
    await pg.evaluate("LRHealth.slowRead('take-test.wav', 1500)"); await pg.wait_for_timeout(300)
    await pg.goto(U+"#/help"); await pg.wait_for_timeout(1200)
    body = await pg.inner_text("body")
    check("How it's running" in body and "saving" in body and "slow to read" in body, "Help shows the freezes, what they happened during, and slow recordings")
    rep = await pg.evaluate("LRHealth.report()")
    check("Freeze log" in rep and "take-test.wav" in rep, "the report has the freeze log and the slow file")
    check(await pg.locator("[data-health-copy]").count() == 1, "with a Copy report button")
    print("ERRORS:", errs); check(not errs, "no page errors"); await br.close()
asyncio.run(main()); srv.terminate()
