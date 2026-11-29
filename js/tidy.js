/* The Lamp Room — tidying the Studio folder: audio nothing uses any more.
   A file in a chapter's audio folder is in use if its name appears anywhere in the book as everyone's copies of it
   stand (each person's timeline, kept takes, the undo of a pickup, finished audio, collaborators' lines…). Anything
   else (takes undone or deleted, clone lines you took out, old cuts) is listed with its size, and moved to the
   Studio's Tidied folder only when you say so; emptying Tidied, separately, is what deletes for good.
   A chapter folder whose chapter is gone from the book is listed whole. Files touched in the last hour are left alone. */
(function () {
  "use strict";
  const TIDY = "Tidied"; let FRESH = 3600e3;
  const isAudio = n => /\.(wav|mp3|m4a|aac|flac|aif|aiff|ogg)$/i.test(n), isPeaks = n => /\.peaks\d*$/i.test(n);
  const baseOf = n => n.replace(/\.peaks\d*$/i, ".wav");
  async function bookDirs(book) {
    try { const b = await Store.studio.getDirectoryHandle(book.folder); return await b.getDirectoryHandle("audio"); } catch (e) { return null; }
  }
  // { items: [{ book, chapId, title, file, size, mtime, gone }], bytes }
  async function scan(books, onP) {
    const items = []; let k = 0;
    for (const book of books) {
      onP && onP(++k, books.length, book.title);
      const audio = await bookDirs(book); if (!audio) continue;
      const refs = JSON.stringify(book), byId = new Map((book.chapters || []).map(c => [c.id, c]));
      for await (const [cid, cd] of audio.entries()) {
        if (cd.kind !== "directory") continue;
        const chap = byId.get(cid), gone = !chap;
        for await (const [n, h] of cd.entries()) {
          if (h.kind !== "file" || !(isAudio(n) || isPeaks(n))) continue;
          const used = !gone && (refs.includes('"' + (isPeaks(n) ? baseOf(n) : n) + '"') || (isPeaks(n) && refs.includes('"' + n.replace(/\.peaks\d*$/i, "") + '"')));
          if (used) continue;
          let f; try { f = await h.getFile(); } catch (e) { continue; }
          if (Date.now() - f.lastModified < FRESH) continue;
          items.push({ book, chapId: cid, title: chap ? chap.title : "(a chapter no longer in the book)", file: n, size: f.size, mtime: f.lastModified, gone, peaks: isPeaks(n), extra: [] });
        }
      }
    }
    // a waveform cache travels with its recording
    const out = items.filter(x => !x.peaks);
    for (const p of items.filter(x => x.peaks)) { const w = out.find(x => x.book === p.book && x.chapId === p.chapId && baseOf(p.file) === x.file); if (w) { w.extra.push(p.file); w.size += p.size; } else out.push(p); }
    return { items: out, bytes: out.reduce((a, x) => a + x.size, 0) };
  }
  async function tidiedDir(create) { return Store.studio.getDirectoryHandle(TIDY, { create }); }
  // move into Tidied/<date>/<book folder>/<chapter id>/
  async function moveOut(items, onP) {
    const day = new Date().toISOString().slice(0, 10), root = await (await tidiedDir(true)).getDirectoryHandle(day, { create: true });
    let moved = 0;
    for (const it of items) {
      try {
        const src = await (await bookDirs(it.book)).getDirectoryHandle(it.chapId);
        const to = await (await root.getDirectoryHandle(it.book.folder, { create: true })).getDirectoryHandle(it.chapId, { create: true });
        for (const name of [it.file].concat(it.extra || [])) {
          const h = await src.getFileHandle(name); let done = false;
          if (h.move) { try { await h.move(to); done = true; } catch (e) {} }
          if (!done) { const f = await h.getFile(), w = await (await to.getFileHandle(name, { create: true })).createWritable(); await w.write(f); await w.close(); await src.removeEntry(name); }
        }
        moved++; onP && onP(moved, items.length);
      } catch (e) {}
    }
    // a chapter folder left empty (its chapter gone) goes too
    for (const it of items.filter(x => x.gone)) { try { await (await bookDirs(it.book)).removeEntry(it.chapId); } catch (e) {} }
    return moved;
  }
  async function tidiedSize() {
    let bytes = 0, files = 0;
    const walk = async d => { for await (const [, h] of d.entries()) { if (h.kind === "directory") await walk(h); else { try { bytes += (await h.getFile()).size; files++; } catch (e) {} } } };
    try { await walk(await tidiedDir(false)); } catch (e) {}
    return { bytes, files };
  }
  async function emptyTidied() { try { await Store.studio.removeEntry(TIDY, { recursive: true }); return true; } catch (e) { return false; } }
  const mb = b => b >= 1e9 ? (b / 1e9).toFixed(2) + " GB" : b >= 1e6 ? (b / 1e6).toFixed(b >= 1e8 ? 0 : 1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB";
  window.LRTidy = { set fresh(ms) { FRESH = ms; }, scan, moveOut, tidiedSize, emptyTidied, mb, TIDY };
})();
