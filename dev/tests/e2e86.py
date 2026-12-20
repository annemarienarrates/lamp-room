# Proofing reads numbers either way: "19th" in the text is "nineteenth" heard, and the other way round. (The whole-chapter
# proof that used to sit in the export dialog is gone: proofing lives in the Proofing desk and live while recording.)
from _env import *
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,"-m","http.server","8686","-d",ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U="http://localhost:8686/index.html?test"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    pg = await (await b.new_context()).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U+"#/library"); await pg.wait_for_timeout(800)
    r = await pg.evaluate("""[LRProof.matches([{w:'the',i:0},{w:'19th',i:1},{w:'floor',i:2}], LRProof.split('the nineteenth floor')).length,
                             LRProof.matches([{w:'the',i:0},{w:'nineteenth',i:1},{w:'floor',i:2}], LRProof.split('the 19th floor')).length]""")
    print("matched:", r); print("ERRORS:", errs)
    await b.close()
    if r != [3, 3] or errs: raise SystemExit("FAILED: numbers either way")
asyncio.run(main()); srv.terminate()
