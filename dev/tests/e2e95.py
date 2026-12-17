# Down the Pipe (made-up maybes): a maybe can be edited (its other fields kept), numbers not typed are worked out and
# shown with ~ (FH from words, net from FH × rate), and the table totals what it would all come to.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8695","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8695/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(900)
    await pg.goto(U+"#/titles"); await pg.wait_for_timeout(1200)
    await pg.click("[data-act='pipe-new']"); await pg.wait_for_timeout(300)
    await pg.fill("#p-name","Saltwater Choir"); await pg.fill("#p-client","Harbor Lane Press"); await pg.fill("#p-fh","10"); await pg.fill("#p-rate","250")
    await pg.click("[data-act='pipe-save']"); await pg.wait_for_timeout(800)
    await pg.click("[data-act='pipe-new']"); await pg.wait_for_timeout(300)
    await pg.fill("#p-name","Glass Orchard"); await pg.fill("#p-net","1200"); await pg.click("[data-act='pipe-save']"); await pg.wait_for_timeout(800)
    body = await pg.inner_text("body")
    check("~$2,500" in body, "a maybe with FH and a rate but no net shows ~FH × rate ($2,500)")
    check("If they all come in" in body and "~$3,700" in body, "the table totals what it would all come to (~$3,700)")
    pid = await pg.evaluate("LL.S.pipeline.find(p=>p.name==='Saltwater Choir').id")
    await pg.evaluate("LL.patch('pipeline', LL.S.pipeline.find(p=>p.name==='Saltwater Choir').id, {order:3})"); await pg.wait_for_timeout(400)
    await pg.click(f"[data-act='pipe-edit'][data-id='{pid}']"); await pg.wait_for_timeout(300)
    check(await pg.input_value("#p-name") == "Saltwater Choir" and await pg.input_value("#p-fh") == "10", "edit opens with its numbers filled in")
    await pg.fill("#p-net","3000"); await pg.fill("#p-note","Author confirmed March"); await pg.click("[data-act='pipe-save']"); await pg.wait_for_timeout(800)
    r = await pg.evaluate("(()=>{const l=LL.S.pipeline.filter(p=>p.name==='Saltwater Choir'); return {n:l.length, net:l[0].net, note:l[0].note, order:l[0].order, id:l[0].id};})()")
    print(r)
    check(r["n"] == 1 and r["id"] == pid and r["net"] == 3000 and r["note"] == "Author confirmed March" and r["order"] == 3, "saving updates the same maybe and keeps what the form doesn't show")
    check("$4,200" in await pg.inner_text("body"), "the total follows the update ($3,000 + $1,200)")
    print("ERRORS:", errs); check(not errs, "no page errors"); await br.close()
asyncio.run(main()); srv.terminate()
