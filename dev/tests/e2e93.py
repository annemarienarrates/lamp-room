# Opening faster (made-up duet): each chapter's words-per-part count is kept on this computer under a fingerprint of
# its text and highlights, so a reload gives the same counts without splitting the chapter again; any edit to the text
# or highlights changes the fingerprint and the count is made fresh (never stale). Pace's last result shows at once,
# and the opening time appears in Help.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8693","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8693/index.html?test"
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
    count = "JSON.stringify(Store.books[0].chapters.map(c=>Prep.wordsByReader(c,Store.books[0])))"
    first = await pg.evaluate(count)
    await pg.wait_for_timeout(2600)   # the kept counts are written a moment after
    kept = await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('lr-partwords-1')||'{}')).length")
    nch = await pg.evaluate("Store.books[0].chapters.length")
    check(kept >= nch, f"each chapter's count is kept on this computer ({kept} for {nch} chapters)")
    await pg.reload(); await pg.wait_for_timeout(1800)
    again = await pg.evaluate(count)
    check(again == first, "after a reload the counts are the same")
    lazy = await pg.evaluate("(()=>{ const c=Store.books[0].chapters[0]; Prep.wordsByReader(c,Store.books[0]); return Prep.tokens(c).length>0; })()")
    check(lazy, "the words themselves are still there when something needs them (follow-along, proofing)")
    # an edit to the highlights: the count changes, never a stale one
    changed = await pg.evaluate("""(()=>{ const b=Store.books[0], c=b.chapters.find(c=>Object.keys(Prep.wordsByReader(c,b)).length>1)||b.chapters[0];
      const before=JSON.stringify(Prep.wordsByReader(c,b)); c.paras=JSON.parse(JSON.stringify(c.paras)); c.paras.push(c.paras[0]); const after=JSON.stringify(Prep.wordsByReader(c,b)); return [before, after]; })()""")
    check(changed[0] != changed[1], "an edited chapter is counted fresh")
    await pg.goto(U+"#/help"); await pg.wait_for_timeout(1500)
    check("Last opened in" in await pg.inner_text("body"), "Help shows how long the last opening took")
    pl = await pg.evaluate("!!JSON.parse(localStorage.getItem('lr-pace-last')||'null')")
    check(pl, "pace's last result is kept for the next opening")
    print("ERRORS:", errs); check(not errs, "no page errors"); await br.close()
asyncio.run(main()); srv.terminate()
