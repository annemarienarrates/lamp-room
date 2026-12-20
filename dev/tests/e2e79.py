# ✂ marks decide the cuts (made-up duet, a synthetic read): Jack reads each of his lines as a burst of sound, with a
# flub before line 2 and an extra ✂ mark between the flub and the retake, and a ✂ after every line but the last one
# has none (it ends at the end of the recording). One piece more than lines, so the pieces are matched by their words
# (listening faked): line 2 gets the retake, not the flub. With the extra mark gone (as many pieces as lines, and word
# timing agreeing) they go in order without listening; with listening off and the count off, word timing places them. Anne's Re-splice, with nothing new sent, says so
# instead of splicing the same audio again; after Jack sends again, it swaps the new cuts in, even when Drive has put
# the new send's index in "lines (1).json" and the old one back under "lines.json".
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
    # faked listening: piece 0 = line 1, piece 1 = the flub (line 2's first words), piece 2 = line 2, then line k
    await pg.evaluate("""(()=>{ const R=Booth._test.myRuns(); window._n=0; LRProof._mock = async ()=>{ const k=window._n++; return k===0?R[0].text:k===1?R[1].text.split(/\\s+/).slice(0,3).join(' '):R[Math.min(R.length-1,k-1)].text; }; })()""")
    print("read:", await pg.evaluate(MAKE+f"({n})"))
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(500)
    sent = await pg.evaluate("JSON.stringify(Booth.state.sent)"); print("sent:", sent)
    pack = await pg.evaluate("""(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); return JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()).lines.map(l=>[l.n, +(l.dur).toFixed(2), l.guess]); })()""")
    print("lines:", pack)
    s = await pg.evaluate("Booth.state.sent")
    if len(pack) != n or s.get("how") != "words": ERR.append(f"one piece more than lines: every line should be sent, matched by its words (got {len(pack)} of {n}, how {s.get('how')})")
    if n > 1 and not (pack[1][1] > 0.95): ERR.append("line 2 had a flub and a retake: the retake (the last take) should be sent, not the flub")
    if any(not (0.75 <= l[1] <= 1.5) for l in pack[:n]): ERR.append("each line should be about its 0.8 s read (plus a little air), not run into its neighbours or the flub")
    # the extra mark gone: as many pieces as lines, in order, no listening
    heard0 = await pg.evaluate("window._n")
    await pg.evaluate("(()=>{const B=Booth.state; window._mk=B.audio.markers.slice(); B.audio.markers=B.audio.markers.filter(m=>m.id!=='cf');})()")
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(300)
    s2 = await pg.evaluate("[Booth.state.sent.how, Booth.state.sent.n, window._n, (Booth.state.sent.checks||[]).length]"); print("marks = lines:", s2)
    if s2[0] != "order" or s2[1] != n or s2[2] != heard0 or s2[3] != len(s.get("checks") or []): ERR.append("as many pieces as lines: one each, in order, without listening, and nothing more to check (the synthetic read's long lines are flagged as too short either way)")
    # listening off and one piece too many: in order, every line marked check
    await pg.evaluate("(()=>{Booth.state.audio.markers=window._mk; Store.lsSet ? Store.lsSet('lr-castwords','0') : localStorage.setItem('lr-castwords','0');})()")
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(300)
    s3 = await pg.evaluate("[Booth.state.sent.how, Booth.state.sent.n]"); print("no listening, count off:", s3)
    pk3 = await pg.evaluate("""(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); return JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()).lines.map(l=>+(l.dur).toFixed(2)); })()""")
    if s3[0] != "timing" or s3[1] != n or not (pk3[1] > 0.95): ERR.append("without listening and with the count off, word timing places each line (line 2 gets its retake, not the flub)")
    await pg.evaluate("(()=>{ Store.lsSet ? Store.lsSet('lr-castwords','1') : localStorage.setItem('lr-castwords','1'); })()")
    await pg.evaluate("""(()=>{ const R=Booth._test.myRuns(); window._n=0; LRProof._mock = async ()=>{ const k=window._n++; return k===0?R[0].text:k===1?R[1].text.split(/\\s+/).slice(0,3).join(' '):R[Math.min(R.length-1,k-1)].text; }; })()""")
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(300)
    pack = await pg.evaluate("""(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); return JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()).lines.map(l=>[l.n, +(l.dur).toFixed(2), l.check]); })()""")
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(500)
    chips = await pg.evaluate("(document.querySelector('.co-chips')||{}).innerText||''"); print("chips:", chips.replace(chr(10)," | "))
    if "cut at your" not in chips or "matched by their words" not in chips: ERR.append("the send should say how many were cut at the marks")
    # a recording of the send still missing (syncing): hide one before Anne opens the chapter
    hid = await pg.evaluate("(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false), p=JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()), n=p.lines[0].file, b=await (await (await d.getFileHandle(n)).getFile()).arrayBuffer(); await d.removeEntry(n); return [n, Array.from(new Uint8Array(b))]; })()")
    # Anne brings them in and splices; Re-splice with nothing new says so
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1500)
    # first, a send with a recording missing (still syncing): passed over, and Re-splice says where it looked and why
    await pg.evaluate("(()=>{ const t=window.toast; window._toasts=[]; window.toast=(m,...a)=>{ window._toasts.push(String(m)); return t&&t(m,...a); }; })()")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(600)
    part = await pg.evaluate("[Booth._test.duetData().Jack ? Booth._test.duetData().Jack.lines.length : 0, window._toasts.join(' || ')]"); print("with one recording missing:", part[0], "lines in |", part[1][:160])
    if part[0] != n - 1 or "missing 1 recording" not in part[1]: ERR.append("a send missing a recording should bring the rest in and say which is missing")
    await pg.evaluate("(async([n,b])=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false), w=await (await d.getFileHandle(n,{create:true})).createWritable(); await w.write(new Uint8Array(b)); await w.close(); })", hid)
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(500)
    full = await pg.evaluate("Booth._test.duetData().Jack.lines.length"); print("once it's there:", full)
    if full != n: ERR.append("when the missing recording turns up, the next check should complete the set")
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
    await pg.evaluate("""(()=>{ const R=Booth._test.myRuns(); window._n=0; LRProof._mock = async ()=>{ const k=window._n++; return k===0?R[0].text:k===1?R[1].text.split(/\\s+/).slice(0,3).join(' '):R[Math.min(R.length-1,k-1)].text; }; })()""")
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
