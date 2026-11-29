# Tidy unused audio (Settings ▸ This computer ▸ Recordings): only files nothing in the book names are found; their
# waveform caches go with them; a folder for a chapter that's gone is listed; Move to Tidied leaves the book intact;
# Empty it deletes for good.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8665","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8665/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create"); await pg.fill("#it","Tidewater"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(400)
    await pg.evaluate("""(async()=>{ await Store.studioStatus(); const b=Store.books[0], c=b.chapters.find(x=>x.included), d=await Store.chapterAudioDir(b,c);
      const put=async(dd,n,bytes)=>{const w=await (await dd.getFileHandle(n,{create:true})).createWritable(); await w.write(new Uint8Array(bytes)); await w.close();};
      await put(d,'take-used.wav',1000); await put(d,'take-used.peaks2',10); await put(d,'take-gone.wav',5000); await put(d,'take-gone.peaks2',50); await put(d,'tts-old.wav',3000);
      const ad=await (await Store.studio.getDirectoryHandle(b.folder)).getDirectoryHandle('audio'); const old=await ad.getDirectoryHandle('chapter-that-was',{create:true}); await put(old,'x.wav',2000);
      c.audio={Anne:{tracks:[{clips:[{file:'take-used.wav',off:0,dur:1,at:0}]}]}}; await Store.saveBook(b);
      LRTidy.fresh = 0; })()""")
    await pg.goto(U+"#/settings?tab=computer"); await pg.wait_for_selector("#tdScan")
    await pg.click("#tdScan"); await pg.wait_for_selector("#tdMove")
    txt = await pg.inner_text("#tdOut"); print(txt.replace("\n"," | "))
    files = await pg.evaluate("(async()=>{const r=await LRTidy.scan(Store.books);return r.items.map(x=>x.file+'+'+x.extra.join(',')+(x.gone?' (gone)':''))})()"); print("found:", files)
    if sorted(files) != sorted(["take-gone.wav+take-gone.peaks2","tts-old.wav+","x.wav+ (gone)"]): ERR.append("only unused files (with their caches), and the gone chapter's")
    await pg.click("#tdMove"); await pg.wait_for_function("document.querySelector('#tdOut').innerText.includes('Moved')")
    left = await pg.evaluate("""(async()=>{const b=Store.books[0],c=b.chapters.find(x=>x.included),d=await Store.chapterAudioDir(b,c),o=[];for await(const [n] of d.entries())o.push(n);
      const ad=await (await Store.studio.getDirectoryHandle(b.folder)).getDirectoryHandle('audio'),dirs=[];for await(const [n] of ad.entries())dirs.push(n);return [o.sort(),dirs]})()""")
    print("left:", left)
    if left[0] != ["take-used.peaks2","take-used.wav"] or "chapter-that-was" in left[1]: ERR.append("used files stay, the rest moves, the gone chapter's folder goes")
    t = await pg.evaluate("LRTidy.tidiedSize()"); print("tidied:", t)
    if t["files"] != 4: ERR.append("four files should be in Tidied")
    await pg.wait_for_selector("#tdEmpty"); await pg.click("#tdEmpty"); await pg.wait_for_timeout(500)
    if (await pg.evaluate("LRTidy.tidiedSize()"))["files"] != 0: ERR.append("Empty it should delete them")
    print("ERR:", ERR); print("ERRORS:", errs); await br.close()
asyncio.run(main()); srv.terminate()
