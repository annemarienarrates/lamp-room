# A cast member assigned through a cast slot (made-up book): the highlight colour reads "Cast 1" and the cast list says
# Cast 1 is Rowan Pike. Opening the Booth as Rowan Pike finds Rowan's lines (it used to say there were none), the Lead's
# Booth names Rowan (not "Cast 1") and doesn't treat a co-narrator as reading outside the Lamp Room.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8676","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8676/index.html?test"
SEL = """((a,b)=>{const ws=[...document.querySelectorAll('#ms .w')]; const x=ws.find(w=>+w.dataset.i===a), y=ws.find(w=>+w.dataset.i===b);
  const r=document.createRange(); r.setStart(x.firstChild,0); r.setEnd(y.firstChild,y.firstChild.length); const s=getSelection(); s.removeAllRanges(); s.addRange(r);
  document.querySelector('#ms').dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));})"""
BOOK = "Chapter 1\n\nThe rig coughed and died in the dust.\n\n\"Get it running,\" the captain said.\n\nWren wiped her hands and sighed.\n\nChapter 2\n\nNobody spoke all the way to the pass."
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.fill("#paste", BOOK); await pg.click("#usepaste"); await pg.wait_for_selector("#create"); await pg.fill("#it","Rig Runners 1"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("""(async()=>{ const b=Store.books[0], c=b.chapters.find(c=>c.title==='Chapter 1'), t=Prep.tokens(c);
      const i=t.findIndex(x=>/Get/.test(x.w)), j=t.findIndex(x=>/running/.test(x.w)); Prep.setPart(c,i,j,'c:F8CBDE');
      b.parts=Object.assign({},b.parts,{n:'Anne','c:F8CBDE':'Cast 1'}); b.castNames={'Cast 1':'Rowan Pike'};
      b.shared=true; b.sharedOwner='Anne'; b.lead='Anne'; b.sharedPeople=[{name:'Anne',role:'lead'},{name:'Rowan Pike',role:'narrator'}];
      await Store.saveBook(b,true); return b.id; })()""")
    print("reader of the pink lines:", await pg.evaluate("Prep.readerOf('c:F8CBDE', Store.books[0].chapters[0], Store.books[0])"))
    # the Lead's Booth: Rowan by name, inside the Lamp Room
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    lead = await pg.evaluate("Booth._test.allRuns ? Booth._test.allRuns().map(r=>r.r) : null"); print("Lead sees lines from:", lead)
    await pg.evaluate(f"{SEL}(0,2)"); await pg.wait_for_selector("#part-pop")
    pop = await pg.inner_text("#part-pop"); print("Lead's picker:", pop.replace(chr(10)," | "))
    if "Rowan Pike · Cast 1" not in pop: ERR.append("the picker should name the actor: Rowan Pike · Cast 1")
    await pg.keyboard.press("Escape"); await pg.evaluate("document.getElementById('part-pop')&&document.getElementById('part-pop').remove(); window.getSelection().removeAllRanges()")
    out = await pg.evaluate("document.querySelector('#ms').innerText.includes('Cast 1') || (document.querySelector('.bd-side')||{innerText:''}).innerText.includes('Cast 1')"); 
    if out: ERR.append("the Lead's Booth shouldn't say 'Cast 1'")
    # Rowan's Booth
    await pg.goto(U+"#/library"); await pg.evaluate("localStorage.setItem('lr-me','Rowan Pike')"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    print("debug:", await pg.evaluate("[Booth.state.readingAs, Booth.state.chap.title, Booth.state.mine.filter(Boolean).length, Booth.state.toks.length, JSON.stringify(Booth.state.book.parts), JSON.stringify(Booth.state.book.castNames), JSON.stringify(Booth.state.chap.paras).slice(0,300)]"))
    mine = await pg.evaluate("Booth._test.myRuns().map(r=>r.text||r.from)"); print("Rowan's lines:", mine)
    await pg.evaluate(f"{SEL}(0,2)"); await pg.wait_for_selector("#part-pop")
    pop = await pg.inner_text("#part-pop"); print("Rowan's picker:", pop.replace(chr(10)," | "))
    if pop.count("Rowan Pike") != 1 or "Rowan Pike · Cast 1 (me)" not in pop: ERR.append("Rowan should be offered once, as Rowan Pike · Cast 1 (me)")
    if not mine: ERR.append("Rowan should have lines (the cast slot names Rowan)")
    # work saved under the slot before this (people/Cast 1.json) moves to Rowan when the book loads; the file stays
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(400)
    moved = await pg.evaluate("""(async()=>{ const b=Store.books[0], c=b.chapters[0], bd=await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(b.folder), pd=await bd.getDirectoryHandle('people',{create:true});
      const w=await (await pd.getFileHandle('Cast 1.json',{create:true})).createWritable(); await w.write(JSON.stringify({person:'Cast 1',chapters:{[c.id]:{prog:{pos:7},audio:{tracks:[{clips:[{file:'old.wav',at:0,off:0,dur:2}]}]}}}})); await w.close();
      for await (const [n] of pd.entries()) if (n==='Rowan Pike.json') await pd.removeEntry(n);
      await Store.load(); await new Promise(r=>setTimeout(r,2500)); const c2=Store.books[0].chapters[0]; const names=[]; for await (const [n] of pd.entries()) names.push(n);
      return [!!(c2.audio||{})['Rowan Pike'], !!(c2.audio||{})['Cast 1'], ((c2.prog||{})['Rowan Pike']||{}).pos, names.sort()]; })()""")
    print("slot work moved:", moved)
    if not (moved[0] and not moved[1] and moved[2] == 7 and "Cast 1.json" in moved[3] and "Rowan Pike.json" in moved[3]): ERR.append("work under Cast 1 should move to Rowan Pike, keeping the old file")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
