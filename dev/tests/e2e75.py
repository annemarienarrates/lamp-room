# Google Drive's "(1)" copies (made-up book): a copy that matches the file in use (book.json apart from its save time)
# is cleared away and never mentioned again; a copy that differs stays where it is, untouched, and the notice names it.
# A copy under another name ("Jack 2.json", saying it's Jack's, with older progress) is never read as Jack's: his own
# progress stays, the stray file is left untouched, and a notice names it once.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8675","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8675/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1300,"height":800}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.fill("#paste", "Chapter 1\n\nThe rig coughed and died.\n\nChapter 2\n\nWren swore at it."); await pg.click("#usepaste"); await pg.wait_for_selector("#create"); await pg.fill("#it","Rig Runners 1"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(800)
    # two people files, then Drive's copies: book (1) differs only in its save time, Anne (1) matches exactly, Jack (1) differs
    files = await pg.evaluate("""(async()=>{
      const b=Store.books[0]; b.chapters[0].prog={Anne:{pos:3}, Jack:{pos:1}}; await Store.saveBook(b,true); await new Promise(r=>setTimeout(r,600));
      const bd = await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder), pd = await bd.getDirectoryHandle('people');
      const cp = async (d, from, to, edit) => { let t = await (await (await d.getFileHandle(from)).getFile()).text(); if (edit) t = edit(t); const w = await (await d.getFileHandle(to,{create:true})).createWritable(); await w.write(t); await w.close(); };
      await cp(bd,'book.json','book (1).json', t => { const j=JSON.parse(t); j.updated='2026-01-01T00:00:00.000Z'; return JSON.stringify(j); });
      await cp(pd,'Anne.json','Anne (1).json');
      await cp(pd,'Jack.json','Jack (1).json', t => { const j=JSON.parse(t); j.chapters=j.chapters||{}; j.chapters.extra={prog:{pos:99}}; return JSON.stringify(j); });
      await cp(pd,'Jack.json','Jack 2.json', t => { const j=JSON.parse(t); j.chapters[b.chapters[0].id].prog={pos:0}; return JSON.stringify(j); });
      await new Promise(r=>setTimeout(r,1200));
      // the proper names are written again last, so they're the newest
      const touch = async (d,n) => { const t = await (await (await d.getFileHandle(n)).getFile()).text(); const w = await (await d.getFileHandle(n)).createWritable(); await w.write(t); await w.close(); };
      await touch(bd,'book.json'); await touch(pd,'Anne.json'); await touch(pd,'Jack.json');
      const ls = async d => { const o=[]; for await (const [n] of d.entries()) o.push(n); return o.sort(); };
      return [await ls(bd), await ls(pd)]; })()""")
    print("before:", files)
    msgs = []
    await pg.expose_function("seen", lambda m: msgs.append(m))
    await pg.evaluate("(()=>{const t=window.toast; window.toast=(m,...a)=>{window.seen(String(m)); return t&&t(m,...a);};})()")
    await pg.evaluate("(async()=>{ await Store.load(); Store.watch(); })()"); await pg.wait_for_timeout(4500)
    after = await pg.evaluate("""(async()=>{ const b=Store.books[0]; const bd=await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder), pd=await bd.getDirectoryHandle('people');
      const ls = async d => { const o=[]; for await (const [n] of d.entries()) o.push(n); return o.sort(); }; return [await ls(bd), await ls(pd)]; })()""")
    print("after:", after); notes = [m for m in msgs if "older copy" in m]; strays = [m for m in msgs if "Not used" in m]; print("notice:", notes, strays)
    jpos = await pg.evaluate("Store.books[0].chapters[0].prog.Jack.pos")
    if jpos != 1: ERR.append(f"Jack 2.json must never be read as Jack's: his progress should stay at 1 (got {jpos})")
    if "Jack 2.json" not in after[1]: ERR.append("the stray copy is left where it is, untouched")
    if len(strays) != 1 or "Jack 2.json" not in strays[0]: ERR.append("a notice names the stray copy once")
    if "book (1).json" in after[0]: ERR.append("a book copy differing only in its save time should be cleared")
    if "Anne (1).json" in after[1]: ERR.append("an exact copy should be cleared")
    if "Jack (1).json" not in after[1]: ERR.append("a copy that differs must stay")
    if len(notes) != 1 or "Jack (1).json" not in notes[0] or "Anne (1)" in notes[0] or "book (1)" in notes[0]: ERR.append("the notice should name only the copy that differs")
    # next launch: nothing new to say about the same copy
    msgs.clear(); await pg.evaluate("(async()=>{ await Store.load(); })()"); await pg.wait_for_timeout(3500)
    if [m for m in msgs if "copy" in m]: ERR.append("the same copy shouldn't be announced twice in a session")
    jpos = await pg.evaluate("Store.books[0].chapters[0].prog.Jack.pos")
    if jpos != 1: ERR.append("after another load Jack's progress is still his own")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
