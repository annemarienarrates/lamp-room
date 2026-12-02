# Taking over a cast member's part (made-up book): My pickup list takes every line of a character script, in script
# order, each found in its chapter (the same words twice in a chapter: the script's order picks the right one), with the
# script's tone as its note; the file is named for the character and whoever is recording; recorded and saved as ONE file.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8673","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8673/index.html?test"
FILL = " ".join(["The engine room smelled of oil and old smoke."] * 10)
BOOK = "\n\n".join([
  "Chapter 1", FILL, "\"Name's Wren,\" the engineer said. \"Y'all are in a real jam.\"", FILL, "\"Yeah,\" Wren said.", FILL,
  "Chapter 2", FILL, "\"Yeah,\" the captain said.", FILL, "\"Hand me that wrench,\" Wren said. \"Yeah, that one.\"", FILL,
])
SCRIPT = [
  {"ch":"Chapter 1","who":"WREN","tone":"warm, drawling","text":"Name's Wren,","prev":None},
  {"ch":"Chapter 1","who":"WREN","tone":"","text":"Y'all are in a real jam.","prev":None},
  {"ch":"Chapter 1","who":"WREN","tone":"flat","text":"Yeah,","prev":None},
  {"ch":"Chapter 2","who":"WREN","tone":"busy","fx":"radio","text":"Hand me that wrench,","prev":{"who":"CAPTAIN","text":"Yeah,"}},
  {"ch":"Chapter 2","who":"WREN","tone":"","text":"Yeah, that one.","prev":None},
]
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}, accept_downloads=True); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.fill("#paste", BOOK); await pg.click("#usepaste"); await pg.wait_for_selector("#create"); await pg.fill("#it","Rig Runners 1"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("([s])=>{const b=Store.books[0]; b.cues={scripts:[{id:'sw',char:'WREN',file:'RR1_Wren_Script.docx',lines:s}]}; Store.saveBook(b)}", [SCRIPT])
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1000)
    await pg.evaluate("Booth.state.side='tools';Booth.state.tab='pickups';Booth._test.renderSide()"); await pg.wait_for_selector("[data-p='mypk:fold']")
    await pg.click("[data-p='mypk:fold']"); await pg.wait_for_selector("[data-p='mypk:sc:sw']")
    await pg.click("[data-p='mypk:sc:sw']"); await pg.wait_for_selector(".mypk-list")
    items = await pg.evaluate("Booth._test.myPk().items.map(i=>[i.chapterTitle,i.character,i.note,i.cands.length?Booth.state.book.chapters.find(c=>c.id===i.chapterId)&&Prep.tokens(Booth.state.book.chapters.find(c=>c.id===i.chapterId)).slice(i.cands[0].from,i.cands[0].to+1).map(t=>t.w).join(' '):null, i.cands[0]&&i.cands[0].from])")
    for i in items: print("  ", i)
    if [i[0] for i in items] != ["Chapter 1"]*3 + ["Chapter 2"]*2: ERR.append("chapters in script order")
    if any(i[1] != "Wren" for i in items) or items[0][2] != "warm, drawling" or items[3][2] != "busy · FX: radio": ERR.append("character and tone")
    if any(i[3] is None for i in items): ERR.append("every line should be found")
    # "Yeah," in chapter 2: Wren's is the one inside "Yeah, that one." after the wrench, not the captain's earlier one
    if not (items[4][4] > items[3][4]): ERR.append("script order should pick the right 'Yeah'")
    if not (items[2][4] > items[1][4]): ERR.append("chapter 1's 'Yeah' comes after the jam line")
    nm = await pg.evaluate("Booth._test.pkDefaultName()"); print("file name:", nm)
    if not nm.startswith("RR1_Wren_Anne_"): ERR.append("the file should be named for the character and who records it")
    await pg.click("[data-p='mypk:go']")
    for k in range(5):
      await pg.wait_for_function(f"(document.querySelector('.pk-ov .pk-head')||{{}}).textContent?.includes('Pickup {k+1} of 5')", timeout=15000)
      if k == 3: print("recorder:", (await pg.inner_text(".pk-card"))[:200].replace("\n"," | "))
      for tries in range(3):
        await pg.keyboard.press("r"); await pg.wait_for_function("parseFloat((document.querySelector('#pk-time')||{}).textContent)>=1", timeout=15000)
        await pg.keyboard.press("s"); await pg.wait_for_selector(".pk-ov [data-k=send]:not([disabled])", timeout=10000)
        await pg.click(".pk-ov [data-k=send]")
        try: await pg.wait_for_function(f"!!Booth._test.myPk().items[{k}].take", timeout=8000); break
        except Exception: print("again", k)
    await pg.wait_for_selector("[data-p='mypk:save']")
    async with pg.expect_download() as dl:
      await pg.click("[data-p='mypk:save']")
    d = await dl.value; print("file:", d.suggested_filename)
    if not d.suggested_filename.startswith("RR1_Wren_Anne_"): ERR.append("saved under the character's name")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
