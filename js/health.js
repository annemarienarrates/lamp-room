/* How the Lamp Room is running, this session: every freeze (a stretch over 0.1 s when the page couldn't respond) with
   what was going on at the time, how long saves took and how big the files were, recordings that were slow to read
   (probably not on this computer: iCloud or Drive), playback that ran late, and memory. Nothing is sent anywhere:
   it's shown in Help, with a button that copies a report to paste to whoever is helping. */
(function () {
  const S = { since: Date.now(), freezes: [], acts: [], saves: [], slow: [], late: [], mem: [], warned: false };
  const now = () => performance.now(), cap = (a, n) => { if (a.length > n) a.splice(0, a.length - n); };
  // what was running: work long enough to matter is kept as [what, start, end], to explain the freezes around it
  function note(k, t0, t1) { if (t1 - t0 >= 15) { S.acts.push([k, t0, t1]); cap(S.acts, 400); } }
  function time(k, fn) { const t0 = now(); try { return fn(); } finally { note(k, t0, now()); } }
  async function timeAsync(k, fn) { const t0 = now(); try { return await fn(); } finally { note(k, t0, now()); } }
  function doing(t0, t1) {
    const k = new Set(S.acts.filter(a => a[1] < t1 + 5 && a[2] > t0 - 5).map(a => a[0]));
    const B = window.Booth && Booth.state;
    if (B && B.rec) k.add("recording");
    if (B && B.player && B.player.playing) k.add("playing");
    return [...k];
  }
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.duration < 100) continue;
        S.freezes.push({ at: Date.now() - Math.round(now() - e.startTime), ms: Math.round(e.duration), doing: doing(e.startTime, e.startTime + e.duration) });
        cap(S.freezes, 300);
      }
    }).observe({ entryTypes: ["longtask"] });
  } catch (e) {}
  setInterval(() => { const m = performance.memory; if (m) { S.mem.push([Date.now(), Math.round(m.usedJSHeapSize / 1e6)]); cap(S.mem, 240); } }, 60000);

  function save(ms, files) { S.saves.push({ at: Date.now(), ms: Math.round(ms), files }); cap(S.saves, 200); }
  // a recording that takes a long time to read is almost always one the computer had to fetch from the cloud
  function slowRead(name, ms) {
    S.slow.push({ at: Date.now(), name, ms: Math.round(ms) }); cap(S.slow, 100);
    if (!S.warned && ms > 1000 && window.toast) { S.warned = true; toast("A recording took " + (ms / 1000).toFixed(1) + " s to read (" + name + "). It's probably stored in iCloud or Drive rather than on this computer, which makes playback stutter. Help ▸ How it's running has the details."); }
  }
  function late(ms) { S.late.push({ at: Date.now(), ms: Math.round(ms) }); cap(S.late, 100); }

  function summary() {
    const f = S.freezes, by = {};
    for (const x of f) for (const k of (x.doing.length ? x.doing : ["nothing in particular"])) { by[k] = by[k] || { n: 0, ms: 0 }; by[k].n++; by[k].ms += x.ms; }
    const sv = S.saves, big = sv.reduce((m, s) => Math.max(m, ...s.files.map(z => z[1])), 0);
    const m = S.mem.map(z => z[1]);
    return {
      minutes: Math.round((Date.now() - S.since) / 60000), freezes: f.length, frozeMs: f.reduce((a, x) => a + x.ms, 0), longest: f.reduce((a, x) => Math.max(a, x.ms), 0),
      causes: Object.entries(by).sort((a, b) => b[1].ms - a[1].ms),
      saves: sv.length, saveAvg: sv.length ? Math.round(sv.reduce((a, s) => a + s.ms, 0) / sv.length) : 0, saveMax: sv.reduce((a, s) => Math.max(a, s.ms), 0), bigFile: big,
      slow: S.slow.length, slowMax: S.slow.reduce((a, s) => Math.max(a, s.ms), 0), late: S.late.length,
      memNow: m.length ? m[m.length - 1] : null, memMax: m.length ? Math.max(...m) : null, memStart: m.length ? m[0] : null
    };
  }
  const mb = b => (b / 1e6).toFixed(1) + " MB", sec = ms => (ms / 1000).toFixed(1) + " s";
  function html() {
    const s = summary();
    const causes = s.causes.slice(0, 6).map(([k, v]) => `${k} ${v.n}× (${sec(v.ms)})`).join(" · ");
    return `<div class="card hp-health"><h3>How it's running (this session, ${s.minutes} min)</h3>
      <p class="small">${s.freezes ? `<b>${s.freezes} freeze${s.freezes === 1 ? "" : "s"}</b>, ${sec(s.frozeMs)} in all, the longest ${sec(s.longest)}. While: ${causes}.` : "No freezes so far."}</p>
      <p class="small muted">Saves: ${s.saves}${s.saves ? `, ${s.saveAvg} ms on average, the slowest ${s.saveMax} ms; the biggest file ${mb(s.bigFile)}` : ""}.
      ${s.slow ? ` <b>${s.slow} recording${s.slow === 1 ? "" : "s"} slow to read</b> (up to ${sec(s.slowMax)}): probably not on this computer.` : " Recordings read promptly."}
      ${s.late ? ` Playback ran late ${s.late}×.` : ""}${s.memNow != null ? ` Memory ${s.memNow} MB (started at ${s.memStart}, peak ${s.memMax}).` : ""}</p>
      <button class="btn small" data-health-copy>Copy report</button> <span class="muted small" data-health-done></span></div>`;
  }
  function report() {
    const s = summary(), t = x => new Date(x).toLocaleTimeString();
    return ["Lamp Room health report " + new Date().toLocaleString() + " (" + s.minutes + " min)",
      "Freezes: " + s.freezes + ", " + sec(s.frozeMs) + " total, longest " + sec(s.longest),
      ...s.causes.map(([k, v]) => "  " + k + ": " + v.n + "× " + sec(v.ms)),
      "Saves: " + s.saves + " avg " + s.saveAvg + " ms, max " + s.saveMax + " ms, biggest file " + mb(s.bigFile),
      "Slow reads: " + S.slow.map(x => t(x.at) + " " + x.name + " " + x.ms + " ms").join("; "),
      "Late playback: " + S.late.map(x => t(x.at) + " " + x.ms + " ms").join("; "),
      "Memory (MB): " + S.mem.map(z => t(z[0]) + " " + z[1]).join(", "),
      "Freeze log:", ...S.freezes.slice(-80).map(x => "  " + t(x.at) + " " + x.ms + " ms " + (x.doing.join(", ") || "—")),
      "Browser: " + navigator.userAgent].join("\n");
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest && e.target.closest("[data-health-copy]"); if (!b) return;
    const out = b.parentElement.querySelector("[data-health-done]");
    try { await navigator.clipboard.writeText(report()); if (out) out.textContent = "Copied: paste it into the chat."; } catch (err) { if (out) out.textContent = "Couldn't copy (" + err.message + ")."; }
  });
  window.LRHealth = { time, timeAsync, note, save, slowRead, late, summary, html, report, _s: S };
})();
