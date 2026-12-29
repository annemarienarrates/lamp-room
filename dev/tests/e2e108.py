# A series' own export naming (made-up books and names): its pattern wins over the client's, is shared, and fills
# {ch} {si} {bn} {part} {me}; each reader keeps their own part and name; a book outside the series keeps its old pattern.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8708","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8708/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.setItem('lr-me','Wren')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    ids = []
    for t in ["Ember Hall Book 2", "Other Tale"]:
      await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
      await pg.set_input_files("#file",FIX+"/sample.docx"); await pg.wait_for_selector("#create")
      await pg.fill("#it", t); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(300)
      ids.append(await pg.evaluate("Store.books.find(b=>b.title===%s).id" % json.dumps(t)))
    await pg.evaluate("""(()=>{ const b=Store.books.find(b=>b.title==='Ember Hall Book 2'); b.series='Ember Hall'; b.chapters[0].title='Chapter 1'; Store.saveBook(b,true);
      const o=Store.books.find(b=>b.title==='Other Tale'); o.chapters[0].title='Chapter 1'; Store.saveBook(o,true);
      Store.settings.people=[{name:'Wren', credit:'Wren Ada Holt', full:'Wren Ada Holt', aka:[]}]; Store.settings.namePattern='{seq}_{name}'; })()""")
    await pg.goto(U+f"#/booth/{ids[0]}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(800)
    await pg.evaluate("Booth._test.exportDialog()"); await pg.wait_for_selector("#xpat")
    check(await pg.evaluate("!!document.querySelector('#xser')"), "a series book's export box offers the pattern for the whole series")
    await pg.check("#xser"); await pg.fill("#xpat", "CH{ch}_{si}_B{bn}_{part}_{me}"); await pg.press("#xpat", "Tab"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("!!document.querySelector('[data-xwho=part]')"), "with {part} or {me} in it, your part and your name are asked")
    nm0 = await pg.input_value("#xname"); print("before the part:", nm0)
    check(nm0 == "CH1_EH_B2__WrenAda", "{ch} {si} {bn} fill in, and {me} is your credit's first names run together")
    await pg.fill("[data-xwho=part]", "Females"); await pg.press("[data-xwho=part]", "Tab"); await pg.wait_for_timeout(300)
    await pg.fill("[data-xwho=me]", "WrenA"); await pg.press("[data-xwho=me]", "Tab"); await pg.wait_for_timeout(300)
    nm = await pg.input_value("#xname"); print("file name:", nm)
    check(nm == "CH1_EH_B2_Females_WrenA", "your part and name go in (CH1_EH_B2_Females_WrenA)")
    sn = await pg.evaluate("JSON.stringify(Store.settings.seriesNaming)"); print(sn)
    check("CH{ch}_{si}_B{bn}_{part}_{me}" in sn and "Females" in sn, "it's kept in the shared settings under the series")
    await pg.click("[data-x]")
    # another book in no series: its old pattern, untouched
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{ids[1]}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(800)
    await pg.evaluate("Booth._test.exportDialog()"); await pg.wait_for_selector("#xpat")
    o = [await pg.input_value("#xpat"), await pg.input_value("#xname"), await pg.evaluate("!!document.querySelector('#xser')")]; print("other book:", o)
    check(o[0] == "{seq}_{name}" and not o[2], "a book outside the series keeps the pattern it had")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await br.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
