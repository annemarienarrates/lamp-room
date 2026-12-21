# Takes go in, in order (made-up duet, a synthetic read): Jack reads each of his lines as a burst of sound, with a flub
# before line 2 and an extra ✂ between the flub and the retake, and a ✂ after every line but the last (it ends at the end
# of the recording). Send cuts at the ✂ marks: one take more than places, and says so. On Anne's side the takes go in one
# after another, so line 2 gets the flub and everything after shifts by one; "Skip take" on line 2 re-flows them and each
# line gets its own read. A send still missing a recording waits (in order, every take counts). Re-splice with nothing
# new says so; after Jack sends again (Drive having put the new index in "lines (1).json"), it swaps the new cuts in.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8679","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8679/index.html?test"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    ERR=[]; errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); notes=[]
    pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Rig Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Anne', f:'Anne', m:'Jack'}); Store.settings.narrators=[{name:'Anne',pace:4035},{name:'Jack',pace:2000}]; Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    n = await pg.evaluate("Booth._test.myRuns().length"); print("Jack's lines:", n)
    # a synthetic read: line k is a 0.8 s burst at 1+2k (line 2 is read twice: a flub at 2.2 s, the retake at 3.0 s)
    MAKE = """(async(n)=>{ const B=Booth.state, R=48000, rs=Booth._test.myRuns(), L=2*n+2, x=new Float32Array(R*L);
      const burst=(a,d)=>{ for(let i=Math.round(a*R);i<Math.round((a+d)*R);i++) x[i]=0.4*Math.sin(i/9)*(0.6+0.4*Math.sin(i/2000)); };
      const at=k=> k===1 ? 3.6 : 1+2*k; for(let k=0;k<n;k++) burst(at(k),0.8); if (n>1) burst(2.2,0.6);
      const d=await Booth._test.dir(), w=await (await d.getFileHandle('synth.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      B.audio.tracks[0].clips=[{file:'synth.wav',at:0,off:0,dur:L}]; B.audio.anchors=[]; B.audio.markers=[];
      rs.forEach((r,k)=>{ B.audio.anchors.push([at(k)+0.2, r.from+1], [at(k)+0.6, r.to]); if (k<n-1) B.audio.markers.push({id:'c'+k,t:at(k)+0.85+(k===0?0.3:0.1),w:r.to,ctx:'',note:'✂ line ends',cut:true,done:true}); });
      if (n>1) { B.audio.anchors.push([2.3, rs[1].from+1], [2.6, Math.min(rs[1].to, rs[1].from+3)]); B.audio.markers.push({id:'cf',t:2.95,w:rs[1].from,ctx:'',note:'✂ line ends',cut:true,done:true}); }
      B.audio.anchors.sort((a,b)=>a[0]-b[0]); Store.saveBook(B.book,true); Booth._test.edited(); return [L, B.audio.markers.map(m=>m.t)]; })"""
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    print("read:", await pg.evaluate(MAKE+f"({n})"))
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(500)
    s = await pg.evaluate("Booth.state.sent"); print("sent:", {k: s.get(k) for k in ["n","places","firstOff","marks"]})
    pack = await pg.evaluate("""(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); return JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()).pieces.map(l=>+(l.dur).toFixed(2)); })()""")
    print("takes:", pack)
    if len(pack) != n + 1 or s.get("places") != n: ERR.append(f"the send should cut at every ✂: {n+1} takes for {n} places (got {len(pack)} for {s.get('places')})")
    if not (0.5 <= pack[1] <= 0.95): ERR.append("take 2 should be the flub on its own")
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(500)
    chips = await pg.evaluate("(document.querySelector('.co-chips')||{}).innerText||''"); print("chips:", chips.replace(chr(10)," | "))
    if f"{n+1} takes for {n} places" not in chips: ERR.append("the send should show its count")
    # a recording of the send still missing (syncing): hide one before Anne opens the chapter
    hid = await pg.evaluate("(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false), p=JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()), n=p.pieces[0].file, b=await (await (await d.getFileHandle(n)).getFile()).arrayBuffer(); await d.removeEntry(n); return [n, Array.from(new Uint8Array(b))]; })()")
    # Anne brings them in and splices; Re-splice with nothing new says so
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1500)
    # first, a send with a recording missing (still syncing): passed over, and Re-splice says where it looked and why
    await pg.evaluate("(()=>{ const t=window.toast; window._toasts=[]; window.toast=(m,...a)=>{ window._toasts.push(String(m)); return t&&t(m,...a); }; })()")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(600)
    part = await pg.evaluate("[Booth._test.duetData().Jack ? Booth._test.duetData().Jack.lines.length : 0, (Booth.state.look && Booth.state.look.Jack || {}).text || '']"); print("with one recording missing:", part[0], "lines in |", part[1][:160])
    if part[0] != 0 or "missing 1" not in part[1]: ERR.append("a send missing a recording should wait for it and say so")
    await pg.evaluate("(async([n,b])=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false), w=await (await d.getFileHandle(n,{create:true})).createWritable(); await w.write(new Uint8Array(b)); await w.close(); })", hid)
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(500)
    full = await pg.evaluate("Booth._test.duetData().Jack.lines.length"); print("once it's there:", full)
    if full != n: ERR.append("when the missing recording turns up, every line gets a take (the last one shifted: nothing missing in the count)")
    lens = await pg.evaluate("Booth._test.duetData().Jack.lines.map(l=>+l.dur.toFixed(2))"); print("in order, before the fix:", lens)
    if not (lens[1] < 0.95): ERR.append("in order, line 2 first gets the flub")
    # Skip take on line 2: the flub is left out and everything after re-flows
    await pg.evaluate("(async()=>{ const r=Booth._test.theirRuns().filter(x=>x.r==='Jack'); await Booth._test.orderFix('Jack', r[1].from, 'skip'); })()"); await pg.wait_for_timeout(800)
    lens = await pg.evaluate("Booth._test.duetData().Jack.lines.map(l=>+l.dur.toFixed(2))"); print("after Skip take:", lens)
    if any(not (0.75 <= v <= 1.5) for v in lens): ERR.append("after Skip take, each line should be its own 0.8 s read")
    await pg.evaluate("Store.settings.duet=Object.assign({},Store.settings.duet,{hear:false}); Booth.state.prerollSec=0"); await pg.keyboard.press("r"); await pg.wait_for_timeout(1500)
    await pg.keyboard.press("c"); await pg.wait_for_timeout(1500); await pg.keyboard.press("c"); await pg.wait_for_timeout(1500); await pg.keyboard.press("s"); await pg.wait_for_timeout(1000)
    files0 = await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line).map(c=>c.file).sort().join(',')")
    print("Jack's lines placed in Anne's chapter:", files0.count(".wav"))
    if not files0: ERR.append("test setup: Anne should have placed Jack's lines")
    await pg.evaluate("(()=>{ const n=window.note; window._notes=[]; window.note=(m,...a)=>{ window._notes.push(String(m)); return n&&n(m,...a); }; })()")
    await pg.evaluate("Booth._test.resplice('Jack')"); await pg.wait_for_timeout(800)
    nt = await pg.evaluate("window._notes.join(' || ')"); print("re-splice with nothing new:", nt[:200])
    if "Nothing new" not in nt or await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line).map(c=>c.file).sort().join(',')") != files0: ERR.append("Re-splice with nothing new should say so and change nothing")
    # Jack moves a mark and sends again; Anne's Re-splice fetches it and swaps the new cuts in
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    old_pack = await pg.evaluate("(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); return await (await (await d.getFileHandle('lines.json')).getFile()).text(); })()")
    await pg.evaluate("(()=>{const m=Booth.state.audio.markers.find(x=>x.id==='c0'); m.t-=0.2; Store.saveBook(Booth.state.book,true);})()")
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(500)
    # Drive's trick: the new index lands in "lines (1).json" and the old one goes back under "lines.json"
    await pg.evaluate("""(async(old)=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false), put=async(n,t)=>{const w=await (await d.getFileHandle(n,{create:true})).createWritable(); await w.write(t); await w.close();};
      const nu=await (await (await d.getFileHandle('lines.json')).getFile()).text(); await put('lines (1).json', nu); await put('lines.json', old); })""", old_pack)
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1500)
    await pg.evaluate("window.confirm=()=>true; Booth._test.resplice('Jack')"); await pg.wait_for_timeout(500); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(800)
    files1 = await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line).map(c=>c.file).sort().join(',')")
    print("clips before:", files0[:90], "| after:", files1[:60])
    if files1 == files0: ERR.append("after a new send, Re-splice should put the new cuts in")
    print("ERRORS:", errs + ERR)
    await b.close()
try: asyncio.run(main())
finally: srv.terminate()
