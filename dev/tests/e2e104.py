# Editing a partner's takes (made-up duet, synthetic reads): his takes come in with their waveforms (and one without gets it
# built); ✂ by hand cuts the clip you clicked, even when the line has two, and a click outside it cuts nothing; This take is…
# lists the line itself and the lines around it; Space stops playback where it is; pickups that are in file away into
# ✓ Done, and the done ones / everything waiting clear in one go; Clear all flags keeps ✂ marks and undoes.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8704","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8704/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); DLG=[]; pg.on("dialog", lambda d: (DLG.append(d.message), asyncio.ensure_future(d.dismiss() if "Use the file anyway" in d.message else d.accept())))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Pin Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Anne', f:'Anne', m:'Jack'}); Store.settings.narrators=[{name:'Anne',pace:4035},{name:'Jack',pace:2000}]; Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    # Jack's read: line k (k ≥ 1) a 0.8 s burst at 1+2k with a ✂ after it; line 1 not read; a 0.5 s flub of line 5 at 8.3 s
    n = await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, rs=Booth._test.myRuns(), n=rs.length, L=2*n+3, x=new Float32Array(R*L);
      const burst=(a,d)=>{ for(let i=Math.round(a*R);i<Math.round((a+d)*R);i++) x[i]=0.4*Math.sin(i/9)*(0.6+0.4*Math.sin(i/2000)); };
      const at=k=> 1+2*k+(k>=4?0.8:0);
      B.audio.anchors=[]; B.audio.markers=[];
      for (let k=1;k<n;k++) { burst(at(k),0.8); B.audio.anchors.push([at(k)+0.2, rs[k].from+1], [at(k)+0.7, rs[k].to]); B.audio.markers.push({id:'c'+k,t:at(k)+0.9,w:rs[k].to,ctx:'',note:'✂',cut:true,done:true}); }
      burst(8.3,0.5); B.audio.anchors.push([8.4, rs[4].from], [8.7, rs[4].from+1]); B.audio.markers.push({id:'cf',t:8.9,w:rs[4].from,ctx:'',note:'✂',cut:true,done:true});
      B.audio.anchors.sort((a,b)=>a[0]-b[0]);
      const d=await Booth._test.dir(), w=await (await d.getFileHandle('synth.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      B.audio.tracks[0].clips=[{file:'synth.wav',at:0,off:0,dur:L}]; Store.saveBook(B.book,true); Booth._test.edited(); return n; })()""")
    print("Jack's lines:", n)
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(400)
    heard = await pg.evaluate("(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); const p=JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()), R=Booth._test.myRuns(); return p.pieces.map(q=>R.findIndex(x=>x.from===q.heard)+1); })()")
    print("takes, and the line his word timing heard in each:", heard)
    check(len(heard) == n and heard[3] == 5 and heard[4] == 5, "each take carries the line he was reading (the flub and line 5's take both heard as line 5)")
    # Anne: line 1 already has a pickup (dropped where nothing of his was)
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1500)
    await pg.evaluate("""(()=>{ const B=Booth.state, R=Booth._test.theirRuns(); Booth._test.addTrack(true); const t=B.audio.tracks[B.audio.tracks.length-1]; t.clips.push({file:'pk-test.wav',at:30,off:0,dur:2,line:{r:'Jack',from:R[0].from}}); Booth._test.duetData().Jack && delete Booth._test.duetData().Jack; })()""")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(1500)
    R3 = "Booth._test.theirRuns()[2]"
    # 1. his takes come in with their waveforms; one without (an older copy) gets it built when the chapter loads
    pk = await pg.evaluate("""(async()=>{ const d=await Booth._test.dir(), L=Booth._test.duetData().Jack.lines, have=[];
      for (const l of L) { if (l.pk) continue; try { await d.getFileHandle(l.file.replace(/\.wav$/,'.peaks2')); have.push(1); } catch(e) { have.push(0); } }
      const x2=Booth._test.theirRuns()[1]; Booth.state.playhead=20; Booth._test.placeHere(x2); const f=L.find(l=>l.from===x2.from).file; await d.removeEntry(f.replace(/\.wav$/,'.peaks2')); delete Booth.state.peaks[f]; await Booth._test.loadPeaks();
      let again=0; try { await d.getFileHandle(f.replace(/\.wav$/,'.peaks2')); again=1; } catch(e) {} return [have, again, !!Booth.state.peaks[f]]; })()""")
    print("waveform files with his takes:", pk[0], "| rebuilt:", pk[1], pk[2])
    check(all(pk[0]) and pk[1] and pk[2], "his takes come in with their waveforms, and a missing one is built from the audio")
    # 2. ✂ by hand on a line with two clips cuts the one you clicked
    await pg.evaluate("(()=>{ const x=" + R3 + "; Booth.state.playhead=40; Booth._test.placeHere(x); const t=Booth.state.audio.tracks.find(t=>t.clips.some(c=>c.line&&c.line.from===x.from)), c=t.clips.find(c=>c.line&&c.line.from===x.from); t.clips.push(Object.assign({}, c, { at: 70 })); t.clips.sort((a,b)=>a.at-b.at); })()")
    await pg.evaluate("(()=>{ const x=" + R3 + "; for (let ti=0; ti<Booth.state.audio.tracks.length; ti++) { const ci=Booth.state.audio.tracks[ti].clips.findIndex(c=>c.line&&c.line.from===x.from&&c.at===70); if (ci>=0) Booth._test.selectTake(ti,ci); } })()"); await pg.wait_for_timeout(300)
    await pg.click("#line-ed [data-le='hand']"); await pg.wait_for_timeout(200)
    await pg.evaluate("Booth._test.cutAim(70.3)"); await pg.wait_for_timeout(1500)
    cut = await pg.evaluate("(()=>{ const x=" + R3 + ", d=Booth._test.duetData().Jack, l=d.lines.find(z=>z.from===x.from); return d.pieces[l.pieces[0]-1].dur; })()")
    print("line 3's part after cutting its second clip 0.3 s in:", cut)
    check(abs(cut - 0.3) < 0.02, "✂ by hand cuts the clip you clicked (its second clip), right where you clicked")
    # a click outside the clip cuts nothing, and says so on the waveform
    await pg.evaluate("(()=>{ const x=" + R3 + "; let c=null; Booth.state.audio.tracks.forEach(t=>t.clips.forEach(z=>{ if (z.line&&z.line.from===x.from&&z.at>60) c=z; })); Booth._test.cutByHand(x, c); })()"); await pg.evaluate("Booth._test.cutAim(1)"); await pg.wait_for_timeout(200)
    miss = await pg.evaluate("[!!Booth.state.cutPick, !!(Booth.state.cutPick||{}).miss]"); print("a click outside:", miss)
    check(miss[0] and miss[1], "a click outside the clip cuts nothing, stays on, and shows it in red")
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
    # 3. This take is… searches every line of theirs in the chapter
    await pg.evaluate("(()=>{ const x=Booth._test.theirRuns()[6]; for (let ti=0; ti<Booth.state.audio.tracks.length; ti++) { const ci=Booth.state.audio.tracks[ti].clips.findIndex(c=>c.line&&c.line.from===x.from); if (ci>=0) return Booth._test.selectTake(ti,ci); } Booth.state.playhead=90; Booth._test.placeHere(x); for (let ti=0; ti<Booth.state.audio.tracks.length; ti++) { const ci=Booth.state.audio.tracks[ti].clips.findIndex(c=>c.line&&c.line.from===x.from); if (ci>=0) Booth._test.selectTake(ti,ci); } })()"); await pg.wait_for_timeout(300)
    opts = await pg.evaluate("(()=>{ const i=document.querySelector('#line-ed [data-le-pin]'), d=i&&document.getElementById(i.getAttribute('list')); return d ? [...d.options].map(o=>o.value) : []; })()"); n = await pg.evaluate("Booth._test.theirRuns().length"); print("This take is… searches:", len(opts), "of", n, "lines")
    check(len(opts) == n and n > 10, "This take is… searches every line of theirs in the chapter, not just the ones nearby")
    await pg.keyboard.press("Escape")
    # 4. space to stop leaves the playhead where it stopped
    await pg.evaluate("Booth.state.playhead=0; Booth.state.sel=null; Booth._test.togglePlay()"); await pg.wait_for_timeout(1200)
    await pg.evaluate("Booth._test.togglePlay()"); ph = await pg.evaluate("Booth.state.playhead"); print("stopped at:", ph)
    check(ph and ph > 0.5, "stopping playback leaves the playhead where it stopped")
    # 5. pickups: one in (done), one waiting; done files away, clear the done ones, cancel everything waiting
    await pg.evaluate("""(async()=>{ const R=Booth._test.theirRuns(); Booth.state.playhead=100; Booth._test.placeHere(R[8]); await Booth._test.askPickup(R[8], 'redo'); await Booth._test.askPickup(R[9], 'redo'); })()"""); await pg.wait_for_timeout(500)
    print("asked:", await pg.evaluate("Booth._test.pkMine().map(q=>[q.w0,q.status])"))
    await pg.evaluate("""(async()=>{ const B=Booth.state, q=Booth._test.pkMine().find(z=>z.w0===Booth._test.theirRuns()[8].from), R=48000, x=new Float32Array(R*2); for (let i=0;i<R;i++) x[i+R/2]=0.3*Math.sin(i/7);
      const d=await Store.pickupsDir(B.book, 'Jack', true), w=await (await d.getFileHandle('pk9.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      await Store.savePickupReply(B.book, 'Jack', q.id, { file:'pk9.wav', dur:2, made:new Date().toISOString() }); })()""")
    await pg.evaluate("Booth._test.applyPickups(true)"); await pg.wait_for_timeout(800)
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='pickups'; Booth._test.act('tools')"); await pg.wait_for_timeout(400)
    pt = await pg.evaluate("(document.querySelector('.bd-toolbody')||{}).innerText||''")
    print("pickups tab:", "✓ Done (1)" in pt, "| waiting shown:", "1 waiting" in pt)
    check("✓ Done (1)" in pt and "1 waiting" in pt, "a pickup that's in files away into ✓ Done; the waiting one stays out")
    await pg.evaluate("Booth._test.pkClearAll('Jack','done')"); await pg.wait_for_timeout(500)
    await pg.evaluate("Booth._test.pkClearAll('Jack','waiting')"); await pg.wait_for_timeout(500)
    st = await pg.evaluate("Booth._test.pkMine().map(q=>q.status)"); print("statuses after clearing:", st)
    check("open" not in st and "in" not in st and "cleared" in st, "Clear the done ones and Cancel everything still waiting empty the list")
    # 6. Clear all flags: the flags go, ✂ marks and slots stay, and ⌘Z brings them back
    await pg.evaluate("""(()=>{ const M=Booth.state.audio.markers; M.push({id:'f1',t:3,w:0,ctx:'',note:''},{id:'f2',t:5,w:0,ctx:'',note:'Flub'},{id:'c1',t:6,w:0,ctx:'',note:'✂',cut:true,done:true}); })()""")
    await pg.evaluate("Booth._test.clearFlags()"); await pg.wait_for_timeout(300)
    mk = await pg.evaluate("Booth.state.audio.markers.map(m=>m.id)"); print("markers after Clear all flags:", mk)
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(300)
    mk2 = await pg.evaluate("Booth.state.audio.markers.map(m=>m.id)")
    check("f1" not in mk and "f2" not in mk and "c1" in mk and "f1" in mk2, "Clear all flags clears the flags, keeps ✂ marks, and ⌘Z brings them back")
    # 7. ✂ marks first: one take per part (paragraph or quote), back to back included; word timing only combines, with proof
    al = await pg.evaluate("""(()=>{ const A=Booth._test.allocate;
      const runs=[{from:1,to:30,units:3,parts:[1,11,21],words:30},{from:40,to:44,units:1,parts:[40],words:5},{from:50,to:59,units:2,parts:[50,55],words:10}];
      const f=ps=>{ const r=A(runs, ps, null); return [1,40,50].map(k=>(r.take.get(k)||[])); }, P=(dur,o)=>Object.assign({dur},o||{});
      return {
        none:  f([P(4),P(4),P(4),P(2),P(2),P(2)]),                                                    // no word timing at all
        gaps:  f([P(4,{hw:[1,10]}),P(4),P(4,{hw:[21,30]}),P(2,{hw:[40,44]}),P(2,{hw:[50,54]}),P(2)]),   // the second quote heard nothing
        lag:   f([P(4),P(4),P(4),P(2),P(2,{hw:[50,54]}),P(2,{hw:[50,54]})]),                          // the second quote heard as the first
        one:   f([P(12,{hw:[1,30]}),P(2),P(2),P(2)]),                                                 // the passage read as one take
        short: f([P(2,{hw:[1,30]}),P(4),P(4),P(2),P(2),P(2)]),                                        // timing claims it all, but the take's too short
        late:  f([P(12,{hw:[8,30]}),P(4),P(4),P(2),P(2),P(2)]),                                       // heard from partway in: not proof
        other: f([P(12,{hw:[1,44]}),P(4),P(4),P(2),P(2),P(2)]) };                                     // runs into the next line: not proof
    })()""")
    print("allocation:", al)
    three = [[0,1,2],[3],[4,5]]
    check(al["none"] == three and al["gaps"] == three and al["lag"] == three, "one take per part: back-to-back quotes both go in, with word timing missing or lagging")
    check(al["one"] == [[0],[1],[2,3]], "a passage proven read as one take fills its line, and the lines after land right")
    check(al["short"] == three and al["late"] == three and al["other"] == three, "without proof (too short, heard from partway, runs into another line) a take is one part")
    # 8. the wrong line placed here: Put here instead swaps in the right one, and the one that was here comes out
    ph = await pg.evaluate("""(()=>{ const R=Booth._test.theirRuns(), A=Booth.state.audio, clip=x=>A.tracks.flatMap(t=>t.clips).find(c=>c.line&&c.line.from===x.from);
      Booth.state.playhead=130; Booth._test.placeHere(R[10]); const c=clip(R[10]), at=c.at; Booth._test.putHere(c, R[4].from);
      const n=clip(R[4]); return [at, n ? n.at : null, !!clip(R[10])]; })()""")
    print("put here instead (was at, line 5 now at, line 11 still in):", ph)
    check(ph[1] is not None and abs(ph[1] - ph[0]) < 0.01 and not ph[2], "Put here instead: the right line goes where the wrong one sat, and the wrong one comes out")
    # 10. ⤵ Skip this spot: an accidental C put line 2 at 25 s, so lines 3–9 sit one spot early (30…90; 100 never kept)
    sk = await pg.evaluate("""(()=>{ const R=Booth._test.theirRuns(), mine=()=>Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.r==='Jack'&&!(c.pk||/^pk-/.test(c.file)));
      mine().forEach(c=>{ Booth.state.audio.tracks.forEach(t=>{ const i=t.clips.indexOf(c); if (i>=0) t.clips.splice(i,1); }); });
      Booth.state.playhead=225; Booth._test.placeHere(R[1]); for (let k=2;k<=8;k++) { Booth.state.playhead=230+10*(k-2); Booth._test.placeHere(R[k]); }
      const at=()=>mine().sort((a,b)=>a.at-b.at).map(c=>[+c.at.toFixed(1), R.findIndex(x=>x.from===c.line.from)+1]);
      const before=at(), c25=mine().find(c=>Math.abs(c.at-225)<0.01); Booth._test.skipSpot(c25); const end=at(); Booth._test.undo(); window._afterUndo=at();
      const c25b=mine().find(c=>Math.abs(c.at-225)<0.01), c60=mine().find(c=>Math.abs(c.at-260)<0.01); Booth._test.skipSpot(c25b, c60); return [before, end, at()]; })()""")
    print("before:", sk[0]); print("to the end:", sk[1]); print("after undo:", await pg.evaluate("window._afterUndo")); print("up to 260 s:", sk[2])
    check([l for _, l in sk[1]] == [2,3,4,5,6,7] and len(sk[1]) == 6, "Skip this spot, to the end: the accidental spot is cleared, each line moves down one spot, the last one comes out")
    check([l for _, l in sk[2]] == [2,3,4,5,7,8], "Skip this spot, up to a clip: only up to that clip; the lines after it stay where they were")
    # 9. dropping a cast member's file over their Lamp Room send asks first (and says no: nothing changes)
    before = await pg.evaluate("JSON.stringify(Booth._test.duetData().Jack.pieces.length)")
    await pg.evaluate("(async()=>{ const R=48000, x=new Float32Array(R*3); for(let i=R;i<2*R;i++) x[i]=0.3*Math.sin(i/9); await Booth._test.castDrop('Jack', new File([LRBench.wav({ch:[x],rate:R,bits:16})], 'x.wav', {type:'audio/wav'}), false); })()"); await pg.wait_for_timeout(800)
    after = await pg.evaluate("JSON.stringify(Booth._test.duetData().Jack.pieces.length)")
    print("asked:", [m[:60] for m in DLG if "anyway" in m], "| pieces before/after:", before, after)
    check(any("Use the file anyway" in m for m in DLG) and before == after, "a cast member's file over their send asks first, and No leaves their send in place")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
