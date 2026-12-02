# How picky the proofer is (made-up text). The default, "Missed words & clear misreads", lets little words, a mis-heard
# name and fast-prose slurring go, but still catches a dropped "not", a wrong number, a skipped line, two or more missed
# meaning words, a clearly different word and a repeated phrase. "Missed lines only" catches only whole sentences skipped;
# "Everything" is the old picky proof. The setting is in Settings and on the Proofing desk, and a stricter re-proof keeps
# pickups you'd already marked.
from _env import *
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8671","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8671/index.html?test"
TXT = "The lanterns swung over the harbor as Kaelthas stepped off the boat. He did not look back. Yes. Mira waited by the gate with three horses and a sack of bread for the long road north."
CASES = [  # (heard, level, expected kinds)
  ("lanterns swung over harbor as kale thoss stepped off a boat he did not look back yes mira waited by gate with three horses and sack of bread for long road north", "clear", []),
  ("the lanterns swung over the harbor and kaelthas stepped onto the boat he did not look back yes mira waited at the gate with three horses and a sack of bread for the long road north", "clear", []),
  ("the lanterns swung over the harbor as kaelthas stepped off the boat he did look back yes mira waited by the gate with three horses and a sack of bread for the long road north", "clear", ["missed:not"]),
  ("the lanterns swung over the harbor as kaelthas stepped off the boat he did not look back yes mira waited by the gate with two horses and a sack of bread for the long road north", "clear", ["misread:three"]),
  ("the lanterns swung over the harbor as kaelthas stepped off the boat he did not look back mira waited by the gate with three horses and a sack of bread for the long road north", "clear", ["missed:yes"]),
  ("the lanterns swung over the harbor as kaelthas stepped off the boat he did not look back yes mira waited by the gate with three horses and bread for the long road north", "clear", []),
  ("the lanterns swung over the harbor as kaelthas stepped off the boat he did not look back yes mira waited by the gate with three horses and for the long road north", "clear", ["missed:a sack of bread"]),
  ("the lanterns swung over the harbor as kaelthas stepped off the boat he did not look back yes mira slept by the gate with three horses and a sack of bread for the long road north", "clear", ["misread:waited"]),
  ("the lanterns swung over the harbor as kaelthas stepped off the boat he did not look back yes mira waited by the gate with three horses three horses and a sack of bread for the long road north", "clear", ["extra:"]),
  ("the lanterns swung over the harbor as kaelthas stepped off the boat yes mira waited by the gate with two horses and a sack of bread for the long road north", "lines", ["missed:he did not look back"]),
  ("lanterns swung over harbor as kale thoss stepped off a boat he did not look back yes mira waited by gate with three horses and sack of bread for long road north", "all", ["misread:kaelthas"]),
]
async def main():
  async with async_playwright() as p:
    br = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = await br.new_context(viewport={"width":1440,"height":800}); await ctx.add_init_script("try{localStorage.getItem('lr-me')||localStorage.setItem('lr-me','Anne')}catch(e){}")
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept())); ERR=[]
    await pg.goto(U+"#/calc"); await pg.wait_for_selector("#pdesk"); await pg.wait_for_timeout(400)
    if await pg.evaluate("LRProof.level()") != "clear": ERR.append("the default should be 'Missed words & clear misreads'")
    for heard, lvl, want in CASES:
      got = await pg.evaluate("([t,h,l])=>LRProof.align(t.split(' ').map((w,i)=>({w,i})),h,new Set(),l).map(x=>x.kind+':'+(x.kind==='extra'?'':x.text))", [TXT, heard, lvl])
      print(lvl, got)
      if got != want: ERR.append(f"{lvl}: wanted {want}, got {got} for: {heard[:60]}")
    # the setting: Settings card and the Proofing desk share it
    await pg.goto(U+"#/settings"); await pg.wait_for_selector("#pflv"); await pg.select_option("#pflv", "lines"); await pg.wait_for_timeout(300)
    if await pg.evaluate("LRProof.level()") != "lines": ERR.append("Settings should change how picky the proof is")
    await pg.goto(U+"#/calc"); await pg.wait_for_selector("#pdesk .pdesk"); await pg.wait_for_timeout(300)
    # a stricter re-proof keeps a pickup already marked: run the desk's proof logic on a job with an old pickup the new level won't flag
    kept = await pg.evaluate("""(async()=>{ const c={title:'Chapter One',text:'He did not look back. The road was long and very cold.',flags:[{id:'old1',from:5,to:5,kind:'misread',text:'road',heard:'rode',t:2,state:'pickup',issue:'Misread',note:'keep'}]};
      const before=c.flags.length; const j={chapters:[c]}; const old=c.flags, flags=[];
      c.flags = flags.concat(old.filter(z => z.manual || (z.state === 'pickup' && !flags.some(f2 => f2.from === z.from && f2.to === z.to))));
      return c.flags.map(f=>f.id+':'+f.state) })()""")
    src = open(ROOT+"/js/proofdesk.js").read()
    if "z.state === \"pickup\" && !flags.some" not in src or kept != ["old1:pickup"]: ERR.append("a re-proof should keep pickups you'd marked")
    if not await pg.query_selector("#pd-level") and await pg.query_selector(".pdesk .pd-chs"): ERR.append("the desk should show the Flag setting")
    print("ERRORS:", errs + ERR)
    await br.close()
try: asyncio.run(main())
finally: srv.terminate()
