# Two people on one book at once: while Anne has it open in the Booth, Jack's computer saves new takes (his people file
# changes through Drive). Anne's next save must not write her old copy of Jack's work back over his; his new takes are
# taken in. And when Jack (the Lead) changes the text while Anne is in the Booth, her saves don't overwrite book.json.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8668","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8668/index.html?test"
READ = """(async(n)=>{const b=Store.books[0],d=await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder);
  const h = n==='book' ? await d.getFileHandle('book.json') : await (await d.getDirectoryHandle('people')).getFileHandle(n+'.json'); return JSON.parse(await (await h.getFile()).text());})"""
WRITE = """(async([n,obj])=>{const b=Store.books[0],d=await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder);
  const dir = n==='book' ? d : await d.getDirectoryHandle('people',{create:true}); await new Promise(r=>setTimeout(r,30));
  const w=await (await dir.getFileHandle((n==='book'?'book':n)+'.json',{create:true})).createWritable(); await w.write(JSON.stringify(obj,null,1)); await w.close();})"""
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create"); await pg.fill("#it","Tidewater"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(400)
    cid = await pg.evaluate("Store.books[0].chapters.find(c=>c.included).id")
    # Jack has one take on file, and Anne's computer has read it
    await pg.evaluate(f"(async()=>{{const b=Store.books[0],c=b.chapters.find(x=>x.id==='{cid}');c.audio={{Jack:{{tracks:[{{clips:[{{file:'take-j1.wav',off:0,dur:3,at:0}}]}}]}}}};await Store.saveBook(b,true);}})()")
    bid = await pg.evaluate("Store.books[0].id")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    # Jack's computer saves two more takes (through Drive)
    jack = await pg.evaluate(READ, "Jack"); jack["chapters"][cid]["audio"]["tracks"][0]["clips"] += [{"file":"take-j2.wav","off":0,"dur":2,"at":3},{"file":"take-j3.wav","off":0,"dur":2,"at":5}]
    await pg.evaluate(WRITE, ["Jack", jack]); await pg.evaluate("Store.checkExternal()")
    # Anne keeps working: her Booth saves
    await pg.evaluate("Booth.state.markers=(Booth.state.markers||[]);Store.saveBook(Booth.state.book,true)"); await pg.wait_for_timeout(500)
    after = await pg.evaluate(READ, "Jack"); clips = [c["file"] for c in after["chapters"][cid]["audio"]["tracks"][0]["clips"]]; print("Jack's file after Anne saved:", clips)
    if clips != ["take-j1.wav","take-j2.wav","take-j3.wav"]: ERR.append("Anne's save must not undo Jack's new takes")
    mem = await pg.evaluate(f"Store.books[0].chapters.find(c=>c.id==='{cid}').audio.Jack.tracks[0].clips.length"); print("Anne's copy has Jack's takes:", mem)
    if mem != 3: ERR.append("Anne's copy should take in Jack's new takes")
    # Jack (as Lead) renames a chapter while Anne is still in the Booth
    bk = await pg.evaluate(READ, "book"); bk["chapters"][1]["title"] = "Renamed by Jack"; await pg.evaluate(WRITE, ["book", bk]); await pg.evaluate("Store.checkExternal()")
    await pg.evaluate("Store.saveBook(Booth.state.book,true)"); await pg.wait_for_timeout(400)
    t = (await pg.evaluate(READ, "book"))["chapters"][1]["title"]; print("book.json chapter title after Anne saved:", t)
    if t != "Renamed by Jack": ERR.append("Anne's Booth save must not overwrite the Lead's text change")
    # Anne leaves the Booth: her copy catches up
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(500); await pg.evaluate("Store.checkExternal()"); await pg.wait_for_timeout(300)
    t2 = await pg.evaluate("Store.books[0].chapters[1].title"); print("Anne's copy after the Booth:", t2)
    if t2 != "Renamed by Jack": ERR.append("after the Booth, Anne's copy should catch up")
    print("ERR:", ERR); print("ERRORS:", errs); await br.close()
asyncio.run(main()); srv.terminate()
