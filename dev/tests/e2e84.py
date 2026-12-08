# Shared book, made-up duet: a co-narrator's send never skips the shared folder silently. With the shared folder locked
# on their computer, Send my lines saves to their Library only and says so plainly (no "LINES SENT" celebration, a
# warning chip). Once the folder is connected, the send lands in Shared ▸ Lines and the confirmation says where.
# On the lead's side: a locked shared folder is named in what Re-splice looked at, and a send whose recordings Drive
# hasn't downloaded yet (can't be read) is reported as such instead of breaking the whole bring-in.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8684","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8684/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
MAKE = """(async()=>{ const B=Booth.state, R=48000, rs=Booth._test.myRuns(), n=rs.length, L=2*n+2, x=new Float32Array(R*L);
  for(let k=0;k<n;k++) for(let i=Math.round((1+2*k)*R);i<Math.round((1.8+2*k)*R);i++) x[i]=0.4*Math.sin(i/9);
  const d=await Booth._test.dir(), w=await (await d.getFileHandle('synth.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
  B.audio.tracks[0].clips=[{file:'synth.wav',at:0,off:0,dur:L}]; B.audio.anchors=[]; B.audio.markers=[];
  rs.forEach((r,k)=>{ B.audio.anchors.push([1+2*k+0.2, r.from+1], [1+2*k+0.6, r.to]); if (k<n-1) B.audio.markers.push({id:'c'+k,t:1+2*k+0.95,w:r.to,ctx:'',note:'✂ line ends',cut:true,done:true}); });
  Store.saveBook(B.book,true); Booth._test.edited(); return n; })()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Shared Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Wren', f:'Wren', m:'Tobin'}); b.shared=true; b.sharedOwner='Wren'; b.sharedPeople=[{name:'Wren',role:'lead'},{name:'Tobin',role:'narrator'}]; Store.settings.narrators=[{name:'Wren',pace:4035},{name:'Tobin',pace:2000}]; Store.saveBook(b,true);})()")
    WATCH = "(()=>{ window._said=[]; for (const f of ['toast','notice','note']) { const o=window[f]; window[f]=(m,...a)=>{ window._said.push(String(m)); return o&&o(m,...a); }; } if (window.LRCele) { const c=LRCele.celebrate; LRCele.celebrate=o=>{ window._said.push('CELE '+o.title+' '+o.sub); }; } })()"
    await pg.evaluate("localStorage.setItem('lr-me','Tobin')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    n = await pg.evaluate(MAKE); print("Tobin's lines:", n)
    # 1) shared folder locked on Tobin's computer (never connected / permission forgotten)
    await pg.evaluate("delete Store.sharedOpen[Booth.state.book.id]"); await pg.evaluate(WATCH)
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(400)
    said = await pg.evaluate("window._said.join(' || ')"); print("locked:", said[:240])
    check("Not in the shared folder" in said and "CELE" not in said, "a send that missed the shared folder says so, and doesn't celebrate")
    check(await pg.evaluate("Booth.state.sent.shOk") is False, "the send is recorded as not in the shared folder")
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(400)
    chips = await pg.evaluate("(document.querySelector('.co-chips')||{}).innerText||''"); print("chips:", chips.replace(chr(10)," | ")[:200])
    check("Library only" in chips, "the Collaborate chips say the lines are in the Library only")
    # 2) connected: lands in Shared ▸ Lines, and says so
    await pg.evaluate("(async()=>{ Store.sharedOpen[Booth.state.book.id] = await Store.root.getDirectoryHandle('FakeShared',{create:true}); })()")
    await pg.evaluate(WATCH); await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(400)
    said = await pg.evaluate("window._said.join(' || ')"); print("connected:", said[:240])
    check("LINES SENT" in said and "shared folder ▸ Lines" in said, "a send that reached the shared folder says where it went")
    got = await pg.evaluate("(async()=>{ const d=await Store.sharedLinesDir(Booth.state.book, Booth.state.chap, 'Tobin', false); return JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()).lines.length; })()")
    check(got == n, "the shared folder has the send (%d lines)" % got)
    # moving to another chapter while a send is cutting: the send stays this chapter's, and the move waits for it
    c0 = await pg.evaluate("Booth.state.chap.id")
    await pg.evaluate("(()=>{ Booth._test.sendLines(); setTimeout(()=>Booth._test.openChapter ? Booth._test.openChapter(1) : null, 30); })()")
    await pg.wait_for_timeout(200); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(600)
    st = await pg.evaluate("(async()=>{ const d=await (await (await Store.sharedOpen[Booth.state.book.id].getDirectoryHandle('Lines')).getDirectoryHandle('%s')).getDirectoryHandle('Tobin'); return JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()).chapterId; })()" % c0)
    print("stamped:", st, "| now on chapter", await pg.evaluate("Booth.state.ci"))
    check(st == c0, "a send stays stamped with the chapter it started on, even after moving on")
    await pg.evaluate("Booth._test.openChapter(0)"); await pg.wait_for_timeout(800)
    # 3) the lead: only the shared folder has it (a co-narrator with their own Library)
    await pg.evaluate("(async()=>{ const B=Booth.state, bd=await (await Store.root.getDirectoryHandle('Books')).getDirectoryHandle(B.book.folder); await bd.removeEntry('duet',{recursive:true}); })()")
    await pg.evaluate("localStorage.setItem('lr-me','Wren')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    await pg.evaluate("Booth._test.duetData().Tobin && delete Booth._test.duetData().Tobin; delete Store.sharedOpen[Booth.state.book.id]")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(500)
    look = await pg.evaluate("(Booth.state.look||{}).Tobin && Booth.state.look.Tobin.text || ''"); print("locked look:", look)
    check("locked on this computer" in look, "a locked shared folder is named in where it looked")
    # recordings Drive hasn't downloaded yet: the index is there, the WAVs can't be read
    await pg.evaluate("(async()=>{ Store.sharedOpen[Booth.state.book.id] = await Store.root.getDirectoryHandle('FakeShared',{create:true}); window._gf=FileSystemFileHandle.prototype.getFile; FileSystemFileHandle.prototype.getFile=function(){ if (/-line-\\d+\\.wav$/.test(this.name)) return Promise.reject(new DOMException('cloud placeholder','NotReadableError')); return window._gf.call(this); }; })()")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(500)
    look = await pg.evaluate("(Booth.state.look||{}).Tobin && Booth.state.look.Tobin.text || ''"); print("not downloaded:", look)
    print("duet Tobin:", await pg.evaluate("JSON.stringify(Booth._test.duetData().Tobin||null).slice(0,200)")); check("none of its recordings could be read yet" in look and not await pg.evaluate("!!(Booth._test.duetData().Tobin||{lines:[]}).lines.length"), "a send Drive hasn't downloaded yet is reported, not half-brought")
    await pg.evaluate("(()=>{ FileSystemFileHandle.prototype.getFile=window._gf; })()")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(500)
    check(await pg.evaluate("Booth._test.duetData().Tobin ? Booth._test.duetData().Tobin.lines.length : 0") == n, "once downloaded, all the lines come in")
    # a send stamped with the wrong chapter (an older version's bug) but in this chapter's folder, with this chapter's words: taken
    await pg.evaluate("(async()=>{ delete Booth._test.duetData().Tobin; const d=await Store.sharedLinesDir(Booth.state.book, Booth.state.chap, 'Tobin', false), p=JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()); p.chapterId=Booth.state.book.chapters[1].id; p.chapter=Booth.state.book.chapters[1].title; p.made=new Date().toISOString(); const w=await (await d.getFileHandle('lines.json')).createWritable(); await w.write(JSON.stringify(p)); await w.close(); })()")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(500)
    look = await pg.evaluate("(Booth.state.look||{}).Tobin && Booth.state.look.Tobin.text || ''"); print("mis-stamped:", look)
    check("so taken" in look and await pg.evaluate("Booth._test.duetData().Tobin ? Booth._test.duetData().Tobin.lines.length : 0") == n, "a mis-stamped send whose words are this chapter's comes in")
    # the Studio folder locked since Chrome restarted: said plainly, nothing half-done
    await pg.evaluate("(()=>{ delete Booth._test.duetData().Tobin; window._ss=Store.studioStatus; Store.studioStatus=async()=>'needs-permission'; })()")
    got2 = await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(300)
    look = await pg.evaluate("(Booth.state.look||{}).Tobin && Booth.state.look.Tobin.text || ''"); print("studio locked:", look)
    check(got2 == 0 and "Studio folder is locked" in look, "a locked Studio folder is reported instead of failing silently")
    await pg.evaluate("(()=>{ Store.studioStatus=window._ss; })()")
    print("ERRORS:", errs); await b.close()
asyncio.run(main()); srv.terminate()
