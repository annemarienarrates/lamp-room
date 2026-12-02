# 📝 My pickup list: the editor's rows pasted from a sheet are read (chapter, time, character, "line", a note), each is
# found in the manuscript (the place nearest the timecode first, ↻ for another), recorded one after another with the
# character's effect, and saved as ONE file in list order with silence between; the list copies as sheet rows with
# where each one starts. No chapter timeline is touched.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8666","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8666/index.html?test"
FILL = " ".join(["The hall was cold and the banners hung still above the long tables."] * 30)
BOOK = "\n\n".join([
  "Chapter 1", FILL, "\"Riker-\" his mother called after him. " + FILL,
  "Chapter 2", FILL, "\"And what happens if we don't get selected for a House?\" she asked. " + FILL, "\"That isn't fair,\" Mara said. " + FILL,
  "Chapter 3", "\"Yes,\" he said. " + FILL, "\"Yes,\" the queen said. \"Many, many times. Now away, you grate me.\" " + FILL,
])
LIST = "\n".join([
  "Ch. 02- \t0:01:10\tMis. Female\tAnne Maire\t\"And what happens if we don't get selected for a House?\"",
  "Ch. 02- \t0:02:40\tMis. Female\tAnne Maire\t\"That isn't fair\"",
  "Ch. 01 - \t0:01:20\tMisc.(Rachels Mother)\tAnne Marie\t\"Riker-\" ",
  "Ch. 03 \t0:02:30\tMisc female/Queen ann\tAnne Marie\t\"Yes\" ",
  "Ch. 03 \t0:02:34\tMisc female/Queen ann\tAnne Marie\t\"Many, many times. Now away, you grate me..\"",
  "Ch. 09 \t0:01:43\tMisc females\tAnne Marie\t\"Primus\" (Greeting from female students)",
])
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}, accept_downloads=True); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    await ctx.grant_permissions(["clipboard-read","clipboard-write"], origin="http://localhost:8666")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.fill("#paste", BOOK); await pg.click("#usepaste"); await pg.wait_for_selector("#create"); await pg.fill("#it","Starfall Academy 1"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id"); print("chapters:", await pg.evaluate("Store.books[0].chapters.filter(c=>c.included).map(c=>c.title)"))
    await pg.evaluate("Store.settings.fxPresets={'Queen':{armed:[{k:'pitch',p:{semis:-2}}],chain:{}}}")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1000)
    await pg.evaluate("Booth.state.side='tools';Booth.state.tab='pickups';Booth._test.renderSide()"); await pg.wait_for_selector("[data-p='mypk:fold']")
    if await pg.query_selector("#mypk-paste"): ERR.append("My pickup list should start folded away")
    await pg.click("[data-p='mypk:fold']"); await pg.wait_for_selector("#mypk-paste")
    await pg.fill("#mypk-paste", LIST); await pg.click("[data-p='mypk:read']"); await pg.wait_for_selector(".mypk-list")
    items = await pg.evaluate("Booth._test.myPk().items.map(i=>[i.chapterTitle,i.time,i.character,i.text,i.note,i.cands.length])"); print("read:"); [print("  ", i) for i in items]
    if [i[0] for i in items] != ["Chapter 1","Chapter 2","Chapter 2","Chapter 3","Chapter 3",""]: ERR.append("chapters, in chapter and time order")
    if items[0][2] != "Misc.(Rachels Mother)" or items[5][4] != "Greeting from female students" or items[5][5] != 0: ERR.append("character, note, and a line that isn't in the book")
    if items[3][5] != 2: ERR.append("'Yes' appears twice in chapter 3")
    # the 'Yes' at 0:02:30 is the queen's (later in the chapter): nearest the timecode wins
    ys = await pg.evaluate("(()=>{const it=Booth._test.myPk().items[3];return it.cands.map(c=>c.from)})()"); print("Yes at:", ys)
    if not ys[0] > ys[1]: ERR.append("the place nearest the timecode should come first")
    # record them all in order; Keep it moves to the next
    await pg.click("[data-p='mypk:go']")
    # (waits on what actually happened, not on fixed sleeps: four Chromes at once make the fake microphone slow to start)
    for k in range(6):
      await pg.wait_for_function(f"(document.querySelector('.pk-ov .pk-head')||{{}}).textContent?.includes('Pickup {k+1} of 6')", timeout=15000)
      if k == 3: await pg.select_option("#pk-voice", "p:Queen")
      for tries in range(3):     # a busy machine can hand the fake microphone's first frames over silent: the recorder refuses those, so record again
        await pg.keyboard.press("r"); await pg.wait_for_function("parseFloat((document.querySelector('#pk-time')||{}).textContent)>=1", timeout=15000)
        await pg.keyboard.press("s"); await pg.wait_for_selector(".pk-ov [data-k=send]:not([disabled])", timeout=10000)
        if k == 0 and tries == 0: print("recorder:", (await pg.inner_text(".pk-card"))[:120].replace("\n"," | "))
        await pg.click(".pk-ov [data-k=send]")
        try: await pg.wait_for_function(f"!!Booth._test.myPk().items[{k}].take", timeout=8000); break
        except Exception: print("pickup", k+1, "again")
    await pg.wait_for_function("Booth._test.myPk().items.every(i=>i.take)", timeout=8000)
    done = await pg.evaluate("Booth._test.myPk().items.map(i=>!!i.take)"); print("recorded:", done)
    if not all(done): ERR.append("Keep it should go on to the next until all are recorded")
    if await pg.evaluate("Booth._test.myPk().items[3].fx") != "p:Queen": ERR.append("the chosen effect should be remembered")
    if await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).length") != 0: ERR.append("the chapter timeline must not be touched")
    # one file, in order, silence between
    async with pg.expect_download() as dl:
      await pg.click("[data-p='mypk:save']")
    d = await dl.value; print("file:", d.suggested_filename)
    if not (d.suggested_filename.startswith("SA1_Pickups_Anne_") and d.suggested_filename.endswith(".wav")): ERR.append("file name")
    info = await pg.evaluate("(async()=>{const {y,starts,done}=await Booth._test.buildMyPkFile();return {secs:y.length/48000,starts,durs:done.map(i=>i.take.dur)}})()"); print("file:", info)
    exp = 0; ok = True
    for k, s in enumerate(info["starts"]):
      if abs(s - exp) > 0.02: ok = False
      exp = s + info["durs"][k] + 1.5
    if not ok or len(info["starts"]) != 6: ERR.append("pickups in order with 1.5 s between")
    await pg.check("#mypk-head"); await pg.click("[data-p='mypk:copy']"); await pg.wait_for_timeout(300)
    clip = await pg.evaluate("navigator.clipboard.readText()"); print(clip)
    rows = [r.split("\t") for r in clip.split("\n")]
    if len(rows) != 7 or rows[0][5].startswith("In ") is False or rows[1][1] != "Chapter 1" or rows[1][5] != "0:00:00.0" or "Riker" not in rows[1][4]: ERR.append("sheet rows")
    if rows[6][4] != "Primus" or rows[6][1] != "Ch 09": ERR.append("the not-found line keeps the list's own words and chapter")
    # the file name and folder are each person's own: Jack on the same computer doesn't get Anne's
    an = await pg.evaluate("Booth._test.pkDefaultName()"); await pg.evaluate("localStorage.setItem('lr-me','Jack')"); jn = await pg.evaluate("Booth._test.pkDefaultName()"); await pg.evaluate("localStorage.setItem('lr-me','Anne')")
    print("default names:", an, "|", jn)
    if "Anne" not in an or "Jack" not in jn or "Anne" in jn: ERR.append("the pickups file name should follow whoever is working")
    print("ERR:", ERR); print("ERRORS:", errs); await br.close()
asyncio.run(main()); srv.terminate()
