# An editor (Crew, no lines) on a shared book whose narrator records outside the Lamp Room: the Shared tab points her to
# Assemble; she builds the chapter on the narrator's file (brought in and mapped), a co-narrator's line pack arrives
# through the shared folder, Splice all puts those lines into the narration, and Export to Finished is there for her.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8670","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8670/index.html?test"
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":900}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("crash", lambda: print("PAGE CRASHED")); pg.on("console", lambda m: m.type=="error" and print("console:", m.text[:200])); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/cast.docx"); await pg.wait_for_selector("#create")
    for k,v in [("c:cyan","Jack"),("c:magenta","Cast 2")]:
      await pg.select_option(f"[data-ipart='{k}']", v)
    await pg.fill("#it","Starfall Academy"); await pg.click("#create"); await pg.wait_for_function("Store.books.length===1"); await pg.wait_for_timeout(500)
    # a shared book: the narrator (Cast 1) reads outside the Lamp Room; Jack co-narrates in it; Maleia edits (crew)
    await pg.evaluate("""(async()=>{const b=Store.books[0]; b.parts.n='Cast 1'; b.castNames={'Cast 1':'Rob Okafor','Cast 2':'Lena Holt'};
      b.shared=true; b.sharedOwner='Anne'; b.sharedPeople=[{name:'Anne',role:'lead'},{name:'Rob Okafor',role:'outside'},{name:'Jack',role:'narrator'},{name:'Lena Holt',role:'outside'},{name:'Maleia',role:'crew'}];
      await Store.rememberShared(b, await Store.root.getDirectoryHandle('SharedSA',{create:true})); await Store.saveBook(b,true);})()""")
    bid = await pg.evaluate("Store.books[0].id")
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(300); await pg.goto(U+"#/book/"+bid); await pg.wait_for_timeout(1200)
    roles = await pg.evaluate("[...document.querySelectorAll('#sharedc select[data-k=role]')].map(s=>s.value)"); print("roles:", roles)
    if "crew" not in roles: ERR.append("Crew should be a role")
    # Jack's line pack for chapter 1, in the shared folder (as his Send my lines leaves it)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1000)
    jr = await pg.evaluate("""(async()=>{const B=Booth.state, runs=Booth._test.runsIn(B.chap).filter(x=>x.r==='Jack'), d=await Store.sharedLinesDir(B.book,B.chap,'Jack',true), R=48000, lines=[];
      for (let i=0;i<runs.length;i++){ const x=new Float32Array(R); for(let k=0;k<R;k++) x[k]=0.2*Math.sin(k/5); const f='t-line-'+String(i+1).padStart(3,'0')+'.wav', w=await LRAudio.WavWriter.create(d,f,R); w.push(x); await w.close();
        lines.push({n:i+1,file:f,from:runs[i].from,to:runs[i].to,text:runs[i].text,dur:1,hin:0,hout:0,guess:false}); }
      const pack={v:1,book:B.book.title,bookId:B.book.id,chapter:B.chap.title,chapterId:B.chap.id,reader:'Jack',made:new Date().toISOString(),rate:R,lines};
      const w=await (await d.getFileHandle('lines.json',{create:true})).createWritable(); await w.write(JSON.stringify(pack)); await w.close(); return runs.length;})()""")
    print("Jack's lines in the pack:", jr)
    # Maleia opens the book
    await pg.evaluate("localStorage.setItem('lr-me','Maleia')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(800)   # no reload: headless Chrome can't read a test folder handle back
    print("me now:", await pg.evaluate("Store.me()"), "| books:", await pg.evaluate("Store.books.length"), errs)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_timeout(2500)
    print("hash:", await pg.evaluate("location.hash"), "| dock:", await pg.evaluate("!!document.querySelector('#booth-dock')"), "| text:", (await pg.evaluate("document.body.innerText"))[:300].replace("\n"," | "))
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='shared'; Booth._test.act('tools')"); await pg.wait_for_timeout(800)
    sh = await pg.evaluate("document.querySelector('#sh-body')?.innerText||''"); print("shared tab:", sh[:160].replace("\n"," | "))
    if "rob okafor narrates outside" not in sh.lower(): ERR.append("the Shared tab should point to Assemble when the narrator is outside")
    await pg.click("#sh-body [data-p='asmon']"); await pg.wait_for_timeout(1200)
    st = await pg.evaluate("[Booth.state.assembling, Booth.state.readingAs]"); print("assembling:", st)
    if st != [True, "Rob Okafor"]: ERR.append("Assemble should put her on the narrator's timeline (by the narrator's name, not the slot)")
    # bring in the narrator's chapter and map it (the listening is faked: it hears the narration in order)
    await pg.evaluate("""(()=>{ const B=Booth.state, text=B.toks.filter((t,i)=>B.mine[i]).map(t=>t.w).join(' ');
      LRProof.load=async()=>({}); LRProof._mockTimed=(x,rate)=>{ const s=x.length/rate; if(window._mapped) return []; window._mapped=1; return [{text, t:[0.5, Math.min(s,29)]}]; }; })()""")
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='orig'; Booth._test.act('tools')"); await pg.wait_for_timeout(300)
    async with pg.expect_file_chooser() as fc:
      await pg.click("[data-p='oone']")
    await (await fc.value).set_files(FIX+"/ch01.wav"); await pg.wait_for_timeout(2000)
    await pg.evaluate("window._mapped=0; window._calls=0; const o=LRProof._mockTimed; LRProof._mockTimed=(x,r)=>{window._calls++; return o(x,r)}; window._mt=Booth._test.runsIn(Booth.state.chap).filter(x=>x.r==='Cast 1').length"); await pg.click("[data-p='omap1']"); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(500)
    mp = await pg.evaluate("[!!Booth.state.chap.origMap, Booth.state.audio.tracks.flatMap(t=>t.clips).length]"); print("mapped, clips:", mp)
    if not mp[0]: ERR.append("the narrator's chapter should be mapped")
    # Collaborate: Jack's lines come in from the shared folder; Splice all places them in the narration
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(300)
    await pg.click("[data-p='bring']"); await pg.wait_for_timeout(1200)
    await pg.click("[data-p='spliceall']"); await pg.wait_for_function("!Booth.state.busy", timeout=30000); await pg.wait_for_timeout(600)
    placed = await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.r==='Jack').map(c=>+c.at.toFixed(1))"); print("Jack's lines placed at:", placed)
    if len(placed) != jr or placed != sorted(placed) or not all(0 < t < 60 for t in placed): ERR.append("Jack's lines should splice into the narration, in order")
    # and she can deliver it
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='shared'; Booth._test.act('tools')"); await pg.wait_for_timeout(800)
    if not await pg.query_selector("#sh-body [data-p='shfin']"): ERR.append("Export to Finished should be there while assembling")
    if await pg.query_selector("#sh-body [data-p='shsend']"): ERR.append("while assembling, the narrator's timeline must not be offered as anyone's takes")
    print("ERR:", ERR); print("ERRORS:", errs); await br.close()
asyncio.run(main()); srv.terminate()
