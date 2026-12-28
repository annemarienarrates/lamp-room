# In order, with pins (made-up duet, synthetic reads): Jack sends his lines cut at ✂ marks, with line 1 not read (Anne has
# it as a pickup) and a flub left in before line 5. On Anne's side the pickup line takes none of his takes, so line 2 gets
# take 1; the flub shifts the lines after it, and the row after shows "may be" line 5 (his word timing). "This take is…"
# pins line 5's real take and the rest follow on; "Which line is this?" (listening faked) offers the lines it could be. 📍 places
# a take at the playhead with nothing else moving; ✂ by hand (from the line's pop-up) cuts where you click, and "Keep the
# part after instead" flips which half the line keeps. While Anne records: M with his
# line due marks it missing (left empty, a pickup, a slot), and ⌘Z right after his line drops in takes only that line out.
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8701","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8701/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"])
    ctx = await b.new_context(permissions=["microphone"], viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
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
    hw = await pg.evaluate("(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); const p=JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()), R=Booth._test.myRuns(); return p.pieces.map(q=>{ const x=R.find(z=>z.from===q.heard); return !!(q.hw && x && q.hw[0]>=x.from && q.hw[1]<=x.to); }); })()")
    check(all(hw), "each take also carries the first and last word heard in it, inside its line")
    # Anne: line 1 already has a pickup (dropped where nothing of his was)
    await pg.evaluate("localStorage.setItem('lr-me','Anne')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1500)
    await pg.evaluate("""(()=>{ const B=Booth.state, R=Booth._test.theirRuns(); Booth._test.addTrack(true); const t=B.audio.tracks[B.audio.tracks.length-1]; t.clips.push({file:'pk-test.wav',at:30,off:0,dur:2,line:{r:'Jack',from:R[0].from}}); Booth._test.duetData().Jack && delete Booth._test.duetData().Jack; })()""")
    await pg.evaluate("Booth._test.bringLines(null,true)"); await pg.wait_for_timeout(1500)
    L = """(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; return { p: R.map(x=>{ const l=d.lines.find(z=>z.from===x.from); return l ? l.pieces[0] : null; }), may: R.map(x=>{ const t=Booth._test.takeInfo(x, d.lines.find(z=>z.from===x.from)); return t.other ? R.indexOf(t.other)+1 : 0; }), held: d.held||0, left: d.left||null, missing: (d.missing||[]).length }; })()"""
    d = await pg.evaluate(L); print("in order:", d)
    check(d["p"][0] is None and d["p"][1] == 1 and d["held"] == 1 and d["missing"] == 0, "the pickup line takes none of his takes: line 2 gets take 1, and line 1 isn't missing")
    check(d["p"][4] == 4 and d["p"][5] == 5 and d["may"][5] == 5, "the flub goes to line 5 and shifts the rest; line 6's take shows “may be” line 5")
    # This take is…: line 5's real take (5) is line 5
    await pg.evaluate("Booth._test.orderPin('Jack', Booth._test.theirRuns()[4].from, 4)"); await pg.wait_for_timeout(800)
    d = await pg.evaluate(L); print("pinned:", d)
    check(d["p"][4] == 5 and d["p"][5] == 6 and d["p"][n-1] == n and d["left"] == [4] and not any(d["may"]), "the pin puts take 5 on line 5, the rest follow on, and the flub (take 4) is left unused")
    # Which line is this? from scratch: listening (faked) hears line 5 in line 6's take, and pins it
    await pg.evaluate("Booth._test.orderClear('Jack')"); await pg.wait_for_timeout(800)
    await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(); LRProof._mock = async()=>R[4].text; })()")
    await pg.evaluate("Booth._test.whichLine('Jack', Booth._test.theirRuns()[5].from)"); await pg.wait_for_timeout(1200)
    w = await pg.evaluate("(()=>{ const w=Booth.state.which, R=Booth._test.theirRuns(); return w ? [w.k, w.opts.map(f=>R.findIndex(x=>x.from===f)+1)] : null; })()")
    print("Which line is this? (this test book repeats its lines, so it asks):", w)
    check(w and w[0] == 4 and w[1][0] == 5, "a take that could be several lines gets a choice, nearest first (line 5)")
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(500)
    await pg.evaluate("(()=>{ const x=Booth._test.theirRuns()[4]; document.querySelector('[data-p=\"opin:Jack:'+x.from+':4\"]').click(); })()"); await pg.wait_for_timeout(1200)
    d = await pg.evaluate(L); print("after picking line 5:", d)
    check(d["p"][4] == 5 and d["p"][5] == 6, "picking line 5 pins take 5 there, and the rest follow on")
    # 📍 at the playhead: nothing else moves
    await pg.evaluate("Booth._test.spliceAll && 0")
    before = await pg.evaluate("JSON.stringify(Booth.state.audio.tracks[0].clips)")
    await pg.evaluate("(()=>{ Booth.state.playhead = 40; Booth._test.placeHere(Booth._test.theirRuns()[2]); })()"); await pg.wait_for_timeout(300)
    pl = await pg.evaluate("(()=>{ const x=Booth._test.theirRuns()[2]; for (const t of Booth.state.audio.tracks) { const c=t.clips.find(c=>c.line&&c.line.from===x.from); if (c) return c.at; } return null; })()")
    after = await pg.evaluate("JSON.stringify(Booth.state.audio.tracks[0].clips)")
    check(pl is not None and abs(pl - 40) < 0.01 and before == after, "📍 puts line 3 at the playhead and nothing else moves")
    # ✂ by hand from the line's pop-up: the clip is marked, a click sets the cut (nothing cut yet), ✂ Cut here cuts
    np0 = await pg.evaluate("Booth._test.duetData().Jack.pieces.length")
    await pg.evaluate("(()=>{ const x=Booth._test.theirRuns()[2]; for (let ti=0; ti<Booth.state.audio.tracks.length; ti++) { const ci=Booth.state.audio.tracks[ti].clips.findIndex(c=>c.line&&c.line.from===x.from); if (ci>=0) Booth._test.selectTake(ti,ci); } })()"); await pg.wait_for_timeout(300)
    ed = await pg.evaluate("(document.querySelector('#line-ed')||{}).innerText"); print("pop-up:", ed.replace(chr(10)," | ")[:240])
    check("take " in ed and "✂ by hand" in ed and "Which line" in ed, "clicking his line opens a pop-up with its take and the fixes")
    await pg.click("#line-ed [data-le='hand']"); await pg.wait_for_timeout(300)
    on = await pg.evaluate("[!!Booth.state.cutPick, (document.querySelector('#line-ed')||{}).innerText]"); print("✂ by hand on:", on[0], "|", on[1].replace(chr(10)," | ")[:200])
    check(on[0] and "click to cut there" in on[1].lower(), "✂ by hand shows it's on and asks for the click")
    await pg.evaluate("Booth._test.cutAim(40.25)"); await pg.wait_for_timeout(1500)
    cut = await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack, l=k=>d.lines.find(z=>z.from===R[k].from); return [d.pieces.length, d.pieces[l(2).pieces[0]-1].dur, d.pieces[l(3).pieces[0]-1].dur, !!Booth.state.cutPick, (document.querySelector('#line-ed')||{}).innerText||'']; })()")
    print("after the click: pieces", np0, "→", cut[0], "| line 3's part", cut[1], "| line 4's part", cut[2])
    check(cut[0] == np0 + 1 and abs(cut[1] - 0.25) < 0.02 and abs(cut[2] - 0.75) < 0.02 and not cut[3], "the click cuts right there (no confirming): line 3 keeps the 0.25 s before it, the 0.75 s after goes to line 4")
    check("Keep the part after instead" in cut[4], "the pop-up offers the other way round")
    await pg.click("#line-ed [data-le='keep2']"); await pg.wait_for_timeout(1500)
    k2 = await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack, l=d.lines.find(z=>z.from===R[2].from); return [d.pieces[l.pieces[0]-1].dur, d.left||[]]; })()")
    print("keep the part after:", k2)
    check(abs(k2[0] - 0.75) < 0.02 and 2 in k2[1], "Keep the part after instead: line 3 takes the 0.75 s after the cut, the part before is left out")
    await pg.keyboard.press("Escape"); await pg.evaluate("Booth.state.track = 0"); await pg.wait_for_timeout(200)
    # While Anne records: M with his line due marks it missing; ⌘Z right after a drop takes only that line out
    await pg.evaluate("Booth.state.prerollSec=0; Booth._test.recordToggle()"); await pg.wait_for_function("Booth.state.rec && !Booth.state.rec.paused", timeout=15000); await pg.wait_for_timeout(800)
    await pg.evaluate("(async()=>{ const R=Booth._test.theirRuns(); Booth.state.f.pos = R[7].from - 2; await Booth._test.markKey(); })()"); await pg.wait_for_timeout(800)
    m = await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; return [d.fix && d.fix.u && d.fix.u[R[7].from], !!Booth.state.audio.markers.find(z=>z.slot&&z.slot.from===R[7].from), Booth._test.pkMine().some(q=>q.w0===R[7].from), (d.lines.find(l=>l.from===R[8].from)||{}).pieces]; })()")
    print("M with line 8 due:", m)
    check(m[0] == 0 and m[1] and m[2], "M marks line 8 missing: left empty, a slot, and a pickup")
    print("before C:", await pg.evaluate("(()=>{ const R=Booth._test.theirRuns(), d=Booth._test.duetData().Jack; return [d.lines.map(l=>R.findIndex(x=>x.from===l.from)+1), d.pieces.length, JSON.stringify(d.fix), !!Booth.state.rec, Booth.state.f.pos, R.map(x=>Booth.state.audio.tracks.some(t=>t.clips.some(c=>c.line&&c.line.from===x.from))?1:0), Booth.state.busy]; })()"))
    await pg.evaluate("Booth._test.duetClick()"); await pg.wait_for_timeout(500)
    dropped = await pg.evaluate("Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.from===Booth._test.theirRuns()[8].from).length")
    await pg.evaluate("Booth._test.undo()"); await pg.wait_for_timeout(500)
    st = await pg.evaluate("[!!Booth.state.rec, Booth.state.audio.tracks.flatMap(t=>t.clips).filter(c=>c.line&&c.line.from===Booth._test.theirRuns()[8].from).length]")
    print("dropped line 9:", dropped, "after ⌘Z (still recording, clips):", st)
    check(dropped == 1 and st[0] and st[1] == 0, "⌘Z right after a drop takes only that line out, and recording carries on")
    await pg.evaluate("Booth._test.stopRecording()"); await pg.wait_for_timeout(800)
    # ⤓ Place on a line that's in: it goes in at the playhead too (the other stays, flagged in twice)
    mv = await pg.evaluate("""(async()=>{ const R=Booth._test.theirRuns(), x=R[3], c=()=>Booth.state.audio.tracks.flatMap(t=>t.clips).filter(z=>z.line&&z.line.from===x.from);
      if (!c().length) { Booth.state.playhead = 20; Booth._test.placeHere(x); }
      const was = c()[0].at, to = was > 10 ? 2 : 40; Booth.state.playhead = to; await Booth._test.placeAt(x); return [was, to].concat(c().map(z=>+z.at.toFixed(2))); })()""")
    print("⤓ Place a line that's in (was at, playhead, now at):", mv)
    check(len(mv) == 4 and any(abs(v - mv[1]) < 1.5 for v in mv[2:]) and any(v >= mv[0] - 0.01 for v in mv[2:]), "⤓ Place on a line that's already in: it goes in at the playhead, and the other stays (nothing taken out)")
    # ✓ Good takes a line off the To look at list
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(400)
    n0 = await pg.evaluate("document.querySelectorAll('[data-fold=order] [data-p^=lok]').length")
    first = await pg.evaluate("(document.querySelector('[data-fold=order] [data-p^=lok]')||{}).dataset.p")
    if first: await pg.click(f"[data-fold=order] [data-p='{first}']"); await pg.wait_for_timeout(400)
    n1 = await pg.evaluate("document.querySelectorAll('[data-fold=order] [data-p^=lok]').length")
    still = await pg.evaluate(f"!!document.querySelector(\"[data-fold=order] [data-p='{first}']\")")
    print("To look at rows before/after ✓ Good:", n0, n1, "| the checked row still there:", still)
    check(first and not still, "✓ Good takes the line off the To look at list")
    # the rows show take numbers and the new buttons
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(500)
    rows = await pg.evaluate("[document.querySelectorAll('[data-p^=lin]').length + document.querySelectorAll('[data-p^=lhere]').length * 0 && document.querySelectorAll('[data-p^=lhere]').length, document.querySelectorAll('[data-p^=lcut]').length, document.querySelectorAll('[data-opin]').length, /take \\d/.test(document.body.innerText)]")
    print("rows:", rows)
    check(rows[0] > 0 and rows[1] > 0 and rows[2] > 0 and rows[3], "every row has 📍, ✂ by hand, This take is…, and its take number")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
