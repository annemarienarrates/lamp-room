# Saving without feeding Drive's "(1)" copies (made-up book): a burst of edits writes each file once, a few seconds
# apart at most; a Drive copy holding exactly what this computer just wrote is folded back (the proper name gets that
# text, even if Drive had put an older version there) and removed; a copy that differs is never touched. Reading the
# book again prefers the copy holding what this computer last wrote. Leaving the page writes anything still waiting.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8678","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8678/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1300,"height":800}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.fill("#paste", "Chapter 1\n\nThe rig coughed and died.\n\nChapter 2\n\nWren swore at it."); await pg.click("#usepaste"); await pg.wait_for_selector("#create"); await pg.fill("#it","Rig Runners 1"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(4000)
    # count real writes
    await pg.evaluate("(()=>{ window._w=0; const o=Store._doWrite.bind(Store); Store._doWrite=async(...a)=>{ if(/people\\/Anne/.test(a[2])) window._w++; return o(...a); }; })()")
    await pg.evaluate("(async()=>{ const b=Store.books[0]; for (let i=1;i<=12;i++){ b.chapters[0].prog=Object.assign(b.chapters[0].prog||{}, {Anne:{pos:i}}); Store.saveBook(b); await new Promise(r=>setTimeout(r,250)); } })()")
    await pg.wait_for_timeout(4500)
    w = await pg.evaluate("window._w"); print("writes of Anne's file for 12 quick edits:", w)
    if not (1 <= w <= 3): ERR.append("a burst of edits should write the file once or twice, not 12 times")
    disk = await pg.evaluate("""(async()=>{ const b=Store.books[0], pd=await (await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder)).getDirectoryHandle('people'); return JSON.parse(await (await (await pd.getFileHandle('Anne.json')).getFile()).text()).chapters[b.chapters[0].id].prog.pos; })()""")
    print("on disk after the burst:", disk)
    if disk != 12: ERR.append("the last edit should be what's on disk")
    # Drive's trick: our newest text lands in "Anne (1).json" and an older version goes back under "Anne.json"; plus a copy that differs
    await pg.evaluate("""(async()=>{ const b=Store.books[0], pd=await (await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder)).getDirectoryHandle('people');
      const put=async(n,t)=>{const w=await (await pd.getFileHandle(n,{create:true})).createWritable(); await w.write(t); await w.close();};
      b.chapters[0].prog.Anne.pos=20; await Store.saveBook(b,true); const mine=Store._written[b.folder+'/people/Anne.json'];
      await put('Anne (1).json', mine); const old=JSON.parse(mine); old.chapters[b.chapters[0].id].prog.pos=3; await put('Anne.json', JSON.stringify(old,null,1));
      const other=JSON.parse(mine); other.chapters[b.chapters[0].id].prog.pos=99; await put('Anne (2).json', JSON.stringify(other,null,1));
      // reading the book now prefers the copy holding what this computer wrote
      await Store.load(); window._readPos=Store.books[0].chapters[0].prog.Anne.pos; })()""")
    print("read picks:", await pg.evaluate("window._readPos"))
    if await pg.evaluate("window._readPos") != 20: ERR.append("reading should prefer the copy with what this computer last wrote")
    await pg.wait_for_timeout(12000)
    st = await pg.evaluate("""(async()=>{ const b=Store.books[0], pd=await (await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder)).getDirectoryHandle('people'); const o={};
      for await (const [n,h] of pd.entries()) o[n]=JSON.parse(await (await h.getFile()).text()).chapters[b.chapters[0].id].prog.pos; return o; })()""")
    print("after tidying:", st)
    if st.get("Anne.json") != 20 or "Anne (1).json" in st or st.get("Anne (2).json") != 99: ERR.append("our copy folded back under the proper name; the differing copy left alone")
    # one computer, two people: Anne is working, Drive shuffles Jack's file (his newest work into "Jack (1).json", an old
    # version back under "Jack.json" with a fresh date). The check for outside changes must not take the old one as news.
    jk = await pg.evaluate("""(async()=>{ const b=Store.books[0], c=b.chapters[0], pd=await (await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder)).getDirectoryHandle('people');
      const put=async(n,t)=>{const w=await (await pd.getFileHandle(n,{create:true})).createWritable(); await w.write(t); await w.close();};
      c.prog.Jack={pos:50}; await Store.saveBook(b,true); await new Promise(r=>setTimeout(r,1200)); await Store.checkExternal();
      const mine=Store._written[b.folder+'/people/Jack.json']; await put('Jack (1).json', mine); const old=JSON.parse(mine); old.chapters[c.id].prog.pos=5; await put('Jack.json', JSON.stringify(old,null,1));
      await Store.checkExternal(); await new Promise(r=>setTimeout(r,300));
      const disk=JSON.parse(await (await (await pd.getFileHandle('Jack.json')).getFile()).text()).chapters[c.id].prog.pos; const names=[]; for await (const [n] of pd.entries()) names.push(n);
      return [Store.books[0].chapters[0].prog.Jack.pos, disk, names.sort()]; })()""")
    print("Jack after Drive's shuffle (in memory, on disk, files):", jk)
    if jk[0] != 50 or jk[1] != 50 or "Jack (1).json" in jk[2]: ERR.append("Drive's shuffle of the other person's file must not replace their newer work")
    # small records read straight back (the planner's): two quick edits to one title both stick
    both = await pg.evaluate("""(async()=>{ await LL.put('titles','t-x',{name:'Rig Runners 4',kind:'narration',status:'active'}); await LL.patch('titles','t-x',{starred:true}); await LL.patch('titles','t-x',{group:'ours'});
      const d=await Store.ledgerDir('titles'); const j=JSON.parse(await (await (await d.getFileHandle('t-x.json')).getFile()).text()); return [j.starred, j.group]; })()""")
    print("two quick planner edits:", both)
    if both != [True, "ours"]: ERR.append("two quick edits to one planner title should both be saved")
    # leaving the page writes what's waiting
    await pg.evaluate("(async()=>{ const b=Store.books[0]; b.chapters[0].prog.Anne.pos=21; Store.saveBook(b); await new Promise(r=>setTimeout(r,50)); b.chapters[0].prog.Anne.pos=22; Store.saveBook(b); await Store.flushAll(); })()")
    fl = await pg.evaluate("""(async()=>{ const b=Store.books[0], pd=await (await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder)).getDirectoryHandle('people'); return JSON.parse(await (await (await pd.getFileHandle('Anne.json')).getFile()).text()).chapters[b.chapters[0].id].prog.pos; })()""")
    print("after flush:", fl)
    if fl != 22: ERR.append("flushAll should write what's waiting")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
