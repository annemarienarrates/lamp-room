# The ✂ rule on its own (LRCuts.assign, made-up marks and timing). Pieces go to lines in order; timing only leans.
# A line marked in the middle is kept whole; a retake
# (re-reading the same words) uses the last take; a short line with no timing takes the free piece between its
# neighbours; two untimed lines sharing one piece are split at its pauses; timing that leaks past a mark into the
# next piece doesn't steal that piece; a piece of silence nobody needs is left out.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8680","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8680/index.html?test"
JS = """(()=>{ const P=(lo,hi)=>({lo,hi,a:lo+0.1,b:hi-0.1});
  // lines: L0 words 0-9, L1 20-21 (short, untimed), L2 30-45, L3 50-51 and L4 55-58 (both untimed), L5 60-70
  const runs=[{from:0,to:9},{from:20,to:21},{from:30,to:45},{from:50,to:51},{from:55,to:58},{from:60,to:70}];
  const pieces=[P(0,3),P(3,6),P(6,8),P(8,11),P(11,13),P(13,16),P(16,24)];   // no mark between L3 and L4: one piece too few
  const A=[[0.5,1],[2,4],          // L0 first half
           [3.5,6],[4.2,8],[6.1,9], // L0 second half (a mark inside L0) and a late word leaking past the mark at 6
           [8.5,31],[9.2,34],       // L2 flub
           [11.2,30],[12,38],[12.5,44], // L2 retake (re-reads from the start)
           // 13-16: L3 and L4, untimed, in one piece
           [16.5,61],[18,66],[20.5,70]]; // L5, and a late word in the last piece
  const split=(p,n)=>{ const w=(p.hi-p.lo)/n; return Array.from({length:n},(_,k)=>({lo:p.lo+k*w,hi:p.lo+(k+1)*w,a:p.lo+k*w+0.1,b:p.lo+(k+1)*w-0.1})); };
  return LRCuts.assign(pieces,runs,A,split).map(o=>o?[o.how,o.lo,o.hi]:null); })()"""
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    pg = await (await br.new_context()).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); ERR=[]
    await pg.goto(U+"#/library"); await pg.wait_for_function("!!window.LRCuts")
    got = await pg.evaluate(JS)
    for i, g in enumerate(got): print("line", i, g)
    want = [["whole",0,6],["piece",6,8],["retake",11,13],["split",13,14.5],["split",14.5,16],None]
    if got[0] != want[0]: ERR.append("a line marked in the middle should be kept whole")
    if got[1] != want[1]: ERR.append("a short untimed line should take the free piece between its neighbours")
    if got[2] != want[2]: ERR.append("a retake should use the last take")
    if got[3] != want[3] or got[4] != want[4]: ERR.append("two untimed lines in one piece should be split at its pauses")
    if got[5] != ["piece",16,24]: ERR.append("the last line should be its own piece (16–24)")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
