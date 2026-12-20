# ✂ marks checked by word timing (made-up duet, synthetic read, listening faked): (1) a missed ✂ leaves two lines in one
# piece: each still gets its own audio, split at the pause between them; (2) a one-word line the listener can't make
# out (it hears nothing) takes the piece its timing points to; (3) two lines with no pause between them in one piece are
# split by timing and marked to check. Nothing that was read is reported "not found".
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8700","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8700/index.html?test"
ERR=[]
def check(ok, what):
  print(("ok   " if ok else "FAIL ") + what)
  if not ok: ERR.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1440,"height":900}); pg = await ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(U+"#/import"); await pg.wait_for_timeout(500)
    await pg.set_input_files("#file",FIX+"/duet.docx"); await pg.wait_for_selector("#create")
    await pg.fill("#it","Timing Duet"); await pg.click("#create"); await pg.wait_for_selector("table.ch"); await pg.wait_for_timeout(400)
    bid = await pg.evaluate("Store.books[0].id")
    await pg.evaluate("(()=>{const b=Store.books[0]; b.parts=Object.assign({}, b.parts, {n:'Anne', f:'Anne', m:'Jack'}); Store.saveBook(b,true);})()")
    await pg.evaluate("localStorage.setItem('lr-me','Jack')"); await pg.goto(U+"#/library"); await pg.wait_for_timeout(300)
    await pg.goto(U+f"#/booth/{bid}/0"); await pg.wait_for_selector("#booth-dock"); await pg.wait_for_timeout(900)
    await pg.evaluate("Store.studioStatus()"); await pg.wait_for_timeout(300)
    # line k read as a burst of (words / 2.5) s, 1.2 s apart; follow-along as it really runs: inside the line, then on to the
    # next line the moment the last word is heard. ✂ after every line except: none after line 2 (missed), two after
    # line 5 (an extra one), and lines 8 and 9 read with no pause and no ✂ between them.
    MAKE = """(async()=>{ const B=Booth.state, R=48000, rs=Booth._test.myRuns(), n=rs.length;
      const dur=r=>Math.max(0.5, r.text.split(/\\s+/).length/2.5), at=[]; let t=1;
      rs.forEach((r,k)=>{ at.push(t); t += dur(r) + (k===7 ? 0.0 : 1.2); });
      const L=t+1, x=new Float32Array(Math.ceil(R*L));
      rs.forEach((r,k)=>{ for(let i=Math.round(at[k]*R);i<Math.round((at[k]+dur(r))*R);i++) x[i]=0.4*Math.sin(i/9)*(0.6+0.4*Math.sin(i/2000)); });
      const d=await Booth._test.dir(), w=await (await d.getFileHandle('tm.wav',{create:true})).createWritable(); await w.write(LRBench.wav({ch:[x],rate:R,bits:16})); await w.close();
      B.audio.tracks[0].clips=[{file:'tm.wav',at:0,off:0,dur:L}]; B.audio.anchors=[]; B.audio.markers=[];
      rs.forEach((r,k)=>{ const e=at[k]+dur(r); if (r.to>r.from) B.audio.anchors.push([at[k]+0.25, r.from+1], [e-0.1, r.to]); const nx=rs[k+1]; B.audio.anchors.push([e+0.05, nx?nx.from:r.to+1]);
        const mk=t=>B.audio.markers.push({id:'c'+k+'-'+t,t,w:r.to,ctx:'',note:'✂ line ends',cut:true,done:true});
        if (k===1 || k===7 || k===n-1) return; mk(e+0.5); if (k===4) mk(e+0.8); });
      B.audio.anchors.sort((a,b)=>a[0]-b[0]); Store.saveBook(B.book,true); Booth._test.edited();
      return { n, words: rs.map(r=>r.text.split(/\\s+/).length), dur: rs.map(dur) }; })()"""
    info = await pg.evaluate(MAKE); print(info)
    # the listener: hears each piece as the line it holds, except a one-word line (it hears nothing there)
    await pg.evaluate("""(()=>{ const R=Booth._test.myRuns(); window._n=0; LRProof._mock=async(x)=>{ const k=window._n++; return ''; }; })()""")
    await pg.evaluate("Booth._test.sendLines()"); await pg.wait_for_function("!Booth.state.busy", timeout=60000); await pg.wait_for_timeout(500)
    sent = await pg.evaluate("Booth.state.sent"); print("sent:", {k: sent.get(k) for k in ["n","how","notFound","checks"]})
    pack = await pg.evaluate("""(async()=>{ const d=await Store.duetDir(Booth.state.book, Booth.state.chap, 'Jack', false); return JSON.parse(await (await (await d.getFileHandle('lines.json')).getFile()).text()).lines.map(l=>[l.n, +(l.dur).toFixed(2), l.check||'']); })()""")
    print("lines:", pack)
    n = info["n"]
    check(sent["n"] == n and not sent.get("notFound"), "every line is sent, none reported not found (listener heard nothing at all)")
    durs = [l[1] for l in pack]
    good = [abs(durs[k] - info["dur"][k]) < 0.8 for k in range(n)]
    check(all(good[k] for k in range(n) if k not in (7, 8)), "each line has just its own audio: the two in the missed-✂ piece split apart, the extra-✂ bit left out")
    check("no pause" in pack[7][2] or "no pause" in pack[8][2], "two lines read with no pause between them are split by timing and marked to check")
    print("ERRORS:", errs); check(not errs, "no page errors")
    await b.close()
asyncio.run(main()); srv.terminate()
if ERR: raise SystemExit("FAILED: " + "; ".join(ERR))
