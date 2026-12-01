/* The Lamp Room — 🔔 recent messages: everything that flashes by (messages, confirmations, celebration banners) is
   kept on this computer for a day, behind a small bell in the header that only shows when there's something to read.
   Opening it shows them, newest first; closing it clears them. */
(function () {
  "use strict";
  const KEY = "lr-msgs", MAX = 50, DAY = 864e5;
  const load = () => { try { return (JSON.parse(localStorage.getItem(KEY) || "[]") || []).filter(m => Date.now() - m.t < DAY); } catch (e) { return []; } };
  const save = list => { try { list.length ? localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))) : localStorage.removeItem(KEY); } catch (e) {} };
  function log(text) {
    text = String(text == null ? "" : text).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(); if (!text) return;
    const list = load(), last = list[list.length - 1];
    if (last && last.m === text && Date.now() - last.t < 5000) return;
    list.push({ t: Date.now(), m: text }); save(list); bell();
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function when(t) { const d = new Date(t), s = (Date.now() - t) / 1000; return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  function bell() {
    const nav = document.getElementById("nav"); if (!nav) return;
    let b = document.getElementById("msgbell");
    if (!b) { b = document.createElement("button"); b.id = "msgbell"; b.className = "msgbell"; b.title = "Recent messages"; b.setAttribute("aria-label", "Recent messages"); b.textContent = "🔔"; b.onclick = e => { e.stopPropagation(); open(); };
      const who = document.getElementById("whochip"); nav.insertBefore(b, who || null); }
    b.classList.toggle("hidden", !load().length);
  }
  function close() { const p = document.getElementById("msgpop"); if (!p) return; p.remove(); save([]); bell(); document.removeEventListener("click", outside, true); document.removeEventListener("keydown", esc_, true); }
  const outside = e => { const p = document.getElementById("msgpop"); if (p && !p.contains(e.target)) close(); };
  const esc_ = e => { if (e.key === "Escape") close(); };
  function open() {
    if (document.getElementById("msgpop")) return close();
    const list = load().reverse(); if (!list.length) return bell();
    const b = document.getElementById("msgbell"), r = b.getBoundingClientRect(), p = document.createElement("div");
    p.id = "msgpop"; p.className = "msgpop";
    p.innerHTML = `<div class="msgpop-h"><b>Recent messages</b><span class="small muted">clear when you close this</span></div>${list.map(m => `<div class="msgpop-m"><span class="small muted">${when(m.t)}</span>${esc(m.m)}</div>`).join("")}`;
    document.body.appendChild(p);
    p.style.top = (r.bottom + 6) + "px"; p.style.right = Math.max(8, innerWidth - r.right) + "px";
    setTimeout(() => { document.addEventListener("click", outside, true); document.addEventListener("keydown", esc_, true); }, 0);
  }
  // listen in: messages, quiet confirmations (kept even when they're switched off), and celebration banners
  function hook() {
    if (window.toast && !window.toast.__msgs) { const o = window.toast; window.toast = function (m) { log(m); return o.apply(this, arguments); }; window.toast.__msgs = true; }
    if (window.note && !window.note.__msgs) { const o = window.note; window.note = function (m) { log(m); return o.apply(this, arguments); }; window.note.__msgs = true; }
    if (window.LRCele && !LRCele.celebrate.__msgs) { const o = LRCele.celebrate; LRCele.celebrate = function (c) { if (c) log([c.title, c.sub].filter(Boolean).join(" · ")); return o.apply(this, arguments); }; LRCele.celebrate.__msgs = true; }
  }
  hook();
  document.addEventListener("DOMContentLoaded", () => { hook(); bell(); });
  setInterval(bell, 60e3);                                               // a day-old message drops off by itself
  window.LRMessages = { log, list: load, open, close };
})();
