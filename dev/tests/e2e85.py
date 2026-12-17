# Splice check (made-up duet): each co-narrator line in the chapter is checked without listening: missing, a sliver
# (far too short for its words), too long (swallowed its neighbour), mostly quiet, on top of another line, out of order,
# or outside the narration either side of it. The Collaborate tab shows the count and each one with ▶ Hear; the
# export dialog and the Lead's end-of-chapter card carry the summary. Also: the stats bar's Today numbers are this
# title only (another book's session today doesn't count), and Book FH / My FH use finished words per hour.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8685","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8685/index.html?test"
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: raise AssertionError(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox","--autoplay-policy=no-user-gesture-required"])
    pg = await (await b.new_context(viewport={"width":1440,"height":900})).new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Check Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Wren', f:'Wren', m:'Tobin'}); Store.settings.narrators=[{name:'Wren',pace:4035},{name:'Tobin',pace:2000}]; Store.settings.wpfh=9000; Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Wren')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    # a session today on ANOTHER title, and one on this title
    await pg.evaluate(f"""(async()=>{{ const d=Prep.ymd(new Date()); await Store.saveSession('Wren', {{id:'s-other', person:'Wren', date:d, start:new Date().toISOString(), end:new Date().toISOString(), titleId:'some-other-book', title:'Other', chapters:[], words:5000, boothSec:3600, recSec:0, value:50}});
      await Store.saveSession('Wren', {{id:'s-this', person:'Wren', date:d, start:new Date().toISOString(), end:new Date().toISOString(), titleId:'{bid}', title:'Check Duet', chapters:[], words:900, boothSec:600, recSec:0, value:9}}); Store._sessCache=null; }})()""")
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(1200)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    st = await pg.evaluate("(()=>{ const s=Booth._test.statsNow(); return {w:s.wordsToday, b:s.boothToday, e:s.earnedToday, wpfh:s.wpfh, fh:s.bookFH}; })()"); print("stats:", st)
    check(st["w"] == 900 and st["b"] == 600, "Today counts only this title (another book's 5,000 words today are left out)")
    total = await pg.evaluate("Booth.state.book.chapters.filter(c=>c.included).reduce((a,c)=>a+c.words,0)")
    check(abs(st["fh"] - total / st["wpfh"]) < 1e-6, "Book FH is the whole title's words over finished words an hour (%.0f)" % st["wpfh"])
    bar = await pg.evaluate("document.querySelector('#stats-bar').innerText"); check("Book FH" in bar and "My FH" in bar, "Book FH and My FH are on the bar")
    # their lines, placed in every way that can go wrong
    runs = await pg.evaluate("Booth._test.theirRuns().map(x=>({r:x.r,from:x.from,to:x.to,n:x.to-x.from+1}))"); print("runs:", [(x["from"],x["n"]) for x in runs])
    check(len(runs) >= 7, "the made-up chapter has enough co-narrator lines to test (%d)" % len(runs))
    await pg.evaluate("""(async()=>{ const B=Booth.state, R=48000, d=await Booth._test.dir();
      const mk=async(nm,secs,loud)=>{ const x=new Float32Array(Math.round(R*secs)); if(loud) for(let i=0;i<x.length;i++) x[i]=0.3*Math.sin(i/9); const w=await (await d.getFileHandle(nm,{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close(); };
      await mk('voice.wav',120,true); await mk('quiet.wav',30,false);
      while (B.audio.tracks.length<2) Booth._test.addTrack(true);
      const rs=Booth._test.theirRuns(), L=(x,at,dur,file)=>({file:file||'voice.wav',at,off:0,dur,line:{r:x.r,from:x.from}}), sec=x=>0.5+0.4*(x.to-x.from+1);
      const T=B.audio.tracks[1]; T.clips=[]; B.audio.anchors=[];
      T.clips.push(L(rs[0], 10, sec(rs[0])));                                  // fine
      T.clips.push(L(rs[1], 20, 0.4));                                         // sliver (if 3+ words)
      T.clips.push(L(rs[2], 30, 3+1.2*(rs[2].to-rs[2].from+1)+5));               // too long
      T.clips.push(L(rs[3], 60, sec(rs[3]), 'quiet.wav'));                     // mostly quiet
      T.clips.push(L(rs[4], 70, sec(rs[4])));                                  // fine…
      T.clips.push(L(rs[5], 70.5, sec(rs[5])));                                // …but this one sits on top of it
      T.clips.push(L(rs[6], 5, sec(rs[6])));                                   // out of order (before line 1)
      T.clips.push(L(rs[7], 90, 0.4));                                         // a sliver: 0.4 s for a six-word line
      const n9=rs[9].to-rs[9].from+1; T.clips.push(L(rs[9], 100, 0.3+0.2*n9), L(rs[9], 100.3+0.2*n9, 0.3+0.2*n9));   // one line in two pieces: fine
      // line 1's narration: the word before it is timed AFTER the clip → it sits before the words that lead into it
      B.audio.anchors=[[14, rs[0].from-1]];
      B.audio.duet={}; Booth._test.edited(); })()""")
    sc = await pg.evaluate("(()=>{ const s=Booth._test.spliceCheck(); return {ok:s.ok, missing:s.missing, w:s.warns.map(w=>[w.i, w.why.join(' | ')])}; })()")
    print("check (before loudness):", json.dumps(sc, indent=0)[:900])
    why = {i: t for i, t in sc["w"]}
    check(runs[7]["n"] >= 3 and "sliver" in why.get(7, ""), "a sliver is caught")
    check("too long" in why.get(2, ""), "a line that swallowed its neighbour is caught")
    check("on top of another line" in why.get(5, "") and "on top of another line" in why.get(4, ""), "two lines on top of each other are caught")
    check("out of order" in why.get(6, "") or "out of order" in why.get(0, ""), "a line out of order is caught")
    check(9 not in why and runs[9]["n"] >= 3, "a line spliced in two pieces is judged as one line, not two slivers")
    check(sc["missing"] == len(runs) - 9, "lines not placed and not arrived are counted (%d)" % sc["missing"])
    # the Collaborate tab: count, the list, loudness filled in the background
    await pg.evaluate("Booth.state.side=null; Booth.state.tab='duet'; Booth._test.act('tools')"); await pg.wait_for_timeout(2500)
    sc2 = await pg.evaluate("(()=>{ const s=Booth._test.spliceCheck(); return {q:s.quietDone, w:s.warns.map(w=>[w.i, w.why.join(' | ')])}; })()")
    check(sc2["q"] and "mostly quiet" in dict(sc2["w"]).get(3, ""), "a mostly quiet line is caught once loudness is checked")
    folded = await pg.evaluate("!(document.querySelector('.splice-check details')||{}).open")
    check(folded, "the splice check list is folded under its summary")
    await pg.evaluate("document.querySelector('.splice-check details').open = true"); await pg.wait_for_timeout(200)
    panel = await pg.evaluate("(document.querySelector('.splice-check')||{}).innerText||''"); print("panel:", panel.replace(chr(10)," | ")[:300])
    check("Splices:" in panel and "⚠" in panel and "Hear" in panel, "Collaborate shows the splice check with ▶ Hear on each one")
    # ▶ Hear plays from just before the line
    await pg.evaluate("document.querySelector('.splice-check [data-p^=\"sphear:\"]').click()"); await pg.wait_for_timeout(400)
    ph = await pg.evaluate("[Booth.state.playhead, Booth.state.player.playing]"); print("hear:", ph)
    check(ph[1], "▶ Hear starts playback")
    await pg.evaluate("Booth.state.player.playing && Booth._test.togglePlay && Booth._test.togglePlay()")
    # the export dialog carries the summary
    await pg.evaluate("Booth.state.exp={fmt:'wav',dest:'folder'}; Booth._test.exportDialog()"); await pg.wait_for_selector(".overlay #xgo", timeout=5000)
    xd = await pg.evaluate("document.querySelector('.overlay .card').innerText"); check("Splices:" in xd and "Collaborate" in xd, "the export dialog shows the splice summary")
    await pg.evaluate("document.querySelectorAll('.overlay').forEach(o=>o.remove())")
    # all clean
    await pg.evaluate("""(()=>{ const B=Booth.state, rs=Booth._test.theirRuns(); B.audio.anchors=[]; B.audio.tracks[1].clips=rs.map((x,k)=>({file:'voice.wav',at:2+k*8,off:0,dur:0.5+0.4*(x.to-x.from+1),line:{r:x.r,from:x.from}})); Booth._test.edited(); })()""")
    await pg.evaluate("Booth._test.renderSide()"); await pg.wait_for_timeout(1500)
    sc3 = await pg.evaluate("(()=>{ const s=Booth._test.spliceCheck(); return [s.ok, s.warns.length, s.missing, s.total]; })()"); print("clean:", sc3)
    check(sc3[0] == sc3[3] and sc3[1] == 0 and sc3[2] == 0, "a clean chapter: every line ✓")
    print("ERRORS:", errs); await b.close()
asyncio.run(main()); srv.terminate()
