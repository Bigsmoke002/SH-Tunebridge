/* SH-Tunebridge – Frontend (ohne Build-Schritt, ohne Framework) */
"use strict";

/* ================================================================= Helpers */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const enc = encodeURIComponent;
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts,
    body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail || r.statusText);
  return j;
}

function relTime(ts) {
  const d = Date.now() / 1000 - ts;
  if (d < 60) return "gerade eben";
  if (d < 3600) return `vor ${Math.floor(d / 60)} Min.`;
  if (d < 86400) return `vor ${Math.floor(d / 3600)} Std.`;
  if (d < 86400 * 7) return `vor ${Math.floor(d / 86400)} T.`;
  return new Date(ts * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

// Was sich die Oberfläche merkt (Lautstärke, Sortierung, eingeklappte Leiste …). Liegt in der App-Datenbank, damit es
// zur Sicherung gehört; geladen wird es mit der Seite (index.html), gespeichert gesammelt kurz nach der Änderung.
const store = {
  all: window.TB_UI || {}, queue: {}, timer: 0,
  get(k, d) { return this.all[k] === undefined ? d : structuredClone(this.all[k]); },
  set(k, v) {
    if (v === undefined) v = null;
    if (v === null) delete this.all[k]; else this.all[k] = structuredClone(v);
    this.queue[k] = v;
    clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 300);
  },
  flush() {
    clearTimeout(this.timer);
    const q = this.queue; this.queue = {};
    if (Object.keys(q).length) fetch("/api/ui-state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) }).catch(() => {});
  },
};
addEventListener("pagehide", () => store.flush());

/* Laufende Werte vom Programm holen (Pegel, Songwechsel): eine Abfrage wartet, bis Neues da ist, dann kommt die nächste */
function live(kind, opts, onItem, onEnd) {
  let id = null, closed = false, after = 0;
  (async () => {
    let err = null;
    try {
      id = (await api("/api/live", { method: "POST", body: { kind, ...opts } })).id;
      while (!closed) {
        const r = await api(`/api/live/${id}?after=${after}`);
        if (closed) break;
        after = r.next;
        for (const it of r.items) { if (closed) break; onItem(it); }
        if (r.done) break;
      }
    } catch (e) { err = e; }
    if (closed) { if (id) api(`/api/live/${id}`, { method: "DELETE" }).catch(() => {}); return; }
    closed = true; onEnd?.(err);
  })();
  return { close() { closed = true; }, get open() { return !closed; } };
}

/* ================================================================= Icons */
/* ICONS:BEGIN – erzeugt von scripts/gen-icons.py, nicht von Hand ändern */
const ICONS = {
  wave: {"f":["M4 9.5h0a1.3 1.3 0 0 1 1.3 1.3v2.4a1.3 1.3 0 0 1 -1.3 1.3h0a1.3 1.3 0 0 1 -1.3 -1.3v-2.4a1.3 1.3 0 0 1 1.3 -1.3ZM8 6.5h0a1.3 1.3 0 0 1 1.3 1.3v8.4a1.3 1.3 0 0 1 -1.3 1.3h0a1.3 1.3 0 0 1 -1.3 -1.3v-8.4a1.3 1.3 0 0 1 1.3 -1.3ZM12 3.5h0a1.3 1.3 0 0 1 1.3 1.3v14.4a1.3 1.3 0 0 1 -1.3 1.3h0a1.3 1.3 0 0 1 -1.3 -1.3v-14.4a1.3 1.3 0 0 1 1.3 -1.3ZM16 7.5h0a1.3 1.3 0 0 1 1.3 1.3v6.4a1.3 1.3 0 0 1 -1.3 1.3h0a1.3 1.3 0 0 1 -1.3 -1.3v-6.4a1.3 1.3 0 0 1 1.3 -1.3ZM20 9.5h0a1.3 1.3 0 0 1 1.3 1.3v2.4a1.3 1.3 0 0 1 -1.3 1.3h0a1.3 1.3 0 0 1 -1.3 -1.3v-2.4a1.3 1.3 0 0 1 1.3 -1.3Z"]},
  clock: {"f":["M2.5 12a9.5 9.5 0 1 0 19 0a9.5 9.5 0 1 0 -19 0ZM11 7.5a1 1 0 0 1 2 0v3.97l2.55 1.7a1 1 0 1 1-1.1 1.66l-3-2A1 1 0 0 1 11 12Z"]},
  stack: {"f":["M4.2 5h9.6a1.2 1.2 0 0 1 1.2 1.2v0a1.2 1.2 0 0 1 -1.2 1.2h-9.6a1.2 1.2 0 0 1 -1.2 -1.2v0a1.2 1.2 0 0 1 1.2 -1.2ZM4.2 10h9.6a1.2 1.2 0 0 1 1.2 1.2v0a1.2 1.2 0 0 1 -1.2 1.2h-9.6a1.2 1.2 0 0 1 -1.2 -1.2v0a1.2 1.2 0 0 1 1.2 -1.2ZM4.2 15h5.1a1.2 1.2 0 0 1 1.2 1.2v0a1.2 1.2 0 0 1 -1.2 1.2h-5.1a1.2 1.2 0 0 1 -1.2 -1.2v0a1.2 1.2 0 0 1 1.2 -1.2Z","M13.8 17.4a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z","M18.7 5h0a1.1 1.1 0 0 1 1.1 1.1v10.3a1.1 1.1 0 0 1 -1.1 1.1h0a1.1 1.1 0 0 1 -1.1 -1.1v-10.3a1.1 1.1 0 0 1 1.1 -1.1Z"]},
  compass: {"f":["M2.5 12a9.5 9.5 0 1 0 19 0a9.5 9.5 0 1 0 -19 0ZM15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1Z"]},
  globe: {"s":["M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z","M3 12h18","M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z"]},
  inbox: {"f":["M5.6 4.5h12.8a1.5 1.5 0 0 1 1.38.9L22 11v7.5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V11l2.22-5.6a1.5 1.5 0 0 1 1.38-.9ZM4.4 11.4h4.3l1.4 2.6h3.8l1.4-2.6h4.3L17.5 6.7h-11Z"]},
  chart: {"f":["M4.8 11h0.8a1.3 1.3 0 0 1 1.3 1.3v6.9a1.3 1.3 0 0 1 -1.3 1.3h-0.8a1.3 1.3 0 0 1 -1.3 -1.3v-6.9a1.3 1.3 0 0 1 1.3 -1.3ZM11.6 3.5h0.8a1.3 1.3 0 0 1 1.3 1.3v14.4a1.3 1.3 0 0 1 -1.3 1.3h-0.8a1.3 1.3 0 0 1 -1.3 -1.3v-14.4a1.3 1.3 0 0 1 1.3 -1.3ZM18.4 7.5h0.8a1.3 1.3 0 0 1 1.3 1.3v10.4a1.3 1.3 0 0 1 -1.3 1.3h-0.8a1.3 1.3 0 0 1 -1.3 -1.3v-10.4a1.3 1.3 0 0 1 1.3 -1.3Z"]},
  grid: {"f":["M5.7 3.5h3.1a2.2 2.2 0 0 1 2.2 2.2v3.1a2.2 2.2 0 0 1 -2.2 2.2h-3.1a2.2 2.2 0 0 1 -2.2 -2.2v-3.1a2.2 2.2 0 0 1 2.2 -2.2ZM15.2 3.5h3.1a2.2 2.2 0 0 1 2.2 2.2v3.1a2.2 2.2 0 0 1 -2.2 2.2h-3.1a2.2 2.2 0 0 1 -2.2 -2.2v-3.1a2.2 2.2 0 0 1 2.2 -2.2ZM5.7 13h3.1a2.2 2.2 0 0 1 2.2 2.2v3.1a2.2 2.2 0 0 1 -2.2 2.2h-3.1a2.2 2.2 0 0 1 -2.2 -2.2v-3.1a2.2 2.2 0 0 1 2.2 -2.2ZM15.2 13h3.1a2.2 2.2 0 0 1 2.2 2.2v3.1a2.2 2.2 0 0 1 -2.2 2.2h-3.1a2.2 2.2 0 0 1 -2.2 -2.2v-3.1a2.2 2.2 0 0 1 2.2 -2.2Z"]},
  tag: {"f":["M3.5 11.3V5A1.5 1.5 0 0 1 5 3.5h6.3a1.5 1.5 0 0 1 1.06.44l7.7 7.7a1.5 1.5 0 0 1 0 2.12l-6.3 6.3a1.5 1.5 0 0 1-2.12 0l-7.7-7.7A1.5 1.5 0 0 1 3.5 11.3ZM6.6 8.2a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z"]},
  share: {"f":["M15 5.5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0ZM3 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0ZM15 18.5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z"],"s":["m8.6 10.6 6.8-3.7","m8.6 13.4 6.8 3.7"]},
  transfer: {"s":["M8 3 4 7l4 4","M4 7h16","m16 21 4-4-4-4","M20 17H4"]},
  split: {"s":["M16 3h5v5","M8 3H3v5","M12 22v-8.3a4 4 0 0 0-1.17-2.87L3 3","m15 9 6-6"]},
  layers: {"f":["M12 2.5l9.2 4.6a.6.6 0 0 1 0 1.08L12 12.8 2.8 8.18a.6.6 0 0 1 0-1.08Z"],"s":["m3 12.4 9 4.5 9-4.5","m3 16.9 9 4.5 9-4.5"]},
  palette: {"f":["M12 3a9 9 0 1 0 0 18c1.4 0 1.9-1.3 1.1-2.3-.9-1.1-.2-2.7 1.2-2.7H17a4 4 0 0 0 4-4c0-5-4-9-9-9ZM6 11a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM9 7a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM13.5 8a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0Z"]},
  panel: {"f":["M5.1 4h13.8a2.6 2.6 0 0 1 2.6 2.6v10.8a2.6 2.6 0 0 1 -2.6 2.6h-13.8a2.6 2.6 0 0 1 -2.6 -2.6v-10.8a2.6 2.6 0 0 1 2.6 -2.6ZM11 6.2h7.3a1 1 0 0 1 1 1v9.6a1 1 0 0 1 -1 1h-7.3a1 1 0 0 1 -1 -1v-9.6a1 1 0 0 1 1 -1Z"]},
  sliders: {"f":["M11.5 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z","M6.5 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z"],"s":["M4 7h7","M18 7h2","M4 17h2","M13 17h7"]},
  flag: {"f":["M5 4.5h11.2a.8.8 0 0 1 .7 1.2L15 9l1.9 3.3a.8.8 0 0 1-.7 1.2H5Z"],"s":["M5 21V3.5"]},
  play: {"f":["M7.5 5.6v12.8a1.3 1.3 0 0 0 2 1.1l10.2-6.4a1.3 1.3 0 0 0 0-2.2L9.5 4.5a1.3 1.3 0 0 0-2 1.1Z"]},
  pause: {"f":["M7.4 4h1.4a1.4 1.4 0 0 1 1.4 1.4v13.2a1.4 1.4 0 0 1 -1.4 1.4h-1.4a1.4 1.4 0 0 1 -1.4 -1.4v-13.2a1.4 1.4 0 0 1 1.4 -1.4ZM15.2 4h1.4a1.4 1.4 0 0 1 1.4 1.4v13.2a1.4 1.4 0 0 1 -1.4 1.4h-1.4a1.4 1.4 0 0 1 -1.4 -1.4v-13.2a1.4 1.4 0 0 1 1.4 -1.4Z"]},
  next: {"f":["M18.2 5h0a1.2 1.2 0 0 1 1.2 1.2v11.6a1.2 1.2 0 0 1 -1.2 1.2h0a1.2 1.2 0 0 1 -1.2 -1.2v-11.6a1.2 1.2 0 0 1 1.2 -1.2Z","M5 6.2v11.6a1 1 0 0 0 1.55.83l8.6-5.8a1 1 0 0 0 0-1.66l-8.6-5.8A1 1 0 0 0 5 6.2Z"]},
  prev: {"f":["M5.8 5h0a1.2 1.2 0 0 1 1.2 1.2v11.6a1.2 1.2 0 0 1 -1.2 1.2h0a1.2 1.2 0 0 1 -1.2 -1.2v-11.6a1.2 1.2 0 0 1 1.2 -1.2Z","M19 6.2v11.6a1 1 0 0 1-1.55.83l-8.6-5.8a1 1 0 0 1 0-1.66l8.6-5.8A1 1 0 0 1 19 6.2Z"]},
  shuffle: {"s":["m18 14 3.5 3.5L18 21","m18 3 3.5 3.5L18 10","M2.5 17.5h1.4a4 4 0 0 0 3.3-1.7l6.1-8.6a4 4 0 0 1 3.3-1.7h4.9","M2.5 6.5h1.4a4 4 0 0 1 3.1 1.5","M21.5 17.5h-4.9a4 4 0 0 1-3.1-1.5"]},
  repeat: {"s":["m17 2.5 3.5 3.5L17 9.5","M3.5 11v-1a4 4 0 0 1 4-4h13","m7 21.5-3.5-3.5L7 14.5","M20.5 13v1a4 4 0 0 1-4 4h-13"]},
  volume: {"f":["M3 9.2A1.2 1.2 0 0 1 4.2 8H7l4.3-3.6A1 1 0 0 1 13 5.2v13.6a1 1 0 0 1-1.7.77L7 16H4.2A1.2 1.2 0 0 1 3 14.8Z"],"s":["M16.5 8.8a4.5 4.5 0 0 1 0 6.4","M19.4 6a8.5 8.5 0 0 1 0 12"]},
  disc: {"f":["M2.5 12a9.5 9.5 0 1 0 19 0a9.5 9.5 0 1 0 -19 0ZM9.4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0Z"]},
  mic: {"f":["M12 2h0a3.5 3.5 0 0 1 3.5 3.5v5.5a3.5 3.5 0 0 1 -3.5 3.5h0a3.5 3.5 0 0 1 -3.5 -3.5v-5.5a3.5 3.5 0 0 1 3.5 -3.5Z"],"s":["M19 10.5a7 7 0 0 1-14 0","M12 17.5v4"]},
  listen: {"f":["M5 12.5h0.8a2.2 2.2 0 0 1 2.2 2.2v4.1a2.2 2.2 0 0 1 -2.2 2.2h-0.8a2.2 2.2 0 0 1 -2.2 -2.2v-4.1a2.2 2.2 0 0 1 2.2 -2.2Z","M18.2 12.5h0.8a2.2 2.2 0 0 1 2.2 2.2v4.1a2.2 2.2 0 0 1 -2.2 2.2h-0.8a2.2 2.2 0 0 1 -2.2 -2.2v-4.1a2.2 2.2 0 0 1 2.2 -2.2Z"],"s":["M4.2 14v-2a7.8 7.8 0 0 1 15.6 0v2"]},
  plus: {"f":["M2.5 12a9.5 9.5 0 1 0 19 0a9.5 9.5 0 1 0 -19 0ZM11 7.5h2v3.5h3.5v2H13v3.5h-2V13H7.5v-2H11Z"]},
  check: {"s":["M20 6 9 17l-5-5"]},
  x: {"s":["M18 6 6 18","m6 6 12 12"]},
  trash: {"f":["M4.2 4.6h15.6a1.2 1.2 0 0 1 1.2 1.2v0a1.2 1.2 0 0 1 -1.2 1.2h-15.6a1.2 1.2 0 0 1 -1.2 -1.2v0a1.2 1.2 0 0 1 1.2 -1.2Z","M9 4.8V3.8A1.3 1.3 0 0 1 10.3 2.5h3.4A1.3 1.3 0 0 1 15 3.8v1Z","M5.2 8.2h13.6l-.83 11.4a2 2 0 0 1-2 1.86H8.03a2 2 0 0 1-2-1.86ZM10.8 17.5L10.74 17.81L10.57 18.07L10.31 18.24L10 18.3L9.69 18.24L9.43 18.07L9.26 17.81L9.2 17.5L9.2 11L9.26 10.69L9.43 10.43L9.69 10.26L10 10.2L10.31 10.26L10.57 10.43L10.74 10.69L10.8 11ZM14.8 17.5L14.74 17.81L14.57 18.07L14.31 18.24L14 18.3L13.69 18.24L13.43 18.07L13.26 17.81L13.2 17.5L13.2 11L13.26 10.69L13.43 10.43L13.69 10.26L14 10.2L14.31 10.26L14.57 10.43L14.74 10.69L14.8 11Z"]},
  pencil: {"f":["M16.3 3.3a2.4 2.4 0 0 1 3.4 0l1 1a2.4 2.4 0 0 1 0 3.4L8.4 20 3 21l1-5.4Z"]},
  edit: {"f":["M16.3 3.3a2.4 2.4 0 0 1 3.4 0l1 1a2.4 2.4 0 0 1 0 3.4L8.4 20 3 21l1-5.4Z"],"s":["M13.5 21h7"]},
  external: {"f":["M14.5 2.5h6a1 1 0 0 1 1 1v6a.8.8 0 0 1-1.37.57L13.93 3.87A.8.8 0 0 1 14.5 2.5Z"],"s":["M18.5 5.5 11 13","M11 4.5H6.3A3.3 3.3 0 0 0 3 7.8v9.9A3.3 3.3 0 0 0 6.3 21h9.9a3.3 3.3 0 0 0 3.3-3.3V13"]},
  search: {"s":["M4.2 10.8a6.6 6.6 0 1 0 13.2 0a6.6 6.6 0 1 0 -13.2 0Z","m15.8 15.8 4.7 4.7"]},
  copy: {"f":["M11.1 8.5h6.8a2.6 2.6 0 0 1 2.6 2.6v6.8a2.6 2.6 0 0 1 -2.6 2.6h-6.8a2.6 2.6 0 0 1 -2.6 -2.6v-6.8a2.6 2.6 0 0 1 2.6 -2.6Z"],"s":["M15.5 5.6v-.3A2.3 2.3 0 0 0 13.2 3H5.3A2.3 2.3 0 0 0 3 5.3v7.9a2.3 2.3 0 0 0 2.3 2.3h.3"]},
  dupe: {"f":["M11.1 8.5h6.8a2.6 2.6 0 0 1 2.6 2.6v6.8a2.6 2.6 0 0 1 -2.6 2.6h-6.8a2.6 2.6 0 0 1 -2.6 -2.6v-6.8a2.6 2.6 0 0 1 2.6 -2.6Z"],"s":["M15.5 5.6v-.3A2.3 2.3 0 0 0 13.2 3H5.3A2.3 2.3 0 0 0 3 5.3v7.9a2.3 2.3 0 0 0 2.3 2.3h.3"]},
  download: {"f":["M5.2 18.8h13.6a1.2 1.2 0 0 1 1.2 1.2v0a1.2 1.2 0 0 1 -1.2 1.2h-13.6a1.2 1.2 0 0 1 -1.2 -1.2v0a1.2 1.2 0 0 1 1.2 -1.2Z"],"s":["M12 3.5v11","m7 10 5 5 5-5"]},
  upload: {"f":["M5.2 2.8h13.6a1.2 1.2 0 0 1 1.2 1.2v0a1.2 1.2 0 0 1 -1.2 1.2h-13.6a1.2 1.2 0 0 1 -1.2 -1.2v0a1.2 1.2 0 0 1 1.2 -1.2Z"],"s":["M12 20.5v-11","m7 14 5-5 5 5"]},
  archive: {"f":["M4.5 3.5h15a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1 -1.5 1.5h-15a1.5 1.5 0 0 1 -1.5 -1.5v-2a1.5 1.5 0 0 1 1.5 -1.5Z","M4.5 10h15v8.5a2.5 2.5 0 0 1-2.5 2.5H7a2.5 2.5 0 0 1-2.5-2.5ZM14 12.7L14.34 12.77L14.64 12.96L14.83 13.26L14.9 13.6L14.83 13.94L14.64 14.24L14.34 14.43L14 14.5L10 14.5L9.66 14.43L9.36 14.24L9.17 13.94L9.1 13.6L9.17 13.26L9.36 12.96L9.66 12.77L10 12.7Z"]},
  folder: {"f":["M2.5 6.5a2 2 0 0 1 2-2h4.3a1.5 1.5 0 0 1 1.1.45l1.7 1.75h7.9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2Z"]},
  restore: {"s":["M3.5 12a8.5 8.5 0 1 0 2.8-6.3L3.5 8.2","M3.5 3.5v4.7h4.7","M12 8v4l2.8 1.9"]},
  sync: {"s":["M20.5 12a8.5 8.5 0 0 1-14.7 5.8L3.5 15.5","M3.5 12A8.5 8.5 0 0 1 18.2 6.2l2.3 2.3","M20.5 3.5v5h-5","M3.5 20.5v-5h5"]},
  sort: {"s":["M7 4v16","m3 8 4-4 4 4","M17 20V4","m13 16 4 4 4-4"]},
  select: {"s":["m9 11 3 3L22 4","M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"]},
  key: {"f":["M3 15.5a5 5 0 1 0 10 0a5 5 0 1 0 -10 0ZM6.2 15.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0Z"],"s":["m11.6 11.9 8.4-8.4","m17 6.5 3 3","m14.3 9.2 2 2"]},
  sparkle: {"f":["M10.5 3c.6 5 2.5 7 7.5 7.5-5 .5-6.9 2.5-7.5 7.5-.6-5-2.5-7-7.5-7.5 5-.5 6.9-2.5 7.5-7.5Z","M18.5 14c.3 2.1 1.2 3.1 3.5 3.5-2.3.4-3.2 1.4-3.5 3.5-.3-2.1-1.2-3.1-3.5-3.5 2.3-.4 3.2-1.4 3.5-3.5Z"]},
  chat: {"f":["M21 12a8.5 8.5 0 0 1-12.4 7.55L3.6 20.6a.6.6 0 0 1-.72-.72l1.05-5A8.5 8.5 0 1 1 21 12ZM7.65 12a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0 -2.5 0ZM11.25 12a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0 -2.5 0ZM14.85 12a1.25 1.25 0 1 0 2.5 0a1.25 1.25 0 1 0 -2.5 0Z"]},
  info: {"f":["M2.5 12a9.5 9.5 0 1 0 19 0a9.5 9.5 0 1 0 -19 0ZM13 16.5L12.92 16.88L12.71 17.21L12.38 17.42L12 17.5L11.62 17.42L11.29 17.21L11.08 16.88L11 16.5L11 11L11.08 10.62L11.29 10.29L11.62 10.08L12 10L12.38 10.08L12.71 10.29L12.92 10.62L13 11ZM10.7 7.6a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0Z"]},
  heart: {"s":["M19.2 13.9c1.5-1.5 2.8-3.2 2.8-5.4A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.2 1.3 3.9 2.8 5.4l6.5 6.5a1 1 0 0 0 1.4 0Z"]},
  heartFill: {"f":["M19.2 13.9c1.5-1.5 2.8-3.2 2.8-5.4A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.2 1.3 3.9 2.8 5.4l6.5 6.5a1 1 0 0 0 1.4 0Z"]},
  shield: {"f":["M12 2.5 4 5.7v5.8c0 4.9 3.4 8.9 8 10 4.6-1.1 8-5.1 8-10V5.7ZM8.1 12.4l1.4-1.4 1.8 1.8 3.9-3.9 1.4 1.4-5.3 5.3Z"]},
  qr: {"f":["M4.6 3h4.3a1.6 1.6 0 0 1 1.6 1.6v4.3a1.6 1.6 0 0 1 -1.6 1.6h-4.3a1.6 1.6 0 0 1 -1.6 -1.6v-4.3a1.6 1.6 0 0 1 1.6 -1.6ZM5.8 5.3h1.9a0.5 0.5 0 0 1 0.5 0.5v1.9a0.5 0.5 0 0 1 -0.5 0.5h-1.9a0.5 0.5 0 0 1 -0.5 -0.5v-1.9a0.5 0.5 0 0 1 0.5 -0.5Z","M15.1 3h4.3a1.6 1.6 0 0 1 1.6 1.6v4.3a1.6 1.6 0 0 1 -1.6 1.6h-4.3a1.6 1.6 0 0 1 -1.6 -1.6v-4.3a1.6 1.6 0 0 1 1.6 -1.6ZM16.3 5.3h1.9a0.5 0.5 0 0 1 0.5 0.5v1.9a0.5 0.5 0 0 1 -0.5 0.5h-1.9a0.5 0.5 0 0 1 -0.5 -0.5v-1.9a0.5 0.5 0 0 1 0.5 -0.5Z","M4.6 13.5h4.3a1.6 1.6 0 0 1 1.6 1.6v4.3a1.6 1.6 0 0 1 -1.6 1.6h-4.3a1.6 1.6 0 0 1 -1.6 -1.6v-4.3a1.6 1.6 0 0 1 1.6 -1.6ZM5.8 15.8h1.9a0.5 0.5 0 0 1 0.5 0.5v1.9a0.5 0.5 0 0 1 -0.5 0.5h-1.9a0.5 0.5 0 0 1 -0.5 -0.5v-1.9a0.5 0.5 0 0 1 0.5 -0.5Z","M14.2 13.5h1.6a0.7 0.7 0 0 1 0.7 0.7v1.6a0.7 0.7 0 0 1 -0.7 0.7h-1.6a0.7 0.7 0 0 1 -0.7 -0.7v-1.6a0.7 0.7 0 0 1 0.7 -0.7ZM18.7 13.5h1.6a0.7 0.7 0 0 1 0.7 0.7v1.6a0.7 0.7 0 0 1 -0.7 0.7h-1.6a0.7 0.7 0 0 1 -0.7 -0.7v-1.6a0.7 0.7 0 0 1 0.7 -0.7ZM14.2 18h1.6a0.7 0.7 0 0 1 0.7 0.7v1.6a0.7 0.7 0 0 1 -0.7 0.7h-1.6a0.7 0.7 0 0 1 -0.7 -0.7v-1.6a0.7 0.7 0 0 1 0.7 -0.7ZM18.7 18h1.6a0.7 0.7 0 0 1 0.7 0.7v1.6a0.7 0.7 0 0 1 -0.7 0.7h-1.6a0.7 0.7 0 0 1 -0.7 -0.7v-1.6a0.7 0.7 0 0 1 0.7 -0.7Z"]},
  monitor: {"f":["M4.5 3h15a2.5 2.5 0 0 1 2.5 2.5v8.5a2.5 2.5 0 0 1 -2.5 2.5h-15a2.5 2.5 0 0 1 -2.5 -2.5v-8.5a2.5 2.5 0 0 1 2.5 -2.5Z","M8.6 19h6.8a1.1 1.1 0 0 1 1.1 1.1v0a1.1 1.1 0 0 1 -1.1 1.1h-6.8a1.1 1.1 0 0 1 -1.1 -1.1v0a1.1 1.1 0 0 1 1.1 -1.1Z","M10.9 15h2.2a0 0 0 0 1 0 0v5a0 0 0 0 1 0 0h-2.2a0 0 0 0 1 0 0v-5a0 0 0 0 1 0 0Z"]},
  phone: {"f":["M9 2h6a3 3 0 0 1 3 3v14a3 3 0 0 1 -3 3h-6a3 3 0 0 1 -3 -3v-14a3 3 0 0 1 3 -3ZM13.4 17.7L13.71 17.76L13.97 17.93L14.14 18.19L14.2 18.5L14.14 18.81L13.97 19.07L13.71 19.24L13.4 19.3L10.6 19.3L10.29 19.24L10.03 19.07L9.86 18.81L9.8 18.5L9.86 18.19L10.03 17.93L10.29 17.76L10.6 17.7Z"]},
  more: {"f":["M10.1 5a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0ZM10.1 12a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0ZM10.1 19a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0Z"]},
  arrow: {"s":["M5 12h14","m13 6 6 6-6 6"]},
  back: {"s":["M19 12H5","m11 18-6-6 6-6"]},
  chevron: {"s":["m9 6 6 6-6 6"]},
  dot: {},
};
/* ICONS:END */
// Glyph-Symbole: f = gefüllte Flächen (innere Teilpfade stanzen Löcher aus), s = kräftige Linien
const icon = (n, cls = "") => { const g = ICONS[n] || {};
  return `<i data-icon="${n}" class="${cls}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    (g.f || []).map(d => `<path d="${d}" fill="currentColor" fill-rule="evenodd" stroke="none"/>`).join("")}${(g.s || []).map(d => `<path d="${d}"/>`).join("")}</svg></i>`; };
function hydrateIcons(root = document) {
  $$("i[data-icon]:not(:has(svg))", root).forEach(el => { el.outerHTML = icon(el.dataset.icon, el.className); });
}

/* ================================================================= Genre-Farben */
const GENRE_COLORS = {
  "Drum & Bass": "#d9a65e", "Dubstep": "#a495ef", "House": "#5fbccb", "Techno": "#91a2bb",
  "UK Garage / Bass": "#df93ae", "Trance": "#7aa9ea", "Hardstyle / Hardcore": "#e3826f",
  "Trap / Future Bass": "#e6c56d", "Breakbeat": "#9ec97b", "Hip-Hop": "#cfb18c", "Pop": "#e99acb",
  "Rock / Metal": "#c97676", "Ambient / Chill": "#86cdd3",
  "Breakcore": "#e07ab8", "Phonk": "#b07de0", "Hyperpop": "#f08fd9", "Synthwave": "#d47cf0", "IDM / Experimental": "#a8b46f",
  "R&B / Soul": "#d99a7a", "Indie / Alternative": "#9bb7a0", "Latin": "#efa25f", "Reggae / Dancehall": "#7fc27a",
  "Jazz / Funk": "#c9a86a", "Country / Folk": "#b9a079", "Classical / Cinematic": "#a7b8d8", "Electronic": "#8fa3b3",
};
function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l * 100];
  const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}
function strHash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
let TAXONOMY = {};
function genreColor(genre, sub) {
  const base = GENRE_COLORS[genre];
  if (!base) return genre ? `hsl(${strHash(genre) % 360} 35% 62%)` : "#6b717c";
  if (!sub) return base;
  // Subgenres: gleiche Farbfamilie, aber klar unterscheidbar (Fächer von ±40° um den Grundton)
  const subs = TAXONOMY[genre] || [];
  let i = subs.indexOf(sub), n = subs.length;
  if (i < 0) { i = strHash(sub) % 5; n = 5; }
  const [h, s, l] = hexToHsl(base);
  const t = n > 1 ? i / (n - 1) - 0.5 : 0;        // -0.5..0.5
  return `hsl(${(h + t * 44 + 360) % 360} ${Math.max(30, s - (i % 3) * 10)}% ${l + [0, 9, -6][i % 3]}%)`;
}
const genreChip = (g, s) => g ? `<span class="chip chip--genre" style="--g:${genreColor(g, s)}"><span class="dot" style="background:var(--g)"></span><span class="chip-t">${esc(s ? s : g)}</span></span>` : `<span class="chip"><span class="chip-t">Genre unbekannt</span></span>`;

/* ================================================================= State */
const S = {
  status: null, sources: [], playlists: [],
  prefs: null,
  listen: {
    source: "desktop", mode: "desktop", seconds: 10,
    auto: false, running: false, busy: false, started: 0, msg: null, lastKey: null, current: null, similar: null,
  },
};

/* ================================================================= Toasts */
function toast(msg, kind = "ok") {
  const cls = "toast" + (kind === "err" ? " err" : "");
  let el = [...$("#toasts").children].find(x => x.className === cls && x.textContent === String(msg));
  if (el) clearTimeout(el.timer);              // steht schon da: länger zeigen statt stapeln
  else {
    el = document.createElement("div"); el.className = cls;
    el.innerHTML = icon(kind === "err" ? "info" : "check") + `<span>${esc(msg)}</span>`;
    $("#toasts").append(el);
  }
  el.timer = setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 250); }, kind === "err" ? 5000 : 2600);
}
/* Meldung mit einem Knopf, z. B. „Rückgängig“ oder „Merken“. Bleibt länger stehen */
function toastDo(msg, label, run) {
  const el = document.createElement("div"), out = () => { el.classList.add("out"); setTimeout(() => el.remove(), 250); };
  el.className = "toast asset-toast"; el.innerHTML = `${icon("check")}<span>${esc(msg)}</span><button class="btn btn--sm">${esc(label)}</button>`;
  $("#toasts").append(el);
  $("button", el).onclick = async () => { out(); try { await run(); } catch (e) { toast(e.message, "err"); } };
  setTimeout(out, 9000);
}


/* ================================================================= Neue Oberfläche erkennen
   Läuft die App weiter, während die Oberfläche (app.js/app.css) aktualisiert wurde, zeigt das Fenster sonst
   bis zum Neustart die alte Version. Prüft beim Zurückholen des Fensters und alle 2 Minuten – nur lokal. */
const AssetWatch = {
  mine: (document.querySelector('script[src*="app.js"]')?.src.match(/[?&]v=([\w]+)/) || [])[1],
  shown: false,
  start() {
    if (!this.mine) return;
    const check = () => this.check();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
    window.addEventListener("focus", check);
    setInterval(check, 120000);
  },
  async check() {
    if (this.shown) return;
    const r = await api("/api/asset-version").catch(() => null);
    if (!r?.v || r.v === this.mine) return;
    this.shown = true;
    const el = document.createElement("div");
    el.className = "toast asset-toast";
    el.innerHTML = `${icon("info")}<span>Neue Version der Oberfläche</span><button class="btn btn--sm btn--primary">Neu laden</button>`;
    $("button", el).onclick = () => location.reload();
    $("#toasts").append(el);
  },
};

/* ================================================================= Zwischenablage & Rechtsklick-Menü
   Das App-Fenster (pywebview) hat kein eigenes Rechtsklick-Menü – deshalb ein eigenes für Eingabefelder,
   markierten Text und Links. Gelesen wird die Zwischenablage nur auf Klick („Einfügen“). */
const Clip = {
  async read() {
    try { const r = await api("/api/clipboard/read", { method: "POST" }); if (r.text) return r.text; } catch { /* weiter */ }
    try { if (navigator.clipboard?.readText) return await navigator.clipboard.readText(); } catch { /* keine Erlaubnis */ }
    return "";
  },
  async write(text) {
    try { if ((await api("/api/clipboard/write", { method: "POST", body: { text } })).ok) return true; } catch { /* weiter */ }
    try { await navigator.clipboard.writeText(text); return true; } catch { /* weiter */ }
    const ta = document.createElement("textarea"); ta.value = text; document.body.append(ta); ta.select();
    const ok = document.execCommand("copy"); ta.remove(); return ok;
  },
  insert(el, text) {
    el.focus();
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    el.setRangeText(text, a, b, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new CustomEvent("tb-paste", { bubbles: true }));
  },
};
const firstUrl = t => (String(t).match(/https?:\/\/[^\s<>"']+/) || [String(t).trim()])[0];
const uiScale = () => document.body.getBoundingClientRect().width / document.body.offsetWidth || 1;   // „Größe“ aus den Einstellungen
/* Menüs: Rechtsklick und alle „Mehr“-Knöpfe. Einträge: {label, icon, run, hint, key, off, on, bad} oder "-" als Trennlinie; leere fallen weg */
const CtxMenu = {
  el: null, btn: null,
  close(focus = false) {
    const b = this.btn; this.el?.remove(); this.el = this.btn = null;
    if (b) { b.setAttribute("aria-expanded", "false"); if (focus && b.isConnected) b.focus(); }
  },
  open(x, y, items) {
    this.close();
    items = items.filter(Boolean).filter((it, i, l) => it !== "-" || (i > 0 && i < l.length - 1 && l[i - 1] !== "-"));
    if (!items.length) return;
    const m = document.createElement("div"), z = uiScale();
    m.className = "ctx"; m.setAttribute("role", "menu");
    m.innerHTML = items.map((it, i) => it === "-" ? `<div class="ctx-sep"></div>`
      : `<button type="button" role="menuitem" data-i="${i}" class="${it.bad ? "bad" : ""}" ${it.off ? "disabled" : ""}>${icon(it.on ? "check" : it.icon || "dot")}<span>${esc(it.label)}${it.hint ? `<small>${esc(it.hint)}</small>` : ""}</span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ""}</button>`).join("");
    document.body.append(m);
    m.style.left = `${Math.max(6, Math.min(x / z, innerWidth / z - m.offsetWidth - 6))}px`;
    m.style.top = `${Math.max(6, Math.min(y / z, innerHeight / z - m.offsetHeight - 6))}px`;
    m.onmousedown = e => e.preventDefault();           // Fokus/Markierung im Feld behalten
    $$("button[data-i]", m).forEach(b => b.onclick = async () => {
      const it = items[+b.dataset.i]; this.close();
      try { await it.run(); } catch (e) { toast(e.message, "err"); }
    });
    this.el = m;
  },
  /* unter (oder, wenn kein Platz ist, über) einem Knopf; noch ein Klick darauf schließt es wieder */
  menu(btn, items) {
    if (this.btn === btn) return this.close(true);
    const r = btn.getBoundingClientRect(), z = uiScale();
    this.open(r.left, r.bottom + 6, items);
    const m = this.el; if (!m) return;
    if (m.offsetHeight > (innerHeight - r.bottom) / z - 12 && r.top > innerHeight - r.bottom) m.style.top = `${Math.max(6, Math.min(r.top, innerHeight) / z - m.offsetHeight - 6)}px`;
    this.btn = btn; btn.setAttribute("aria-expanded", "true");
    $("button:not(:disabled)", m)?.focus({ preventScroll: true });
  },
};
["mousedown", "scroll", "blur", "resize"].forEach(ev => window.addEventListener(ev, e => {
  if (!CtxMenu.el || (ev === "blur" && e.target !== window)) return;
  if (!e.target?.closest?.(".ctx") && !(ev === "mousedown" && CtxMenu.btn?.contains(e.target))) CtxMenu.close();
}, true));
document.addEventListener("keydown", e => {
  const m = CtxMenu.el; if (!m) return;
  const l = $$("button:not(:disabled)", m), i = l.indexOf(document.activeElement);
  if (document.activeElement.matches("input") && ["Home", "End"].includes(e.key)) return;
  const to = { ArrowDown: (i + 1) % l.length, ArrowUp: i <= 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key];
  if (to !== undefined) l.at(to)?.focus();
  else if (e.key === "Escape") CtxMenu.close(true);
  else { if (e.key === "Tab") CtxMenu.close(); return; }
  e.preventDefault(); e.stopPropagation();
}, true);
/* Karteikarten und Umschalter: Pfeiltasten wechseln */
document.addEventListener("keydown", e => {
  const t = e.target.closest?.("[role=tab]"); if (!t || !["ArrowLeft", "ArrowRight"].includes(e.key) || e.altKey) return;
  const l = $$("[role=tab]:not([hidden])", t.parentElement), n = l[(l.indexOf(t) + (e.key === "ArrowRight" ? 1 : -1) + l.length) % l.length];
  e.preventDefault(); n.focus(); n.click();
});

if (window.pywebview || /QtWebEngine/.test(navigator.userAgent)) {
  document.addEventListener("contextmenu", e => {
    const ed = e.target.closest("input:not([type=checkbox]):not([type=range]):not([type=file]):not([type=radio]), textarea, [contenteditable=true]");
    const link = e.target.closest("a[href^='http']");
    const sel = String(getSelection() || "");
    const items = [];
    if (ed && !ed.isContentEditable) {
      const has = ed.selectionStart !== ed.selectionEnd, ro = ed.readOnly || ed.disabled;
      const part = () => ed.value.slice(ed.selectionStart, ed.selectionEnd);
      items.push({ label: "Ausschneiden", icon: "x", key: "Strg+X", off: !has || ro, run: async () => { await Clip.write(part()); ed.setRangeText("", ed.selectionStart, ed.selectionEnd, "end"); ed.dispatchEvent(new Event("input", { bubbles: true })); } },
        { label: "Kopieren", icon: "stack", key: "Strg+C", off: !has, run: () => Clip.write(part()) },
        { label: "Einfügen", icon: "download", key: "Strg+V", off: ro, run: async () => { const t = await Clip.read(); t ? Clip.insert(ed, t) : toast("Zwischenablage ist leer", "err"); } },
        "-", { label: "Alles markieren", icon: "check", key: "Strg+A", run: () => { ed.focus(); ed.select(); } });
    } else {
      if (sel.trim()) items.push({ label: "Kopieren", icon: "stack", key: "Strg+C", run: () => Clip.write(sel) });
      if (link) items.push({ label: "Link öffnen", icon: "external", run: () => IN_APP_WINDOW() ? openExternal(link.href) : window.open(link.href, "_blank", "noopener") },
        { label: "Link kopieren", icon: "stack", run: async () => { await Clip.write(link.href); toast("Link kopiert"); } });
    }
    e.preventDefault();
    CtxMenu.open(e.clientX, e.clientY, items);
  });
  // Strg+R / F5: Das Qt-Fenster lädt sonst nie neu (z. B. nach einem Update der Oberfläche)
  document.addEventListener("keydown", e => {
    if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "r")) { e.preventDefault(); location.reload(); }
  });
  AssetWatch.start();
  // Strg+V / Umschalt+Einfg: Das Qt-Fenster fügt nicht immer selbst ein – kommt kein „paste“, holt die App den Text
  let pasted = false;
  document.addEventListener("paste", () => { pasted = true; }, true);
  document.addEventListener("keydown", e => {
    const ed = e.target.closest?.("input:not([type=checkbox]):not([type=range]):not([type=file]), textarea");
    const combo = ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "v") || (e.shiftKey && e.key === "Insert");
    if (!ed || !combo || ed.readOnly || ed.disabled) return;
    pasted = false;
    setTimeout(async () => { if (pasted) return; const t = await Clip.read(); if (t) Clip.insert(ed, t); }, 120);
  }, true);
}

/* ================================================================= Player */
const Player = {
  audio: null, track: null, queue: [], qi: -1,
  init() {
    this.audio = $("#audio");
    const vol = store.get("volume", 0.8);
    this.audio.volume = vol; $("#pVol").value = vol;
    $("#pVol").oninput = e => { this.audio.volume = +e.target.value; store.set("volume", +e.target.value); };
    $("#pPlay").onclick = () => this.toggle();
    // Laufender Song: Cover/Titel öffnen ihn, Kopier-Knopf für „Interpret – Titel“, Rechtsklick für mehr
    ["#pCover", "#pTitle"].forEach(sel => $(sel).onclick = () => this.openSong());
    $("#pCopy").onclick = () => this.copy("both");
    $(".player-track").addEventListener("contextmenu", e => {
      if (!this.track) return;
      e.preventDefault(); e.stopPropagation();
      const sel = String(getSelection() || "").trim();
      CtxMenu.open(e.clientX, e.clientY, [
        { label: "Song öffnen", icon: "external", run: () => this.openSong() }, "-",
        ...(sel ? [{ label: "Markierung kopieren", icon: "copy", run: () => this.copy(null, sel) }] : []),
        { label: "Interpret – Titel kopieren", icon: "copy", run: () => this.copy("both") },
        { label: "Nur Titel kopieren", icon: "copy", run: () => this.copy("title") },
        { label: (this.track.artists || []).length > 1 ? "Nur Interpreten kopieren" : "Nur Interpret kopieren", icon: "copy", run: () => this.copy("artist") },
      ]);
    });
    $("#pPrev").onclick = () => this.prev();
    $("#pNext").onclick = () => this.skip();
    $("#pBar").onclick = e => {
      if (!this.audio.duration) return;
      const r = e.currentTarget.getBoundingClientRect();
      this.audio.currentTime = ((e.clientX - r.left) / r.width) * this.audio.duration;
    };
    this.audio.ontimeupdate = () => {
      const d = this.audio.duration || 30;
      $("#pFill").style.width = `${(this.audio.currentTime / d) * 100}%`;
      $("#pCur").textContent = fmtTime(this.audio.currentTime);
      $("#pDur").textContent = fmtTime(d);
    };
    ["play", "pause", "ended"].forEach(ev => this.audio.addEventListener(ev, () => this.sync()));
    this.audio.addEventListener("ended", () => this.next());
    this.audio.addEventListener("playing", () => DiscordUI.preview(this.track));
    this.audio.addEventListener("pause", () => { if (!this.audio.ended || this.qi < 0) DiscordUI.preview(null); });
    this.audio.onerror = () => {
      if (!this.track) return;
      if (this.qi >= 0) return this.next();
      if (Fallback.offerFor(this.track)) return;
      toast("Für diesen Song gibt es gerade keine Hörprobe", "err");
      $("#pTitle").textContent = this.track.title;
    };
  },
  songText(t, kind = "both") {
    const a = (t?.artists || []).join(", "), ti = t?.title || "";
    return kind === "title" ? ti : kind === "artist" ? a : [a, ti].filter(Boolean).join(" – ");
  },
  async copy(kind, text = null) {
    const v = text ?? this.songText(this.track, kind);
    if (!v) return;
    const ok = await Clip.write(v);
    ok ? toast(`Kopiert: ${v}`) : toast("Kopieren ging nicht", "err");
  },
  // Song aus der Bibliothek -> volle Song-Seite; sonst (z. B. aus Entdecken) eine kleine Song-Karte
  async openSong() {
    const t = this.track;
    if (!t) return;
    let r = null;
    try { r = await api("/api/track", { method: "POST", body: { track: t } }); } catch { /* nicht in der Bibliothek */ }
    if (r) openDrawer(async () => r); else songCard(t);
  },
  // Hörproben nacheinander (Playlist „Abspielen“/„Zufall“) – jede wird einzeln frisch vom Anbieter gestreamt
  playList(list, shuffle = false) {
    const l = list.filter(t => t?.preview_url);
    if (!l.length) return toast("Keine Hörproben in dieser Liste", "err");
    if (shuffle) for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    this.queue = l; this.qi = 0; this.track = null;
    this.play(l[0], true);
  },
  // Ende einer Hörprobe: nächster Song der Liste; am Listenende stoppen (Liste bleibt für Zurück erhalten)
  next() {
    if (this.qi < 0 || this.qi + 1 >= this.queue.length) { DiscordUI.preview(null); return this.nav(); }
    this.qi++; this.track = null;
    this.play(this.queue[this.qi], true);
  },
  skip() {
    if (this.qi < 0 || this.qi + 1 >= this.queue.length) return toast("Kein weiterer Song in dieser Liste");
    this.next();
  },
  prev() {
    if (!this.track) return;
    if (this.audio.currentTime > 3 || this.qi <= 0) { this.audio.currentTime = 0; return this.audio.play().catch(() => {}); }
    this.qi--; this.track = null;
    this.play(this.queue[this.qi], true);
  },
  nav() {
    $("#pPrev").disabled = !this.track;
    $("#pNext").disabled = !(this.qi >= 0 && this.qi + 1 < this.queue.length);
  },
  play(t, fromQueue = false, context = null) {
    if (!t?.preview_url) return toast("Für diesen Song gibt es keine Hörprobe", "err");
    if (this.track?.preview_url === t.preview_url) return this.toggle();
    if (!fromQueue) {   // einzelner Klick: Liste = alle Songs dieser Ansicht (für Vor/Zurück), sonst laufende Liste
      if (context?.length > 1) { this.queue = context; }
      const i = this.queue.findIndex(x => x.preview_url === t.preview_url);
      this.qi = i; if (i < 0) this.queue = [];
    }
    this.countAudio();
    this.track = t;
    const q = new URLSearchParams({ a: (t.artists || [])[0] || "", t: t.title || "" });
    if (!t.preview_url.startsWith("deezer:")) q.set("u", t.preview_url);   // sonst: Hörprobe bei Deezer suchen
    if (t.isrc) q.set("isrc", t.isrc);
    if (t.ids?.deezer) q.set("dz", t.ids.deezer);
    // AAC (Apple-Hörproben) kann nicht jedes Fenster abspielen – dann sucht der Server die Deezer-Hörprobe
    if (this.audio.canPlayType('audio/mp4; codecs="mp4a.40.2"')) q.set("aac", "1");
    $("#pTitle").textContent = "Lade Hörprobe …";
    const src = $("#pSrc"); src.classList.add("hidden");
    api(`/api/preview?${q}`).then(r => {
      if (this.track !== t) return;
      this.audio.src = r.url;                 // direkt vom Anbieter streamen – nichts wird gespeichert
      this.audio.play().catch(() => {});
      const s = PREVIEW_SRC[r.source];
      if (s) { src.textContent = s.text; src.href = s.link(t); src.classList.remove("hidden"); }
    }).catch(() => {
      if (this.track !== t) return;
      if (this.qi >= 0) return this.next();
      $("#pTitle").textContent = t.title;
      if (Fallback.offerFor(t)) return;
      toast("Für diesen Song gibt es gerade keine Hörprobe", "err");
    });
    this.audio.addEventListener("playing", () => { $("#pTitle").textContent = t.title; }, { once: true });
    $("#pArtist").textContent = (t.artists || []).join(", ");
    $("#pCover").style.backgroundImage = t.cover ? `url("${t.cover}")` : "";
    $("#pCopy").classList.remove("hidden"); $("#player").classList.add("has-track");
    $("#pPlay").disabled = false;
    this.nav();
  },
  // Datenverbrauch: geladene Sekunden × 128 kbit/s (Hörproben sind MP3/AAC um 128–256 kbit/s) – Schätzung
  countAudio() {
    try {
      const a = this.audio, b = a.buffered;
      if (a.src && b.length) Traffic.note(new URL(a.src).host, b.end(b.length - 1) * 16000, true);
    } catch { /* nichts geladen */ }
  },
  toggle() { if (!this.track) return; this.audio.paused ? this.audio.play().catch(() => {}) : this.audio.pause(); },
  isPlaying(url) { return url && this.track?.preview_url === url && !this.audio.paused; },
  sync() {
    $("#pPlay").innerHTML = icon(this.audio.paused ? "play" : "pause");
    $$("[data-play-url]").forEach(b => {
      const on = this.isPlaying(b.dataset.playUrl);
      b.classList.toggle("playing", on);
      const i = b.querySelector("i[data-icon]");
      if (i && i.dataset.icon !== (on ? "pause" : "play")) i.outerHTML = icon(on ? "pause" : "play");
    });
  },
};
// Pflicht-Hinweise der Anbieter (Apple: „provided courtesy of iTunes“ + Link in den Store; Deezer/Spotify: Quelle + Link)
const _q = t => encodeURIComponent(`${(t.artists || [])[0] || ""} ${t.title || ""}`.trim());
const PREVIEW_SRC = {
  deezer: { text: "Hörprobe: Deezer", link: t => t.ids?.deezer ? `https://www.deezer.com/track/${t.ids.deezer}` : `https://www.deezer.com/search/${_q(t)}` },
  apple: { text: "Hörprobe provided courtesy of iTunes", link: t => `https://music.apple.com/search?term=${_q(t)}` },
  spotify: { text: "Hörprobe: Spotify", link: t => t.ids?.spotify ? `https://open.spotify.com/track/${t.ids.spotify}` : `https://open.spotify.com/search/${_q(t)}` },
};
// Quelle eines Covers aus der Bildadresse (die App lädt Cover nur direkt beim Anbieter, speichert keine Bilder)
const COVER_HOSTS = [[/scdn\.co|spotifycdn/, "Spotify", t => t.ids?.spotify ? `https://open.spotify.com/track/${t.ids.spotify}` : `https://open.spotify.com/search/${_q(t)}`],
  [/dzcdn|deezer/, "Deezer", t => t.ids?.deezer ? `https://www.deezer.com/track/${t.ids.deezer}` : `https://www.deezer.com/search/${_q(t)}`],
  [/mzstatic|apple/, "Apple Music", t => `https://music.apple.com/search?term=${_q(t)}`],
  [/ytimg|youtube|ggpht/, "YouTube", t => t.ids?.youtube ? `https://www.youtube.com/watch?v=${t.ids.youtube}` : `https://www.youtube.com/results?search_query=${_q(t)}`],
  [/tidal/, "TIDAL", t => `https://tidal.com/search?q=${_q(t)}`],
  [/coverartarchive|musicbrainz/, "Cover Art Archive", () => "https://coverartarchive.org/"],
  [/lastfm|last\.fm|fastly/, "Last.fm", t => `https://www.last.fm/search?q=${_q(t)}`],
  [/sndcdn|soundcloud/, "SoundCloud", t => `https://soundcloud.com/search?q=${_q(t)}`]];
function coverSrc(t) {
  const hit = t?.cover && COVER_HOSTS.find(([re]) => re.test(t.cover));
  return hit ? `<a class="cover-src" href="${esc(hit[2](t))}" target="_blank" rel="noopener noreferrer" title="Bild vom Anbieter geladen, nicht gespeichert">Cover: ${hit[1]}</a>` : "";
}
// Externe Links im Desktop-Fenster: selbst im Standard-Browser öffnen (Qt/pywebview verschluckt sie je nach System)
const IN_APP_WINDOW = () => !!window.pywebview || navigator.userAgent.includes("QtWebEngine");
async function openExternal(url) {
  try {
    const r = await fetch("/api/open", { method: "POST", headers: { "Content-Type": "application/json", "X-Tunebridge": "1" }, body: JSON.stringify({ url }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
  } catch (e) {
    toast(`Browser ließ sich nicht öffnen – Link kopiert`, "err");
    Clip?.write?.(url);
  }
}
document.addEventListener("click", e => {
  const a = e.target.closest("a[href]");
  if (!a || e.defaultPrevented || !IN_APP_WINDOW()) return;
  const href = a.getAttribute("href");
  if (!/^https?:\/\//i.test(href)) return;
  e.preventDefault();
  openExternal(a.href);
}, true);
// Play-Buttons überall: data-play='{"preview_url":…}' – Delegation
document.addEventListener("click", e => {
  const b = e.target.closest("[data-play]");
  if (!b) return;
  e.stopPropagation();
  // Warteschlange für Vor/Zurück: alle Play-Knöpfe im selben Bereich (Dialog oder Seite), in Reihenfolge, ohne Doppelte
  const scope = b.closest("#modalBox, #drawerBody, #main") || document;
  const seen = new Set(), ctx = [];
  $$("[data-play]", scope).forEach(x => { try { const t = JSON.parse(x.dataset.play); if (t.preview_url && !seen.has(t.preview_url)) { seen.add(t.preview_url); ctx.push(t); } } catch { /* kaputt */ } });
  Player.play(JSON.parse(b.dataset.play), false, ctx);
});
const playAttr = t => t.preview_url
  ? `data-play="${esc(JSON.stringify({ title: t.title, artists: t.artists, cover: t.cover, preview_url: t.preview_url, isrc: t.isrc || null, ids: t.ids || {},
      ...(t.album ? { album: t.album } : {}), ...(t.artist_ids?.some(Boolean) ? { artist_ids: t.artist_ids } : {}) }))}" data-play-url="${esc(t.preview_url)}"`
  : "disabled";

/* ================================================================= Sidebar */
async function loadPrefs() {
  const p = await api("/api/prefs").catch(() => null);
  if (!p) return;
  S.prefs = p;
  const L = S.listen;
  L.mode = p.mode; L.seconds = p.seconds;
  L.source = p[`device_${p.mode}`] || p.mode;
  if (p.missing.includes(`device_${p.mode}`)) {
    toast("Gespeichertes Gerät ist gerade nicht angeschlossen – nutze Standard", "err");
    L.source = p.mode;
  }
}
function savePrefs(patch) {
  if (S.prefs) Object.assign(S.prefs, patch);
  api("/api/prefs", { method: "POST", body: patch }).catch(e => toast(e.message, "err"));
}

async function refreshMeta() {
  const [st, pls] = await Promise.all([api("/api/status"), api("/api/playlists")]);
  S.status = st; S.playlists = pls; TAXONOMY = st.taxonomy || {};
  Nav.counts.history = st.stats.recognitions || 0;
  Nav.counts.playlists = pls.filter(p => p.origin === "lokal").length;
  Inbox.badge();
  $("#plnames").innerHTML = pls.map(p => `<option value="${esc(p.name)}">`).join("");
  Nav.engines(); Nav.render();
}

/* Playlists sortieren: "" = A–Z, za, count (Größe), updated (zuletzt geändert), created (neueste zuerst) */
function sortPlaylists(list, by) {
  const l = [...list], abc = (a, b) => a.name.localeCompare(b.name, "de", { sensitivity: "base", numeric: true });
  const f = { za: (a, b) => -abc(a, b), count: (a, b) => (b.count || 0) - (a.count || 0) || abc(a, b),
    updated: (a, b) => (b.updated || 0) - (a.updated || 0) || abc(a, b), created: (a, b) => (b.created || 0) - (a.created || 0) || abc(a, b) }[by] || abc;
  return l.sort(f);
}
const PL_SORTS = [["", "Name A–Z"], ["za", "Name Z–A"], ["count", "Größe"], ["updated", "Zuletzt geändert"], ["created", "Neueste zuerst"]];
$("#sideSort")?.addEventListener("click", e => {
  e.stopPropagation();
  const cur = store.get("sideSort", ""), r = e.currentTarget.getBoundingClientRect();
  CtxMenu.open(r.left, r.bottom + 4, PL_SORTS.map(([v, l]) => ({ icon: v === cur ? "check" : "dot", label: l, run: () => { store.set("sideSort", v); refreshMeta(); } })));
});

/* „Techno – Hard Techno“ und „Techno – Peak Time“ gehören zusammen: Gruppen nach dem Teil vor dem Strich */
function plGroups(list, by = "") {
  const m = new Map();
  for (const p of list) {
    const [g, ...rest] = p.name.split(" – "), k = g.trim() || p.name;
    if (!m.has(k)) m.set(k, { name: k, items: [], count: 0, updated: 0, created: 0, top: [], covers: [] });
    const x = m.get(k); x.items.push({ ...p, sub: rest.join(" – ") });
    x.count += p.count || 0; x.updated = Math.max(x.updated, p.updated || 0); x.created = Math.max(x.created, p.created || 0);
  }
  for (const x of m.values()) {
    x.items = sortPlaylists(x.items, by);
    const big = [...x.items].sort((a, b) => b.count - a.count);
    x.top = big.find(p => p.top?.length)?.top || []; x.covers = big.flatMap(p => p.covers || []).slice(0, 4);
  }
  return sortPlaylists([...m.values()], by);
}
const plColor = p => p.top?.[0] ? genreColor(p.top[0][2], p.top[0][3]) : "var(--bg-4)";

/* ================================================================= Aufbau: Bereiche links, ihre Seiten klappen darunter auf */
const AREAS = [
  { id: "erkennen", name: "Erkennen", ic: "wave", pages: [["listen", "Jetzt erkennen"], ["history", "Verlauf"], ["tracklists", "Mix-Tracklists"]] },
  { id: "musik", name: "Meine Musik", ic: "stack", pages: [["playlists", "Playlists"], ["inbox", "Neu für dich"], ["dupes", "Doppelte Songs"], ["genredb", "Genres prüfen"], ["stats", "Statistik"]] },
  { id: "entdecken", name: "Entdecken", ic: "compass", pages: [["discover", "Stöbern"], ["similar", "Ähnliche Songs"], ["mix", "Mix erstellen"]] },
  { id: "dienste", name: "Dienste", ic: "grid", pages: [["services", "Konten"], ["links", "Link oder Datei"], ["transfer", "Übertragen"]] },
  { id: "teilen", name: "Teilen", ic: "share", pages: [["share", "Freunde"], ["directory", "Verzeichnis"]] },
];
const PAGE_NAME = Object.fromEntries(AREAS.flatMap(a => a.pages));
const Nav = {
  counts: { history: 0, playlists: 0, inbox: 0 }, groups: store.get("sideGroups", {}), shut: !!store.get("sidePlShut", false), fly: null,
  /* Zu welchem Bereich und welcher Seite gehört die Adresse? Werkzeuge und Dienst-Playlists liegen unter „Playlists“ */
  where(hash = location.hash) {
    const [path, qs] = (hash.slice(1) || "/listen").split("?"), v = path.split("/").filter(Boolean)[0] || "listen", q = new URLSearchParams(qs || "");
    if (v === "settings" || v === "backup") return ["einstellungen", v === "backup" ? "sicherung" : settingsPage(q.get("tab"))];
    if (v === "split" || v === "setplan") return ["musik", "playlists"];
    const svc = v === "services" ? q.get("svc") : null;
    if (svc) return svc.startsWith("friend-") ? ["teilen", "share"] : svc === "__all__" ? ["dienste", "services"] : ["link", "file", "__file__"].includes(svc) ? ["dienste", "links"] : ["musik", "playlists"];
    const a = AREAS.find(x => x.pages.some(p => p[0] === v));
    return a ? [a.id, v] : ["", v];
  },
  small() { return $(".app").classList.contains("side-min"); },
  num(page) {
    const n = this.counts[page]; if (!n) return "";
    return page === "inbox" ? `<em class="badge" title="${n} neue Songs warten auf dich">${n}</em>` : `<em>${n.toLocaleString("de-DE")}</em>`;
  },
  render() {
    const [area, page] = this.where(), small = this.small(), box = $("#nav"); if (!box) return;
    const link = (href, name, on, right = "", extra = "") => `<a href="${href}" class="${on ? "active" : ""}" ${on ? 'aria-current="page"' : ""} ${extra}>${name}${right}</a>`;
    box.innerHTML = AREAS.map(a => {
      const on = a.id === area, news = a.id === "musik" && this.counts.inbox;
      return `<a href="#/${a.pages[0][0]}" data-area="${a.id}" class="${on ? "active" : ""} ${news ? "has-new" : ""}" ${on ? 'aria-current="true"' : ""} ${small ? `title="${a.name}" aria-haspopup="menu"` : ""}>${icon(a.ic)}<span>${a.name}</span>${
        a.id === "erkennen" ? `<b class="live-dot" id="liveDot"></b>` : ""}${news && !on ? this.num("inbox") : ""}</a>`
        + (on ? `<div class="sub">${a.pages.map(([id, n]) => link(`#/${id}`, `<span>${n}</span>`, id === page, this.num(id))).join("")}</div>` : "");
    }).join("");
    $("#navSet").innerHTML = `<a href="#/settings" data-area="einstellungen" class="${area === "einstellungen" ? "active" : ""}" ${small ? `title="Einstellungen" aria-haspopup="menu"` : ""}>${icon("sliders")}<span>Einstellungen</span></a>`
      + (area === "einstellungen" ? `<div class="sub">${SETTING_PAGES.map(([id, n]) => link(`#/settings?tab=${id}`, `<span>${n}</span>`, id === page)).join("")}</div>` : "");
    liveDot(); this.playlists();
  },
  playlists() {
    const by = store.get("sideSort", ""), box = $("#sidePlaylists"), cur = decodeURIComponent((location.hash.match(/^#\/playlists\/([^?]+)/) || [])[1] || "");
    $("#sideSort").title = `Playlists sortieren – jetzt: ${PL_SORTS.find(x => x[0] === by)?.[1] || "A–Z"}`;
    $("#sidePlFold").setAttribute("aria-expanded", String(!this.shut)); box.classList.toggle("shut", this.shut);
    const groups = plGroups((S.playlists || []).filter(p => p.origin === "lokal"), by);
    const one = (p, name, cls = "") => `<a class="fold ${cls} ${p.name === cur ? "active" : ""}" href="#/playlists/${enc(p.name)}" title="${esc(p.name)}">${cls ? "" : `<span class="dot" style="background:${plColor(p)}"></span>`}<span class="n">${esc(name)}</span><em>${p.count}</em></a>`;
    box.innerHTML = groups.length ? groups.map(g => {
      if (g.items.length < 2) return one(g.items[0], g.items[0].name);
      const open = this.groups[g.name] ?? g.items.some(p => p.name === cur);
      return `<button type="button" class="fold" aria-expanded="${open}" data-grp="${esc(g.name)}"><span class="dot" style="background:${plColor(g)}"></span><span class="n">${esc(g.name)}</span><em>${g.count.toLocaleString("de-DE")}</em>${icon("chevron")}</button>`
        + (open ? g.items.map(p => one(p, p.sub || p.name, "in")).join("") : "");
    }).join("") : `<div class="side-empty">Noch keine Playlists. Sie entstehen, sobald du einen Song einsortierst.</div>`;
  },
  engines() {
    const has = S.status?.engines || [], w = Limits.wait("shazam"), ok = has.includes("shazam"), el = $("#engState"); if (!el) return;
    const all = [["shazam", "Shazam"], ["audd", "AudD"], ["acrcloud", "ACRCloud"]].map(([id, n]) => `${n} ${has.includes(id) ? "bereit" : "aus"}`).join(", ");
    const html = `<span class="d ${w ? "wait" : ok ? "on" : ""}"></span>${w ? `Shazam wartet ${w} s` : ok ? "Shazam bereit" : "Shazam aus"}`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.title = `Erkennungsdienste: ${all}${S.status?.host ? ` · Rechner: ${S.status.host}` : ""}`;
  },
  /* eingeklappte Leiste: Seiten des Bereichs als Menü neben dem Symbol */
  open(a) {
    const same = this.fly?.dataset.area === a.dataset.area; this.close(); if (same) return;
    const id = a.dataset.area, set = id === "einstellungen", A = AREAS.find(x => x.id === id), [, page] = this.where();
    const r = a.getBoundingClientRect(), o = $(".app").getBoundingClientRect(), z = o.width / $(".app").offsetWidth || 1, el = document.createElement("div");
    el.className = "menu"; el.dataset.area = id; el.setAttribute("role", "menu"); el.setAttribute("aria-label", set ? "Einstellungen" : A.name);
    el.innerHTML = `<div class="menu-h">${set ? "Einstellungen" : A.name}</div>` + (set ? SETTING_PAGES.map(([p, n]) => [`settings?tab=${p}`, n, p]) : A.pages.map(([p, n]) => [p, n, p]))
      .map(([h, n, p]) => `<a role="menuitem" href="#/${h}" class="${p === page ? "cur" : ""}">${n}${this.num(p)}</a>`).join("");
    $(".app").append(el); this.fly = el;
    el.style.left = `${(r.right - o.left) / z + 8}px`; el.style.top = `${Math.max(8, Math.min((r.top - o.top) / z - 6, $(".app").offsetHeight - el.offsetHeight - 8))}px`;
    $("a", el).focus();
  },
  close() { this.fly?.remove(); this.fly = null; },
  init() {
    const area = e => { const a = e.target.closest("a[data-area]"); if (a && this.small()) { e.preventDefault(); e.stopPropagation(); this.open(a); } };
    $("#nav").addEventListener("click", area); $("#navSet").addEventListener("click", area);
    // „Jetzt erkennen“ beginnt wieder beim Kreis (außer es läuft gerade); ein Klick auf die offene Seite lädt sie neu
    $("#nav").addEventListener("click", e => {
      const a = e.target.closest("a"), L = S.listen; if (!a || e.defaultPrevented) return;
      if (a.getAttribute("href") === "#/listen" && !L.busy && !(L.auto && L.running)) { L.current = null; L.msg = null; }
      if (a.hash === (location.hash || "#/listen")) { e.preventDefault(); route(); }
    });
    document.addEventListener("click", e => { if (this.fly && !e.target.closest(".menu a")) this.close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && this.fly) { const id = this.fly.dataset.area; this.close(); $(`a[data-area="${id}"]`)?.focus(); } });
    $("#sidePlFold").onclick = () => { this.shut = !this.shut; store.set("sidePlShut", this.shut); this.playlists(); };
    $("#sidePlaylists").addEventListener("click", e => {
      const b = e.target.closest("[data-grp]"); if (!b) return;
      this.groups[b.dataset.grp] = b.getAttribute("aria-expanded") !== "true"; store.set("sideGroups", this.groups); this.playlists();
    });
    addEventListener("hashchange", () => this.close());
  },
};
const markNav = () => Nav.render();
const liveDot = () => $("#liveDot")?.classList.toggle("on", !!(S.listen.busy || (S.listen.auto && S.listen.running)));

/* Verbundene Konten und ihre Playlists – genutzt von Playlists, Suche und Übertragen */
const SideSvc = {
  list: [], pls: {}, loaded: false,
  async load(list) {
    try { list = list || await api("/api/services"); } catch { list = []; }
    this.list = list.filter(s => s.ready && s.account);
    this.loaded = true;
  },
  async fetch(sid, fresh = false) {
    if (Array.isArray(this.pls[sid]) && !fresh) return this.pls[sid];
    if (this.pls[sid] instanceof Promise) return this.pls[sid];
    this.pls[sid] = api(`/api/services/${sid}/playlists${fresh ? "?refresh=1" : ""}`);
    try { this.pls[sid] = await this.pls[sid]; } catch (e) { this.pls[sid] = { error: e.message }; }
    return this.pls[sid];
  },
};
const svcPlHref = (sid, p) => `#/services?svc=${sid}&view=${encodeURIComponent(p.id)}&name=${encodeURIComponent(p.name)}`;

/* ================================================================= Track-Detail (wiederverwendbar) */
function coverHtml(t, size = "") {
  const img = t.cover ? `<img class="cover" src="${esc(t.cover)}" alt="">` : `<div class="cover cover--ph">${icon("disc")}</div>`;
  return `<div class="cover-col"><div class="cover-wrap ${size}">${img}${t.preview_url ? `<button class="cover-play" ${playAttr(t)} aria-label="Hörprobe">${icon("play")}</button>` : ""}</div>${coverSrc(t)}</div>`;
}

/* Hinweis nur als Icon – der Text erscheint beim Drüberfahren (oder per Tastatur-Fokus) */
const tip = (text, ic = "info") => `<span class="tip" tabindex="0" role="note" aria-label="${esc(text)}" data-tip="${esc(text)}">${icon(ic)}</span>`;
const Tip = {
  el: null,
  show(t) {
    if (!this.el) { this.el = document.createElement("div"); this.el.className = "tip-pop"; document.body.append(this.el); }
    this.el.textContent = t.dataset.tip; this.el.classList.add("on");
    const z = uiScale(), r = t.getBoundingClientRect(), w = this.el.offsetWidth, h = this.el.offsetHeight;
    const x = Math.max(8, Math.min(innerWidth / z - w - 8, (r.left + r.width / 2) / z - w / 2));
    const y = r.top / z - h - 8 < 8 ? r.bottom / z + 8 : r.top / z - h - 8;
    this.el.style.left = `${x}px`; this.el.style.top = `${y}px`;
  },
  hide() { this.el?.classList.remove("on"); },
};
document.addEventListener("mouseover", e => { const t = e.target.closest?.(".tip"); if (t) Tip.show(t); });
document.addEventListener("mouseout", e => { if (e.target.closest?.(".tip")) Tip.hide(); });
document.addEventListener("focusin", e => { const t = e.target.closest?.(".tip"); if (t) Tip.show(t); });
document.addEventListener("focusout", e => { if (e.target.closest?.(".tip")) Tip.hide(); });

/* Song-Ansicht (Erkennen & Song-Details): vier Karten mit ihren Bereichen. Reihenfolge und Ausgeblendetes merkt sich die App */
const SongLayout = {
  TABS: [["sort", "Einsortieren", ["sort"]], ["open", "Anhören & kaufen", ["links", "buy", "player"]],
    ["more", "Ähnliches", ["similar", "versions", "mix"]], ["artist", "Künstler", ["artist"]]],
  SECS: { sort: ["Einsortieren", "stack"], links: ["Bei Diensten öffnen", "listen"], buy: ["Kaufen", "download"], player: ["Offizieller Player", "play"],
    similar: ["Ähnliche Songs", "compass"], versions: ["Remixe & Versionen", "disc"], mix: ["Mixbar aus deinen Playlists", "shuffle"], artist: ["Künstler", "mic"] },
  OLD: "links,buy,player,artist,ai,sort,similar,versions,mix",       // Reihenfolge bis v0.14, wenn nie geändert
  get() {
    const d = store.get("songLayout", {}) || {}, ids = Object.keys(this.SECS), saved = Array.isArray(d.order) ? d.order : [];
    const own = saved.join() === this.OLD ? [] : saved.filter(id => ids.includes(id)), order = [...own, ...ids.filter(id => !own.includes(id))];
    return { hidden: (Array.isArray(d.hidden) ? d.hidden : []).filter(id => ids.includes(id) || id === "ai"),
      tabs: this.TABS.map(([id, name, secs]) => ({ id, name, secs: order.filter(s => secs.includes(s)) })).sort((a, b) => order.indexOf(a.secs[0]) - order.indexOf(b.secs[0])) };
  },
  dialog(onSave) {
    let l = this.get();
    const sw = id => `<label class="switch" title="Anzeigen"><input type="checkbox" data-show="${id}" ${l.hidden.includes(id) ? "" : "checked"} aria-label="Anzeigen"><span class="track"></span></label>`;
    const mv = (key, i, n, name) => `<button class="icon-btn" data-up="${key}" ${i === 0 ? "disabled" : ""} aria-label="${name} nach oben" title="Nach oben">${icon("chevron")}</button>
      <button class="icon-btn sl-down" data-down="${key}" ${i === n - 1 ? "disabled" : ""} aria-label="${name} nach unten" title="Nach unten">${icon("chevron")}</button>`;
    const draw = box => {
      $("#slList", box).innerHTML = l.tabs.map((t, i) => `<li class="sl-row sl-tab ${t.secs.every(s => l.hidden.includes(s)) ? "off" : ""}"><span>${t.name}</span>${mv(`t${i}`, i, l.tabs.length, t.name)}${t.secs.length < 2 ? sw(t.secs[0]) : `<i class="sl-gap"></i>`}</li>`
        + (t.secs.length < 2 ? "" : t.secs.map((s, k) => `<li class="sl-row sl-in ${l.hidden.includes(s) ? "off" : ""}">${icon(this.SECS[s][1])}<span>${this.SECS[s][0]}</span>${mv(`s${i}.${k}`, k, t.secs.length, this.SECS[s][0])}${sw(s)}</li>`).join(""))).join("")
        + `<li class="sl-row sl-ai ${l.hidden.includes("ai") ? "off" : ""}">${icon("sparkle")}<span>Hinweis auf KI-Musik beim Song</span>${sw("ai")}</li>`;
      hydrateIcons(box);
      const move = (key, d) => {
        const [a, b] = key.slice(1).split(".").map(Number), list = key[0] === "t" ? l.tabs : l.tabs[a].secs, i = key[0] === "t" ? a : b;
        [list[i], list[i + d]] = [list[i + d], list[i]]; draw(box);
      };
      $$("[data-up]", box).forEach(b => b.onclick = () => move(b.dataset.up, -1));
      $$("[data-down]", box).forEach(b => b.onclick = () => move(b.dataset.down, 1));
      $$("[data-show]", box).forEach(c => c.onchange = () => { l.hidden = c.checked ? l.hidden.filter(x => x !== c.dataset.show) : [...l.hidden, c.dataset.show]; draw(box); });
    };
    modal({ title: "Ansicht anpassen", confirm: "Speichern",
      body: `<p class="cell-sub sl-intro" style="margin:0 0 10px">Reihenfolge der Karten und Bereiche unter dem Song. Die oberste Karte ist als erste offen. Was du ausschaltest, wird nicht angezeigt.</p>
        <ul class="sl-list" id="slList"></ul><button class="btn btn--sm btn--ghost" id="slReset" style="margin-top:10px">${icon("repeat")}Standard wiederherstellen</button>`,
      onConfirm: () => { store.set("songLayout", { order: l.tabs.flatMap(t => t.secs), hidden: l.hidden }); toast("Ansicht gespeichert"); onSave?.(); } });
    const box = $("#modalBox"); draw(box);
    $("#slReset", box).onclick = () => { l = { hidden: [], tabs: this.TABS.map(([id, name, secs]) => ({ id, name, secs: [...secs] })) }; draw(box); };
  },
};

const SongView = {
  id: r => r.id != null ? `r${r.id}` : r.key || r.track?.title || "",
  /* Kopf: Cover, Titel, die wichtigsten Knöpfe – alles Weitere hinter „Mehr“ */
  top(r) {
    const t = r.track, x = r.extra || {}, inPl = r.in_playlists || [], best = (r.suggestions || [])[0];
    const meta = [t.album, x.label, x.year].filter(Boolean).map(esc).join("  ·  ");
    const chips = [t.genre || !t.niche ? genreChip(t.genre, null) : "", t.subgenre ? genreChip(t.genre, t.subgenre) : "",
      t.niche ? `<span class="chip chip--niche" title="Spezifischstes Genre (Katalog mit ~6 400 Genres)" style="--g:${genreColor(t.genre, t.subgenre || t.niche)}"><span class="dot" style="background:var(--g)"></span>${esc(t.niche)}</span>` : "",
      x.bpm ? `<span class="chip num">${Math.round(x.bpm)} BPM</span>` : "",
      x.genre_source === "bpm" ? `<span class="chip chip--warn">Genre über BPM geschätzt</span>` : "",
      x.genre_source === "llm" ? `<span class="chip chip--warn">Subgenre vom LLM</span>` : "",
      x.genre_source === "llm_genre" ? `<span class="chip chip--warn">Genre vom LLM geschätzt</span>` : "",
      x.genre_source === "soundcloud" ? `<a class="chip" href="${esc(x.links?.soundcloud || "https://soundcloud.com")}" target="_blank" rel="noopener" title="So hat es der Künstler beim Hochladen angegeben. Öffnet den Song bei SoundCloud">Genre laut SoundCloud</a>` : "",
      x.genre_source === "soundcloud_artist" ? `<span class="chip chip--warn" title="Zu diesem Song hat der Künstler bei SoundCloud kein genaues Genre angegeben. Geschätzt nach seinen übrigen Songs dort">Genre geschätzt</span>` : "",
      t.genre === "Electronic" ? `<span class="chip chip--warn">nur grob bekannt</span>` : "",
      x.genre_source === "eigene Einordnung" ? `<span class="chip chip--own" title="Von dir festgelegt – gilt vor allem anderen">${icon("check")}deine Einordnung</span>` : "",
      x.genre_source === "Gemeinschafts-Datenbank" ? `<span class="chip chip--own" title="Aus der Gemeinschafts-Datenbank (signiert, ${x.genredb?.votes || "mehrere"} Stimmen)">${icon("stack")}Gemeinschaft</span>` : "",
      SongLayout.get().hidden.includes("ai") ? "" : aiChip(x.ai),
      x.version ? `<span class="chip chip--version" title="${x.speed ? "Erst nach Tempo-Korrektur erkannt – angezeigt wird das Original" : "Version laut Titel – Genre & Empfehlungen vom Original"}">${icon("wave")}${esc(x.version)}</span>` : ""].join("");
    const engines = x.engines?.[0] === "player" ? `Titel laut ${x.shared ? "SoundCloud" : "deinem Player"}` : x.engines?.length ? `Erkannt von ${x.engines.map(linkName).join(", ")}${x.agreement > 1 ? ` · ${x.agreement} Dienste einig` : ""}` : "";
    const origin = x.local ? `Lokal wiedererkannt – keine Online-Abfrage` : x.cached ? `Infos aus dem Song-Speicher (Stand ${new Date(x.cached * 1000).toLocaleDateString("de-DE")}) – keine Online-Abfrage` : "";
    const unsure = r.id != null && x.unsure ? `<div class="notice unsure-box">${icon("info")}<div><b>Unsicherer Treffer: stimmt das?</b> Nur Shazam hat ihn gefunden, und nur mit Tempo-Abweichung. Das passiert bei Slowed- und Sped-up-Versionen oder wenn ein ähnlicher Song gemeint ist.
        <div class="btn-row"><button class="btn btn--sm btn--primary" data-verdict="1" title="Merkt sich diese Stelle lokal – nächstes Mal ohne Shazam-Anfrage">${icon("check")}Stimmt</button><button class="btn btn--sm btn--ghost" data-verdict="0" title="Aus dem Verlauf entfernen">Falsch</button></div></div></div>` : "";
    const ai = !SongLayout.get().hidden.includes("ai") && AI_STATUS[x.ai?.status] ? `<div class="ai-mark">${aiMarkHtml(x.ai)}</div>` : "";
    const main = inPl.length ? `<button class="btn btn--in" data-role="pick" title="${esc(inPl.join(", "))}">${icon("check")}<span>Liegt in „${esc(inPl[0])}“${inPl.length > 1 ? ` und ${inPl.length - 1} mehr` : ""}</span></button>`
      : best ? `<button class="btn btn--primary" data-add="${esc(best.playlist)}" title="${esc(best.reason || "")}">${icon("plus")}<span>${best.new ? `Neue Playlist „${esc(best.playlist)}“` : `In „${esc(best.playlist)}“ legen`}</span></button>`
      : `<button class="btn btn--primary" data-role="pick">${icon("plus")}In Playlist legen</button>`;
    return `${unsure}<div class="song-head">${coverHtml(t)}<div style="min-width:0">
        ${engines || origin || x.alternatives?.length ? `<div class="song-kicker">${esc(engines)}${origin ? tip(origin, "check") : ""}${x.alternatives?.length ? tip(`Andere Dienste meinten: ${x.alternatives.join("; ")}`, "info") : ""}</div>` : ""}
        <h2>${esc(t.title)}</h2><p>${esc(t.artists.join(", "))}</p>${meta ? `<div class="song-meta">${meta}</div>` : ""}
        <div class="song-chips">${chips}</div>
        <div class="song-acts">${main}
          ${t.preview_url ? `<button class="btn" ${playAttr(t)}>${icon("play")}Reinhören</button>`
            : `<button class="btn" data-role="fbplay" title="Keine Hörprobe bei Deezer oder Apple – als Ersatz der offizielle YouTube- oder Spotify-Player">${icon("play")}Reinhören</button>`}
          <button class="btn" data-role="songmenu" aria-haspopup="menu" aria-expanded="false">Mehr${icon("chevron")}</button></div>${ai}</div></div>`;
  },
  sort(r, all) {
    const inPl = r.in_playlists || [], sug = r.suggestions || [], own = inPl.filter(p => !sug.some(s => s.playlist === p));
    const rows = [...own.map(p => sugRow({ playlist: p, score: null, reason: "bereits einsortiert" }, true)), ...sug.map(s => sugRow(s, inPl.includes(s.playlist)))];
    const n = all ? rows.length : Math.max(3, own.length + 1), rest = rows.length - n;
    return `<div class="sug-list">${rows.slice(0, n).join("") || `<div class="cell-sub" style="padding:4px 12px">Noch keine passende Playlist. Leg einfach eine an.</div>`}</div>
      ${rest > 0 ? `<button class="btn btn--sm btn--ghost" data-role="allsug">${rest === 1 ? "1 weiterer Vorschlag" : `${rest} weitere Vorschläge`}</button>` : ""}
      <div class="add-row"><input class="input" data-role="newpl" list="plnames" placeholder="Andere oder neue Playlist …" aria-label="Andere oder neue Playlist">
        <button class="btn" data-role="addpl">${icon("plus")}Hinzufügen</button></div>`;
  },
  html(r) {
    const l = SongLayout.get(), hid = s => l.hidden.includes(s), known = r.id != null || r.key;
    const parts = {
      sort: this.sort(r),
      links: `<div class="open-grid" data-role="links">${PLATFORM_IDS.map(() => `<span class="otile otile--sk"></span>`).join("")}</div>`,
      buy: `<details class="det-card det-fold" ${store.get("buyOpen", false) ? "open" : ""}><summary class="det-h">${icon("download")}<b>Kaufen</b><span class="det-legend">beste Qualität zuerst, ohne Provision</span><i class="det-chev">${icon("chevron")}</i></summary><div data-role="buy">${skelBuy()}</div></details>`,
      player: `<section class="det-card hidden" data-role="embeds"><div class="det-h">${icon("play")}<b>Offizieller Player</b><span class="det-legend">lädt erst nach deinem Klick</span></div>
        <div class="emb-tabs" data-role="embtabs"></div><div class="emb-box" data-role="embbox"></div></section>`,
      similar: `<div data-role="similar"></div>`, versions: `<div data-role="versions"></div>`, mix: known ? `<div data-role="mix"></div>` : "",
      artist: `<div data-role="artist"></div>`,
    };
    return `<div class="song-view"><div data-role="top">${this.top(r)}</div>
      <div class="ptabs" role="tablist">${l.tabs.map(t => `<button type="button" role="tab" data-stab="${t.id}" ${t.secs.every(s => hid(s) || !parts[s]) ? "hidden" : ""}>${t.name}</button>`).join("")}</div>
      ${l.tabs.map(t => `<div class="stab" role="tabpanel" data-tab="${t.id}" hidden>${t.id === "more"
        ? `<div class="segmented" role="tablist">${t.secs.filter(s => parts[s]).map(s => `<button type="button" role="tab" data-mseg="${s}" title="${SongLayout.SECS[s][0]}" ${hid(s) ? "hidden" : ""}>${{ versions: "Remixe", mix: "Mixbar" }[s] || SongLayout.SECS[s][0]}</button>`).join("")}</div>` : ""}${
        t.secs.filter(s => parts[s]).map(s => `<div class="lsec" data-sec="${s}" ${t.id === "more" || hid(s) ? "hidden" : ""}>${parts[s]}</div>`).join("")}</div>`).join("")}</div>`;
  },
  /* after(r): der Aufrufer merkt sich den neuen Stand. Beim selben Song werden nur Kopf und „Einsortieren“ erneuert –
     geladene Karten (ähnliche Songs, laufender Player) bleiben stehen. */
  show(root, r, after) {
    const id = this.id(r), same = root._song === id && $(".song-view", root);
    root._r = r;
    if (same) { $("[data-role=top]", root).innerHTML = this.top(r); $("[data-sec=sort]", root).innerHTML = this.sort(r, root._all); }
    else {
      root._song = id; root._all = false; root._links = null; root.innerHTML = this.html(r);
      $$("[data-stab]", root).forEach(b => b.onclick = () => this.open(root, b.dataset.stab));
      $$("[data-mseg]", root).forEach(b => b.onclick = () => this.seg(root, b.dataset.mseg));
      const fold = $(".det-fold", root); if (fold) fold.ontoggle = () => store.set("buyOpen", fold.open);   // aufgeklappt lassen, wenn man es so mag
      const first = $("[data-stab]:not([hidden])", root); if (first) this.open(root, first.dataset.stab);
    }
    hydrateIcons(root); this.bind(root, r, (nr, full) => { if (full) root._song = null; after?.(nr); this.show(root, nr, after); });
    Player.sync();
  },
  /* Karte öffnen; geladen wird sie erst beim ersten Öffnen (vorher geht nichts ins Internet) */
  open(root, id) {
    $$("[data-stab]", root).forEach(b => { const on = b.dataset.stab === id; if (on) b.hidden = false; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    $$(".stab", root).forEach(p => p.hidden = p.dataset.tab !== id);
    const p = $(`.stab[data-tab="${id}"]`, root); if (!p) return Promise.resolve();
    return p._full ||= this.fill(root, id);
  },
  async fill(root, id) {
    const r = root._r;
    if (id === "artist") return ArtistMore.load(root, r);
    if (id === "more") { const s = $("[data-mseg]:not([hidden])", root); return s && this.seg(root, s.dataset.mseg); }
    if (id !== "open") return;
    const bb = $("[data-role=buy]", root);   // Kauf-Links entstehen lokal, ohne Online-Abfrage
    api(`/api/buy?${r.id != null ? `id=${r.id}` : new URLSearchParams({ artist: r.track.artists[0] || "", title: r.track.title })}`)
      .then(shops => { bb.innerHTML = buyHtml(shops); hydrateIcons(bb); }).catch(e => { bb.innerHTML = `<div class="cell-sub">${esc(e.message)}</div>`; });
    await loadLinks(root, r);
  },
  seg(root, s) {
    $$("[data-mseg]", root).forEach(b => { const on = b.dataset.mseg === s; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    $$(".stab[data-tab=more] .lsec", root).forEach(x => x.hidden = x.dataset.sec !== s);
    const box = $(`[data-role=${s}]`, root);
    return box._full ||= ({ similar: loadSimilar, versions: loadVersions, mix: loadMix })[s](box, root._r);
  },
  bind(root, r, change) {
    const ident = r.id != null ? { id: r.id } : { key: r.key };
    const update = async (path, playlist, msg) => {
      try {
        const nr = await api(path, { method: "POST", body: { ...ident, playlist } });
        toast(msg.replace("%s", playlist)); change({ ...r, ...nr, extra: nr.extra || r.extra }); refreshMeta();
      } catch (e) { toast(e.message, "err"); }
    };
    const add = p => p && update("/api/assign", p, "Zu „%s“ hinzugefügt"), inp = $("[data-role=newpl]", root);
    $$("[data-add]", root).forEach(b => b.onclick = () => add(b.dataset.add));
    $$("[data-un]", root).forEach(b => b.onclick = () => update("/api/unassign", b.dataset.un, "Aus „%s“ entfernt"));
    $("[data-role=addpl]", root).onclick = () => add(inp.value.trim());
    inp.onkeydown = e => { if (e.key === "Enter") add(inp.value.trim()); };
    const all = $("[data-role=allsug]", root); if (all) all.onclick = () => { root._all = true; change(r); };
    const pick = $("[data-role=pick]", root);
    if (pick) pick.onclick = () => { this.open(root, "sort"); $("[data-sec=sort]", root).hidden = false; if (!(r.in_playlists || []).length) inp.focus(); };
    const fb = $("[data-role=fbplay]", root);
    if (fb) fb.onclick = () => this.open(root, "open").then(() => Fallback.run(root, r, root._links || [], true));
    Fallback.cur = { root, r };
    $$("[data-verdict]", root).forEach(b => b.onclick = () => this.verdict(root, r, b.dataset.verdict === "1", change));
    $$("[data-aimark]", root).forEach(b => b.onclick = () => this.mark(r, b.dataset.aimark || null, change));
    $("[data-role=songmenu]", root).onclick = e => CtxMenu.menu(e.currentTarget, this.menu(r, change));
  },
  menu(r, change) {
    const x = r.extra || {}, t = r.track, known = r.id != null || r.key, listen = /^#\/listen|^$/.test(location.hash);
    return [
      known && { label: "Genre festlegen …", icon: "pencil", hint: "Gilt sofort und geht allem anderen vor", run: () => GenreDB.pick(t.genre, t.subgenre, `${esc(t.artists.join(", "))} – ${esc(t.title)}`, async (g, sub) => {
        const v = await api("/api/genredb/vote", { method: "POST", body: { id: r.id ?? null, key: r.id == null ? r.key : null, genre: g, subgenre: sub } });
        toast(`Gespeichert: ${v.subgenre || v.genre}`);
        change({ ...r, track: { ...t, genre: v.genre, subgenre: v.subgenre, niche: v.genre === t.genre ? t.niche : null }, extra: { ...x, genre_source: "eigene Einordnung" } });
      }) },
      { label: "KI-Analyse", icon: "sparkle", hint: "Einschätzung der gewählten KI", run: () => { toast("KI analysiert den Song …"); return AI.analyzeTrack(r.id != null ? { id: r.id } : { track: { artist: t.artists.join(", "), title: t.title, album: t.album, tags: Object.keys(t.tags || {}), genre: t.genre, subgenre: t.subgenre } }); } },
      r.id != null && { label: "Infos neu laden", icon: "repeat", hint: "Genre, Cover, Hörprobe und Links online nachschlagen", run: async () => { toast("Lädt …"); const nr = await api(`/api/recognition/${r.id}/refresh`, { method: "POST" }); toast("Infos neu geladen"); change(nr, true); } },
      x.local && listen && { label: "Online noch einmal prüfen", icon: "wave", hint: "Nimmt neu auf und fragt Shazam", run: () => listenOnce({ force: true }) },
      x.links?.shazam && { label: "Bei Shazam öffnen", icon: "external", run: () => openExternal(x.links.shazam) }, "-",
      { label: "Interpret und Titel kopieren", icon: "copy", run: () => Player.copy(null, Player.songText(t)) },
      { label: "KI-Musik? …", icon: "sparkle", hint: x.ai?.text || "Noch kein Hinweis", run: () => this.markDialog(r, change) },
      { label: "Ansicht anpassen …", icon: "sliders", run: () => SongLayout.dialog(() => change(r, true)) }, "-",
      r.id != null && !x.confirmed && { label: "Falsch erkannt – entfernen", icon: "x", bad: true, hint: "Nimmt ihn aus dem Verlauf und vergisst den Fingerabdruck", run: () => this.verdict(null, r, false, change) },
    ];
  },
  async mark(r, mark, change) {
    try {
      const st = await api("/api/ai-mark", { method: "POST", body: { ...(r.id != null ? { id: r.id } : { track: { title: r.track.title, artists: r.track.artists } }), mark } });
      change({ ...r, extra: { ...r.extra, ai: st } }); toast(mark ? "Markierung gespeichert" : "Markierung entfernt");
    } catch (e) { toast(e.message, "err"); }
  },
  markDialog(r, change) {
    const a = r.extra?.ai, cur = { markiert_ki: "ki", markiert_mensch: "mensch" }[a?.status] || "";
    modal({ title: "KI-Musik?", text: esc(`${r.track.artists.join(", ")} – ${r.track.title}`), confirm: "Speichern",
      body: [["", "Automatisch einschätzen", cur ? "Verwirft deine Markierung" : `${a?.text || "Noch kein Hinweis gefunden"}${a?.quellen?.length ? ` (${a.quellen.join(", ")})` : ""}`],
        ["ki", "Das ist KI-Musik", "Du weißt, dass dieser Song KI-generiert ist"], ["mensch", "Keine KI-Musik", "Du weißt, dass echte Menschen ihn gemacht haben"]]
        .map(([v, b, s]) => `<label class="choice"><input type="radio" name="aim" value="${v}" ${v === cur ? "checked" : ""}><div><b>${b}</b><span>${esc(s)}</span></div></label>`).join(""),
      onConfirm: box => { const v = $("input[name=aim]:checked", box).value; if (v !== cur) return this.mark(r, v || null, change); } });
  },
  async verdict(root, r, ok, change) {
    try {
      const nr = await api(`/api/recognition/${r.id}/verdict`, { method: "POST", body: { ok } });
      if (ok) { toast(nr.learned ? "Gemerkt – nächstes Mal erkennt die App diese Stelle ohne Shazam" : "Bestätigt"); return change(nr); }
      toast("Aus dem Verlauf entfernt");
      $$(`.row[data-id="${r.id}"]`).forEach(x => x.remove());
      const L = S.listen;
      if (L.current?.id === r.id) {
        L.current = null; L.lastKey = null; L.msg = ["Falsch erkannt – entfernt", "Nochmal versuchen, gern an einer anderen Stelle des Songs"];
        L.tempoOffer = true; L.longOffer = L.seconds < 20; drawListen();
      }
      closeDrawer(); refreshMeta();
    } catch (e) { toast(e.message, "err"); }
  },
};

function sugRow(s, inside) {
  const [g, sub] = guessGenreFromName(s.playlist);
  const col = g ? genreColor(g, sub) : null;
  return `<div class="sug">
    <div class="sug-ico" ${col ? `style="--g:${col}"` : ""}>${icon(s.new ? "sparkle" : "stack")}</div>
    <div style="min-width:0"><div class="sug-name">${s.new ? "Neu: " : ""}${esc(s.playlist)}</div>
      <div class="sug-why">${esc(s.reason || (s.new ? "passende Genre-Playlist anlegen" : ""))}${s.origin && s.origin !== "lokal" ? " · " + esc(s.origin) : ""}</div></div>
    ${s.score != null && !s.new ? `<div class="meter-wrap"><div class="meter"><b style="width:${Math.round(s.score * 100)}%"></b></div>${Math.round(s.score * 100)} % passend</div>` : "<div></div>"}
    ${inside ? `<button class="btn btn--sm btn--added" data-un="${esc(s.playlist)}" title="Wieder entfernen">${icon("check")}Drin</button>`
             : `<button class="btn btn--sm" data-add="${esc(s.playlist)}">${icon("plus")}Hinzufügen</button>`}
  </div>`;
}

function guessGenreFromName(name) {
  const n = name.toLowerCase();
  for (const g of Object.keys(GENRE_COLORS)) {
    if (n.startsWith(g.toLowerCase())) { const sub = name.split(" – ")[1]; return [g, sub || null]; }
  }
  const aliases = { "dnb": "Drum & Bass", "drum": "Drum & Bass", "liquid": "Drum & Bass", "neuro": "Drum & Bass", "jungle": "Drum & Bass",
    "dubstep": "Dubstep", "riddim": "Dubstep", "house": "House", "techno": "Techno", "trance": "Trance", "hardstyle": "Hardstyle / Hardcore", "garage": "UK Garage / Bass" };
  for (const [a, g] of Object.entries(aliases)) if (n.includes(a)) return [g, null];
  return [null, null];
}

const PLATFORM_IDS = ["spotify", "applemusic", "youtubemusic", "youtube", "tidal", "soundcloud", "deezer", "beatport", "bandcamp"];
const PLATFORM_COLORS = { spotify: "#1ed760", applemusic: "#fa5a6e", youtubemusic: "#ff4e45", youtube: "#ff4e45", tidal: "#e8e8e8",
  soundcloud: "#ff7a2f", deezer: "#a238ff", beatport: "#01ff95", bandcamp: "#41a6c3" };
// Dienste nur mit Namen + Farbpunkt, nie mit Logo/Markenzeichen: Abzeichen = eigenes neutrales Symbol (direkt: anhören, sonst suchen)
const platformBadge = l => icon(l.direct === false ? "search" : "listen");
const _linkCache = new Map();
async function loadLinks(root, r) {
  const box = $("[data-role=links]", root), q = r.id != null ? `id=${r.id}` : `key=${encodeURIComponent(r.key)}`;
  try {
    if (!_linkCache.has(q)) _linkCache.set(q, api(`/api/links?${q}`));
    const list = await _linkCache.get(q);
    if (root._r !== r && SongView.id(root._r) !== SongView.id(r)) return;   // inzwischen ein anderer Song
    root._links = list;
    box.innerHTML = [...list].sort((a, b) => (b.direct ? 1 : 0) - (a.direct ? 1 : 0)).map(l => `<a class="otile ${l.direct ? "" : "otile--search"}" style="--pc:${PLATFORM_COLORS[l.id] || "#888"}"
      href="${esc(l.url)}" target="_blank" rel="noopener" title="${l.direct ? `Direkt in ${esc(l.name)} öffnen` : `Auf ${esc(l.name)} suchen – kein direkter Link bekannt`}">
      <span class="otile-badge">${platformBadge(l)}</span>
      <span class="otile-txt"><span class="otile-name">${esc(l.name)}</span><span class="otile-kind">${l.direct ? "Direkt zum Song" : "Suche"}</span></span>
      ${icon(l.direct ? "external" : "search", "otile-ico")}</a>`).join("");
    hydrateIcons(box);
    Embeds.setup(root, list);
    if (!r.track.preview_url) Fallback.run(root, r, list, false);
  } catch (e) { _linkCache.delete(q); box.innerHTML = `<div class="cell-sub">${esc(e.message)}</div>`; }
}

/* ---------- Offizielle Player (iframe) – erst nach Klick und Hinweis, Einwilligung je Anbieter widerrufbar */
const Embeds = {
  NAMES: { spotify: "Spotify", applemusic: "Apple Music", youtube: "YouTube", youtubemusic: "YouTube", tidal: "TIDAL", soundcloud: "SoundCloud", deezer: "Deezer" },
  WHO: { spotify: "Spotify AB (Schweden)", applemusic: "Apple Inc. (USA)", youtube: "Google LLC (USA)", tidal: "TIDAL Music AS (Norwegen) / Block Inc. (USA)",
         soundcloud: "SoundCloud Global Ltd. (Deutschland/UK)", deezer: "Deezer S.A. (Frankreich)" },
  PRIVACY: { spotify: "https://www.spotify.com/de/legal/privacy-policy/", applemusic: "https://www.apple.com/de/legal/privacy/", youtube: "https://policies.google.com/privacy?hl=de",
             tidal: "https://tidal.com/privacy", soundcloud: "https://soundcloud.com/pages/privacy", deezer: "https://www.deezer.com/legal/personal-datas" },
  ok() { return store.get("embedOk", {}); },
  allow(id, on) { const o = this.ok(); if (on) o[id] = Date.now(); else delete o[id]; store.set("embedOk", o); },
  // Nur offizielle Einbettungs-Adressen der Anbieter – abgeleitet aus dem direkten Song-Link
  from(l) {
    if (!l.direct) return null;
    let u; try { u = new URL(l.url); } catch { return null; }
    const h = u.hostname, p = u.pathname;
    let m;
    if (/(^|\.)spotify\.com$/.test(h) && (m = p.match(/\/track\/([A-Za-z0-9]{22})/)))
      return { id: "spotify", src: `https://open.spotify.com/embed/track/${m[1]}?utm_source=generator&theme=0`, h: 152 };
    if (h === "music.apple.com" && /\/album\//.test(p))
      return { id: "applemusic", src: `https://embed.music.apple.com${p}${u.search}`, h: 175 };
    if (/(^|\.)youtube\.com$/.test(h) && (m = u.searchParams.get("v")) && /^[\w-]{11}$/.test(m))
      return { id: "youtube", src: `https://www.youtube-nocookie.com/embed/${m}?rel=0`, h: 0 };
    if (h === "youtu.be" && (m = p.match(/^\/([\w-]{11})/)))
      return { id: "youtube", src: `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0`, h: 0 };
    if (/(^|\.)tidal\.com$/.test(h) && (m = p.match(/\/track\/(\d+)/)))
      return { id: "tidal", src: `https://embed.tidal.com/tracks/${m[1]}`, h: 120 };
    if (h === "soundcloud.com" && p.split("/").filter(Boolean).length >= 2)
      return { id: "soundcloud", src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(u.origin + p)}&color=%23ff7a2f&visual=false&show_comments=false`, h: 166 };
    if (/(^|\.)deezer\.com$/.test(h) && (m = p.match(/\/track\/(\d+)/)))
      return { id: "deezer", src: `https://widget.deezer.com/widget/dark/track/${m[1]}`, h: 150 };
    return null;
  },
  // YouTube lässt manche Videos (z. B. von „Topic“-Kanälen) unter einer reinen IP-Adresse wie 127.0.0.1 nicht
  // einbetten (Fehler 150) – dann den Player über den App-eigenen Rahmen auf localhost laden (/embed/player).
  frameSrc(src) {
    const m = src.match(/^https:\/\/www\.youtube-nocookie\.com\/embed\/([\w-]{11})\?(.*)$/);
    if (!m || !/^\d+\.\d+\.\d+\.\d+$|^\[/.test(location.hostname)) return src;
    const auto = /(^|&)autoplay=1(&|$)/.test(m[2]) ? "&autoplay=1" : "";
    return `${location.protocol}//localhost:${location.port}/embed/player?yt=${m[1]}${auto}`;
  },
  setup(root, links) {
    const card = $("[data-role=embeds]", root); if (!card) return;
    const list = [...new Map(links.map(l => this.from(l)).filter(Boolean).map(e => [e.id, e])).values()];
    if (!list.length) return;
    card.classList.remove("hidden");
    const tabs = $("[data-role=embtabs]", card), box = $("[data-role=embbox]", card);
    tabs.innerHTML = list.map(e => `<button class="seg-btn" data-emb="${e.id}" style="--pc:${PLATFORM_COLORS[e.id] || "#888"}"><span class="plat-dot"></span>${esc(this.NAMES[e.id])}</button>`).join("");
    const show = e => {
      $$("[data-emb]", tabs).forEach(b => b.classList.toggle("on", b.dataset.emb === e.id));
      store.set("embedLast", e.id);
      if (this.ok()[e.id]) return this.load(box, e);
      const n = this.NAMES[e.id];
      box.innerHTML = `<div class="emb-gate">
        <div class="emb-gate-ico" style="--pc:${PLATFORM_COLORS[e.id] || "#888"}">${icon("listen")}</div>
        <div><b>Offiziellen ${esc(n)}-Player laden?</b>
          <p>Erst nach deinem Klick lädt das Fenster den Player direkt von ${esc(this.WHO[e.id] || n)}. Dabei werden u. a. deine IP-Adresse und Geräteinfos übertragen; ${esc(n)} kann Cookies setzen${["applemusic", "youtube"].includes(e.id) ? " und Daten in die USA übermitteln" : ""}. Es gelten die <a href="${this.PRIVACY[e.id]}" target="_blank" rel="noopener">Datenschutzhinweise von ${esc(n)}</a>.${e.id === "spotify" ? " Ohne Spotify-Login spielt der Player nur eine Vorschau." : ""}</p>
          <div class="btn-row"><button class="btn btn--sm btn--primary" data-load>${icon("play")}Player laden</button>
            <label class="switch-row"><input type="checkbox" data-always> <span>Für ${esc(n)} immer laden (widerrufbar unter Einstellungen › Datenschutz)</span></label></div></div></div>`;
      hydrateIcons(box);
      $("[data-load]", box).onclick = () => { if ($("[data-always]", box).checked) this.allow(e.id, true); this.load(box, e, true); };
    };
    $$("[data-emb]", tabs).forEach(b => b.onclick = () => show(list.find(e => e.id === b.dataset.emb)));
    show(list.find(e => e.id === store.get("embedLast", "")) || list[0]);
  },
  // Hörprobe nur anhalten, wenn der Player bewusst gestartet wird – nicht beim automatischen Laden auf einer Song-Seite
  // (sonst stoppte jeder Klick auf einen Song die laufende Musik, wenn „immer laden“ an war)
  load(box, e, stopPreview = false) {
    if (stopPreview) Player.audio?.pause?.();
    const style = e.h ? `height:${e.h}px` : "aspect-ratio:16/9;height:auto";
    box.innerHTML = `<iframe class="emb-frame" src="${esc(this.frameSrc(e.src))}" style="${style}" loading="lazy" allowfullscreen
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"
      title="${esc(this.NAMES[e.id])}-Player"></iframe>
      <div class="emb-foot"><span>Offizieller Player von ${esc(this.NAMES[e.id])} – gespielt wird direkt beim Anbieter.</span><button class="btn btn--sm btn--ghost" data-unload>${icon("x")}Player schließen</button></div>`;
    hydrateIcons(box);
    $("[data-unload]", box).onclick = () => { box.innerHTML = ""; $$(".seg-btn", box.parentElement).forEach(b => b.classList.remove("on")); };
  },
};

/* ---------- Ersatz-Hörprobe: offizieller YouTube-/Spotify-Player, wenn Deezer/Apple keine Hörprobe haben.
   Nur sichtbar eingebettet (YouTube-Richtlinien: kein Ton ohne Bild, nichts im Hintergrund), nur nach Einwilligung
   je Anbieter – die prüft auch der Server (/api/fallback antwortet sonst 403). */
const Fallback = {
  s: null,
  cur: null,                      // gerade offene Song-Ansicht {root, r}
  TERMS: { youtube: "https://www.youtube.com/t/terms", google: "https://policies.google.com/privacy?hl=de", spotify: "https://www.spotify.com/de/legal/privacy-policy/" },
  async get(force = false) {
    if (!this.s || force) this.s = await api("/api/fallback/settings").catch(() => null);
    return this.s;
  },
  // Hörprobe ließ sich nicht laden: Ersatz in der offenen Song-Ansicht anbieten. true = übernommen.
  offerFor(t) {
    const c = this.cur;
    if (!c || !c.root.isConnected || (c.r.track || {}).title !== t.title) return false;
    SongView.open(c.root, "open").then(() => this.run(c.root, c.r, c.root._links || [], true));
    return true;
  },
  vid(links, kind) {
    for (const l of links || []) {
      const e = Embeds.from(l);
      if (!e || e.id !== kind) continue;
      const m = kind === "youtube" ? e.src.match(/embed\/([\w-]{11})/) : e.src.match(/track\/([A-Za-z0-9]{22})/);
      if (m) return m[1];
    }
    return "";
  },
  async run(root, r, links, autoplay) {
    const card = $("[data-role=embeds]", root);
    if (!card) return;
    const s = await this.get();
    if (!s) return;
    const sec = card.closest(".lsec"); if (sec) sec.hidden = false;   // auch wenn der Bereich ausgeblendet ist
    card.classList.remove("hidden");
    const tabs = $("[data-role=embtabs]", card), box = $("[data-role=embbox]", card);
    if (autoplay) card.scrollIntoView({ behavior: "smooth", block: "center" });
    if (!s.youtube && !s.spotify) return this.gate(box, () => this.run(root, r, links, autoplay));
    box.innerHTML = `<div class="cell-sub" style="padding:10px 2px">${icon("search")} Suche den offiziellen Player als Ersatz …</div>`;
    const t = r.track || {};
    const q = new URLSearchParams(r.id != null ? { id: r.id } : r.key ? { key: r.key } : { artist: (t.artists || [])[0] || "", title: t.title || "" });
    if (t.isrc) q.set("isrc", t.isrc);
    if (t.ids?.deezer) q.set("dz", t.ids.deezer);
    const yt = this.vid(links, "youtube"), sp = this.vid(links, "spotify");
    if (yt) q.set("yt", yt); if (sp) q.set("sp", sp);
    let res;
    try { res = await api(`/api/fallback?${q}`); }
    catch (e) { box.innerHTML = `<div class="cell-sub" style="padding:10px 2px">${esc(e.message)}</div>`; hydrateIcons(box); return; }
    const list = [];
    if (res.youtube) list.push({ id: "youtube", src: `https://www.youtube-nocookie.com/embed/${res.youtube}?rel=0${autoplay ? "&autoplay=1" : ""}`, h: 0 });
    if (res.spotify) list.push({ id: "spotify", src: `https://open.spotify.com/embed/track/${res.spotify}?utm_source=generator&theme=0`, h: 152 });
    if (!list.length) {
      const hint = s.youtube && !s.youtube_key && !s.youtube_app ? " Tipp: Mit einem eigenen YouTube-API-Schlüssel (Einstellungen) sucht die App auch direkt bei YouTube." : "";
      box.innerHTML = `<div class="cell-sub" style="padding:10px 2px;white-space:normal">Auch bei ${[s.youtube && "YouTube", s.spotify && "Spotify"].filter(Boolean).join(" und ")} kein passender Player gefunden.${hint}</div>`;
      return;
    }
    tabs.innerHTML = list.map(e => `<button class="seg-btn" data-fb="${e.id}" style="--pc:${PLATFORM_COLORS[e.id]}"><span class="plat-dot"></span>${Embeds.NAMES[e.id]}</button>`).join("");
    const show = e => {
      $$("[data-fb]", tabs).forEach(b => b.classList.toggle("on", b.dataset.fb === e.id));
      Embeds.load(box, e, !!autoplay);
      const foot = $(".emb-foot span", box);
      if (foot) foot.textContent = `Ersatz-Hörprobe: offizieller ${Embeds.NAMES[e.id]}-Player (Deezer/Apple haben keine) – gespielt wird direkt bei ${Embeds.NAMES[e.id]}${res.via?.[e.id] ? ` · gefunden über ${res.via[e.id]}` : ""}.`;
    };
    $$("[data-fb]", tabs).forEach(b => b.onclick = () => show(list.find(e => e.id === b.dataset.fb)));
    show(list[0]);
  },
  gate(box, then) {
    if (store.get("fbNoAsk", false)) { box.innerHTML = `<div class="cell-sub" style="padding:10px 2px">Keine Hörprobe bei Deezer/Apple. Ersatz-Player kannst du unter Einstellungen › Datenschutz erlauben.</div>`; return; }
    box.innerHTML = `<div class="emb-gate">
      <div class="emb-gate-ico" style="--pc:var(--accent)">${icon("listen")}</div>
      <div><b>Keine Hörprobe bei Deezer oder Apple</b>
        <p>Als Ersatz kann die App den offiziellen YouTube- oder Spotify-Player einbetten – sichtbar, direkt beim Anbieter. Das musst du einmal ausdrücklich erlauben.</p>
        <div class="btn-row"><button class="btn btn--sm btn--primary" data-fb-ok>${icon("play")}Ersatz-Player einrichten …</button>
          <button class="btn btn--sm btn--ghost" data-fb-no>Nicht mehr fragen</button></div></div></div>`;
    hydrateIcons(box);
    $("[data-fb-ok]", box).onclick = () => this.dialog(then);
    $("[data-fb-no]", box).onclick = () => { store.set("fbNoAsk", true); this.gate(box, then); };
  },
  async dialog(then) {
    const s = await this.get(true) || {};
    modal({
      title: "Ersatz-Hörprobe über YouTube / Spotify",
      text: "Gibt es bei Deezer und Apple keine Hörprobe, zeigt die App den offiziellen Player des Anbieters – automatisch in der Song-Ansicht, nur sichtbar und nur dort (kein Ton im Hintergrund, nichts wird heruntergeladen).",
      body: `<div class="set-group" style="display:grid;gap:12px">
        <label class="switch-row"><input type="checkbox" id="fbYt" ${s.youtube ? "checked" : ""}> <span><b>YouTube</b> (Google LLC, USA): Beim Laden des Players gehen deine IP-Adresse und Geräteinfos an Google, Daten können in die USA gehen; beim Abspielen kann YouTube Cookies setzen. Das Video kommt aus schon bekannten Links des Songs oder – falls eingerichtet – aus der offiziellen YouTube-Suche mit deinem eigenen YouTube-Schlüssel bzw. deiner YouTube-Verbindung (dafür gehen Titel und Künstler an Google).
          Es gelten die <a href="${this.TERMS.youtube}" target="_blank" rel="noopener">YouTube-Nutzungsbedingungen</a> und die <a href="${this.TERMS.google}" target="_blank" rel="noopener">Datenschutzerklärung von Google</a>.</span></label>
        <label class="switch-row"><input type="checkbox" id="fbSp" ${s.spotify ? "checked" : ""}> <span><b>Spotify</b> (Spotify AB, Schweden): Der Player spielt ohne Anmeldung eine Vorschau; Spotify sieht IP-Adresse und Geräteinfos und kann Cookies setzen. Der Song kommt aus schon bekannten Links oder – falls verbunden – aus der Suche über deine Spotify-App (Titel/Künstler bzw. ISRC an Spotify). <a href="${this.TERMS.spotify}" target="_blank" rel="noopener">Datenschutzhinweise von Spotify</a>.</span></label>
        <div class="cell-sub" style="white-space:normal">Gefundene Kennungen merkt sich die App höchstens 30 Tage. Jederzeit widerrufbar unter Einstellungen › Datenschutz.</div></div>`,
      confirm: "Speichern",
      onConfirm: async box => {
        this.s = await api("/api/fallback/settings", { method: "POST", body: { youtube: $("#fbYt", box).checked, spotify: $("#fbSp", box).checked } });
        toast(this.s.youtube || this.s.spotify ? "Ersatz-Player erlaubt" : "Ersatz-Player aus");
        if (then) setTimeout(then, 50);
      },
    });
  },
};

const fmtDur = ms => `${Math.floor(ms / 60000)}:${String(Math.round(ms / 1000) % 60).padStart(2, "0")}`;
/* ---------- Mehr vom Künstler: eigene Songs und Zusammenarbeiten getrennt (Deezer, Künstler über den geprüften Song) */
const ArtistMore = {
  async load(root, r) {
    const box = $("[data-role=artist]", root), first = r.track.artists[0] || "";
    box.innerHTML = skeletonRows(4);
    let artists = [], dz = r.track?.ids?.deezer || (r.extra?.links?.deezer || "").match(/track\/(\d+)/)?.[1];
    try {
      if (!dz) dz = (await api("/api/covers", { method: "POST", body: { items: [{ a: first, t: r.track.title, isrc: r.track.isrc }] } }))[0]?.dz;
      if (dz) artists = await api(`/api/artists?dz=${enc(dz)}`);
    } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    if (!box.isConnected) return;
    if (!artists.length) { box.innerHTML = `<p class="muted">Zu diesem Song ist bei Deezer kein Künstler bekannt. <a class="lk" href="#/discover?q=${enc(first)}">„${esc(first)}“ unter Stöbern suchen</a></p>`; return; }
    const data = {}; let aid = artists[0].id, kind = "solo";
    const draw = () => {
      const d = data[aid];
      box.innerHTML = `${artists.length > 1 ? `<div class="am-pick">${artists.map(a => `<button class="am-chip ${a.id === aid ? "on" : ""}" data-aid="${a.id}">${a.picture ? `<img src="${esc(a.picture)}" alt="" loading="lazy">` : ""}${esc(a.name)}</button>`).join("")}</div>` : ""}
        ${!d ? skeletonRows(4) : d.error ? `<p class="muted">${esc(d.error)}</p>` : `<div class="am-head">${d.artist.picture ? `<img src="${esc(d.artist.picture)}" alt="">` : ""}<div><b>${esc(d.artist.name)}</b>
            <span class="cell-sub">${d.artist.fans ? `${nOf(d.artist.fans, "Fan", "Fans")} bei Deezer, ` : ""}${nOf(d.artist.albums, "Veröffentlichung", "Veröffentlichungen")}</span></div>
            <a class="btn btn--sm" href="#/discover?artist=${d.artist.id}">${icon("compass")}Zur Künstlerseite</a></div>
          <div class="segmented" role="tablist">${[["solo", "Eigene Songs"], ["collab", "Zusammenarbeiten"]].map(([k, n]) => `<button type="button" role="tab" data-akind="${k}" class="${kind === k ? "on" : ""}" aria-selected="${kind === k}">${n} <span class="num muted">${d[k].length}</span></button>`).join("")}</div>
          <div data-list></div>`}`;
      hydrateIcons(box);
      if (d && !d.error) foundList($("[data-list]", box), d[kind].slice(0, 25).map(t => withPreview({ ...t, album: t.album && t.album.toLowerCase() !== t.title.toLowerCase() ? t.album : null, title: [t.title, t.version].filter(Boolean).join(" ") })), { max: 10 });
      $$("[data-aid]", box).forEach(b => b.onclick = () => show(+b.dataset.aid));
      $$("[data-akind]", box).forEach(b => b.onclick = () => { kind = b.dataset.akind; draw(); });
    };
    const show = async id => {
      aid = id; draw(); if (data[id] && !data[id].error) return;
      try { data[id] = await api(`/api/artist/${id}`); } catch (e) { data[id] = { error: e.message }; }
      if (box.isConnected && aid === id) draw();
    };
    await show(aid);
  },
};

function linkName(k) {
  return ({ shazam: "Shazam", spotify: "Spotify", deezer: "Deezer", apple: "Apple Music", applemusic: "Apple Music", youtube: "YouTube",
    "song.link": "song.link", audd: "AudD", acrcloud: "ACRCloud", itunes: "iTunes", lokal: "lokalem Fingerabdruck" })[k] || k;
}



/* ================================================================= Gefundene Songs
   Eine Zeile für alles, was nicht aus der eigenen Sammlung kommt (Suche, Charts, Künstler, Alben, ähnliche Songs, andere
   Fassungen, Mix): Das Cover spielt die Hörprobe, „+“ legt in eine Playlist, ein Klick auf die Zeile klappt den Rest auf. */
const artistLinks = t => (t.artists || []).map((n, i) => { const id = (t.artist_ids || [])[i];
  return `<a class="lk" href="${id ? discArtistHref(id) : `#/discover?q=${enc(n)}`}">${esc(n)}</a>`; }).join(", ");
const albumCells = t => `<span class="fr-alb">${t.album ? (t.album_id ? `<a class="lk" href="${discAlbumHref(t.album_id)}">${esc(t.album)}</a>` : esc(t.album)) : ""}</span><span class="num">${t.duration_ms ? fmtDur(t.duration_ms) : ""}</span>`;
const simHref = t => `#/similar?${new URLSearchParams({ artist: (t.artists || [])[0] || "", title: t.title || "" })}`;
/* o: cls (Spalten), cells(t, i), acts(t, i) statt „+“, num (Nummern davor), max (erst so viele, dann „Alle zeigen“), info(t) (Zeile im Aufgeklappten) */
function foundList(box, list, o = {}) {
  box.className = `frs ${o.cls || "frs--album"}${o.num ? " frs--num" : ""}`; box._list = list; box._o = o;
  if (!list.length) { box.innerHTML = `<p class="muted">Nichts gefunden.</p>`; return; }
  portions(box, list, (t, i) => `<div class="fr" data-i="${i}">${o.num ? `<span class="fr-n">${i + 1}</span>` : ""}
    <div class="thumb-wrap">${thumbHtml(t)}<button class="thumb-play" ${playAttr(t)} aria-label="Hörprobe">${icon("play")}</button></div>
    <div class="cell-main"><div class="cell-title">${esc(t.title)}${t.explicit ? ` <span class="dc-e" title="Expliziter Text">E</span>` : ""}</div><div class="cell-sub">${artistLinks(t)}</div></div>
    ${(o.cells || albumCells)(t, i)}
    ${o.acts ? o.acts(t, i) : `<button class="icon-btn" data-fadd title="In eine Playlist legen" aria-label="In eine Playlist legen" aria-haspopup="dialog" aria-expanded="false">${icon("plus")}</button>`}
    <button class="icon-btn" data-fopen title="Mehr zu diesem Song" aria-label="Mehr zu diesem Song" aria-expanded="false">${icon("chevron")}</button></div>`, o.max || 100, o.max ? list.length : 100);
}
document.addEventListener("click", e => {
  const row = e.target.closest(".fr"), box = row?.parentElement, t = box?._list?.[+row.dataset.i], add = e.target.closest("[data-fadd]");
  if (!t || e.defaultPrevented) return;
  if (add) return AddMenu.open(add, t);
  if (!e.target.closest("a, button:not([data-fopen])")) foundToggle(row, t);
});
function foundToggle(row, t) {
  const box = row.parentElement, was = row.classList.contains("open"), o = box._o || {};
  const old = $(":scope > .fr.open", box); if (old) { old.classList.remove("open"); $("[data-fopen]", old).setAttribute("aria-expanded", "false"); }
  $(":scope > .fr-more", box)?.remove(); if (was) return;
  row.classList.add("open"); $("[data-fopen]", row).setAttribute("aria-expanded", "true");
  const info = [o.info?.(t), (t.sources || []).length ? `Gefunden bei ${t.sources.map(s => esc(DSRC[s] || s)).join(" und ")}` : ""].filter(Boolean).join(" · ");
  row.insertAdjacentHTML("afterend", `<div class="fr-more">${t.cover ? `<div class="fr-cv"><img src="${esc(t.cover)}" alt="">${coverSrc(t)}</div>` : ""}<div>
    ${info ? `<p class="muted">${info}</p>` : ""}
    <div class="btn-row"><a class="btn btn--sm" href="${simHref(t)}">${icon("sparkle")}Ähnliche Songs</a>${o.versions === false ? "" : `<button class="btn btn--sm" data-ver>${icon("layers")}Remixe & Versionen</button>`}<button class="btn btn--sm btn--ghost" data-copy>${icon("copy")}Kopieren</button></div>
    <div class="open-on" data-links></div></div></div>`);
  const more = row.nextElementSibling, ver = $("[data-ver]", more); hydrateIcons(more);
  if (ver) ver.onclick = () => showVersionsOf(t);
  $("[data-copy]", more).onclick = () => Player.copy(null, Player.songText(t));
  openLinks($("[data-links]", more), t);
}
/* „Öffnen in“: direkte Links, sonst Suche beim Dienst. Entsteht auf diesem PC, ohne Anfrage ins Internet */
async function openLinks(el, t) {
  const l = t.links || await api("/api/links/track", { method: "POST", body: { track: t } }).catch(() => []);
  el.innerHTML = l.length ? `<span class="open-lbl">Öffnen in</span>` + l.map(x => `<a class="plat ${x.direct ? "" : "plat--search"}" style="--pc:${PLATFORM_COLORS[x.id] || "#888"}" href="${esc(x.url)}" target="_blank" rel="noopener"
    title="${x.direct ? `Direkt in ${esc(x.name)} öffnen` : `Auf ${esc(x.name)} suchen`}"><span class="plat-dot"></span>${esc(x.name)}${x.direct ? "" : icon("search")}</a>`).join("") : "";
  hydrateIcons(el);
}

/* Auswahl mit Suchfeld unter einem Knopf. list(Suchtext) -> [{label, icon, key, run}], Enter nimmt den ersten */
function findMenu(btn, { label, placeholder, list }) {
  if (CtxMenu.btn === btn) return CtxMenu.close(true);
  CtxMenu.close();
  const m = document.createElement("div"), z = uiScale(), r = btn.getBoundingClientRect(); let l = [];
  m.className = "ctx ctx--add"; m.setAttribute("role", "dialog"); m.setAttribute("aria-label", label);
  m.innerHTML = `<input class="input" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" maxlength="120"><div></div>`;
  document.body.append(m);
  const inp = $("input", m), box = m.lastElementChild;
  const draw = () => { l = list(inp.value.trim()); box.innerHTML = l.map((x, i) => `<button type="button" data-i="${i}">${icon(x.icon)}<span>${esc(x.label)}</span>${x.key != null ? `<kbd class="num">${x.key}</kbd>` : ""}</button>`).join("") || `<p class="note">Nichts gefunden</p>`; };
  const run = async i => { if (!l[i]) return; CtxMenu.close(); try { await l[i].run(); } catch (e) { toast(e.message, "err"); } };
  inp.oninput = draw; inp.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); run(0); } };
  box.onclick = e => { const b = e.target.closest("[data-i]"); if (b) run(+b.dataset.i); };
  draw();
  const h = m.offsetHeight, below = innerHeight / z - r.bottom / z - 12;
  m.style.left = `${Math.max(6, Math.min(r.right / z - m.offsetWidth, innerWidth / z - m.offsetWidth - 6))}px`;
  m.style.top = `${Math.max(6, Math.min(h > below && r.top / z > below ? r.top / z - h - 6 : r.bottom / z + 6, innerHeight / z - h - 6))}px`;
  CtxMenu.el = m; CtxMenu.btn = btn; btn.setAttribute("aria-expanded", "true"); inp.focus();
}
/* Song in eine eigene Playlist legen („+“ an jedem Song) */
const AddMenu = {
  open(btn, t) {
    const own = (S.playlists || []).filter(p => p.origin === "lokal"), put = async name => {
      const r = await api("/api/versions/add", { method: "POST", body: { playlist: name, track: t } });
      toast(r.added ? `In „${r.playlist}“ gelegt` : `War schon in „${r.playlist}“`); refreshMeta();
    };
    findMenu(btn, { label: "In eine Playlist legen", placeholder: "Playlist suchen oder neu anlegen", list: q => [
      ...(q ? own.filter(p => p.name.toLowerCase().includes(q.toLowerCase())) : sortPlaylists(own, "updated")).slice(0, 5).map(p => ({ label: p.name, key: p.count, icon: "stack", run: () => put(p.name) })),
      ...(q && !own.some(p => p.name === q) ? [{ label: `Neu: ${q}`, icon: "plus", run: () => put(q) }] : [])] });
  },
};

/* Songs aus den eigenen Playlists, die sich mit diesem mixen lassen (gemessenes Tempo, Tonart) */
async function loadMix(box, r) {
  box.innerHTML = skeletonRows(3);
  try {
    const d = await api(r.id != null ? `/api/mixmatch?id=${r.id}` : `/api/mixmatch?key=${enc(r.key)}`);
    if (d.error) { box.innerHTML = `<p class="muted">${esc(d.error)}</p>`; return; }
    const kd = m => m.key_d == null ? "Tonart unbekannt" : m.key_d === 0 ? "gleiche Tonart" : "passende Tonart", list = d.matches.map(withPreview);
    box.innerHTML = `<div class="sim-head">${songFacts(d.song)}</div><div></div>
      <p class="note">Mixbar heißt: höchstens 6 % Tempo-Unterschied (auch halb oder doppelt) und passende Tonart.${d.unmeasured ? ` ${d.unmeasured} von ${d.total} Songs deiner Playlists sind noch nicht gemessen. Das passiert beim Sortieren und bei <a href="#/playlists?karte=set">„Set planen“</a>.` : ""}</p>`;
    const out = box.children[1];
    if (list.length) foundList(out, list, { cls: "frs--match", cells: m => `<small class="fr-alb">${m.tempo < .5 ? "gleiches Tempo" : `${String(m.tempo).replace(".", ",")} % Tempo-Unterschied`}, ${kd(m)}, in ${m.playlists.map(esc).join(", ")}</small><span class="num">${Math.round(m.bpm)} BPM</span><span class="num">${esc(m.camelot || "–")}</span>` });
    else out.innerHTML = `<p class="muted">Keine passenden Songs unter den gemessenen.</p>`;
    lazyCovers(out, list);
  } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
const songFacts = f => `<span>${f?.bpm ? `${Math.round(f.bpm)} BPM` : "Tempo unbekannt"}</span>${f?.camelot ? `<span>${esc(f.camelot)}${f.key ? ` (${esc(f.key)})` : ""}</span>` : ""}${f?.energy != null ? `<span>Energie ${Math.round(f.energy * 100)} %</span>` : ""}`;

async function loadSimilar(box, r) {
  box.innerHTML = skeletonRows(4);
  const ref = r.id != null ? `id=${r.id}` : `key=${enc(r.key)}`;
  try { similarList(box, await api(r.id != null ? `/api/similar/${r.id}` : `/api/similar?${ref}`), { base: `/api/audiofeat?${ref}`, sub: r.track?.subgenre, facts: true }); }
  catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
/* Ähnliche Songs: Tempo, Tonart und Energie werden der Reihe nach gemessen (Hörprobe; Gemessenes kommt aus dem Speicher).
   o: base (Messwerte des Ausgangssongs), sub (sein Untergenre), facts (Werte darüber zeigen), me(f) (Werte weiterreichen) */
function similarList(box, list, o) {
  if (!list.length) { box.innerHTML = `<p class="muted">Keine ähnlichen Songs gefunden.</p>`; return; }
  const genres = !!S.status?.lastfm, same = genres && o.sub && list.some(s => s.subgenre === o.sub);
  box.innerHTML = `${o.facts ? `<div class="sim-head" data-me></div>` : ""}<div class="bar-row"><label class="switch"><input type="checkbox" data-only="mix"><span class="track"></span>Nur mixbare</label>
      <label class="switch ${same ? "" : "off"}"><input type="checkbox" data-only="same" ${same ? "" : "disabled"}><span class="track"></span>Nur gleiches Untergenre${genres ? "" : " (braucht deinen Last.fm-Schlüssel)"}</label><span class="grow"></span><span class="muted" data-stat></span></div>
    <div></div><p class="note">Mixbar heißt: höchstens 6 % Tempo-Unterschied (auch halb oder doppelt) und passende Tonart.</p>`;
  const out = $(".bar-row", box).nextElementSibling, stat = $("[data-stat]", box);
  foundList(out, list, { cls: "frs--sim",
    cells: s => `<span class="num" data-f="bpm">…</span><span class="num" data-f="key">…</span><span class="mixok" data-f="mix"></span><span class="mt" title="Wie ähnlich, laut Hörerdaten"><i><b style="width:${Math.round(s.match * 100)}%"></b></i>${Math.round(s.match * 100)} %</span>`,
    info: s => [s.genre ? genreChip(s.genre, s.subgenre) : "", s.key ? `Tonart ${esc(s.key)}` : "", s.energy != null ? `Energie ${Math.round(s.energy * 100)} %` : "", s.fit || ""].filter(Boolean).join(" · ") });
  $$(":scope > .fr", out).forEach((x, i) => x.classList.toggle("is-same", !!o.sub && list[i].subgenre === o.sub));
  $$("[data-only]", box).forEach(i => i.onchange = () => out.classList.toggle(`only-${i.dataset.only}`, i.checked));
  lazyCovers(out, list);
  measureSimilar(out, list, o, stat);
}
const camelotDist = (a, b) => {
  if (!a || !b) return null;
  const na = parseInt(a), nb = parseInt(b), d = Math.min((na - nb + 12) % 12, (nb - na + 12) % 12);
  return d + (a.slice(-1) === b.slice(-1) ? 0 : 1);             // wie audiofeat.camelot_distance
};
const tempoJump = (a, b) => a && b ? Math.min(...[b, b * 2, b / 2].map(c => Math.abs(a - c) / a * 100)) : null;
const featQuery = t => new URLSearchParams({ artist: (t.artists || [])[0] || "", title: t.title || "", ...(t.isrc ? { isrc: t.isrc } : {}), ...(t.ids?.deezer ? { dz: t.ids.deezer } : {}) });
async function measureSimilar(out, list, o, stat) {
  const me = await api(o.base).catch(() => null), head = $("[data-me]", out.parentElement);   // ohne Werte: nur die der Treffer zeigen
  if (head) head.innerHTML = songFacts(me); o.me?.(me);
  let i = 0, done = 0, fits = 0;
  const say = () => { stat.textContent = done < list.length ? `${done} von ${list.length} gemessen` : me?.bpm ? `${fits} von ${list.length} mixbar` : "Tempo dieses Songs unbekannt"; };
  const one = async () => {
    while (i < list.length) {
      const k = i++, s = list[k], row = $(`:scope > .fr[data-i="${k}"]`, out); if (!row?.isConnected) return;
      const put = (f, v, why = "") => { const c = $(`[data-f="${f}"]`, row); c.textContent = v; c.title = why; };
      let f = null, why = "Keine Hörprobe gefunden";
      try { f = await api(`/api/audiofeat?${featQuery(s)}`); } catch (e) { why = e.message; }
      if (!row.isConnected) return;
      done++;
      if (!f || !(f.bpm || f.camelot)) { put("bpm", "–", why); put("key", "–", why); say(); continue; }
      const tj = tempoJump(me?.bpm, f.bpm), kd = camelotDist(me?.camelot, f.camelot), fit = tj != null && tj <= 6 && (kd == null || kd <= 1);
      s.fit = [tj == null ? "" : tj < .5 ? "gleiches Tempo" : `${String(Math.round(tj * 10) / 10).replace(".", ",")} % Tempo-Unterschied`, kd == null ? "" : kd === 0 ? "gleiche Tonart" : kd === 1 ? "benachbarte Tonart" : "Tonart passt nicht"].filter(Boolean).join(", ");
      Object.assign(s, { bpm: f.bpm, camelot: f.camelot, key: f.key, energy: f.energy });
      put("bpm", f.bpm ? `${Math.round(f.bpm)} BPM` : "–", s.fit); put("key", f.camelot || "–", f.key || ""); put("mix", fit ? "mixbar" : "", s.fit);
      row.classList.toggle("is-mix", fit); if (fit) fits++; say();
    }
  };
  say(); await Promise.all([one(), one()]);           // höchstens 2 gleichzeitig: schont Deezer
}

/* Remixe, Covers und andere Fassungen, nach Art gruppiert */
async function loadVersions(box, r) {
  box.innerHTML = skeletonRows(4);
  let d;
  try { d = await api(`/api/versions?${r.id != null ? `id=${r.id}` : r.key ? `key=${enc(r.key)}` : new URLSearchParams({ artist: (r.track?.artists || [])[0] || "", title: r.track?.title || "" })}`); }
  catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  const list = d.items || [];
  if (!list.length) { box.innerHTML = `<p class="muted">Keine anderen Fassungen von „${esc(d.core || "")}“ gefunden.</p>`; return; }
  const n = k => list.filter(v => v.kind === k).length, kinds = d.kinds.filter(k => n(k.id));
  let cur = kinds.some(k => k.id === "remix") ? "remix" : "";
  const draw = () => {
    box.innerHTML = `<div class="gch">${[["", "Alle", list.length], ...kinds.map(k => [k.id, k.name, n(k.id)])].map(([id, name, c]) => `<button class="chip ${cur === id ? "chip--on" : ""}" data-vf="${id}" aria-pressed="${cur === id}">${esc(name)} <em>${c}</em></button>`).join("")}</div><div></div>
      ${(cur || "andere") === "andere" && n("andere") ? `<p class="note">„Andere Künstler“ sind Covers und Fassungen mit gleichem Titel. Bei sehr häufigen Titeln kann auch ein ganz anderer Song dabei sein.</p>` : ""}`;
    foundList(box.children[1], cur ? list.filter(v => v.kind === cur) : list, { cls: "frs--ver", versions: false, cells: v => `<span class="fr-alb" title="${esc(v.label)}">${esc(v.label)}</span><span class="num">${v.duration_ms ? fmtDur(v.duration_ms) : ""}</span>`, info: v => v.album && v.album !== v.title ? `Album: ${esc(v.album)}` : "" });
    $$("[data-vf]", box).forEach(b => b.onclick = () => { cur = b.dataset.vf; draw(); });
  };
  draw();
}

/* Cover nachladen, wenn die Liste schon steht (Adresse vom Server, Bild direkt vom Anbieter) */
async function lazyCovers(box, list, row = i => `:scope > .fr[data-i="${i}"]`) {
  const need = list.map((s, i) => [s, i]).filter(([s]) => !s.cover);
  if (!need.length) return;
  const res = await api("/api/covers", { method: "POST", body: { items: need.map(([s]) => ({ a: (s.artists || [])[0], t: s.title, isrc: s.isrc })) } }).catch(() => []);
  res.forEach((c, n) => {
    const [s, i] = need[n]; if (!c?.cover) return;
    s.cover = c.cover; s.ids = { ...(s.ids || {}), deezer: c.dz };
    const el = $(row(i), box), th = el && $(".thumb", el), pb = el && $(".thumb-play, .tl-play", el);
    if (th) th.outerHTML = `<img class="thumb" src="${esc(c.cover)}" alt="" loading="lazy" style="opacity:0;transition:opacity .25s" onload="this.style.opacity=1">`;
    if (pb) pb.dataset.play = JSON.stringify({ title: s.title, artists: s.artists, cover: s.cover, preview_url: s.preview_url, isrc: s.isrc || null, ids: s.ids });
  });
}

const skeletonRows = n => `<div class="rows">${Array.from({ length: n }, () => `<div class="row" style="grid-template-columns:40px 1fr;cursor:default"><div class="skeleton" style="width:40px;height:40px"></div><div><div class="skeleton" style="height:12px;width:45%;margin-bottom:6px"></div><div class="skeleton" style="height:10px;width:28%"></div></div></div>`).join("")}</div>`;

/* ================================================================= Song-Details (Fenster rechts) */
async function openDrawer(loader) {
  const box = $("#drawerBody");
  box._song = null; box.innerHTML = skeletonRows(3);
  $("#drawer").classList.add("open"); $("#drawerBackdrop").classList.add("open");
  $("#drawer").setAttribute("aria-hidden", "false");
  try { SongView.show(box, await loader()); box.scrollTop = 0; }
  catch (e) { box.innerHTML = `<div class="empty"><p>${esc(e.message)}</p></div>`; }
}

function closeDrawer() {
  $("#drawer").classList.remove("open"); $("#drawerBackdrop").classList.remove("open");
  $("#drawer").setAttribute("aria-hidden", "true");
}
$("#drawerClose").onclick = closeDrawer;
$("#drawerBackdrop").onclick = closeDrawer;

/* ================================================================= Pegel / Spektrum */
const VIZ = [["bars", "Spektrum", "Frequenzbalken"], ["wave", "Welle 3-Band", "Lauf-Wellenform wie am DJ-Player: Bass blau, Mitten orange, Höhen weiß"],
  ["rgb", "Welle RGB", "Lauf-Wellenform, Farbe nach Klang: Bass rot, Mitten grün, Höhen blau"]];
const Meter = {
  feed: null, source: null, active: false, frame: null, last: 0, raf: 0, quietSince: 0,
  bands: new Float32Array(32), peak: -90, peakT: 0, scanList: null,
  viz: store.get("viz", "bars"), cols: [], total: 0, colAt: 0, wpeak: .2,
  setViz(v) {
    this.viz = v; store.set("viz", v);
    api("/api/companion", { method: "POST", body: { viz: v } }).catch(() => {});   // Schwebe-Icon zeigt dasselbe
  },
  start(source) {
    if (this.active && this.source === source && this.feed?.open) return;
    this.stop();
    this.active = true; this.source = source; this.frame = null; this.quietSince = Date.now(); this.loudAt = Date.now();
    if (document.hidden) { this.suspended = true; return; }      // Fenster versteckt: erst beim Wiederzeigen öffnen
    this.suspended = false;
    const feed = this.feed = live("level", { source }, f => {
      if (this.feed !== feed) return;
      if (f.error) { this.err = f.error; this.kick(); return; }
      this.err = null; this.frame = f; this.last = Date.now();
      if (f.rms > -60) this.loudAt = this.last;
      if (f.wv) { for (const c of f.wv) this.cols.push(c); this.total += f.wv.length; this.colAt = performance.now(); if (this.cols.length > 720) this.cols.splice(0, this.cols.length - 600); }
      if (!this.silent()) this.kick();
      else if (!this.pausedDrawn) { this.pausedDrawn = true; this.kick(); }   // Stille: ein letztes Bild, dann Pause
    }, () => setTimeout(() => this.active && this.feed === feed && this.start(source), 1200));   // Gerät weg: neu versuchen
    // Kommen keine Daten mehr, muss die Anzeige trotzdem auf „Verbinde …“ wechseln
    clearInterval(this._watch); this._watch = setInterval(() => { if (Date.now() - this.last > 1500) this.kick(); }, 700);
    this.kick();
  },
  // Stille: so lange nichts mehr zu hören ist, dass auch die Welle durchgelaufen ist → Zeichnen pausiert
  silent() { return Date.now() - this.loudAt > (this.viz === "bars" ? 1500 : 4000); },
  // Ein Bild anfordern – höchstens ~30 je Sekunde (Daten kommen mit 25/s; mehr zeichnet ohne GPU nur Last)
  kick() {
    if (!this.active || this.raf || document.hidden) return;
    this.raf = requestAnimationFrame(t => {
      this.raf = 0;
      if (t - this.drawnAt < 30) { this.kick(); return; }
      this.drawnAt = t; this.draw();
      if (!this.silent()) this.pausedDrawn = false;
      // Glätten/Einschieben noch nicht fertig → weiterzeichnen, sonst warten bis neue Daten kommen
      if (this.settling() && !this.silent()) this.kick();
    });
  },
  settling() {
    if (this.viz !== "bars") return performance.now() - this.colAt < 45;
    return this.bands.some(v => v > .004);
  },
  suspend() {   // Fenster versteckt/minimiert: Verbindung und Aufnahme (parec) beenden
    if (!this.active || this.suspended) return;
    const src = this.source; this.stop(); this.active = true; this.source = src; this.suspended = true;
  },
  resume() {
    if (!this.suspended) return;
    this.suspended = false; const src = this.source; this.active = false; this.start(src);
  },
  drawnAt: 0, loudAt: 0, pausedDrawn: false, suspended: false,
  restart(source) { this.stop(); this.start(source); },
  testing: false,
  test(source) {  // Mikrofon-Pegel kurz prüfen – nur lokal, nichts wird gesendet
    clearTimeout(this._testT); this.testing = true; this.start(source);
    this._testT = setTimeout(() => { this.testing = false; if (!S.listen.busy) this.stop(); }, 10000);
  },
  stop() {
    this.active = false; this.suspended = false; this.frame = null; cancelAnimationFrame(this.raf); this.raf = 0; clearInterval(this._watch);
    this.feed?.close(); this.feed = null;
    this.idle();
  },
  idle() {  // Anzeige „aus“ (z. B. Mikrofon geschlossen)
    const sig = $("#signal"), cv = $("#spec");
    if (!sig) return;
    this.bands.fill(0); this._vw = this._vl = this._vc = null;
    this.cols = []; this.total = 0; this.wpeak = .2;
    sig.dataset.state = "off"; $("#orb")?.removeAttribute("data-sig");
    $("#sigText").textContent = S.listen.mode === "mic" ? micOff : "Pegel aus";
    const db = $("#sigDb"); if (db) db.textContent = ""; const vf = $("#vuFill"), vp = $("#vuPeak"); if (vf) vf.style.transform = ""; if (vp) vp.style.transform = "";
    cv?.getContext("2d").clearRect(0, 0, cv.width, cv.height);
  },
  state() {
    const f = this.frame, stale = Date.now() - this.last > 1500;
    if (!f || stale) return this.err ? ["none", this.err, null] : ["wait", "Verbinde mit Gerät …", null];
    if (f.rms > -50) { this.quietSince = Date.now(); return ["ok", "Ton kommt an", f.rms]; }
    if (f.rms > -60) { this.quietSince = Date.now(); return ["low", "Ton ist da, aber sehr leise", f.rms]; }
    return Date.now() - this.quietSince > 1200 ? ["none", "Kein Ton – läuft Musik?", f.rms] : ["ok", "Ton kommt an", f.rms];
  },
  drawBars(g, w, h, col) {
    // Spektrum mitten im Kreis: gespiegelte Balken, Mitte = Bässe, außen = Höhen; außen flacher (Kreisform)
    const n = 17, gap = 4, span = w * .7, bw = (span - gap * (n - 1)) / n, x0 = (w - span) / 2, mid = h / 2;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2);            // 0 Mitte .. 1 Rand
      const band = Math.min(31, Math.round(d * 26 + 1));
      const v = this.bands[band];
      const room = Math.sqrt(Math.max(0, 1 - d * d)) * h * .36;       // Platz im Kreis
      const bh = Math.max(3, v * room * 2);
      g.globalAlpha = .35 + v * .65; g.fillStyle = col;
      const x = x0 + i * (bw + gap), r = bw / 2;
      g.beginPath(); g.roundRect ? g.roundRect(x, mid - bh / 2, bw, bh, r) : g.rect(x, mid - bh / 2, bw, bh); g.fill();
    }
    g.globalAlpha = 1;
  },
  // Lauf-Wellenform wie an DJ-Playern: neueste Spalte rechts, wandert nach links.
  // "wave" = 3-Band (Bass blau, Mitten orange, Höhen weiß übereinander), "rgb" = eine Hülle, Farbe aus Bass/Mitten/Höhen.
  drawWave(g, w, h, st) {
    const cols = this.cols, n = cols.length;
    if (!n) return;
    const cw = 1, now = performance.now();
    const slide = Math.min(4, (now - this.colAt) / 10);                 // 4 Spalten je 40-ms-Frame weich einschieben
    const pos = this.total - 4 + slide, head = w * .86, mid = h / 2;
    const fresh = cols.slice(-4);
    const mx = Math.max(...fresh.map(c => Math.max(c[0], c[1] * 1.4, c[2] * 2.2)));
    this.wpeak = Math.max(this.wpeak * .997, mx, .06);                  // automatische Verstärkung
    const gain = .95 / this.wpeak, off = st === "none";
    const room = x => { const d = (x - w / 2) / (w / 2); return Math.sqrt(Math.max(0, 1 - d * d)) * h * .44; };
    for (let i = n - 1; i >= 0; i--) {
      const x = head - (pos - (this.total - n + i)) * cw;
      if (x < 0) break;
      if (x > head) continue;
      const c = cols[i], lim = room(x), fade = Math.min(1, x / (w * .3));
      const lo = Math.min(1, c[0] * gain), md = Math.min(1, c[1] * 1.4 * gain), hi = Math.min(1, c[2] * 2.2 * gain);
      g.globalAlpha = (off ? .35 : 1) * (.35 + .65 * fade);
      if (this.viz === "rgb") {
        const a = Math.max(lo, md, hi), m = a || 1;
        g.fillStyle = off ? "#777" : `rgb(${Math.round(60 + 195 * lo / m)},${Math.round(40 + 215 * md / m * .9)},${Math.round(60 + 195 * hi / m)})`;
        const y = Math.max(1, a * lim); g.fillRect(x, mid - y, cw + .4, y * 2);
      } else {
        for (const [v, col] of [[lo, "#2b6ef2"], [md, "#e8952c"], [hi, "#f4f4f4"]]) {
          const y = Math.max(.5, v * lim * (col === "#f4f4f4" ? .6 : col === "#e8952c" ? .8 : 1));
          g.fillStyle = off ? "#777" : col; g.fillRect(x, mid - y, cw + .4, y * 2);
        }
      }
    }
    g.globalAlpha = .9; g.fillStyle = "#fff"; g.fillRect(head + 1, mid - h * .3, 1.5, h * .6);   // Abspielposition
    g.globalAlpha = 1;
  },
  draw() {
    const cv = $("#spec");
    if (!cv) return;
    const f = this.frame, alive = f && Date.now() - this.last < 1500;
    // Glätten: schnell hoch, langsam runter – zeitbasiert, damit es bei jeder Bildrate gleich wirkt (Basis 60 Hz)
    const now = performance.now(), k = Math.min(6, Math.max(1, (now - (this._smT || now - 16.7)) / 16.7));
    this._smT = now;
    const up = .3 ** k, down = .86 ** k;
    for (let i = 0; i < 32; i++) {
      const t = alive ? f.bands[i] : 0, b = this.bands[i];
      this.bands[i] = t > b ? t - (t - b) * up : t + (b - t) * down;
    }
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (!w) return;
    if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
    const g = cv.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const [st, text] = this.state();
    const col = st === "none" ? "#e2786e" : st === "low" ? "#e0b46a" : "#6cc8a8";
    if (this.viz !== "bars") this.drawWave(g, w, h, st);
    else this.drawBars(g, w, h, col);
    const rms = alive ? f.rms : -90;
    const orb = $("#orb"), sig = $("#signal");
    if (orb && orb.dataset.sig !== st) orb.dataset.sig = st;
    if (sig && (sig.dataset.state !== st || $("#sigText").textContent !== text)) { sig.dataset.state = st; $("#sigText").textContent = text; }
    // dB-Zahl nur ~4× je Sekunde – schneller ist sie ohnehin nicht lesbar, jede Änderung kostet Layout
    const db = $("#sigDb"), dbt = alive ? `${Math.round(rms)} dB` : "";
    if (db && db.textContent !== dbt && (!dbt || now - (this._dbT || 0) > 250)) { this._dbT = now; db.textContent = dbt; }
    // Pegelbalken unter der Statuszeile (−60..0 dB) mit kurzem Spitzenwert-Halter
    const pk = alive ? f.peak : -90, pct = v => Math.max(0, Math.min(100, (v + 60) / 60 * 100));
    if (pk > this.peak || Date.now() - this.peakT > 1200) { this.peak = pk; this.peakT = Date.now(); }
    const vf = $("#vuFill"), vp = $("#vuPeak");
    const vw = `translateX(${(pct(rms) - 100).toFixed(1)}%)`, vl = `translateX(${(pct(this.peak) - 100).toFixed(1)}%)`;
    if (vf && this._vw !== vw) { this._vw = vw; vf.style.transform = vw; }
    if (vf && this._vc !== col) { this._vc = col; vf.style.background = col; }
    if (vp && this._vl !== vl) { this._vl = vl; vp.style.transform = vl; }
  },
};

// Fenster versteckt, minimiert oder im Tray: Pegel samt Aufnahme anhalten, beim Zeigen weiter
document.addEventListener("visibilitychange", () => document.hidden ? Meter.suspend() : Meter.resume());

async function scanDevices(kind, onPick) {
  const box = $("#scanOut");
  box.innerHTML = `<div class="scan-wait">${icon("search")}Höre kurz in alle Geräte hinein …</div>`;
  try {
    const list = await api(`/api/sources/scan?kind=${kind}`);
    const pct = db => Math.max(0, Math.min(100, (db + 70) / 70 * 100));
    box.innerHTML = `<div class="scan-list">${list.map(d => `
      <button class="scan-item ${d.signal ? "has" : ""}" data-name="${esc(d.name)}">
        <span class="scan-name">${esc(d.description.replace(/^Monitor of /, ""))}</span>
        <span class="scan-bar"><b style="width:${pct(d.db)}%"></b></span>
        <span class="scan-db">${d.db <= -89 ? "stumm" : Math.round(d.db) + " dB"}</span>
      </button>`).join("")}</div>`;
    $$(".scan-item", box).forEach(b => b.onclick = () => { box.innerHTML = ""; onPick(b.dataset.name); });
    const best = list.find(d => d.signal);
    if (!best) toast(kind === "desktop" ? "Kein Ausgabegerät spielt gerade Ton – läuft Musik?" : "Kein Mikrofon empfängt gerade Ton", "err");
  } catch (e) { box.innerHTML = ""; toast(e.message, "err"); }
}

/* ================================================================= Modal */
// onConfirm fehlt (reine Info-Dialoge wie „Fertig“) -> OK schließt nur
function modal({ title, text = "", body = "", confirm = "OK", cancel = "Abbrechen", danger = false, onConfirm = () => {}, onCancel, sticky = false, wide = false }) {
  const m = $("#modal");
  CtxMenu.close();
  $("#modalBox").classList.toggle("modal--wide", !!wide);
  m.dataset.sticky = sticky ? "1" : "";
  $("#modalBox").innerHTML = `<div class="modal-head"><h3>${esc(title)}</h3>${text ? `<p>${text}</p>` : ""}</div>
    ${body ? `<div class="modal-body">${body}</div>` : ""}
    <div class="modal-foot">${cancel === null ? "" : `<button class="btn btn--ghost" data-m="cancel">${esc(cancel)}</button>`}
    <button class="btn ${danger ? "btn--danger-solid" : "btn--primary"}" data-m="ok">${esc(confirm)}</button></div>`;
  m.classList.add("open");
  const close = () => m.classList.remove("open");
  const cb = $("[data-m=cancel]", m); if (cb) cb.onclick = () => { close(); onCancel?.(); };
  m.onclick = e => { if (e.target === m && !sticky) { close(); onCancel?.(); } };
  $("[data-m=ok]", m).onclick = async () => {
    const b = $("[data-m=ok]", m); b.disabled = true;
    try { await onConfirm($("#modalBox")); close(); } catch (e) { if (!e.silent) toast(e.message, "err"); b.disabled = false; }
  };
  const inp = $(".modal-body input.input", m);
  if (inp) { inp.focus(); inp.select(); inp.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); $("[data-m=ok]", m).click(); } }; }
  else $("[data-m=ok]", m).focus();
}

/* ================================================================= Views */
const Views = {};

/* ---------- Erkennen: großer Kreis; steht ein Ergebnis da, schrumpft er zur Zeile „Nächster Song?“ */
const songRow = i => `<div class="row row--history" data-id="${i.id}" tabindex="0" role="button">
  <div class="thumb-wrap">${i.cover ? `<img class="thumb" src="${esc(i.cover)}" alt="" loading="lazy">` : `<div class="thumb"></div>`}
    ${i.preview_url ? `<button class="thumb-play" ${playAttr(i)} aria-label="Hörprobe">${icon("play")}</button>` : ""}</div>
  <div class="cell-main"><div class="cell-title">${esc(i.title)}</div><div class="cell-sub">${esc(i.artists.join(", "))}</div></div>
  <div>${genreChip(i.genre, i.subgenre)}</div><div class="cell-muted">${i.bpm ? Math.round(i.bpm) : ""}</div>
  <div class="cell-muted" title="${esc(i.host || "")}">${relTime(i.ts)}${i.where ? ` · ${esc(i.where)}` : ""}</div>
  <div class="row-act">${icon("arrow")}</div></div>`;
const onRows = (box, fn) => $$(".row[data-id]", box).forEach(row => {
  row.onclick = e => { if (!e.target.closest("button, a")) fn(row.dataset.id); };
  row.onkeydown = e => { if (e.target === row && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); fn(row.dataset.id); } };
});
const RING = `<svg class="ring" viewBox="0 0 196 196"><circle class="ring-bg" cx="98" cy="98" r="92" fill="none" stroke-width="3"/><circle class="ring-fg" id="ringFg" cx="98" cy="98" r="92" fill="none" stroke-width="3" stroke-dasharray="578" stroke-dashoffset="578"/></svg>`;
const micOff = "Mikrofon ist aus und öffnet sich erst beim Klick";

Views.listen = async (main, _, params) => {
  const L = S.listen;
  if (S.status?.llm) api("/api/llm/warm", { method: "POST" }).catch(() => {});  // Modell schon mal laden
  if (params?.get("id")) L.current = await api(`/api/recognition/${params.get("id")}`).catch(() => L.current);
  main.innerHTML = `<div class="page view-enter" id="listenPage"></div>`;
  drawListen();
  Limits.refresh();
};
function drawListen() {
  const page = $("#listenPage"); if (!page) return;
  S.listen.current ? drawListenSong(page) : drawListenIdle(page);
}

function drawListenSong(page) {
  const L = S.listen;
  if (!$("#songBox", page)) {
    Meter.stop();   // kein Kreis mit Pegel zu sehen: auch nicht mithören
    page.innerHTML = `<div class="card strip"><div class="orb orb--mini" id="orb">${RING}<button class="orb-btn" id="orbBtn" aria-label="Nächsten Song erkennen"><span class="bars"><span></span><span></span><span></span><span></span><span></span></span></button></div>
        <div class="orb-state" id="orbState" aria-live="polite"></div><button class="btn btn--ghost" id="srcBtn">Quelle ändern</button></div>
      <div id="limitBox" class="limit-box"></div><div id="songBox"></div>`;
    $("#srcBtn").onclick = () => { L.running = false; stopHold(); L.current = null; L.msg = null; drawListen(); };
    $("#orbBtn").onclick = () => {
      if (L.auto && L.running) return stopListening();
      if (L.auto) { L.running = true; return listenOnce(); }
      L.current = null; L.msg = null; drawListen(); listenOnce();
    };
  }
  renderListenState();
  SongView.show($("#songBox"), L.current, r => { L.current = r; });
}

function drawListenIdle(page) {
  const L = S.listen, mic = L.mode === "mic", more = store.get("listenMore", false);
  const seg = (id, name, cur, list) => `<div class="segmented" id="${id}" role="group" aria-label="${name}">${list.map(([v, l, ic]) => `<button type="button" data-v="${v}" class="${v === cur ? "on" : ""}" aria-pressed="${v === cur}">${ic ? icon(ic) : ""}${l}</button>`).join("")}</div>`;
  page.innerHTML = `<div class="page-head"><h1>Jetzt erkennen</h1></div><div class="idle">
      <div class="orb orb--big ${L.busy ? "busy" : ""}" id="orb">${RING}<button class="orb-btn" id="orbBtn" aria-label="Song erkennen"><canvas id="spec"></canvas></button></div>
      <div class="orb-state" id="orbState" aria-live="polite"></div>
      <div id="limitBox" class="limit-box"></div>
      <div class="ctl">${seg("modeSeg", "Was wird erkannt", L.mode, [["desktop", "Ton vom PC", "monitor"], ["mic", "Mikrofon", "mic"]])}
        ${seg("runSeg", "Wie lange", L.auto ? "auto" : "one", [["one", "Ein Song"], ["auto", "Durchgehend"]])}
        <button class="btn btn--ghost" id="moreBtn" aria-expanded="${more}" aria-controls="moreBox">${icon("sliders")}Mehr Optionen</button></div>
      <div class="signal" id="signal" data-state="${mic ? "off" : "wait"}"><span class="sig-dot"></span><span id="sigText">${mic ? micOff : "Verbinde mit Gerät …"}</span><button class="link-btn" id="sigFind">${icon("search")}Gerät mit Signal finden</button></div>
      <div class="card listen-more" id="moreBox" ${more ? "" : "hidden"}></div>
    </div><div id="recent"></div>`;
  $$("#modeSeg button").forEach(b => b.onclick = () => {
    L.mode = b.dataset.v; L.running = false; stopHold(); L.msg = null;
    // gespeichertes Gerät dieser Quelle wiederherstellen (nicht auf Standard zurückfallen)
    const saved = S.prefs?.[`device_${L.mode}`];
    L.source = saved && !S.prefs.missing?.includes(`device_${L.mode}`) ? saved : L.mode;
    savePrefs({ mode: L.mode }); drawListen();
  });
  // Datenschutz: Der Umschalter startet nichts. Gesendet wird erst nach Klick auf den Kreis.
  $$("#runSeg button").forEach(b => b.onclick = () => {
    L.auto = b.dataset.v === "auto"; L.msg = null; if (!L.auto) { L.running = false; stopHold(); }
    $$("#runSeg button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); renderListenState();
  });
  $("#moreBtn").onclick = () => openListenMore($("#moreBox").hidden);
  $("#sigFind").onclick = async () => { await openListenMore(true); findDevice(); };
  $("#orbBtn").onclick = () => {
    if (L.auto && L.running) return stopListening();
    if (L.busy) return;
    if (L.auto) L.running = true;
    listenOnce();
  };
  // Der Pegel vom PC läuft live mit (bleibt auf dem PC). Das Mikrofon öffnet sich nur beim Erkennen oder beim Testen.
  if (mic) Meter.stop(); else Meter.start(L.source);
  if (more) openListenMore(true);
  renderListenState(); if (L.busy) ringProgress();
  api("/api/history?limit=6").then(items => {
    const box = $("#recent"); if (!box) return;
    box.innerHTML = items.length ? `<div class="section-title">Zuletzt erkannt<a class="btn btn--sm btn--ghost" href="#/history">Ganzer Verlauf</a></div><div class="rows">${items.map(songRow).join("")}</div>`
      : `<div class="empty">${icon("wave")}<h3>Noch nichts erkannt</h3><p>Spiel Musik ab und klick auf den Kreis. Der Song erscheint hier, mit Hörprobe, Genre und passender Playlist.</p></div>`;
    hydrateIcons(box); Player.sync();
    onRows(box, async id => { L.current = await api(`/api/recognition/${id}`); L.msg = null; drawListen(); $("#main").scrollTop = 0; });
  }).catch(() => {});
}

/* „Mehr Optionen“: Gerät, Pegel, Aufnahmedauer, Anzeige im Kreis */
async function openListenMore(on) {
  const L = S.listen, box = $("#moreBox"); if (!box) return;
  box.hidden = !on; $("#moreBtn").setAttribute("aria-expanded", String(on)); store.set("listenMore", on);
  if (!on) return;
  // jedes Mal neu: Anwendungen tauchen nur auf, solange sie gerade etwas abspielen
  S.sources = await api("/api/sources").catch(() => S.sources || []);
  if (!box.isConnected) return;
  const mic = L.mode === "mic", devices = S.sources.filter(s => s.kind === L.mode), apps = mic ? [] : S.sources.filter(s => s.kind === "app");
  const savedApp = L.source.startsWith("app:") && !apps.some(a => a.name === L.source) ? L.source : null;
  const opt = s => `<option value="${esc(s.name)}" ${L.source === s.name ? "selected" : ""}>${esc(s.description.replace(/^Monitor of /, ""))}</option>`;
  box.innerHTML = `<div class="r"><label for="device">Gerät</label><div><select class="select" id="device">
        <option value="${L.mode}">Standard${mic ? "-Mikrofon" : "-Ausgabe"}</option><optgroup label="Geräte">${devices.map(opt).join("")}</optgroup>
        ${mic ? "" : `<optgroup label="Nur eine Anwendung (optional)">${apps.map(opt).join("")}${savedApp ? `<option value="${esc(savedApp)}" selected>${esc(savedApp.slice(4))} – spielt gerade nichts</option>` : ""}
          ${!apps.length && !savedApp ? `<option disabled>${S.status?.apps === false ? "nur mit PipeWire" : "keine Anwendung spielt gerade Ton ab"}</option>` : ""}</optgroup>`}</select>
        ${mic ? "" : tip("Anwendung wählen, um nur z. B. den Browser oder Spotify zu hören – Sprachchats (Discord, Teams …) werden nie angeboten.")}
        <button class="link-btn" id="scanBtn">${icon("search")}Gerät mit Signal finden</button><div id="scanOut"></div></div></div>
    <div class="r"><span>Pegel</span><div><div class="vu" title="−60 bis 0 dB"><span class="vu-t"><b id="vuFill"></b></span><i id="vuPeak"></i></div><span class="sig-db num" id="sigDb"></span>
        ${mic ? `<button class="btn btn--sm" id="micTest">${icon("mic")}Testen (10 s, bleibt auf dem PC)</button>` : ""}</div></div>
    <div class="r"><span>Aufnahmedauer</span><div><div class="segmented" id="secSeg">${[6, 10, 15, 20].map(s => `<button type="button" data-s="${s}" class="${L.seconds === s ? "on" : ""}">${s} s</button>`).join("")}</div></div></div>
    <div class="r"><label for="vizSel">Anzeige im Kreis</label><div><select class="select" id="vizSel">${VIZ.map(([id, n, d]) => `<option value="${id}" title="${esc(d)}" ${Meter.viz === id ? "selected" : ""}>${n}</option>`).join("")}</select><span class="cell-sub">auch im Schwebe-Icon</span></div></div>`;
  hydrateIcons(box);
  $("#device").onchange = e => useDevice(e.target.value, "Gerät gespeichert");
  $("#scanBtn").onclick = findDevice;
  $("#micTest")?.addEventListener("click", () => Meter.test(L.source));
  $$("#secSeg button").forEach(b => b.onclick = () => { L.seconds = +b.dataset.s; savePrefs({ seconds: L.seconds }); $$("#secSeg button").forEach(x => x.classList.toggle("on", x === b)); });
  $("#vizSel").onchange = e => Meter.setViz(e.target.value);
}
function useDevice(name, msg) {
  const L = S.listen; L.source = name; savePrefs({ [`device_${L.mode}`]: name });
  if (S.prefs) S.prefs.missing = (S.prefs.missing || []).filter(k => k !== `device_${L.mode}`);
  if (L.mode !== "mic") Meter.restart(name);
  toast(msg);
}
const findDevice = () => scanDevices(S.listen.mode, name => {
  const sel = $("#device");
  if (![...sel.options].some(o => o.value === name)) sel.add(new Option(name, name));
  sel.value = name; useDevice(name, "Gerät gewählt und gespeichert");
});
function stopListening() {
  const L = S.listen; L.running = false; stopHold(); L.msg = L.current ? null : ["Gestoppt", "Klick startet wieder"]; renderListenState();
}

function renderListenState() {
  const L = S.listen, st = $("#orbState");
  liveDot();
  if (!st) return;
  const song = !!$("#songBox"), run = L.auto && L.running;
  $("#orb").classList.toggle("busy", L.busy);
  $("#orbBtn").setAttribute("aria-label", run ? "Stoppen" : song ? "Nächsten Song erkennen" : "Song erkennen");
  let a, b;
  if (L.busy) [a, b] = L.phase === "rec" ? [run ? "Hört durchgehend zu" : "Hört zu …", run ? "Klick zum Stoppen" : "noch einen Moment"]
    : ["Sucht den Song …", L.phase === "rec3" && L.tempoRun ? "prüft auch Slowed- und Sped-up-Versionen (höchstens 25 s)" : run ? "Klick zum Stoppen" : ""];
  else if (run) [a, b] = ["Hört durchgehend zu", `${L.msg ? L.msg.filter(Boolean).join(" · ") : "Jeder neue Song landet im Verlauf"} · Klick zum Stoppen`];
  else if (L.msg) [a, b] = L.msg;
  else if (song) [a, b] = ["Nächster Song?", `${L.mode === "mic" ? "Mikrofon" : "Ton vom PC"}, ${L.auto ? "durchgehend" : "ein Song"}`];
  else [a, b] = ["Zum Erkennen klicken", L.auto ? "Erkennt jeden neuen Song, bis du stoppst" : ""];
  const player = !L.busy && !run && L.player, offer = !L.busy && !run && (L.longOffer || L.tempoOffer || L.player);
  st.innerHTML = `<strong>${esc(a)}</strong><span>${esc(b || "")}</span>${player ? `<p class="orb-player">Dein Player meldet: <b>${esc(player.artist)} – ${esc(player.title)}</b></p>` : ""}${offer ? `<div class="btn-row">
    ${player ? `<button class="btn btn--sm btn--primary" id="takeBtn" title="Legt den Song in den Verlauf und schlägt Genre und Cover nach. Diese Stelle erkennt die App beim nächsten Mal selbst">Diesen Song übernehmen</button>` : ""}
    ${L.longOffer ? `<button class="btn btn--sm" id="longBtn" title="Nimmt 20 Sekunden auf und schickt Shazam den mittleren Abschnitt – hilft, wenn der Anfang ein leises Intro oder Gerede war. Weiterhin nur eine Shazam-Anfrage.">Länger aufnehmen (20 s)</button>` : ""}
    ${L.tempoOffer ? `<button class="btn btn--sm btn--ghost" id="tempoBtn" title="Nimmt neu auf und fragt Shazam zusätzlich mit 2–3 umgerechneten Tempi – kostet mehr Anfragen">Als Slowed- oder Sped-up-Version suchen</button>` : ""}</div>` : ""}`;
  $("#takeBtn", st)?.addEventListener("click", takePlayer);
  $("#longBtn", st)?.addEventListener("click", () => listenOnce({ seconds: 20 }));
  $("#tempoBtn", st)?.addEventListener("click", () => listenOnce({ tempo: true }));
}

// Kein Dienst kennt den Song, aber der Player hat Titel und Künstler gemeldet. Erst dieser Klick schlägt damit etwas nach.
async function takePlayer() {
  const L = S.listen, p = L.player;
  if (!p || L.busy) return;
  L.busy = true; L.phase = "rec2"; L.player = null; L.longOffer = L.tempoOffer = false;
  renderListenState(); ringProgress();
  try {
    const r = await api("/api/listen/take", { method: "POST", body: { id: p.id } });
    L.current = r; L.lastKey = r.key; L.msg = null;
    drawListen(); refreshMeta();
  } catch (e) { L.msg = ["Nicht übernommen", e.message]; }
  L.busy = false; renderListenState(); ringProgress();
}

function ringProgress() {
  const L = S.listen, fg = $("#ringFg");
  if (fg) {
    const total = L.seconds * 1000 + 1500;
    const p = L.busy ? (L.phase === "rec" ? Math.min(1, (Date.now() - L.started) / total) : 1) : 0;
    fg.style.strokeDashoffset = String(578 * (1 - p));
  }
  if (L.busy) requestAnimationFrame(ringProgress);
}

// modal() als Frage mit Ergebnis (true/Wert bei OK, false bei Abbrechen)
const ask = opts => new Promise(res => modal({ ...opts, sticky: true,
  onConfirm: async box => res(opts.value ? opts.value(box) : true), onCancel: () => res(false) }));

const RAW_ENGINES = { audd: "AudD", acrcloud: "ACRCloud" };
async function ensureListenConsent(mode) {
  const P = S.prefs || {};
  if (mode === "mic" && !P.mic_ack) {
    const ok = await ask({ title: "Mikrofon – kurzer Hinweis", confirm: "Verstanden", cancel: "Abbrechen",
      text: "Bitte lesen, bevor du das Mikrofon nutzt:",
      body: `<div class="privacy-note">
        <p>Das Mikrofon nimmt <b>alles</b> im Raum auf – auch Gespräche. In Deutschland ist es strafbar, das nicht öffentlich gesprochene Wort anderer ohne ihr Einverständnis aufzunehmen (§ 201 StGB).</p>
        <p>Nutze das Mikrofon deshalb nur für Musik und nur, wenn niemand ungewollt mit aufgenommen wird. Sag Anwesenden kurz Bescheid.</p>
        <p class="muted">SH-Tunebridge speichert keine Aufnahmen: Der Ausschnitt wird direkt nach der Erkennung gelöscht.</p></div>` });
    if (!ok) return false;
    savePrefs({ mic_ack: true });
  }
  const raw = (S.status?.engines || []).filter(e => RAW_ENGINES[e]);
  if (raw.length && (P[`send_audio_${mode}`] ?? null) === null) {
    const names = raw.map(e => RAW_ENGINES[e]).join(" und ");
    const v = await ask({ title: "Welche Erkennungsdienste?", confirm: "Speichern", cancel: "Abbrechen",
      text: `Gilt für ${mode === "mic" ? "das Mikrofon" : "Desktop-Audio"} – jederzeit in den Einstellungen unter „Datenschutz“ änderbar.`,
      body: `<label class="choice"><input type="radio" name="sa" value="0" checked><div><b>Nur Shazam${mode === "mic" ? " (empfohlen)" : ""}</b>
          <span>Es verlässt nur ein auf deinem Rechner berechneter Fingerabdruck den PC – kein hörbares Audio.</span></div></label>
        <label class="choice"><input type="radio" name="sa" value="1"><div><b>Zusätzlich ${esc(names)}</b>
          <span>Der Aufnahme-Ausschnitt (${S.listen.seconds} s Audio) wird an ${esc(names)} gesendet. Findet mehr Songs, aber ${mode === "mic" ? "Gespräche im Raum würden mitgeschickt." : "auch laufende Sprach-/Videoanrufe würden mitgeschickt."}</span></div></label>`,
      value: box => $("input[name=sa]:checked", box).value });   // "0" | "1"; Abbrechen = false
    if (v === false) return false;
    savePrefs({ [`send_audio_${mode}`]: v === "1" });
  }
  return true;
}

function stopHold() { S.listen.hold?.(); S.listen.hold = null; }

const fmtClock = s => `${Math.floor(s / 60)}:${String(Math.max(0, Math.round(s % 60))).padStart(2, "0")}`;
const HOLD_WHY = { player: "Player meldet neuen Titel", stille: "Pause erkannt", klang: "Klang hat sich geändert", zeit: "Song müsste zu Ende sein" };

/* Durchgehend: lokal warten, bis der Song wechselt – statt alle paar Sekunden Shazam zu fragen */
function holdForChange(r) {
  const L = S.listen;
  const known = r.found && r.left != null;
  if (known && r.left < 6) return Promise.resolve("zeit");
  const limit = known ? Math.min(r.left + 2, 240) : r.found ? 90 : 30;
  const head = r.found ? (r.local ? "Derselbe Song läuft (lokal erkannt)" : "Derselbe Song läuft") : "Nicht erkannt";
  return new Promise(res => {
    let done = false;
    const finish = why => { if (done) return; done = true; if (L.hold === cancel) L.hold = null; feed.close(); res(why); };
    const cancel = () => finish("zu");
    const feed = live("hold", { source: L.source, limit: Math.round(limit) }, d => {
      if (d.done) return finish(d.why);
      if (!(L.auto && L.running)) return finish("stop");
      L.msg = [head, `nächste Prüfung in ${fmtClock(d.left)} oder sofort bei Songwechsel – ohne Online-Abfrage`];
      renderListenState();
    }, err => finish(err ? "fehler" : "zu"));
    L.hold = cancel;
  });
}

async function listenOnce(opts = {}) {
  const L = S.listen;
  stopHold();
  if (L.busy) return;
  if (!(await ensureListenConsent(L.mode))) { L.running = false; renderListenState(); return; }
  await Limits.refresh();
  if (Limits.wait("shazam") > 0) {
    if (L.auto && L.running) {   // durchgehend: Pause abwarten, dann weiter
      L.msg = ["Shazam-Limit, wartet kurz", `geht in ${Limits.wait("shazam")} s automatisch weiter`]; renderListenState();
      await sleep(Math.min(Limits.wait("shazam"), 5) * 1000 + 300);
      if (L.auto && L.running) listenOnce();
      return;
    }
    L.msg = ["Shazam-Limit erreicht", `Nichts aufgenommen – wieder frei in ${Limits.wait("shazam")} s`]; renderListenState();
    return;
  }
  L.busy = true; L.phase = "rec"; L.started = Date.now(); L.msg = null; L.tempoOffer = false; L.longOffer = false; L.player = null;
  const secs = opts.seconds || L.seconds;
  L.tempoRun = !!opts.tempo;
  let last = null;
  renderListenState(); ringProgress();
  const micMeter = L.mode === "mic" && !!$("#spec");
  if (micMeter) Meter.start(L.source);
  const t = setTimeout(() => { L.phase = "rec2"; renderListenState(); }, secs * 1000 + 1500);
  const t2 = setTimeout(() => { L.phase = "rec3"; renderListenState(); }, secs * 1000 + 6500);
  try {
    const r = await api("/api/listen", { method: "POST", body: { mode: L.mode, source: L.source, seconds: secs, skip_key: L.auto ? L.lastKey : null, force: !!opts.force, auto: !!L.auto, tempo: !!opts.tempo } });
    last = r;
    L.tempoOffer = !L.auto && !r.same && !!r.tempo_offer;
    L.longOffer = !L.auto && !r.found && !r.silent && !r.limited && secs < 20;
    L.player = r.player || null;
    if (!r.found && r.silent) L.msg = ["Kein Ton angekommen", `Pegel ${Math.round(r.level_db)} dB – anderes Gerät wählen oder „Gerät mit Signal finden“`];
    else if (r.limited || (!r.found && /Limit|antwortet nicht/.test(r.errors?.shazam || ""))) {
      L.msg = ["Shazam-Limit erreicht", (r.errors?.shazam || "").replace(/^\w+: /, "")];
    }
    else if (!r.found) L.msg = ["Nichts erkannt", `Ton kam an (${Math.round(r.level_db)} dB) – länger aufnehmen oder anderen Teil probieren${r.notice ? " · " + r.notice : ""}${r.missed ? " · gemerkt unter Verlauf › Nicht erkannt" : ""}`];
    else if (r.same) L.msg = ["Läuft noch", L.current ? `${L.current.track.artists[0]} – ${L.current.track.title}` : ""];
    else {
      L.current = r; L.lastKey = r.key;
      L.msg = null;
      drawListen(); refreshMeta();
      if (r.notice) toast(r.notice);
      if (location.hash !== "#/listen" && location.hash !== "") toast(`Erkannt: ${r.track.artists[0]} – ${r.track.title}`);
    }
  } catch (e) { L.msg = ["Fehler", e.message]; L.running = false; }
  clearTimeout(t); clearTimeout(t2);
  Limits.refresh();
  if (micMeter && !Meter.testing) Meter.stop();
  L.busy = false; renderListenState(); ringProgress();
  if (L.auto && L.running) {
    const why = last && !last.silent && !last.limited ? await holdForChange(last) : (await sleep(1500), null);
    if (why === "fehler" || why === "zu") await sleep(3000);
    if (L.auto && L.running) { if (HOLD_WHY[why]) L.msg = [HOLD_WHY[why], "prüfe neu …"]; listenOnce(); }
    else renderListenState();
  }
}

/* ---------- Verlauf (samt „Nicht erkannt“) */
Views.history = async (main, _, params) => {
  main.innerHTML = `<div class="page"><div class="page-head"><h1>Verlauf</h1></div>${skeletonRows(6)}</div>`;
  let items, miss, q = "", gf = "", of = params?.get("zeigen") === "fehlt" ? "miss" : "";
  const load = async () => {
    [items, miss] = await Promise.all([api("/api/history?limit=5000"), api("/api/misses").catch(() => null)]);
    if (new Set(items.map(i => i.host)).size > 1) items.forEach(i => { i.where = i.host; });
  };
  await load();
  const origin = i => i.source === "shazam-app" ? "shazam" : (i.host || "").startsWith("Handy") ? "handy" : "pc", num = n => n.toLocaleString("de-DE");
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Verlauf</h1></div>
    <div class="bar-row"><div class="input-icon grow">${icon("search")}<input class="input" id="hq" placeholder="Titel oder Künstler suchen …" aria-label="Verlauf durchsuchen"></div>
      <select class="select" id="ho" aria-label="Woher"></select><select class="select" id="hf" aria-label="Genre"></select></div>
    <div id="hNote"></div><div class="rows" id="hrows"></div></div>`;
  const fill = () => {                                             // Auswahlfelder samt Zahlen
    const ho = $("#ho", main), hf = $("#hf", main); if (!ho) return false;     // Seite inzwischen gewechselt
    const origins = [["pc", "Am PC"], ["handy", "Am Handy"], ["shazam", "Shazam-App"]].map(([k, l]) => [k, l, items.filter(i => origin(i) === k).length]).filter(x => x[2]);
    const genres = [...new Set(items.map(i => i.genre).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));
    ho.innerHTML = `<option value="">Alle Quellen (${num(items.length)})</option>${origins.map(([k, l, n]) => `<option value="${k}">${l} (${num(n)})</option>`).join("")}<option value="miss">Nicht erkannt (${num(miss?.items?.length || 0)})</option>`;
    hf.innerHTML = `<option value="">Alle Genres</option>${genres.map(g => `<option>${esc(g)}</option>`).join("")}`;
    ho.value = of; hf.value = gf; return true;
  };
  fill();
  const draw = () => {
    const box = $("#hrows"), missing = of === "miss", note = $("#hNote");
    $("#hq").disabled = $("#hf").disabled = missing; box.classList.toggle("rows", !missing);
    note.innerHTML = of === "shazam" ? `<div class="notice">${icon("info")}<div>Diese Songs hat dein Handy aus der Shazam-App übernommen. Sie stehen auch als Playlist „Shazams vom Handy“ bereit und lassen sich nach Genre einsortieren und übertragen.</div>
        <a class="btn btn--sm btn--primary" href="#/services?svc=shazam&pl=h0&name=${enc("Shazams vom Handy")}">${icon("split")}Einsortieren</a></div>`
      : missing ? `<p class="page-note">Songs, die nicht erkannt wurden oder kein Genre bekamen. Weitergegeben wird nur, was du erlaubt hast oder selbst sendest.</p>` : "";
    hydrateIcons(note);
    if (missing) return Misses.render(box, () => load().then(() => { if (fill() && of !== "miss") draw(); }, () => null));
    const f = items.filter(i => (!gf || i.genre === gf) && (!of || origin(i) === of) && (!q || `${i.title} ${i.artists.join(" ")}`.toLowerCase().includes(q)));
    box.innerHTML = f.length ? f.map(songRow).join("") : items.length ? `<div class="cell-sub" style="padding:16px 12px">Nichts gefunden.</div>`
      : `<div class="empty">${icon("clock")}<h3>Noch leer</h3><p>Erkannte Songs landen automatisch hier.</p></div>`;
    hydrateIcons(box); Player.sync();
    onRows(box, id => openDrawer(() => api(`/api/recognition/${id}`)));
  };
  $("#hq").oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
  $("#ho").onchange = e => { of = e.target.value; draw(); };
  $("#hf").onchange = e => { gf = e.target.value; draw(); };
  draw();
};

/* ---------- Mix-Tracklists: Erkennungen am Stück (weniger als 15 Minuten Pause) */
Views.tracklists = async (main) => {
  main.innerHTML = `<div class="page"><div class="page-head"><h1>Mix-Tracklists</h1></div>${skeletonRows(4)}</div>`;
  const list = await api("/api/mixlog");
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Mix-Tracklists</h1></div>
    ${list.length ? `<p class="page-note">Songs, die am Stück erkannt wurden (weniger als 15 Minuten Pause), zum Beispiel ein DJ-Mix.</p>
      <div class="tlists">${list.map(s => `<div class="tlist"><div class="sug-ico">${icon("disc")}</div><div style="min-width:0"><div class="cell-title">${esc(s.label)}</div><div class="cell-sub">${s.count} Songs: ${s.first.map(esc).join(", ")}${s.count > s.first.length ? " …" : ""}</div></div>
        <div class="btn-row"><button class="btn btn--sm" data-sess="${s.id}">Öffnen</button><button class="btn btn--sm btn--ghost" data-save="${s.id}" data-label="${esc(s.label)}">Als Playlist</button></div></div>`).join("")}</div>`
    : `<div class="empty">${icon("disc")}<h3>Noch keine Tracklist</h3><p>Sie entsteht, wenn mehrere Songs am Stück erkannt werden. Stell dafür unter „Jetzt erkennen“ auf „Durchgehend“.</p><a class="btn" href="#/listen" style="margin-top:16px">${icon("wave")}Jetzt erkennen</a></div>`}</div>`;
  hydrateIcons(main);
  $$("[data-sess]", main).forEach(b => b.onclick = () => mixTracklist(+b.dataset.sess));
  $$("[data-save]", main).forEach(b => b.onclick = () => modal({ title: "Als Playlist speichern", confirm: "Speichern",
    body: `<input class="input" id="tlName" value="${esc(`Mix ${b.dataset.label.split(",")[0]}`)}" aria-label="Name der Playlist" style="width:100%">`,
    onConfirm: box => saveMixlog(+b.dataset.save, $("#tlName", box).value.trim()) }));
};
async function saveMixlog(sid, name) {
  if (!name) { toast("Bitte einen Namen eingeben", "err"); throw { silent: true }; }
  const r = await api(`/api/mixlog/${sid}/save`, { method: "POST", body: { name } });
  toast(`„${r.name}“: ${r.added} Songs`); refreshMeta();
}

async function mixTracklist(sid) {
  let fmt = store.get("mixFmt", "offset"), genre = store.get("mixGenre", false), d;
  const load = async () => { d = await api(`/api/mixlog/${sid}?fmt=${fmt}&genre=${genre}`); const ta = $("#mxText"); if (ta) ta.value = d.text; return d; };
  try { await load(); } catch (e) { return toast(e.message, "err"); }
  modal({ title: "Tracklist", text: esc(`${d.label} · ${d.count} Songs`), wide: true, confirm: "Kopieren", cancel: "Schließen",
    body: `<div class="segmented" id="mxFmt">${[["offset", "Zeit ab Start (00:00)"], ["clock", "Uhrzeit"], ["plain", "Nur nummeriert"]].map(([v, l]) => `<button data-f="${v}" class="${v === fmt ? "on" : ""}">${l}</button>`).join("")}</div>
      <label class="check" style="display:flex;gap:8px;margin:10px 0"><input type="checkbox" id="mxGenre" ${genre ? "checked" : ""}><span>Genre dazuschreiben</span></label>
      <textarea class="input mx-text" id="mxText" spellcheck="false" readonly>${esc(d.text)}</textarea>
      <div class="cell-sub" style="margin-top:6px;white-space:normal">Zeitstempel = Zeitpunkt der Erkennung (ein paar Sekunden nach Songbeginn). „Zeit ab Start“ passt z. B. als YouTube-Kapitel oder SoundCloud-Beschreibung.</div>
      <div class="mx-save"><input class="input" id="mxName" value="${esc(`Mix ${d.label.split(",")[0]}`)}" aria-label="Name der Playlist">
        <button class="btn btn--sm" id="mxSave">${icon("plus")}Als Playlist speichern</button></div>`,
    onConfirm: async () => { toast(await Clip.write($("#mxText").value) ? "Tracklist kopiert" : "Kopieren nicht möglich"); throw { silent: true }; } });
  hydrateIcons($("#modalBox"));
  $$("#mxFmt button").forEach(b => b.onclick = async () => { fmt = b.dataset.f; store.set("mixFmt", fmt); $$("#mxFmt button").forEach(x => x.classList.toggle("on", x === b)); await load(); });
  $("#mxGenre").onchange = async e => { genre = e.target.checked; store.set("mixGenre", genre); await load(); };
  $("#mxSave").onclick = async () => {
    try { await saveMixlog(sid, $("#mxName").value.trim()); } catch (e) { if (!e.silent) toast(e.message, "err"); }
  };
}

/* ---------- Playlists */
function mosaic(p) {
  const covers = (p.covers || []).filter(Boolean);
  const top = p.top?.[0];
  const col = top ? genreColor(top[2], top[3]) : null;
  if (covers.length >= 4) return `<div class="mosaic">${covers.slice(-4).map(c => `<img src="${esc(c)}" alt="" loading="lazy">`).join("")}</div>`;
  if (covers.length) return `<div class="mosaic single"><img src="${esc(covers[covers.length - 1])}" alt="" loading="lazy"></div>`;
  return `<div class="mosaic"><div class="mosaic-ph" ${col ? `style="--g:${col}"` : ""}>${icon("stack")}</div></div>`;
}

/* ================================================================= Meine Musik: gemeinsame Bausteine */
const nOf = (n, one, many) => `${(n || 0).toLocaleString("de-DE")} ${n === 1 ? one : many}`;
const nSongs = n => nOf(n, "Song", "Songs");
const durText = ms => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} Std. ${m % 60} Min.` : `${m} Min.`; };
const withPreview = t => ({ ...t, artists: t.artists?.length ? t.artists : (t.artist ? [t.artist] : []),
  preview_url: t.preview_url || `deezer:${(t.artists || [])[0] || t.artist || ""}|${t.title}` });
const crumb = (href, name) => `<a class="crumb" href="${href}">${icon("chevron")}${esc(name)}</a>`;
const thumbHtml = t => t.cover ? `<img class="thumb" src="${esc(t.cover)}" alt="" loading="lazy">` : `<div class="thumb"></div>`;
/* Anteile der Genres als Balken, darunter die vier größten in Prozent */
const distBar = dist => {
  const all = (dist || []).reduce((a, g) => a + g.count, 0); if (!all) return "";
  return `<div class="dist" role="img" aria-label="Genres: ${esc(dist.map(g => `${g.label} ${g.count}`).join(", "))}">${dist.map(g => `<b title="${esc(g.label)}: ${g.count}" style="flex:${g.count};background:${genreColor(g.genre, g.subgenre)}"></b>`).join("")}</div>
    <p class="note">${dist.slice(0, 4).map(g => `${esc(g.label)} ${Math.max(1, Math.round(g.count / all * 100))} %`).join(", ")}</p>`;
};
/* Lange Listen in Portionen: erst ein Schwung Zeilen, dann „Weitere anzeigen“ */
function portions(box, list, row, step = 120, rest = step) {
  let n = 0;
  const more = () => {
    $(":scope > .more", box)?.remove();
    const from = n, part = list.slice(n, n + (n ? rest : step)); n += part.length;
    box.insertAdjacentHTML("beforeend", part.map((x, k) => row(x, from + k)).join("") + (n < list.length ? `<button type="button" class="btn btn--sm btn--ghost more">${rest > step ? `Alle ${list.length} zeigen` : `Weitere anzeigen (${(list.length - n).toLocaleString("de-DE")} übrig)`}</button>` : ""));
    hydrateIcons(box); Player.sync();
    const b = $(":scope > .more", box); if (b) b.onclick = more;
  };
  box.innerHTML = ""; more();
}

/* Kopf einer Playlist (eigene, Dienst, Link): Zurück, Cover, Name, Umfang, Genres, Werkzeuge */
const plFacts = o => { const ms = o.tracks.reduce((a, t) => a + (t.duration_ms || 0), 0);
  return `<p>${nSongs(o.tracks.length)}${o.where || ""}${ms ? `, ${durText(ms)}` : ""}</p>${distBar(o.dist || distOf(o.tracks))}`; };
/* Genres zählen: [{label, genre, subgenre, count}], größte zuerst; ganz ohne Genre-Angaben leer */
function distOf(tracks) {
  const m = new Map(); if (!tracks.some(t => t.genre)) return [];
  for (const t of tracks) { const k = t.subgenre || t.genre || "Unsortiert"; if (!m.has(k)) m.set(k, { label: k, genre: t.genre, subgenre: t.subgenre, count: 0 }); m.get(k).count++; }
  return [...m.values()].sort((a, b) => b.count - a.count);
}
function plHead(o) {
  const top = distOf(o.tracks)[0], covers = [...new Set(o.tracks.map(t => t.cover).filter(Boolean))].slice(0, 4);
  return `${crumb(...o.back)}
    <div class="plh"><div class="plh-art">${mosaic({ covers, top: top ? [[0, 0, top.genre, top.subgenre]] : [] })}</div>
      <div class="plh-t"><h1 id="plTitle" spellcheck="false">${esc(o.title)}</h1><div id="plFacts">${plFacts(o)}</div></div></div>
    <div class="tools">${o.tools}</div>`;
}
/* Suche und Sortierung über der Songliste */
const plFilter = sorts => `<div class="bar-row"><div class="input-icon">${icon("search")}<input class="input" id="plQ" placeholder="In dieser Playlist suchen" aria-label="In dieser Playlist suchen" autocomplete="off" spellcheck="false"></div>
  <select class="select" id="plSort" aria-label="Songs sortieren">${sorts.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></div><div class="tl" id="plList"></div>`;

/* Songliste mit Suche und Sortierung. items: [{t, c3, c4, act, key}] – t = Song (mit artists) */
function plList(main, items, o) {
  const box = $("#plList", main);
  let q = "", by = "";
  const key = { title: x => x.t.title || "", artist: x => (x.t.artists || [])[0] || "", genre: x => x.t.subgenre || x.t.genre || "~",
    album: x => x.t.album || "~", dur: x => x.t.duration_ms || 0 };
  const draw = () => {
    let view = items.map((x, i) => ({ ...x, i }));
    if (q) view = view.filter(x => `${x.t.title} ${(x.t.artists || []).join(" ")} ${x.t.album || ""} ${x.t.genre || ""} ${x.t.subgenre || ""}`.toLowerCase().includes(q));
    if (by) view.sort((a, b) => { const A = key[by](a), B = key[by](b); return typeof A === "number" ? A - B : A.localeCompare(B, "de"); });
    box.innerHTML = view.length ? view.map(x => `<div class="tl-row" data-i="${x.i}" ${x.key ? `data-key="${esc(x.key)}" tabindex="0" role="button"` : ""}>
        <div class="tl-idx"><span class="num">${x.i + 1}</span><button class="tl-play" ${playAttr(x.t)} aria-label="Hörprobe">${icon("play")}</button></div>
        <div class="tl-main">${thumbHtml(x.t)}<div class="cell-main"><div class="cell-title">${esc(x.t.title)}</div><div class="cell-sub">${esc((x.t.artists || []).join(", "))}</div></div></div>
        <div class="tl-c3">${x.c3 || ""}</div><div class="tl-c4 cell-muted">${x.c4 || ""}</div><div class="tl-act">${x.act || ""}</div></div>`).join("")
      : `<div class="empty">${icon("search")}<h3>${q ? "Nichts gefunden" : "Leer"}</h3><p>${q ? "Versuch einen anderen Suchbegriff." : esc(o.empty || "")}</p></div>`;
    hydrateIcons(box); Player.sync();
    if (!o.coversAsked) {
      o.coversAsked = true;
      const none = !$(".plh-art img", main);
      lazyCovers(box, items.map(x => x.t).slice(0, 60), i => `.tl-row[data-i="${i}"]`).then(() => {
        const cv = [...new Set(items.map(x => x.t.cover).filter(Boolean))].slice(0, 4), art = $(".plh-art", main);
        if (none && cv.length && art) art.innerHTML = mosaic({ covers: cv, top: [] });   // Cover-Bild vom Anbieter, nicht gespeichert
      });
    }
  };
  box.onclick = e => { const row = e.target.closest(".tl-row"); if (row) o.click?.(items[+row.dataset.i], e); };
  box.ondblclick = e => { const row = e.target.closest(".tl-row"); if (row && !e.target.closest("button")) $(".tl-play", row)?.click(); };
  box.onkeydown = e => { if (e.key === "Enter" && e.target.classList.contains("tl-row")) e.target.click(); };
  $("#plQ", main).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
  $("#plSort", main).onchange = e => { by = e.target.value; draw(); };
  $("#plPlay", main).onclick = () => Player.playList(items.map(x => x.t));
  $("#plShuffle", main).onclick = () => Player.playList(items.map(x => x.t), true);
  draw();
  return { draw };
}
const PLAY_TOOLS = (cls = "btn--primary") => `<button class="btn ${cls}" id="plPlay" title="Hörproben nacheinander abspielen">${icon("play")}Abspielen</button><button class="btn" id="plShuffle" title="Hörproben in zufälliger Reihenfolge">${icon("shuffle")}Zufällig</button>`;

/* ---------- Playlists (Übersicht): Kacheln nach Genre, darüber „Auf diesem PC | verbundene Dienste“ */
const plHref = (name, card = "") => `#/playlists/${enc(name)}${card ? `?karte=${card}` : ""}`;
const plsHref = o => { const q = new URLSearchParams(Object.entries(o).filter(x => x[1])).toString(); return `#/playlists${q ? `?${q}` : ""}`; };
const PL_CARDS = { set: ["Set planen", "disc"], aufteilen: ["Aufteilen", "split"], uebertragen: ["Übertragen", "transfer"], teilen: ["Teilen", "share"] };
const tile = ({ href, art, name, sub, color, play = "" }) => `<div class="tile" style="--g:${color}"><a href="${href}">${art}<b>${esc(name)}</b><small>${sub}</small></a>${play ? `<button class="pl-fab" ${play} aria-label="${esc(name)}: Hörproben abspielen" title="Hörproben abspielen">${icon("play")}</button>` : ""}</div>`;
const plTile = (p, card = "", short = false) => tile({ href: plHref(p.name, card), art: mosaic(p), name: short && p.sub ? p.sub : p.name, sub: nSongs(p.count), color: plColor(p), play: card ? "" : `data-plplay="${esc(p.name)}"` });
const tileSkeleton = n => `<div class="tiles">${Array.from({ length: n }, () => `<div class="tile"><div class="mosaic skeleton"></div><div class="skeleton" style="height:12px;width:70%;margin-top:12px"></div></div>`).join("")}</div>`;
function svcTile(sid, p) {
  const c = svcColor(sid), art = p.cover ? `<div class="mosaic single"><img src="${esc(p.cover)}" alt="" loading="lazy"></div>`
    : `<div class="mosaic single"><div class="mosaic-ph" style="--g:${c}">${icon(p.id === "__liked__" ? "heart" : "stack")}</div></div>`;
  return tile({ href: svcPlHref(sid, p), art, name: p.name, sub: `${p.count != null ? nSongs(p.count) : "Playlist"}${p.own === false ? ", gefolgt" : ""}`, color: c, play: `data-svcplay="${esc(p.id)}" data-sid="${sid}"` });
}
async function svcTracks(sid, pid, fresh = false) {
  const r = await api(`/api/services/${sid}/playlists/${encodeURIComponent(pid)}/tracks${fresh ? "?refresh=1" : ""}`);
  return r.tracks.map(withPreview);
}
/* Knopf „Abspielen“ auf den Kacheln */
async function tilePlay(e) {
  const b = e.target.closest("[data-plplay], [data-svcplay]"); if (!b) return;
  b.classList.add("busy");
  try { Player.playList(b.dataset.plplay ? (await api(`/api/playlists/${enc(b.dataset.plplay)}`)).entries.map(x => withPreview(x.track)) : await svcTracks(b.dataset.sid, b.dataset.svcplay)); }
  catch (err) { toast(err.message, "err"); }
  b.classList.remove("busy");
}

Views.playlists = async (main, _, params) => {
  await refreshMeta();
  if (!SideSvc.loaded) await SideSvc.load();
  const P = params || new URLSearchParams(), svcs = SideSvc.list, svc = svcs.find(s => s.id === P.get("dienst"));
  const card = PL_CARDS[P.get("karte")] ? P.get("karte") : "", local = S.playlists.filter(p => p.origin === "lokal"), ext = S.playlists.filter(p => p.origin !== "lokal");
  let q = "", by = PL_SORTS.some(x => x[0] === store.get("plSort", "")) ? store.get("plSort", "") : "";
  const pick = card ? `<div class="notice ok">${icon(PL_CARDS[card][1])}<div><b>${PL_CARDS[card][0]}</b><br>Wähle die Playlist, um die es geht.</div></div>` : "";
  const sorter = `<select class="select" id="plsSort" aria-label="Playlists sortieren">${PL_SORTS.map(([v, l]) => `<option value="${v}" ${v === by ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const onSort = redraw => { $("#plsSort", main).onchange = e => { by = e.target.value; store.set("plSort", by); redraw(); }; };
  const group = !svc && P.get("gruppe") ? plGroups(local, by).find(g => g.name === P.get("gruppe")) : null;
  if (group) {
    main.innerHTML = `<div class="page view-enter">${crumb(plsHref({ karte: card }), "Alle Playlists")}
      <div class="page-head"><div><h1>${esc(group.name)}</h1></div><span class="muted">${nOf(group.items.length, "Playlist", "Playlists")}, ${nSongs(group.count)}</span><div class="actions">${sorter}</div></div>${pick}<div id="plsOut"></div></div>`;
    const draw = () => { const out = $("#plsOut", main); out.innerHTML = `<div class="tiles">${sortPlaylists(group.items, by).map(p => plTile(p, card, true)).join("")}</div>`; hydrateIcons(out); };
    hydrateIcons(main); onSort(draw); draw(); main.firstChild.onclick = tilePlay;
    return;
  }
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><div><h1>Playlists</h1></div></div>${pick}
    <div class="bar-row">${svcs.length ? `<nav class="segmented" aria-label="Woher">${[{ id: "", name: "Auf diesem PC" }, ...svcs].map(s => `<a href="${plsHref({ dienst: s.id, karte: s.id ? "" : card })}" class="${s.id === (svc?.id || "") ? "on" : ""}" ${s.id === (svc?.id || "") ? 'aria-current="page"' : ""}>${esc(svcShort(s.name))}</a>`).join("")}</nav>` : ""}
      <span class="grow"></span><div class="input-icon">${icon("search")}<input class="input" id="plsQ" placeholder="Playlist suchen" aria-label="Playlist suchen" autocomplete="off" spellcheck="false"></div>${svc ? "" : sorter}</div>
    <div id="plsOut"></div></div>`;
  hydrateIcons(main); main.firstChild.onclick = tilePlay;
  const out = $("#plsOut", main), hits = l => l.filter(p => !q || p.name.toLowerCase().includes(q)), none = `<p class="muted">Keine Playlist gefunden.</p>`;
  const drawLocal = () => {
    if (!local.length && !ext.length) { out.innerHTML = `<div class="empty">${icon("stack")}<h3>Noch keine Playlists</h3><p>Erkenne einen Song und sortiere ihn ein. Die Playlist entsteht dabei von selbst.</p><a class="btn" href="#/listen" style="margin-top:16px">${icon("wave")}Jetzt erkennen</a></div>`; return hydrateIcons(out); }
    const groups = plGroups(local, by), many = groups.some(g => g.items.length > 1), flat = !!q || !many || store.get("plFlat", false), l = sortPlaylists(hits(local), by), e = sortPlaylists(hits(ext), by);
    out.innerHTML = `<div class="bar-row bar-row--sub"><span class="muted">${nOf(local.length, "Playlist", "Playlists")}, ${nSongs(local.reduce((a, p) => a + p.count, 0))}</span>${many && !q ? `<button class="btn btn--sm btn--ghost" id="plsFlat">${flat ? "Nach Genre gruppieren" : "Alle einzeln zeigen"}</button>` : ""}</div>
      ${flat ? l.length ? `<div class="tiles">${l.map(p => plTile(p, card)).join("")}</div>` : none
        : `<div class="tiles">${groups.map(g => g.items.length < 2 ? plTile(g.items[0], card) : tile({ href: plsHref({ gruppe: g.name, karte: card }), art: mosaic(g), name: g.name, sub: `${g.items.length} Playlists, ${nSongs(g.count)}`, color: plColor(g) })).join("")}</div>`}
      ${e.length ? `<div class="section-title">Aus einem Datenexport</div><div class="tiles">${e.map(p => plTile(p, card)).join("")}</div>` : ""}`;
    hydrateIcons(out);
    const f = $("#plsFlat", out); if (f) f.onclick = () => { store.set("plFlat", !flat); drawLocal(); };
  };
  const drawSvc = async (fresh = false) => {
    if (fresh || !Array.isArray(SideSvc.pls[svc.id])) out.innerHTML = tileSkeleton(6);
    const pls = await SideSvc.fetch(svc.id, fresh); if (!document.body.contains(out)) return;
    if (pls?.error) { out.innerHTML = `<div class="notice">${icon("info")}<div>${esc(pls.error)}</div><a class="btn btn--sm" href="#/services">Zu den Konten</a></div>`; return hydrateIcons(out); }
    const l = hits(pls);
    out.innerHTML = `<div class="bar-row bar-row--sub"><span class="muted">${nOf(pls.length, "Playlist", "Playlists")} bei ${esc(svcShort(svc.name))}</span><button class="btn btn--sm btn--ghost" id="svcRe">${icon("repeat")}Neu laden</button><a class="btn btn--sm btn--ghost" href="#/services?einlesen=1">${icon("layers")}Alle auf einmal sortieren</a></div>
      ${l.length ? `<div class="tiles">${l.map(p => svcTile(svc.id, p)).join("")}</div>` : none}
      <p class="note">Gelesen über die offizielle Schnittstelle von ${esc(svcShort(svc.name))}${svc.account ? ` (${esc(svc.account)})` : ""}. Nur angezeigt, nichts gespeichert. Bei deinem Dienst ändert sich nichts.</p>`;
    hydrateIcons(out); $("#svcRe", out).onclick = () => drawSvc(true);
  };
  const draw = svc ? drawSvc : drawLocal;
  $("#plsQ", main).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
  if (!svc) onSort(draw);
  draw();
};
const svcShort = n => String(n || "").split(" / ")[0].split(" (")[0];

/* ---------- Playlists zusammenführen: Songs einer Playlist (lokal, Export, Dienst, Freund) in eine bestehende oder neue lokale übernehmen */
async function plMerge(target, src, srcId) {
  const r = await api(`/api/playlists/${enc(target)}/merge`, { method: "POST", body: { src, src_id: srcId } });
  toast(r.added ? `${r.added} Songs zu „${r.name}“ hinzugefügt${r.dupes ? ` · ${r.dupes} ${r.dupes === 1 ? "war" : "waren"} schon drin` : ""}` : `Alle ${r.total} Songs waren schon in „${r.name}“`);
  await refreshMeta();
  return r;
}
// Schieben: Quelle steht fest, Ziel wählen (bestehende lokale Playlist oder neue)
function plMergeTo(src, srcId, srcName) {
  const locals = S.playlists.filter(p => p.origin === "lokal" && !(src === "local" && p.name === srcId));
  modal({ title: "In Playlist übernehmen", text: `Die Songs aus „${esc(srcName)}“ kommen zusätzlich in die gewählte Playlist. Doppelte werden übersprungen, „${esc(srcName)}“ bleibt unverändert.`,
    confirm: "Übernehmen",
    body: `<div class="mg-form"><div class="field"><label>Ziel</label><select class="select" id="mgDst">
        <option value="">＋ Neue Playlist …</option>${locals.map(p => `<option value="${esc(p.name)}">${esc(p.name)} (${p.count})</option>`).join("")}</select></div>
      <div class="field" id="mgNewF"><label>Name der neuen Playlist</label><input class="input" id="mgNew" value="${esc(srcName)}" maxlength="200"></div></div>`,
    onConfirm: async box => {
      const dst = $("#mgDst", box).value || $("#mgNew", box).value.trim();
      if (!dst) { toast("Bitte einen Namen eingeben", "err"); throw { silent: true }; }
      const r = await plMerge(dst, src, srcId);
      location.hash = `#/playlists/${enc(r.name)}`;
    } });
  const dst = $("#mgDst"), nf = $("#mgNewF");
  if (locals.length) dst.value = locals[0].name;
  const sync = () => nf.classList.toggle("hidden", !!dst.value);
  dst.onchange = sync; sync();
}
// Holen: Ziel steht fest, Quelle wählen (eigene Playlists, Exporte, verbundene Dienste)
async function plMergeFrom(target, onDone) {
  if (!SideSvc.loaded) await SideSvc.load();
  const srcs = [{ id: "local", name: "Deine Playlists" }, ...SideSvc.list];
  modal({ title: "Songs aus anderer Playlist holen", text: `Die Songs kommen zusätzlich in „${esc(target)}“. Doppelte werden übersprungen, die Quelle bleibt unverändert.`,
    confirm: "Hinzufügen",
    body: `<div class="mg-form"><div class="field"><label>Von</label><select class="select" id="mgSrc">${srcs.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></div>
      <div class="field"><label>Playlist</label><select class="select" id="mgPl"></select></div></div>`,
    onConfirm: async box => {
      const pl = $("#mgPl", box);
      if (!pl.value) { toast("Bitte eine Playlist wählen", "err"); throw { silent: true }; }
      await plMerge(target, $("#mgSrc", box).value, pl.value);
      onDone?.();
    } });
  const srcSel = $("#mgSrc"), plSel = $("#mgPl");
  const fill = async () => {
    plSel.disabled = true; plSel.innerHTML = `<option value="">Lade …</option>`;
    let list;
    if (srcSel.value === "local") list = S.playlists.filter(p => p.name !== target || p.origin !== "lokal")
      .map(p => ({ id: p.name, name: p.origin === "lokal" ? p.name : `${p.name} · ${p.origin}`, count: p.count }));
    else { const r = await SideSvc.fetch(srcSel.value); list = Array.isArray(r) ? r : []; if (r?.error) toast(r.error, "err"); }
    if (!document.body.contains(plSel)) return;
    plSel.innerHTML = list.length ? list.map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.count != null ? ` (${p.count})` : ""}</option>`).join("")
      : `<option value="">– keine Playlists –</option>`;
    plSel.disabled = !list.length;
  };
  srcSel.onchange = fill; fill();
}

/* ---------- Eine Playlist: Kopf, Werkzeuge als Karten, Songs */
Views.playlist = async (main, name, params) => {
  const d = await api(`/api/playlists/${enc(name)}`), own = (d.origin || "lokal") === "lokal";
  const tracks = d.entries.map(e => withPreview(e.track)), groupOf = p => p.name.split(" – ")[0].trim(), grp = groupOf({ name });
  if (!tracks.length && !S.playlists.some(p => p.name === name)) {
    main.innerHTML = `<div class="page">${crumb("#/playlists", "Alle Playlists")}<div class="empty">${icon("stack")}<h3>Diese Playlist gibt es nicht mehr</h3><p>Sie wurde umbenannt oder gelöscht.</p></div></div>`;
    return hydrateIcons(main);
  }
  const sib = own && S.playlists.filter(p => p.origin === "lokal" && groupOf(p) === grp).length > 1;
  const cards = Object.entries(PL_CARDS).filter(([k]) => own || k === "aufteilen" || k === "uebertragen");
  main.innerHTML = `<div class="page view-enter">
    ${plHead({ title: name, tracks, back: sib ? [plsHref({ gruppe: grp }), grp] : ["#/playlists", "Alle Playlists"],
      tools: `${PLAY_TOOLS()}<span class="sep"></span>${tracks.length ? cards.map(([k, [n, i]]) => `<button class="btn btn--ghost" data-card="${k}" aria-expanded="false" aria-controls="plCard">${icon(i)}${n}</button>`).join("") : ""}
        <button class="btn btn--ghost" id="plMore" aria-haspopup="menu" aria-expanded="false">Mehr${icon("chevron")}</button>` })}
    <div id="plCard"></div><div id="spOut" hidden></div>
    <div id="plBody">${plFilter([["", "Reihenfolge"], ["title", "Titel"], ["artist", "Künstler"], ["genre", "Genre"]])}</div></div>`;
  hydrateIcons(main);
  const items = d.entries.map((e, i) => ({ t: tracks[i], key: e.key, c3: genreChip(e.track.genre, e.track.subgenre), c4: e.ts ? relTime(e.ts) : "",
    act: own ? `<button class="icon-btn" data-remove aria-label="Aus Playlist entfernen" title="Aus Playlist entfernen">${icon("x")}</button>` : "" }));
  const list = plList(main, items, { empty: "Füge Songs über „Jetzt erkennen“ oder den Verlauf hinzu.", click: async (x, e) => {
    if (e.target.closest("[data-remove]")) {
      await api("/api/unassign", { method: "POST", body: { key: x.key, playlist: name } });
      items.splice(items.indexOf(x), 1); tracks.splice(tracks.indexOf(x.t), 1); list.draw(); c.count = tracks.length;
      $("#plFacts", main).innerHTML = plFacts({ tracks }); toast(`„${x.t.title}“ aus der Playlist entfernt`); refreshMeta();
    } else if (!e.target.closest("button, a")) openDrawer(() => api("/api/track", { method: "POST", body: { key: x.key } }));
  } });
  /* Karten: immer nur eine offen; die Adresse merkt sich, welche */
  let open = "";
  const c = { name, own, count: tracks.length, plan: on => { $("#spOut", main).hidden = !on; $("#plBody", main).hidden = on; }, close: () => show("") };
  const show = async k => {
    open = PL_CARDS[k] && k !== open && $(`[data-card="${k}"]`, main) ? k : "";
    $$("[data-card]", main).forEach(b => { b.classList.toggle("on", b.dataset.card === open); b.setAttribute("aria-expanded", String(b.dataset.card === open)); });
    history.replaceState(history.state, "", plHref(name, open));
    const box = $("#plCard", main); c.plan(false); box.innerHTML = "";
    if (!open) return;
    box.innerHTML = `<div class="card panel"></div>`;
    try { await PlCards[open](box.firstChild, c); } catch (e) { box.firstChild.innerHTML = PlCards.head(PL_CARDS[open][0], esc(e.message)); }
    hydrateIcons(box); const x = $("[data-close]", box); if (x) x.onclick = c.close;
  };
  $$("[data-card]", main).forEach(b => b.onclick = () => show(b.dataset.card));
  $("#plMore", main).onclick = e => CtxMenu.menu(e.currentTarget, [
    own && { icon: "plus", label: "Songs aus anderer Playlist holen …", run: () => plMergeFrom(name, () => route()) },
    { icon: "copy", label: "Songs in andere Playlist kopieren …", off: !tracks.length, run: () => plMergeTo("local", name, name) },
    own && { icon: "tag", label: "Genres prüfen", off: !tracks.length, run: () => { location.hash = `#/genredb?pl=${enc(name)}`; } },
    own && { icon: "pencil", label: "Umbenennen", run: () => plRename(name) },
    "-", own && { icon: "trash", label: "Playlist löschen …", bad: true, run: () => modal({ title: "Playlist löschen?", text: `„${esc(name)}“ wird gelöscht. Die Songs bleiben im Verlauf.`, confirm: "Löschen", danger: true,
      onConfirm: async () => { await api(`/api/playlists/${enc(name)}`, { method: "DELETE" }); toast("Playlist gelöscht"); await refreshMeta(); location.hash = "#/playlists"; } }) }]);
  if (params?.get("karte")) await show(params.get("karte"));
};
/* Umbenennen direkt in der Überschrift; gibt es den Namen schon, wird vor dem Zusammenlegen gefragt */
function plRename(name) {
  const h = $("#plTitle"); if (!h) return;
  h.contentEditable = "true"; h.focus(); document.getSelection().selectAllChildren(h);
  const save = async nn => { await api(`/api/playlists/${enc(name)}/rename`, { method: "POST", body: { new: nn } }); toast("Umbenannt"); await refreshMeta(); location.hash = plHref(nn); };
  const done = ok => {
    h.contentEditable = "false"; h.onblur = h.onkeydown = null;
    const nn = h.textContent.trim(); h.textContent = name;
    if (!ok || !nn || nn === name) return;
    if (S.playlists.some(p => p.origin === "lokal" && p.name === nn)) return modal({ title: `„${nn}“ gibt es schon`, text: "Die Songs beider Playlists werden zusammengelegt. Doppelte zählen nur einmal.", confirm: "Zusammenlegen", onConfirm: () => save(nn) });
    save(nn).catch(e => toast(e.message, "err"));
  };
  h.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); done(true); } if (e.key === "Escape") { e.stopPropagation(); done(false); } };
  h.onblur = () => done(true);
}

/* Werkzeuge einer Playlist */
const PlCards = {
  head: (t, p) => `<h3>${t}<button type="button" class="icon-btn" data-close aria-label="Schließen" title="Schließen">${icon("x")}</button></h3><p>${p}</p>`,

  async set(box, c) {
    const curves = SetPlan.curves ||= await api("/api/setplan/curves"), hint = () => { const t = curves.find(x => x.id === SetPlan.curve)?.hint || ""; return t ? `${t[0].toUpperCase()}${t.slice(1).replace(/\.$/, "")}.` : ""; };
    box.innerHTML = `${this.head("Set planen", "Bringt die Songs in eine Reihenfolge, die sich gut mischen lässt: passende Tonarten, kleine Tempo-Sprünge und der Energie-Verlauf, den du willst.")}
      <div class="f"><div><span class="l" id="spL">Energie-Verlauf</span><div class="segmented" id="spCurve" role="group" aria-labelledby="spL">${curves.map(x => `<button data-c="${x.id}" title="${esc(x.hint)}" class="${x.id === SetPlan.curve ? "on" : ""}">${esc(x.name)}</button>`).join("")}</div></div>
        <button class="btn btn--primary" id="spGo">Reihenfolge planen</button></div><p class="note" id="spHint">${esc(hint())}</p><div id="spJob"></div>`;
    const mine = () => SetPlan.playlist === c.name;
    SetPlan.show = c.plan;
    $$("#spCurve button", box).forEach(b => b.onclick = () => {
      SetPlan.curve = b.dataset.c; $$("#spCurve button", box).forEach(x => x.classList.toggle("on", x === b)); $("#spHint", box).textContent = hint();
      if (SetPlan.items && mine()) spOrder();
    });
    $("#spGo", box).onclick = async () => {
      try { SetPlan.playlist = c.name; SetPlan.items = SetPlan.desc = null; SetPlan.job = (await api("/api/setplan/start", { method: "POST", body: { playlist: c.name } })).job; c.plan(false); spPoll(); }
      catch (e) { toast(e.message, "err"); }
    };
    if (mine() && SetPlan.items && SetPlan.desc) spRender(); else if (mine() && SetPlan.job && !SetPlan.items) spPoll();
  },

  async aufteilen(box, c) {
    let fine = "sub", seq = 0;
    box.innerHTML = `${this.head("Nach Genre aufteilen", "Legt aus dieser Playlist mehrere kleinere an. Diese hier bleibt, wie sie ist.")}
      <div class="f"><div><span class="l" id="sDetL">Genauigkeit</span><div class="segmented" id="sDet" role="group" aria-labelledby="sDetL"><button data-d="main">Grob</button><button data-d="sub" class="on">Mit Untergenre</button></div></div>
        <div><label class="l" for="sPre">Zusatz vor dem Namen (optional)</label><input class="input" id="sPre" placeholder="z. B. Sortiert" maxlength="60" autocomplete="off"></div>
        <button class="btn btn--primary" id="sApply" disabled>Playlists anlegen</button></div><div id="sOut"></div>`;
    const prefix = () => { const v = $("#sPre", box).value.trim(); return v ? `${v} ` : ""; };
    const preview = async () => {
      const my = ++seq, go = $("#sApply", box), out = $("#sOut", box); go.disabled = true;
      const parts = await api("/api/split/preview", { method: "POST", body: { playlist: c.name, detail: fine, prefix: prefix() } }).catch(e => { out.innerHTML = `<p class="note">${esc(e.message)}</p>`; return null; });
      if (my !== seq || !parts) return;
      const have = new Set(S.playlists.filter(p => p.origin === "lokal").map(p => p.name));
      if (parts.length < 2) { go.textContent = "Playlists anlegen"; out.innerHTML = `<p class="note">${parts.length ? `Alle Songs gehören zu „${esc(parts[0].subgenre && fine === "sub" ? parts[0].subgenre : parts[0].genre || "Unsortiert")}“. Hier gibt es nichts aufzuteilen.` : "Diese Playlist ist leer."}</p>`; return; }
      go.disabled = false; go.textContent = `${parts.length} Playlists anlegen`;
      out.innerHTML = `<div class="parts">${parts.map(p => `<details><summary><i style="background:${genreColor(p.genre, p.subgenre)}"></i><span title="${esc(p.name)}">${esc(p.name)}</span>${have.has(p.name) ? `<small title="Diese Playlist gibt es schon. Die Songs kommen dazu, doppelte werden übersprungen">gibt es schon</small>` : ""}<em>${p.count}</em></summary>
        <ul>${p.tracks.map(t => `<li>${esc(t.artists.join(", "))} – ${esc(t.title)}</li>`).join("")}${p.count > p.tracks.length ? `<li>und ${p.count - p.tracks.length} weitere</li>` : ""}</ul></details>`).join("")}</div>`;
    };
    $$("#sDet button", box).forEach(b => b.onclick = () => { fine = b.dataset.d; $$("#sDet button", box).forEach(x => x.classList.toggle("on", x === b)); preview(); });
    let tmo; $("#sPre", box).oninput = () => { clearTimeout(tmo); tmo = setTimeout(preview, 300); };
    $("#sApply", box).onclick = async e => {
      e.target.disabled = true;
      try { const r = await api("/api/split/apply", { method: "POST", body: { playlist: c.name, detail: fine, prefix: prefix() } }); toast(r.added ? `${nSongs(r.added)} auf die Genre-Playlists verteilt` : "Alle Songs waren dort schon drin"); await refreshMeta(); preview(); }
      catch (err) { toast(err.message, "err"); e.target.disabled = false; }
    };
    preview();
  },

  async uebertragen(box, c) {
    const all = (await api("/api/platforms")).filter(p => p.available), plats = all.filter(p => p.connected), off = all.filter(p => !p.connected);
    const T = { plats, src: "local", srcId: c.name, srcName: c.name, count: c.count, dst: plats.find(p => p.can_write)?.id || plats[0]?.id || off[0]?.id || "", mode: "pl", name: c.name };
    box.innerHTML = `${this.head("Übertragen", "Sucht jeden Song beim gewählten Dienst und legt die Playlist dort an.")}
      <div class="f"><div><label class="l" for="tDst">Wohin</label><select class="select" id="tDst">${[...plats, ...off].map(p => `<option value="${p.id}">${esc(svcShort(p.name))}${p.connected ? "" : " (nicht verbunden)"}</option>`).join("")}</select></div>
        <div class="tt" id="tTarget"></div><button class="btn btn--primary" id="tGo">${icon("transfer")}Übertragen</button></div><p class="note" id="tWhy"></p><div id="tJob"></div>`;
    const go = $("#tGo", box), why = $("#tWhy", box), target = $("#tTarget", box), sel = $("#tDst", box);
    const state = () => { const on = plats.some(p => p.id === T.dst), w = on ? TransferTo.why(T) : ""; go.innerHTML = on ? `${icon("transfer")}Übertragen` : `${icon("key")}Verbinden`; hydrateIcons(go); go.disabled = !!w; why.textContent = on ? w : "Verbinde zuerst das Konto. Danach geht es hier weiter."; };
    const draw = () => { if (plats.some(p => p.id === T.dst)) TransferTo.draw(target, T, state); else { target.innerHTML = ""; state(); } };
    sel.value = T.dst; sel.onchange = () => { T.dst = sel.value; draw(); };
    go.onclick = () => plats.some(p => p.id === T.dst) ? TransferTo.start(T) : connectService(T.dst);
    draw();
    if (Transfer.job && Transfer.src === "local" && Transfer.srcId === c.name) pollTransfer();
  },

  async teilen(box, c) {
    const st = await api("/api/share"), p = st.allowed ? st.playlists.find(x => x.local === c.name) : null, again = async () => { await this.teilen(box, c); hydrateIcons(box); $("[data-close]", box).onclick = c.close; };
    Share.remember(st);
    box.innerHTML = `${this.head("Teilen", "Geteilt werden nur Titel, Künstler, Album und Genre, nie Musik.")}
      <div class="pick"><button id="shF" ${p ? 'class="on"' : ""}><b>Mit Freunden${p ? " geteilt" : ""}</b><span>${p ? "Der Schlüssel dafür steht unten" : "Verschlüsselt, über einen Schlüssel"}</span></button>
        <button id="shP"><b>Öffentlich im Verzeichnis</b><span>Für alle sichtbar, unter einem Pseudonym</span></button></div>
      ${p ? `<div class="sh-now">${Share.keyCard("Zeigt alle Playlists, die du für Freunde sichtbar gemacht hast", st.public_key, "")}
        <div class="bar-row"><label class="switch"><input type="checkbox" id="shVis" ${p.public ? "checked" : ""}><span class="track"></span><span>Für Freunde sichtbar</span></label><span class="grow"></span>
          <button class="btn btn--sm btn--ghost" id="shUp">${icon("repeat")}Stand aktualisieren</button><button class="btn btn--sm btn--ghost" id="shOff">Nicht mehr teilen</button><a class="btn btn--sm btn--ghost" href="#/share">Alle geteilten Playlists</a></div></div>` : ""}`;
    $("#shF", box).onclick = () => p ? $("[data-copykey]", box).click() : Share.give(c.name, st, again);
    $("#shP", box).onclick = () => PubDir.offer(c.name);
    if (!p) return;
    $("[data-copykey]", box).onclick = () => Share.copyKey(st.public_key);
    $("#shVis", box).onchange = async e => { try { await Share.call(`/api/share/playlists/${p.id}/public`, { public: e.target.checked }); toast(e.target.checked ? "Für Freunde sichtbar" : "Nur noch für dich sichtbar"); } catch { e.target.checked = !e.target.checked; } };
    $("#shUp", box).onclick = () => Share.call("/api/share/sync").then(() => toast("Aktualisiert")).catch(() => null);
    $("#shOff", box).onclick = () => Share.call(`/api/share/playlists/${p.id}`, undefined, "DELETE").then(() => { toast("Wird nicht mehr geteilt"); again(); }).catch(() => null);
  },
};

/* ---------- Statistik (nur lokale Daten) */
const StatsUI = { year: null, source: "alle" };
// Säulendiagramm (eine Reihe): Säulen mit 2px Abstand, Hinweis beim Überfahren, Zahlen zusätzlich als Tabelle
function colChart(id, rows, { label, value = r => r.n, color = "var(--accent)" }) {
  const max = Math.max(1, ...rows.map(value));
  return `<div class="st-chart-wrap"><div class="st-chart" data-chart="${id}">
      <span class="st-max num">${max.toLocaleString("de-DE")}</span><div class="sp-grid"><i style="bottom:50%"></i><i style="bottom:100%"></i></div>
      <div class="st-cols">${rows.map((r, i) => `<b data-i="${i}" style="height:${value(r) ? Math.max(2, value(r) / max * 100) : 0}%;background:${color}"></b>`).join("")}</div>
      <div class="sp-tip hidden"></div></div>
    <div class="st-xl">${rows.map(r => `<span>${esc(label(r))}</span>`).join("")}</div>
    <details class="st-table"><summary>Als Tabelle</summary><table>${rows.map(r => `<tr><td>${esc(label(r))}</td><td class="num">${value(r).toLocaleString("de-DE")}</td></tr>`).join("")}</table></details></div>`;
}
function bindColChart(root, id, rows, tip) {
  const c = $(`[data-chart="${id}"]`, root); if (!c) return;
  const tt = $(".sp-tip", c);
  $$(".st-cols b", c).forEach(b => {
    b.onmouseenter = () => { tt.innerHTML = tip(rows[+b.dataset.i]); tt.classList.remove("hidden");
      tt.style.left = `${Math.min(c.offsetWidth - tt.offsetWidth, Math.max(0, b.offsetLeft + b.offsetWidth / 2 - tt.offsetWidth / 2))}px`; };
    b.onmouseleave = () => tt.classList.add("hidden");
  });
}
// Rangliste: Name | Balken | Zahl (Zahlen stehen als Text daneben, nicht im Balken)
const rankList = (rows, name, color) => { const max = Math.max(1, ...rows.map(r => r.n));
  return rows.length ? `<div class="st-rank">${rows.map(r => `<div class="st-rrow"><span class="st-rn" title="${esc(name(r))}">${esc(name(r))}</span>
    <span class="st-rb"><b style="width:${r.n / max * 100}%;background:${color(r)}"></b></span><span class="st-rv num">${r.n.toLocaleString("de-DE")}</span></div>`).join("")}</div>`
    : `<p class="note">Noch keine Daten.</p>`; };

Views.stats = async (main) => {
  if (!$("#stYear", main)) main.innerHTML = `<div class="page"><div class="page-head"><h1>Statistik</h1></div>${skeletonRows(4)}</div>`;
  const d = await api(`/api/stats?${new URLSearchParams({ source: StatsUI.source, year: StatsUI.year ?? "neuestes" })}`);
  StatsUI.year = d.year ?? "";
  const z = d.zahlen, num = (n, l) => `<div><b class="num">${n.toLocaleString("de-DE")}</b><span>${l}</span></div>`;
  const sel = (id, label, opts, cur) => `<select class="select" id="${id}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Statistik</h1><div class="actions">
      ${sel("stSrc", "Was wird gezählt", [["alle", "Alles"], ["erkannt", "Nur Erkannte"], ["playlists", "Nur in Playlists"]], d.source)}${sel("stYear", "Jahr", [...d.years.map(y => [y, y]), ["", "Alle Jahre"]], d.year ?? "")}</div></div>
    ${!z.eintraege ? `<div class="empty">${icon("chart")}<h3>Noch keine Daten${d.year ? ` für ${d.year}` : ""}</h3><p>Erkenne Songs oder sortiere sie in Playlists ein. Dann füllt sich diese Seite.</p></div>` : `
    <div class="nums">${num(z.songs, "Songs")}${num(z.kuenstler, "Künstler")}${num(z.neue_kuenstler, "davon neu entdeckt")}${num(z.genres, "Genres")}</div>
    <div class="st2">
      <section><h3>Genres</h3>${rankList(d.genres, r => r.genre, r => genreColor(r.genre, null))}${d.unsortiert ? `<p class="note">${nSongs(d.unsortiert)} ohne Genre</p>` : ""}</section>
      <section><h3>Untergenres</h3>${rankList(d.subgenres, r => r.subgenre, r => genreColor(r.genre, r.subgenre))}</section>
      <section><h3>Künstler</h3>${rankList(d.kuenstler, r => r.name, () => "var(--accent)")}</section>
      <section><h3>Tempo in BPM</h3>${d.tempo.length ? `${colChart("tempo", d.tempo, { label: r => r.von })}<p class="note">Bei ${z.mit_tempo.toLocaleString("de-DE")} von ${nSongs(z.eintraege)} bekannt</p>` : `<p class="note">Noch kein Tempo gemessen. Das passiert beim Sortieren und bei „Set planen“ in einer Playlist.</p>`}</section>
      ${d.monate ? `<section><h3>Songs pro Monat</h3>${colChart("monat", d.monate, { label: r => r.monat })}</section>
      <section><h3>Neue Künstler pro Monat</h3>${colChart("neu", d.monate, { label: r => r.monat, value: r => r.neu })}</section>` : ""}
    </div>`}<p class="note" style="margin-top:28px">Ausgewertet wird nur auf diesem PC.</p></div>`;
  hydrateIcons(main);
  if (z.eintraege) {
    bindColChart(main, "tempo", d.tempo, r => `<b>${r.von} bis ${r.von + 9} BPM</b><span>${nSongs(r.n)}</span>`);
    if (d.monate) { bindColChart(main, "monat", d.monate, r => `<b>${r.monat} ${d.year}</b><span>${nSongs(r.n)}</span>`);
      bindColChart(main, "neu", d.monate, r => `<b>${r.monat} ${d.year}</b><span>${nOf(r.neu, "neuer", "neue")} Künstler</span>`); }
  }
  $("#stSrc", main).onchange = e => { StatsUI.source = e.target.value; Views.stats(main); };
  $("#stYear", main).onchange = e => { StatsUI.year = e.target.value ? +e.target.value : ""; Views.stats(main); };
};

/* ---------- Set planen (Karte in der Playlist): Reihenfolge nach Tempo, Tonart (Camelot) und Energie-Verlauf */
const SetPlan = { job: null, curve: "peak", order: null, desc: null, items: null, curves: null, show: () => {} };
/* Alte Adressen: Set-Planer und Aufteilen sind jetzt Karten in der Playlist */
for (const [old, card] of [["setplan", "set"], ["split", "aufteilen"]])
  Views[old] = (_m, _x, params) => { const pl = params?.get("pl"); history.replaceState(history.state, "", pl ? plHref(pl, card) : plsHref({ karte: card })); return route(); };
async function spPoll() {
  const jid = SetPlan.job, box = $("#spJob"); SetPlan.show(false);
  while (box && SetPlan.job === jid && document.body.contains(box)) {
    let j; try { j = await api(`/api/setplan/${jid}`); } catch (e) { return toast(e.message, "err"); }
    if (j.state === "done") { box.innerHTML = j.cut ? `<div class="notice">${icon("info")}<div>Geplant sind die ersten ${j.total} Songs. Die übrigen ${j.cut} passen nicht in ein Set.</div></div>` : ""; hydrateIcons(box); SetPlan.items = j.items; return spOrder(); }
    if (j.state !== "analysing") { SetPlan.job = null; box.innerHTML = `<div class="notice">${icon("info")}<div>${j.state === "error" ? esc(j.error) : "Abgebrochen."}</div></div>`; return hydrateIcons(box); }
    box.innerHTML = `<div class="prog"><div><b>Messe Tempo, Tonart und Energie …</b><span class="muted">${j.done} von ${j.total}</span><button class="btn btn--sm btn--ghost" id="spCancel">Abbrechen</button></div><i><b style="width:${Math.round(j.done / (j.total || 1) * 100)}%"></b></i>
      <p class="note">Gemessen wird an der offiziellen 30-Sekunden-Hörprobe. Schon bekannte Songs kommen sofort aus dem Speicher.</p></div>`;
    $("#spCancel").onclick = () => api(`/api/setplan/${jid}/cancel`, { method: "POST" });
    await sleep(1000);
  }
}
async function spOrder() {
  try { SetPlan.desc = await api(`/api/setplan/${SetPlan.job}/order`, { method: "POST", body: { curve: SetPlan.curve } }); SetPlan.order = SetPlan.desc.order; spRender(); }
  catch (e) { toast(e.message, "err"); }
}
async function spMove(k, dir) {
  const o = [...SetPlan.order], m = k + dir; if (m < 0 || m >= o.length) return;
  [o[k], o[m]] = [o[m], o[k]];
  SetPlan.desc = await api(`/api/setplan/${SetPlan.job}/describe?curve=${SetPlan.curve}`, { method: "POST", body: { order: o } });
  SetPlan.order = SetPlan.desc.order; spRender();
  const b = $(`[data-mv="${m}:${dir}"]`); (b?.disabled ? $(`[data-mv="${m}:${-dir}"]`) : b)?.focus();
}
function spChart(d) {
  const st = d.steps, hasT = st.some(s => s.target != null), n = st.length;
  const line = hasT ? st.map((s, k) => `${n === 1 ? 50 : (k + .5) / n * 100},${100 - s.target * 100}`).join(" ") : "";
  return `<div class="sp-chart-wrap"><div class="sp-legend"><span><i class="sw sw-bar"></i>Energie je Song</span>${hasT ? `<span><i class="sw sw-line"></i>gewünschter Verlauf</span>` : ""}</div>
    <div class="sp-chart" id="spChart" role="img" aria-label="Energie je Song in Set-Reihenfolge">
      <div class="sp-grid"><i style="bottom:25%"></i><i style="bottom:50%"></i><i style="bottom:75%"></i></div>
      <div class="sp-bars">${st.map((s, k) => `<b data-k="${k}" style="height:${Math.max(3, s.energy * 100)}%"></b>`).join("")}</div>
      ${hasT ? `<svg class="sp-line" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${line}" fill="none" vector-effect="non-scaling-stroke"/></svg>` : ""}
      <div class="sp-tip hidden" id="spTip"></div></div>
    <div class="sp-axis"><span>Anfang</span><span>${d.minuten ? `etwa ${d.minuten} Min.` : ""}</span><span>Ende</span></div></div>`;
}
function spRender() {
  const d = SetPlan.desc, it = SetPlan.items, out = $("#spOut"); if (!out || !d) return;
  const chip = s => s.key_d == null ? "" : `<span class="sp-tr ${s.key_d <= 1 ? "ok" : s.key_d === 2 ? "mid" : "bad"}">${esc(s.key)}${s.tempo != null ? `, ${s.tempo < 0.5 ? "gleiches Tempo" : `${String(s.tempo).replace(".", ",")} % Tempo`}` : ""}</span>`;
  out.innerHTML = `<div class="section-title">Reihenfolge für dein Set<small>${nSongs(d.order.length)}${d.minuten ? `, etwa ${d.minuten} Min.` : ""}${d.bekannt ? `, ${d.harmonisch} von ${d.bekannt} Übergängen passen in der Tonart` : ", Tonarten unbekannt"}</small></div>
    ${spChart(d)}
    <div class="bar-row"><button class="btn btn--primary" id="spSave">${icon("plus")}Als Playlist speichern</button><button class="btn" id="spPlay">${icon("play")}Anhören</button>
      <button class="btn btn--ghost" id="spExp" aria-haspopup="menu" aria-expanded="false">${icon("download")}Exportieren${icon("chevron")}</button><span class="grow"></span><button class="btn btn--ghost" id="spBack">Zurück zur Playlist</button></div>
    <div class="sp-list">${d.steps.map((s, k) => { const t = it[s.i], pv = withPreview({ ...t });
      return `${k ? `<div class="sp-step">${chip(s)}</div>` : ""}<div class="sp-row" data-k="${k}"><span class="sp-n num">${k + 1}</span>
        <button class="icon-btn" ${playAttr(pv)} aria-label="Hörprobe">${icon("play")}</button>${t.cover ? `<img src="${esc(t.cover)}" alt="" loading="lazy">` : `<span class="ph"></span>`}
        <div class="sl"><span>${esc(t.title)}</span><em>${esc(t.artist)}</em></div><span class="sp-g">${genreChip(t.genre, t.subgenre)}</span>
        <span class="sp-v num">${t.bpm ? `${Math.round(t.bpm)} BPM` : ""}</span><span class="sp-v sp-cam" title="Tonart (Camelot)">${esc(t.camelot || "")}</span><span class="sp-v num sp-en" title="Energie">${Math.round(s.energy * 100)} %</span>
        <span class="sp-mv"><button class="icon-btn up" data-mv="${k}:-1" ${k ? "" : "disabled"} aria-label="Nach oben" title="Nach oben">${icon("chevron")}</button><button class="icon-btn down" data-mv="${k}:1" ${k < d.steps.length - 1 ? "" : "disabled"} aria-label="Nach unten" title="Nach unten">${icon("chevron")}</button></span></div>`; }).join("")}</div>`;
  hydrateIcons(out); SetPlan.show(true); Player.sync();
  $$("[data-mv]", out).forEach(b => b.onclick = () => spMove(...b.dataset.mv.split(":").map(Number)));
  const tip = $("#spTip");
  $$(".sp-bars b", out).forEach(b => {
    b.onmouseenter = () => { const k = +b.dataset.k, s = d.steps[k], t = it[s.i];
      tip.innerHTML = `<b>${k + 1}. ${esc(t.artist)} – ${esc(t.title)}</b><span>Energie ${Math.round(s.energy * 100)} %${s.target != null ? `, Ziel ${Math.round(s.target * 100)} %` : ""}${t.bpm ? `, ${Math.round(t.bpm)} BPM` : ""}${t.camelot ? `, ${esc(t.camelot)}` : ""}</span>`;
      tip.classList.remove("hidden"); tip.style.left = `${Math.min($("#spChart").offsetWidth - tip.offsetWidth, Math.max(0, b.offsetLeft + b.offsetWidth / 2 - tip.offsetWidth / 2))}px`;
      $$(".sp-row", out).forEach(x => x.classList.toggle("hl", +x.dataset.k === k)); };
    b.onmouseleave = () => { tip.classList.add("hidden"); $$(".sp-row.hl", out).forEach(x => x.classList.remove("hl")); };
    b.onclick = () => $(`.sp-row[data-k="${b.dataset.k}"]`, out)?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  const order = () => ({ order: SetPlan.order });
  const file = async fmt => {
    const r = await api(`/api/setplan/${SetPlan.job}/export`, { method: "POST", body: { ...order(), fmt } });
    modal({ title: "Exportiert", text: `${esc(r.name)} liegt in ${esc(r.folder)}.<br>Enthalten sind Titel, Künstler, Tempo, Tonart und Links, keine Musikdateien.`, confirm: "Ordner öffnen", cancel: "Schließen",
      onConfirm: () => api("/api/debug/open-folder", { method: "POST", body: { folder: r.folder } }) });
  };
  $("#spExp").onclick = e => CtxMenu.menu(e.currentTarget, [
    { icon: "download", label: "Als M3U8", hint: "Für die meisten Player und DJ-Programme", run: () => file("m3u8") },
    { icon: "download", label: "Als CSV", hint: "Tabelle mit Tempo und Tonart", run: () => file("csv") },
    { icon: "copy", label: "Tracklist kopieren", hint: "Als Text in die Zwischenablage", run: async () => { const r = await api(`/api/setplan/${SetPlan.job}/export`, { method: "POST", body: { ...order(), fmt: "txt", name: "clipboard" } });
      toast(await Clip.write(r.text) ? "Tracklist kopiert" : "Kopieren nicht möglich", "ok"); } }]);
  $("#spPlay").onclick = () => { Player.playList(SetPlan.order.map(i => withPreview({ ...it[i] }))); toast("Spielt alle Hörproben in dieser Reihenfolge"); };
  $("#spBack").onclick = () => SetPlan.show(false);
  $("#spSave").onclick = () => modal({ title: "Als Playlist speichern", body: `<input class="input" id="spName" value="${esc(SetPlan.playlist)} – Set" aria-label="Name der Playlist" style="width:100%">`, confirm: "Speichern",
    onConfirm: async box => { const r = await api(`/api/setplan/${SetPlan.job}/save`, { method: "POST", body: { ...order(), name: $("#spName", box).value } });
      toast(`„${r.name}“ mit ${nSongs(r.count)} angelegt`); refreshMeta(); } });
}

/* ---------- Mix erstellen: aus Künstlern oder einem Genre eine neue Playlist – „Wie passend?“ von locker bis DJ-genau */
const MIX_DEFAULTS = { level: "passend", count: 30, per_artist: 2, popularity: "mix", versions: true, include_seeds: true,
  skip_library: false, bpm_min: "", bpm_max: "", camelot: "", energy_min: "", energy_max: "", curve: "gleich" };
const Mix = { seeds: store.get("mixSeeds", []), opts: { ...MIX_DEFAULTS, ...store.get("mixOpts", {}) }, job: null, data: null, order: [], reserve: [],
  mode: store.get("mixMode", "artists"), genre: store.get("mixGenreSel", null), state: "form", saved: null, meta: null, max: 15 };
const CAMELOT_ALL = Array.from({ length: 12 }, (_, i) => [`${i + 1}A`, `${i + 1}B`]).flat();
// Kurztext je Stufe – die Regeln selbst stehen in mixgen.LEVELS
const MIX_LEVEL_UI = { locker: "Nur Ähnlichkeit, Tempo egal. Dauert Sekunden", passend: "Bis 15 % Tempo-Unterschied, ähnliche Energie",
  mixbar: "Bis 6 % Tempo-Unterschied, Übergänge passen", genau: "Bis 3 % Tempo-Unterschied, mit Energie-Verlauf" };
const genreLabel = (g, sub) => sub ? `${g}, ${sub}` : g;
const mixGenreOk = g => g && TAXONOMY?.[g.genre] && (!g.sub || TAXONOMY[g.genre].includes(g.sub));
const mixLevel = id => Mix.meta?.levels.find(l => l.id === id)?.name || id;
const mixStart = d => { const g = d ? d.genre : Mix.mode === "genre" ? Mix.genre : null;
  return g ? genreLabel(g.genre, g.sub) : !d && Mix.mode === "genre" ? "" : (d?.seeds || Mix.seeds).map(s => s.name).join(", "); };

Views.mix = async main => {
  Mix.meta = await api("/api/mix/levels"); Mix.max = Mix.meta.max_seeds || 15;
  if (!mixGenreOk(Mix.genre)) Mix.genre = null;
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><div><h1>Mix erstellen</h1><p>Eine neue Playlist aus Künstlern oder einem Genre. Du bestimmst, wie gut die Songs zusammenpassen.</p></div></div><div id="mxBody"></div></div>`;
  mixDraw();
};
function mixDraw() {
  const box = $("#mxBody"); if (!box) return;
  if (Mix.state === "form") return mixForm(box);
  const o = Mix.data?.opts || Mix.opts;
  box.innerHTML = `<div class="card seedc"><div><small>Mix aus</small><b>${esc(mixStart(Mix.data))}</b><small>${esc(mixLevel(o.level))}, ${o.count} Songs</small></div><button class="btn btn--sm" id="mxEdit" style="margin-left:auto">${icon("sliders")}Ändern</button></div><div id="mxOut"></div>`;
  hydrateIcons(box);
  $("#mxEdit").onclick = () => mixStop();
  Mix.state === "run" ? mixPoll() : mixRender();
}
/* zurück zum Formular; ein laufender Auftrag wird abgebrochen */
function mixStop() {
  if (Mix.state === "run" && Mix.job) api(`/api/mix/${Mix.job}/cancel`, { method: "POST" }).catch(() => {});
  if (Mix.state === "run") Mix.job = null;
  Mix.state = "form"; mixDraw();
}
async function mixGo() {
  const opts = Object.fromEntries(Object.entries(Mix.opts).map(([k, v]) => [k, v === "" ? null : v])), genre = Mix.mode === "genre";
  if (genre ? !Mix.genre : !Mix.seeds.length) return toast(genre ? "Wähle zuerst ein Genre" : "Wähle zuerst einen Künstler", "err");
  try { Mix.job = (await api("/api/mix/start", { method: "POST", body: genre ? { genre: Mix.genre, opts } : { seeds: Mix.seeds.map(s => ({ id: s.id, name: s.name })), opts } })).job; }
  catch (e) { return toast(e.message, "err"); }
  Mix.data = Mix.saved = null; Mix.state = "run"; mixDraw(); $("#main").scrollTop = 0;
}

function mixForm(box) {
  const o = Mix.opts, L = Mix.meta.levels, keep = () => store.set("mixOpts", Mix.opts);
  const seg = (key, items, cur) => `<div class="segmented" role="group">${items.map(([v, l]) => `<button type="button" data-o="${key}" data-v="${v}" class="${String(v) === String(cur) ? "on" : ""}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join("")}</div>`;
  const pct = v => v === "" || v == null ? "" : Math.round(v * 100), two = (a, b, va, vb, max) => `<div class="two"><input class="input" type="number" id="${a}" placeholder="von" aria-label="von" min="0" max="${max}" value="${esc(va)}">bis<input class="input" type="number" id="${b}" placeholder="bis" aria-label="bis" min="0" max="${max}" value="${esc(vb)}"></div>`;
  const sw = (id, on, text) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? "checked" : ""}><span class="track"></span>${text}</label>`;
  const fine = o.bpm_min || o.bpm_max || o.camelot || o.energy_min !== "" || o.energy_max !== "" || Mix.fine;
  box.innerHTML = `<div class="card mxf">
    <div class="r"><b>Womit starten?</b><div>${seg("mode", [["artists", "Künstler"], ["genre", "Genre"]], Mix.mode)}<div id="mxPick"></div></div></div>
    <div class="r"><b>Wie passend?</b><div class="lv" role="group" aria-label="Wie passend">${L.map(l => `<button type="button" data-lv="${l.id}" title="${esc(l.hint)}"><b>${esc(l.name)}</b><span>${esc(MIX_LEVEL_UI[l.id] || l.hint)}</span></button>`).join("")}</div></div>
    <div class="r"><b>Wie viele?</b><div><div class="rng"><input type="range" id="mxCount" min="5" max="${Mix.meta.count_max}" step="5" value="${esc(o.count)}" aria-label="Anzahl Songs"><b id="mxCountV"></b></div>
      <button type="button" class="btn btn--sm btn--ghost mxmore" id="mxMore" aria-expanded="${!!fine}">${icon("sliders")}Feineinstellungen<span id="mxMoreSum"></span></button>
      <div class="fine" id="mxFine" ${fine ? "" : "hidden"}>
        <div><span class="l">Songs pro Künstler, höchstens</span>${seg("per_artist", [1, 2, 3, 5, 10].map(n => [n, n]), o.per_artist)}</div>
        <div><span class="l">Bekanntheit</span>${seg("popularity", [["hits", "Eher Hits"], ["mix", "Gemischt"], ["unbekannt", "Eher unbekannt"]], o.popularity)}</div>
        <div><span class="l">Tempo in BPM</span>${two("mxBpmMin", "mxBpmMax", o.bpm_min, o.bpm_max, 250)}</div>
        <div><span class="l">Energie in Prozent</span>${two("mxEMin", "mxEMax", pct(o.energy_min), pct(o.energy_max), 100)}</div>
        <div><label class="l" for="mxCam">Tonart (Camelot)</label><select class="select" id="mxCam"><option value="">Egal</option>${CAMELOT_ALL.map(c => `<option ${o.camelot === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
        <div id="mxCurveF"><label class="l" for="mxCurve">Energie-Verlauf</label><select class="select" id="mxCurve">${[["gleich", "Gleichmäßig"], ["aufbau", "Baut sich auf"], ["peak", "Höhepunkt in der Mitte"], ["runter", "Wird ruhiger"]].map(([v, l]) => `<option value="${v}" ${o.curve === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
        <div class="full">${sw("mxVer", o.versions, "Auch Remixe, VIPs und andere Fassungen")}${sw("mxSeedsIn", o.include_seeds, "Auch Songs der gewählten Künstler selbst")}${sw("mxSkip", o.skip_library, "Songs weglassen, die ich schon habe")}
          <p class="note">Eigene Angaben gelten immer streng. Halbes und doppeltes Tempo zählen mit (87 und 174 BPM). Gemessen wird aus der offiziellen 30-Sekunden-Hörprobe.</p></div>
      </div></div></div>
    <div class="mxfoot"><div><b id="mxSum"></b><small id="mxSrc"></small></div><button class="btn btn--primary" id="mxGo">${icon("shuffle")}Mix erstellen</button></div></div>`;
  hydrateIcons(box);
  const foot = () => {
    const genre = Mix.mode === "genre", start = mixStart(), curve = ["mixbar", "genau"].includes(o.level);
    $$("[data-lv]", box).forEach(b => { const on = b.dataset.lv === o.level; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    $("#mxCountV").textContent = `${o.count} Songs`; $("#mxCurveF").hidden = !curve; $("#mxSeedsIn").closest("label").hidden = genre;
    const set = [o.bpm_min || o.bpm_max ? `${o.bpm_min || "bis"}${o.bpm_min && o.bpm_max ? "–" : " "}${o.bpm_max || "und mehr"} BPM` : "", o.camelot, o.energy_min !== "" || o.energy_max !== "" ? "Energie" : "", o.versions ? "" : "ohne Remixe", o.skip_library ? "ohne eigene Songs" : ""].filter(Boolean);
    $("#mxMoreSum").textContent = set.length ? `: ${set.join(", ")}` : "";
    $("#mxSum").textContent = start ? `${start}: ${o.count} Songs, ${mixLevel(o.level)}` : genre ? "Wähle zuerst ein Genre" : "Wähle zuerst einen Künstler";
    $("#mxSrc").textContent = `${genre ? "Fragt MusicBrainz, Deezer und mit deinem Schlüssel Last.fm. Gesendet wird nur der Genre-Name." : "Fragt Deezer, ohne Anmeldung."} Gespeichert wird erst, wenn du es sagst.`;
    $("#mxGo").disabled = !start;
  };
  const pick = focus => {
    const p = $("#mxPick");
    if (Mix.mode === "genre") {
      p.innerHTML = `<div class="input-icon mxq">${icon("search")}<input class="input" id="mxGQ" placeholder="Genre suchen, z. B. Liquid oder Riddim" aria-label="Genre suchen" autocomplete="off"></div><div id="mxGenres"></div>`;
      const q = $("#mxGQ"); q.oninput = () => genres(); q.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $("#mxGenres .chip")?.click(); } if (e.key === "Escape") { q.value = ""; genres(); } };
      genres();
    } else {
      p.innerHTML = `<div class="mxq"><div class="input-icon">${icon("search")}<input class="input" id="mxQ" placeholder="Künstler suchen, bis zu ${Mix.max}" aria-label="Künstler suchen" autocomplete="off"></div></div><div class="seeds" id="mxSeeds"></div>`;
      suggest($("#mxQ"), async (q, put) => {
        const l = (await api(`/api/mix/artists?q=${enc(q)}`)).filter(a => !Mix.seeds.some(s => s.id === a.id));
        put(l.map(a => ({ run: () => { mixAddSeed(a); const f = $("#mxQ"); if (f) { f.value = ""; f.focus(); } }, html: `${thumbHtml({ cover: a.picture })}<span>${esc(a.name)}</span><em>${a.fans ? nOf(a.fans, "Fan", "Fans") : ""}</em>` })), l.length ? "" : "Kein Künstler gefunden.");
      });
      seeds();
    }
    hydrateIcons(p); if (focus) $("input", p).focus();
  };
  const seeds = Mix.drawSeeds = () => {
    const s = $("#mxSeeds"); if (!s) return;
    s.innerHTML = Mix.seeds.map((x, i) => `<span class="s">${x.picture ? `<img src="${esc(x.picture)}" alt="">` : ""}${esc(x.name)}<button type="button" class="icon-btn" data-rm="${i}" aria-label="${esc(x.name)} entfernen">${icon("x")}</button></span>`).join("");
    hydrateIcons(s); foot();
    $$("[data-rm]", s).forEach(b => b.onclick = () => { Mix.seeds.splice(+b.dataset.rm, 1); store.set("mixSeeds", Mix.seeds); seeds(); });
  };
  /* Hauptgenre antippen nimmt das ganze Genre, darunter lässt es sich genauer eingrenzen; die Suche geht über alles */
  const genres = () => {
    const g = $("#mxGenres"), tax = TAXONOMY || {}, term = $("#mxGQ").value.trim().toLowerCase(), sel = Mix.genre;
    const chip = (m, s, label, on) => `<button type="button" class="chip ${on ? "chip--on" : ""}" data-g="${esc(m)}" data-s="${esc(s || "")}" aria-pressed="${on}"><span class="dot" style="background:${genreColor(m, s)}"></span>${esc(label)}</button>`;
    const hits = term && Object.entries(tax).flatMap(([m, l]) => [[m, null], ...l.map(s => [m, s])]).filter(([m, s]) => `${m} ${s || ""}`.toLowerCase().includes(term)).slice(0, 14);
    g.innerHTML = term ? `<div class="gch">${hits.map(([m, s]) => chip(m, s, genreLabel(m, s), sel?.genre === m && (sel.sub || null) === s)).join("") || `<span class="muted">Dieses Genre kennt die App nicht.</span>`}</div>`
      : `<div class="gch">${Object.keys(tax).map(m => chip(m, null, m, sel?.genre === m)).join("")}</div>${sel && tax[sel.genre].length ? `<span class="l">Genauer eingrenzen</span><div class="gch">${chip(sel.genre, null, `Alles in ${sel.genre}`, !sel.sub)}${tax[sel.genre].map(s => chip(sel.genre, s, s, sel.sub === s)).join("")}</div>` : ""}`;
    $$("[data-g]", g).forEach(b => b.onclick = () => { Mix.genre = { genre: b.dataset.g, sub: b.dataset.s || null }; store.set("mixGenreSel", Mix.genre); $("#mxGQ").value = ""; genres(); });
    foot();
  };
  $$("[data-o]", box).forEach(b => b.onclick = () => {
    const k = b.dataset.o, v = k === "per_artist" ? +b.dataset.v : b.dataset.v;
    $$(`[data-o="${k}"]`, box).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    if (k === "mode") { Mix.mode = v; store.set("mixMode", v); pick(true); } else { o[k] = v; keep(); }
  });
  $$("[data-lv]", box).forEach(b => b.onclick = () => { o.level = b.dataset.lv; keep(); foot(); });
  $("#mxCount").oninput = e => { o.count = +e.target.value; keep(); foot(); };
  $("#mxMore").onclick = e => { const f = $("#mxFine"); f.hidden = !f.hidden; Mix.fine = !f.hidden; e.currentTarget.setAttribute("aria-expanded", String(!f.hidden)); };
  $$("#mxFine input, #mxFine select", box).forEach(el => el.onchange = () => {
    const num = (id, by = 1) => { const v = $(id).value.trim(); return v === "" ? "" : +v / by; };
    Object.assign(o, { bpm_min: num("#mxBpmMin"), bpm_max: num("#mxBpmMax"), camelot: $("#mxCam").value, energy_min: num("#mxEMin", 100), energy_max: num("#mxEMax", 100), curve: $("#mxCurve").value,
      versions: $("#mxVer").checked, include_seeds: $("#mxSeedsIn").checked, skip_library: $("#mxSkip").checked });
    keep(); foot();
  });
  $("#mxGo").onclick = mixGo;
  pick(); foot();
}
function mixAddSeed(a) {
  if (!a || Mix.seeds.some(s => s.id === a.id)) return;
  if (Mix.seeds.length >= Mix.max) return toast(`Höchstens ${Mix.max} Künstler. Entferne erst einen`, "err");
  Mix.seeds.push({ id: a.id, name: a.name, picture: a.picture }); store.set("mixSeeds", Mix.seeds); Mix.drawSeeds?.();
}
async function mixPoll() {
  const jid = Mix.job, box = $("#mxOut");
  while (Mix.job === jid && Mix.state === "run" && box.isConnected) {
    let j; try { j = await api(`/api/mix/${jid}`); } catch (e) { toast(e.message, "err"); return mixStop(); }
    if (Mix.job !== jid || !box.isConnected) return;
    if (j.state === "done") { Object.assign(Mix, { data: j, order: [...j.order], reserve: [...j.reserve], state: "done" }); return mixDraw(); }
    if (j.state !== "running") { if (j.state === "error") toast(j.error, "err"); Mix.job = null; return mixStop(); }
    const measuring = j.phase === "measuring";
    box.innerHTML = `<div class="card panel"><div class="prog"><div><b>${measuring ? "Misst Tempo, Tonart und Energie …" : j.genre ? "Sucht Künstler zum Genre …" : "Sucht ähnliche Künstler und Songs …"}</b><span class="muted num">${j.done} von ${j.total}</span><button class="btn btn--sm btn--ghost" id="mxCancel">Abbrechen</button></div>
      <i><b style="width:${Math.round(j.done / (j.total || 1) * 100)}%"></b></i><p class="note">${measuring ? "Aus der offiziellen 30-Sekunden-Hörprobe und nur so viele wie nötig. Bekanntes kommt sofort aus dem Speicher." : j.genre ? "Aus deiner Sammlung, der Gemeinschafts-Datenbank, MusicBrainz und mit Schlüssel Last.fm, danach die beliebtesten Songs bei Deezer." : "Bei Deezer: beliebte Songs, Künstler-Radio und ähnliche Künstler."}</p></div></div>`;
    $("#mxCancel").onclick = mixStop;
    await new Promise(r => setTimeout(r, 800));
  }
}
function mixRender() {
  const d = Mix.data, out = $("#mxOut"); if (!out || !d) return;
  if (!Mix.order.length) { out.innerHTML = `<div class="empty">${icon("info")}<h3>Kein passender Song</h3><p>${esc(d.note || "Mit diesen Einstellungen passt nichts. Probier „Locker“ oder „Passend“.")}</p></div>`; return hydrateIcons(out); }
  const pct = n => Math.max(0, Math.min(100, Math.round(n * 100))), title = d.genre ? genreLabel(d.genre.genre, d.genre.sub) : d.seeds.map(s => s.name).slice(0, 3).join(", ");
  out.innerHTML = `<div class="tools" style="margin-top:0"><button class="btn btn--primary" id="mxPlay" title="Hörproben nacheinander">${icon("play")}Alles anhören</button><button class="btn" id="mxSave">${icon("plus")}Als Playlist speichern</button><button class="btn btn--ghost" id="mxAgain" title="Andere passende Songs mit denselben Einstellungen">${icon("repeat")}Neu mischen</button></div>
    <div id="mxSaveBox"></div>${d.note ? `<div class="notice">${icon("info")}<div>${esc(d.note)}</div></div>` : ""}<p class="muted" id="mxFacts"></p><div id="mxList"></div><p class="note" id="mxFoot"></p>`;
  const list = async () => {
    const songs = Mix.order.map(i => withPreview(d.items[i])), n = Mix.order.length;
    const known = songs.some(t => t.bpm || t.camelot);      // „Locker“ misst nichts: dann keine leeren Spalten
    foundList($("#mxList"), songs, { num: true, cls: known ? "frs--mix" : "frs--mixl", max: 100,
      cells: t => `<small class="fr-alb" title="${esc((t.reasons || []).join(", "))}">${esc((t.reasons || [])[0] || "")}</small>${known ? `<span class="num">${t.bpm ? `${Math.round(t.bpm)} BPM` : "–"}</span><span class="num" title="${esc(t.key || "")}">${esc(t.camelot || "–")}</span><span class="mt" title="Energie ${t.energy != null ? `${pct(t.energy)} %` : "unbekannt"}"><i><b style="width:${t.energy != null ? pct(t.energy) : 0}%"></b></i></span>` : ""}`,
      acts: (t, k) => `<button class="icon-btn" data-sw="${k}" title="Gegen einen anderen passenden Song tauschen" aria-label="Tauschen" ${Mix.reserve.length ? "" : "disabled"}>${icon("repeat")}</button><button class="icon-btn" data-del="${k}" title="Aus dem Mix nehmen" aria-label="Entfernen">${icon("x")}</button>` });
    $("#mxFoot").textContent = Mix.reserve.length ? `${nOf(Mix.reserve.length, "weiterer passender Song", "weitere passende Songs")} zum Tauschen oder neu Mischen.` : "Mehr passende Songs wurden nicht gefunden.";
    const facts = st => { const el = $("#mxFacts"); if (el) el.textContent = `${nSongs(n)}${st?.minuten ? `, etwa ${st.minuten} Minuten` : ""}${d.ref?.bpm ? `, rund ${Math.round(d.ref.bpm)} BPM` : ""}${d.ref?.camelot ? `, Tonart ${d.ref.camelot}` : ""}, ausgewählt aus ${d.found} geprüften.${st?.bekannt ? ` ${st.harmonisch} von ${st.bekannt} Übergängen passen harmonisch.` : ""}`; };
    facts(); if (n) facts(await api(`/api/mix/${d.id}/describe`, { method: "POST", body: { order: Mix.order } }).catch(() => null));
  };
  $("#mxList").onclick = e => {
    const s = e.target.closest("[data-sw]"), x = e.target.closest("[data-del]"); if (!s && !x) return;
    if (s) Mix.order[+s.dataset.sw] = Mix.reserve.shift(); else Mix.order.splice(+x.dataset.del, 1);
    Mix.saved = null; saveBox(); Mix.order.length ? list() : mixRender();
  };
  const saveBox = (form = false) => {
    const b = $("#mxSaveBox"), s = Mix.saved;
    b.innerHTML = s ? `<div class="card panel"><div class="done">${icon("check")}<div><b>Gespeichert: „${esc(s.name)}“</b><small>${nSongs(s.count)} in deinen Playlists</small></div><a class="btn" href="${plHref(s.name, "set")}">${icon("disc")}Set planen</a><a class="btn btn--primary" href="${plHref(s.name)}">Playlist öffnen</a></div></div>`
      : form ? `<div class="card panel"><div class="f f--left"><div class="grow"><label class="l" for="mxName">Name der Playlist</label><input class="input" id="mxName" maxlength="120" value="${esc(`Mix – ${title}`)}"></div><button class="btn btn--primary" id="mxOk">Speichern</button><button class="btn btn--ghost" id="mxNo">Abbrechen</button></div></div>` : "";
    hydrateIcons(b); if (s || !form) return;
    const inp = $("#mxName"), ok = async () => {
      try { Mix.saved = await api(`/api/mix/${d.id}/save`, { method: "POST", body: { order: Mix.order, name: inp.value } }); refreshMeta(); saveBox(); } catch (e) { toast(e.message, "err"); inp.focus(); }
    };
    inp.select(); $("#mxOk").onclick = ok; $("#mxNo").onclick = () => saveBox(); inp.onkeydown = e => { if (e.key === "Enter") ok(); if (e.key === "Escape") saveBox(); };
  };
  $("#mxPlay").onclick = () => Player.playList(Mix.order.map(i => withPreview(d.items[i])));
  /* andere Songs aus demselben Fund; ist der nicht mehr da (App lief zwischendurch nicht), wird neu gesucht */
  $("#mxAgain").onclick = async () => {
    let r; try { r = await api(`/api/mix/${d.id}/again`, { method: "POST", body: { order: Mix.order } }); } catch { return mixGo(); }
    if (!r.new) return toast("Mehr passende Songs gibt es mit diesen Einstellungen nicht. Über „Ändern“ findest du mehr");
    Mix.order = r.order; Mix.reserve = r.reserve; Mix.saved = null; saveBox(); await list(); $("#main").scrollTop = 0;
    if (r.restart) toast("Alle passenden Songs waren schon dran, es geht von vorn los");
  };
  $("#mxSave").onclick = () => { Mix.saved = null; saveBox(true); };
  hydrateIcons(out); saveBox(); list();
}

/* ---------- Doppelte Songs (nur lokale Playlists): drei aufklappbare Abschnitte */
Views.dupes = async (main, keep) => {
  if (!keep) main.innerHTML = `<div class="page"><div class="page-head"><h1>Doppelte Songs</h1></div>${skeletonRows(5)}</div>`;
  const d = await api("/api/dupes"), z = d.zahlen, was = Object.fromEntries($$("details.sec", main).map(x => [x.id, x.open]));
  if (!z.songs) {
    main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Doppelte Songs</h1></div><div class="empty">${icon("dupe")}<h3>Noch keine Playlists</h3><p>Sobald du Songs in Playlists einsortierst, kannst du hier aufräumen.</p></div></div>`;
    return hydrateIcons(main);
  }
  const row = (o, act) => { const t = withPreview({ ...o });
    return `<div class="dp-row"><button class="icon-btn" ${playAttr(t)} aria-label="Hörprobe">${icon("play")}</button>${o.cover ? `<img src="${esc(o.cover)}" alt="" loading="lazy">` : `<span class="ph"></span>`}
      <div class="sl"><span>${esc(o.title)}</span><em>${esc((o.artists || []).join(", "))}</em></div><div class="sl sl--in"><span>${esc(o.playlist)}</span><em>${o.genre ? `${esc(o.subgenre || o.genre)}, ` : ""}${relTime(o.ts)}</em></div>${act}</div>`; };
  const rm = (o, label = "Entfernen") => `<button class="btn btn--sm btn--ghost" data-rm='${esc(JSON.stringify({ playlist: o.playlist, key: o.key }))}'>${label}</button>`;
  const SECS = {
    doppelt: ["Doppelt in derselben Playlist", "Hier kannst du bedenkenlos aufräumen", g => `<div class="dp-group">${row(g.keep, `<span class="chip">bleibt</span>`)}${g.remove.map(o => row(o, rm(o))).join("")}</div>`],
    mehrfach: ["In mehreren Playlists", "Kann gewollt sein. Entferne den Song nur dort, wo er nicht hingehört", g => `<div class="dp-group">${g.in.map(o => row(o, rm(o, "Hier entfernen"))).join("")}</div>`],
    versionen: ["Andere Fassungen", "Remix, Live, Slowed und Ähnliches sind eigene Songs, keine Kopien", g => `<div class="dp-group">${g.songs.map(o => row(o, rm(o))).join("")}</div>`],
  };
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Doppelte Songs</h1></div>
    ${Object.entries(SECS).map(([id, [t, s]]) => `<details class="sec" id="dp-${id}" ${was[`dp-${id}`] ?? (id === "doppelt" && z[id]) ? "open" : ""}><summary><span class="c">${z[id].toLocaleString("de-DE")}</span><span><b>${t}</b><small>${z[id] ? s : id === "doppelt" ? "Jede Playlist enthält jeden Song nur einmal" : "Keine gefunden"}</small></span>${icon("chevron")}</summary>
      <div class="in">${id === "doppelt" && z.doppelt ? `<button class="btn btn--primary" id="dpAll">${z.doppelt === 1 ? "Die Kopie entfernen" : `Alle ${z.doppelt.toLocaleString("de-DE")} Kopien entfernen`}</button><p class="note">Der älteste Eintrag bleibt immer.</p>` : ""}<div data-list="${id}"></div></div></details>`).join("")}
    <p class="note" style="margin-top:22px">Verglichen wird nur auf diesem PC.</p></div>`;
  hydrateIcons(main);
  const fill = id => { const box = $(`[data-list="${id}"]`, main); if (!box.firstChild && d[id].length) portions(box, d[id], SECS[id][2]); };
  $$("details.sec", main).forEach(x => { const id = x.id.slice(3); if (x.open) fill(id); x.addEventListener("toggle", () => { if (x.open) fill(id); }); });
  const remove = async items => {
    const r = await api("/api/dupes/remove", { method: "POST", body: { items } }), y = main.scrollTop;
    toast(`${nOf(r.removed, "Eintrag", "Einträge")} entfernt`); refreshMeta(); await Views.dupes(main, true); main.scrollTop = y;
  };
  main.firstChild.onclick = e => { const b = e.target.closest("[data-rm]"); if (b) { b.disabled = true; remove([JSON.parse(b.dataset.rm)]).catch(x => { b.disabled = false; toast(x.message, "err"); }); } };
  const all = $("#dpAll", main);
  if (all) all.onclick = () => modal({ title: z.doppelt === 1 ? "Doppelten Eintrag entfernen?" : `${z.doppelt.toLocaleString("de-DE")} doppelte Einträge entfernen?`, text: "Von jedem Song bleibt der älteste Eintrag in der Playlist.", confirm: "Entfernen",
    onConfirm: () => remove(d.doppelt.flatMap(g => g.remove.map(o => ({ playlist: o.playlist, key: o.key })))) });
};

/* ---------- Stöbern: in den Katalogen mehrerer Quellen suchen, Charts, Künstler- und Albumseiten. Deezer, Apple, MusicBrainz
   ohne Anmeldung, Last.fm und Discogs mit eigenem Schlüssel – einzeln abschaltbar (der Server prüft das). Gesendet wird nur der
   Suchbegriff oder die angeklickte Kennung. */
const Disc = { csrc: store.get("discCSrc", "deezer"), gen: store.get("discGen", {}), chart: store.get("discChart", "tracks"), genres: {}, src: null, showSrc: false, allGenres: false };
const DSRC = { deezer: "Deezer", apple: "Apple Music", musicbrainz: "MusicBrainz", discogs: "Discogs", lastfm: "Last.fm" };
const DSRC_INFO = { deezer: "Hörproben, Charts nach Genre, ähnliche Künstler", apple: "Suche und Charts für Deutschland, eigene Hörproben",
  musicbrainz: "Offene Musikdatenbank mit vollständigen Diskografien, Cover vom Cover Art Archive", discogs: "Vinyl, Labels und Underground. Braucht deinen Discogs-Token",
  lastfm: "Hörerzahlen, ähnliche Künstler, Stöbern nach Genre-Begriffen. Braucht deinen Last.fm-Schlüssel" };
const KEYS_HREF = "#/services?schluessel=1";
const NOTE_SENT = "Gesendet wird nur dein Suchbegriff oder das, was du anklickst. Die Quellen sehen dabei deine IP-Adresse. Gespeichert wird nichts.";
const discArtistHref = (id, refs) => { const o = Object.values(refs || {}).filter(r => r && r !== id);
  return `#/discover?artist=${enc(id)}${o.length ? `&also=${enc(o.join(","))}` : ""}`; };
const discAlbumHref = id => `#/discover?album=${enc(id)}`;
const discFailed = d => Object.keys(d?.failed || {}).length ? `<div class="notice">${icon("info")}<div>Quelle nicht erreichbar: ${Object.entries(d.failed).map(([s, m]) => `${esc(DSRC[s] || s)} (${esc(m)})`).join(", ")}</div></div>` : "";
/* Schnelle Quellen stehen sofort da; wer noch antwortet, wird unten genannt und danach eingefügt */
const discLate = d => d.pending?.length ? `<p class="muted late"><span class="upd-dot spin"></span>${d.pending.map(s => esc(DSRC[s] || s)).join(" und ")} ${d.pending.length > 1 ? "antworten" : "antwortet"} noch …</p>` : "";
const discBusy = box => !!$(".fr.open", box) || box.contains(document.activeElement);
const discFrom = l => `Daten von ${l.map(s => esc(DSRC[s] || s)).join(" und ")}.`;
const hd2 = (name, id, right = "") => `<div class="hd2"><h2>${name}</h2>${right}</div><div id="${id}"></div>`;
const coverArt = (src, ic, round) => `<div class="mosaic single ${round ? "round" : ""}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" data-ph="${ic}">` : `<div class="mosaic-ph">${icon(ic)}</div>`}</div>`;
const artistTile = x => tile({ href: discArtistHref(x.id, x.refs), art: coverArt(x.picture, "mic", true), name: x.name, color: "var(--text-3)",
  sub: x.fans ? nOf(x.fans, ...(x.sources?.[0] === "lastfm" ? ["Hörer", "Hörer"] : ["Fan", "Fans"])) : esc(x.note || "Künstler") });
const albumTile = x => tile({ href: discAlbumHref(x.id), art: coverArt(x.cover, "disc"), name: x.title, color: "var(--text-3)", sub: [x.artist, x.type, x.year].filter(Boolean).map(esc).join(", ") });
/* Kacheln: erst genau eine Reihe (passt sich der Breite an), dann alle */
function tileRow(box, list, html) {
  let all = false, n = 0;
  const draw = () => {
    const want = all ? list.length : Math.min(list.length, Math.max(2, Math.floor((box.clientWidth + 18) / 186))); if (want === n || !box.clientWidth) return;
    n = want; box.innerHTML = `<div class="tiles">${list.slice(0, n).map(html).join("")}</div>${n < list.length ? `<button type="button" class="btn btn--sm btn--ghost more">Alle ${list.length} zeigen</button>` : ""}`;
    hydrateIcons(box); const b = $(":scope > .more", box); if (b) b.onclick = () => { all = true; draw(); };
  };
  draw(); new ResizeObserver(draw).observe(box);
}
const reTile = (id, list, html) => { const old = $(id); if (!old || !list.length) return; const box = old.cloneNode(false); old.replaceWith(box); tileRow(box, list, html); };
// Bilder, die der Anbieter nicht hat (z. B. Cover Art Archive), still durch einen Platzhalter ersetzen
document.addEventListener("error", e => {
  const i = e.target; if (i.tagName !== "IMG" || !i.closest(".tiles, .frs, .plh, .sugg")) return;
  const d = document.createElement("div"); d.className = i.dataset.ph ? "mosaic-ph" : i.className; if (i.dataset.ph) d.innerHTML = icon(i.dataset.ph);
  i.replaceWith(d); hydrateIcons(d.parentElement);
}, true);

async function discSources(force = false) {
  if (!Disc.src || force) Disc.src = await api("/api/discover/sources").catch(() => null);
  return Disc.src;
}
const srcRows = s => s.sources.map(x => `<div class="r"><span>${esc(x.name)}<small>${esc(DSRC_INFO[x.id] || "")}</small></span>${x.available
  ? `<label class="switch"><input type="checkbox" data-ds="${x.id}" ${x.on ? "checked" : ""} aria-label="${esc(x.name)}"><span class="track"></span></label>` : `<a class="btn btn--sm" href="${KEYS_HREF}">Einrichten</a>`}</div>`).join("");
const bindSrc = (box, after) => $$("[data-ds]", box).forEach(i => i.onchange = async () => {
  try { Disc.src = await api("/api/discover/sources", { method: "POST", body: { [i.dataset.ds]: i.checked } }); Disc.genres = {}; after?.(); } catch (e) { i.checked = !i.checked; toast(e.message, "err"); }
});
async function discSourcesDialog(after) {
  const s = await discSources(true); if (!s) return;
  modal({ title: "Quellen für „Stöbern“", text: "Alle eingeschalteten Quellen werden gleichzeitig gefragt, die Treffer zusammengeführt. Änderungen gelten sofort.", body: `<div class="opts">${srcRows(s)}</div>`, confirm: "Fertig", cancel: null, wide: true });
  bindSrc($("#modalBox"), after);
}

function saveAllAsPlaylist(list, name) {
  if (!list.length) return;
  modal({ title: `${nSongs(list.length)} als Playlist speichern`, text: "Gibt es die Playlist schon, kommen die Songs dazu. Was schon drin ist, wird übersprungen.",
    body: `<input class="input" id="dcPl" list="plnames" value="${esc(name)}" style="width:100%" autocomplete="off" aria-label="Name der Playlist">`, confirm: "Speichern",
    onConfirm: async m => {
      const pl = $("#dcPl", m).value.trim();
      if (!pl) { toast("Bitte einen Namen eingeben", "err"); throw { silent: true }; }
      const r = await api("/api/discover/save", { method: "POST", body: { playlist: pl, tracks: list } });
      toast(`${nSongs(r.added)} in „${r.playlist}“ gelegt${r.skipped ? `, ${r.skipped} waren schon drin` : ""}`);
      refreshMeta();
    } });
}
function showVersionsOf(v) {
  modal({ title: "Remixe & Versionen", text: `${esc(v.title)} – ${esc((v.artists || []).join(", "))}`, body: `<div id="dcVer"></div>`, confirm: "Schließen", cancel: null, wide: true });
  loadVersions($("#dcVer"), { track: { title: v.title, artists: v.artists || [] } });
}

/* Song-Karte für einen Song außerhalb der Sammlung (z. B. aus dem Player): kopieren, öffnen, ähnliche, in eine Playlist */
function songCard(t) {
  const copyRow = (kind, label) => { const v = Player.songText(t, kind);
    return v ? `<div class="sc-copy"><span class="sc-lbl">${label}</span><span class="sc-val">${esc(v)}</span><button class="btn btn--sm btn--ghost" data-copy="${kind}">${icon("copy")}Kopieren</button></div>` : ""; };
  modal({ title: "Song", cancel: null, confirm: "Schließen", wide: true,
    body: `<div class="sc-head">${t.cover ? `<img class="sc-cover" src="${esc(t.cover)}" alt="">` : `<div class="sc-cover"></div>`}
        <div class="sc-meta"><div class="sc-title">${esc(t.title || "")}</div><div class="cell-sub">${artistLinks(t)}${t.album ? `, ${esc(t.album)}` : ""}</div></div></div>
      ${copyRow("both", "Interpret – Titel")}${copyRow("title", "Titel")}${copyRow("artist", (t.artists || []).length > 1 ? "Interpreten" : "Interpret")}
      <div class="open-on sc-links"></div>
      <div class="sc-act"><button class="btn btn--sm" data-sc="add" aria-haspopup="dialog" aria-expanded="false">${icon("plus")}In eine Playlist</button><a class="btn btn--sm" href="${simHref(t)}">${icon("sparkle")}Ähnliche Songs</a>
        <button class="btn btn--sm" data-sc="ver">${icon("layers")}Remixe & Versionen</button></div>` });
  const box = $("#modalBox"); hydrateIcons(box);
  $$("[data-copy]", box).forEach(b => b.onclick = () => Player.copy(null, Player.songText(t, b.dataset.copy)));
  $("[data-sc=ver]", box).onclick = () => showVersionsOf(t);
  $("[data-sc=add]", box).onclick = e => AddMenu.open(e.currentTarget, t);
  openLinks($(".sc-links", box), t);
}
// Links aus einem Dialog heraus wechseln die Seite: Dialog dabei schließen
window.addEventListener("hashchange", () => { if ($("#modal").classList.contains("open") && $("#modalBox .frs, #modalBox .sc-head")) $("#modal").classList.remove("open"); });

/* Vorschläge unter einem Suchfeld: load(text, zeigen) liefert [{html, run}]; Pfeiltasten, Enter und Escape gehen */
function suggest(inp, load, wait = 300) {
  const box = document.createElement("div"); box.className = "sugg"; box.hidden = true; inp.closest(".input-icon").after(box);
  let tmr, seq = 0, items = [];
  const mark = i => $$("button", box).forEach((b, k) => b.classList.toggle("on", k === i)), at = () => $$("button", box).findIndex(b => b.classList.contains("on"));
  const hide = () => { seq++; clearTimeout(tmr); box.hidden = true; };
  const pick = i => { const it = items[i]; if (!it) return; hide(); it.run(); };
  const show = (l, note = "") => { items = l; box.innerHTML = l.map((x, i) => `<button type="button" tabindex="-1" data-i="${i}">${x.html}</button>`).join("") + (note ? `<p class="note">${esc(note)}</p>` : ""); box.hidden = !box.innerHTML; hydrateIcons(box); mark(0); };
  inp.addEventListener("input", () => {
    clearTimeout(tmr); const q = inp.value.trim(), my = ++seq; if (q.length < 2) return hide();
    tmr = setTimeout(async () => { try { await load(q, (l, note) => { if (my === seq && inp.isConnected) show(l, note); }); } catch (e) { if (my === seq) show([], e.message); } }, wait);
  });
  inp.addEventListener("keydown", e => {
    if (e.key === "Escape" && !box.hidden) { e.stopPropagation(); return hide(); }
    if (box.hidden || !items.length) return;
    if (e.key === "Enter") { e.preventDefault(); pick(Math.max(0, at())); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); mark((at() + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length); }
  });
  inp.addEventListener("blur", () => setTimeout(hide, 150));
  box.onmousedown = e => e.preventDefault();
  box.onclick = e => { const b = e.target.closest("[data-i]"); if (b) pick(+b.dataset.i); };
}

Views.discover = async (main, _, params) => {
  const p = params || new URLSearchParams();
  main.innerHTML = `<div class="page view-enter" id="dcPage"></div>`;
  const page = $("#dcPage");
  if (p.get("artist")) return discArtist(page, p.get("artist"), p.get("also") || "");
  if (p.get("album")) return discAlbum(page, p.get("album"));
  page.innerHTML = `<div class="page-head"><div><h1>Stöbern</h1><p>Neue Musik finden, reinhören und in deine Playlists legen.</p></div></div>
    <div class="find"><div class="input-icon">${icon("search")}<input class="input" id="dcQ" placeholder="Song, Künstler oder Album suchen" aria-label="Song, Künstler oder Album suchen" value="${esc(p.get("q") || "")}" autocomplete="off"></div>
      <button class="btn" id="dcSrcBtn" aria-expanded="false">${icon("sliders")}Quellen</button></div>
    <div class="card opts" id="dcSrc" hidden></div><div id="dcOut"></div><p class="note" id="dcFoot">${NOTE_SENT}</p>`;
  hydrateIcons(page);
  const q = $("#dcQ"), out = $("#dcOut"); let tmo, seq = 0;
  const run = async () => {
    const term = q.value.trim(), my = ++seq;
    history.replaceState(null, "", term ? `#/discover?q=${enc(term)}` : "#/discover");
    if (!term) return discCharts(out);
    out.innerHTML = skeletonRows(6);
    const ask = quick => api(`/api/discover/search?q=${enc(term)}&quick=${quick}`), here = () => my === seq && out.isConnected;
    let d;
    try { d = await ask(1); } catch (e) { if (my === seq) out.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    if (!here()) return;
    const got = show(d, term); if (!d.pending?.length) return;
    try { d = await ask(0); } catch { d = null; }
    if (!here()) return;
    const y = main.scrollTop;
    if (!d) $(".late", out)?.remove();
    else if (got.more || discBusy(out)) { reTile("#dcA", d.artists, artistTile); reTile("#dcL", d.albums, albumTile); $(".late", out)?.remove(); }   // offener Song bleibt offen
    else show(d, term);
    main.scrollTop = y;
  };
  const show = (d, term) => {
    const got = { more: false };
    out.innerHTML = `${discFailed(d)}${d.artists.length ? hd2("Künstler", "dcA") : ""}${hd2("Songs", "dcT", d.tracks.length ? `<button class="btn btn--sm btn--ghost" id="dcMore">${icon("search")}Mehr Songs suchen</button>` : "")}${d.albums.length ? hd2("Alben", "dcL") : ""}${discLate(d)}`;
    if (d.artists.length) tileRow($("#dcA"), d.artists, artistTile);
    if (d.albums.length) tileRow($("#dcL"), d.albums, albumTile);
    foundList($("#dcT"), d.tracks, { max: 8 }); hydrateIcons(out);
    const more = $("#dcMore"); if (more) more.onclick = async () => {
      more.disabled = got.more = true;
      try { foundList($("#dcT"), (await api(`/api/discover/search?kind=track&q=${enc(term)}`)).items); more.remove(); } catch (e) { toast(e.message, "err"); more.disabled = false; }
    };
    return got;
  };
  const srcs = async force => {
    const s = await discSources(force), box = $("#dcSrc"); if (!s || !box) return;
    box.innerHTML = srcRows(s); bindSrc(box, () => { srcs(); run(); });
    $("#dcFoot").textContent = NOTE_SENT + (s.sources.some(x => x.id === "discogs" && x.on && x.available) ? " Daten teilweise von Discogs." : "");
  };
  const flip = on => { Disc.showSrc = on; $("#dcSrc").hidden = !on; $("#dcSrcBtn").setAttribute("aria-expanded", String(on)); $("#dcSrcBtn").classList.toggle("on", on); };
  $("#dcSrcBtn").onclick = () => flip(!Disc.showSrc); flip(Disc.showSrc);
  q.oninput = () => { clearTimeout(tmo); tmo = setTimeout(run, 450); };
  q.onkeydown = e => { if (e.key === "Enter") { clearTimeout(tmo); run(); } };
  srcs(true); run();
  if (!p.get("q")) q.focus();
};

async function discCharts(out) {
  out.innerHTML = skeletonRows(8);
  const src = Disc.csrc, g = Disc.genres[src] ||= await api(`/api/discover/genres?source=${src}`).catch(() => null), srcs = await discSources();
  if (!out.isConnected || src !== Disc.csrc) return;
  const redo = () => discCharts(out), lfFree = srcs?.sources.some(x => x.id === "lastfm" && !x.available), known = g?.charts.some(c => c.id === src);
  if (!g?.charts.length && !(src === "lastfm" && lfFree)) { out.innerHTML = `<p class="muted">Für Charts ist keine Quelle eingeschaltet. Schalte oben unter „Quellen“ Deezer, Apple Music oder Last.fm ein.</p>`; return; }
  if (!known && !(src === "lastfm" && lfFree)) { Disc.csrc = g.charts[0].id; store.set("discCSrc", Disc.csrc); return redo(); }
  const genre = String(Disc.gen[src] ?? ""), isOn = x => String(x.id) === genre || (!genre && ["0", ""].includes(String(x.id)));
  let d = {};
  if (known) try { d = await api(`/api/discover/charts?source=${src}&genre=${enc(genre)}`); } catch (e) { d = { error: e.message }; }
  if (!out.isConnected || src !== Disc.csrc) return;
  const kinds = [["tracks", "Songs"], ["artists", "Künstler"], ["albums", "Alben"]].filter(([k]) => d[k]?.length), kind = kinds.some(([k]) => k === Disc.chart) ? Disc.chart : kinds[0]?.[0];
  const all = g?.genres || [], few = all.filter((x, i) => i < 8 || isOn(x)), shown = Disc.allGenres ? all : few, name = all.find(isOn)?.name || genre;
  out.innerHTML = `<div class="hd2"><h2>Charts</h2>${kinds.length > 1 ? `<div class="segmented" role="group" aria-label="Was anzeigen">${kinds.map(([k, l]) => `<button data-k="${k}" class="${kind === k ? "on" : ""}" aria-pressed="${kind === k}">${l}</button>`).join("")}</div>` : ""}<span class="grow"></span>
      ${kind === "tracks" ? `<button class="btn btn--ghost" id="dcSave">${icon("plus")}Als Playlist speichern</button>` : ""}
      <select class="select" id="dcCs" aria-label="Charts von">${[...(g?.charts || []), ...(lfFree ? [{ id: "lastfm", name: "Last.fm" }] : [])].map(c => `<option value="${c.id}" ${c.id === src ? "selected" : ""}>${esc(c.name.replace(" · ", " "))}</option>`).join("")}</select></div>
    ${shown.length ? `<div class="gch">${shown.map(x => `<button class="chip ${isOn(x) ? "chip--on" : ""}" data-g="${esc(x.id)}" aria-pressed="${isOn(x)}">${esc(x.name)}</button>`).join("")}${all.length > few.length ? `<button class="chip" id="dcAllG">${Disc.allGenres ? "Weniger" : `${all.length - few.length} weitere`}</button>` : ""}</div>` : ""}
    ${src === "lastfm" ? `<div class="bar-row"><input class="input" id="dcTag" style="width:320px" placeholder="Genre-Begriff, z. B. liquid funk oder hardtekk" aria-label="Genre-Begriff" value="${esc(all.some(isOn) ? "" : genre)}" autocomplete="off" ${known ? "" : "disabled"}><button class="btn" id="dcTagGo" ${known ? "" : "disabled"}>Stöbern</button></div>` : ""}
    ${known ? "" : `<p class="muted">Dafür brauchst du deinen eigenen, kostenlosen Last.fm-Schlüssel. <a class="lk lk--on" href="${KEYS_HREF}">Einrichten</a></p>`}${d.error ? `<p class="muted">${esc(d.error)}</p>` : ""}<div id="dcCh"></div>`;
  hydrateIcons(out);
  const set = v => { Disc.gen = { ...Disc.gen, [src]: v }; store.set("discGen", Disc.gen); redo(); }, box = $("#dcCh", out);
  if (kind === "tracks") foundList(box, d.tracks, { num: true, max: 15 });
  else if (kind) box.innerHTML = `<div class="tiles">${d[kind].map(kind === "artists" ? artistTile : albumTile).join("")}</div>`;
  else if (known && !d.error) box.innerHTML = `<p class="muted">Dazu gibt es keine Charts.</p>`;
  hydrateIcons(box);
  $$("[data-g]", out).forEach(b => b.onclick = () => set(b.dataset.g));
  $$("[data-k]", out).forEach(b => b.onclick = () => { Disc.chart = b.dataset.k; store.set("discChart", Disc.chart); redo(); });
  $("#dcCs", out).onchange = e => { Disc.csrc = e.target.value; store.set("discCSrc", Disc.csrc); redo(); };
  const ag = $("#dcAllG", out); if (ag) ag.onclick = () => { Disc.allGenres = !Disc.allGenres; redo(); };
  const tag = $("#dcTag", out); if (tag) { const go = () => { const v = tag.value.trim(); if (v) set(v.slice(0, 60)); }; $("#dcTagGo", out).onclick = go; tag.onkeydown = e => { if (e.key === "Enter") go(); }; }
  const sv = $("#dcSave", out); if (sv) sv.onclick = () => saveAllAsPlaylist(d.tracks, ["Charts", name || DSRC[src], new Date().toLocaleDateString("de-DE")].join(" "));
}

const goBack = () => history.length > 1 ? history.back() : (location.hash = "#/discover");
const backBtn = () => `<button type="button" class="crumb" data-back>${icon("chevron")}Zurück</button>`;
const linkItems = links => Object.entries(links || {}).filter(([, u]) => /^https:\/\//.test(u || "")).map(([s, u]) => ({ label: `Bei ${DSRC[s] || s} öffnen`, icon: "external", run: () => openExternal(u) }));
const moreBtn = links => linkItems(links).length ? `<button class="btn btn--ghost" data-more aria-haspopup="menu" aria-expanded="false">Mehr${icon("chevron")}</button>` : "";
const discError = (page, e) => { page.innerHTML = `${backBtn()}<div class="empty">${icon("info")}<h3>Geht gerade nicht</h3><p>${esc(e.message)}</p></div>`; hydrateIcons(page); $("[data-back]", page).onclick = goBack; };
const bindHead = (page, links) => { $("[data-back]", page).onclick = goBack; const m = $("[data-more]", page); if (m) m.onclick = () => CtxMenu.menu(m, linkItems(links)); };

async function discArtist(page, aid, also = "") {
  page.innerHTML = skeletonRows(6);
  const ask = quick => api(`/api/discover/artist/${enc(aid)}?${also ? `also=${enc(also)}&` : ""}quick=${quick}`);
  let d; try { d = await ask(1); } catch (e) { return discError(page, e); }
  const lf = (await discSources())?.sources.some(x => x.id === "lastfm" && x.on && x.available);
  if (!page.isConnected) return;
  discArtistShow(page, d, lf); if (!d.pending?.length) return;
  try { d = await ask(0); } catch { d = null; }
  if (!page.isConnected) return;
  const main = $("#main"), y = main.scrollTop;
  if (!d) $(".late", page)?.remove();
  else if (discBusy(page)) {            // offener Song bleibt offen: nur Kopf und Kacheln erneuern
    $(".plh", page).outerHTML = discArtistHead(d, lf); reTile("#dcAl", d.albums, albumTile); reTile("#dcSi", d.singles, albumTile); reTile("#dcRe", d.related, artistTile); $(".late", page)?.remove();
  } else discArtistShow(page, d, lf);
  main.scrollTop = y;
}
function discArtistHead(d, lf) {
  const a = d.artist, n = d.albums.length + d.singles.length, pic = a.picture_big || a.picture;
  return `<div class="plh">${pic ? `<img class="big round" src="${esc(pic)}" alt="">` : `<div class="big round"></div>`}<div><h1>${esc(a.name)}</h1>
      <p>${[a.note, a.life].filter(Boolean).map(esc).concat(a.fans ? nOf(a.fans, ...(d.sources[0] === "lastfm" ? ["Hörer", "Hörer"] : ["Fan", "Fans"])) : [], a.plays ? `${a.plays.toLocaleString("de-DE")} Wiedergaben bei Last.fm` : [], n ? nOf(n, "Veröffentlichung", "Veröffentlichungen") : []).join(", ")}</p>
      ${a.tags?.length ? `<div class="gch">${a.tags.map(t => lf ? `<button class="chip" data-tag="${esc(t)}" title="Nach diesem Begriff stöbern">${esc(t)}</button>` : `<span class="chip">${esc(t)}</span>`).join("")}</div>` : ""}</div></div>`;
}
function discArtistShow(page, d, lf) {
  const a = d.artist, dz = String(a.refs?.deezer || "").replace(/^dz:/, "");
  page.innerHTML = `${backBtn()}${discArtistHead(d, lf)}
    <div class="tools">${d.top.length ? `<button class="btn btn--primary" id="dcPlay" title="Die beliebtesten Songs als Hörproben">${icon("play")}Reinhören</button>` : ""}${dz ? `<button class="btn" id="dcMix">${icon("shuffle")}Mix mit ${esc(a.name)}</button>` : ""}${d.top.length ? `<button class="btn btn--ghost" id="dcSaveTop">${icon("plus")}Top-Songs als Playlist</button>` : ""}${moreBtn(a.links)}</div>
    ${discFailed(d)}${d.top.length ? hd2("Beliebteste Songs", "dcTop") : ""}${d.albums.length ? hd2("Alben", "dcAl") : ""}${d.singles.length ? hd2("Singles, EPs und Remixe", "dcSi") : ""}${d.related.length ? hd2("Ähnliche Künstler", "dcRe") : ""}${discLate(d)}
    <p class="note">${discFrom(d.sources)}</p>`;
  hydrateIcons(page); bindHead(page, a.links);
  if (d.top.length) {
    foundList($("#dcTop"), d.top, { num: true, max: 5 });
    $("#dcPlay").onclick = () => Player.playList(d.top.map(withPreview)); $("#dcSaveTop").onclick = () => saveAllAsPlaylist(d.top, `Best of ${a.name}`);
  }
  [["#dcAl", d.albums, albumTile], ["#dcSi", d.singles, albumTile], ["#dcRe", d.related, artistTile]].forEach(([id, l, h]) => l.length && tileRow($(id), l, h));
  const mx = $("#dcMix"); if (mx) mx.onclick = () => { mixAddSeed({ id: +dz, name: a.name, picture: a.picture }); Mix.mode = "artists"; Mix.state = "form"; store.set("mixMode", "artists"); location.hash = "#/mix"; };
  page.onclick = e => { const b = e.target.closest("[data-tag]"); if (!b) return; Disc.csrc = "lastfm"; store.set("discCSrc", "lastfm"); Disc.gen = { ...Disc.gen, lastfm: b.dataset.tag }; store.set("discGen", Disc.gen); location.hash = "#/discover"; };
}

async function discAlbum(page, alid) {
  page.innerHTML = skeletonRows(6);
  let d; try { d = await api(`/api/discover/album/${enc(alid)}`); } catch (e) { return discError(page, e); }
  if (!page.isConnected) return;
  const a = d.album, src = d.sources || [], pic = a.cover_big || a.cover, l = d.tracks;
  const who = a.artist_id ? `<a class="lk" href="${discArtistHref(a.artist_id)}">${esc(a.artist || "")}</a>` : esc((a.artists || []).join(", ") || a.artist || "");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(a.date || "") ? new Date(a.date).toLocaleDateString("de-DE") : a.date || a.year;
  page.innerHTML = `${backBtn()}<div class="plh">${pic ? `<img class="big" src="${esc(pic)}" alt="">` : `<div class="big"></div>`}<div><h1>${esc(a.title)}</h1><p style="margin-bottom:4px">${who}</p>
      <p>${[a.type || "Album", date, l.length ? nSongs(l.length) : "", a.duration_ms ? durText(a.duration_ms) : "", a.label, (a.genres || []).join(", ")].filter(Boolean).map(esc).join(", ")}</p></div></div>
    <div class="tools">${l.length ? `<button class="btn btn--primary" id="dcPlay" title="Das Album als Hörproben">${icon("play")}Reinhören</button><button class="btn" id="dcSave">${icon("plus")}Als Playlist speichern</button>` : ""}${moreBtn(a.links)}</div>
    <div id="dcTr">${l.length ? "" : `<p class="muted">Die Quelle liefert zu diesem Album keine Titelliste.</p>`}</div>
    <p class="note">${discFrom(src)}${src.some(s => s !== "deezer" && s !== "apple") ? " Hörproben sucht der Player beim Abspielen bei Deezer." : ""}</p>`;
  hydrateIcons(page); bindHead(page, a.links);
  if (!l.length) return;
  foundList($("#dcTr"), l, { num: true, cls: "frs--tr", cells: t => `<span class="num">${t.duration_ms ? fmtDur(t.duration_ms) : ""}</span>` });
  $("#dcPlay").onclick = () => Player.playList(l.map(withPreview)); $("#dcSave").onclick = () => saveAllAsPlaylist(l, `${a.artist ? `${a.artist} – ` : ""}${a.title}`);
}

/* ---------- Ähnliche Songs: Song suchen (eigene Sammlung zuerst, dann Kataloge) oder von zuletzt erkannten starten */
Views.similar = async (main, _, p) => {
  const artist = (p?.get("artist") || "").trim(), title = (p?.get("title") || "").trim(), go = t => { location.hash = simHref(t); };
  const head = `<div class="page view-enter"><div class="page-head"><div><h1>Ähnliche Songs</h1><p>Such dir einen Song aus. Die App findet ähnliche und misst, welche sich gut mixen lassen.</p></div></div>`;
  if (!artist || !title) {
    main.innerHTML = `${head}<div class="find"><div class="input-icon">${icon("search")}<input class="input" id="smQ" placeholder="Zu welchem Song? Titel oder Künstler eingeben" aria-label="Song suchen" autocomplete="off"></div></div>
      <div class="hd2"><h2>Oder von hier starten</h2><span class="muted">zuletzt erkannt</span></div><div id="smLast"></div><p class="note">${NOTE_SENT}</p></div>`;
    hydrateIcons(main);
    const row = (t, from) => ({ run: () => go(t), html: `${thumbHtml(t)}<span>${esc(t.title)}<small>${esc((t.artists || []).join(", "))}</small></span><em>${from}</em>` });
    suggest($("#smQ"), async (q, put) => {
      const own = await api(`/api/search?q=${enc(q)}`).catch(() => ({ songs: [], history: [] })), seen = new Set(), uniq = l => l.filter(t => { const k = `${(t.artists || [])[0]}|${t.title}`.toLowerCase(); return !seen.has(k) && seen.add(k); });
      const mine = uniq([...own.songs, ...own.history]).slice(0, 4).map(t => row(t, "Deine Musik")), [a, ...rest] = q.split(/\s+[–-]\s+/), free = rest.length ? [{ run: () => go({ artists: [a.trim()], title: rest.join(" – ").trim() }), html: `${icon("search")}<span>Genau so suchen<small>${esc(a)} – ${esc(rest.join(" – "))}</small></span>` }] : [];
      put([...mine, ...free], "Sucht in den Katalogen …");
      try { const d = await api(`/api/discover/search?kind=track&q=${enc(q)}&quick=1`), web = uniq(d.items).slice(0, 7 - mine.length).map(t => row(t, esc((t.sources || []).map(s => DSRC[s] || s)[0] || ""))); put([...mine, ...web, ...free], mine.length + web.length ? "" : "Kein Song gefunden."); }
      catch (e) { put([...mine, ...free], e.message); }
    }, 350);
    const h = await api("/api/history?limit=80").catch(() => []), seen = new Set(), l = h.filter(t => t.title && (t.artists || [])[0] && !seen.has(`${t.artists[0]}|${t.title}`) && seen.add(`${t.artists[0]}|${t.title}`)).slice(0, 24), box = $("#smLast");
    if (!box) return;
    if (l.length) tileRow(box, l, t => tile({ href: simHref(t), art: coverArt(t.cover, "disc"), name: t.title, sub: esc(t.artists.join(", ")), color: genreColor(t.genre, t.subgenre) }));
    else box.innerHTML = `<p class="muted">Sobald du Songs erkannt hast, stehen hier die letzten zum Antippen.</p>`;
    return $("#smQ").focus();
  }
  main.innerHTML = `${head}<div class="card seedc"><div><small>Ähnlich zu</small><b>${esc(artist)} – ${esc(title)}</b></div><a class="btn btn--sm" href="#/similar">Anderer Song</a><div class="sim-head" id="smMe"></div></div><div id="smOut">${skeletonRows(8)}</div><p class="note">${NOTE_SENT}</p></div>`;
  hydrateIcons(main);
  const out = $("#smOut"), me = $("#smMe");
  try {
    const d = await api("/api/discover", { method: "POST", body: { artist, title } }); if (!out.isConnected) return;
    const g = d.genre ? genreChip(d.genre, d.subgenre) : ""; me.innerHTML = g;
    similarList(out, d.similar, { base: `/api/audiofeat?${featQuery({ artists: [artist], title })}`, sub: d.subgenre, me: f => { me.innerHTML = g + songFacts(f); } });
  } catch (e) { out.innerHTML = `<div class="empty">${icon("info")}<h3>Geht gerade nicht</h3><p>${esc(e.message)}</p></div>`; hydrateIcons(out); }
};

/* ---------- Übertragen */

const SVC_NAMES = { spotify: "Spotify", tidal: "TIDAL", ytmusic: "YouTube Music", youtube: "YouTube", soundcloud: "SoundCloud", deezer: "Deezer", lastfm: "Last.fm", apple: "Apple Music", shazam: "Shazam",
  local: "SH-Tunebridge", link: "Link", url: "Link", datei: "Datei" };
const SVC_NAME = id => String(id).startsWith("friend-") ? (Share.nicks[id] || "Freund") : SVC_NAMES[id] || id;

const Transfer = { job: null };
/* ---------- Dienste einrichten: Schritt-für-Schritt-Assistent (eigene Entwickler-App) und Datei-Import
   Ziel: auch ohne Fachwissen. Jeder Schritt: was öffnen, was anklicken, was kopieren – mit Kopieren-Knöpfen,
   einer kleinen Skizze und typischen Fehlern. Wer keine Entwickler-App will (oder kein Premium hat), nimmt den
   offiziellen Datenexport des Dienstes (DSGVO-Auskunft) und zieht die Datei einfach hinein. */
const REDIRECT = sid => `http://127.0.0.1:8765/api/${sid === "spotify" ? "spotify" : `oauth/${sid}`}/callback`;
const LFM_CB = "http://127.0.0.1:8765/api/lastfm/callback";
const sketch = (url, rows) => `<div class="wz-sketch" aria-hidden="true"><div class="wz-bar"><i></i><i></i><i></i><span>${esc(url)}</span></div>
  <div class="wz-page">${rows.map(r => `<div class="wz-row">${r}</div>`).join("")}</div></div>`;
const hl = t => `<span class="wz-hl">${esc(t)}</span>`, fake = t => `<span class="wz-fake">${esc(t)}</span>`;

const SETUP = {
  spotify: {
    name: "Spotify", needs: "Spotify Premium (für den App-Besitzer, also dich)", time: "ca. 5 Minuten",
    why: "Spotify lässt andere Programme nur über eine eigene, kostenlose „Entwickler-App“ an deine Playlists. Die legst du einmal an – wir zeigen dir jeden Klick.",
    steps: [
      { title: "Bevor es losgeht", html: `Spotify hat die Regeln 2026 verschärft. Damit es klappt, brauchst du:
          <ul class="wz-list"><li><b>Spotify Premium</b> – Spotify lässt Entwickler-Apps nur noch für Premium-Konten zu.</li>
          <li>Dein <b>normales Spotify-Konto</b> (Benutzername/Passwort) – kein neues Konto nötig.</li>
          <li>Pro Konto erlaubt Spotify <b>nur eine</b> Entwickler-App. Hast du schon eine, nimm die (Schritt 4 zeigt, was rein muss).</li></ul>
          Angeklickt wird im Browser, hier steht immer der nächste Schritt. Kein Premium? Dann nimm unten „Lieber Datei laden“, das geht immer.`,
        gate: ["Ich habe Spotify Premium"] },
      { title: "Spotify für Entwickler öffnen", link: ["https://developer.spotify.com/dashboard", "Spotify-Dashboard öffnen"],
        html: `Klicke oben auf den Knopf. Es öffnet sich die Spotify-Seite für Entwickler.
          <ol class="wz-list"><li>Mit deinem <b>normalen Spotify-Konto</b> anmelden.</li>
          <li>Beim ersten Mal: Nutzungsbedingungen <b>„Accept the terms“</b> anhaken und bestätigen.</li>
          <li>Kommt eine Bestätigungs-Mail von Spotify: den Link darin anklicken, dann die Seite neu laden.</li></ol>`,
        sketch: sketch("developer.spotify.com/dashboard", [`<b>Dashboard</b>`, `${fake("Deine Apps")} ${hl("Create app")}`]),
        gate: ["Ich sehe das Dashboard mit dem Knopf „Create app“"] },
      { title: "Neue App anlegen", html: "Klicke auf <b>„Create app“</b>. Es öffnet sich ein Formular. Trage Name und Beschreibung ein (Kopieren-Knopf, dann im Formular einfügen):",
        copy: [["App name", "SH-Tunebridge"], ["App description", "Meine Playlists in SH-Tunebridge"]],
        after: "Noch <b>nicht</b> speichern – im selben Formular geht es weiter.",
        sketch: sketch("developer.spotify.com/create", [`App name ${fake("SH-Tunebridge")}`, `App description ${fake("Meine Playlists …")}`]) },
      { title: "Die wichtigste Zeile: Redirect URI", html: `Im selben Formular gibt es das Feld <b>„Redirect URIs“</b>. Genau diese Adresse kopieren und dort einfügen –
          <b>dann rechts daneben auf „Add“ klicken</b>. Erst dann steht sie <b>darunter als Eintrag in der Liste</b>.`,
        copy: [["Redirect URI", REDIRECT("spotify")]],
        after: `<div class="notice">${icon("info")}<div>Genau so – nicht <code>localhost</code>, nicht <code>https</code>, kein <code>/</code> am Ende. Fehlt sie oder ist ein Zeichen anders, zeigt Spotify später <b>„redirect_uri: Not matching configuration“</b>.</div></div>`,
        sketch: sketch("developer.spotify.com/create", [`Redirect URIs ${fake("http://127.0.0.1:8765/…")} ${hl("Add")}`, `${hl("✓ http://127.0.0.1:8765/api/spotify/callback")} ← steht jetzt in der Liste`]),
        gate: ["Ich habe auf „Add“ geklickt und die Adresse steht unter dem Feld in der Liste"] },
      { title: "Web API ankreuzen und speichern", html: `Weiter unten im Formular:
          <ol class="wz-list"><li>Bei „Which API/SDKs are you planning to use?“ <b>„Web API“</b> anhaken.</li>
          <li>Den Bedingungen zustimmen.</li><li>Ganz unten auf <b>„Save“</b> klicken.</li></ol>`,
        sketch: sketch("developer.spotify.com/create", [`☑ ${hl("Web API")}`, `☑ ${fake("I understand and agree …")}`, `${hl("Save")}`]),
        gate: ["Gespeichert – ich sehe jetzt die Seite meiner neuen App"] },
      { title: "Client ID kopieren", html: "Auf der Seite deiner App oben rechts auf <b>„Settings“</b> klicken. Ganz oben steht die <b>Client ID</b> – kopieren und hier einfügen.<br><span class=\"muted\">Nicht „View client secret“ – das Secret brauchen wir nicht.</span>",
        sketch: sketch("developer.spotify.com/dashboard/…/settings", [`Basic Information`, `Client ID ${hl("a1b2c3…  (kopieren)")}`, `${fake("View client secret")} ← nicht nötig`]),
        fields: [{ id: "SPOTIFY_CLIENT_ID", label: "Client ID", ph: "32 Zeichen, z. B. 1a2b3c4d…", re: /^[0-9a-f]{32}$/i,
          err: "Eine Client ID besteht aus genau 32 Zeichen (Ziffern und a–f). Bitte nur die ID kopieren, ohne Leerzeichen." }] },
      { title: "Letzte Kontrolle", html: `Auf derselben „Settings“-Seite steht weiter unten <b>„Redirect URIs“</b>. Dort muss genau das stehen:`,
        copy: [["Redirect URI", REDIRECT("spotify")]],
        after: "Steht dort nichts oder etwas anderes: oben auf <b>„Edit“</b>, Adresse einfügen, <b>„Add“</b>, ganz unten <b>„Save“</b>. Danach hier auf „Speichern und verbinden“. Es öffnet sich die Spotify-Anmeldung.",
        gate: ["Unter „Redirect URIs“ steht genau diese Adresse"] },
    ],
    trouble: [
      ["„redirect_uri: Not matching configuration“", `Die Redirect-URI in deiner Spotify-App stimmt nicht genau. Bei der App › Settings › Edit › Redirect URIs genau diese Adresse eintragen, „Add“ und unten „Save“ klicken:<div class="wz-copyline"><code>${REDIRECT("spotify")}</code><button class="btn btn--sm btn--ghost" data-copy="${REDIRECT("spotify")}">Kopieren</button></div>Typische Fehler: <code>localhost</code> statt <code>127.0.0.1</code>, <code>https</code>, ein <code>/</code> am Ende, „Save“ vergessen. Nach dem Speichern kann es 1–2 Minuten dauern.`],
      ["„INVALID_CLIENT: Invalid client“", "Die Client ID ist falsch (oder es wurde das Secret eingefügt). „Einrichtung ändern“ wählen und die Client ID neu kopieren."],
      ["Hinweis zu Premium oder „user not registered“", "Spotify verlangt seit 2026 Premium für den Besitzer der Entwickler-App. Andere Konten musst du in deiner App unter „User Management“ eintragen (höchstens 5). Ohne Premium: „Lieber Datei laden“ nehmen."],
      ["Es passiert gar nichts", "Hat sich der Browser geöffnet? Sonst auf „Browser nicht aufgegangen?“ klicken. Läuft SH-Tunebridge? Die Anmeldung kommt an diese App zurück."],
    ],
  },
  youtube: {
    name: "YouTube", needs: "ein Google-Konto", time: "ca. 10 Minuten",
    why: "Google lässt andere Programme nur über ein eigenes, kostenloses „Google-Cloud-Projekt“ an deine YouTube-Playlists. Es wird nur gelesen.",
    steps: [
      { title: "Projekt anlegen", link: ["https://console.cloud.google.com/projectcreate", "Google Cloud öffnen"],
        html: "Mit deinem Google-Konto anmelden. Beim ersten Mal Land wählen und den Bedingungen zustimmen. Projektname eintragen und <b>„Erstellen“</b>. Kostet nichts – es wird keine Zahlungsart gebraucht.",
        copy: [["Projektname", "SH-Tunebridge"]],
        sketch: sketch("console.cloud.google.com/projectcreate", [`Neues Projekt`, `Projektname ${fake("SH-Tunebridge")}`, hl("Erstellen")]) },
      { title: "YouTube-Schnittstelle einschalten", link: ["https://console.cloud.google.com/apis/library/youtube.googleapis.com", "YouTube Data API öffnen"],
        html: "Oben muss dein neues Projekt „SH-Tunebridge“ ausgewählt sein. Dann auf <b>„Aktivieren“</b> klicken.",
        sketch: sketch("console.cloud.google.com/apis/library/youtube…", [`YouTube Data API v3`, hl("Aktivieren")]) },
      { title: "Anmeldeseite einrichten", link: ["https://console.cloud.google.com/auth/overview", "Google Auth Platform öffnen"],
        html: "Auf <b>„Jetzt starten“</b>. App-Name eintragen, als Support-E-Mail deine Adresse wählen › Weiter. Zielgruppe <b>„Extern“</b> › Weiter. Kontakt-E-Mail: deine Adresse › Weiter. Zustimmen › <b>„Erstellen“</b>.",
        copy: [["App-Name", "SH-Tunebridge"]],
        sketch: sketch("console.cloud.google.com/auth/overview", [`App-Name ${fake("SH-Tunebridge")}`, `Zielgruppe ${hl("Extern")}`, hl("Erstellen")]) },
      { title: "Dich als Testnutzer eintragen", link: ["https://console.cloud.google.com/auth/audience", "Zielgruppe öffnen"],
        html: "Unter <b>„Testnutzer“</b> auf <b>„+ Add users“</b> und deine eigene Gmail-Adresse eintragen › Speichern. Ohne diesen Schritt sagt Google später „Zugriff blockiert“.",
        sketch: sketch("console.cloud.google.com/auth/audience", [`Testnutzer`, `${hl("+ Add users")} ${fake("du@gmail.com")}`]) },
      { title: "Zugangsdaten erstellen", link: ["https://console.cloud.google.com/auth/clients/create", "Client erstellen"],
        html: "Anwendungstyp <b>„Desktop-App“</b> wählen (wichtig!), Name eintragen › <b>„Erstellen“</b>. Google zeigt dann <b>Client-ID</b> und <b>Clientschlüssel</b> – beide kopieren und hier einfügen.",
        copy: [["Name", "SH-Tunebridge"]],
        sketch: sketch("console.cloud.google.com/auth/clients/create", [`Anwendungstyp ${hl("Desktop-App")}`, `Client-ID ${fake("123…apps.googleusercontent.com")}`, `Clientschlüssel ${fake("GOCSPX-…")}`]),
        fields: [{ id: "YOUTUBE_OAUTH_CLIENT_ID", label: "Client-ID", ph: "…apps.googleusercontent.com", re: /^[\w.-]+\.apps\.googleusercontent\.com$/,
                   err: "Die Client-ID endet auf „.apps.googleusercontent.com“." },
                 { id: "YOUTUBE_OAUTH_CLIENT_SECRET", label: "Clientschlüssel", ph: "GOCSPX-…", secret: true, re: /^\S{10,}$/, err: "Bitte auch den Clientschlüssel einfügen." }] },
    ],
    trouble: [
      ["„Zugriff blockiert“ / „access_denied“", "Du bist nicht als Testnutzer eingetragen (Schritt 4). Danach erneut verbinden."],
      ["„Google hat diese App nicht überprüft“", "Das ist bei eigenen Projekten normal: auf „Weiter“ klicken. Es ist deine eigene App."],
      ["„redirect_uri_mismatch“", "Der Client ist keine „Desktop-App“. Lege in Schritt 5 einen neuen Client als Desktop-App an und trage die neuen Daten ein."],
      ["„YouTube Data API … has not been used“", "Die Schnittstelle ist nicht eingeschaltet (Schritt 2) – oder oben war ein anderes Projekt ausgewählt."],
      ["Nach 7 Tagen abgemeldet", "Google beendet Logins von Test-Apps nach 7 Tagen. Dann unter Konten einfach neu anmelden."],
    ],
  },
  soundcloud: {
    name: "SoundCloud", needs: "SoundCloud Artist Pro", time: "ca. 5 Minuten",
    why: "SoundCloud gibt Zugriff nur über eine eigene SoundCloud-App. Neue Apps können nur Konten mit Artist Pro anlegen. Einen Datenexport zum Hochladen bietet SoundCloud leider nicht an.",
    steps: [
      { title: "Bevor es losgeht", html: `SoundCloud erlaubt eigene Apps nur mit <b>Artist Pro</b> (kostenpflichtiges SoundCloud-Abo für Künstler).
          Ohne Artist Pro fehlt auf der Apps-Seite der Knopf zum Anlegen – dann geht SoundCloud leider nicht.`,
        gate: ["Mein SoundCloud-Konto hat Artist Pro"] },
      { title: "App anlegen", link: ["https://soundcloud.com/you/apps", "SoundCloud-Apps öffnen"],
        html: `<ol class="wz-list"><li>Mit deinem SoundCloud-Konto anmelden.</li><li>Neue App anlegen (<b>„Register a new application“</b>).</li>
          <li>Name eintragen und bei <b>Redirect URI</b> genau diese Adresse einfügen – <b>mit</b> <code>http://</code> vorne, nicht <code>localhost</code>, kein <code>/</code> am Ende.</li>
          <li><b>Achtung:</b> Das Feld <b>„Website deiner App“</b> ist ein anderes Feld – dort gehört die Adresse <b>nicht</b> hin (leer lassen oder eine beliebige Website).</li>
          <li>Speichern.</li></ol>`,
        copy: [["Name", "SH-Tunebridge"], ["Redirect URI", REDIRECT("soundcloud")]],
        sketch: sketch("soundcloud.com/you/apps", [`Register a new application`, `Redirect URI ${fake("http://127.0.0.1:8765/…")}`, hl("Save")]),
        gate: ["Die App ist gespeichert und die Redirect URI steht genau so drin"] },
      { title: "Zugangsdaten kopieren", html: "In deiner App stehen <b>Client ID</b> und <b>Client Secret</b>. Beide einzeln kopieren und hier einfügen – nicht vertauschen. Beim Speichern prüft SH-Tunebridge sie direkt bei SoundCloud.",
        fields: [{ id: "SOUNDCLOUD_CLIENT_ID", label: "Client ID", ph: "Client ID", re: /^[A-Za-z0-9_-]{16,64}$/, err: "Das sieht nicht nach einer Client ID aus." },
                 { id: "SOUNDCLOUD_CLIENT_SECRET", label: "Client Secret", ph: "Client Secret", secret: true, re: /^\S{8,}$/, err: "Bitte auch das Client Secret einfügen." }] },
    ],
    trouble: [
      ["Die SoundCloud-Seite bleibt weiß", `SoundCloud zeigt bei falschen App-Angaben keine Fehlermeldung, nur eine weiße Seite. Fast immer stimmt die <b>Redirect URI</b> in deiner SoundCloud-App nicht genau (häufig landet sie versehentlich im Feld „Website deiner App“ oder ohne <code>http://</code>). Ins Feld <b>Redirect URI</b> genau diese Adresse eintragen und speichern:<div class="wz-copyline"><code>${REDIRECT("soundcloud")}</code><button class="btn btn--sm btn--ghost" data-copy="${REDIRECT("soundcloud")}">Kopieren</button></div>Danach die weiße Seite schließen und hier „Einrichtung ändern“ wählen. Hilft das nicht: Werbeblocker/Tracking-Schutz für soundcloud.com kurz ausschalten (die Anmeldeseite braucht deren Skripte).`],
      ["„invalid_client“", "Client ID oder Secret falsch. „Einrichtung ändern“ wählen und beide neu kopieren."],
    ],
  },
  lastfm: {
    name: "Last.fm", needs: "ein kostenloses Last.fm-Konto", time: "ca. 3 Minuten", login: true,
    why: "Last.fm liefert Genre-Angaben und deine Loved Tracks. Dafür legst du einmal ein kostenloses API-Konto an – danach meldest du dich ganz normal mit Last.fm an.",
    steps: [
      { title: "Bei Last.fm anmelden", link: ["https://www.last.fm/login", "Last.fm öffnen"],
        html: `Im Browser bei Last.fm anmelden. Noch kein Konto? Dort über <b>„Registrieren“</b> kostenlos eins anlegen.
          <p class="muted">Tipp: Verbinde Last.fm in Spotify/YouTube Music mit „Scrobbeln“ – dann landet auch dort Gehörtes bei Last.fm.</p>`,
        gate: ["Ich bin im Browser bei Last.fm angemeldet"] },
      { title: "API-Konto anlegen", link: ["https://www.last.fm/api/account/create", "API-Konto anlegen"],
        html: `<ol class="wz-list"><li>Bei <b>„Contact email“</b> deine E-Mail-Adresse eintragen, die Felder unten <b>einzeln kopieren</b> und einfügen.</li>
          <li>Bei <b>„Callback URL“</b> genau diese Adresse eintragen.</li><li>„Application homepage“ darf leer bleiben.</li>
          <li>Auf <b>„Submit“</b> klicken.</li></ol>`,
        copy: [["Application name", "SH-Tunebridge"], ["Application description", "Genres und Loved Tracks für SH-Tunebridge"], ["Callback URL", LFM_CB]],
        sketch: sketch("last.fm/api/account/create", [`Application name ${fake("SH-Tunebridge")}`, `Callback URL ${fake("http://127.0.0.1:8765/…")}`, hl("Submit")]),
        gate: ["Ich habe auf „Submit“ geklickt und sehe jetzt „API key“ und „Shared secret“"] },
      { title: "Beide Schlüssel kopieren", html: `Last.fm zeigt jetzt zwei Zeilen. <b>Beide</b> einzeln kopieren – nicht vertauschen:
          <ul class="wz-list"><li><b>API key</b> → erstes Feld</li><li><b>Shared secret</b> → zweites Feld</li></ul>
          <p class="muted">Diese Seite findest du später wieder unter last.fm/api/accounts. Die Schlüssel bleiben nur auf diesem Rechner.</p>`,
        sketch: sketch("last.fm/api/account/create", [`API key ${hl("0123abcd…")}`, `Shared secret ${hl("4567ef01…")}`]),
        fields: [{ id: "LASTFM_API_KEY", label: "API key", ph: "32 Zeichen", re: /^[0-9a-f]{32}$/i, err: "Der API key besteht aus 32 Zeichen (Ziffern und a–f)." },
                 { id: "LASTFM_SHARED_SECRET", label: "Shared secret", ph: "32 Zeichen", secret: true, re: /^[0-9a-f]{32}$/i, err: "Das Shared secret besteht aus 32 Zeichen (Ziffern und a–f)." }] },
    ],
    trouble: [
      ["Last.fm meldet einen Fehler mit Token oder Signatur", "Fast immer ist das <b>Shared secret</b> falsch kopiert oder mit dem API key vertauscht. Unter <a href=\"https://www.last.fm/api/accounts\" target=\"_blank\" rel=\"noopener\">last.fm/api/accounts</a> nachsehen und „Einrichtung ändern“ wählen."],
      ["Nach dem Erlauben passiert nichts", `Prüfe, ob SH-Tunebridge noch läuft. Die Adresse im Browser muss mit <code>${LFM_CB}</code> beginnen.`],
    ],
  },
  deezer: {
    name: "Deezer", needs: "ein Deezer-Konto (auch kostenlos)", time: "ca. 2 Minuten", profile: true,
    why: "Ein richtiger Deezer-Login ist leider nicht möglich: Deezer nimmt seit 2026 keine neuen Entwickler-Apps mehr an. SH-Tunebridge liest deshalb dein <b>öffentliches</b> Deezer-Profil – Lieblingssongs und öffentliche Playlists, ohne Passwort.",
    steps: [
      { title: "Profil öffentlich machen", link: ["https://www.deezer.com/account/settings", "Deezer-Einstellungen öffnen"],
        html: `<ol class="wz-list"><li>Bei Deezer anmelden.</li>
          <li>In den Einstellungen den Bereich zur <b>Privatsphäre</b> öffnen und <b>„Privates Profil“ ausschalten</b> (die Bezeichnung kann je nach Deezer-Version leicht abweichen).</li>
          <li>Playlists, die SH-Tunebridge sehen soll, müssen <b>öffentlich</b> sein (in der Playlist: „Öffentlich“ bzw. Schloss-Symbol aus).</li></ol>
          <p class="muted">Öffentlich heißt: Auch andere könnten dein Profil ansehen. Willst du das nicht, nutze stattdessen „Link oder Datei“ für einzelne Playlists.</p>`,
        gate: ["Mein Deezer-Profil ist nicht mehr privat"] },
      { title: "Profil-Link kopieren", link: ["https://www.deezer.com/", "deezer.com öffnen"],
        html: `<ol class="wz-list"><li>Auf deezer.com oben auf dein <b>Profilbild</b> klicken › <b>„Mein Profil“</b> (oder links „Favoriten“).</li>
          <li>Die Adresse oben in der Adresszeile kopieren – sie enthält <code>/profile/</code> und eine Zahl.</li>
          <li>In der Deezer-App: Profil › Teilen › „Link kopieren“ geht auch.</li></ol>`,
        sketch: sketch("deezer.com/de/profile/123456789", [`${hl("deezer.com/de/profile/123456789")} ← diese Adresse kopieren`]),
        fields: [{ id: "DEEZER_PROFILE", label: "Profil-Link", ph: "https://www.deezer.com/de/profile/123456789", re: /(profile|user)\/\d+|^\d{3,}$|deezer\.page\.link|link\.deezer\.com/, err: "Der Link muss /profile/ und eine Zahl enthalten." }] },
    ],
    trouble: [],
  },
};

const IMPORT = {
  spotify: {
    name: "Spotify", wait: "meist 1–5 Tage", accept: ".zip,.json",
    why: "Spotify muss dir eine Kopie deiner Daten geben (DSGVO). Darin stecken alle eigenen Playlists und Lieblingssongs. Kein Premium, keine Entwickler-App.",
    steps: [
      { title: "Daten anfordern", link: ["https://www.spotify.com/de/account/privacy/", "Spotify-Datenschutzseite öffnen"],
        html: "Anmelden und nach unten zu <b>„Daten herunterladen“</b>. Nur <b>„Kontodaten“</b> anhaken – das reicht (der erweiterte Streamingverlauf ist nicht nötig). Auf <b>„Daten anfordern“</b> klicken.",
        sketch: sketch("spotify.com/account/privacy", [`Daten herunterladen`, `☑ ${hl("Kontodaten")}`, `☐ ${fake("Erweiterter Streamingverlauf")}`, hl("Daten anfordern")]) },
      { title: "E-Mail bestätigen", html: "Spotify schickt sofort eine E-Mail. Darin auf den <b>Bestätigungs-Link</b> klicken – sonst wird nichts vorbereitet." },
      { title: "Warten und Datei hineinziehen", html: "Wenn die Daten fertig sind (meist nach 1–5 Tagen), kommt eine zweite E-Mail. Die Datei <b>my_spotify_data.zip</b> herunterladen und unten hineinziehen. Entpacken ist nicht nötig.", drop: true },
    ],
  },
  youtube: {
    name: "YouTube / YouTube Music", wait: "meist Minuten bis Stunden", accept: ".zip,.csv",
    why: "Google Takeout gibt dir deine YouTube-Playlists und die YouTube-Music-Bibliothek als Datei. Kein Google-Cloud-Projekt nötig.",
    steps: [
      { title: "Takeout öffnen und nur YouTube wählen", link: ["https://takeout.google.com/", "Google Takeout öffnen"],
        html: "Oben auf <b>„Auswahl aufheben“</b>, dann nach unten scrollen und nur <b>„YouTube und YouTube Music“</b> anhaken.",
        sketch: sketch("takeout.google.com", [hl("Auswahl aufheben"), `☐ ${fake("Chrome")}  ☐ ${fake("Drive")} …`, `☑ ${hl("YouTube und YouTube Music")}`]) },
      { title: "Nur Playlists und Musik", html: "Bei YouTube auf <b>„Alle YouTube-Daten einbezogen“</b> klicken › <b>„Auswahl aufheben“</b> › nur <b>„Musikbibliothek“</b> und <b>„Playlists“</b> anhaken › OK.<br><span class=\"muted\">Wichtig: „Videos“ nicht auswählen – sonst wird die Datei riesig.</span>",
        sketch: sketch("takeout.google.com", [`☑ ${hl("Musikbibliothek")}`, `☑ ${hl("Playlists")}`, `☐ ${fake("Videos")} ← nicht auswählen`]) },
      { title: "Export erstellen", html: "Ganz unten <b>„Nächster Schritt“</b> › „Einmal exportieren“, Dateityp <b>.zip</b> › <b>„Export erstellen“</b>." },
      { title: "Datei hineinziehen", html: "Wenn Google die E-Mail schickt, die ZIP-Datei herunterladen und unten hineinziehen. Für Playlists liefert Google nur Video-Nummern – die Titel fragt SH-Tunebridge dann einzeln bei YouTube ab (offizielles oEmbed, ohne Konto). Das kann bei großen Listen ein paar Minuten dauern.", drop: true },
    ],
  },
  apple: {
    name: "Apple Music", wait: "sofort", accept: ".xml,.txt,.csv,.m3u,.m3u8,.zip",
    why: "Die Musik-App kann deine ganze Mediathek als Datei speichern – mit allen Playlists.",
    steps: [
      { title: "Mediathek exportieren", html: "<b>Mac:</b> Musik-App › Menü <b>„Ablage“</b> › <b>„Mediathek“</b> › <b>„Mediathek exportieren …“</b> › speichern.<br><b>Windows:</b> iTunes › <b>„Datei“</b> › <b>„Mediathek“</b> › <b>„Mediathek exportieren …“</b>.<br><span class=\"muted\">Nur eine Playlist? Rechtsklick auf die Playlist › „Playlist exportieren …“ geht auch.</span>",
        sketch: sketch("Musik › Ablage", [`Ablage › ${hl("Mediathek")} › ${hl("Mediathek exportieren …")}`]) },
      { title: "Datei hineinziehen", html: "Die gespeicherte <b>.xml</b>-Datei unten hineinziehen.", drop: true },
    ],
  },
  shazam: {
    name: "Shazam", wait: "einige Tage", accept: ".csv",
    why: "Shazam lässt fremde Apps nicht ins Konto – eine Anmeldung hier wäre nur über Umwege möglich, die wir bewusst nicht gehen. Die frühere Seite „Meine Bibliothek“ mit CSV-Download hat Shazam abgeschaltet. Am einfachsten: <b>die Android-App von SH-Tunebridge</b> erkennt ab jetzt selbst und gleicht mit diesem PC ab (Einstellungen › Handy und Discord). Ältere CSV-Dateien lassen sich hier weiter laden.",
    steps: [
      { title: "Kopie deiner Daten bei Shazam anfordern", link: ["https://www.shazam.com/privacy", "shazam.com › Datenschutz öffnen"],
        html: "Nach Art. 15/20 DSGVO steht dir eine Kopie deiner Shazams zu. Auf der Datenschutz-Seite von Shazam die Datenauskunft anfordern – mit dem Konto, mit dem die Shazam-App verknüpft ist (Apple-ID oder Google-Konto). Die Antwort dauert meist einige Tage, das Format bestimmt Shazam.<br><span class=\"muted\">Kommt die Datei als CSV, lässt sie sich unten direkt laden. Hast du noch eine alte <b>shazamlibrary.csv</b>, geht die auch.</span>" },
      { title: "Datei hineinziehen", html: "Die CSV-Datei (z. B. <b>shazamlibrary.csv</b>) unten hineinziehen. Daraus wird die Playlist <b>„Meine Shazams“</b> (neueste zuerst, ohne Doppelte) und – wenn deine Scans über mehrere Jahre gehen – je Jahr eine weitere. Danach kannst du sie sortieren, in eigene Playlists übernehmen oder zu Spotify &amp; Co. übertragen. Eine neuere Datei kannst du jederzeit laden.", drop: true },
    ],
  },
};

/* ---------- Konto verbinden: Einrichtung und Anmeldung sind eigene Seiten unter Dienste › Konten.
   Danach geht es dorthin zurück, wo „Verbinden“ geklickt wurde. Die Eingaben bleiben, solange die App läuft. */
const Wz = { sid: "", way: "", i: 0, v: {}, back: "" };
const setupHref = (sid, way = "") => `#/services?einrichten=${sid}${way ? `&weg=${way}` : ""}`;
const goReplace = h => { history.replaceState(history.state, "", h); route(); };       // „Zurück“ führt nicht wieder in die Einrichtung
const setupCrumb = () => crumb(Wz.back || "#/services", Wz.back ? "Zurück" : "Konten");
const svcChanged = () => { SideSvc.loaded = false; SideSvc.pls = {}; };
function connectService(sid, way = "") {
  Wz.back = /^#\/services(\?(einrichten|anmelden)|$)/.test(location.hash) ? "" : location.hash;
  if (way || SETUP[sid]?.profile || (IMPORT[sid] && !SETUP[sid])) location.hash = setupHref(sid, way);
  else Login.start(sid);                      // noch nicht eingerichtet? Dann führt start() zur Einrichtung
}
function leaveSetup() { const h = Wz.back || "#/services"; Object.assign(Wz, { sid: "", v: {}, back: "" }); goReplace(h); }

/* Anmeldung: läuft im Browser, die App wartet. Die Seite darf man dabei verlassen */
const Login = {
  sid: "", write: false, st: null, state: "", err: "", run: 0,
  url() { return this.sid === "lastfm" ? "/api/lastfm/login" : `/api/platforms/${this.sid}/login`; },
  name() { return svcShort(SVC_NAME(this.sid)); },
  here() { return location.hash === `#/services?anmelden=${this.sid}`; },
  show() {
    const h = `#/services?anmelden=${this.sid}`;
    if (this.here()) route(); else if (location.hash.startsWith("#/services?einrichten=")) goReplace(h); else location.hash = h;
  },
  async start(sid, write = false) {
    const run = ++this.run;
    if (!/^#\/services/.test(location.hash)) Wz.back = location.hash;
    Object.assign(this, { sid, write, st: null, state: "start", err: "" });
    try {
      const st = await api(this.url() + (write ? "?write=1" : ""), { method: "POST" }); if (run !== this.run) return;
      Object.assign(this, { st, state: "waiting" });
    } catch (e) {
      if (run !== this.run) return;
      this.state = "failed"; this.err = e.message;
      if (SETUP[sid] && /^Bitte zuerst|^Für die Anmeldung fehlen/.test(e.message)) { this.state = ""; location.hash = setupHref(sid, SideSvc.list.find(x => x.id === sid)?.import ? "connect" : ""); return; }
    }
    this.show();
    while (run === this.run && this.state === "waiting") {
      await sleep(1500); if (run !== this.run) return;
      const s = await api(this.url()).catch(() => ({})); if (run !== this.run) return;
      if (s.state === "connected") {
        const here = this.here(); this.state = ""; svcChanged(); refreshMeta();
        toast(`${this.name()} ${write ? "darf jetzt Playlists anlegen" : "ist verbunden"}`);
        return here ? leaveSetup() : null;
      }
      if (s.state === "failed" || s.state === "expired") {
        this.state = s.state; this.err = s.error || "";
        if (this.here()) route(); else toast(`Anmeldung bei ${this.name()} hat nicht geklappt`, "err");
      }
    }
  },
  cancel() { this.run++; this.state = ""; api(`/api/platforms/${this.sid}/login/cancel`, { method: "POST" }).catch(() => null); },
  page(main) {
    const n = esc(this.name()), wait = this.state === "waiting", code = this.st?.code;
    if (!this.state || this.state === "start") return leaveSetup();
    main.innerHTML = `<div class="page view-enter">${setupCrumb()}<div class="page-head"><h1>${this.write ? `${n} das Anlegen erlauben` : `Mit ${n} anmelden`}</h1></div><div class="wz wz--one">
      ${wait ? `<p class="wz-text">Im Browser hat sich die Anmeldeseite geöffnet. ${code ? "Melde dich dort an und bestätige diesen Code:" : "Melde dich dort an und erlaube den Zugriff. Danach geht es hier von selbst weiter."}</p>
          ${code ? `<div class="login-code">${esc(code)}</div>` : ""}<div class="login-wait"><span class="upd-dot spin"></span><span>Warte auf deine Bestätigung …</span></div>`
        : `<div class="notice">${icon("info")}<div><b>${this.state === "expired" ? "Die Zeit für die Anmeldung ist abgelaufen" : "Das hat nicht geklappt"}</b>${this.err ? `<br>${esc(this.err)}` : ""}</div></div>`}
      <div class="btn-row wzf">${wait ? `<a class="btn" href="${esc(this.st.url)}" target="_blank" rel="noopener">${icon("external")}Browser nicht aufgegangen?</a><button class="btn btn--ghost" data-x>Abbrechen</button>`
        : `<button class="btn btn--primary" data-again>Nochmal versuchen</button>${SETUP[this.sid] ? `<a class="btn" href="${setupHref(this.sid, "connect")}">Einrichtung ändern</a>` : ""}`}
        ${IMPORT[this.sid] && !this.write ? `<a class="btn btn--ghost" href="${setupHref(this.sid, "import")}">Lieber Datei laden</a>` : ""}</div>
      ${troubleHtml(this.sid)}</div></div>`;
    hydrateIcons(main); bindCopy(main);
    const x = $("[data-x]", main), again = $("[data-again]", main);
    if (x) x.onclick = () => { this.cancel(); leaveSetup(); };
    if (again) again.onclick = () => this.start(this.sid, this.write);
  },
};
const bindCopy = root => $$("[data-copy]", root).forEach(b => b.onclick = async () => { const ok = await Clip.write(b.dataset.copy); b.classList.toggle("ok", ok); toast(ok ? "Kopiert" : "Kopieren nicht möglich", ok ? "ok" : "err"); });
const troubleHtml = sid => { const t = SETUP[sid]?.trouble || [];
  return t.length ? `<details class="sec"><summary><span><b>Es klappt nicht?</b><small>${nOf(t.length, "häufiger Fehler und seine", "häufige Fehler und ihre")} Lösung</small></span>${icon("chevron")}</summary>
    <div class="trb">${t.map(([q, a]) => `<div><b>${esc(q)}</b>${a}</div>`).join("")}</div></details>` : ""; };

/* Einrichtung Schritt für Schritt: links die Schritte, rechts was zu tun ist */
function setupPage(main, sid, want) {
  const S = SETUP[sid], I = IMPORT[sid], n = esc(svcShort(SVC_NAME(sid)));
  if (!S && !I) return leaveSetup();
  const way = want === "import" && I ? want : want === "connect" && S ? want : S && I ? "" : S ? "connect" : "import";
  if (!way) {
    const card = (w, t, tags, why) => `<a href="${setupHref(sid, w)}"><b>${t}</b><span class="tags">${tags.map(x => `<em>${esc(x)}</em>`).join("")}</span><span>${why}</span></a>`;
    main.innerHTML = `<div class="page view-enter">${setupCrumb()}<div class="page-head"><div><h1>${n} verbinden</h1><p>Es gibt zwei Wege. Du kannst später jederzeit wechseln.</p></div></div>
      <div class="pick pick--way">${card("connect", "Direkt verbinden", ["Immer aktuell", S.time, `Braucht ${S.needs.replace(/ \(.*\)/, "")}`], S.why)}
        ${card("import", "Datei laden", ["Einfach", "Keine Einrichtung", `Wartezeit ${I.wait}`], `${I.why} Aktualisiert sich nicht von selbst.`)}</div></div>`;
    return hydrateIcons(main);
  }
  if (Wz.sid !== sid || Wz.way !== way) Object.assign(Wz, { sid, way, i: 0, v: Wz.sid === sid ? Wz.v : {} });
  const C = way === "connect" ? S : I, N = C.steps.length, gate = k => `${way}${Wz.i}_${k}`;
  const go = i => { Wz.i = i; draw(); $("#main").scrollTop = 0; $(".wz-title", main).focus(); };
  const finish = async () => {
    if (S.profile) await api(`/api/services/${sid}/profile`, { method: "POST", body: { value: Wz.v.DEEZER_PROFILE } });
    else for (const f of C.steps.flatMap(s => s.fields || [])) if (Wz.v[f.id]) await api("/api/settings", { method: "POST", body: { key: f.id, value: Wz.v[f.id] } });
    if (!S.profile) { Object.assign(Wz, { sid: "", v: {} }); refreshMeta(); return Login.start(sid); }
    svcChanged(); toast(`${svcShort(SVC_NAME(sid))} ist verbunden`); leaveSetup();
  };
  const next = async b => {
    const s = C.steps[Wz.i]; let bad = null;
    for (const f of s.fields || []) {
      const v = Wz.v[f.id] || "", ok = f.re.test(v), inp = $(`[data-f="${f.id}"]`, main), e = inp.nextElementSibling;
      e.textContent = ok ? "" : v ? f.err : "Bitte ausfüllen"; e.classList.toggle("hidden", ok); inp.setAttribute("aria-invalid", String(!ok)); if (!ok) bad ||= inp;
    }
    if (bad) return bad.focus();
    if ((s.gate || []).some((_, k) => !Wz.v[gate(k)])) { $(".wz-gate", main).classList.add("wz-gate--warn"); return toast("Bitte erst abhaken. Genau hier hakt es sonst später", "err"); }
    if (Wz.i < N - 1) return go(Wz.i + 1);
    b.disabled = true;
    try { await finish(); } catch (e) { toast(e.message, "err"); b.disabled = false; }
  };
  const draw = () => {
    const i = Wz.i, s = C.steps[i], last = i === N - 1;
    main.innerHTML = `<div class="page">${setupCrumb()}
      <div class="page-head"><div><h1>${n}: ${way === "connect" ? "einmal einrichten" : "Datei laden"}</h1>${i ? "" : `<p>${C.why} ${way === "connect" ? "Alle Angaben bleiben auf diesem PC." : "Gelesen werden nur Playlist-Namen, Titel, Künstler und Album. Die Datei selbst wird nicht gespeichert."}</p>`}</div></div>
      <div class="wzg"><ol class="wzs">${C.steps.map((x, k) => `<li class="${k < i ? "ok" : k === i ? "on" : ""}" ${k === i ? 'aria-current="step"' : ""}><span>${k < i ? icon("check") : k + 1}</span>${k < i ? `<button type="button" data-go="${k}">${esc(x.title)}</button>` : `<div>${esc(x.title)}</div>`}</li>`).join("")}</ol>
      <div class="wz"><h2 class="wz-title" tabindex="-1">${esc(s.title)}</h2>
        ${s.link ? `<a class="btn btn--primary wz-link" href="${esc(s.link[0])}" target="_blank" rel="noopener">${icon("external")}${esc(s.link[1])}</a>` : ""}<div class="wz-text">${s.html}</div>
        ${s.copy ? `<div class="wz-copies">${s.copy.map(([l, v]) => `<div class="wz-copyline"><span>${esc(l)}</span><code>${esc(v)}</code><button class="btn btn--sm btn--ghost" data-copy="${esc(v)}">${icon("copy")}Kopieren</button></div>`).join("")}</div>` : ""}
        ${s.after ? `<div class="wz-text">${s.after}</div>` : ""}${s.sketch || ""}
        ${(s.fields || []).map(f => `<label class="wz-field"><span>${esc(f.label)}</span><input class="input" data-f="${f.id}" type="${f.secret ? "password" : "text"}" placeholder="${esc(f.ph)}" value="${esc(Wz.v[f.id] || "")}" autocomplete="off" spellcheck="false"><small class="wz-err hidden" role="alert"></small></label>`).join("")}
        ${(s.gate || []).length ? `<div class="wz-gate">${s.gate.map((g, k) => `<label class="cons-check"><input type="checkbox" data-gate="${k}" ${Wz.v[gate(k)] ? "checked" : ""}><span>${g}</span></label>`).join("")}</div>` : ""}
        ${s.drop ? `<div id="wzDrop"></div>` : ""}
        <div class="btn-row wzf">${i ? `<button class="btn btn--ghost" data-go="${i - 1}">Zurück</button>` : ""}${s.drop ? "" : `<button class="btn btn--primary" id="wzNext">${last ? (S.profile ? "Prüfen und speichern" : "Speichern und verbinden") : "Weiter"}</button>`}
          ${way === "connect" && I ? `<a class="btn btn--ghost" href="${setupHref(sid, "import")}">Lieber Datei laden</a>` : ""}</div>
        ${way === "connect" ? troubleHtml(sid) : ""}</div></div></div>`;
    hydrateIcons(main); bindCopy(main);
    $$("[data-go]", main).forEach(b => b.onclick = () => go(+b.dataset.go));
    $$("[data-f]", main).forEach(x => { x.oninput = () => { Wz.v[x.dataset.f] = x.value.trim(); }; x.onkeydown = e => { if (e.key === "Enter") next($("#wzNext", main)); }; });
    $$("[data-gate]", main).forEach(x => x.onchange = () => { Wz.v[gate(x.dataset.gate)] = x.checked; if (s.gate.every((_, k) => Wz.v[gate(k)])) $(".wz-gate", main).classList.remove("wz-gate--warn"); });
    const b = $("#wzNext", main); if (b) b.onclick = () => next(b);
    if (s.drop) fileDrop($("#wzDrop", main), { sid, accept: C.accept, done: (r, svc) => importDone($("#wzDrop", main), r, svc) });
  };
  draw();
}

/* ---------- Datei laden: Ablagefeld mit Fortschritt. sid „auto“ = die App erkennt am Inhalt, was es ist.
   Verlässt man die Seite, liest die App weiter; beim Zurückkommen steht der Stand wieder da. */
const FileIn = { run: {}, box: null, take: null, wait: null };
function fileDrop(box, { sid, accept, title = "Datei hier hineinziehen", hint = "", done }) {
  const zone = (err = "") => {
    box.innerHTML = `${err ? `<div class="notice">${icon("info")}<div>${esc(err)}</div></div>` : ""}<label class="drop" tabindex="0">${icon("upload")}<span><b>${title}</b><small>${hint || `Oder klicken und auswählen (${accept.replace(/,/g, ", ")})`}</small></span><input type="file" accept="${accept}" hidden></label>`;
    hydrateIcons(box);
    const l = $(".drop", box), inp = $("input", l);
    inp.onchange = () => take(inp.files[0]);
    l.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.click(); } };
  };
  const watch = async run => {
    box.innerHTML = `<div class="card panel"><div class="prog"><div><b></b><span class="muted"></span><button class="btn btn--sm btn--ghost">Abbrechen</button></div><i><b class="run"></b></i></div></div>`;
    const [t, n, x] = [$(".prog b", box), $(".prog .muted", box), $(".prog .btn", box)], bar = $(".prog > i b", box);
    t.textContent = `Lese „${run.name}“ …`;
    x.onclick = () => { run.stop = true; if (run.job) api(`/api/services/import/${run.job}/cancel`, { method: "POST" }).catch(() => null); if (FileIn.run[sid] === run) delete FileIn.run[sid]; zone(); };
    for (;;) {
      await sleep(run.job ? 500 : 150);
      if (run.stop || FileIn.run[sid] !== run || !document.body.contains(box)) return;
      if (run.err) { delete FileIn.run[sid]; return zone(run.err); }
      if (!run.job) continue;
      const s = await api(`/api/services/import/${run.job}`).catch(e => ({ state: "error", error: e.message }));
      if (run.stop || !document.body.contains(box)) return;
      if (s.state === "titles") { t.textContent = "Hole die Titel bei YouTube …"; n.textContent = `${s.done} von ${s.total}`; bar.classList.remove("run"); bar.style.width = `${s.total ? s.done / s.total * 100 : 0}%`; }
      if (!["done", "error", "cancelled"].includes(s.state)) continue;
      delete FileIn.run[sid];
      if (s.state !== "done") return zone(s.error || "");
      svcChanged(); return done(s.result, s.service);
    }
  };
  const take = f => {
    if (!f) return;
    const run = FileIn.run[sid] = { name: f.name, job: "" };
    fetch(`/api/services/${sid}/import?name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: f })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || `Die Datei konnte nicht gelesen werden (${r.status})`); run.job = j.job; })
      .catch(e => { run.err = e.message; });
    watch(run);
  };
  Object.assign(FileIn, { box, take });
  if (FileIn.run[sid]) watch(FileIn.run[sid]); else zone();
  if (FileIn.wait) { const f = FileIn.wait; FileIn.wait = null; take(f); }
}
/* Ergebnis eines Datenexports: gehört jetzt zu dem Dienst, aus dem er stammt */
async function importDone(box, r, sid) {
  const s = (await api("/api/services").catch(() => [])).find(x => x.id === sid), n = esc(svcShort(SVC_NAME(sid))), live = s?.ready && s.mode !== "import";
  box.innerHTML = `<div class="done">${icon("check")}<div><b>${nOf(r.playlists, "Playlist", "Playlists")}${r.liked ? ` und ${nOf(r.liked, "Lieblingssong", "Lieblingssongs")}` : ""} gelesen</b><small>Zusammen ${nSongs(r.songs)} aus deiner Datei von ${n}</small></div>
      ${live ? "" : `<a class="btn btn--primary" href="${plsHref({ dienst: sid })}">Playlists ansehen</a><a class="btn" href="#/services?einlesen=1">Alles einlesen und sortieren</a>`}<button class="btn btn--ghost" data-more>Weitere Datei laden</button></div>
    ${live ? `<div class="notice">${icon("info")}<div>${n} ist schon direkt verbunden. Angezeigt wird weiter dein Konto, denn das ist aktueller. Die Datei nutzt die App erst, wenn du die Verbindung unter Konten trennst.</div></div>` : ""}`;
  hydrateIcons(box); $("[data-more]", box).onclick = () => route();
}
/* Dateien darf man überall ins Fenster ziehen: ein Ablagefeld auf der Seite nimmt sie, sonst „Link oder Datei“ */
{
  const files = e => [...(e.dataTransfer?.types || [])].includes("Files"), mark = on => document.body.classList.toggle("dropping", on);
  document.addEventListener("dragover", e => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; mark(true); } });
  document.addEventListener("dragleave", e => { if (!e.relatedTarget) mark(false); });
  document.addEventListener("drop", e => {
    if (!files(e)) return;
    e.preventDefault(); mark(false);
    const f = e.dataTransfer.files[0]; if (!f) return;
    if (FileIn.box && document.body.contains(FileIn.box)) return FileIn.take(f);
    FileIn.wait = f; location.hash = "#/links?neu=1";
  });
}

/* Auswahlliste mit eingebauter Suche (lange Playlist-Listen) – Tastatur: ↑ ↓ Enter Esc */
function picker(host, { placeholder = "Playlist wählen", empty = "Keine Playlists", onChange } = {}) {
  const st = { items: [], value: "", open: false, hi: 0, loading: false };
  host.classList.add("pk");
  host.innerHTML = `<button type="button" class="pk-btn"></button>
    <div class="pk-pop hidden"><label class="pk-search">${icon("search")}<input placeholder="Playlist suchen …" autocomplete="off" spellcheck="false"></label>
    <div class="pk-list" role="listbox"></div></div>`;
  const btn = $(".pk-btn", host), pop = $(".pk-pop", host), q = $("input", pop), list = $(".pk-list", pop);
  const cur = () => st.items.find(x => x.id === st.value);
  const drawBtn = () => {
    const it = cur();
    btn.innerHTML = (st.loading ? `<span class="pk-ph">Lade …</span>`
      : it ? `<span class="pk-name">${esc(it.name)}</span>${it.count != null ? `<span class="pk-count">${it.count}</span>` : ""}`
      : `<span class="pk-ph">${esc(st.items.length ? placeholder : empty)}</span>`) + icon("chevron");
    btn.disabled = st.loading || !st.items.length;
    hydrateIcons(btn);
  };
  const hits = () => { const n = q.value.toLowerCase().trim(); return st.items.filter(x => !n || x.name.toLowerCase().includes(n)); };
  const drawList = () => {
    const h = hits(); st.hi = Math.min(st.hi, Math.max(0, h.length - 1));
    list.innerHTML = h.length ? h.map((x, i) => `<button type="button" class="pk-item ${x.id === st.value ? "on" : ""} ${i === st.hi ? "hi" : ""}" data-i="${i}">
      <span class="pk-name">${esc(x.name)}</span>${x.sub ? `<span class="pk-sub">${esc(x.sub)}</span>` : ""}${x.count != null ? `<span class="pk-count">${x.count}</span>` : ""}</button>`).join("")
      : `<div class="pk-none">Keine Treffer</div>`;
    $$(".pk-item", list).forEach(b => b.onclick = () => pick(h[+b.dataset.i]));
    $(".pk-item.hi", list)?.scrollIntoView({ block: "nearest" });
  };
  const outside = e => { if (!host.contains(e.target)) close(); };
  const open = () => {
    st.open = true; pop.classList.remove("hidden"); host.classList.add("open");
    q.value = ""; st.hi = Math.max(0, st.items.findIndex(x => x.id === st.value)); drawList(); q.focus();
    setTimeout(() => document.addEventListener("mousedown", outside), 0);
  };
  const close = () => { st.open = false; pop.classList.add("hidden"); host.classList.remove("open"); document.removeEventListener("mousedown", outside); };
  const pick = it => { if (!it) return; st.value = it.id; close(); drawBtn(); onChange?.(it); };
  btn.onclick = () => st.open ? close() : open();
  q.oninput = () => { st.hi = 0; drawList(); };
  q.onkeydown = e => {
    const h = hits();
    if (e.key === "ArrowDown") { e.preventDefault(); st.hi = Math.min(h.length - 1, st.hi + 1); drawList(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); st.hi = Math.max(0, st.hi - 1); drawList(); }
    else if (e.key === "Enter") { e.preventDefault(); pick(h[st.hi]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); btn.focus(); }
  };
  drawBtn();
  return {
    get value() { return st.value; },
    get item() { return cur(); },
    loading() { st.loading = true; drawBtn(); },
    /* first: ohne passenden Wert den ersten Eintrag nehmen, sonst muss der Nutzer selbst wählen */
    set(items, value, first = true) { st.items = items; st.loading = false; st.value = items.some(x => x.id === value) ? value : first ? (items[0]?.id || "") : ""; drawBtn(); if (st.open) drawList(); },
  };
}

/* Link-Feld: Eingefügtes (Strg+V, Rechtsklick, Knopf) wird gleich gelesen. Bei leerem Feld nimmt der Knopf die Zwischenablage */
function linkField(inp, btn, run, [empty, full], pick = firstUrl, ok = /^https?:\/\//, none = "Die Zwischenablage ist leer. Kopiere zuerst einen Link") {
  const label = () => { btn.lastChild.textContent = inp.value.trim() ? full : empty; };
  const go = v => { const u = pick(v); if (!u) return; inp.value = u; label(); run(u); };
  const auto = () => setTimeout(() => { label(); if (ok.test(pick(inp.value))) go(inp.value); }, 30);
  inp.oninput = label; inp.onkeydown = e => { if (e.key === "Enter") go(inp.value); };
  inp.addEventListener("paste", auto); inp.addEventListener("tb-paste", auto);
  btn.onclick = async () => {
    if (inp.value.trim()) return go(inp.value);
    const t = await Clip.read(); if (!t.trim()) { inp.focus(); return toast(none, "err"); }
    Clip.insert(inp, pick(t));
  };
  label();
}

/* ---------- Übertragen: links woher, rechts wohin. #/transfer?von=<Dienst>&pl=<Playlist>&name=… wählt die Quelle vor.
   Die Auswahl bleibt, solange die App läuft; mem merkt sie sich je Quelle */
const Trf = { plats: [], src: "local", srcId: "", srcName: "", count: null, dst: "", mode: "pl", name: "", named: false, url: "", mem: {} };
Views.transfer = async (main, _, params) => {
  const T = Trf, von = params?.get("von");
  if (von) {
    Object.assign(T, { src: von, srcId: params.get("pl") || "", srcName: params.get("name") || "", count: null, named: false, name: params.get("name") || "" });
    history.replaceState(history.state, "", "#/transfer");
  }
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><div><h1>Übertragen</h1><p>Nimmt Playlists und Lieblingssongs von einem Ort zum anderen mit. Am Original ändert sich nichts.</p></div></div><div id="trBody">${skeletonRows(3)}</div></div>`;
  const body = $("#trBody", main);
  if (!SideSvc.loaded) await SideSvc.load();
  T.plats = (await api("/api/platforms")).filter(p => p.connected); if (!body.isConnected) return;
  const srcs = [["local", "Auf diesem PC"], ["url", "Link"], ...SideSvc.list.map(s => [s.id, svcShort(s.name)]), ...(T.src.startsWith("friend-") ? [[T.src, SVC_NAME(T.src)]] : [])];
  const dsts = [["local", "Auf diesem PC"], ...T.plats.map(p => [p.id, svcShort(p.name)])], has = (l, v) => l.some(x => x[0] === v);
  if (!has(srcs, T.src)) Object.assign(T, { src: "local", srcId: "", srcName: "", count: null });
  if (!has(dsts, T.dst) || (T.src === T.dst && T.src !== "local")) T.dst = T.src === "local" ? (T.plats.find(p => p.can_write) || T.plats[0])?.id || "local" : "local";
  const chips = (k, l) => `<div class="svs" role="group" aria-label="${k === "src" ? "Von" : "Nach"}">${l.map(([id, n]) => `<button type="button" data-${k}="${esc(id)}">${svi(id, true)}${esc(n)}</button>`).join("")}</div>`;
  body.innerHTML = `${T.plats.length ? "" : `<div class="notice">${icon("info")}<div>Noch ist kein Konto verbunden, in dem die App Playlists anlegen kann. Auf diesen PC holen geht trotzdem, zum Beispiel von einem Link.</div><a class="btn btn--sm" href="#/services">Konto verbinden</a></div>`}
    <div class="card trf"><section><h2>Von</h2>${chips("src", srcs)}<div id="trSrc"></div></section><div class="mid">${icon("arrow")}</div><section><h2>Nach</h2>${chips("dst", dsts)}<div class="tt" id="trDst"></div><p class="note"><a href="#/services">Weiteres Konto verbinden</a></p></section>
      <div class="trs"><div id="trSum" role="status"></div><button class="btn btn--primary" id="trGo">${icon("transfer")}Übertragen</button></div></div><div class="card panel trj"><div id="tJob"></div></div>`;
  hydrateIcons(body);
  const sum = () => {
    const why = T.busy ? "Lese den Link …" : TransferTo.why(T), n = SVC_NAME(T.dst);
    $("#trGo", body).disabled = !!why;
    $("#trSum", body).innerHTML = why ? `<span class="muted">${esc(why)}</span>` : `<b>„${esc(T.srcName)}“${T.count != null ? ` mit ${nSongs(T.count)}` : ""}</b>
      <small>${T.src === "local" ? "Von diesem PC" : T.src === "url" ? "Aus dem Link" : `Von ${esc(svcShort(SVC_NAME(T.src)))}`} ${T.dst === "local" ? "auf diesen PC" : `zu ${esc(svcShort(n))}`}, ${T.mode === "like" ? "zu deinen Lieblingssongs" : T.mode === "exist" ? `in „${esc(T.pick.item.name)}“` : `als neue Playlist „${esc(T.name.trim())}“`}</small>`;
  };
  const drawDst = () => { $$("[data-dst]", body).forEach(b => { b.classList.toggle("on", b.dataset.dst === T.dst); b.setAttribute("aria-pressed", String(b.dataset.dst === T.dst)); }); return TransferTo.draw($("#trDst", body), T, sum); };
  const take = it => { Object.assign(T, { srcId: it?.id || "", srcName: it?.name || "", count: it?.count ?? null }); if (!T.named) T.name = T.srcName; drawDst(); };
  const drawSrc = async () => {
    const box = $("#trSrc", body), src = T.src;
    $$("[data-src]", body).forEach(b => { b.classList.toggle("on", b.dataset.src === src); b.setAttribute("aria-pressed", String(b.dataset.src === src)); });
    if (src === "url") {
      box.innerHTML = `<label class="l" for="tUrl">Öffentlicher Link</label><div class="rw"><input class="input" id="tUrl" value="${esc(T.url)}" placeholder="Spotify, Deezer, Apple Music oder YouTube" spellcheck="false" autocomplete="off"><button class="btn" id="tUrlGo">${icon("copy")}Einfügen</button></div><p class="note" id="tUrlInfo"></p>`;
      hydrateIcons(box);
      const info = $("#tUrlInfo", box), tell = (t = "Geht ohne Anmeldung. Bei Spotify bis 100 Songs.") => { info.innerHTML = t; const b = $("button", info); if (b) b.onclick = () => showPlatformPlaylist("url", T.srcId, T.srcName); };
      const found = l => tell(`„${esc(l.name)}“ mit ${nSongs(l.count)}${l.service ? ` bei ${esc(SVC_NAME(l.service))}` : ""} gefunden.${l.limited ? " Ohne Konto zeigt der Dienst nur die ersten 100." : ""} <button type="button" class="link-btn">Ansehen</button>`);
      linkField($("#tUrl", box), $("#tUrlGo", box), async url => {
        T.url = url; T.busy = true; T.link = null; take(null); tell("Lese die Songliste …");
        try { T.link = await api("/api/transfer/resolve", { method: "POST", body: { url } }); T.busy = false; if (T.src !== "url") { T.mem.url = T.link; return; } take(T.link); if (box.isConnected) found(T.link); }
        catch (e) { T.busy = false; if (T.src === "url" && box.isConnected) { info.innerHTML = `<span class="bad">${esc(e.message)}</span>`; sum(); } }
      }, ["Einfügen", "Laden"]);
      if (T.link && T.srcId === T.link.id) found(T.link); else tell();
      return drawDst();
    }
    box.innerHTML = `<span class="l">Playlist</span><div class="rw"><div id="tPick"></div><button class="btn" id="tView" title="Songs ansehen und vorhören">${icon("play")}Ansehen</button></div><p class="note" id="tPickInfo"></p>`;
    hydrateIcons(box);
    const view = $("#tView", box), note = $("#tPickInfo", box), pick = picker($("#tPick", box), { onChange: it => { take(it); view.disabled = false; } });
    view.onclick = () => showPlatformPlaylist(T.src, T.srcId, T.srcName); view.disabled = true; pick.loading(); drawDst();
    const l = src === "local" ? S.playlists.map(p => ({ id: p.name, name: p.name, count: p.count, sub: p.origin === "lokal" ? "" : "Datenexport" }))
      : src.startsWith("friend-") ? [{ id: T.srcId, name: T.srcName }] : await SideSvc.fetch(src);
    if (T.src !== src || !box.isConnected) return;
    if (l?.error) { pick.set([], ""); note.innerHTML = `<span class="bad">${esc(l.error)}</span>`; return take(null); }
    pick.set(l.map(p => ({ ...p, sub: p.sub || (p.own === false ? "gefolgt" : "") })), T.srcId, false);
    view.disabled = !pick.item; note.textContent = l.some(p => p.id === "__liked__") ? "Deine Lieblingssongs stehen auch in der Liste." : "";
    take(pick.item);
  };
  body.onclick = e => {
    const s = e.target.closest("[data-src]")?.dataset.src, d = e.target.closest("[data-dst]")?.dataset.dst;
    if (s && s !== T.src) {
      T.mem[T.src] = { id: T.srcId, name: T.srcName, count: T.count }; const m = T.mem[s] || {};
      Object.assign(T, { src: s, srcId: m.id || "", srcName: m.name || "", count: m.count ?? null }); if (!T.named) T.name = T.srcName;
      if (s === T.dst && s !== "local") T.dst = "local";
      drawSrc();
    }
    if (d && d !== T.dst) { T.dst = d; drawDst(); }
  };
  $("#trGo", body).onclick = () => TransferTo.start(T);
  drawSrc(); if (Transfer.job) pollTransfer();
};

/* Songs einer fremden Playlist im Dialog ansehen und vorhören (Übertragen, Neu für dich) */
async function showPlatformPlaylist(svc, plid, name) {
  let tracks;
  try {
    tracks = svc === "local" ? (await api(`/api/playlists/${enc(plid)}`)).entries.map(e => e.track) : svc === "url" ? await api(`/api/transfer/resolve/${enc(plid)}/tracks`) : await svcTracks(svc, plid);
  } catch (e) { return toast(e.message, "err"); }
  modal({ title: name, text: `${nSongs(tracks.length)}${tracks.length > 500 ? ", gezeigt werden die ersten 500" : ""}. Hörproben dauern 30 Sekunden.`, wide: true, cancel: null, confirm: "Schließen",
    body: `<div class="li-list">${tracks.slice(0, 500).map(t => trackLine(withPreview(t))).join("") || `<p class="muted">Diese Playlist ist leer.</p>`}</div>` });
  hydrateIcons($("#modalBox")); Player.sync();
}

/* ---------- Neu für dich: neue Songs aus den verbundenen Diensten (automatischer Abgleich) */
const Inbox = {
  timer: null, ui: { set: false, filter: false },
  async badge() {
    const s = await api("/api/autosync/status").catch(() => null);
    if (!s) return;
    if (Nav.counts.inbox !== (s.count || 0)) { Nav.counts.inbox = s.count || 0; Nav.render(); }
    if (s.running && !this.timer) this.timer = setTimeout(() => { this.timer = null; this.badge(); }, 4000);
  },
};
const INBOX_FILTER0 = { q: "", sid: "", source: "", genre: "", status: "", bmin: null, bmax: null, sort: "neu" };
Inbox.filter = { ...INBOX_FILTER0, ...store.get("inboxFilter", {}) };
/* ohne Suchfeld: zählt für „Filter (aktiv)“; die Sortierung blendet nichts aus */
const inboxFiltered = F => !!(F.sid || F.source || F.genre || F.status || F.bmin != null || F.bmax != null);
function inboxApply(items, F) {
  const q = (F.q || "").toLowerCase().trim();
  const out = items.filter(it => (!q || `${it.title} ${(it.artists || []).join(" ")} ${it.album || ""}`.toLowerCase().includes(q))
    && (!F.sid || it.sid === F.sid) && (!F.source || it.source === F.source)
    && (!F.genre || (F.genre === "?" ? !it.genre : it.genre === F.genre))
    && (!F.status || (F.status === "auto" ? !!it.auto : !it.auto))
    && (F.bmin == null || (it.bpm && it.bpm >= F.bmin)) && (F.bmax == null || (it.bpm && it.bpm <= F.bmax)));
  const by = { neu: (a, b) => b.ts - a.ts, alt: (a, b) => a.ts - b.ts,
    kuenstler: (a, b) => ((a.artists || [])[0] || "").localeCompare((b.artists || [])[0] || "", "de"),
    titel: (a, b) => (a.title || "").localeCompare(b.title || "", "de"),
    bpm: (a, b) => (a.bpm || 999) - (b.bpm || 999), genre: (a, b) => (a.genre || "~").localeCompare(b.genre || "~", "de") }[F.sort] || null;
  return by ? out.sort(by) : out;
}
function inboxFilterBar(items) {
  const F = Inbox.filter, uniq = k => [...new Set(items.map(it => it[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "de"));
  const sel = (k, label, opts) => `<select class="select" data-f="${k}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${F[k] === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const svcs = [...new Map(items.map(it => [it.sid, it.service])).entries()];
  return `${sel("sid", "Dienst", [["", "Alle Dienste"], ...svcs])}${sel("genre", "Genre", [["", "Alle Genres"], ...uniq("genre").map(v => [v, v]), ...(items.some(it => !it.genre) ? [["?", "Genre unbekannt"]] : [])])}
    ${sel("source", "Quelle", [["", "Alle Quellen"], ...uniq("source").map(v => [v, v])])}${sel("status", "Status", [["", "Jeder Status"], ["offen", "Noch offen"], ["auto", "Automatisch einsortiert"]])}
    <span class="bpm">BPM <input class="input num" type="number" min="40" max="250" data-f="bmin" value="${F.bmin ?? ""}" placeholder="von" aria-label="BPM von"> bis <input class="input num" type="number" min="40" max="250" data-f="bmax" value="${F.bmax ?? ""}" placeholder="bis" aria-label="BPM bis"></span>
    ${sel("sort", "Sortieren", [["neu", "Neueste zuerst"], ["alt", "Älteste zuerst"], ["kuenstler", "Künstler"], ["titel", "Titel"], ["bpm", "Tempo"], ["genre", "Genre"]])}
    <button class="btn btn--ghost" id="ibReset">Zurücksetzen</button>`;
}
const ago = ts => { const m = Math.round((Date.now() / 1000 - ts) / 60); return m < 1 ? "gerade eben" : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.round(m / 60)} Std.` : `vor ${nOf(Math.round(m / 1440), "Tag", "Tagen")}`; };

Views.inbox = async (main) => {
  main.innerHTML = `<div class="page"><div class="page-head"><h1>Neu für dich</h1></div>${skeletonRows(5)}</div>`;
  const d = await api("/api/autosync"), cfg = d.settings, items = d.items || [], errs = Object.entries(d.errors || {}), F = Inbox.filter, U = Inbox.ui;
  const when = s => s.running ? `<span class="upd-dot spin"></span>${esc(s.phase || "Läuft …")}` : cfg.last_run ? `Zuletzt abgeglichen ${ago(cfg.last_run)}` : "Noch nie abgeglichen";
  const swi = (id, on, label) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? "checked" : ""} aria-label="${label}"><span class="track"></span></label>`;
  const opt = (id, label, list, cur, off) => `<select class="select" id="${id}" aria-label="${label}" ${off ? "disabled" : ""}>${list.map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  main.innerHTML = `<div class="page view-enter">
    <div class="page-head"><h1>Neu für dich</h1><div class="actions"><small class="muted" id="ibWhen" ${d.next_run && !d.running ? `title="Nächster Abgleich ${new Date(d.next_run * 1000).toLocaleString("de-DE", { weekday: "short", hour: "2-digit", minute: "2-digit" })}"` : ""}>${when(d)}</small>
      <button class="btn" id="ibRun" ${d.running ? "disabled" : ""}>${icon("repeat")}Jetzt abgleichen</button><button class="icon-btn" id="ibSet" aria-expanded="${U.set}" aria-controls="ibOpts" aria-label="Einstellungen für den Abgleich" title="Einstellungen für den Abgleich">${icon("sliders")}</button></div></div>
    <div class="card opts" id="ibOpts" ${U.set ? "" : "hidden"}>
      <div class="r"><span>Automatisch abgleichen</span>${opt("ibInt", "Abstand", [[1, "jede Stunde"], [3, "alle 3 Stunden"], [6, "alle 6 Stunden"], [12, "alle 12 Stunden"], [24, "einmal am Tag"], [48, "alle 2 Tage"]], cfg.interval_h, !cfg.enabled)}${swi("ibOn", cfg.enabled, "Automatisch abgleichen")}</div>
      <div class="r"><span>Auch Playlists prüfen, nicht nur Lieblingssongs</span>${swi("ibLists", cfg.lists, "Auch Playlists prüfen")}</div>
      <div class="r"><span>Sichere Treffer selbst einsortieren<small>Du siehst sie hier und kannst jeden Eintrag zurücknehmen</small></span>${opt("ibMin", "Ab wie viel Prozent", [50, 60, 70, 80, 90].map(p => [p, `ab ${p} %`]), cfg.auto_min, !cfg.auto_sort)}${swi("ibAuto", cfg.auto_sort, "Sichere Treffer selbst einsortieren")}</div>
      <div class="r"><span>Abgleich zurücksetzen<small>Vergisst, welche Songs schon gesehen wurden, und leert diese Liste</small></span><button class="btn btn--sm" id="ibForget">Zurücksetzen</button></div></div>
    ${errs.length ? `<div class="notice">${icon("info")}<div>${errs.map(([k, v]) => `<b>${esc(SVC_NAME(k))}:</b> ${esc(v)}`).join("<br>")}</div></div>` : ""}
    ${items.length ? `<div class="bar-row"><div class="input-icon">${icon("search")}<input class="input" data-f="q" placeholder="Titel oder Künstler suchen" aria-label="Neue Songs durchsuchen" value="${esc(F.q)}" autocomplete="off"></div>
        <button class="btn" id="ibFil" aria-expanded="${U.filter}" aria-controls="ibBar"></button><span class="muted" id="ibCount"></span><span class="grow"></span><button class="btn btn--ghost" id="ibClear"></button></div>
      <div class="bar-row" id="ibBar" ${U.filter ? "" : "hidden"}>${inboxFilterBar(items)}</div><div id="ibList"></div>`
      : `<div class="empty">${icon("inbox")}<h3>Nichts Neues</h3><p>${cfg.last_run ? "Seit dem letzten Abgleich ist in deinen Diensten nichts dazugekommen." : "SH-Tunebridge schaut regelmäßig in deine verbundenen Dienste. Beim ersten Mal merkt sich die App nur, was schon da ist. Danach erscheinen hier neue Songs mit Vorschlägen, in welche Playlist sie passen."}</p><a class="btn" href="#/services" style="margin-top:16px">${icon("grid")}Zu den Konten</a></div>`}
    <p class="note" style="margin-top:22px">Alles bleibt auf diesem PC. Bei deinen Diensten wird nur gelesen.</p></div>`;
  hydrateIcons(main);
  const save = async patch => { Object.assign(cfg, patch); await api("/api/autosync", { method: "POST", body: patch }).catch(e => toast(e.message, "err")); };
  const flip = (btn, box, k) => { U[k] = !U[k]; $(btn, main).setAttribute("aria-expanded", String(U[k])); $(btn, main).classList.toggle("on", U[k]); $(box, main).hidden = !U[k]; };
  $("#ibSet", main).classList.toggle("on", U.set); $("#ibSet", main).onclick = () => flip("#ibSet", "#ibOpts", "set");
  $("#ibOn", main).onchange = e => { save({ enabled: e.target.checked }); $("#ibInt", main).disabled = !e.target.checked; };
  $("#ibInt", main).onchange = e => save({ interval_h: +e.target.value });
  $("#ibLists", main).onchange = e => save({ lists: e.target.checked });
  $("#ibAuto", main).onchange = e => { save({ auto_sort: e.target.checked }); $("#ibMin", main).disabled = !e.target.checked; if (e.target.checked) toast("Ab dem nächsten Abgleich landen sichere Treffer selbst in der Playlist"); };
  $("#ibMin", main).onchange = e => save({ auto_min: +e.target.value });
  $("#ibForget", main).onclick = () => modal({ title: "Abgleich zurücksetzen?", text: "SH-Tunebridge vergisst, welche Songs es schon gesehen hat, und leert diese Liste. Der nächste Abgleich merkt sich nur wieder, was gerade da ist.", confirm: "Zurücksetzen", danger: true,
    onConfirm: async () => { await api("/api/autosync/reset", { method: "POST" }); Inbox.badge(); route(); } });
  /* läuft ein Abgleich, wird nur die Zeile oben erneuert – die Liste erst, wenn er fertig ist */
  const el = $("#ibWhen", main);
  const watch = async () => {
    await sleep(2000); if (!document.body.contains(el)) return;
    const s = await api("/api/autosync/status").catch(() => null);
    if (s?.running) { el.innerHTML = when(s); return watch(); }
    Inbox.badge(); route();
  };
  $("#ibRun", main).onclick = async e => { e.currentTarget.disabled = true; try { await api("/api/autosync/run", { method: "POST" }); el.innerHTML = when({ running: true, phase: "Abgleich läuft …" }); watch(); } catch (x) { toast(x.message, "err"); e.target.disabled = false; } };
  if (d.running) watch();
  if (!items.length) return;

  let shown = items;
  const pct = s => `${Math.round(s.score * 100)} %`, sug = s => `<button class="btn" data-add="${esc(s.playlist)}" title="${esc(s.reason || "")}">${icon("plus")}<span>${esc(s.playlist)}</span><em>${s.new ? "neu" : pct(s)}</em></button>`;
  const row = it => {
    const t = withPreview(it), b = (it.suggestions || [])[0], g = it.subgenre || it.genre;
    return `<div class="new" data-id="${esc(it.id)}"><button class="icon-btn" ${playAttr(t)} aria-label="Hörprobe">${icon("play")}</button>${thumbHtml(t)}
      <div class="cell-main"><div class="cell-title">${esc(it.title)}</div><div class="cell-sub" title="${esc([it.service, it.source, ago(it.ts)].filter(Boolean).join(", "))}">${esc((it.artists || []).join(", "))} <span class="muted">(${esc([it.service, g, it.bpm ? `${Math.round(it.bpm)} BPM` : ""].filter(Boolean).join(", "))})</span></div></div>
      ${it.auto ? `<div class="new-in" title="${esc(it.auto.reason || "")}">${icon("check")}<span>Einsortiert in <b>${esc(it.auto.playlist)}</b> (${pct(it.auto)})</span><button class="btn btn--sm btn--ghost" data-undo>Zurücknehmen</button></div><span></span>`
        : `${b ? sug(b) : `<button class="btn" data-other>Playlist wählen …</button>`}<button class="icon-btn" data-more aria-haspopup="menu" aria-expanded="false" aria-label="Andere Playlist wählen" title="Andere Playlist wählen">${icon("chevron")}</button>`}
      <button class="icon-btn" data-done aria-label="${it.auto ? "Passt so" : "Erledigt, nicht einsortieren"}" title="${it.auto ? "Passt so" : "Erledigt, nicht einsortieren"}">${icon("check")}</button></div>`;
  };
  const list = $("#ibList", main);
  const draw = () => {
    shown = inboxApply(items, F);
    const on = inboxFiltered(F), part = shown.length !== items.length;
    $("#ibFil", main).innerHTML = `Filter${on ? " (aktiv)" : ""}`; $("#ibFil", main).classList.toggle("on", U.filter);
    $("#ibCount", main).textContent = part ? `${shown.length.toLocaleString("de-DE")} von ${items.length.toLocaleString("de-DE")}` : nOf(items.length, "neuer Song", "neue Songs");
    $("#ibClear", main).textContent = part ? `${shown.length.toLocaleString("de-DE")} angezeigte erledigt` : "Alle erledigt"; $("#ibClear", main).disabled = !shown.length;
    if (shown.length) portions(list, shown, row, 100); else list.innerHTML = `<p class="muted">Kein Song passt zu Suche und Filter.</p>`;
  };
  $$("[data-f]", main).forEach(x => x[x.tagName === "SELECT" ? "onchange" : "oninput"] = () => {
    F[x.dataset.f] = x.type === "number" ? (x.value === "" ? null : +x.value) : x.value; store.set("inboxFilter", F); draw();
  });
  $("#ibFil", main).onclick = () => flip("#ibFil", "#ibBar", "filter");
  $("#ibReset", main).onclick = () => { Object.assign(F, INBOX_FILTER0); store.set("inboxFilter", F); route(); };
  $("#ibClear", main).onclick = () => { const n = shown.length, all = n === items.length, ids = shown.map(x => x.id); modal({ title: all ? "Alle erledigt?" : `${nSongs(n)} erledigt?`, text: "Die Songs verschwinden aus dieser Liste. Einsortiert wird dabei nichts.", confirm: "Erledigt",
    onConfirm: async () => {
      if (all) await api("/api/autosync/inbox/clear", { method: "POST" }); else for (const id of ids) await api(`/api/autosync/inbox/${id}/done`, { method: "POST" }).catch(() => null);
      toast(`${nSongs(n)} erledigt`); Inbox.badge(); route();
    } }); };
  const gone = id => { const i = items.findIndex(x => x.id === id); if (i >= 0) items.splice(i, 1); Inbox.badge(); if (!items.length) return route(); $(`.new[data-id="${CSS.escape(id)}"]`, list)?.remove(); const y = main.scrollTop; if (!$(".new", list)) draw(); else { shown = shown.filter(x => x.id !== id); $("#ibCount", main).textContent = shown.length !== items.length ? `${shown.length} von ${items.length}` : nOf(items.length, "neuer Song", "neue Songs"); } main.scrollTop = y; };
  const add = async (id, pl) => { const r = await api(`/api/autosync/inbox/${id}/add`, { method: "POST", body: { playlist: pl } }); toast(r.added ? `In „${pl}“ einsortiert` : `War schon in „${pl}“`); gone(id); refreshMeta(); };
  const other = id => modal({ title: "In welche Playlist?", body: `<input class="input" id="ibPl" list="plnames" placeholder="Name einer vorhandenen oder neuen Playlist" aria-label="Name der Playlist" style="width:100%" autocomplete="off">`, confirm: "Einsortieren",
    onConfirm: async box => { const v = $("#ibPl", box).value.trim(); if (!v) { toast("Bitte einen Namen eingeben", "err"); throw { silent: true }; } await add(id, v); } });
  list.onclick = async e => {
    const r = e.target.closest(".new"), b = e.target.closest("button"); if (!r || !b) return;
    const id = r.dataset.id, it = items.find(x => x.id === id), has = k => k in b.dataset;
    try {
      if (has("add")) { b.disabled = true; await add(id, b.dataset.add); }
      else if (has("other")) other(id);
      else if (has("done")) { b.disabled = true; await api(`/api/autosync/inbox/${id}/done`, { method: "POST" }); gone(id); }
      else if (has("undo")) { const x = await api(`/api/autosync/inbox/${id}/undo`, { method: "POST" }); toast(`Aus „${x.playlist}“ genommen. Wähle jetzt selbst`); refreshMeta(); route(); }
      else if (has("more")) CtxMenu.menu(b, [...(it.suggestions || []).slice(1).map(s => ({ icon: s.new ? "plus" : "stack", label: s.playlist, key: s.new ? "neu" : pct(s), run: () => add(id, s.playlist) })), "-", { icon: "pencil", label: "Andere oder neue Playlist …", run: () => other(id) }]);
    } catch (x) { b.disabled = false; toast(x.message, "err"); }
  };
  draw();
};

/* ---------- Genres prüfen: eigene Festlegungen (wirken sofort) und Vorschläge für ganze Playlists */

const GenreDB = {
  tax: null, job: null, filter: "pruefen",
  async taxonomy() { if (!this.tax) this.tax = (await api("/api/genredb")).taxonomy; return this.tax; },
  genreSel(g, attrs = "") {
    return `<select class="select" data-g aria-label="Genre" ${attrs}><option value="">Genre wählen</option>${Object.keys(this.tax).map(x => `<option ${x === g ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  },
  subSel(g, sub, attrs = "") {
    return `<select class="select" data-s aria-label="Untergenre" ${attrs}><option value="">Kein Untergenre</option>${(this.tax[g] || []).map(x => `<option ${x === sub ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  },
  async pick(g, sub, label, save, note = "Gilt sofort für diesen Song, auch beim nächsten Erkennen, und geht allem anderen vor. Hast du „Zur Gemeinschafts-Datenbank beitragen“ erlaubt, fließt es ohne deinen Namen mit ein.") {
    await this.taxonomy();
    modal({ title: "Genre festlegen", text: label,
      body: `<div class="gdb-pick">${this.genreSel(g)}${this.subSel(g, sub)}</div>
        <p class="note">${note}</p>`,
      confirm: "Speichern",
      onConfirm: async box => {
        const gv = $("[data-g]", box).value; if (!gv) { toast("Bitte ein Genre wählen", "err"); throw { silent: true }; }
        await save(gv, $("[data-s]", box).value || null);
      } });
    const box = $("#modal");
    $("[data-g]", box).onchange = e => { $("[data-s]", box).outerHTML = this.subSel(e.target.value, null); };
  },
  SRC: { playlist: "aus dem Playlist-Namen", app: "von der App", ki: "von der KI", korrektur: "von dir geändert", soundcloud: "laut SoundCloud" },
  VIEWS: [["pruefen", "Bitte prüfen"], ["ok", "Passt"], ["offen", "Unbekannt"], ["eingeordnet", "Schon eingeordnet"], ["alle", "Alle"]],
  /* Warum schlägt die App das vor? Kurz, solange sich alle einig sind; sonst sagt jede Quelle ihre Meinung */
  why(it) {
    if (it.status === "eingeordnet") return "Von dir festgelegt";
    const src = [["App", it.app_genre, it.app_subgenre], ["Playlist-Name", it.pl_genre, it.pl_subgenre], ["KI", it.ki?.genre, it.ki?.subgenre]].filter(x => x[1]).map(([n, g, s]) => [n, s || g]);
    if (!src.length) return "Kein Vorschlag gefunden";
    if (src.length === 1) return { App: "Vorschlag der App", KI: "Vorschlag der KI", "Playlist-Name": "Vorschlag aus dem Playlist-Namen" }[src[0][0]];
    return new Set(src.map(x => x[1])).size === 1 ? `${src.map(x => x[0]).join(" und ")} sind sich einig` : src.map(([n, v]) => `${n}: ${v}`).join(", ");
  },
};

Views.genredb = async (main, _, params) => {
  main.innerHTML = `<div class="page"><div class="page-head"><h1>Genres prüfen</h1></div>${skeletonRows(5)}</div>`;
  const [d, svcs] = await Promise.all([api("/api/genredb"), api("/api/services").catch(() => [])]);
  GenreDB.tax = d.taxonomy;
  const srcs = [["local", "Auf diesem PC"], ...svcs.filter(s => s.ready && s.id !== "local").map(s => [s.id, svcShort(s.name)])], c = d.counts, cm = d.community || {}, want = params?.get("pl") || "";
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Genres prüfen</h1></div>
    <div class="card panel"><h3>Playlist prüfen lassen</h3><p>Die App schlägt für jeden Song ein Genre vor. Gespeichert wird erst, was du bestätigst.</p>
      <div class="f"><div><label class="l" for="gdbSrc">Woher</label><select class="select" id="gdbSrc">${srcs.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join("")}</select></div>
        <div class="grow"><span class="l">Playlist</span><div id="gdbPl"></div></div>
        <label class="switch" title="${d.ai_ready ? "Die KI sieht nur Künstler, Titel, Album und Tempo" : "Dafür brauchst du eine KI unter Einstellungen, Erkennung und Genres"}"><input type="checkbox" id="gdbAi" ${d.ai_ready ? "" : "disabled"}><span class="track"></span><span>KI mitentscheiden lassen</span></label>
        <button class="btn btn--primary" id="gdbGo">Prüfen</button></div>
      <p class="note">Der Name der Playlist hilft beim Einordnen und verlässt nie deinen PC.${d.ai_ready ? "" : ` Für die KI brauchst du einen Anbieter: <a href="#/settings?tab=ki">Einstellungen, KI-Anbieter</a>.`}</p></div>
    <div id="gdbJob"></div>
    <div class="section-title">Von dir festgelegt<small>${nSongs(c.total)}${c.sent ? `, ${c.sent.toLocaleString("de-DE")} davon beigetragen` : ""}</small>${c.total ? `<button class="btn btn--sm btn--ghost" id="gdbDelAll">Alle löschen</button>` : ""}</div>
    <div id="gdbVotes">${d.votes.length ? "" : `<p class="muted">Noch nichts festgelegt. Prüfe eine Playlist oder wähle bei einem Song im Menü „Mehr“ den Punkt „Genre festlegen“.</p>`}</div>
    <div class="section-title">Gemeinschafts-Datenbank</div>
    <div class="bar-row"><span class="muted">${d.consent.genredb ? cm.songs != null ? `Wird benutzt: ${nSongs(cm.songs)}, Stand ${esc(cm.created || "unbekannt")}.` : "Wird benutzt, ist aber noch nicht geladen." : "Wird nicht benutzt."} ${d.consent.genres ? "Deine Festlegungen trägst du ohne Namen bei." : "Du trägst nichts bei."}</span>
      ${d.consent.genredb ? `<button class="btn btn--sm btn--ghost" id="gdbUpd">${icon("repeat")}Jetzt laden</button>` : ""}<a class="btn btn--sm btn--ghost" href="#/settings?tab=gemeinschaft">Einstellen</a></div></div>`;
  hydrateIcons(main);
  const pick = picker($("#gdbPl", main), { placeholder: "Bitte wählen" });
  const loadPl = async sid => {
    pick.loading();
    try { pick.set(sid === "local" ? sortPlaylists(S.playlists.filter(p => p.origin === "lokal"), "").map(p => ({ id: p.name, name: p.name, count: p.count })) : await api(`/api/services/${sid}/playlists`), want, false); }
    catch (e) { pick.set([], ""); toast(e.message, "err"); }
  };
  $("#gdbSrc", main).onchange = e => loadPl(e.target.value); await loadPl("local");
  $("#gdbGo", main).onclick = async () => {
    if (!pick.value) return toast("Bitte zuerst eine Playlist wählen", "err");
    try { GenreDB.job = (await api("/api/genredb/analyze", { method: "POST", body: { sid: $("#gdbSrc", main).value, pid: pick.value, ai: $("#gdbAi", main).checked } })).job; GenreDB.filter = "pruefen"; pollGdb(); }
    catch (e) { toast(e.message, "err"); }
  };
  const upd = $("#gdbUpd", main); if (upd) upd.onclick = async () => {
    upd.disabled = true;
    try { const r = await api("/api/genredb/update", { method: "POST" }); toast(r.updated ? `Geladen: ${nSongs(r.songs)}` : r.none ? "Noch keine Gemeinschafts-Datenbank veröffentlicht" : "Schon aktuell"); route(); }
    catch (e) { toast(e.message, "err"); upd.disabled = false; }
  };
  const votes = $("#gdbVotes", main);
  if (d.votes.length) {
    portions(votes, d.votes, v => `<div class="gr gr--v" data-k="${esc(v.key)}"><div class="cell-main"><div class="cell-title">${esc(v.title)}</div><div class="cell-sub">${esc(v.artist)}</div></div>
      <div>${genreChip(v.genre, v.subgenre)}<small>${esc(GenreDB.SRC[v.source] || v.source)}${v.sent ? ", beigetragen" : ""}</small></div><div class="btn-row"><button class="btn btn--sm btn--ghost" data-del>Löschen</button></div></div>`, 60);
    if (c.total > d.votes.length) votes.insertAdjacentHTML("beforeend", `<p class="note">Zu sehen sind die neuesten ${d.votes.length} von ${c.total.toLocaleString("de-DE")}.</p>`);
  }
  votes.onclick = async e => {
    const r = e.target.closest("[data-del]")?.closest("[data-k]"); if (!r) return;
    await api("/api/genredb/votes/delete", { method: "POST", body: { keys: [r.dataset.k] } }).then(() => { r.remove(); toast("Festlegung gelöscht"); }).catch(x => toast(x.message, "err"));
  };
  const da = $("#gdbDelAll", main); if (da) da.onclick = () => modal({ title: "Alle Festlegungen löschen?", text: "Die Erkennung nutzt danach wieder nur ihre eigenen Ergebnisse. Was du schon beigetragen hast, löschst du unter Verlauf, Nicht erkannt („Alles von mir dort löschen“).",
    confirm: "Löschen", danger: true, onConfirm: async () => { await api("/api/genredb/votes/delete", { method: "POST", body: { all: true } }); route(); } });
  if (GenreDB.job) pollGdb();
};

async function pollGdb() {
  const box = $("#gdbJob"); if (!box || !GenreDB.job) return;
  const id = GenreDB.job, j = await api(`/api/genredb/job/${id}`).catch(() => null);
  if (id !== GenreDB.job || !document.body.contains(box)) return;
  if (!j) { GenreDB.job = null; box.innerHTML = ""; return; }
  if (!["done", "error", "cancelled"].includes(j.state)) {
    const pct = j.state === "ai" ? 100 : j.total ? Math.round(j.done / j.total * 100) : 0;
    box.innerHTML = `<div class="card panel"><div class="prog"><div><b>${esc(j.name || "Playlist")}</b><span class="muted">${j.state === "loading" ? "Lade Songs …" : j.state === "ai" ? "Die KI schätzt ein …" : `${j.done} von ${j.total}`}</span><button class="btn btn--sm btn--ghost" id="gdbCancel">Abbrechen</button></div><i><b style="width:${pct}%"></b></i></div></div>`;
    $("#gdbCancel").onclick = () => api(`/api/genredb/job/${j.id}/cancel`, { method: "POST" });
    return setTimeout(pollGdb, 800);
  }
  if (j.state !== "done") { box.innerHTML = `<div class="notice">${icon("info")}<div>${j.state === "error" ? esc(j.error) : "Abgebrochen."}</div></div>`; hydrateIcons(box); GenreDB.job = null; return; }
  renderGdb(box, j);
}

function renderGdb(box, j) {
  const cnt = k => k === "alle" ? j.items.length : j.items.filter(i => i.status === k).length;
  if (!cnt(GenreDB.filter)) GenreDB.filter = (GenreDB.VIEWS.find(([k]) => cnt(k)) || ["alle"])[0];
  const f = GenreDB.filter, rows = j.items.filter(i => f === "alle" || i.status === f), [pg, ps] = j.playlist_genre || [], ready = rows.filter(i => i.status !== "eingeordnet" && i.genre);
  box.innerHTML = `<div class="section-title">Ergebnis für „${esc(j.name)}“<small>${nSongs(j.items.length)}${j.cut ? ` (nur die ersten ${j.items.length})` : ""}${pg ? `, der Playlist-Name sagt ${esc(ps || pg)}` : ""}</small><button class="btn btn--sm btn--ghost" id="gdbClose">Schließen</button></div>
    ${j.ai_error ? `<div class="notice">${icon("info")}<div>Die KI hat nicht mitentschieden: ${esc(j.ai_error)}</div></div>` : ""}
    <div class="bar-row"><div class="segmented" id="gdbF" role="group" aria-label="Was zeigen">${GenreDB.VIEWS.map(([k, n]) => `<button data-f="${k}" class="${f === k ? "on" : ""}" ${cnt(k) ? "" : "disabled"}>${n} <em>${cnt(k)}</em></button>`).join("")}</div>
      <span class="grow"></span>${ready.length ? `<button class="btn" id="gdbTake">${ready.length === 1 ? "Diesen übernehmen" : `Alle ${ready.length} übernehmen`}</button>` : ""}</div><div id="gdbRows"></div>`;
  hydrateIcons(box);
  const list = $("#gdbRows", box);
  if (rows.length) portions(list, rows, it => `<div class="gr" data-i="${it.i}">${thumbHtml(it)}<div class="cell-main"><div class="cell-title">${esc(it.title)}</div><div class="cell-sub">${esc((it.artists || []).join(", "))}</div></div>
      <div>${it.genre ? genreChip(it.genre, it.subgenre) : `<span class="muted">Unbekannt</span>`}<small>${esc(GenreDB.why(it))}</small></div>
      <div class="btn-row">${it.genre && it.status !== "eingeordnet" ? `<button class="btn btn--sm" data-ok>${icon("check")}Passt</button>` : ""}<button class="btn btn--sm btn--ghost" data-set>${it.genre ? "Ändern" : "Genre wählen"}</button></div></div>`, 100);
  else list.innerHTML = `<p class="muted">Diese Playlist enthält keine Songs.</p>`;
  const take = async l => {
    const r = await api(`/api/genredb/job/${j.id}/accept`, { method: "POST", body: { rows: l } }), y = $("#main").scrollTop;
    toast(`${nOf(r.saved, "Genre", "Genres")} gespeichert`); renderGdb(box, await api(`/api/genredb/job/${j.id}`)); $("#main").scrollTop = y;
  };
  list.onclick = e => {
    const r = e.target.closest("[data-i]"), b = e.target.closest("button"); if (!r || !b) return;
    const it = j.items.find(x => x.i === +r.dataset.i);
    if ("ok" in b.dataset) { b.disabled = true; take([{ i: it.i, genre: it.genre, subgenre: it.subgenre }]).catch(x => { b.disabled = false; toast(x.message, "err"); }); }
    else if ("set" in b.dataset) GenreDB.pick(it.genre, it.subgenre, `${esc((it.artists || []).join(", "))} – ${esc(it.title)}`, (g, s) => take([{ i: it.i, genre: g, subgenre: s }]));
  };
  const all = $("#gdbTake", box); if (all) all.onclick = () => { all.disabled = true; take(ready.map(i => ({ i: i.i, genre: i.genre, subgenre: i.subgenre }))).catch(x => { all.disabled = false; toast(x.message, "err"); }); };
  $$("#gdbF button", box).forEach(b => b.onclick = () => { GenreDB.filter = b.dataset.f; renderGdb(box, j); });
  $("#gdbClose", box).onclick = () => { GenreDB.job = null; box.innerHTML = ""; route(); };
}

function trackLine(t, extra = "") {
  const g = t.genre ? genreChip(t.genre, t.subgenre) : "";
  return `<div class="li-row">${extra}
    <button class="icon-btn" ${playAttr(t)} title="Reinhören">${icon("play")}</button>
    ${t.cover ? `<img class="li-cover" src="${esc(t.cover)}" alt="" loading="lazy">` : `<div class="li-cover"></div>`}
    <div style="min-width:0"><div class="li-title">${esc(t.title)}</div><div class="cell-sub">${esc((t.artists || []).join(", ") || t.artist || "")}</div></div>
    <div class="li-genre">${g}${t.niche ? `<span class="cell-sub"> ${esc(t.niche)}</span>` : ""}</div></div>`;
}

/* Ziel einer Übertragung – für die Seite „Übertragen“ und die Karte in einer Playlist.
   T = { plats, src, srcId, srcName, count, dst, mode: "pl" | "exist" | "like", name } */
const atSvc = id => id === "local" ? "auf diesem PC" : `bei ${svcShort(SVC_NAME(id))}`;
const TransferTo = {
  prov: T => T.plats.find(p => p.id === T.dst),
  /* Was fehlt noch? Leer = kann losgehen */
  why(T) {
    const p = this.prov(T);
    if (!T.srcId) return T.src === "url" ? "Zuerst einen Link einfügen" : T.src === "link" ? "Kein Song ausgewählt" : "Zuerst eine Playlist wählen";
    if (T.src === T.dst && T.src !== "local") return "Quelle und Ziel sind derselbe Dienst";
    if (T.dst !== "local" && p && !p.can_write) return `${svcShort(p.name)} braucht noch das Recht, Playlists anzulegen`;
    if (T.mode === "exist" && !T.pick?.value) return "Zuerst eine Ziel-Playlist wählen";
    if (T.mode === "pl" && !T.name.trim()) return "Bitte einen Namen eingeben";
    if (T.src === "local" && T.dst === "local" && T.mode === "pl" && T.name.trim() === T.srcId) return "Bitte einen anderen Namen wählen. So heißt schon die Quelle";
    return "";
  },
  async draw(box, T, changed) {
    const p = this.prov(T), svc = T.dst !== "local", n = p ? svcShort(p.name) : "";
    T.pick = null;
    if (svc && p && !p.can_write) {
      box.innerHTML = `<div class="notice">${icon("key")}<div>${esc(n)} ist nur zum Lesen verbunden. Zum Anlegen fragt ${T.dst === "youtube" ? "Google" : esc(n)} dich einmal nach der Erlaubnis.</div><button class="btn btn--sm btn--primary">Schreibrecht erteilen</button></div>`;
      hydrateIcons(box); $("button", box).onclick = () => Login.start(p.id, true);
      return changed();
    }
    if (!svc && T.mode === "like") T.mode = "pl";
    const notes = [T.mode === "exist" ? "Was schon drin ist, wird übersprungen." : T.mode === "like" ? `Die Songs kommen zu deinen Lieblingssongs bei ${esc(n)}.` : "",
      T.dst === "youtube" ? "YouTube erlaubt etwa 60 bis 70 Songs am Tag. Den Rest überträgst du am nächsten Tag in die vorhandene Playlist." : T.dst === "soundcloud" && T.mode === "pl" ? "Wird privat angelegt, höchstens 500 Songs." : ""].filter(Boolean).join(" ");
    box.innerHTML = `<div><span class="l">Als</span><div class="segmented" role="group" aria-label="Als">${[["pl", "Neue Playlist"], ["exist", "Vorhandene"], ...(svc ? [["like", "Lieblingssongs"]] : [])].map(([k, l]) => `<button data-mode="${k}" class="${T.mode === k ? "on" : ""}">${l}</button>`).join("")}</div></div>
      ${T.mode === "pl" ? `<div class="grow"><label class="l" for="tName">Name</label><input class="input" id="tName" maxlength="150" value="${esc(T.name)}" autocomplete="off"></div>` : T.mode === "exist" ? `<div class="grow"><span class="l">Playlist</span><div id="tEx"></div></div>` : ""}${notes ? `<p class="note">${notes}</p>` : ""}`;
    $$("[data-mode]", box).forEach(b => b.onclick = () => { T.mode = b.dataset.mode; this.draw(box, T, changed); });
    const name = $("#tName", box); if (name) name.oninput = () => { T.name = name.value; T.named = true; changed(); };
    if (T.mode === "exist") {
      const pick = T.pick = picker($("#tEx", box), { placeholder: "Bitte wählen", onChange: changed }); pick.loading(); changed();
      const all = svc ? await api(`/api/platforms/${T.dst}/playlists`).catch(e => { toast(e.message, "err"); return []; }) : S.playlists.filter(x => x.origin === "lokal").map(x => ({ id: x.name, name: x.name, count: x.count }));
      if (T.pick !== pick) return;
      // eigene Playlists; auf diesem PC nicht die Quelle selbst
      const opts = all.filter(x => x.id !== "__liked__" && x.own !== false && !(!svc && T.src === "local" && x.id === T.srcId));
      pick.set(opts, (opts.find(x => x.name === T.srcName) || {}).id, false);
    }
    changed();
  },
  async start(T) {
    const body = { src: T.src, src_id: T.srcId, dst: T.dst, like: T.mode === "like", name: T.mode === "exist" ? T.pick.item.name : T.mode === "pl" ? T.name.trim() : "",
      dst_pid: T.mode === "exist" && T.dst !== "local" ? T.pick.value : "" };
    try { Transfer.job = (await api("/api/transfer", { method: "POST", body })).job; Object.assign(Transfer, { src: T.src, srcId: T.srcId }); pollTransfer(); }
    catch (e) { toast(e.message, "err"); }
  },
};
/* Fortschritt und Ergebnis der laufenden Übertragung im Kasten #tJob */
async function pollTransfer() {
  const box = $("#tJob"), id = Transfer.job; if (!box || !id) return;
  const j = await api(`/api/transfer/${id}`).catch(() => null);
  if (!j || id !== Transfer.job || !document.body.contains(box)) return;
  const run = !["done", "error", "cancelled"].includes(j.state), what = j.like ? "Lieblingssongs" : j.name, dst = atSvc(j.dst);
  if (run) {
    const l = { queued: "Startet …", genres: "Bestimme zuerst die Genres …", loading: `Lade Songs ${j.src === "url" || j.src === "link" ? "aus dem Link" : j.src === "local" ? "von diesem PC" : `von ${svcShort(SVC_NAME(j.src))}`} …`, matching: `Suche Songs ${dst} …`, adding: j.dst === "local" ? "Lege die Playlist an …" : "Füge sie hinzu …" }[j.state] || j.state;
    box.innerHTML = `<div class="prog"><div><b>${esc(l)}</b><span class="muted">${j.total ? `${j.done} von ${j.total}` : ""}</span><button class="btn btn--sm btn--ghost" id="tCancel">Abbrechen</button></div><i><b style="width:${j.total ? Math.round(j.done / j.total * 100) : 0}%"></b></i></div>`;
    $("#tCancel", box).onclick = () => api(`/api/transfer/${j.id}/cancel`, { method: "POST" });
    return setTimeout(pollTransfer, 700);
  }
  const ok = j.state === "done", skip = j.added != null ? j.found - j.added : 0;
  const head = !ok ? j.state === "error" ? "Das hat nicht geklappt" : "Abgebrochen" : j.added != null ? `${nSongs(j.added)} übernommen${skip ? `, ${skip} ${skip === 1 ? "war" : "waren"} schon drin` : ""}` : `${j.found.toLocaleString("de-DE")} von ${nSongs(j.total)} übertragen`;
  box.innerHTML = `<div class="done ${ok ? "" : "bad"}">${icon(ok ? "check" : "info")}<div><b>${head}</b><small>${ok ? `„${esc(what)}“ ${j.like ? "sind" : "ist"} jetzt ${esc(dst)}` : esc(j.error || "")}</small></div>
      ${ok && j.url ? `<a class="btn" href="${esc(j.url)}" target="_blank" rel="noopener">${icon("external")}Öffnen</a>` : ""}${ok && j.dst === "local" ? `<a class="btn" href="${plHref(j.name)}">Playlist ansehen</a>` : ""}<button class="btn btn--ghost" id="tClose">Fertig</button></div>
    ${j.stopped ? `<div class="notice">${icon("info")}<div><b>Vorzeitig gestoppt.</b> ${esc(j.stopped)}</div></div>` : ""}
    ${j.left?.length ? `<details class="sec"><summary><span class="c">${j.left.length}</span><span><b>Passten nicht mehr hinein</b><small>${esc(j.left_why)}</small></span>${icon("chevron")}</summary><div class="in">${j.left.map(m => `<div class="miss-row">${esc(m.artist)} – ${esc(m.title)}</div>`).join("")}</div></details>` : ""}
    ${j.missing?.length ? `<details class="sec"><summary><span class="c">${j.missing.length}</span><span><b>Nicht gefunden</b><small>Gibt es dort nicht oder heißt anders</small></span>${icon("chevron")}</summary><div class="in">${j.missing.map(m => `<div class="miss-row">${esc(m.artist)} – ${esc(m.title)}</div>`).join("")}</div></details>` : ""}`;
  hydrateIcons(box);
  $("#tClose", box).onclick = () => { Transfer.job = null; box.innerHTML = ""; };
  if (ok && j.dst === "local") refreshMeta(); else if (ok) delete SideSvc.pls[j.dst];
}

const fmtSize = b => b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
/* Bausteine der Einstellungen (Karte „opts“): links Name und Erklärung, rechts das Bedienelement.
   optS = Schalter, die ganze Zeile ist anklickbar; optSeg = Auswahl nebeneinander; fold = Klappbereich */
const optR = (title, hint = "", ctl = "", dis = false) => `<div class="r${dis ? " off" : ""}"><span>${title}${hint ? `<small>${hint}</small>` : ""}</span>${ctl}</div>`;
const optS = (title, hint, attr, on, dis = false) => `<label class="r${dis ? " off" : ""}"><span>${title}${hint ? `<small>${hint}</small>` : ""}</span><span class="switch"><input type="checkbox" ${attr} ${on ? "checked" : ""} ${dis ? "disabled" : ""}><span class="track"></span></span></label>`;
const optSeg = (attr, opts, cur) => `<div class="segmented" ${attr}>${opts.map(([v, l, t]) => `<button type="button" data-v="${v}" ${t ? `title="${esc(t)}"` : ""} class="${String(cur) === String(v) ? "on" : ""}">${l}</button>`).join("")}</div>`;
const fold = (title, sub, body, { n, id = "", open = false } = {}) => `<details class="sec" id="${id}" ${open ? "open" : ""}><summary>${n == null ? "" : `<span class="c">${n.toLocaleString("de-DE")}</span>`}<span><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span>${icon("chevron")}</summary><div class="in">${body}</div></details>`;
const fmtDate = ts => new Date(ts * 1000).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const KIND = { manuell: ["Manuell", "manual", "archive"], auto: ["Automatisch", "auto", "repeat"], "vor-wiederherstellung": ["Vor Wiederherstellung", "auto", "restore"] };

// Sicherung lebt unter Einstellungen › Sicherung (#backupBox); alte Links #/backup leiten dorthin um
Views.backup = async (main) => {
  if (main.id === "main") { Hist.replacing = true; location.replace("#/settings?tab=sicherung"); return; }
  const d = await api("/api/backups");
  const A = d.auto, h = t => `<div class="section-title">${t}</div>`, keep = [...new Set([3, 5, 7, 14, 30, 60, A.keep])].sort((a, b) => a - b);
  const when = A.interval === "off" ? "Zurzeit aus" : `${d.last_auto ? `Zuletzt ${relTime(d.last_auto)}${d.next_auto ? `, die nächste ${fmtDate(d.next_auto)}` : ""}` : "Die erste kommt innerhalb einer Stunde"}. Immer ohne deine Schlüssel`;
  main.innerHTML = `<div class="card opts">
      ${optR("Jetzt sichern", "Verlauf, Playlists, Genres und Exporte in einer einzigen Datei", `<label class="cons-check"><input type="checkbox" id="bKeys"><span>Schlüssel mitsichern</span></label><button class="btn btn--primary" id="bCreate">${icon("archive")}Sicherung erstellen</button>`)}
      ${optR("Von einem anderen PC holen", "Die Datei kommt in den Sicherungsordner, danach stellst du sie wieder her", `<button class="btn" id="bImport">${icon("upload")}Datei wählen</button>`)}
    </div>
    ${h("Automatisch sichern")}<div class="card opts">
      ${optR("Wie oft", when, optSeg(`id="baInt"`, [["off", "Aus"], ["daily", "Täglich"], ["weekly", "Wöchentlich"]], A.interval))}
      ${optR("Wie viele bleiben", "Ältere automatische Sicherungen räumt die App weg, eigene nie", `<select class="select" id="baKeep" aria-label="Wie viele Sicherungen bleiben">${keep.map(n => `<option value="${n}" ${n === A.keep ? "selected" : ""}>Die letzten ${n}</option>`).join("")}</select>`)}
      <div class="r r--wide"><span>Sicherungsordner<small>Zum Beispiel auf einer zweiten Platte. Gilt für neue Sicherungen, vorhandene bleiben, wo sie sind</small></span>
        <div class="rw"><input class="input" id="baDir" value="${esc(d.dir)}" aria-label="Sicherungsordner" spellcheck="false" autocomplete="off"><button class="btn" id="baDirSave">Übernehmen</button>${d.custom_dir ? `<button class="btn btn--ghost" id="baDirReset" title="Zurück zum Ordner in deinen App-Daten">Standard</button>` : ""}<button class="btn btn--ghost" id="bFolder">${icon("folder")}Öffnen</button></div></div>
    </div>
    ${h(`Vorhandene Sicherungen <small>${d.items.length || ""}</small>`)}
    ${d.items.length ? `<div class="card opts">${d.items.map(b => { const [kn, kc, ki] = KIND[b.kind] || KIND.manuell; return `<div class="r"><span class="b-ico ${kc}">${icon(ki)}</span>
        <span title="${esc(b.name)}">${fmtDate(b.created)}<small>${kn}${b.includes_keys ? ", mit Schlüsseln" : ""} · ${nSongs(b.stats.recognitions)}, ${nOf(b.stats.playlists, "Playlist", "Playlists")} · ${esc(b.host)} · ${fmtSize(b.size)}</small></span>
        <button class="btn btn--sm" data-restore="${esc(b.name)}">Wiederherstellen</button><button class="icon-btn" data-saveas="${esc(b.name)}" title="Kopie speichern unter …" aria-label="Kopie speichern unter">${icon("download")}</button><button class="icon-btn" data-del="${esc(b.name)}" title="Löschen" aria-label="Sicherung löschen">${icon("trash")}</button></div>`; }).join("")}</div>`
      : `<p class="note">Noch keine. Erstelle die erste oder hole eine Datei vom alten PC.</p>`}`;
  hydrateIcons(main);
  $("#bCreate").onclick = async () => {
    $("#bCreate").disabled = true;
    try { const r = await api("/api/backups", { method: "POST", body: { include_keys: $("#bKeys").checked } }); toast(`Gesichert: ${r.name}`); Views.backup(main); }
    catch (e) { toast(e.message, "err"); $("#bCreate").disabled = false; }
  };
  $("#bFolder").onclick = () => api("/api/backups/open-folder", { method: "POST" }).catch(e => toast(e.message, "err"));
  const baSave = async (body, msg) => { try { await api("/api/backups/auto", { method: "POST", body }); toast(msg); Views.backup(main); } catch (e) { toast(e.message, "err"); } };
  $$("#baInt button").forEach(b => b.onclick = () => baSave({ interval: b.dataset.v }, b.dataset.v === "off" ? "Automatische Sicherung aus" : `Automatisch ${b.textContent.toLowerCase()} sichern`));
  $("#baKeep").onchange = e => baSave({ keep: +e.target.value }, `Es bleiben die letzten ${e.target.value} automatischen Sicherungen`);
  $("#baDirSave").onclick = () => baSave({ folder: $("#baDir").value.trim() }, "Sicherungsordner gespeichert");
  $("#baDirReset")?.addEventListener("click", () => baSave({ folder: "" }, "Standard-Ordner"));
  $("#bImport").onclick = () => $("#fileInput").click();
  $("#fileInput").onchange = async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try {
      const r = await fetch("/api/backups/upload", { method: "POST", headers: { "X-Filename": f.name }, body: f });
      const j = await r.json(); if (!r.ok) throw new Error(j.detail || "Import fehlgeschlagen");
      toast("Importiert – jetzt wiederherstellen"); await Views.backup(main); restoreDialog(j, main);
    } catch (err) { toast(err.message, "err"); }
  };
  $$("[data-saveas]").forEach(b => b.onclick = async () => {
    try { const r = await api(`/api/backups/${enc(b.dataset.saveas)}/save-as`, { method: "POST" }); if (r.path) toast(`Gespeichert: ${r.path}`); }
    catch (e) { toast(e.message, "err"); }
  });
  $$("[data-restore]").forEach(b => b.onclick = () => restoreDialog(d.items.find(x => x.name === b.dataset.restore), main));
  $$("[data-del]").forEach(b => b.onclick = () => modal({
    title: "Sicherung löschen?", text: esc(b.dataset.del), confirm: "Löschen", danger: true,
    onConfirm: async () => { await api(`/api/backups/${enc(b.dataset.del)}`, { method: "DELETE" }); toast("Gelöscht"); Views.backup(main); },
  }));
};

function restoreDialog(b, main) {
  modal({
    title: "Sicherung wiederherstellen",
    text: `Vom ${fmtDate(b.created)} · ${esc(b.host)} · ${b.stats.recognitions} Songs, ${b.stats.playlists} Playlists`,
    body: `
      <label class="choice"><input type="radio" name="rmode" value="replace" checked><div><b>Ersetzen</b><span>Der aktuelle Stand wird durch das Backup ersetzt – richtig für einen neu aufgesetzten Rechner.</span></div></label>
      <label class="choice"><input type="radio" name="rmode" value="merge"><div><b>Zusammenführen</b><span>Songs und Playlists aus dem Backup kommen dazu, nichts geht verloren, nichts wird doppelt.</span></div></label>
      ${b.includes_keys ? `<label class="check" style="margin-top:4px"><input type="checkbox" id="rKeys" checked> Gesicherte Schlüssel übernehmen</label>` : ""}
      <div class="cell-sub">${icon("info")} Der jetzige Stand wird vorher automatisch gesichert.</div>`,
    confirm: "Wiederherstellen",
    onConfirm: async box => {
      const mode = $("input[name=rmode]:checked", box).value;
      const r = await api("/api/backups/restore", { method: "POST", body: { name: b.name, mode, restore_keys: !!$("#rKeys", box)?.checked } });
      toast(`Wiederhergestellt: ${r.stats.recognitions} Songs, ${r.stats.playlists} Playlists${r.keys_restored ? `, ${r.keys_restored} Keys` : ""}`);
      S.listen.current = null; await refreshMeta(); Views.backup(main);
    },
  });
}

/* ---------- Updates */
const Update = {
  info: null,
  async check(force = false, prompt = true) {
    try { this.info = await api(`/api/update${force ? "?force=true" : ""}`); } catch { return null; }
    const pill = $("#updatePill");
    if (pill) {
      pill.classList.toggle("hidden", !this.info.available);
      $("#updateVer").textContent = this.info.latest || "";
    }
    if (!force && prompt) this.maybePrompt();
    this.watch();          // läuft schon ein Update (z. B. nach Neuladen der Oberfläche)? -> Status zeigen
    return this.info;
  },
  // Fortschritt: Balken im Dialog + Status in der Seitenleiste („Lädt … 42 %“), solange ein Update läuft
  RUN: ["sicherung", "laden", "pruefen", "installieren"],
  async watch() {
    if (this.watching) return;
    this.watching = true;
    try {
      for (;;) {
        let p = null;
        try { p = await api("/api/update/progress"); } catch { /* Server startet neu */ }
        this.showProgress(p);
        if (!p || !this.RUN.includes(p.phase)) break;
        await new Promise(r => setTimeout(r, 400));
      }
    } finally { this.watching = false; }
  },
  showProgress(p) {
    const run = p && this.RUN.includes(p.phase), pct = p?.percent;
    const mb = n => (n / 1048576).toFixed(1).replace(".", ",");
    const detail = p?.phase === "laden" && p.total ? `${mb(p.done || 0)} von ${mb(p.total)} MB` : "";
    const pill = $("#updatePill");
    if (pill) {
      pill.classList.toggle("update-pill--run", !!run);
      pill.style.setProperty("--p", `${pct ?? 0}%`);
      if (run) {
        pill.classList.remove("hidden");
        $("span", pill).textContent = p.phase === "laden" ? "Update lädt …" : p.text.replace(/ …$/, "") + " …";
        $("#updateVer").textContent = pct != null && p.phase === "laden" ? `${pct} %` : "";
        pill.title = [p.text, detail].filter(Boolean).join(" – ");
      } else {
        $("span", pill).textContent = p?.phase === "fertig" ? "Update bereit" : "Update verfügbar";
        $("#updateVer").textContent = this.info?.latest || "";
        pill.title = "";
        if (!this.info?.available && p?.phase !== "fertig") pill.classList.add("hidden");
      }
    }
    const box = $("#updProg");
    if (box && p?.phase && p.phase !== "vorbereiten") {
      box.classList.remove("hidden");
      box.classList.toggle("upd-prog--err", p.phase === "fehler");
      box.classList.toggle("upd-prog--busy", run && pct == null);
      $(".upd-bar b", box).style.width = `${p.phase === "fehler" ? 100 : pct ?? 0}%`;
      $(".upd-ptext", box).innerHTML = `<span>${esc(p.phase === "fehler" ? p.error || p.text : p.text)}</span><span class="num">${esc(detail)}${pct != null && p.phase === "laden" ? ` · ${pct} %` : ""}</span>`;
      box.setAttribute("aria-valuenow", String(pct ?? 0));
    }
  },
  html(u) {
    if (!u) return "";
    const state = !u.configured ? `<span class="acc-badge">Update-Quelle noch nicht eingerichtet</span>`
      : u.error && /Prozessor/.test(u.error) ? `<span class="acc-badge warn">Nicht für diesen Rechner</span>`
      : u.error ? `<span class="acc-badge warn">Prüfung fehlgeschlagen</span>`
      : u.available ? `<span class="acc-badge warn">${icon("download")}${esc(u.latest)} verfügbar</span>`
      : `<span class="acc-badge ok">${icon("check")}Aktuell</span>`;
    const info = [u.system && `System: ${esc(u.system)}`, u.configured && `Quelle: ${esc(u.repo)}`, u.checked && `geprüft ${relTime(u.checked)}`, u.error && esc(u.error)].filter(Boolean).join(" · ");
    return `<div class="card opts"><div class="r"><span>SH-Tunebridge ${esc(u.current)} ${state}<small>${info}${u.dev ? `<br>Entwicklerinstallation, Updates kommen hier per <span class="path">git pull</span>` : ""}</small></span>
        <button class="btn" id="updCheck">${icon("restore")}Jetzt prüfen</button>${u.available && !u.dev ? `<button class="btn btn--primary" id="updGo">${icon("download")}Update ansehen</button>` : ""}</div></div>
      ${u.skipped?.length ? `<div class="notice">${icon("info")}<div><b>Unsignierte Version ignoriert:</b> ${u.skipped.map(esc).join(", ")}. Sie stammt nicht vom Herausgeber und wird nicht installiert.</div></div>` : ""}
      <p class="note">Installiert werden nur signierte Versionen, und nur wenn du zustimmst. Vorher sichert die App deine Daten.</p>`;
  },
  bind(main) {
    $("#updCheck")?.addEventListener("click", async () => { await this.check(true); Views.settings(main); toast(this.info?.available ? `Update ${this.info.latest} verfügbar` : "Du hast die neueste Version"); });
    $("#updGo")?.addEventListener("click", () => this.dialog());
  },
  // Mittiger Hinweis, sobald ein Update da ist: „Später“ oder „Jetzt aktualisieren“ (lädt, installiert, startet neu)
  SNOOZE_H: 12,
  snoozed(tag) {
    const v = store.get("updSnooze", {}); return v.tag === tag && Date.now() - v.t < this.SNOOZE_H * 3600e3;
  },
  maybePrompt() {
    const u = this.info;
    if (u?.available && !u.dev && !this.snoozed(u.latest) && !$("#modal").classList.contains("open")) this.dialog();
  },
  async dialog() {
    const u = this.info, tag = u.latest;
    const manual = u.kind === "download";  // Windows/macOS: geprüfte Datei landet in „Downloads“
    const steps = manual
      ? [["prep", "Signatur prüfen"], ["inst", "Herunterladen & Prüfsumme vergleichen (vorher wird gesichert)"]]
      : [["prep", "Herunterladen & Signatur prüfen"], ["inst", "Installieren (vorher wird gesichert)"], ["rest", "Neu starten"]];
    modal({
      title: "Update verfügbar",
      text: `SH-Tunebridge <b>${esc(tag)}</b> ist da – du hast ${esc(u.current)}.`,
      body: `${u.swap_failed ? `<div class="notice">${icon("info")}<div>Der letzte Update-Versuch konnte die Programmdateien nicht austauschen – es läuft noch ${esc(u.current)}.
          Grund: <span class="path">${esc(u.swap_failed)}</span><br>Einfach erneut versuchen; klappt es wieder nicht, das Setup von der
          <a href="https://github.com/Bigsmoke002/SH-Tunebridge/releases/latest" target="_blank" rel="noopener">Release-Seite</a> laden und ausführen – deine Daten bleiben erhalten.</div></div>` : ""}<div id="updBody"><div class="notes" id="updNotes">${skeletonRows(2)}</div></div>
        <div class="upd-steps hidden" id="updSteps">${steps.map(([k, l]) => `<div class="upd-step" data-step="${k}"><span class="upd-dot"></span>${l}</div>`).join("")}</div>
        <div class="upd-prog hidden" id="updProg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Fortschritt des Updates"><div class="upd-bar"><b></b></div><div class="upd-ptext"></div></div>`,
      confirm: manual ? "Herunterladen" : "Jetzt aktualisieren", cancel: "Später", sticky: true,
      onCancel: () => { store.set("updSnooze", { tag, t: Date.now() }); toast(`Erinnerung in ${this.SNOOZE_H} Stunden – oder jederzeit über „Update verfügbar“ links unten`); },
      onConfirm: async () => {
        const step = (k, st) => { const el = $(`[data-step=${k}]`); if (el) el.dataset.state = st; };
        $("#updSteps").classList.remove("hidden");
        $("[data-m=cancel]").disabled = true;
        const ok = $("[data-m=ok]");
        try {
          ok.textContent = "Aktualisiere …";
          step("prep", "run"); await this.prepared; step("prep", "done");
          step("inst", "run");
          const inst = api("/api/update/install", { method: "POST" });
          setTimeout(() => this.watch(), 150);
          const done = await inst; step("inst", "done");
          this.showProgress(await api("/api/update/progress").catch(() => null));
          if (manual) {
            setTimeout(() => modal({ title: "Update heruntergeladen", text: `Geprüft und gespeichert: <span class="path">${esc(done.downloaded)}</span><br>
              Bitte SH-Tunebridge schließen und die neue Version installieren bzw. entpacken – deine Daten bleiben erhalten.`, cancel: null, onConfirm: async () => {} }), 50);
            return;
          }
          step("rest", "run");
          await api("/api/update/restart", { method: "POST" });
          document.body.innerHTML = `<div class="restarting"><div class="spinner"></div><h3>SH-Tunebridge ${esc(tag)} startet …</h3><p>Das Fenster öffnet sich gleich neu.</p></div>`;
        } catch (e) {
          $$(".upd-step[data-state=run]").forEach(el => el.dataset.state = "err");
          $("[data-m=cancel]").disabled = false; ok.textContent = "Erneut versuchen";
          throw e;
        }
        throw Object.assign(new Error(""), { silent: true });
      },
    });
    // Schon beim Öffnen im Hintergrund laden & prüfen -> „Jetzt aktualisieren“ geht danach schnell
    this.prepared = api("/api/update/prepare", { method: "POST", body: { tag } });
    try {
      const p = await this.prepared;
      const n = $("#updNotes"); if (n) n.innerHTML = `<div class="upd-verified">${icon("check")} Signatur geprüft – stammt vom Herausgeber</div>${esc(p.notes || "Keine Beschreibung.").replace(/\n/g, "<br>")}`;
    } catch (e) {
      const n = $("#updNotes"); if (n) n.innerHTML = `<div class="notice">${icon("info")}<div>${esc(e.message)}</div></div>`;
      const ok = $("[data-m=ok]"); if (ok) ok.disabled = true;
    }
  },
};

/* ---------- Einstellungen */
const SETTING_HINTS = {
  LASTFM_API_KEY: `Für Genres & ähnliche Songs. Kostenlos: <a href="https://www.last.fm/api/account/create" target="_blank" rel="noopener">last.fm/api</a>`,
  AUDD_API_TOKEN: `Zweite Erkennung. <a href="https://dashboard.audd.io" target="_blank" rel="noopener">dashboard.audd.io</a>`,
  ACRCLOUD_HOST: `z. B. identify-eu-west-1.acrcloud.com · <a href="https://console.acrcloud.com" target="_blank" rel="noopener">console.acrcloud.com</a>`,
  ACRCLOUD_ACCESS_KEY: "Aus dem ACRCloud-Projekt",
  ACRCLOUD_ACCESS_SECRET: "Aus dem ACRCloud-Projekt",
  LLM_URL: "OpenAI-kompatibel, z. B. http://127.0.0.1:8080/v1 (llama.cpp-Server)",
  LLM_MODEL: "Optional – Modellname für den Server",
  YOUTUBE_OAUTH_CLIENT_ID: `Für den YouTube-Login (Lesen; Schreibrecht erst beim Übertragen). Desktop-App-Client in der <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Google Cloud Console</a> – geführt geht es unter Dienste › Konten`,
  YOUTUBE_OAUTH_CLIENT_SECRET: "Gehört zur YouTube-Client-ID oben",
  SOUNDCLOUD_CLIENT_ID: `Für den SoundCloud-Login (Lesen und Übertragen, Artist Pro nötig). Redirect-URI: http://127.0.0.1:8765/api/oauth/soundcloud/callback`,
  SOUNDCLOUD_CLIENT_SECRET: "Gehört zur SoundCloud-Client-ID oben",
  SPOTIFY_CLIENT_ID: `Aus deiner eigenen Spotify-App. <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com</a>`,
  LASTFM_SHARED_SECRET: "Für die Anmeldung bei Last.fm. Steht neben dem API-Key",
  DISCOGS_TOKEN: `Mehr Angaben beim Stöbern. <a href="https://www.discogs.com/settings/developers" target="_blank" rel="noopener">discogs.com</a>`,
  YOUTUBE_API_KEY: "Für Kanal-Links und lange YouTube-Listen",
};
/* ---------- Eigene Schlüssel (Dienste › Konten): geführt holen, aus der Zwischenablage nehmen oder von Hand eintragen.
   auto = die App öffnet die Seite des Anbieters in einem eigenen Fenster und liest dort nur den Schlüssel ab. */
const KEYS = [
  { id: "lastfm", name: "Last.fm", use: "Genres und ähnliche Songs", keys: ["LASTFM_API_KEY"], auto: true, url: "https://www.last.fm/api/account/create" },
  { id: "discogs", name: "Discogs", use: "Mehr Angaben beim Stöbern", keys: ["DISCOGS_TOKEN"], url: "https://www.discogs.com/settings/developers",
    how: "Bei Discogs anmelden, auf der Seite „Generate new token“ anklicken und den Token hier einfügen. Kostenlos." },
  { id: "youtube", name: "YouTube-Schlüssel", use: "Kanal-Links und lange YouTube-Listen", keys: ["YOUTUBE_API_KEY"], url: "https://console.cloud.google.com/apis/credentials",
    how: "In der Google Cloud Console „Anmeldedaten erstellen“ und dann „API-Schlüssel“ wählen. Die „YouTube Data API v3“ muss im selben Projekt eingeschaltet sein. Kostenlos." },
  { id: "audd", name: "AudD", use: "Zweite Erkennung", keys: ["AUDD_API_TOKEN"], auto: true, url: "https://dashboard.audd.io/" },
  { id: "acrcloud", name: "ACRCloud", use: "Dritte Erkennung", keys: ["ACRCLOUD_HOST", "ACRCLOUD_ACCESS_KEY", "ACRCLOUD_ACCESS_SECRET"], auto: true, url: "https://console.acrcloud.com/" },
];
const Connect = {
  timer: 0, busy: new Set(), list: [], sets: [], no: "",
  async load() { [this.list, this.sets] = await Promise.all([api("/api/connect"), api("/api/settings")]); this.mark(); },
  mark() { this.busy = new Set(this.list.filter(a => ["waiting", "partial", "checking", "browser"].includes(a.session?.state)).map(a => a.id)); },
  has(K) { return K.keys.filter(k => this.sets.find(s => s.key === k)?.set).length; },
  row(K) {
    const ses = this.list.find(a => a.id === K.id)?.session || {}, live = this.busy.has(K.id), n = this.has(K), all = n === K.keys.length;
    const found = Object.keys(ses.found || {}).length;
    return `<div class="acr" data-kid="${K.id}"><span class="svi" style="--pc:var(--accent)">${icon("key")}</span><div><b>${esc(K.name)}</b><small class="${live ? "on" : ""}" ${live ? 'role="status"' : ""}>${esc(live || ses.state === "closed" ? ses.message || "Warte auf deine Anmeldung" : K.use)}</small></div>
      <span class="cap">${live ? found ? `${found} von ${K.keys.length} gefunden` : "Fenster offen" : all ? "Eingetragen" : n ? "Unvollständig" : "Fehlt"}</span>
      <button class="btn" data-k="${live ? "clip" : all ? K.auto ? "test" : "edit" : K.auto ? "get" : "edit"}">${live ? "Schon kopiert" : all ? K.auto ? "Prüfen" : "Ändern" : "Einrichten"}</button>
      <button class="icon-btn" data-k="more" aria-label="Mehr zu ${esc(K.name)}" aria-haspopup="menu" aria-expanded="false">${icon("chevron")}</button></div>`;
  },
  draw() { const box = $("#keyRows"); if (box) { box.innerHTML = KEYS.map(K => this.row(K)).join(""); hydrateIcons(box); } },
  bind(box) {
    box.onclick = async e => {
      const b = e.target.closest("[data-k]"); if (!b) return;
      const K = KEYS.find(k => k.id === b.closest("[data-kid]").dataset.kid), a = b.dataset.k, n = this.has(K);
      if (a === "more") return CtxMenu.menu(b, [
        K.auto && (n || this.busy.has(K.id)) && { label: this.busy.has(K.id) ? "Fenster noch einmal öffnen" : "Neu holen", icon: "external", run: () => this.get(K) },
        { label: "Von Hand eintragen", icon: "pencil", run: () => this.edit(K) },
        K.auto && { label: "Aus der Zwischenablage übernehmen", icon: "copy", run: () => this.clip(K, true) },
        "-", n && { label: "Schlüssel löschen", icon: "trash", bad: true, run: () => this.drop(K) }]);
      if (a === "test") {
        b.disabled = true; const r = await api(`/api/connect/${K.id}/test`, { method: "POST" }).catch(err => ({ ok: false, message: err.message }));
        b.disabled = false; return toast(r.message, r.ok === false ? "err" : "ok");
      }
      ({ get: this.get, edit: this.edit, clip: k => this.clip(k, true) })[a].call(this, K);
    };
    this.draw(); if (this.busy.size) this.poll();
  },
  async get(K) {
    try {
      const r = await api(`/api/connect/${K.id}`, { method: "POST" });
      if (r.mode === "browser") toast("Im Browser geöffnet. Kopiere den Schlüssel, die App erkennt ihn");
      this.busy.add(K.id); this.poll();
    } catch (e) { toast(e.message, "err"); }
  },
  async poll() {
    clearTimeout(this.timer);
    const was = new Set(this.busy), old = JSON.stringify(this.list), l = await api("/api/connect").catch(() => null);
    if (l) { this.list = l; this.mark(); }
    const ok = this.list.filter(a => was.has(a.id) && a.session?.state === "saved" && a.connected);
    if (ok.length) { this.sets = await api("/api/settings").catch(() => this.sets); ok.forEach(a => toast(`${a.name} ist eingetragen`)); refreshMeta(); }
    if (JSON.stringify(this.list) !== old || ok.length) this.draw();
    if (this.busy.size) this.timer = setTimeout(() => this.poll(), 1200);
  },
  async clip(K, manual = false) {
    const r = await api(`/api/connect/${K.id}/clipboard`, { method: "POST" }).catch(() => ({ found: {} })), found = Object.entries(r.found || {}), sig = JSON.stringify(found);
    if (!found.length) return manual ? toast(`In der Zwischenablage ist kein Schlüssel von ${K.name}`, "err") : null;
    if (!manual && sig === this.no) return;                 // schon einmal abgelehnt: nicht bei jedem Fensterwechsel fragen
    if (!await ask({ title: `Schlüssel von ${K.name} gefunden`, text: found.map(([, v]) => `<span class="path">${esc(v)}</span>`).join("<br>"), confirm: "Prüfen und übernehmen" })) { this.no = sig; return; }
    try { toast((await api(`/api/connect/${K.id}/accept`, { method: "POST" })).message || "Übernommen"); } catch (e) { return toast(e.message, "err"); }
    await this.load(); this.draw(); refreshMeta();
  },
  edit(K) {
    const f = K.keys.map(k => this.sets.find(s => s.key === k)).filter(Boolean);
    modal({ title: `${K.name} von Hand eintragen`, confirm: "Speichern", cancel: "Abbrechen",
      body: `<p class="wz-text">${esc(K.how || "Auf der Seite des Anbieters anmelden, den Schlüssel kopieren und hier einfügen.")}</p><a class="btn btn--sm wz-link" href="${esc(K.url)}" target="_blank" rel="noopener">${icon("external")}Seite öffnen</a>
        ${f.map(s => `<label class="wz-field"><span>${esc(s.label)}</span><input class="input" data-key="${s.key}" type="${s.secret ? "password" : "text"}" placeholder="${esc(s.set ? s.value : "")}" autocomplete="off" spellcheck="false"></label>`).join("")}
        <p class="note">Gespeichert nur auf diesem PC, in deiner Konfigurationsdatei.</p>`,
      onConfirm: async box => {
        const put = $$("[data-key]", box).filter(i => i.value.trim());
        if (!put.length) { toast("Bitte den Schlüssel einfügen", "err"); throw { silent: true }; }
        for (const i of put) await api("/api/settings", { method: "POST", body: { key: i.dataset.key, value: i.value.trim() } });
        await this.load(); this.draw(); refreshMeta();
        if (!K.auto || this.has(K) < K.keys.length) return toast("Gespeichert");
        const r = await api(`/api/connect/${K.id}/test`, { method: "POST" }).catch(e => ({ ok: false, message: e.message })); toast(r.message, r.ok === false ? "err" : "ok");
      } });
  },
  async drop(K) {
    if (!await ask({ title: `Schlüssel von ${K.name} löschen?`, text: `Er wird von diesem PC gelöscht. „${esc(K.use)}“ geht dann nicht mehr, bis du wieder einen einträgst.`, confirm: "Löschen", danger: true })) return;
    for (const k of K.keys) await api("/api/settings", { method: "POST", body: { key: k, value: "" } });
    await this.load(); this.draw(); refreshMeta(); toast("Schlüssel gelöscht");
  },
};
// Zurück im Fenster nach dem Kopieren: Zwischenablage prüfen, aber nur während gerade ein Schlüssel geholt wird
window.addEventListener("focus", () => KEYS.forEach(K => { if (Connect.busy.has(K.id)) Connect.clip(K); }));

/* ---------- Lokales LLM */
const fmtGB = b => `${(b / 1e9).toFixed(1)} GB`;
const LLM = {
  timer: null,
  fits(m, o) {
    const s = o.settings;
    if (s.device === "gpu") {
      const g = o.gpus.find(x => x.id === s.gpu) || o.gpus[0];
      if (!g) return null;
      return g.vram_gb < m.need_gb ? "low" : g.free_gb < m.need_gb ? "busy" : "ok";
    }
    return o.ram.total >= m.need_gb + 4 ? "ok" : "low";
  },
  jobText(j) {
    if (!j) return "";
    if (j.state === "downloading") return `${fmtGB(j.done)} von ${fmtGB(j.total)}${j.speed ? ` · ${(j.speed / 1e6).toFixed(1)} MB/s · noch ~${fmtTime(Math.max(0, (j.total - j.done) / j.speed))}` : ""}`;
    return ({ queued: "Startet …", resuming: "Setzt Download fort (prüfe vorhandenen Teil) …", verifying: "Prüfe Datei …",
      error: j.error || "Fehler", cancelled: "Pausiert – Fortsetzen lädt dort weiter, wo aufgehört wurde" })[j.state] || "";
  },
  card(m, o) {
    const s = o.settings, active = s.model === m.id, j = m.job, busy = j && ["queued", "downloading", "resuming", "verifying"].includes(j.state);
    const fit = this.fits(m, o), pct = j && j.total ? Math.round(j.done / j.total * 100) : 0;
    const need = s.device === "gpu" ? `ab ${m.need_gb} GB Grafikspeicher` : `ab ${m.need_gb + 4} GB Arbeitsspeicher`;
    let action;
    if (m.downloaded) action = active && s.enabled ? `<span class="acc-badge ok">${icon("check")}Aktiv</span>`
      : `<button class="btn btn--sm btn--primary" data-use="${m.id}">Verwenden</button>`;
    else if (busy) action = `<button class="btn btn--sm" data-cancel="${m.id}">Pausieren</button>`;
    else action = `<button class="btn btn--sm ${j?.state === "cancelled" ? "btn--primary" : ""}" data-dl="${m.id}">${icon("download")}${j?.state === "cancelled" ? "Fortsetzen" : "Herunterladen"}</button>`;
    return `<div class="card llm-model ${active && s.enabled ? "active" : ""}" data-model="${m.id}">
      <div class="llm-name">${esc(m.name)}<small>${esc(m.tier)}, ${fmtGB(m.size)}</small></div>
      <div class="llm-desc">${esc(m.desc)}</div>
      <div class="llm-score" title="Test: 30 Songs mit eindeutigem Untergenre"><span class="meter"><b style="width:${Math.round(m.score / 30 * 100)}%"></b></span>${m.score} von 30 richtig</div>
      <div class="llm-need ${fit && fit !== "ok" ? "low" : ""}">${fit && fit !== "ok" ? icon("info") : ""}<span>${fit === "low" ? `Zu groß, braucht ${need}` : fit === "busy" ? `Der Grafikspeicher ist gerade belegt, nötig ${need}` : `Läuft ${need}${s.device === "gpu" ? "" : `, je Song etwa ${String(m.cpu_s).replace(".", ",")} s`}`}</span></div>
      ${busy || j?.state === "cancelled" || j?.state === "error" ? `<div class="llm-bar"><div style="width:${pct}%"></div></div><div class="llm-job ${j.state === "error" ? "err" : ""}">${esc(this.jobText(j))}</div>` : ""}
      <div class="llm-actions">${action}${m.downloaded ? `<button class="icon-btn" data-del="${m.id}" title="Modell löschen" aria-label="Modell löschen">${icon("trash")}</button>` : ""}</div>
    </div>`;
  },
  serverText(o) {
    const sv = o.server, s = o.settings;
    if (!s.enabled) return "Aus. Untergenres kommen nur aus Tags";
    const name = o.models.find(m => m.id === s.model)?.name;
    if (!o.models.find(m => m.id === s.model)?.downloaded) return `${name} wird noch heruntergeladen …`;
    const rt = o.runtime[s.device];
    if (!rt.installed) return rt.job?.state === "error" ? `Laufzeit: ${rt.job.error}` : "Lade das Programm, das die KI ausführt (llama.cpp) …";
    return ({ running: `Läuft: ${name} auf ${s.device === "gpu" ? "der Grafikkarte" : "dem Prozessor"}`, starting: `Startet ${name} …`,
      error: sv.error || "Fehler", stopped: `Bereit. Startet bei Bedarf und beendet sich nach ${s.idle_minutes} Minuten ohne Nutzung` })[sv.state] || sv.state;
  },
  html(o) {
    const s = o.settings, gpuRt = o.runtime.gpu, gpu = s.device === "gpu";
    const where = !gpu ? `${o.cores} Kerne, ${o.ram.total} GB Arbeitsspeicher, davon ${o.ram.available} GB frei`
      : !gpuRt.installed ? (gpuRt.job?.state === "error" ? esc(gpuRt.job.error) : "Lade die Vulkan-Laufzeit, um Grafikkarten zu erkennen …")
      : o.gpus.length ? "Deutlich schneller, wenn der Grafikspeicher reicht" : `<span class="bad">Keine passende Grafikkarte gefunden (Vulkan). Bitte den Prozessor nehmen</span>`;
    return `<div class="card opts">
        ${optS("KI auf diesem PC verwenden", `<span id="llmStatus">${esc(this.serverText(o))}</span>`, `id="llmOn"`, s.enabled)}
        ${optR("Ausführen auf", where, `${gpu && gpuRt.installed && o.gpus.length ? `<select class="select" id="llmGpu" aria-label="Grafikkarte">${o.gpus.map(g => `<option value="${g.id}" ${g.id === s.gpu ? "selected" : ""}>${esc(g.name)}, ${g.free_gb} von ${g.vram_gb} GB frei</option>`).join("")}</select>` : ""}${optSeg(`id="llmDev"`, [["cpu", "Prozessor"], ["gpu", "Grafikkarte"]], s.device)}`)}
        ${s.enabled ? optR("Testen", "Fragt das Modell nach einem bekannten Song", `${o.server.state === "running" ? `<button class="btn btn--ghost" id="llmStop">Stoppen</button>` : ""}<button class="btn" id="llmTest">Testen</button>`) : ""}
      </div>
      <div class="llm-models">${o.models.map(m => this.card(m, o)).join("")}</div>
      <p class="note">Downloads laufen im Hintergrund weiter, auch wenn du die Seite wechselst. Ordner: <span class="path">${esc(o.dir)}</span>, ${o.disk_free_gb} GB frei. Modelle: Gemma 3 von Google (Gemma-Lizenz), ausgeführt mit llama.cpp ${esc(o.runtime.cpu.build)}.</p>`;
  },
  async render(box) {
    let o;
    try { o = await api("/api/llm"); } catch { return; }
    if (!document.body.contains(box)) return;
    const sig = JSON.stringify(o, (k, v) => k === "speed" || k === "available" || k === "idle_for" || k === "disk_free_gb" ? undefined : k === "done" ? Math.round(v / 5e7) : v);
    if (box.dataset.sig !== sig) { box.dataset.sig = sig; box.innerHTML = this.html(o); this.bind(box, o); hydrateIcons(box); }
    else $$("[data-model]", box).forEach(c => { const m = o.models.find(x => x.id === c.dataset.model), t = $(".llm-job", c); if (t && m.job) t.textContent = this.jobText(m.job); });
    const active = o.models.some(m => m.job && ["queued", "downloading", "resuming", "verifying"].includes(m.job.state))
      || Object.values(o.runtime).some(r => r.job && ["queued", "downloading", "resuming", "verifying"].includes(r.job.state)) || o.server.state === "starting";
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.render(box), active ? 1000 : 5000);
  },
  async set(box, patch) {
    try { await api("/api/llm/settings", { method: "POST", body: patch }); } catch (e) { toast(e.message, "err"); }
    this.render(box);
  },
  // Gemma-Lizenz: vor Download/Nutzung einmal bestätigen (Bedingungen von Google, u. a. Verbotene-Nutzung-Richtlinie)
  async terms(o) {
    if (o.settings.terms_accepted) return true;
    const ok = await ask({ title: "Nutzungsbedingungen der Modelle", confirm: "Zustimmen", cancel: "Abbrechen",
      text: "Die drei Modelle sind Gemma 3 von Google.",
      body: `<div class="privacy-note"><p>Mit dem Herunterladen und Nutzen stimmst du den <a href="${esc(o.terms_url)}" target="_blank" rel="noopener">Gemma-Nutzungsbedingungen</a>
        und der <a href="${esc(o.policy_url)}" target="_blank" rel="noopener">Richtlinie zur verbotenen Nutzung</a> zu.</p>
        <p class="muted">Das Modell läuft komplett auf deinem Rechner – es werden keine Daten an Google oder andere gesendet. Geladen wird einmalig von Hugging Face.</p></div>` });
    if (!ok) return false;
    await api("/api/llm/settings", { method: "POST", body: { terms_accepted: true } });
    o.settings.terms_accepted = true;
    return true;
  },
  bind(box, o) {
    $("#llmOn", box).onchange = async e => {
      if (e.target.checked && !(await this.terms(o))) { e.target.checked = false; return; }
      const m = o.models.find(x => x.id === o.settings.model);
      if (e.target.checked && !m.downloaded && !m.job) api(`/api/llm/models/${m.id}/download`, { method: "POST" });
      this.set(box, { enabled: e.target.checked });
    };
    $$("#llmDev button", box).forEach(b => b.onclick = () => this.set(box, { device: b.dataset.v }));
    const gsel = $("#llmGpu", box);
    if (gsel) { gsel.onchange = () => this.set(box, { gpu: gsel.value }); if (!o.settings.gpu) { const best = [...o.gpus].sort((a, b) => b.vram_gb - a.vram_gb)[0]; this.set(box, { gpu: best.id }); } }
    $$("[data-dl]", box).forEach(b => b.onclick = async () => {
      if (!(await this.terms(o))) return;
      const m = o.models.find(x => x.id === b.dataset.dl);
      if (m.size / 1e9 + 0.5 > o.disk_free_gb) return toast(`Zu wenig Speicherplatz (${o.disk_free_gb} GB frei)`, "err");
      await api(`/api/llm/models/${m.id}/download`, { method: "POST" });
      if (!o.settings.enabled || !o.models.find(x => x.id === o.settings.model)?.downloaded) await this.set(box, { model: m.id, enabled: true });
      toast(`${m.name} wird im Hintergrund geladen`); this.render(box);
    });
    $$("[data-cancel]", box).forEach(b => b.onclick = async () => { await api(`/api/llm/models/${b.dataset.cancel}/cancel`, { method: "POST" }); this.render(box); });
    $$("[data-use]", box).forEach(b => b.onclick = async () => { if (await this.terms(o)) this.set(box, { model: b.dataset.use, enabled: true }); });
    $$("[data-del]", box).forEach(b => b.onclick = () => {
      const m = o.models.find(x => x.id === b.dataset.del);
      modal({ title: `${m.name} löschen?`, text: `Gibt ${fmtGB(m.size)} frei. Du kannst es jederzeit erneut herunterladen.`, confirm: "Löschen", danger: true,
        onConfirm: async () => { await api(`/api/llm/models/${m.id}`, { method: "DELETE" }); toast("Gelöscht"); this.render(box); } });
    });
    const stop = $("#llmStop", box);
    if (stop) stop.onclick = async () => { await api("/api/llm/stop", { method: "POST" }); this.render(box); };
    const test = $("#llmTest", box);
    if (test) test.onclick = async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = "Teste …";
      setTimeout(() => this.render(box), 800);
      try {
        const r = await api("/api/llm/test", { method: "POST" });
        toast(r.ok ? `Antwort: ${r.answer} · Start ${r.start_s} s, Antwort ${r.answer_s} s` : "Modell hat keine passende Antwort gegeben", r.ok ? "" : "err");
      } catch (err) { toast(err.message, "err"); }
      this.render(box);
    };
  },
};

/* ---------- Rate-Limits: anzeigen, wenn ein Dienst pausiert */
const Limits = {
  list: [], timer: 0, at: 0,
  shazam() { return this.list.find(l => l.id === "shazam"); },
  wait(id = "shazam") { const l = this.list.find(x => x.id === id); return l ? Math.max(0, Math.round(l.paused - (Date.now() - this.at) / 1000)) : 0; },
  async refresh() {
    try { this.list = await api("/api/ratelimit"); this.at = Date.now(); } catch { return; }
    this.render();
    clearTimeout(this.timer);
    const active = this.list.some(l => l.paused > 0) || (this.shazam()?.used || 0) > 0;
    this.timer = setTimeout(() => this.refresh(), active ? 1000 : 8000);
  },
  render() {
    Nav.engines();
    const paused = this.list.filter(l => this.wait(l.id) > 0);
    // Erkennen-Seite: Kasten unter dem Kreis
    const box = $("#limitBox");
    if (box) {
      const sh = this.shazam(), w = this.wait("shazam");
      box.innerHTML = paused.length ? paused.map(l => `<div class="limit-msg">${icon("clock")}<div><b>${esc(l.label)}-Limit erreicht</b>
          <span>${l.id === "shazam" ? "Erkennen ist pausiert" : "wird so lange übersprungen"} – wieder frei in <b class="num">${this.wait(l.id)} s</b>${l.reason ? ` · ${esc(l.reason)}` : ""}</span></div></div>`).join("")
        : sh && sh.used >= sh.limit - 4 ? `<div class="limit-use" title="SH-Tunebridge hält sich selbst an ein vorsichtiges Limit, damit Shazam nicht blockt">
            Shazam: ${sh.used}/${sh.limit} Anfragen in der letzten Minute<span class="meter"><b style="width:${Math.min(100, sh.used / sh.limit * 100)}%"></b></span></div>` : "";
      hydrateIcons(box);
      $("#orb")?.classList.toggle("limited", w > 0);
    }
    // überall sonst: kleiner Hinweis in der Ecke
    let pill = $("#limitPill");
    if (!pill) { pill = document.createElement("div"); pill.id = "limitPill"; document.body.appendChild(pill); }
    pill.innerHTML = paused.length && !box ? `${icon("clock")}${paused.map(l => `${esc(l.label)}-Limit · ${this.wait(l.id)} s`).join(" · ")}` : "";
    pill.classList.toggle("show", !!(paused.length && !box));
    hydrateIcons(pill);
  },
};

/* ---------- Genres: Katalog & Dazulernen */
const ISSUES_URL = "https://github.com/Bigsmoke002/SH-Tunebridge/issues/new";
const roughTime = s => s < 90 ? "eine Minute" : s < 5400 ? `${Math.round(s / 60)} Minuten` : `${(Math.round(s / 1800) / 2).toLocaleString("de-DE")} Stunden`;

const Genres = {
  /* „Neu nachschlagen“: wie viele Songs offen sind, Fortschritt und Ergebnis. Der Auftrag läuft in der App weiter, auch wenn man die Seite verlässt */
  recheck(box) {
    const hint = $("#gtReHint", box), btn = $("#gtRecheck", box), note = $("#gtReNote", box), out = $("#gtReBox", box), num = v => v.toLocaleString("de-DE"), list = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} und ${a.at(-1)}`;
    const have = n => `${nSongs(n)} ${n === 1 ? "hat" : "haben"}`, better = j => j.better ? `${have(j.better)} jetzt ein besseres Genre.` : "";
    let P = null;
    const draw = d => {
      const j = d.job, run = j?.state === "running", src = d.sources;
      btn.disabled = run || !d.open;
      hint.textContent = run ? "Läuft im Hintergrund weiter, solange die App offen ist. Fertige Songs sind schon gespeichert"
        : d.open ? `${have(d.open)} nur ein grobes Genre wie „Electronic“, gar keins oder eins, dem ein Dienst widerspricht. Die App fragt ${list(src)} noch einmal nach Künstler und Titel. Das dauert etwa ${roughTime(d.seconds)}${d.paid ? `. Die KI bekommt dabei bis zu ${num(d.open * 2)} Fragen, das kann bei deinem Anbieter Geld kosten` : ""}`
        : d.recent ? `${nSongs(d.recent)} ${d.recent === 1 ? "bleibt" : "bleiben"} unsicher. Die Dienste wussten in den letzten 30 Tagen nicht mehr, später lohnt es sich wieder` : "Gerade ist bei keinem Song das Genre unsicher";
      if (!run) note.textContent = (!d.unknown ? "" : d.unknown === 1 ? " Einen weiteren Eintrag kennt kein Dienst. Nach ihm fragt die App nicht noch einmal."
        : ` Weitere ${num(d.unknown)} Einträge kennt kein Dienst, meist Videos ohne Musik. Nach ihnen fragt die App nicht noch einmal.`)
        + (d.soundcloud ? ` ${nSongs(d.soundcloud)} ohne sicheres Genre ${d.soundcloud === 1 ? "steht" : "stehen"} bei SoundCloud. Ist dein Konto dort verbunden (Dienste › Konten), liest die App das Genre mit, das der Künstler angegeben hat.` : "");
      if (run) {
        if (!P) {
          out.innerHTML = `<div class="card panel scan"><div class="prog"><div><b>Schlage Genres nach</b><span class="muted num"></span><button class="btn btn--sm btn--ghost">Abbrechen</button></div><i><b></b></i></div><p class="note"></p></div>`;
          P = { n: $(".num", out), bar: $(".prog > i b", out), now: $(".note", out) };
          $(".btn", out).onclick = e => { e.currentTarget.disabled = true; api("/api/genres/recheck/cancel", { method: "POST" }).catch(err => toast(err.message, "err")); };
        }
        P.n.textContent = j.total ? `${num(j.done)} von ${num(j.total)}` : "";
        P.bar.classList.toggle("run", !j.total); P.bar.style.width = j.total ? `${j.done / j.total * 100}%` : "";
        P.now.textContent = [better(j), j.total && `Noch etwa ${roughTime(j.seconds)}.`, j.again ? `${j.silent.length ? `${list(j.silent)} ${j.silent.length === 1 ? "antwortet" : "antworten"} gerade nicht.` : "Das hat gerade nicht geklappt."} Nächster Versuch in ${j.again < 90 ? `${j.again} s` : roughTime(j.again)}.` : j.pausen.length && `Kurze Pause, weil ${j.pausen.map(p => `${p.label} (noch ${p.s} s)`).join(" und ")} darum bittet. Danach geht es von selbst weiter.`].filter(Boolean).join(" ");
        return;
      }
      P = null;
      if (!j) return;
      const done = j.state === "done", text = [
        done && j.total && j.lost === j.total ? (j.login ? "Nichts nachgeschlagen." : "Die Dienste haben gerade nicht geantwortet. Klick später noch einmal.")
          : done ? (j.better ? `Fertig: ${num(j.better)} von ${nSongs(j.total)} ${j.better === 1 ? "hat" : "haben"} jetzt ein besseres Genre.` : "Fertig. Die Dienste wissen zu diesen Songs nicht mehr als vorher.")
          : j.state === "error" ? j.error : `Abgebrochen nach ${num(j.done)} von ${nSongs(j.total)}. Der nächste Klick macht mit dem Rest weiter.`,
        !done && better(j), done && j.login && `Deine Anmeldung bei SoundCloud ist abgelaufen, ${nSongs(j.lost)} ${j.lost === 1 ? "bleibt" : "bleiben"} deshalb offen. Verbinde das Konto unter Dienste › Konten neu und klick noch einmal.`,
        done && !j.login && j.lost && j.lost < j.total && `${nSongs(j.lost)} ${j.lost === 1 ? "bleibt" : "bleiben"} offen, weil ein Dienst nicht geantwortet hat.`].filter(Boolean).join(" ");
      out.innerHTML = `<div class="notice">${icon(done ? "check" : "info")}<div>${esc(text)}</div></div>
        ${j.changes.length ? fold("Was sich geändert hat", j.better > j.changes.length ? `Die ersten ${j.changes.length}` : "", `<div id="gtReL"></div>`, { n: j.better, id: "gtFN" }) : ""}`;
      hydrateIcons(out);
      if (j.changes.length) portions($("#gtReL", out), j.changes, c => `<div class="gt-row"><div><b>${esc(c.title)}</b><small>${esc(c.artist)}, ${c.before[0] ? `vorher ${esc(c.before[1] || c.before[0])}` : "vorher ohne Genre"}</small></div>${genreChip(c.genre, c.subgenre)}</div>`, 40);
    };
    const tick = async () => {
      const d = await api("/api/genres/recheck").catch(() => null), was = P;
      if (!hint.isConnected) return;
      if (d) draw(d); else if (!P) hint.textContent = "Der Stand lässt sich gerade nicht laden";
      if (P) setTimeout(tick, 1500); else if (was) refreshMeta();
    };
    btn.onclick = async () => {
      btn.disabled = true;
      try { await api("/api/genres/recheck", { method: "POST" }); } catch (e) { toast(e.message, "err"); }
      tick();
    };
    tick();
  },
  async render(box) {
    const d = await api("/api/genres").catch(() => null);
    if (!d || !document.body.contains(box)) return;
    const main = $("#main"), y = main.scrollTop, was = Object.fromEntries($$("details", box).map(x => [x.id, x.open])), shown = id => Math.max(40, $$(`#${id} .gt-row`, box).length);
    const n1 = shown("gtL"), n2 = shown("gtC"), cat = d.catalog || {}, num = v => (v || 0).toLocaleString("de-DE"), fams = Object.keys(d.families);
    const top = c => Object.entries(c || {}).sort((a, b) => b[1] - a[1]), cooc = c => top(c).slice(0, 3).map(([g, k]) => `${esc(g)} ${k}×`).join(", ");
    const learned = t => `<div class="gt-row" data-tag="${esc(t.tag)}"><div><b>${esc(t.label)}</b><small>${t.how === "manuell" ? "Von dir zugeordnet" : `Bei ${t.artists} Künstlern gelernt`}</small></div>${genreChip(t.main, t.sub)}
      <button class="icon-btn" data-act="more" aria-label="Mehr zu ${esc(t.label)}" title="Mehr" aria-haspopup="menu" aria-expanded="false">${icon("chevron")}</button></div>`;
    const cand = t => { const best = top(t.cooc)[0]?.[0] || fams[0];
      return `<div class="gt-row" data-tag="${esc(t.tag)}"><div><b>${esc(t.label)}</b><small>${nOf(t.artists, "Künstler", "Künstler")}${top(t.cooc).length ? `, bisher bei ${cooc(t.cooc)}` : ""}</small></div>
      <select class="select select--sm" data-fam aria-label="Hauptgenre für ${esc(t.label)}">${fams.map(f => `<option ${f === best ? "selected" : ""}>${esc(f)}</option>`).join("")}</select>
      <div class="btn-row"><button class="btn btn--sm" data-act="accept">Ist ein Genre</button><button class="btn btn--sm btn--ghost" data-act="reject">Kein Genre</button></div></div>`; };
    box.innerHTML = `<div class="card opts">${optR("Alle gespeicherten Songs neu einordnen", `Die App kennt ${num(cat.total)} Genres aus freien Katalogen (Wikidata, MusicBrainz) und ${num(d.curated.aliases)} von Hand gepflegte Namen in ${d.curated.families} Familien`, `<button class="btn" id="gtReclass">${icon("repeat")}Neu einordnen</button>`)}
        ${optR("Songs mit unsicherem Genre neu nachschlagen", `<span id="gtReHint">Zähle deine Songs …</span>`, `<button class="btn" id="gtRecheck" disabled>${icon("search")}Neu nachschlagen</button>`)}</div>
      <p class="note">Beides ändert nur das Genre. Songs bleiben in ihren Playlists, und was du von Hand festgelegt hast, bleibt.<span id="gtReNote"></span></p><div id="gtReBox"></div>
      ${d.learned.length ? fold("Selbst gelernt", "Automatisch übernommen oder von dir zugeordnet", `<div id="gtL"></div>`, { n: d.learned.length, id: "gtFL", open: was.gtFL }) : ""}
      ${d.candidates.length ? fold("In Beobachtung", `Von selbst übernimmt die App nur, was ${d.ai ? "die KI für ein Genre hält" : "nach einem Genre klingt"} und bei ${d.min_artists} Künstlern zum selben Hauptgenre passt. Über den Rest entscheidest du`, `<div id="gtC"></div>`, { n: d.candidates.length, id: "gtFC", open: was.gtFC })
        : `<p class="note">Noch keine unbekannten Tags beobachtet. Haben Songs Tags, die kein bekanntes Genre sind, stehen sie hier.</p>`}
      ${d.rejected.length ? fold("Verworfen", "Das sind keine Genres. Ein Klick holt einen Eintrag zurück", `<div class="gt-chips">${d.rejected.slice(0, 200).map(t => `<button class="chip" data-reset="${esc(t.tag)}" title="Zurück in Beobachtung">${esc(t.label)}</button>`).join("")}</div>`, { n: d.rejected.length, id: "gtFR", open: was.gtFR }) : ""}`;
    hydrateIcons(box);
    if (d.learned.length) portions($("#gtL", box), d.learned, learned, n1);
    if (d.candidates.length) portions($("#gtC", box), d.candidates, cand, n2);
    main.scrollTop = y;
    this.recheck(box);
    const send = async body => { try { await api("/api/genres/term", { method: "POST", body }); } catch (e) { return toast(e.message, "err"); } this.render(box); };
    $("#gtReclass", box).onclick = async e => {
      const b = e.currentTarget; b.disabled = true;
      try { const r = await api("/api/genres/reclassify", { method: "POST" }); toast(`${r.changed} von ${nSongs(r.total)} neu eingeordnet`); refreshMeta(); this.render(box); } catch (err) { toast(err.message, "err"); }
      b.disabled = false;
    };
    box.onclick = e => {
      const b = e.target.closest("[data-act], [data-reset]"); if (!b) return;
      if ("reset" in b.dataset) return send({ tag: b.dataset.reset, action: "reset" });
      const row = b.closest(".gt-row"), tag = row.dataset.tag, t = d.learned.find(x => x.tag === tag);
      if (b.dataset.act === "reject") return send({ tag, action: "reject" });
      if (b.dataset.act === "accept") return send({ tag, action: "accept", main: $("[data-fam]", row).value });
      const url = `${ISSUES_URL}?title=${enc(`Genre-Vorschlag: ${t.label}`)}&body=${enc(`Genre: ${t.label}\nFamilie: ${t.main || "?"}\nSubgenre: ${t.sub || "-"}\n\n(Gelernt in SH-Tunebridge. Bitte prüfen und für alle aufnehmen.)`)}`;
      CtxMenu.menu(b, [
        { label: "Genre ändern", icon: "pencil", run: () => GenreDB.pick(t.main, t.sub, `Wohin gehört „${esc(t.label)}“?`, (g, sub) => send({ tag, action: "accept", main: g, sub: sub || null }), "Ab jetzt zählt dieser Name bei allen deinen Songs zu diesem Genre. Schon gespeicherte Songs ändern sich mit „Neu einordnen“.") },
        { label: "Für alle vorschlagen", icon: "external", hint: "Öffnet GitHub, dort steht nur der Genre-Name", run: () => IN_APP_WINDOW() ? openExternal(url) : window.open(url, "_blank", "noopener") },
        "-", { label: "Ist kein Genre", icon: "trash", bad: true, run: () => send({ tag, action: "reject" }) }]);
    };
  },
};

/* ---------- Debug-Protokoll */
const Debug = {
  on: false,
  async render(box) {
    const d = await api("/api/debug").catch(() => null);
    if (!d || !document.body.contains(box)) return;
    this.on = d.enabled;
    box.innerHTML = `<div class="card opts">
      ${optS("Debug-Protokoll aufzeichnen", "Schreibt jeden Schritt mit: Erkennung, Genres (auch, warum eins fehlt), ähnliche Songs, Hörproben, Updates, KI und Fehler. Bleibt auf deinem PC, höchstens 6 MB. Schlüssel, Benutzer- und Rechnername werden geschwärzt", `id="dbgSw"`, d.enabled)}
      ${optR("Bericht für den Entwickler", `${d.size ? `Protokoll: ${fmtSize(d.size)}` : "Das Protokoll ist leer"}. Nichts wird von selbst gesendet, du speicherst die Datei und hängst sie an`, `<button class="btn" id="dbgView">Ansehen</button><button class="btn" id="dbgSave">${icon("download")}Speichern</button><button class="icon-btn" id="dbgClear" title="Protokoll leeren" aria-label="Protokoll leeren" ${d.size ? "" : "disabled"}>${icon("trash")}</button>`)}
    </div>
    <p class="note">So meldest du ein Problem: Protokoll einschalten, das Problem noch einmal auslösen, Bericht speichern und beim <a href="${ISSUES_URL}" target="_blank" rel="noopener">Melden auf GitHub</a> anhängen. Danach kannst du das Protokoll wieder ausschalten.</p>`;
    hydrateIcons(box);
    $("#dbgSw", box).onchange = async e => {
      await api("/api/debug", { method: "POST", body: { enabled: e.target.checked } });
      toast(e.target.checked ? "Debug-Protokoll läuft – stell das Problem jetzt nach" : "Debug-Protokoll aus"); this.render(box);
    };
    $("#dbgView", box).onclick = async () => {
      const txt = await fetch("/api/debug/report").then(r => r.text());
      modal({ title: "Inhalt des Debug-Berichts", confirm: "Schließen", cancel: null, text: "Genau das steht in der Datei:",
        body: `<pre class="dbg-pre">${esc(txt)}</pre>`, onConfirm: async () => {} });
    };
    $("#dbgSave", box).onclick = async () => {
      try {
        const r = await api("/api/debug/export", { method: "POST" });
        modal({ title: "Bericht gespeichert", confirm: "Schließen", cancel: null,
          text: "Die Datei liegt in deinem Download-Ordner:",
          body: `<div class="path">${esc(r.name)}</div><p class="cell-sub" style="white-space:normal;margin-top:10px">Auf GitHub ein neues Issue anlegen, kurz beschreiben, was passiert ist, und die Datei per Drag & Drop anhängen.</p>
            <div class="btn-row" style="margin-top:10px"><button class="btn btn--sm" id="dbgFolder">${icon("folder")}Ordner öffnen</button>
            <a class="btn btn--sm btn--primary" href="${ISSUES_URL}" target="_blank" rel="noopener">${icon("external")}Problem auf GitHub melden</a></div>`,
          onConfirm: async () => {} });
        hydrateIcons($("#modalBox"));
        $("#dbgFolder").onclick = () => api("/api/debug/open-folder", { method: "POST", body: { folder: r.folder } });
      } catch (e) { toast(e.message, "err"); }
    };
    $("#dbgClear", box).onclick = async () => { await api("/api/debug/clear", { method: "POST" }); toast("Protokoll geleert"); this.render(box); };
  },
};
// Fehler der Oberfläche mitschreiben (nur wenn Debug an ist)
const reportClientError = (message, where, stack) => {
  if (!Debug.on) return;
  fetch("/api/debug/client", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: String(message || "?"), where: String(where || ""), stack: String(stack || "") }) }).catch(() => {});
};
window.addEventListener("error", e => reportClientError(e.message, `${e.filename}:${e.lineno}`, e.error?.stack));
window.addEventListener("unhandledrejection", e => reportClientError(e.reason?.message || e.reason, "promise", e.reason?.stack));
api("/api/debug").then(d => { Debug.on = d.enabled; }).catch(() => {});



/* ---------- KI-Musik-Hinweis & Kaufen */
const AI_STATUS = {
  hinweis: ["chip--warn", "Möglicherweise KI-generiert"],
  wahrscheinlich: ["chip--ai", "Hinweise auf KI-Musik"],
  markiert_ki: ["chip--ai", "KI-generiert (deine Markierung)"],
};
function aiChip(a) {
  const st = a && AI_STATUS[a.status];
  if (!st) return "";
  const tip = `${a.text}. Quellen: ${(a.quellen || []).join(", ")}. Kein Beweis – du kannst die Einschätzung unten korrigieren.`;
  return `<span class="chip ${st[0]}" title="${esc(tip)}">${icon("sparkle")}${esc(st[1])}</span>`;
}
function aiMarkHtml(a) {
  const s = a?.status;
  const src = a?.quellen?.length && !s?.startsWith("markiert") ? ` <span class="cell-sub">(${esc(a.quellen.join(", "))})</span>` : "";
  if (s === "markiert_ki" || s === "markiert_mensch")
    return `<span class="cell-sub">${esc(a.text)}</span> <button class="btn btn--xs btn--ghost" data-aimark="">Zurücksetzen</button>`;
  return `<span class="cell-sub">KI-Musik? ${esc(a?.text || "Noch nicht geprüft")}</span>${src}
    <button class="btn btn--xs btn--ghost" data-aimark="ki" title="Du weißt, dass dieser Song KI-generiert ist">Ist KI</button>
    <button class="btn btn--xs btn--ghost" data-aimark="mensch" title="Du weißt, dass echte Menschen ihn gemacht haben">Ist kein KI</button>`;
}
const BUY_LEVEL = { hires: 3, lossless: 2, lossy: 1 };
const skelBuy = () => `<div class="buy-list">${Array.from({ length: 4 }, () => `<div class="buy-item buy-item--sk"></div>`).join("")}</div>`;
function buyHtml(shops) {
  const tiers = [...new Set(shops.map(b => b.tier))];
  return `<div class="buy-list">${tiers.map(t => `<div class="buy-tier"><span class="q-bars q${BUY_LEVEL[t] || 1}"><b></b><b></b><b></b></span>${esc(shops.find(b => b.tier === t).tier_name)}</div>
    ${shops.filter(b => b.tier === t).map(b => `<a class="buy-item" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer" title="${esc(b.hint)}${b.direct ? "" : " – öffnet die Suche im Shop"}">
      <span class="buy-name">${esc(b.name)}${b.id === "bandcamp" ? `<span class="buy-tag">fair</span>` : ""}</span><span class="buy-fmt">${esc(b.format)}</span>${icon(b.direct ? "external" : "search", "otile-ico")}</a>`).join("")}`).join("")}</div>
    <div class="det-foot">Ohne Provision – SH-Tunebridge verdient nichts daran. Die echte Qualität hängt vom jeweiligen Release ab; Bandcamp gibt den größten Anteil an Künstler weiter.</div>`;
}

/* ---------- Darstellung: Modus, Farbschema, Akzent, Hintergrund, Größe … (lokal + auf dem Server gemerkt) */
const LOOK_PALETTES = [["graphit", "Graphit", "#12151a", "#1d2128"], ["nacht", "Nacht", "#0f1422", "#1a2135"],
  ["aubergine", "Aubergine", "#16111b", "#231b2a"], ["wald", "Wald", "#0f1612", "#19231d"],
  ["espresso", "Espresso", "#181511", "#25201a"], ["oled", "OLED-Schwarz", "#000", "#131316"]];
const LOOK_ACCENTS = [["#6cc8a8", "Mint"], ["#4fc6d8", "Türkis"], ["#5fa8f0", "Blau"], ["#8b8cf8", "Indigo"], ["#b58cf6", "Violett"],
  ["#f07ab0", "Pink"], ["#f2788a", "Koralle"], ["#f39a5b", "Orange"], ["#e8c25a", "Gold"], ["#9bd35f", "Limette"]];
const Look = {
  defaults: { mode: "dunkel", palette: "graphit", accent: "#6cc8a8", font: 100, radius: "normal", density: "normal",
              motion: true, bg_dim: 55, bg_blur: 0, panel: 82 },
  cfg: store.get("look", {}),
  get(k) { return this.cfg[k] ?? this.defaults[k]; },
  apply() {
    const r = document.documentElement, c = this.cfg;
    const mode = this.get("mode") === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "hell" : "dunkel") : this.get("mode");
    r.dataset.theme = mode;
    const ds = (k, v, def) => { if (v == null || v === def) delete r.dataset[k]; else r.dataset[k] = v; };
    ds("palette", this.get("palette"), "graphit"); ds("radius", this.get("radius"), "normal");
    ds("density", this.get("density"), "normal"); ds("motion", this.get("motion") ? null : "aus", null);
    r.style.setProperty("--accent-base", this.get("accent"));
    r.style.zoom = this.get("font") === 100 ? "" : this.get("font") / 100;
    if (c.bg) {
      r.dataset.bg = ""; r.style.setProperty("--bg-url", `url(/api/appearance/bg?v=${c.bg_v || 0})`);
      r.style.setProperty("--bg-dim", this.get("bg_dim") + "%");
      r.style.setProperty("--panel", this.get("panel") + "%");
    } else delete r.dataset.bg;
  },
  async load() {
    const d = await api("/api/appearance").catch(() => null);
    if (d) { this.cfg = d; store.set("look", d); this.apply(); }
  },
  set(patch) {
    Object.assign(this.cfg, patch); store.set("look", this.cfg); this.apply();
    clearTimeout(this._t);
    this._t = setTimeout(() => api("/api/appearance", { method: "POST", body: Object.fromEntries(Object.entries(this.cfg).filter(([k]) => k !== "bg")) })
      .catch(e => toast(e.message, "err")), 350);
  },
  /* Bild im Browser auf Bildschirmgröße bringen (lange Kante = Bildschirm × Pixeldichte, max. 2560 px) und als WebP
     speichern – so bleibt die Datei klein und die App flüssig, egal wie groß das Original ist. */
  async optimize(file) {
    const img = await createImageBitmap(file);
    const long = Math.max(1920, Math.min(2560, Math.round(Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1))));
    const sc = Math.min(1, long / Math.max(img.width, img.height));
    const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    cv.getContext("2d").drawImage(img, 0, 0, w, h);
    let url = cv.toDataURL("image/webp", 0.82);
    if (!url.startsWith("data:image/webp")) url = cv.toDataURL("image/jpeg", 0.85);
    return { url, w, h, kb: Math.round(url.length * 0.75 / 1024) };
  },
  /* Weichzeichner einmalig ins Bild rechnen (statt CSS-Filter, der bei Software-Rendering jedes Bild neu kostet) */
  async bake(blur) {
    const img = await createImageBitmap(await (await fetch(`/api/appearance/bg?orig=1&t=${Date.now()}`)).blob());
    const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
    const x = cv.getContext("2d"), px = blur / 4 * (img.width / Math.max(innerWidth, 1));
    if (px > 0) { x.filter = `blur(${px}px)`; const m = px * 2; x.drawImage(img, -m, -m, img.width + 2 * m, img.height + 2 * m); }
    else x.drawImage(img, 0, 0);
    let url = cv.toDataURL("image/webp", 0.82);
    if (!url.startsWith("data:image/webp")) url = cv.toDataURL("image/jpeg", 0.85);
    const d = await api("/api/appearance/bg", { method: "POST", body: { data: url } });
    this.cfg = { ...this.cfg, ...d }; store.set("look", this.cfg); this.apply();
  },
  render(box) {
    const g = k => this.get(k), bg = !!this.cfg.bg, h = t => `<div class="section-title">${t}</div>`;
    const seg = (key, opts) => optSeg(`data-seg="${key}"`, opts, g(key));
    const slider = (key, label) => `<label class="r look-slider"><span>${label}</span><input type="range" min="0" max="100" value="${g(key)}" data-range="${key}"><output>${g(key)}%</output></label>`;
    const custom = () => !LOOK_ACCENTS.some(([c]) => c === g("accent"));
    box.innerHTML = `${h("Farben")}<div class="card opts">
        ${optR("Modus", "„System“ folgt der Einstellung deines Betriebssystems", seg("mode", [["dunkel", "Dunkel"], ["hell", "Hell"], ["system", "System"]]))}
        ${optR("Akzentfarbe", "Für Knöpfe, Markierungen und aktive Einträge", `<div class="look-accents">${LOOK_ACCENTS.map(([c, n]) => `<button class="look-acc ${c === g("accent") ? "on" : ""}" style="background:${c}" data-acc="${c}" title="${n}" aria-label="${n}"></button>`).join("")}
          <label class="look-acc-custom ${custom() ? "on" : ""}" title="Eigene Farbe"><input type="color" id="lookColor" value="${g("accent")}" aria-label="Eigene Farbe"></label></div>`)}
        <div class="r r--wide"><span>Farbschema<small>Im hellen Modus färbt es die Flächen nur leicht ein</small></span>
          <div class="look-pals">${LOOK_PALETTES.map(([id, n, a, b]) => `<button class="look-pal ${g("palette") === id ? "on" : ""}" data-pal="${id}"><span class="look-pal-prev" style="background:${b}"><i style="background:${a}"></i><b></b></span>${n}</button>`).join("")}</div></div>
      </div>
      ${h("Hintergrundbild")}<div class="card opts">
        <div class="r"><button type="button" class="look-bg-prev ${bg ? "has" : ""}" id="lookBgPick" aria-label="Bild wählen" style="${bg ? `background-image:url(/api/appearance/bg?v=${this.cfg.bg_v || 0})` : ""}">${bg ? "" : icon("plus")}</button>
          <span>${bg ? "Dein Bild" : "Noch kein Bild"}<small>Wird auf deine Bildschirmgröße verkleinert, auch große Fotos bremsen die App nicht</small></span>
          <button class="btn" id="lookBgBtn">${bg ? "Anderes Bild" : "Bild wählen"}</button>${bg ? `<button class="btn btn--ghost" id="lookBgDel">Entfernen</button>` : ""}<input type="file" accept="image/*" id="lookBgFile" hidden></div>
        ${bg ? slider("bg_dim", "Abdunkeln") + slider("bg_blur", "Weichzeichnen") + slider("panel", "Deckkraft der Flächen") : ""}</div>
      ${h("Ansicht")}<div class="card opts">
        ${optR("Größe", "Schrift und Bedienelemente der ganzen App", seg("font", [[90, "90 %"], [100, "100 %"], [110, "110 %"], [115, "115 %"]]))}
        ${optR("Ecken", "Wie rund Karten, Knöpfe und Felder sind", seg("radius", [["eckig", "Eckig"], ["normal", "Normal"], ["rund", "Rund"]]))}
        ${optR("Abstände", "Mehr auf einen Blick oder mehr Luft", seg("density", [["kompakt", "Kompakt"], ["normal", "Normal"], ["luftig", "Luftig"]]))}
        ${optR("Seitenleiste", "Geht auch über den Knopf oben neben dem Logo", optSeg(`id="lookSide"`, [[0, "Ausgeklappt"], [1, "Nur Symbole"]], store.get("sideMin", false) ? 1 : 0))}
        ${optS("Animationen", "Ohne ist es ruhiger und sparsamer auf schwachen Rechnern", `id="lookMotion"`, g("motion"))}
      </div>
      ${h("Schwebe-Icon und Statusleiste")}<div id="compBox"></div>
      <p class="note">Zurück auf Dunkel, Graphit und Mint, dein Hintergrundbild bleibt: <button class="linkbtn" id="lookReset">Darstellung zurücksetzen</button></p>`;
    hydrateIcons(box);
    Companion.render($("#compBox", box));
    const again = () => this.render(box), only = (list, el) => list.forEach(x => x.classList.toggle("on", x === el));
    $$("[data-seg]", box).forEach(sg => $$("button", sg).forEach((b, _, all) => b.onclick = () => {
      const k = sg.dataset.seg; this.set({ [k]: k === "font" ? +b.dataset.v : b.dataset.v }); only(all, b);
    }));
    const dots = [...$$("[data-acc]", box), $(".look-acc-custom", box)], pals = $$("[data-pal]", box), color = $("#lookColor", box);
    $$("[data-acc]", box).forEach(b => b.onclick = () => { this.set({ accent: b.dataset.acc }); color.value = b.dataset.acc; only(dots, b); });
    color.oninput = () => { this.set({ accent: color.value }); only(dots, dots.find(x => x.dataset.acc === color.value) || dots.at(-1)); };
    pals.forEach(b => b.onclick = () => { this.set({ palette: b.dataset.pal }); only(pals, b); });
    $$("[data-range]", box).forEach(r => {
      const k = r.dataset.range, root = document.documentElement;
      r.oninput = () => {
        r.nextElementSibling.textContent = r.value + "%";
        if (k === "bg_blur") {   // Live-Vorschau: unbearbeitetes Bild + CSS-Filter, bis der Regler losgelassen wird
          root.dataset.bglive = ""; root.style.setProperty("--bg-url", `url(/api/appearance/bg?orig=1&v=${this.cfg.bg_v || 0})`);
          root.style.setProperty("--bg-blur-live", r.value / 4 + "px"); this.cfg.bg_blur = +r.value;
        } else this.set({ [k]: +r.value });
      };
      if (k === "bg_blur") r.onchange = async () => {
        this.set({ bg_blur: +r.value });
        try { await this.bake(+r.value); } catch (e) { toast(e.message, "err"); }
        delete root.dataset.bglive;
      };
    });
    $("#lookMotion", box).onchange = e => this.set({ motion: e.target.checked });
    $$("#lookSide button", box).forEach((b, _, all) => b.onclick = () => { Side.set(b.dataset.v === "1"); only(all, b); });
    $("#lookReset", box).onclick = () => { this.set({ ...this.defaults }); again(); toast("Darstellung zurückgesetzt"); };
    const file = $("#lookBgFile", box);
    $("#lookBgPick", box).onclick = $("#lookBgBtn", box).onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      try {
        const o = await this.optimize(f);
        await api("/api/appearance/bg", { method: "POST", body: { data: o.url, original: true } });
        await this.bake(this.get("bg_blur")); again();
        toast(`Hintergrund optimiert: ${o.w}×${o.h}, ${o.kb} KB (Original ${Math.round(f.size / 1024)} KB)`);
      } catch (e) { toast("Bild nicht verwendbar: " + e.message, "err"); }
    };
    const del = $("#lookBgDel", box); if (del) del.onclick = async () => {
      const d = await api("/api/appearance/bg", { method: "DELETE" }); this.cfg = { ...this.cfg, ...d }; store.set("look", this.cfg); this.apply(); again();
    };
  },
};
Look.apply();
const Companion = {
  async render(box) {
    const c = await api("/api/companion").catch(() => null);
    if (!c || !document.body.contains(box)) return;
    box.innerHTML = `${c.available ? "" : `<div class="notice">${icon("info")}<div>${esc(c.why)}</div></div>`}<div class="card opts">
      ${optS("Symbol in der Statusleiste", "Solange es an ist, legt das ✕ am Fenster die App nur dorthin, und Erkennen geht weiter. Ein Rechtsklick auf das Symbol öffnet das Menü", `id="compTray"`, c.tray, !c.available)}
      ${optS("Schwebe-Icon", "Bleibt immer im Vordergrund. Ein Klick erkennt die Musik, die gerade läuft, Ziehen verschiebt es, ein Rechtsklick öffnet das Menü. Es hört dieselbe Quelle wie „Jetzt erkennen“", `id="compBubble"`, c.bubble, !c.available)}
    </div>`;
    hydrateIcons(box);
    const t = $("#compTray", box), b = $("#compBubble", box), save = async patch => { try { await api("/api/companion", { method: "POST", body: patch }); } catch (e) { toast(e.message, "err"); this.render(box); } };
    t.onchange = () => save({ tray: t.checked }); b.onchange = () => save({ bubble: b.checked });
  },
};
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => { if (Look.get("mode") === "system") Look.apply(); });

/* ---------- KI-Anbieter */
const AI = {
  tried: new Set(), failed: {},   // failed: {anbieter: Fehlertext} vom letzten Abruf
  found: null,                    // Ergebnis der Suche nach lokaler KI (einmal pro Sitzung)
  show: {},                       // {anbieter: true/false}: welche Einrichtung aufgeklappt ist
  async render(box) {
    const [d, found] = await Promise.all([api("/api/ai").catch(() => null),
      AI.found ? Promise.resolve(AI.found) : api("/api/ai/detect").catch(() => ({ programme: {}, server: [] }))]);
    AI.found = found;
    if (!d || !document.body.contains(box)) return;
    const P = Object.fromEntries(d.providers.map(p => [p.id, p])), use = d.use || [], on = use.length > 0, vote = d.combine === "abstimmung" && use.length > 1;
    const short = p => p.name.replace(/ \(.*\)$/, "");
    const state = p => p.id === "lokal" ? (p.ready[0] ? ["on", "Bereit, läuft auf deinem PC"] : ["", "Aus. Einschalten unter „KI auf diesem PC“, gleich hier drunter"])
      : p.id === "eigen" ? (d.eigen_url ? (AI.failed.eigen ? ["warn", "Nicht erreichbar"] : ["on", esc(d.eigen_url)]) : ["", "Zum Beispiel llama.cpp, Ollama oder LM Studio"])
      : p.cli ? (!p.installed ? ["", "Nicht installiert"] : !p.consented ? ["warn", "Gefunden. Deine Zustimmung fehlt noch"] : ["on", "Bereit"])
      : !p.has_key ? ["", "Braucht deinen eigenen Schlüssel"] : AI.failed[p.id] ? ["warn", "Schlüssel ungültig? Die Modelle ließen sich nicht abrufen"] : !p.consented ? ["warn", "Schlüssel da. Deine Zustimmung fehlt noch"]
      : ["on", p.model_list ? `Bereit, ${nOf(p.model_list.length, "Modell", "Modelle")}` : "Bereit"];
    const modelOpts = p => {
      const list = p.model_list || [];
      const opt = m => `<option value="${esc(m)}" ${m === p.model ? "selected" : ""}>${esc(m)}</option>`;
      const stable = list.filter(m => !/preview|exp|beta/.test(m)), prev = list.filter(m => /preview|exp|beta/.test(m));
      const extra = p.model && !list.includes(p.model) ? opt(p.model) : "";
      if (!list.length) return extra || `<option value="">${AI.failed[p.id] ? "Abruf fehlgeschlagen" : p.cli ? "Standard des Programms" : p.has_key || p.id === "eigen" ? "Wird abgerufen …" : "Zuerst den Schlüssel speichern"}</option>`;
      return (p.cli ? `<option value="" ${!p.model ? "selected" : ""}>Standard des Programms</option>` : "") + extra +
        (prev.length ? `<optgroup label="Stabil">${stable.map(opt).join("")}</optgroup><optgroup label="Vorschau, kann sich ändern">${prev.map(opt).join("")}</optgroup>` : stable.map(opt).join(""));
    };
    const consent = p => `<label class="cons-check"><input type="checkbox" data-consent ${p.consented ? "checked" : ""}><span>Ich stimme zu, dass Künstler, Titel, Album, Tags und Genre-Ergebnis (bei Playlists die Songliste) an ${esc(short(p))} gehen. Kein Ton, keine Konten. Es gelten <a href="${esc(p.terms)}" target="_blank" rel="noopener">Bedingungen</a> und <a href="${esc(p.privacy)}" target="_blank" rel="noopener">Datenschutz</a> des Anbieters.${p.id === "gemini" ? " Bei kostenlosen Gemini-Schlüsseln kann Google Eingaben zur Verbesserung nutzen (außerhalb von EWR, UK und Schweiz)." : ""}</span></label>`;
    const model = (p, reload = true) => `<label class="ai-field"><span>Modell ${reload ? `<button class="linkbtn" data-reload title="Liste neu vom Anbieter holen">Neu abrufen</button>` : ""}</span>
      <select class="select" data-model ${p.model_list || p.cli ? "" : "disabled"}>${modelOpts(p)}</select></label>`;
    const prov = (p, form) => { const [c, t] = state(p), used = use.includes(p.id), open = !!form && (AI.show[p.id] ?? (used && c !== "on"));
      return `<div class="aip" data-p="${p.id}"><div class="r"><span class="status-dot ${c}"></span><span>${esc(p.id === "lokal" ? "KI auf diesem PC" : p.id === "eigen" ? "Eigener Server" : short(p))}<small class="${c === "warn" ? "bad" : ""}">${t}</small></span>
        ${form ? `<button class="btn btn--sm btn--ghost" data-more aria-expanded="${open}">${c === "on" ? "Ändern" : "Einrichten"}</button>` : ""}
        <label class="switch" title="Diese KI benutzen"><span>Benutzen</span><input type="checkbox" data-use ${used ? "checked" : ""} ${p.cli && !p.installed ? "disabled" : ""} aria-label="${esc(p.name)} benutzen"><span class="track"></span></label></div>
        ${form ? `<div class="aip-b" ${open ? "" : "hidden"}>${form}</div>` : ""}</div>`; };
    const cloud = p => prov(p, `<label class="ai-field"><span>Schlüssel <a href="${esc(p.keys_url)}" target="_blank" rel="noopener">Beim Anbieter erstellen</a></span>
          <span class="rw"><input class="input" type="password" data-key placeholder="${p.has_key ? "Gespeichert. Zum Ändern neu eingeben" : "Hier einfügen"}" autocomplete="off"><button class="btn" data-keysave>Speichern</button>${p.has_key ? `<button class="icon-btn" data-keydel title="Schlüssel löschen" aria-label="Schlüssel löschen">${icon("trash")}</button>` : ""}</span></label>
        ${model(p, p.has_key)}${consent(p)}`);
    const cli = p => prov(p, `<p class="note">${esc(p.info)} Kein Schlüssel nötig, das Programm meldet sich selbst an.</p>${model(p, false)}${consent(p)}`);
    const clis = d.providers.filter(p => p.cli), missing = clis.filter(p => !p.installed), servers = found.server || [], h = t => `<div class="section-title">${t}</div>`;
    const own = prov(P.eigen, `<label class="ai-field"><span>Adresse, im Format von OpenAI</span><span class="rw"><input class="input" id="aiUrl" value="${esc(d.eigen_url || "")}" placeholder="http://127.0.0.1:8080/v1" spellcheck="false"><button class="btn" id="aiUrlSave">Speichern</button></span></label>
        ${d.eigen_url ? model(P.eigen) : ""}
        ${servers.length ? servers.map(s => `<div class="ai-found">${icon("check")}<span><b>${esc(s.name)}</b> läuft auf diesem PC, ${esc(s.url)}${s.models.length ? `, ${nOf(s.models.length, "Modell", "Modelle")}` : ""}</span>${s.url === d.eigen_url ? `<em>Verbunden</em>` : `<button class="btn btn--sm" data-take="${esc(s.url)}">Übernehmen</button>`}</div>`).join("")
          : `<p class="note">Auf diesem PC läuft gerade kein Server. Gesucht wird nach llama-server, Ollama, LM Studio und Jan.</p>`}`);
    box.innerHTML = `${on ? `<div class="card opts">
        ${optS("Nach jeder Erkennung nachfragen", `Fragt nach Genre und Untergenre, wenn die Tags nicht reichen. Nutzt immer nur eine KI${use.length > 1 ? ", die erste in der Reihenfolge" : ""}.${P[use[0]]?.cloud ? " Kann bei diesem Anbieter Geld kosten" : ""}`, `id="aiAuto"`, d.auto_genre)}
        ${optS("Beim Sortieren mitprüfen", `Kontrolliert die Genres einer Playlist und korrigiert nur, wo ${vote ? "die Mehrheit zustimmt" : "sie sich sicher ist"}`, `id="aiReview"`, d.review)}
        ${optR("Testen", `<span id="aiTestOut">Fragt ${vote ? "alle gewählten KIs" : "die KI"} nach „Wilkinson – Afterglow“</span>`, `<button class="btn" id="aiTest" ${d.ready[0] ? "" : `disabled title="${esc(d.ready[1] || "")}"`}>Testen</button>`)}
      </div>` : `<p class="note">Zurzeit hilft keine KI mit. Schalte unten bei einem Anbieter „Benutzen“ ein.</p>`}
      ${use.length > 1 ? `${h("Zusammenarbeit")}<div class="card opts">
        ${optR("Mehrere KIs", vote ? "Alle werden gleichzeitig gefragt. Übernommen wird nur, worauf sich die Mehrheit einigt" : "Die erste antwortet. Fällt sie aus, springt die nächste ein", optSeg(`id="aiComb"`, [["reihe", "Nacheinander"], ["abstimmung", "Abstimmen"]], d.combine))}
        ${use.map((id, n) => `<div class="r ai-chip" data-p="${id}"><span class="ai-rank">${n + 1}</span><span class="status-dot ${state(P[id])[0]}"></span><span>${esc(P[id].name)}<small>${esc(P[id].model || "")}</small></span>
          <button class="icon-btn" data-up ${n === 0 ? "disabled" : ""} title="Nach vorne" aria-label="Nach vorne">↑</button><button class="icon-btn" data-down ${n === use.length - 1 ? "disabled" : ""} title="Nach hinten" aria-label="Nach hinten">↓</button><button class="icon-btn" data-off title="Nicht mehr benutzen" aria-label="Nicht mehr benutzen">${icon("x")}</button></div>`).join("")}</div>
        ${vote ? `<p class="note">Abstimmen kostet ${use.length}-mal so viel und ist so langsam wie die langsamste KI. Sind sie uneinig, bleibt das Genre, wie es ist, oder gilt als unsicher.${use.length === 2 ? " Bei zwei KIs müssen beide zustimmen." : ""}</p>` : ""}` : ""}
      ${h(`Auf diesem PC <button class="linkbtn" id="aiRescan">Erneut suchen</button>`)}<div class="card opts">${prov(P.lokal)}${clis.filter(p => p.installed).map(cli).join("")}${own}</div>
      ${missing.length ? `<p class="note">Nicht installiert: ${missing.map(p => esc(short(p))).join(", ")}. Die App erkennt sie von selbst, sobald sie da sind.</p>` : ""}
      ${h("Im Internet, mit eigenem Schlüssel")}<div class="card opts">${["gemini", "claude", "openai"].map(id => cloud(P[id])).join("")}</div>
      <p class="note">Kosten rechnet der Anbieter direkt mit dir ab. Schlüssel bleiben auf diesem PC, in einer Datei, die nur du lesen kannst.</p>`;
    hydrateIcons(box);
    const post = patch => api("/api/ai/settings", { method: "POST", body: patch });
    const save = async patch => { try { await post(patch); } catch (e) { toast(e.message, "err"); } this.render(box); };
    const fetchModels = async (id, refresh) => {
      try { const r = await api(`/api/ai/models/${id}${refresh ? "?refresh=1" : ""}`); delete AI.failed[id]; if (refresh) toast(`${nOf(r.models.length, "Modell", "Modelle")} gefunden`); }
      catch (e) { AI.failed[id] = e.message; toast(`${P[id].name}: ${e.message}`, "err"); }
      this.render(box);
    };
    const setUse = list => save({ use: list });
    $$(".ai-chip", box).forEach(ch => {
      const id = ch.dataset.p, n = use.indexOf(id), l = [...use];
      $("[data-up]", ch).onclick = () => { [l[n - 1], l[n]] = [l[n], l[n - 1]]; setUse(l); };
      $("[data-down]", ch).onclick = () => { [l[n + 1], l[n]] = [l[n], l[n + 1]]; setUse(l); };
      $("[data-off]", ch).onclick = () => setUse(use.filter(x => x !== id));
    });
    $$("#aiComb button", box).forEach(b => b.onclick = () => save({ combine: b.dataset.v }));
    $("#aiRescan", box).onclick = () => { AI.found = null; this.render(box); };
    $("#aiUrlSave", box).onclick = async () => {
      try { await post({ eigen_url: $("#aiUrl", box).value }); } catch (e) { return toast(e.message, "err"); }
      if ($("#aiUrl", box).value.trim()) fetchModels("eigen", true); else this.render(box);
    };
    $$("[data-take]", box).forEach(b => b.onclick = async () => {
      try { await post({ eigen_url: b.dataset.take }); } catch (e) { return toast(e.message, "err"); }
      toast("Server übernommen"); fetchModels("eigen", true);
    });
    $$(".aip", box).forEach(row => {
      const id = row.dataset.p, p = P[id], more = $("[data-more]", row);
      if (more) more.onclick = () => { const o = more.getAttribute("aria-expanded") !== "true"; AI.show[id] = o; more.setAttribute("aria-expanded", String(o)); $(".aip-b", row).hidden = !o; };
      const u = $("[data-use]", row); u.onchange = () => {
        if (u.checked && more && state(p)[0] !== "on") { AI.show[id] = true; if (p.cloud && !p.consented) toast(`${short(p)} braucht noch deine Zustimmung`); }
        if (u.checked && id === "lokal" && !p.ready[0]) toast("Schalte sie noch unter „KI auf diesem PC“ ein");
        setUse(u.checked ? [...use, id] : use.filter(x => x !== id));
      };
      const ks = $("[data-keysave]", row); if (ks) ks.onclick = async () => {
        const v = $("[data-key]", row).value.trim(); if (!v) return toast("Bitte zuerst den Schlüssel einfügen", "err");
        ks.disabled = true; ks.textContent = "Prüfe …"; AI.show[id] = true;
        try { await post({ keys: { [id]: v } }); } catch (e) { toast(e.message, "err"); return this.render(box); }
        AI.tried.add(id); toast("Schlüssel gespeichert. Hole die Modelle …"); fetchModels(id, true);
      };
      const kd = $("[data-keydel]", row); if (kd) kd.onclick = () => { delete AI.failed[id]; save({ keys: { [id]: "" } }).then(() => toast("Schlüssel gelöscht")); };
      const rl = $("[data-reload]", row); if (rl) rl.onclick = e => { e.preventDefault(); fetchModels(id, true); };
      const ms = $("[data-model]", row); if (ms) ms.onchange = async () => {
        try { await post({ models: { [id]: ms.value } }); toast("Modell gespeichert"); } catch (e) { toast(e.message, "err"); }
        this.render(box);
      };
      const c = $("[data-consent]", row); if (c) c.onchange = () => { AI.show[id] = true; save({ consent: { [id]: c.checked } }); };
      const auto = (p.has_key && !p.cli) || (id === "eigen" && d.eigen_url) || p.cli;
      if (auto && p.installed !== false && !p.model_list && id !== "lokal" && !AI.tried.has(id)) { AI.tried.add(id); fetchModels(id, false); }
    });
    const a = $("#aiAuto", box); if (a) a.onchange = () => save({ auto_genre: a.checked });
    const rv = $("#aiReview", box); if (rv) rv.onchange = () => save({ review: rv.checked });
    const t = $("#aiTest", box); if (t) t.onclick = async () => {
      const out = $("#aiTestOut", box), was = out.textContent; t.disabled = true; out.textContent = "Fragt …";
      try { const r = await api("/api/ai/test", { method: "POST" }), v = r.antwort.abstimmung, res = `${r.antwort.genre || "?"} / ${r.antwort.subgenre || "?"}`;
        out.textContent = v ? `${Object.entries(v).map(([k, x]) => `${P[k] ? short(P[k]) : k}: ${x}`).join(", ")}. Ergebnis: ${res}${r.antwort.uneinig ? " (uneinig)" : ""}, ${r.dauer_s} s` : `Antwort: ${res}, nach ${r.dauer_s} s`; }
      catch (e) { out.textContent = was; toast(e.message, "err"); }
      t.disabled = false;
    };
  },
  async analyzeTrack(ident, btn) {
    if (btn) { btn.disabled = true; btn.innerHTML = `${icon("sparkle")}Analysiert …`; hydrateIcons(btn.parentElement); }
    try {
      const d = await api("/api/ai/analyze/track", { method: "POST", body: ident });
      const li = (k, v) => v && (!Array.isArray(v) || v.length) ? `<dt>${k}</dt><dd>${esc(Array.isArray(v) ? v.join(", ") : String(v))}</dd>` : "";
      modal({ title: "KI-Analyse", text: `Einschätzung von ${esc(d.anbieter)} – kann falsch sein.${d.known === false ? " Die KI kennt diesen Song nicht sicher." : ""}`,
        wide: true, cancel: null, confirm: "Schließen", onConfirm: () => {},
        body: `<p style="margin:0">${esc(d.beschreibung || "")}</p><dl class="kv">${li("Genre", d.genre)}${li("Subgenre", d.subgenre)}${li("Nische", d.nische)}${li("Stimmung", d.stimmung)}${li("Energie", d.energie)}${li("Tempo", d.tempo)}${li("Ähnliche Künstler", d.aehnliche_kuenstler)}${li("Sicherheit", d.sicherheit != null ? Math.round(d.sicherheit * 100) + " %" : "")}${d.ki_generiert && d.ki_generiert !== "unbekannt" ? li("KI-generiert?", `${d.ki_generiert}${d.ki_begruendung ? " – " + d.ki_begruendung : ""} (Einschätzung der KI, kein Beweis)`) : ""}</dl>` });
    } catch (e) { toast(e.message, "err"); }
    if (btn) { btn.disabled = false; btn.innerHTML = `${icon("sparkle")}KI-Analyse`; hydrateIcons(btn.parentElement); }
  },
};

/* ---------- Dienste › Link oder Datei: Songliste einlesen, reinhören, auswählen, übernehmen oder sortieren lassen */
const LinkImp = { job: null, url: "", err: "", off: new Set(), ai: null, T: null, auto: false };
const LINK_KINDS = [["spotify", "Playlists, Alben, Songs. Ohne Konto bis 100 Songs"], ["deezer", "Playlists, Alben, Songs und öffentliche Profile"], ["apple", "Playlists, Alben, Songs"], ["youtube", "Playlists und Videos. Ohne Schlüssel bis 100"],
  ["tidal", "Playlists, Alben, Songs. Nur mit verbundenem Konto"], ["soundcloud", "Einzelne Songs. Playlists nur mit verbundenem Konto"], ["lastfm", "Lieblingssongs eines Profils. Braucht den Last.fm-Schlüssel"]];
const LINK_MORE = { spotify: " Deine eigenen Playlists liest die App vollständig, wenn Spotify unter „Dienste › Konten“ verbunden ist.", youtube: " Mit einem eigenen YouTube-Schlüssel („Dienste › Konten“) liest die App auch längere Playlists." };
const LINK_FILES = [["spotify", "Datenexport als .zip"], ["youtube", "Google Takeout als .zip"], ["apple", "Mediathek als .xml"], ["shazam", "Shazam-Liste als .csv"]];
function linkOpen(job) { Object.assign(LinkImp, { job, err: "", off: new Set(), ai: null, T: null }); if (location.hash === "#/links") route(); else location.hash = "#/links"; }

Views.links = async (main, _, params) => {
  if (params?.has("neu")) {
    // die alte Liste braucht keine Genres mehr, außer eine Übertragung wartet darauf
    if (LinkImp.job && !(Transfer.job && String(Transfer.srcId).startsWith(LinkImp.job))) api(`/api/import-link/${LinkImp.job}/cancel`, { method: "POST" }).catch(() => null);
    LinkImp.job = null; history.replaceState(history.state, "", "#/links");
  }
  if (LinkImp.job) { linkResult(main).catch(e => toast(e.message, "err")); return; }
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><div><h1>Link oder Datei</h1><p>Liest eine Songliste ein, ganz gleich woher. Danach hörst du rein und übernimmst, was dir gefällt.</p></div></div>
    <div class="lnk"><div class="find"><div class="input-icon">${icon("globe")}<input class="input" id="lnUrl" value="${esc(LinkImp.url)}" placeholder="Link zu einer Playlist, einem Album oder einem Song" aria-label="Link" spellcheck="false" autocomplete="off"></div><button class="btn btn--primary" id="lnGo">${icon("copy")}Einfügen und lesen</button></div>
      <div id="lnErr" role="alert">${LinkImp.err ? `<div class="notice">${icon("info")}<div>${esc(LinkImp.err)}</div></div>` : ""}</div><div id="lnDrop"></div>
      <div class="two2"><div><h2>Diese Links gehen</h2>${LINK_KINDS.map(([s, h]) => `<div class="how">${svi(s, true)}<b>${SVC_NAME(s)}</b><span>${h}</span></div>`).join("")}</div>
        <div><h2>So kommst du an die Datei</h2>${LINK_FILES.map(([s, h]) => `<div class="how">${svi(s, true)}<b>${SVC_NAME(s)}</b><span>${h}</span><a class="btn btn--sm btn--ghost" href="${setupHref(s, "import")}">Anleitung</a></div>`).join("")}<p class="note">Auch Listen aus Exportify, TuneMyMusic und Soundiiz.</p></div></div>
      <p class="note">Gelesen werden nur Titel, Künstler, Album und die Kennung des Songs (ISRC), über offizielle Schnittstellen und öffentliche Seiten. Musik wird nie heruntergeladen.</p></div></div>`;
  LinkImp.err = ""; hydrateIcons(main);
  const go = $("#lnGo", main);
  linkField($("#lnUrl", main), go, async url => {
    LinkImp.url = url; go.disabled = true;
    try { linkOpen((await api("/api/import-link", { method: "POST", body: { url } })).job); }
    catch (e) { go.disabled = false; $("#lnErr", main).innerHTML = `<div class="notice">${icon("info")}<div>${esc(e.message)}</div></div>`; hydrateIcons(main); }
  }, ["Einfügen und lesen", "Lesen"]);
  const drop = $("#lnDrop", main);
  fileDrop(drop, { sid: "auto", accept: ".m3u,.m3u8,.csv,.xml,.txt,.json,.zip", title: "Oder eine Datei hier hineinziehen", hint: "Playlist-Dateien (.m3u, .csv, .xml, .txt) und komplette Datenexporte (.zip). Die App erkennt selbst, was es ist",
    done: (r, sid) => r.link ? linkOpen(r.link) : importDone(drop, r, sid) });
};

/* Die Songs stehen da, sobald die Liste gelesen ist. Die Genres kommen danach Song für Song dazu, anhalten geht jederzeit */
async function linkResult(main) {
  const L = LinkImp, jid = L.job, post = what => api(`/api/import-link/${jid}/${what}`, { method: "POST" }).catch(() => null); let j;
  main.innerHTML = `<div class="page view-enter">${crumb("#/links?neu=1", "Anderer Link oder andere Datei")}<div id="lnRun"></div></div>`; hydrateIcons(main);
  const page = main.firstChild, gone = () => !page.isConnected || L.job !== jid;
  for (;;) {
    j = await api(`/api/import-link/${jid}`).catch(() => null); if (gone()) return;
    if (j?.state === "done" || j?.state === "analysing") break;
    if (!j || j.state === "error" || j.state === "cancelled") { L.job = null; L.err = j ? j.error || "" : "Diese Songliste liegt nicht mehr im Speicher. Bitte noch einmal laden"; return Views.links(main); }
    if (!$(".prog", page)) {
      $("#lnRun", page).innerHTML = `<div class="card panel scan"><div class="prog"><div><b>Lese die Songliste …</b><button class="btn btn--sm btn--ghost">Abbrechen</button></div><i><b class="run"></b></i></div></div>`;
      $("#lnRun button", page).onclick = () => post("cancel");
    }
    await sleep(350);
  }
  const plats = (await api("/api/platforms").catch(() => [])).filter(p => p.connected); if (gone()) return;
  if (j.stopped && L.auto) { L.auto = false; await post("resume"); if (gone()) return; Object.assign(j, { state: "analysing", stopped: false }); }     // zurück vom Sortieren
  const prep = t => withPreview({ ...t, ids: { ...(t.ids || {}), ...(t.deezer ? { deezer: t.deezer } : {}) } }), songs = j.items.map(prep), where = j.service === "datei" ? " aus deiner Datei" : ` aus einem Link von ${esc(SVC_NAME(j.service))}`;
  const T = L.T ||= { src: "link", srcId: jid, srcName: j.name, count: songs.length, dst: "local", mode: "pl", name: j.name }; T.plats = plats;
  if (T.dst !== "local" && !plats.some(p => p.id === T.dst)) T.dst = "local";
  const art = t => `${thumbHtml(t)}<button type="button" class="thumb-play" ${playAttr(t)} aria-label="Hörprobe">${icon("play")}</button>`, bpm = t => t.bpm ? `${Math.round(t.bpm)} BPM` : "";
  const gen = t => (t.genre ? genreChip(t.genre, t.subgenre) : `<span class="muted">${"why" in t ? esc(t.why || "Ohne Genre") : "…"}</span>`) + aiChip(t.ai);
  const row = (t, i) => `<label class="pickr ${L.off.has(i) ? "no" : ""}"><input type="checkbox" data-i="${i}" ${L.off.has(i) ? "" : "checked"} aria-label="${esc(t.title)}"><div class="thumb-wrap">${art(t)}</div>
    <div class="sl"><div class="cell-title">${esc(t.title)}</div><div class="cell-sub">${esc(t.artists.join(", "))}</div></div><div class="sgt-g">${gen(t)}</div><span class="num bp">${bpm(t)}</span></label>`;
  page.innerHTML = `${plHead({ title: j.name, tracks: songs, where, back: ["#/links?neu=1", "Anderer Link oder andere Datei"],
      tools: `<button class="btn btn--primary" id="lnSort">${icon("layers")}Sortieren lassen</button>${PLAY_TOOLS("")}<button class="btn btn--ghost" id="lnAi">${icon("sparkle")}KI-Analyse</button><span class="sep"></span>
        <label class="cons-check"><input type="checkbox" id="lnAll"><span></span></label><span id="lnHint"></span>` })}
    ${j.cut ? `<div class="notice">${icon("info")}<div>Gezeigt werden die ersten ${nSongs(songs.length)}, ${j.cut.toLocaleString("de-DE")} weitere stehen noch in der Liste. Mit „Sortieren lassen“ nimmst du alle mit.</div></div>` : ""}
    ${j.limited ? `<div class="notice">${icon("info")}<div>${esc(SVC_NAME(j.service))} zeigt über einen Link nur die ersten 100 Songs. Ist die Playlist länger, fehlen die übrigen hier.${LINK_MORE[j.service] || ""}</div></div>` : ""}
    <div id="lnRun"></div><div id="lnAiOut"></div><div id="lnList">${songs.map(row).join("")}</div>
    <div class="stk"><div class="f"><div><label class="l" for="lnDst">Wohin</label><select class="select" id="lnDst">${[["local", "Auf diesen PC"], ...plats.map(p => [p.id, `Zu ${svcShort(p.name)}`])].map(([v, n]) => `<option value="${v}" ${v === T.dst ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
      <div class="tt" id="lnTo"></div><button class="btn btn--primary" id="lnAdd"></button></div><p class="note" id="lnWhy"></p><div id="tJob"></div></div>`;
  hydrateIcons(page); Player.sync();
  const list = $("#lnList", page), all = $("#lnAll", page), add = $("#lnAdd", page), run = $("#lnRun", page), ai = $("#lnAi", page), on = () => songs.map((_, i) => i).filter(i => !L.off.has(i));
  const changed = () => {
    const sel = on(), n = sel.length, why = T.srcId ? TransferTo.why(T) : "Kein Song ausgewählt";
    add.innerHTML = `${icon("plus")}${n ? `${nSongs(n)} übernehmen` : "Übernehmen"}`; add.disabled = !!why;
    $("#lnWhy", page).textContent = why || (T.dst === "local" && j.state === "analysing" ? "Übernommen wird, sobald die Genres dieser Songs feststehen." : "");
    all.checked = n === songs.length; all.indeterminate = n > 0 && n < songs.length; all.nextElementSibling.textContent = n === songs.length ? "Alle ausgewählt" : `${n} von ${songs.length} ausgewählt`;
  };
  /* Zeile über der Liste, solange noch Genres fehlen */
  let halt = false;
  const state = () => {
    const open = j.state === "analysing" || j.stopped, wait = halt && j.state === "analysing", hints = songs.filter(t => ["hinweis", "wahrscheinlich", "markiert_ki"].includes(t.ai?.status)).length;
    if (!open) run.innerHTML = "";
    else {
      if (!run.firstChild) run.innerHTML = `<div class="prog prog--line"><div><b></b><span class="muted num"></span><button class="btn btn--sm btn--ghost"></button></div><i><b></b></i></div>`;
      const b = $("button", run); $("b", run).textContent = j.stopped ? "Genres angehalten" : wait ? "Hält nach diesem Song an …" : "Bestimme die Genres …"; $(".num", run).textContent = `${j.done} von ${j.total}`; $(".prog > i b", run).style.width = `${j.total ? j.done / j.total * 100 : 0}%`;
      b.textContent = j.stopped ? "Weitermachen" : "Anhalten"; b.disabled = wait;
      b.onclick = async () => { b.disabled = true; halt = !j.stopped; if (halt) { state(); return post("cancel"); } await post("resume"); Object.assign(j, { state: "analysing", stopped: false }); state(); follow(); };
    }
    ai.disabled = open && !L.ai; ai.title = ai.disabled ? "Geht, sobald alle Genres feststehen" : "";
    $("#lnHint", page).innerHTML = hints ? `<span class="chip chip--ai" title="Hinweise aus Tags und Angaben der Community, kein Beweis">${icon("sparkle")}${nOf(hints, "Hinweis", "Hinweise")} auf KI-Musik</span>` : "";
    $("#plFacts", page).innerHTML = plFacts({ tracks: songs, where, dist: distOf(songs.filter(t => "why" in t)) }); changed();
  };
  const follow = async () => {
    let seen = j.done;
    while (j.state === "analysing") {
      await sleep(900);
      const n = await api(`/api/import-link/${jid}?since=${seen}`).catch(() => null); if (!n || gone()) return;
      for (const [i, t] of n.neu) {
        const old = songs[i], s = songs[i] = prep(t), r = list.children[i];
        $(".sgt-g", r).innerHTML = gen(s); $(".bp", r).textContent = bpm(s);
        if (s.cover !== old.cover || s.preview_url !== old.preview_url) { $(".thumb-wrap", r).innerHTML = art(s); hydrateIcons(r); }
      }
      seen = n.done; Object.assign(j, n); if (n.neu.length || j.state !== "analysing") { state(); Player.sync(); }
    }
  };
  const pick = () => { const sel = on(); T.srcId = !L.off.size ? jid : sel.length ? `${jid}:${sel.join(",")}` : ""; T.count = sel.length; changed(); };
  list.onchange = e => { const i = +e.target.dataset.i; e.target.checked ? L.off.delete(i) : L.off.add(i); e.target.closest(".pickr").classList.toggle("no", !e.target.checked); pick(); };
  all.onchange = () => { L.off = new Set(all.checked ? [] : songs.map((_, i) => i)); $$("[data-i]", list).forEach(c => { c.checked = all.checked; c.closest(".pickr").classList.toggle("no", !all.checked); }); pick(); };
  $("#lnDst", page).onchange = e => { T.dst = e.target.value; TransferTo.draw($("#lnTo", page), T, changed); };
  add.onclick = () => TransferTo.start(T);
  $("#plPlay", page).onclick = () => Player.playList(on().map(i => songs[i]));
  $("#plShuffle", page).onclick = () => Player.playList(on().map(i => songs[i]), true);
  $("#lnSort", page).onclick = () => {
    if (!T.srcId) return toast("Kein Song ausgewählt", "err");
    if (j.state === "analysing") { L.auto = true; post("cancel"); }        // das Sortieren bestimmt die Genres selbst
    location.hash = `#/services?svc=link&pl=${enc(T.srcId)}&name=${enc(j.name)}`;
  };
  const aiOut = $("#lnAiOut", page), li = (k, v) => v?.length ? `<dt>${k}</dt><dd>${v}</dd>` : "";
  const drawAi = () => { const d = L.ai; ai.classList.toggle("on", !!d); ai.setAttribute("aria-expanded", String(!!d)); aiOut.innerHTML = d ? `<div class="card kia"><dl>${li("Stil", esc(d.stil || ""))}${li("Stimmung", esc((d.stimmung || []).join(", ")))}${li("Fällt heraus", esc((d.passt_nicht || []).join(", ")))}${li("Aufteilen in", (d.aufteilen || []).map(a => `<b>${esc(a.name)}</b>${a.beschreibung ? ` (${esc(a.beschreibung)})` : ""}`).join(", "))}${li("Passt auch", esc((d.empfehlungen || []).join(", ")))}</dl><p class="note">Einschätzung von ${esc(d.anbieter)}, kann falsch sein.</p></div>` : ""; };
  ai.onclick = async () => {
    if (L.ai) { L.ai = null; return drawAi(); }
    ai.disabled = true; ai.lastChild.textContent = "Analysiert …";
    try { const d = await api(`/api/ai/analyze/link/${jid}`, { method: "POST" }); if (L.job === jid) L.ai = d; if (page.isConnected) drawAi(); } catch (e) { toast(e.message, "err"); }
    ai.disabled = false; ai.lastChild.textContent = "KI-Analyse";
  };
  drawAi(); pick(); state(); follow(); TransferTo.draw($("#lnTo", page), T, changed);
  if (Transfer.job && Transfer.src === "link" && String(Transfer.srcId).startsWith(jid)) pollTransfer();
  lazyCovers(list, songs.slice(0, 60), i => `.pickr:nth-child(${i + 1})`);
}

/* ---------- Einwilligungen (erster Start + Einstellungen) */
const PRIVACY_URL = "https://github.com/Bigsmoke002/SH-Tunebridge/blob/main/DATENSCHUTZ.md";
const Consent = {
  LOCAL: [
    ["misses", "Liste „Nicht erkannt / Genre unbekannt“",
      "Speichert Songs, die nicht erkannt wurden oder kein Genre bekommen haben: Datum, Pegel, Art der Quelle (Anwendung/Standard/Gerät), " +
      "Treffer-Kandidaten und – falls erlaubt – was laut Player lief. Damit kannst du (und auf Wunsch der Entwickler) Lücken finden. " +
      "Bleibt auf deinem Rechner, max. 1000 Einträge, jederzeit löschbar."],
    ["player", "Was spielt gerade? (Infos aus deinem Player)",
      "Liest lokal Titel, Künstler, Album und Länge aus deinem Player/Browser. Wird genutzt für „Durchgehend“ (Songwechsel sofort bemerken), " +
      "als Hinweis in der Liste „Nicht erkannt“ und als Angebot, wenn kein Dienst den Song kennt. Nachgeschlagen wird er erst, wenn du auf „Übernehmen“ klickst. " +
      "Gespeichert wird nur das Nötigste: keine lokalen Dateipfade, Web-Adressen ohne Tracking-Parameter."],
    ["cache", "Song-Speicher & lokale Fingerabdrücke",
      "Merkt sich erkannte Songs samt Genre und kurze Fingerabdrücke (Zahlenwerte, kein Ton). Bekannte Stellen werden dann lokal wiedererkannt – " +
      "das spart Anfragen an Shazam und andere Dienste. Ohne diesen Speicher wird jeder Song jedes Mal online nachgeschlagen."],
  ],
  SERVER: [
    ["misses", "Liste „Nicht erkannt / Genre unbekannt“ senden",
      "Gesendet wird je Eintrag: Datum (ohne Uhrzeit), Art (unerkannt/Genre unbekannt), Art der Quelle, Pegel in dB, Treffer-Kandidaten der Dienste, " +
      "Song (Künstler, Titel, ISRC) bzw. Player-Titel/-Künstler/-Album/Web-Adresse, Genre-Tags, deine Notiz, App-Version. " +
      "Zweck: Erkennung und Genre-Zuordnung verbessern, gemeinsam Lücken analysieren. Nur Einträge ab jetzt; ältere nur, wenn du sie selbst sendest."],
    ["fehler", "Fehlerberichte senden (Debug)",
      "Bei einem Programmfehler: Datum, Bereich (z. B. „erkennen“), Fehlermeldung, Fehlertyp und Programmstelle (Datei:Zeile), App-Version. " +
      "Benutzername, Rechnername, Home-Pfad und Schlüssel werden vorher geschwärzt; gleiche Fehler nur einmal, höchstens 50 in der Warteschlange. " +
      "Zweck: Fehler finden und beheben. Das ausführliche Debug-Protokoll bleibt lokal."],
    ["genres", "Zur Gemeinschafts-Genre-Datenbank beitragen",
      "Je Song, den du eingeordnet hast (Playlist-Analyse oder „Genre festlegen“): Datum, Künstler, Titel, ISRC, Genre, Subgenre und Herkunft " +
      "(Playlist-Name / App / KI / von dir geändert). Nie gesendet: Playlist-Namen, ganze Playlists, Konten. Zweck: eine gemeinsame Genre-Datenbank, " +
      "die erst übernimmt, was mehrere Installationen unabhängig voneinander melden. Nur Einordnungen ab jetzt."],
    ["bibliothek", "Genres meiner Bibliothek beitragen",
      "Je Song, den die App schon kennt (Erkennen, Sortieren, „Alles einlesen“): Datum, Künstler, Titel, ISRC, Genre, Subgenre, Sicherheit. Das Genre wird nur aus " +
      "freien Quellen abgeleitet (MusicBrainz, Angaben im Titel) – nie aus Last.fm-, Deezer- oder Apple-Daten. Auch bereits vorhandene Songs, ohne Obergrenze (pro Abgleich in Portionen). " +
      "Nie Playlist-Namen, Playlists, Konten oder Hörzeiten. Zweck: die Gemeinschafts-Genre-Datenbank vergrößern."],
    ["share", "Playlists teilen (Ende-zu-Ende verschlüsselt)",
      "Nur wenn du unter „Teilen“ Playlists freigibst oder Playlists von Freunden ansiehst: Die Playlists (Titel, Künstler, Album, ISRC, Genre – nie Musik oder Cover) " +
      "werden auf deinem Rechner mit AES-256 verschlüsselt; der Server speichert nur unlesbare Blöcke, eine zufällige Kennung und das Datum der letzten Änderung. " +
      "Keine IP-Adressen, kein Konto. Lesen kann nur, wer deinen Schlüssel hat. Unbenutzte Bereiche werden nach einem Jahr gelöscht."],
    ["verzeichnis", "Öffentliches Playlist-Verzeichnis nutzen",
      "Stöbern lädt die Liste veröffentlichter Playlists vom Server (gesendet wird nur die Suchanfrage). Veröffentlichen geht nur einzeln und mit Bestätigung: " +
      "Name der Playlist, dein selbst gewähltes Pseudonym, Genre, Beschreibung und die Songs (Titel, Künstler, Album, ISRC, Länge, Dienst-IDs – nie Musik oder Cover) " +
      "sind dann für alle sichtbar. Der Server kennt dich nur als Hash deines Installations-Schlüssels; Löschen jederzeit, automatisch nach 12 Monaten ohne Aktualisierung."],
    ["relay", "Handy-Abgleich übers Internet (Ende-zu-Ende verschlüsselt)",
      "Nur für Handys, bei denen du „Unterwegs“ einschaltest: Ist das Handy nicht im selben Netz, tauschen Handy und PC den Abgleich (Erkennungen, Playlist-Änderungen, " +
      "ausgewählte Playlists – nie Audio, Konten oder Schlüssel) über eine verschlüsselte Ablage auf dem Server aus. Der Schlüssel stammt aus eurer Kopplung und verlässt die Geräte nie; " +
      "der Server sieht nur zufällige Kennungen, unlesbare Blöcke und das Datum, keine Konten (Verbindungsdaten wie IP-Adresse protokolliert die Server-Technik höchstens 12 Monate). Dieser PC fragt dafür etwa alle 6 Minuten nach. Ablagen werden beim Abschalten gelöscht, sonst nach einem Jahr ohne Nutzung."],
    ["songs", "Erkannte Songs für die Genre-Analyse senden",
      "Je erkanntem Song: Datum, Künstler, Titel, ISRC, ermitteltes Genre/Subgenre/Nische, Sicherheit, Genre-Quelle, genutzter Dienst, Tempo-Faktor, KI-Musik-Hinweis. " +
      "Kein Hörverlauf mit Uhrzeit, keine Playlists, kein Konto. Zweck: Genre-Zuordnung und Song-Analyse für alle verbessern."],
  ],
  LOAD: [
    ["genredb", "Gemeinschafts-Genre-Datenbank laden",
      "Lädt einmal am Tag eine signierte Datei (nur Song → Genre, keine Nutzerdaten) von https://shtunebridge.bs002.de und nutzt sie beim Erkennen und Sortieren. " +
      "Gesendet wird nichts – technisch sieht der Server nur die Anfrage mit deiner IP-Adresse. Die Signatur wird vor der Nutzung geprüft. " +
      "Vorausgewählt, weil es die Genre-Erkennung deutlich verbessert (berechtigtes Interesse); einfach abwählen, wenn du das nicht möchtest."],
  ],
  async dialog(first = false) {
    const c = await api("/api/consent");
    const comp = first ? await api("/api/companion").catch(() => null) : null;
    const compRow = (id, lbl, hint) => `<div class="cons-row">
        <label class="switch"><input type="checkbox" data-comp="${id}" checked><span class="track"></span></label>
        <div><div class="lbl">${esc(lbl)}</div><div class="hint">${esc(hint)}</div></div></div>`;
    const compSec = comp?.available ? `<div class="cons-h">4 · Bedienung am Desktop <span>(jederzeit unter Einstellungen → Darstellung änderbar)</span></div>
      ${compRow("bubble", "Schwebe-Icon anzeigen", "Kleines Icon, das immer im Vordergrund bleibt: ein Klick erkennt die Musik, die gerade am Rechner läuft. Lässt sich frei verschieben.")}
      ${compRow("tray", "Symbol in der Statusleiste (Tray)", "Symbol neben der Uhr: Erkennen, App öffnen, Beenden. Solange es an ist, legt das Fenster-✕ die App dorthin, statt sie zu beenden.")}` : "";
    const sw = (group, [id, lbl, hint]) => `<div class="cons-row">
        <label class="switch"><input type="checkbox" data-c="${group}.${id}" ${c[group][id] ? "checked" : ""}><span class="track"></span></label>
        <div><div class="lbl">${esc(lbl)}</div><div class="hint">${esc(hint)}</div></div></div>`;
    const body = `<div class="cons">
      <p class="cons-intro">SH-Tunebridge sammelt so wenig wie möglich – und nur anonym bzw. pseudonym. Hier legst du einmal fest, was erlaubt ist.
        Alles lässt sich später unter <b>Einstellungen → Datenschutz</b> ändern oder widerrufen.</p>
      <div class="cons-h">1 · Auf diesem Rechner speichern <span>(nur lokal, verlässt den Rechner nicht)</span></div>
      ${this.LOCAL.map(r => sw("local", r)).join("")}
      <div class="cons-h">2 · Vom Entwickler laden <span>(nichts wird gesendet – vorausgewählt, abwählbar)</span></div>
      ${this.LOAD.map(r => sw("server", r)).join("")}
      <div class="cons-h">3 · An den Entwickler senden <span>(freiwillig – standardmäßig aus)</span></div>
      <div class="cons-box">
        <label class="cons-check"><input type="checkbox" data-c="server.domain" ${c.server.domain ? "checked" : ""}>
          <span>Ich erlaube, dass die unten ausgewählten Daten <b>ohne Namen, Konto, Rechnernamen oder Ton</b> ausschließlich an
          <code>https://${esc(c.domain)}</code> gesendet werden (verschlüsselt per HTTPS; Server des Entwicklers in Deutschland).</span></label>
        <div class="hint" style="margin:6px 0 2px 26px">Zur Einordnung: Die Einträge tragen eine zufällige Installations-Kennung (Hash eines Schlüssels, der nur auf deinem Rechner liegt) –
          damit kannst <b>nur du</b> deine Daten dort einsehen und löschen. Sie verrät nicht, wer du bist (pseudonym). Darum ist das Senden nur <b>teilweise anonym</b>:
          Die Annahme-Software speichert keine IP-Adressen, aber die vorgeschaltete Firewall (pfSense) und der Proxy (Nginx Proxy Manager)
          protokollieren IP-Adresse, Zeitpunkt und Anfrage bis zu 12 Monate – zum Schutz vor DDoS-Angriffen, Hacking, Bots und Spam.
          Deine Einträge werden höchstens 12 Monate aufbewahrt.</div>
        <div class="cons-srv ${c.server.domain ? "" : "off"}">${this.SERVER.map(r => sw("server", r)).join("")}
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px"><button type="button" class="btn btn--sm btn--ghost" data-cons-none>Alle abwählen</button><button type="button" class="btn btn--sm" data-cons-all>Alle erlauben</button></div></div>
      </div>
      ${compSec}
      <div class="cons-h">${compSec ? 5 : 4} · Datenschutzerklärung</div>
      <label class="cons-check"><input type="checkbox" data-c="privacy" ${c.privacy_at ? "checked" : ""}>
        <span>Ich habe die <a href="${PRIVACY_URL}" target="_blank" rel="noopener">Datenschutzerklärung</a> gelesen und bin einverstanden.
        Kontakt für Datenschutzanfragen: <a href="mailto:info@smokes-hub.de">info@smokes-hub.de</a> · Discord: Bigsmoke002.de</span></label>
    </div>`;
    modal({
      title: first ? "Willkommen bei SH-Tunebridge" : "Einwilligungen ändern",
      text: first ? "Bevor es losgeht: einmal kurz festlegen, welche Daten erhoben werden dürfen." : "",
      body, wide: true, sticky: first, cancel: first ? null : "Abbrechen", confirm: "Speichern",
      onConfirm: async box => {
        const v = k => $(`[data-c="${k}"]`, box).checked, v2 = k => $(`[data-comp="${k}"]`, box).checked;
        if (!v("privacy")) { toast("Bitte die Datenschutzerklärung bestätigen", "err"); throw { silent: true }; }
        const body = { privacy: true, local: {}, server: { domain: v("server.domain") } };
        this.LOCAL.forEach(([id]) => body.local[id] = v(`local.${id}`));
        this.SERVER.forEach(([id]) => body.server[id] = body.server.domain && v(`server.${id}`));
        this.LOAD.forEach(([id]) => body.server[id] = v(`server.${id}`));
        await api("/api/consent", { method: "POST", body });
        if (compSec) await api("/api/companion", { method: "POST", body: { bubble: v2("bubble"), tray: v2("tray") } })
          .catch(e => toast(e.message, "err"));
        toast("Gespeichert");
        const pb = $("#privacyBox"); if (pb) Privacy.render(pb);
        if (body.server.genredb) toast("Die Gemeinschafts-Datenbank wird im Hintergrund geladen");
      },
    });
    // „Speichern“ erst, wenn die Datenschutzerklärung bestätigt ist (vorher sichtbar gesperrt)
    const priv = $('[data-c="privacy"]'), ok = $('#modal [data-m="ok"]');
    const gate = () => { if (ok) { ok.disabled = !priv.checked; ok.title = priv.checked ? "" : "Erst die Datenschutzerklärung bestätigen"; } };
    priv.addEventListener("change", gate); gate();
    const dom = $('[data-c="server.domain"]');
    const sync = () => {
      $(".cons-srv").classList.toggle("off", !dom.checked);
      $$(".cons-srv input").forEach(i => { i.disabled = !dom.checked; if (!dom.checked) i.checked = false; });
    };
    dom.onchange = sync; sync();
    $("[data-cons-all]").onclick = () => { if (!dom.checked) { dom.checked = true; sync(); } $$(".cons-srv input").forEach(i => i.checked = true); };
    $("[data-cons-none]").onclick = () => $$(".cons-srv input").forEach(i => i.checked = false);
  },
  async checkFirstStart() {
    const c = await api("/api/consent").catch(() => null);
    if (c?.needs_onboarding) this.dialog(true);
  },
};

/* ---------- Datenschutz */
/* Was beim Entwickler liegt: ansehen und sofort löschen – muss immer erreichbar sein, auch wenn hier keine Liste mehr ist */
const MyData = {
  async show() {
    try { const r = await api("/api/misses/server"); modal({ title: "Beim Entwickler gespeichert", text: `${nOf(r.gespeichert, "Eintrag", "Einträge")} von dir${r.identity ? ` (Kennung ${r.identity})` : ""}.${r.aufbewahrung_tage ? ` Nach spätestens ${r.aufbewahrung_tage} Tagen werden sie automatisch gelöscht.` : ""}`, confirm: "OK", cancel: null }); }
    catch (e) { toast(e.message, "err"); }
  },
  drop() {
    modal({ title: "Alles von dir beim Entwickler löschen?", text: "Alle Einträge, die du je gesendet hast, werden auf dem Server sofort gelöscht. Deine lokale Liste bleibt.", confirm: "Löschen", danger: true,
      onConfirm: async () => { try { const r = await api("/api/misses/server-delete", { method: "POST" }); toast(`${nOf(r.geloescht, "Eintrag", "Einträge")} auf dem Server gelöscht`); } catch (e) { toast(e.message, "err"); throw { silent: true }; } } });
  },
};
const Privacy = {
  async render(box) {
    const [d, c] = await Promise.all([api("/api/privacy").catch(() => null), api("/api/consent").catch(() => null)]);
    if (!d || !c || !document.body.contains(box)) return;
    const allowed = Consent.SERVER.filter(([id]) => c.server.domain && c.server[id]).map(([, l]) => l.replace(/ senden$/, "")), was = $("#pvFlow", box)?.open;
    const P = d.prefs, raw = d.engines.filter(e => RAW_ENGINES[e]).map(e => RAW_ENGINES[e]).join(" und ") || "AudD oder ACRCloud", h = t => `<div class="section-title">${t}</div>`;
    const flow = [
      ["Shazam", "Fingerabdruck der Aufnahme, kein hörbares Audio („Als Slowed/Sped-up suchen“ per Knopf: bis zu 3 weitere)", "Nur nach Klick auf „Erkennen“"],
      [raw, "Aufnahme-Ausschnitt (Audio)", "Nur mit deiner Zustimmung, siehe Schalter oben"],
      ["Deezer, iTunes-Suche, Last.fm, MusicBrainz", "Künstler und Titel (für Cover, Hörprobe, Genre, Mikro-Genre)", "Nach einer Erkennung, beim Sortieren, beim Einlesen von Links und Dateien, wenn du einen nicht erkannten Song vom Player übernimmst und wenn du unter „Gelernte Genres“ auf „Neu nachschlagen“ klickst"],
      ["Der Dienst, von dem ein Link stammt", "Adresse des Songs, Albums oder der Playlist", "Wenn du einen Link einfügst oder einen nicht erkannten Song vom Player übernimmst"],
      ["SoundCloud (Genre, das der Künstler angegeben hat)", "Adresse des Songs, notfalls die Kennung des Künstlers. Übernimmst du einen Song, der dort aus einer Liste läuft: Titel und Künstler. Was der Künstler angegeben hat, bleibt im Arbeitsspeicher und geht an keine KI", "Nur mit verbundenem Konto: bei Songs und Links von SoundCloud, wenn kein anderer Dienst das Genre genau kennt"],
      ["Spotify, TIDAL, Deezer, Last.fm, YouTube, SoundCloud", "Abruf deiner Playlists und Likes, bei Spotify und TIDAL auf Wunsch neue Playlists anlegen", "Unter „Meine Musik“ und „Dienste“ und beim automatischen Abgleich (nur verbundene Dienste)"],
      ["Google (YouTube), SoundCloud", "Anmeldung über deine eigene App, das Zugangszeichen bleibt auf diesem Rechner", "Nur wenn du die Anmeldung einrichtest"],
      ["Deezer („Mehr vom Künstler“)", "Kennung des geprüften Songs und seines Künstlers", "Beim Öffnen eines Songs"],
      ["YouTube, Spotify („Ersatz-Hörprobe“)", "Beim Laden des offiziellen Players: IP-Adresse, Geräteinfos, ggf. Cookies. Zum Finden: Titel und Künstler an die YouTube-Suche (eigener Zugang)", "Nur nach Einwilligung je Anbieter und nur, wenn Deezer und Apple keine Hörprobe haben"],
      ["Deezer, Apple (iTunes-Suche, Charts), MusicBrainz („Entdecken“)", "Suchbegriff bzw. Kennung oder Name des angetippten Künstlers, Albums oder Genres. MusicBrainz-Cover lädt das Cover Art Archive (archive.org)", "Nur beim Suchen und Öffnen unter „Entdecken“, je Quelle abschaltbar. Ergebnis höchstens 1 Stunde im Arbeitsspeicher"],
      ["Last.fm, Discogs („Entdecken“)", "Dasselbe, mit deinem eigenen Last.fm-Schlüssel bzw. Discogs-Token. Bei Last.fm auch das gewählte Genre-Tag", "Nur wenn eingetragen und die Quelle eingeschaltet ist"],
      ["Deezer („Remixe und Versionen“)", "Titel und Hauptkünstler des Songs", "Nur nach Klick auf „Remixe und Versionen suchen“"],
      ["Deezer („Mix erstellen“)", "Eingegebener Künstlername bzw. Kennungen der gewählten und ähnlicher Künstler", "Nur beim Suchen und Erstellen eines Mixes"],
      ["MusicBrainz, Last.fm („Mix erstellen“ nach Genre)", "Nur der Genre-Name als Tag (z. B. „liquid funk“). Last.fm nur mit eigenem Schlüssel", "Nur beim Erstellen eines Genre-Mixes"],
      ["Genres prüfen", "Deine Einordnungen bleiben lokal, Playlist-Namen werden nur lokal ausgewertet", c.server.genres ? "Beiträge: mit deiner Einwilligung" : "Beiträge: aus"],
      [`${c.domain} (Gemeinschafts-Genre-Datenbank)`, "Nur die Anfrage. Die Datei ist signiert und enthält nur Song → Genre", c.server.genredb && c.privacy_at ? "Einmal am Tag (abwählbar)" : "Aus"],
      [`${c.domain} (Teilen mit Freunden)`, "Nur verschlüsselte Blöcke, der Server kann sie nicht lesen", c.server.share ? "Beim Teilen und Ansehen von Playlists deiner Freunde" : "Aus"],
      [`${c.domain} (öffentliches Verzeichnis)`, "Beim Stöbern die Suchanfrage. Beim Veröffentlichen Name, Pseudonym, Genre, Beschreibung und Songs, für alle sichtbar", c.server.verzeichnis ? "Nur unter „Teilen › Verzeichnis“" : "Aus"],
      ["Dein gekoppeltes Handy (Android-App)", "Erkennungen und lokale Playlists, Ende-zu-Ende verschlüsselt, direkt im eigenen Netz, kein Server dazwischen", "Nur wenn du unter „Handy und Discord“ das Erkennen der Netzwerke erlaubst, ein Handy koppelst und es am PC zulässt, und nur in den dort gewählten Netzen"],
      ["Offizielle Player (YouTube, Spotify, Apple, TIDAL, SoundCloud, Deezer)", "IP-Adresse, Geräteinfos, ggf. Cookies des Anbieters", "Erst nach deinem Klick auf „Player laden“"],
      ["Deezer, Apple (Cover, Hörproben)", "Deine IP-Adresse beim Laden", "Beim Anzeigen und Abspielen"],
      ["TIDAL, Spotify, YouTube, SoundCloud (Übertragen)", "Titel und Künstler zum Suchen, Name der neuen Playlist. YouTube braucht dafür dein extra Schreibrecht", "Nur wenn verbunden und du überträgst"],
      ["GitHub", "Deine IP-Adresse", "Update-Prüfung stündlich"],
      ["Hugging Face, GitHub", "Deine IP-Adresse", "Einmalig beim Herunterladen eines KI-Modells"],
      ["KI auf diesem PC", "Nichts, läuft komplett auf deinem Rechner", ""],
      ["Claude, OpenAI, Gemini (KI)", "Künstler, Titel, Album, Tags und Genre-Ergebnisse, kein Ton", "Nur mit eigenem Zugang und deiner Zustimmung: nach Klick auf „KI-Analyse“ und, wenn du es einschaltest, nach einer Erkennung, beim Sortieren und bei „Neu nachschlagen“"],
      ["Debug-Protokoll", "Nichts, nur lokal. Den Bericht verschickst du selbst", "Standardmäßig aus"],
      ["Song-Speicher und Fingerabdrücke", "Nichts. Bekannte Songs werden lokal wiedererkannt, das spart Anfragen", ""],
      ["Liste „Nicht erkannt“", c.local.misses ? "Nur lokal gespeichert" : "Abgeschaltet", ""],
      [c.domain, allowed.length ? allowed.join(", ") : "Nichts", allowed.length ? "Automatisch alle 6 Stunden, nur mit deiner Einwilligung" : "Nur mit deiner Einwilligung"],
    ];
    const list = (title, items, grp, ok) => `<div class="pv-h">${title}</div>${items.map(([id, l]) => { const on = ok && c[grp][id]; return `<div class="pv-r"><span>${esc(l)}</span><b class="${on ? "on" : ""}">${on ? "Erlaubt" : "Aus"}</b></div>`; }).join("")}`;
    box.innerHTML = `<div class="card opts">
        ${optR("Datenschutzerklärung", c.privacy_at ? `Bestätigt am ${new Date(c.privacy_at * 1000).toLocaleDateString("de-DE")}` : "Noch nicht bestätigt. Bis dahin wird nichts gesendet", `<a class="btn btn--ghost" href="${PRIVACY_URL}" target="_blank" rel="noopener">Lesen</a><button class="btn btn--primary" data-cons-edit>Einwilligungen ändern</button>`)}
        <div class="pv">${list(`An den Entwickler senden <small>${esc(c.domain)}</small>`, Consent.SERVER, "server", c.server.domain)}${list("Vom Entwickler laden", Consent.LOAD, "server", true)}${list("Auf diesem PC speichern", Consent.LOCAL, "local", true)}</div>
        ${allowed.length ? optR("Jetzt senden", `Sonst geht es von selbst alle 6 Stunden${c.pending_errors ? `, ${nOf(c.pending_errors, "Fehlerbericht wartet", "Fehlerberichte warten")}` : ""}`, `<button class="btn" data-cons-send>${icon("upload")}Jetzt senden</button>`) : ""}
      </div>
      ${h("Ton bei der zweiten Erkennung")}<div class="card opts">
        ${optS(`Ton vom PC an ${esc(raw)} senden`, "Bringt mehr Treffer. Laufende Sprach- und Videoanrufe würden mitgeschickt", `data-pref="send_audio_desktop"`, P.send_audio_desktop)}
        ${optS(`Ton vom Mikrofon an ${esc(raw)} senden`, "Nicht empfohlen: Gespräche im Raum würden mitgeschickt (§ 201 StGB)", `data-pref="send_audio_mic"`, P.send_audio_mic)}
      </div>
      ${h("Musik anderer Anbieter im Fenster")}<div class="card opts"><div class="opts-in" id="embedConsents"></div>
        ${optR("Quellen in „Entdecken“", `<span data-ds-state>…</span>`, `<button class="btn" data-ds-edit>Ändern</button>`)}
      </div>
      ${h("Gespeicherte Daten")}<div class="card opts">
        ${optR("Erkennungsverlauf", `${nOf(d.history, "Eintrag", "Einträge")}. Deine Playlists bleiben erhalten. Ältere Stände stecken auch in deinen Sicherungen`, `<button class="btn" data-clear="history" ${d.history ? "" : "disabled"}>${icon("trash")}Löschen</button>`)}
        ${optR("Zwischenspeicher und Sicherungen", "Song-Speicher, Fingerabdrücke, Tags und deine Sicherungen", `<a class="btn" href="#/settings?tab=speicher">Ansehen</a>`)}
        ${optR("Beim Entwickler gespeichert", d.server_id ? `Dort bist du nur als Kennung ${esc(d.server_id)} bekannt` : "Nichts, diese Installation hat noch nichts gesendet", d.server_id ? `<button class="btn" data-my="show">Nachsehen</button><button class="btn" data-my="drop">${icon("trash")}Alles löschen</button>` : "")}
      </div>
      ${fold("Was geht wohin?", "Jeder Dienst, was er bekommt und wann", `<div class="privacy-flow">${flow.map(([w, what, when]) => `<div class="pf-row"><b>${esc(w)}</b><span>${esc(what)}</span><em>${esc(when)}</em></div>`).join("")}</div>`, { id: "pvFlow", open: was })}
      <p class="note">Kein Tracking, keine Werbung, kein Konto bei SH-Tunebridge. Aufnahmen werden nie gespeichert. Alles andere liegt nur auf deinem Rechner.</p>`;
    const embBox = $("#embedConsents", box);
    const drawEmb = () => {
      const ok = Embeds.ok(), ids = Object.keys(ok);
      embBox.innerHTML = `${optR("Offizielle Player", ids.length ? `Laden sofort bei: ${ids.map(id => `${esc(Embeds.NAMES[id] || id)} (seit ${new Date(ok[id]).toLocaleDateString("de-DE")})`).join(", ")}` : "Jeder Player lädt erst nach deinem Klick",
          ids.length ? `<button class="btn" data-emb-reset>Alle widerrufen</button>` : "")}
        ${optR("Ersatz-Hörprobe von YouTube oder Spotify", `<span data-fb-state>…</span>`, `<button class="btn" data-fb-edit>Ändern</button>`)}`;
      Fallback.get(true).then(fs => {
        const el = $("[data-fb-state]", embBox); if (!el || !fs) return;
        const on = ["youtube", "spotify"].filter(k => fs[k]);
        el.textContent = on.length ? `Erlaubt für ${on.map(k => `${Embeds.NAMES[k]} (seit ${new Date(fs.at[k] * 1000).toLocaleDateString("de-DE")})`).join(", ")}. Nur wenn Deezer und Apple keine Hörprobe haben, und nur sichtbar eingebettet`
          : "Aus. Gibt es bei Deezer und Apple keine Hörprobe, bleibt sie weg";
      });
      $("[data-fb-edit]", embBox).onclick = () => Fallback.dialog(() => drawEmb());
      const rb = $("[data-emb-reset]", embBox);
      if (rb) rb.onclick = () => { store.set("embedOk", {}); toast("Einwilligungen für Player widerrufen"); drawEmb(); };
    };
    drawEmb();
    const dsState = () => discSources(true).then(s => { const el = $("[data-ds-state]", box); if (!el || !s) return;
      const on = s.sources.filter(x => x.on && x.available).map(x => x.name);
      el.textContent = `Eingeschaltet: ${on.length ? on.join(", ") : "keine"}. Gesendet wird nur, was du dort suchst oder anklickst`; });
    dsState();
    $("[data-ds-edit]", box).onclick = () => discSourcesDialog(dsState);
    hydrateIcons(box);
    $("[data-cons-edit]", box).onclick = () => Consent.dialog(false);
    $$("[data-my]", box).forEach(b => b.onclick = () => MyData[b.dataset.my]());
    const sendBtn = $("[data-cons-send]", box);
    if (sendBtn) sendBtn.onclick = async () => {
      sendBtn.disabled = true;
      try { const r = await api("/api/consent/send-now", { method: "POST" }); const n = Object.values(r.gesendet).reduce((a, b) => a + b, 0);
        toast(n ? `${nOf(n, "Eintrag", "Einträge")} gesendet` : "Nichts Neues zu senden"); this.render(box); }
      catch (e) { toast(e.message, "err"); sendBtn.disabled = false; }
    };
    $$("[data-pref]", box).forEach(i => i.onchange = () => { savePrefs({ [i.dataset.pref]: i.checked }); toast(i.checked ? "Der Ton wird mitgesendet" : "Nur noch der Fingerabdruck an Shazam"); });
    const label = { history: "Erkennungsverlauf löschen?", previews: "Hörproben-Zwischenspeicher leeren?", cache: "Zwischenspeicher leeren?" };
    $$("[data-clear]", box).forEach(b => b.onclick = () => modal({ title: label[b.dataset.clear], text: "Das lässt sich nicht rückgängig machen (außer über eine Sicherung).", confirm: "Löschen", danger: true,
      onConfirm: async () => { await api("/api/privacy/clear", { method: "POST", body: { [b.dataset.clear]: true } }); toast("Gelöscht"); refreshMeta(); this.render(box); } }));
  },
};

const Storage = {
  async render(box) {
    const d = await api("/api/storage").catch(() => null);
    if (!d || !document.body.contains(box)) return;
    const total = d.rows.reduce((a, r) => a + r.bytes, 0), sv = d.saved || {}, num = n => (n || 0).toLocaleString("de-DE");
    const unit = r => r.id === "fingerprints" ? nOf(r.count, "Wert", "Werte") : ["previews", "logs"].includes(r.id) ? nOf(r.count, "Datei", "Dateien") : nOf(r.count, "Eintrag", "Einträge");
    box.innerHTML = `<div class="nums"><div><b>${fmtSize(d.db_bytes)}</b><span>Datenbank</span></div><div><b>${fmtSize(d.backups.bytes)}</b><span>${nOf(d.backups.count, "Sicherung", "Sicherungen")}</span></div>
        <div title="${num(sv.shazam)}× Shazam, lokal wiedererkannt. ${num(sv.lookups)}× Deezer, Last.fm und iTunes, aus dem Song-Speicher"><b>${num((sv.shazam || 0) + (sv.lookups || 0))}</b><span>Online-Abfragen gespart</span></div>
        <div title="Höchstens ${num(d.ram?.max)}. Hörproben werden nie gespeichert, nur abgespielt"><b>${num(d.ram?.count)}</b><span>Einträge im Arbeitsspeicher</span></div></div>
      <div class="card opts">${d.rows.map(r => `<label class="r sto${r.count ? "" : " off"}"><input type="checkbox" data-pick="${r.id}" ${r.count ? "" : "disabled"}><span>${esc(r.label)}<small>${esc(r.hint)}</small></span>
        <i><b style="width:${total ? Math.max(r.bytes ? 2 : 0, Math.round(r.bytes / total * 100)) : 0}%"></b></i><span class="val"><b>${r.count ? fmtSize(r.bytes) : "Leer"}</b>${r.count ? `<small>${unit(r)}</small>` : ""}</span></label>`).join("")}</div>
      <div class="btn-row"><button class="btn" id="storClear" disabled>${icon("trash")}Auswahl leeren</button><button class="btn btn--ghost" id="storCache">Alle Zwischenspeicher leeren</button></div>
      <p class="note">Verlauf, Playlists, gelernte Genres und deine KI-Markierungen bleiben immer erhalten. Geleertes füllt sich bei Bedarf wieder, das kostet dann erneut Online-Abfragen. Ordner: <span class="path">${esc(d.data_dir)}</span></p>`;
    hydrateIcons(box);
    const picks = () => $$("[data-pick]:checked", box).map(i => i.dataset.pick);
    $$("[data-pick]", box).forEach(i => i.onchange = () => { $("#storClear", box).disabled = !picks().length; });
    const clear = (what, title) => modal({ title, text: `Betrifft: ${what.map(w => d.rows.find(r => r.id === w).label).join(", ")}.`, confirm: "Leeren", danger: true,
      onConfirm: async () => { const r = await api("/api/storage/clear", { method: "POST", body: { what } }); toast(`Geleert. Die Datenbank hat jetzt ${fmtSize(r.db_bytes)}`); this.render(box); } });
    $("#storClear", box).onclick = () => clear(picks(), "Ausgewählte Bereiche leeren?");
    $("#storCache", box).onclick = () => clear(["songs", "fingerprints", "tags", "similar", "links", "other"], "Zwischenspeicher leeren?");
  },
};

const MISS_WHY = { unerkannt: "Nicht erkannt", genre: "Genre unbekannt" };
const Misses = {
  /* changed: läuft, wenn hier Einträge verschwinden (übernommen oder gelöscht), damit Verlauf und Zahlen daneben stimmen */
  async render(box, changed) {
    const again = () => { changed?.(); return this.render(box, changed); };
    const d = await api("/api/misses").catch(() => null);
    if (!d || !document.body.contains(box)) return;
    const items = d.items, sent = items.filter(m => m.sent).length;
    if (!items.length) {
      box.innerHTML = `<div class="empty">${icon("check")}<h3>Nichts offen</h3><p>Erkennt die App einen Song nicht oder findet sie kein Genre, steht er hier: mit Zeit, Pegel und dem Titel, den dein Player gemeldet hat.</p></div>`;
      return hydrateIcons(box);
    }
    const name = m => (m.song ? `${m.song.artist} – ${m.song.title}` : [m.player?.artist, m.player?.title].filter(Boolean).join(" – ")) || "Unbekannter Song";
    const det = m => {
      const x = m.details || {}, p = [MISS_WHY[m.kind] || m.kind, relTime(m.ts)], errs = Object.entries(x.fehler || {});
      if (m.kind === "genre") { const t = Object.keys(x.tags || {}); return [...p, t.length ? `Tags: ${t.slice(0, 8).join(", ")}` : "keine Tags gefunden"]; }
      if (!m.song && (m.player?.artist || m.player?.title)) p.push("Titel laut Player");
      if (m.level_db != null) p.push(`${Math.round(m.level_db)} dB`);
      if (x.unsichere_treffer?.length) p.push(`unsicher: ${x.unsichere_treffer.join("; ")}`);
      if (x.tempo_versuche?.length) p.push(`Tempo-Versuche: ${x.tempo_versuche.join("; ")}`);
      if (errs.length) p.push(errs.map(([k, v]) => `${k}: ${v}`).join("; "));
      if (m.player?.url) p.push(m.player.url.replace(/^https?:\/\//, "").slice(0, 60));
      return p;
    };
    box.innerHTML = `<div class="tools"><button class="btn btn--primary" id="mSend">${icon("upload")}<span></span></button><button class="btn" id="mExport">${icon("download")}Als Datei speichern</button>
        <button class="btn btn--ghost" id="mMore" aria-haspopup="menu" aria-expanded="false">Mehr${icon("chevron")}</button></div>
      <div>${items.map(m => `<div class="mis${m.take ? " mis--take" : ""}"><input type="checkbox" data-mid="${m.id}" aria-label="${esc(name(m))} auswählen"><div><b>${esc(name(m))}</b><small>${esc([...det(m), ...(m.sent ? ["gesendet"] : [])].join(" · "))}</small></div>
        ${m.take ? `<button class="btn btn--sm" data-take="${m.id}" title="Der Titel stimmt? Dann kommt der Song in den Verlauf, mit Genre und Cover">Übernehmen</button>` : ""}<input class="input" data-note="${m.id}" value="${esc(m.note || "")}" placeholder="Notiz, z. B. der richtige Titel" aria-label="Notiz zu ${esc(name(m))}" maxlength="500"></div>`).join("")}</div>
      <p class="note">${nOf(items.length, "Eintrag", "Einträge")}${sent ? `, davon ${sent} schon gesendet` : ""}. Ohne Auswahl gilt ein Knopf für alle. Weitergegeben werden nur diese Angaben, kein Ton und kein Rechner- oder Gerätename. Von selbst gesendet wird nur, wenn du es unter <a href="#/settings?tab=datenschutz">Datenschutz</a> erlaubt hast.</p>`;
    hydrateIcons(box);
    const ids = () => { const p = $$("[data-mid]:checked", box).map(i => +i.dataset.mid); return p.length ? p : null; };
    const label = () => { const n = ids()?.length; $("#mSend span", box).textContent = `${n || "Alle"} an den Entwickler senden`; };
    label(); $$("[data-mid]", box).forEach(i => i.onchange = label);
    $$("[data-note]", box).forEach(i => i.onchange = () => api(`/api/misses/${i.dataset.note}/note`, { method: "POST", body: { note: i.value } }).then(() => toast("Notiz gespeichert"), e => toast(e.message, "err")));
    $$("[data-take]", box).forEach(b => b.onclick = async () => {
      b.disabled = true;
      try {
        const { track: t } = await api(`/api/misses/${b.dataset.take}/take`, { method: "POST" });
        toast(`Im Verlauf: ${t.artists[0]} – ${t.title} · ${t.subgenre || t.genre || "noch ohne Genre"}`);
        refreshMeta(); again();
      } catch (e) { b.disabled = false; toast(e.message, "err"); }
    });
    const fetchSel = async sel => { try { return await api("/api/misses/preview", { method: "POST", body: { ids: sel } }); } catch (e) { toast(e.message, "err"); } };
    const show = async () => { const data = await fetchSel(ids()); if (data) modal({ title: `Das würde gesendet: ${nOf(data.eintraege.length, "Eintrag", "Einträge")}`, body: `<pre class="dbg-pre">${esc(JSON.stringify(data, null, 1))}</pre>`, confirm: "Schließen", cancel: null }); };
    const del = () => { const sel = ids(); modal({ title: sel ? `${nOf(sel.length, "Eintrag", "Einträge")} löschen?` : "Alle Einträge löschen?", text: "Gelöscht wird nur auf diesem PC.", confirm: "Löschen", danger: true,
      onConfirm: async () => { await api("/api/misses/delete", { method: "POST", body: { ids: sel } }); again(); } }); };
    $("#mMore", box).onclick = e => { const n = ids()?.length; CtxMenu.menu(e.currentTarget, [
      { icon: "info", label: "Ansehen, was gesendet würde", run: show },
      ...(d.server?.identity ? [{ icon: "globe", label: "Was liegt beim Entwickler?", hint: `Dort bist du nur als ${d.server.identity} bekannt`, run: () => MyData.show() },
        { icon: "trash", bad: true, label: "Meine Daten beim Entwickler löschen", run: () => MyData.drop() }] : []),
      "-", { icon: "trash", bad: true, label: n ? `Auswahl löschen (${n})` : "Alle Einträge löschen", run: del }]); };
    $("#mExport", box).onclick = async () => {
      try { const r = await api("/api/misses/export", { method: "POST", body: { ids: ids() } });
        modal({ title: "Gespeichert", text: `${nOf(r.count, "Eintrag", "Einträge")} in ${esc(r.name)}`, confirm: "Ordner öffnen", cancel: "Schließen",
          onConfirm: () => api("/api/debug/open-folder", { method: "POST", body: { folder: r.folder } }) }); }
      catch (e) { toast(e.message, "err"); }
    };
    $("#mSend", box).onclick = async () => {
      const sel = ids(), data = await fetchSel(sel);
      if (!data) return;
      modal({ title: `${nOf(data.eintraege.length, "Eintrag", "Einträge")} an den Entwickler senden?`,
        body: `<div class="privacy-note"><p>Gesendet wird <b>genau das</b> hier unten, verschlüsselt (HTTPS) an <code>${esc(d.server?.url || "")}</code>.</p>
          <ul><li>Kein Ton, kein Rechner- oder Gerätename, kein Konto. Deine Installation ist dort nur eine zufällige Kennung.</li>
          <li>Auf dem Server wird es sofort verschlüsselt, lesen kann es nur der Entwickler auf seinem eigenen Rechner. Deine IP-Adresse wird nicht gespeichert.</li>
          <li>Zweck: Erkennung und Genres verbessern. Aufbewahrt höchstens 12 Monate.</li>
          <li>Du kannst alles jederzeit wieder löschen, unter „Einstellungen › Datenschutz › Beim Entwickler gespeichert“.</li></ul></div>
          <pre class="dbg-pre" style="max-height:34vh">${esc(JSON.stringify(data, null, 1))}</pre>`,
        confirm: "Ja, senden",
        onConfirm: async () => {
          try { const r = await api("/api/misses/send", { method: "POST", body: { ids: sel } });
            toast(`Gesendet: ${r.angenommen} neu${r.schon_da ? `, ${r.schon_da} waren schon da` : ""}. Danke!`); again(); }
          catch (e) { toast(`Senden fehlgeschlagen: ${e.message}`, "err"); }
        } });
    };
  },
};

/* ================================================================= Datenverbrauch */
const fmtBytes = n => n >= 1e9 ? `${(n / 1e9).toLocaleString("de-DE", { maximumFractionDigits: 2 })} GB` : n >= 1e6 ? `${(n / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`
  : n >= 1e3 ? `${Math.round(n / 1e3)} KB` : `${n | 0} B`;
const fmtRate = n => `${fmtBytes(n)}/s`;
/* Einstellungen › Gemeinschaft: Genres beitragen (manuell/automatisch) und die Gemeinschafts-Datenbank laden */
const Community = {
  OPTS: [
    ["genres", "Eigene Einordnungen beitragen", "Songs, deren Genre du selbst festgelegt oder beim Sortieren korrigiert hast: Künstler, Titel, ISRC, Genre, Subgenre, Herkunft. Zählen am meisten."],
    ["bibliothek", "Genres meiner Bibliothek beitragen", "Für die Songs, die die App schon kennt (Erkennen, Sortieren, „Alles einlesen“): Künstler, Titel, ISRC, Genre, Subgenre, Sicherheit. Das Genre wird dafür nur aus freien Quellen abgeleitet (MusicBrainz, Angaben im Titel) und nur gesendet, wenn es mit dem Ergebnis der App übereinstimmt – Daten von Last.fm, Deezer oder Apple fließen nicht ein. Nie Playlist-Namen, Playlists, Konten oder Hörzeiten."],
    ["genredb", "Gemeinschafts-Datenbank laden", "Holt die signierte Datenbank (nur Song → Genre, keine Nutzerdaten) und nutzt sie beim Erkennen und Sortieren. Gesendet wird dabei nur die Anfrage."],
  ],
  async render(box) {
    if (!box) return;
    let d; try { d = await api("/api/community?pending=0"); } catch (e) { box.innerHTML = `<div class="notice">${icon("info")}<div>${esc(e.message)}</div></div>`; return hydrateIcons(box); }
    const when = ts => new Date(ts * 1000).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }), h = t => `<div class="section-title">${t}</div>`;
    const ready = d.privacy && d.domain, auto = d.mode === "auto";
    const any = Object.values(d.consent).some(Boolean), canSync = d.privacy && (ready || d.consent.genredb);
    const did = d.last ? [d.last.genres && nOf(d.last.genres, "Einordnung", "Einordnungen"), d.last.bibliothek && `${nSongs(d.last.bibliothek)} aus der Bibliothek`, d.last.genredb && "Datenbank aktualisiert"].filter(Boolean) : [];
    const lib = n => `${nSongs(d.lib_sent)} beigetragen, ${n == null ? "zähle die übrigen …" : `${n.toLocaleString("de-DE")} bereit`}`;
    box.innerHTML = `
      ${ready ? "" : `<div class="card opts"><div class="r r--wide"><span>Zuerst bestätigen<small>Ohne diese beiden Haken wird nichts gesendet</small></span><div>
        <label class="cons-check"><input type="checkbox" id="cmP" ${d.privacy ? "checked disabled" : ""}><span>Ich habe die <a href="${PRIVACY_URL}" target="_blank" rel="noopener">Datenschutzerklärung</a> gelesen und bin einverstanden.</span></label>
        <label class="cons-check"><input type="checkbox" id="cmD"><span>Ich erlaube, dass die unten ausgewählten Daten an den Server des Entwicklers (Deutschland) gesendet bzw. von dort geladen werden.</span></label></div></div></div>`}
      <div class="card opts">
        ${this.OPTS.map(([id, lbl, hint]) => optS(esc(lbl), esc(hint), `data-cm="${id}"`, d.consent[id])).join("")}
      </div>
      ${h("Abgleich")}<div class="card opts">
        ${optR("Wann", auto ? "Im Hintergrund, etwa alle 6 Stunden. Die Datenbank einmal am Tag" : "Nur, wenn du auf „Jetzt abgleichen“ klickst", optSeg(`id="cmMode"`, [["manuell", "Von Hand"], ["auto", "Automatisch"]], d.mode))}
        ${optR("Letzter Abgleich", d.last ? `${when(d.last.ts)}, ${did.length ? did.join(", ") : "nichts Neues"}` : "Noch nie", `<button class="btn btn--primary" id="cmSync" ${any && canSync ? "" : "disabled"}>${icon("repeat")}Jetzt abgleichen</button>`)}
        ${optR("Eigene Einordnungen", `${d.votes.total.toLocaleString("de-DE")} gesamt, ${d.votes_pending.toLocaleString("de-DE")} noch nicht beigetragen`)}
        ${optR("Bibliothek", `<span id="cmLib">${lib(d.lib_pending)}</span>`)}
        ${optR("Gemeinschafts-Datenbank", d.community?.songs != null ? `${nSongs(d.community.songs)}, Stand ${esc(d.community.created || "unbekannt")}` : "Noch nicht geladen")}
      </div>
      <p class="note">Je Abgleich gehen höchstens ${nSongs(d.lib_per_sync)} aus der Bibliothek und 200 Einordnungen raus, der Rest beim nächsten Mal. Widerrufen: Schalter aus. Bereits Gesendetes löschst du unter <a href="#/settings?tab=datenschutz&find=${enc("Beim Entwickler gespeichert")}">Beim Entwickler gespeichert</a>.</p>`;
    hydrateIcons(box);
    if (d.lib_pending == null) api("/api/community").then(f => { const el = $("#cmLib", box); if (el) el.textContent = lib(f.lib_pending); }).catch(() => null);
    $$("[data-cm]", box).forEach(i => i.onchange = async () => {
      const load = i.dataset.cm === "genredb";                    // nur laden: Domain-Freigabe nicht nötig
      const privOk = d.privacy || $("#cmP", box)?.checked;
      if (!ready && i.checked && !(privOk && (load || $("#cmD", box)?.checked))) {
        i.checked = false; return toast(load ? "Bitte zuerst die Datenschutzerklärung bestätigen" : "Bitte zuerst beide Punkte oben bestätigen", "err");
      }
      try {
        await api("/api/consent", { method: "POST", body: { privacy: true, server: { ...(ready || load ? {} : { domain: true }), [i.dataset.cm]: i.checked } } });
        toast(i.checked ? "Erlaubt" : "Ausgeschaltet"); this.render(box);
      } catch (e) { i.checked = !i.checked; toast(e.message, "err"); }
    });
    $$("#cmMode button", box).forEach(b => b.onclick = async () => {
      await api("/api/community/mode", { method: "POST", body: { mode: b.dataset.v } }).catch(e => toast(e.message, "err"));
      this.render(box);
    });
    $("#cmSync", box).onclick = async e => {
      const b = e.currentTarget; b.disabled = true; b.innerHTML = `${icon("repeat")}Gleiche ab …`; hydrateIcons(b);
      try {
        const r = await api("/api/community/sync", { method: "POST" }), x = r.done || {};
        const parts = [x.genres && nOf(x.genres, "Einordnung", "Einordnungen"), x.bibliothek && `${nSongs(x.bibliothek)} aus der Bibliothek`].filter(Boolean);
        toast(`${parts.length ? `Beigetragen: ${parts.join(", ")}` : "Nichts Neues zu senden"}${x.genredb ? `. Datenbank: ${nSongs(x.genredb)}` : ""}`);
      } catch (err) { toast(err.message, "err"); }
      this.render(box);
    };
  },
};

const Traffic = {
  pend: new Map(), timer: null,
  // Was das Fenster selbst lädt (Cover, Hörproben) – Größen fremder Server verrät der Browser oft nicht -> Schätzwert
  initClient() {
    try {
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          if (!e.name.startsWith("http") || e.name.startsWith(location.origin) || ["audio", "video"].includes(e.initiatorType)) continue;
          let n = e.transferSize || e.encodedBodySize, est = false;
          if (!n) { n = e.initiatorType === "img" ? 25000 : 4000; est = true; }
          this.note(new URL(e.name).host, n, est);
        }
      }).observe({ type: "resource", buffered: true });
    } catch { /* ältere Engines: dann nur der Server-Anteil */ }
    setInterval(() => this.flush(), 10000);
    window.addEventListener("beforeunload", () => this.flush());
  },
  note(host, bytes, est) {
    const k = `${host}|${est ? 1 : 0}`;
    this.pend.set(k, (this.pend.get(k) || 0) + bytes);
  },
  flush() {
    if (!this.pend.size) return;
    const items = [...this.pend].map(([k, b]) => { const [host, est] = k.split("|"); return { host, bytes: Math.round(b), est: est === "1" }; });
    this.pend.clear();
    api("/api/traffic/client", { method: "POST", body: { items } }).catch(() => {});
  },
  async pill() {
    const el = $("#trafficPill");
    if (!el || document.hidden) return;
    const t = await api("/api/traffic/live").catch(() => null);
    if (!t) return;
    const r = t.rate_in + t.rate_out;
    el.classList.toggle("busy", r > 2000);
    el.textContent = fmtRate(r); el.title = `Datenverbrauch: gerade ${fmtRate(r)}, heute ${fmtBytes(t.today)}`;
  },
  async render(box) {
    const d = await api("/api/traffic");
    const card = (lbl, v, sub) => `<div class="tr-stat"><span>${lbl}</span><b class="num">${v}</b>${sub ? `<em>${sub}</em>` : ""}</div>`;
    const sum = rows => rows.reduce((a, r) => a + r.in + r.out, 0);
    const maxH = Math.max(1, ...d.history.map(h => h.in + h.out));
    const maxD = Math.max(1, ...d.daily.map(x => x.bytes));
    const table = rows => rows.length ? `<div class="tr-rows">${rows.map(r => { const tot = r.in + r.out, max = Math.max(1, rows[0].in + rows[0].out);
      return `<div class="tr-row"><div class="tr-name">${esc(r.name)}${r.est ? `<span class="cell-sub" title="Enthält Schätzwerte für Bilder/Hörproben, die das Fenster direkt lädt"> ~</span>` : ""}</div>
        <div class="tr-bar"><b style="width:${tot / max * 100}%"></b></div><div class="num">${fmtBytes(tot)}</div>
        <div class="cell-sub num">↓ ${fmtBytes(r.in)} · ↑ ${fmtBytes(r.out)}</div></div>`; }).join("")}</div>` : `<div class="cell-sub" style="padding:8px 4px">Noch nichts gemessen.</div>`;
    let range = store.get("trRange", "today");
    box.innerHTML = `<div class="tr-grid">
        ${card("Gerade", `<span id="trRate">${fmtRate(d.rate_in + d.rate_out)}</span>`, `↓ ${fmtRate(d.rate_in)} · ↑ ${fmtRate(d.rate_out)}`)}
        ${card("Seit Programmstart", fmtBytes(d.session), new Date(d.since * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr")}
        ${card("Heute", fmtBytes(sum(d.rows.today)))}
        ${card("30 Tage", fmtBytes(sum(d.rows.days30)))}
        ${card("Gesamt", fmtBytes(sum(d.rows.all)), `seit ${new Date(d.first_day).toLocaleDateString("de-DE")}`)}
      </div>
      <div class="card tr-chart-card"><div class="det-h">${icon("wave")}<b>Letzte 2 Minuten</b><span class="det-legend">je Sekunde</span></div>
        <div class="tr-spark">${d.history.map(h => `<b style="height:${Math.max(2, (h.in + h.out) / maxH * 100)}%" title="${fmtBytes(h.in + h.out)}"></b>`).join("") || `<span class="cell-sub">Gleich geht's los …</span>`}</div></div>
      <div class="card tr-chart-card"><div class="det-h">${icon("clock")}<b>Letzte 14 Tage</b></div>
        <div class="tr-days">${d.daily.map(x => `<div title="${fmtBytes(x.bytes)}"><b style="height:${Math.max(3, x.bytes / maxD * 100)}%"></b><span>${x.day.slice(8)}.${x.day.slice(5, 7)}.</span></div>`).join("")}</div></div>
      <div class="card tr-table"><div class="det-h">${icon("grid")}<b>Nach Dienst</b>
        <div class="seg seg--sm" id="trRange" style="margin-left:auto">${[["session", "Sitzung"], ["today", "Heute"], ["days30", "30 Tage"], ["all", "Gesamt"]].map(([k, l]) => `<button data-r="${k}">${l}</button>`).join("")}</div></div>
        <div id="trTable"></div></div>
      <div class="btn-row" style="margin-top:14px"><button class="btn btn--sm btn--ghost" id="trReset">${icon("trash")}Zähler zurücksetzen</button>
        <span class="cell-sub">Gemessen nur auf diesem Rechner, nichts davon wird gesendet. Was das Fenster direkt lädt (Cover, Hörproben), ist teils geschätzt (~).</span></div>`;
    hydrateIcons(box);
    const drawTable = () => { $$("#trRange button", box).forEach(b => b.classList.toggle("on", b.dataset.r === range)); $("#trTable", box).innerHTML = table(d.rows[range] || []); };
    $$("#trRange button", box).forEach(b => b.onclick = () => { range = b.dataset.r; store.set("trRange", range); drawTable(); });
    drawTable();
    $("#trReset", box).onclick = () => modal({ title: "Zähler zurücksetzen?", text: "Alle gespeicherten Tageswerte werden gelöscht.", confirm: "Zurücksetzen", danger: true,
      onConfirm: async () => { await api("/api/traffic/reset", { method: "POST" }); this.render(box); } });
    clearTimeout(this.timer);
    const tick = () => { if (!document.body.contains(box)) return; this.render(box).catch(() => {}); };
    this.timer = setTimeout(tick, 3000);
  },
};

/* ================================================================= Discord Rich Presence */
const DiscordUI = {
  on: false,
  async init() { const d = await api("/api/discord").catch(() => null); this.on = !!d?.enabled; },
  view(v) { if (this.on) api("/api/discord/event", { method: "POST", body: { kind: "view", view: v } }).catch(() => {}); },
  preview(t) { if (this.on) api("/api/discord/event", { method: "POST", body: { kind: "preview", preview: t ? { title: t.title, artists: t.artists, cover: t.cover, genre: t.genre, subgenre: t.subgenre,
    url: t.ids?.deezer ? `https://www.deezer.com/track/${t.ids.deezer}` : null } : null } }).catch(() => {}); },
  async render(box) {
    const d = await api("/api/discord");
    if (!document.body.contains(box)) return;
    this.on = d.enabled;
    const sw = (k, lbl, hint) => optS(lbl, hint, `data-dk="${k}"`, d[k], !d.enabled && k !== "enabled");
    const st = { aus: ["", "Aus"], verbunden: ["on", `Verbunden${d.user ? ` als ${esc(d.user)}` : ""}`], fehler: ["err", esc(d.error || "Fehler")], id_fehlt: ["err", "Die Application ID fehlt"] }[d.state] || ["", esc(d.state)];
    const a = d.preview_activity;
    box.innerHTML = `<div class="dc-wrap">
      <div>
        <div class="card opts">
          ${sw("enabled", "Discord-Status anzeigen", "Freunde sehen in Discord, was erkannt wurde oder was du gerade machst. Läuft nur über das Discord-Programm auf diesem PC")}
          <div class="r r--wide"><span>Application ID<small>Aus dem <a href="https://discord.com/developers/applications" target="_blank" rel="noopener">Discord Developer Portal</a>: „New Application“ anlegen und die Application ID kopieren. Der Name, den du dort vergibst, steht dann in Discord. Die ID ist öffentlich, kein Geheimnis</small></span>
            <div class="rw"><input class="input" id="dcId" inputmode="numeric" value="${esc(d.client_id)}" placeholder="Zum Beispiel 1234567890123456789" aria-label="Application ID" autocomplete="off" spellcheck="false"><button class="btn" id="dcSave">Speichern</button></div></div>
        </div>
        <div class="section-title">Was zu sehen ist</div>
        <div class="card opts">
          ${sw("song", "Erkannter Song", "Titel und Künstler des zuletzt erkannten Songs")}
          ${optR("Song anzeigen für", "Danach verschwindet er wieder aus dem Status", `<select class="select" id="dcKeep" aria-label="Song anzeigen für" ${d.enabled ? "" : "disabled"}>${[5, 10, 15, 30, 60].map(m => `<option value="${m}" ${d.keep_min === m ? "selected" : ""}>${m} Minuten</option>`).join("")}</select>`, !d.enabled)}
          ${sw("preview", "Laufende Hörprobe", "Während du in SH-Tunebridge reinhörst")}
          ${sw("cover", "Cover", "Discord lädt das Bild direkt beim Anbieter")}
          ${sw("genre", "Genre", "Genre und Untergenre beim Darüberfahren über das Bild")}
          ${sw("buttons", "Knopf „Song anhören“", "Freunde können den Song bei Deezer öffnen")}
          ${sw("elapsed", "Laufzeit", "„seit 2:14“ unter dem Status")}
          ${sw("activity", "Was du in der App machst", "Zum Beispiel „Sortiert eine Playlist“. Nur der Bereich, keine Namen")}
          ${sw("idle", "Auch ohne Aktivität", "„Bereit zum Erkennen“, solange die App offen ist")}
        </div>
      </div>
      <div class="dc-side">
        <div class="dc-status"><span class="status-dot ${st[0]}"></span>${st[1]}${d.found === false ? `, Discord scheint nicht zu laufen` : ""}</div>
        <div class="dc-card">
          <div class="dc-k">${a ? (a.type === 2 ? "Hört SH-Tunebridge" : "Spielt SH-Tunebridge") : "Kein Status"}</div>
          ${a ? `<div class="dc-body">${a.assets?.large_image ? `<img src="${esc(a.assets.large_image)}" alt="">` : `<div class="dc-ph">${icon("wave")}</div>`}
            <div style="min-width:0"><div class="dc-t">${esc(a.details || "")}</div><div class="dc-s">${esc(a.state || "")}</div>
            ${a.assets?.large_text ? `<div class="dc-s">${esc(a.assets.large_text)}</div>` : ""}${a.timestamps ? `<div class="dc-s">seit 0:42</div>` : ""}</div></div>
            ${a.buttons ? a.buttons.map(b => `<div class="dc-btn">${esc(b.label)}</div>`).join("") : ""}`
            : `<div class="dc-s">${d.enabled ? "Gerade ist nichts zu sehen. Erkenne einen Song oder hör rein." : "Der Discord-Status ist aus."}</div>`}
        </div>
        <p class="note">So ungefähr sehen es deine Discord-Kontakte. Was du einschaltest, sehen alle, die deinen Status sehen dürfen. Für die Anzeige ist Discord verantwortlich.</p>
        <button class="btn btn--sm" id="dcTest" ${d.enabled && d.client_id ? "" : "disabled"}>Verbindung testen</button>
      </div></div>`;
    hydrateIcons(box);
    const save = async (patch, msg) => { try { await api("/api/discord", { method: "POST", body: patch }); await this.render(box); if (msg) toast(msg); } catch (e) { toast(e.message, "err"); } };
    $$("[data-dk]", box).forEach(i => i.onchange = () => save({ [i.dataset.dk]: i.checked }));
    $("#dcSave", box).onclick = () => save({ client_id: $("#dcId", box).value }, "Gespeichert");
    $("#dcKeep", box).onchange = e => save({ keep_min: +e.target.value });
    $("#dcTest", box).onclick = async () => {
      try { const r = await api("/api/discord/test", { method: "POST" }); toast(`Discord verbunden${r.user ? ` (${r.user})` : ""}`); setTimeout(() => this.render(box), 1200); }
      catch (e) { toast(e.message, "err"); }
    };
  },
};

/* ================================================================= Handy (Android-App) */
const PhoneUI = {
  timer: null,
  async render(box) {
    const d = await api("/api/phone").catch(e => ({ error: e.message }));
    if (d.error) { box.innerHTML = `<div class="notice">${icon("info")}<div>${esc(d.error)}</div></div>`; return hydrateIcons(box); }
    const online = x => x.last_seen && Date.now() / 1000 - x.last_seen < 900, mode = d.net.mode, n = d.devices.length, was = $("#phFacts", box)?.open, h = t => `<div class="section-title">${t}</div>`;
    const dev = x => `<div class="r"><span class="status-dot ${online(x) ? "on" : ""}" title="${online(x) ? "Gerade verbunden" : "Zurzeit nicht verbunden"}"></span><span>${esc(x.name || "Handy")}<small>Gekoppelt ${ago(x.added)}, abgeglichen ${x.last_seen ? ago(x.last_seen) : "noch nie"}${x.via === "internet" ? " übers Internet" : ""}${x.last_counts ? `, ${x.last_counts.empfangen} empfangen und ${x.last_counts.gesendet} gesendet` : ""}${x.app ? ` · App ${esc(x.app)}` : ""}${x.ip ? ` · ${esc(x.ip)}` : ""}</small></span>
        <label class="switch" title="Auch unterwegs abgleichen, verschlüsselt über shtunebridge.bs002.de"><span>Unterwegs</span><input type="checkbox" data-ph-relay="${esc(x.id)}" ${x.relay && d.relay_allowed ? "checked" : ""}><span class="track"></span></label>
        <button class="btn btn--sm btn--ghost" data-ph-del="${esc(x.id)}">Entfernen</button></div>`;
    const net = x => { const on = mode === "some" ? d.net.selected.includes(x.cidr) : x.active;
      return `<label class="r"><input type="checkbox" data-net="${esc(x.cidr)}" ${mode === "some" ? "" : "disabled"} ${on ? "checked" : ""}><span>${esc(x.label)}${x.primary ? `, dein Haupt-Heimnetz` : ""}<small>Netz ${esc(x.cidr)} · Karte ${esc(x.iface)} · dieser PC hat ${esc(x.ip)}</small></span><span class="val ${x.active ? "on" : ""}">${x.active ? "Freigegeben" : "Gesperrt"}</span></label>`; };
    const facts = [
      ["Wo der PC lauscht", `${d.listening.length ? d.listening.map(a => `<code>${esc(a)}</code>`).join(" ") : "Zurzeit nirgends"}<small>Port ${d.port}, nur für Handys. Die App selbst braucht keinen Port.</small>`],
      ["Wann", "Nur, solange ein Kopplungs-Code angezeigt wird oder mindestens ein Handy gekoppelt und der Abgleich erlaubt ist. Das Handy meldet sich nach jeder Erkennung, beim Öffnen der App und bei „Jetzt abgleichen“, und nur, wenn es selbst in einem der freigegebenen Netze ist."],
      ["Vom Handy empfangen", "Erkennungen am Handy (Song, Zeitpunkt, Shazam-Angaben, unsicher oder bestätigt), gelöschte Einträge, Änderungen an Playlists, Gerätename und App-Version."],
      ["Ans Handy senden", "Deine Erkennungen am PC und lokalen Playlists (Titel, Künstler, Album, ISRC, Länge, Genre, Cover- und Hörproben-Adresse, Dienst-Kennungen)."],
      ["Nie", "Konten, Zugangszeichen, Schlüssel, Einstellungen, Audio."],
      ["Wie", "Ende-zu-Ende verschlüsselt (AES-256-GCM), Schlüssel nur auf Handy und PC, Schutz gegen abgefangene und wiederholte Anfragen. Im eigenen Netz kein Server dazwischen."],
      ["Unterwegs", `Nur wenn du es je Handy einschaltest (hier „Unterwegs“ und in der App beim PC): Ist der PC nicht im selben Netz, legt das Handy seine Anfrage verschlüsselt auf <code>shtunebridge.bs002.de</code> ab. Der PC schaut etwa alle 6 Minuten nach und legt die Antwort ebenso verschlüsselt zurück, unterwegs dauert der Abgleich also einige Minuten. Der Server sieht nur zufällige Kennungen, unlesbare Blöcke und das Datum. Wie bei jeder Verbindung protokolliert die Server-Technik IP-Adresse und Zeitpunkt der Anfragen (höchstens 12 Monate, siehe Datenschutzerklärung). Playlists über 1500 Songs gehen nur im Heimnetz. Ausschalten löscht beide Ablagen sofort.`],
      ["Findet das Handy den PC nicht?", `Vielleicht blockiert eine Firewall den Port. Unter Linux zum Beispiel: <code>sudo ufw allow from ${esc((d.networks.find(x => x.primary) || d.networks[0] || { cidr: "192.168.0.0/16" }).cidr)} to any port ${d.port} proto tcp</code>`],
    ];
    box.innerHTML = `<div class="card opts">
        ${optR(n ? `${n === 1 ? "Ein Handy" : `${n} Handys`} gekoppelt` : "Noch kein Handy gekoppelt", "In der Handy-App unter „Mehr › Mit PC koppeln“ den Code scannen. Gekoppelt wird erst, wenn Handy und PC beide bestätigen", `<button class="btn btn--primary" id="phPair" ${d.enabled && d.net_consent ? "" : `disabled title="${d.net_consent ? "Dafür muss der Abgleich im Netz erlaubt sein" : "Dafür braucht die App zuerst deine Zustimmung, siehe unten"}"`}>${icon("plus")}Handy koppeln</button>`)}
        ${d.devices.map(dev).join("")}
        ${optS("Abgleich im Netz erlauben", "Ist das aus, nimmt der PC keine Anfragen von Handys an, auch nicht von gekoppelten", `id="phOn"`, d.enabled)}
      </div>
      ${d.net_consent ? `${h("In welchen Netzen")}<div class="card opts">
          ${optR("Handys annehmen", { all: "In jedem erkannten Heimnetz und VPN dieses PCs", some: "Nur in den Netzen mit Haken, zum Beispiel nur WLAN und VPN", primary: "Nur in dem Netz, über das der PC gerade ins Internet geht" }[mode] || "", optSeg(`id="phMode"`, [["all", "Alle Heimnetze"], ["some", "Ausgewählte"], ["primary", "Nur dieses"]], mode))}
          ${d.networks.length ? d.networks.map(net).join("") : `<div class="r"><span>Kein Heimnetz gefunden<small>Ist der PC mit WLAN oder Kabel verbunden?</small></span></div>`}
          ${d.net.selected.filter(c => !d.networks.some(x => x.cidr === c)).map(c => `<div class="r"><span>Netz ${esc(c)}<small>Ausgewählt, aber gerade nicht verbunden</small></span></div>`).join("")}
        </div>
        <p class="note">Der PC lauscht nur auf seinen eigenen Adressen in diesen Netzen. Virtuelle Netze (Docker, virtuelle PCs) nimmt er nie. Dafür liest die App die Netzwerkkarten dieses PCs aus, nur lokal. <button class="linkbtn" id="phRevoke">Zustimmung widerrufen</button></p>`
      : offCard("Netzwerke dieses PCs erkennen?", "Bevor die App die Netzwerkkarten dieses PCs ausliest, braucht sie deine Zustimmung.", [
          "<b>Was:</b> IP-Adressen, Netze (z. B. 192.168.178.0/24, 10.0.0.0/24, VPN), der Name der Karte und welche Karte ins Internet geht.",
          "<b>Wozu:</b> Der PC nimmt Handys nur in deinen Heimnetzen an, du kannst die Netze auswählen, und das Handy findet den PC (Adressen im Code und verschlüsselt an gekoppelte Handys).",
          "<b>Nicht:</b> Kein Durchsuchen des Netzes, keine anderen Geräte, keine WLAN-Namen, kein Standort. Nichts davon geht ins Internet oder an Dritte. Gespeichert wird nur deine Auswahl."],
          "Du kannst das jederzeit hier widerrufen. Danach liest die App nichts mehr aus und schließt den Handy-Zugang.", "phConsent", "Erlauben", "ul")}
      ${fold("Was zwischen Handy und PC läuft", "Was gesendet wird, wann und wie es geschützt ist", `<div class="facts">${facts.map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join("")}</div>`, { id: "phFacts", open: was })}`;
    hydrateIcons(box);
    $("#phPair", box).onclick = () => this.pair(box);
    const consent = async ok => {
      try { await api("/api/phone/net-consent", { method: "POST", body: { ok } }); } catch (err) { toast(err.message, "err"); }
      this.render(box);
    };
    if ($("#phConsent", box)) $("#phConsent", box).onclick = () => consent(true);
    if ($("#phRevoke", box)) $("#phRevoke", box).onclick = () => modal({ title: "Zustimmung widerrufen?", text: "SH-Tunebridge liest dann die Netzwerkkarten dieses PCs nicht mehr aus und schließt den Handy-Zugang. Gekoppelte Handys bleiben eingetragen, gleichen aber erst wieder ab, wenn du erneut zustimmst.",
      confirm: "Widerrufen", danger: true, onConfirm: () => consent(false) });
    $("#phOn", box).onchange = async e => { try { await api("/api/phone/enabled", { method: "POST", body: { enabled: e.target.checked } }); } catch (err) { toast(err.message, "err"); } this.render(box); };
    const saveNet = async (m, sel) => {
      try { await api("/api/phone/network", { method: "POST", body: { mode: m, selected: sel } }); }
      catch (err) { toast(err.message, "err"); }
      this.render(box);
    };
    $$("#phMode button", box).forEach(b => b.onclick = () => {
      const m = b.dataset.v;
      saveNet(m, m === "some" && !d.net.selected.length ? d.networks.filter(x => x.active).map(x => x.cidr) : d.net.selected);
    });
    $$("[data-net]", box).forEach(c => c.onchange = () => saveNet("some", $$("[data-net]:checked", box).map(x => x.dataset.net)));
    $$("[data-ph-relay]", box).forEach(c => c.onchange = async () => {
      const id = c.dataset.phRelay, on = c.checked;
      const set = async () => {
        try { await api(`/api/phone/devices/${encodeURIComponent(id)}/relay`, { method: "POST", body: { enabled: on } }); }
        catch (err) { toast(err.message, "err"); }
        this.render(box);
      };
      if (!on || d.relay_allowed) return set();
      c.checked = false;
      modal({
        title: "Unterwegs abgleichen?",
        text: "Ist das Handy nicht im selben Netz wie dieser PC, tauschen beide den Abgleich über eine Ablage auf https://shtunebridge.bs002.de aus. " +
          "Alles wird vorher mit dem Schlüssel aus eurer Kopplung verschlüsselt (AES-256-GCM): der Server sieht nur zufällige Kennungen, unlesbare Blöcke, " +
          "das Datum; wie bei jeder Verbindung protokolliert die Server-Technik IP-Adresse und Zeitpunkt der Anfragen (höchstens 12 Monate). Dieser PC fragt dafür etwa alle 6 Minuten dort nach. " +
          "Inhalt wie im Heimnetz (Erkennungen, Playlist-Änderungen, ausgewählte Playlists bis 1500 Songs), nie Audio, Konten oder Schlüssel. " +
          "Jederzeit abschaltbar – dann werden die Ablagen sofort gelöscht, sonst automatisch nach einem Jahr ohne Nutzung.",
        confirm: "Erlauben und einschalten",
        onConfirm: async () => {
          try { await api("/api/consent", { method: "POST", body: { privacy: true, server: { domain: true, relay: true } } }); }
          catch (err) { return toast(err.message, "err"); }
          await set();
        },
      });
    });
    $$("[data-ph-del]", box).forEach(b => b.onclick = () => modal({
      title: "Handy entfernen?", text: "Das Handy kann danach nicht mehr mit diesem PC abgleichen, bis du es neu koppelst. Bereits übertragene Songs bleiben auf beiden Geräten.",
      confirm: "Entfernen", danger: true,
      onConfirm: async () => { await api(`/api/phone/devices/${encodeURIComponent(b.dataset.phDel)}`, { method: "DELETE" }); this.render(box); },
    }));
  },
  async pair(box) {
    let p;
    try { p = await api("/api/phone/pair", { method: "POST" }); } catch (e) { return toast(e.message, "err"); }
    const stop = () => { clearInterval(this.timer); this.timer = null; };
    let shownReq = null;
    modal({
      title: "Handy koppeln", confirm: "Schließen", cancel: "Abbrechen", sticky: true, wide: true,
      body: `<div class="pair">
        <div class="pair-qr">${p.qr}</div>
        <div class="pair-side">
          <ol class="pair-steps">
            <li>SH-Tunebridge auf dem Handy öffnen</li>
            <li><b>Mehr › Mit PC koppeln</b> tippen</li>
            <li>Diesen Code scannen und am Handy bestätigen</li>
            <li>Hier am PC „Zulassen“ klicken</li>
          </ol>
          <div class="cell-sub">Oder von Hand eingeben:</div>
          <div class="pair-code">${esc(p.code)}</div>
          <div class="cell-sub pair-addr">Der PC ist erreichbar unter: ${p.addresses.map(a => `<span>${esc(a)}</span>`).join("")}</div>
          <div class="pair-state" id="pairState"><span class="spin"></span>Warte auf das Handy … <span id="pairLeft"></span></div>
        </div></div>
        <div id="pairAsk"></div>`,
      onConfirm: () => { stop(); if ($("#pairAsk")?.dataset.open) api("/api/phone/pair/cancel", { method: "POST" }).catch(() => {}); this.render(box); },
      onCancel: () => { stop(); api("/api/phone/pair/cancel", { method: "POST" }).catch(() => {}); this.render(box); },
    });
    const ask = r => {
      const el = $("#pairAsk"); if (!el) return;
      el.dataset.open = "1";
      el.innerHTML = `<div class="pair-ask">
        <div class="pair-ask-head">${icon("phone")}<div><b>${esc(r.name)}</b> möchte sich koppeln
          <div class="cell-sub">von ${esc(r.ip || "?")}${r.app ? ` · App ${esc(r.app)}` : ""}</div></div>
          <div class="pair-check"><span>Prüfzahl</span><b>${esc(r.check.slice(0, 2))} ${esc(r.check.slice(2))}</b></div></div>
        <p>Steht auf dem Handy <b>dieselbe Prüfzahl</b>? Nur dann zulassen. Danach darf dieses Handy Erkennungen und Playlist-Änderungen an diesen PC schicken und bekommt deinen Verlauf und deine Playlists. Entfernen geht jederzeit hier unter „Handy“.</p>
        <div class="pair-ask-btns"><button class="btn btn--ghost" data-dec="0">Ablehnen</button><button class="btn btn--primary" data-dec="1">${icon("check")}Zulassen</button></div>
      </div>`;
      hydrateIcons(el);
      $$("[data-dec]", el).forEach(b => b.onclick = async () => {
        $$("[data-dec]", el).forEach(x => x.disabled = true);
        try { await api("/api/phone/pair/decide", { method: "POST", body: { ok: b.dataset.dec === "1" } }); }
        catch (e) { toast(e.message, "err"); }
        delete el.dataset.open;
        if (b.dataset.dec !== "1") { el.innerHTML = ""; $("#pairState").innerHTML = "Abgelehnt – das Handy wurde nicht gekoppelt."; stop(); }
        else el.innerHTML = "";
      });
    };
    const tick = async () => {
      if (!$("#pairState")) return stop();
      const st = await api("/api/phone").catch(() => null);
      const pr = st?.pairing;
      const left = Math.max(0, Math.round((pr?.expires || p.expires) - Date.now() / 1000));
      const showLeft = () => { const el = $("#pairLeft"); if (el) el.textContent = `(noch ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")})`; };
      queueMicrotask(showLeft);
      if (pr?.paired) {
        stop();
        const name = st.devices.find(x => x.id === pr.paired)?.name || "Handy";
        $("#pairAsk").innerHTML = "";
        $("#pairState").innerHTML = `${icon("check")}<b>${esc(name)}</b> ist gekoppelt.`;
        $("#pairState").classList.add("ok"); hydrateIcons($("#pairState"));
        $(".pair-qr").classList.add("done");
      } else if (pr?.request) {
        if (shownReq !== pr.request.at) { shownReq = pr.request.at; ask(pr.request); }
        $("#pairState").innerHTML = `<span class="spin"></span>Anfrage vom Handy – bitte unten bestätigen <span id="pairLeft"></span>`;
      } else if (!pr) {
        stop();
        if (shownReq) $("#pairAsk").innerHTML = "";
        if (!$("#pairState").textContent.startsWith("Abgelehnt")) $("#pairState").innerHTML = "Code abgelaufen – bitte noch einmal „Handy koppeln“.";
      } else if (shownReq) {
        shownReq = null; $("#pairAsk").innerHTML = "";        // Handy hat aufgegeben (z. B. Zeit abgelaufen)
        $("#pairState").innerHTML = `<span class="spin"></span>Warte auf das Handy … <span id="pairLeft"></span>`;
      }
    };
    this.timer = setInterval(tick, 1200); tick();
  },
};

/* Einstellungen: 6 Seiten (Unterpunkte in der Leiste), darin aufklappbare Abschnitte [Kennung, Titel, Symbol, worum es geht].
   Die Kennungen der früheren 15 Seiten gelten weiter (?tab=…), damit alte Verweise ankommen. */
const SETTING_PAGES = [["allgemein", "Allgemein"], ["erkennung", "Erkennung und Genres"], ["handy", "Handy und Discord"],
  ["sicherung", "Sicherung und Speicher"], ["datenschutz", "Datenschutz"], ["profis", "Für Profis"]];
const SETTING_SECTIONS = {
  allgemein: [["darstellung", "Darstellung", "palette", "Hell oder Dunkel, Farben, Hintergrundbild, Größe, Seitenleiste und Schwebe-Icon"],
    ["version", "Version und Updates", "download", "Neue Versionen suchen und installieren"],
    ["rechner", "Dieser PC", "monitor", "Wo deine Daten liegen, wie groß deine Sammlung ist, Lizenz"]],
  erkennung: [["anzeige", "Anzeige im Kreis", "wave", "Was der Kreis beim Erkennen und das Schwebe-Icon zeigen, solange Ton läuft"],
    ["erkenner", "Erkennungsdienste", "search", "Shazam ist immer dabei, AudD und ACRCloud nur mit eigenem Schlüssel"],
    ["genres", "Genre-Quellen", "tag", "Woher die Genres deiner Songs kommen"],
    ["gelernt", "Gelernte Genres", "disc", "Fehlt ein Genre, lernt die App es aus den Tags deiner Songs dazu, nur auf diesem PC"],
    ["ki", "KI-Anbieter", "sparkle", "Welche KI Genres einschätzt und beim Sortieren mitprüft"],
    ["llm", "KI auf diesem PC", "monitor", "Ein KI-Modell auf deinem PC hilft beim Untergenre, ohne Internet und ohne Kosten"]],
  handy: [["handy", "Handy", "phone", "Erkennungen vom Handy landen im Verlauf, Playlists und Genres gehen aufs Handy"],
    ["discord", "Discord-Status", "chat", "Zeigt Freunden in Discord, was gerade läuft. Du bestimmst, was zu sehen ist"]],
  sicherung: [["sicherung", "Sicherung", "archive", "Alles sichern und auf einem neuen PC zurückholen"],
    ["speicher", "Zwischenspeicher", "stack", "Was die App auf diesem PC ablegt und wie viele Abfragen das erspart"],
    ["traffic", "Datenverbrauch", "transfer", "Wie viel über das Internet geladen und gesendet wird, nach Dienst"]],
  datenschutz: [["datenschutz", "Einwilligungen", "info", "Was gesendet werden darf und an wen, jederzeit änderbar"],
    ["gemeinschaft", "Gemeinschafts-Genre-Datenbank", "share", "Genres beitragen und von den Beiträgen anderer profitieren"]],
  profis: [["schluessel", "Alle Schlüssel", "key", "Die Schlüssel aller Dienste untereinander, gespeichert nur auf diesem PC"],
    ["debug", "Debug-Protokoll", "pencil", "Was die App zuletzt getan hat, und ein Bericht für den Entwickler"]],
};
const SETTING_ALIAS = { dienste: "schluessel" };
const SETTING_TABS = Object.values(SETTING_SECTIONS).flat();
const settingsSection = t => { t = SETTING_ALIAS[t] || t; return SETTING_TABS.some(x => x[0] === t) ? t : null; };
function settingsPage(t) {
  t = SETTING_ALIAS[t] || t;
  if (SETTING_SECTIONS[t]) return t;
  return Object.keys(SETTING_SECTIONS).find(p => SETTING_SECTIONS[p].some(x => x[0] === t)) || "allgemein";
}
/* kurzer Stand neben dem Titel, damit man nicht jeden Abschnitt öffnen muss */
const settingsState = {
  version: (c) => c.upd?.available && !c.upd.dev ? `${esc(c.upd.latest)} verfügbar` : esc(c.upd?.current || c.st.version || ""),
  darstellung: () => ({ hell: "Hell", dunkel: "Dunkel", system: "Wie das System" })[Look.get("mode")] || "",
  rechner: (c) => esc(c.st.host || ""),
  anzeige: () => (VIZ.find(x => x[0] === Meter.viz) || VIZ[0])[1],
  erkenner: (c) => ["Shazam", ...(c.st.engines.includes("audd") ? ["AudD"] : []), ...(c.st.engines.includes("acrcloud") ? ["ACRCloud"] : [])].join(", "),
  genres: (c) => c.sets.find(s => s.key === "LASTFM_API_KEY")?.set ? "" : "Last.fm fehlt",
  schluessel: (c) => `${c.sets.filter(s => s.set).length} von ${c.sets.length} eingetragen`,
};
Views.settings = async (main) => {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  let want = params.get("update") ? "version" : params.get("tab") || "";
  if (want === "nichterkannt") { history.replaceState(history.state, "", "#/history?zeigen=fehlt"); return route(); }
  const page = settingsPage(want), secs = SETTING_SECTIONS[page], direct = SETTING_SECTIONS[want] ? null : settingsSection(want);
  const [sets, st, upd] = await Promise.all([api("/api/settings"), api("/api/status"), Update.check(false, false)]);
  const ctx = { sets, st, upd }, isSet = k => sets.find(s => s.key === k)?.set;
  const row = s => s ? `<div class="r" data-key="${s.key}"><span class="status-dot ${s.set ? "on" : ""}" title="${s.set ? "Eingetragen" : "Nicht eingetragen"}"></span><span>${esc(s.label)}<small>${SETTING_HINTS[s.key] || ""}</small></span>
    <input class="input" type="${s.secret ? "password" : "text"}" placeholder="${s.set ? esc(s.value) : "Nicht eingetragen"}" aria-label="${esc(s.label)}" autocomplete="off" spellcheck="false"><button class="btn" data-save>Speichern</button></div>` : "";
  const keys = ks => `<div class="card opts">${ks.map(k => row(sets.find(s => s.key === k))).join("")}</div>`, h = t => `<div class="section-title">${t}</div>`;
  /* ein Dienst mit seinem Stand; die Schlüssel selbst trägt man geführt unter Dienste › Konten ein */
  const svc = (sid, name, hint, need) => { const n = (need || []).filter(isSet).length, ok = !need || n === need.length;
    return `<div class="r">${svi(sid, true)}<span>${name}<small>${hint}</small></span><span class="val ${ok ? "on" : ""}">${!need ? "Immer dabei" : ok ? "Eingerichtet" : n ? "Unvollständig" : "Braucht einen Schlüssel"}</span>${need ? `<a class="btn" href="${KEYS_HREF}">${ok ? "Ändern" : "Einrichten"}</a>` : ""}</div>`; };
  const path = p => `<span class="path">${esc(p)}</span>`, doc = (f, t) => `<a href="https://github.com/Bigsmoke002/SH-Tunebridge/blob/main/${f}" target="_blank" rel="noopener">${t}</a>`;
  const body = {
    darstellung: () => `<div id="lookBox"></div>`,
    version: () => Update.html(upd),
    rechner: () => `<div class="card opts">
        ${optR("Deine Sammlung", `${nOf(st.stats.recognitions, "Erkennung", "Erkennungen")}, ${nOf(st.stats.playlists, "Playlist", "Playlists")} mit ${nOf(st.stats.entries, "Eintrag", "Einträgen")}`)}
        ${optR("Name dieses PCs", "", `<span class="val">${esc(st.host)}</span>`)}${optR("Ordner mit deinen Daten", "", path(st.data))}${optR("Konfigurationsdatei", "Hier stehen deine Schlüssel", path(st.config))}
        ${optR("Alter und neuer Aufbau", "Wo du findest, was früher woanders stand", `<a class="btn" href="#/wo">Wo ist was?</a>`)}
      </div><p class="note">© 2026 Bigsmoke002, für private, nicht-kommerzielle Nutzung. ${doc("LICENSE", "Bedingungen")} · ${doc("THIRD_PARTY.md", "Fremde Bestandteile")} · ${doc("DATENSCHUTZ.md", "Datenschutz")}</p>`,
    anzeige: () => `<div class="card opts">${optR("Darstellung", `<span id="vizHint">${esc((VIZ.find(x => x[0] === Meter.viz) || VIZ[0])[2])}</span>`, optSeg(`id="vizSeg"`, VIZ, Meter.viz))}</div>`,
    erkenner: () => `<div class="card opts">${svc("shazam", "Shazam", "Braucht keinen Schlüssel")}
        ${svc("audd", "AudD", "Zweite Erkennung, falls Shazam nichts findet", ["AUDD_API_TOKEN"])}${svc("acrcloud", "ACRCloud", "Dritte Erkennung", ["ACRCLOUD_HOST", "ACRCLOUD_ACCESS_KEY", "ACRCLOUD_ACCESS_SECRET"])}</div>
      <p class="note">An AudD und ACRCloud geht ein kurzer Tonausschnitt, und nur, wenn du es unter <a href="#/settings?tab=datenschutz&find=${enc("Ton vom PC")}">Datenschutz</a> erlaubst.</p>`,
    genres: () => `<div class="card opts">${svc("lastfm", "Last.fm", "Tags von Hörern, dazu ähnliche Songs. Der Schlüssel ist kostenlos", ["LASTFM_API_KEY"])}
        ${svc("musicbrainz", "MusicBrainz", "Offene Datenbank, liefert oft das Mikro-Genre")}${svc("apple", "Apple und Shazam", "Das Genre, unter dem der Song dort steht")}${svc("deezer", "Deezer", "Das Genre des Albums und des Künstlers")}
        <div class="r">${svi("soundcloud", true)}<span>SoundCloud<small>Was der Künstler dort angegeben hat, für Songs, die kein anderer Dienst genau kennt</small></span><span class="val ${st.soundcloud ? "on" : ""}">${st.soundcloud ? "Verbunden" : "Braucht ein verbundenes Konto"}</span><a class="btn" href="#/services">${st.soundcloud ? "Ansehen" : "Verbinden"}</a></div></div>
      <p class="note">Tempo, Tonart und Energie misst die App selbst an der 30 Sekunden langen Hörprobe.</p>`,
    gelernt: () => `<div id="genreBox"></div>`,
    ki: () => `<div id="aiBox"></div>`,
    llm: () => `<div id="llmBox"></div>`,
    handy: () => `<div id="phoneBox"></div>`,
    discord: () => `<div id="discordBox"></div>`,
    sicherung: () => `<div id="backupBox"></div>`,
    speicher: () => `<div id="storageBox"></div>`,
    traffic: () => `<div id="trafficBox"></div>`,
    datenschutz: () => `<div id="privacyBox"></div>`,
    gemeinschaft: () => `<p class="set-lead">Je mehr mitmachen, desto besser erkennt die App Genres bei allen. Übernommen wird ein Genre erst, wenn mehrere Installationen dasselbe melden.</p><div id="communityBox"></div>`,
    schluessel: () => `<p class="set-lead">Schritt für Schritt geht es unter <a href="${KEYS_HREF}">Dienste › Konten</a>. Hier stehen alle zum Nachsehen und schnellen Ändern. Leer gespeichert heißt gelöscht.</p>
      ${h("Musikdienste")}${keys(["SPOTIFY_CLIENT_ID", "YOUTUBE_OAUTH_CLIENT_ID", "YOUTUBE_OAUTH_CLIENT_SECRET", "SOUNDCLOUD_CLIENT_ID", "SOUNDCLOUD_CLIENT_SECRET", "LASTFM_SHARED_SECRET"])}
      ${h("Genres, Stöbern und Links")}${keys(["LASTFM_API_KEY", "DISCOGS_TOKEN", "YOUTUBE_API_KEY"])}
      ${h("Weitere Erkennungsdienste")}${keys(["AUDD_API_TOKEN", "ACRCLOUD_HOST", "ACRCLOUD_ACCESS_KEY", "ACRCLOUD_ACCESS_SECRET"])}`,
    debug: () => `<div id="debugBox"></div>`,
  };
  /* wird erst beim Aufklappen gefüllt – manche Abschnitte fragen laufend etwas ab */
  const fill = {
    version: () => { Update.bind(main); if (params.get("update") && upd?.available && !upd.dev) Update.dialog(); },
    darstellung: b => { b.addEventListener("click", () => setTimeout(() => state("darstellung"))); return Look.render($("#lookBox", b)); },
    anzeige: b => $$("#vizSeg button", b).forEach(x => x.onclick = () => {
      Meter.setViz(x.dataset.v); $$("#vizSeg button", b).forEach(y => y.classList.toggle("on", y === x));
      $("#vizHint").textContent = VIZ.find(y => y[0] === x.dataset.v)[2]; toast("Anzeige im Kreis gespeichert"); state("anzeige");
    }),
    gelernt: b => Genres.render($("#genreBox", b)), ki: b => AI.render($("#aiBox", b)), llm: b => LLM.render($("#llmBox", b)),
    handy: b => PhoneUI.render($("#phoneBox", b)), discord: b => DiscordUI.render($("#discordBox", b)),
    sicherung: b => Views.backup($("#backupBox", b)), speicher: b => Storage.render($("#storageBox", b)), traffic: b => Traffic.render($("#trafficBox", b)),
    datenschutz: b => Privacy.render($("#privacyBox", b)), gemeinschaft: b => Community.render($("#communityBox", b)),
    debug: b => Debug.render($("#debugBox", b)),
  };
  const opened = store.get("setOpen", {}), isOpen = (id, i) => direct ? id === direct : id === page || (opened[id] ?? (i === 0));
  main.innerHTML = `<div class="page view-enter" id="setMain">
    <div class="page-head"><div><h1>${esc(SETTING_PAGES.find(p => p[0] === page)[1])}</h1></div>
      <div class="actions"><button type="button" class="btn btn--sm btn--ghost" id="setSearch">${icon("search")}In Einstellungen suchen</button></div></div>
    <div class="set-list">${secs.map(([id, t, ic, info]) => `<section class="set-sec" data-sec="${id}">
      <button type="button" class="set-sec-h" aria-expanded="false" aria-controls="sec-${id}">${icon(ic)}<span class="set-sec-t"><b>${t}</b><small>${info}</small></span><em></em>${icon("chevron")}</button>
      <div class="set-sec-b" id="sec-${id}" hidden></div></section>`).join("")}</div></div>`;
  hydrateIcons(main);
  const state = id => { const el = $(`[data-sec="${id}"] .set-sec-h em`, main); if (el) el.innerHTML = settingsState[id]?.(ctx) || ""; };
  const open = async (id, on, save) => {
    const box = $(`[data-sec="${id}"]`, main), b = $(".set-sec-b", box);
    $(".set-sec-h", box).setAttribute("aria-expanded", String(on)); box.classList.toggle("open", on); b.hidden = !on;
    if (save) { opened[id] = on; store.set("setOpen", opened); }
    if (!on || b.dataset.done) return;
    b.dataset.done = "1"; b.innerHTML = body[id](); hydrateIcons(b); bindKeys(b);
    try { await fill[id]?.(b); } catch (e) { b.innerHTML = `<div class="notice">${icon("info")}<div>${esc(e.message)}</div></div>`; hydrateIcons(b); }
  };
  const bindKeys = root => $$(".r[data-key]", root).forEach(r => {
    const inp = $("input", r), save = async () => {
      try {
        await api("/api/settings", { method: "POST", body: { key: r.dataset.key, value: inp.value } });
        toast(inp.value ? "Gespeichert" : "Entfernt"); await refreshMeta();
        const s = (await api("/api/settings")).find(x => x.key === r.dataset.key); sets.splice(sets.findIndex(x => x.key === s.key), 1, s);
        const y = main.scrollTop, t = document.createElement("div"); t.innerHTML = row(s); r.replaceWith(t.firstChild); bindKeys(root); state("schluessel"); main.scrollTop = y;
      } catch (e) { toast(e.message, "err"); }
    };
    $("[data-save]", r).onclick = save;
    inp.onkeydown = e => e.key === "Enter" && save();
  });
  $$(".set-sec-h", main).forEach(b => b.onclick = () => open(b.closest("[data-sec]").dataset.sec, b.getAttribute("aria-expanded") !== "true", true));
  $("#setSearch", main).onclick = () => GSearch.open("", "settings");
  await Promise.all(secs.map(([id], i) => { state(id); return isOpen(id, i) ? open(id, true) : null; }));
  if (params.get("find")) settingsFind(params.get("find"));
  else if (direct && secs[0][0] !== direct) setTimeout(() => $(`[data-sec="${direct}"]`, main)?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
};

/* ================================================================= Dienste: Playlists ansehen & sortieren */
/* ================================================================= Teilen › Freunde (Schlüssel, verschlüsselt) */
const Share = {
  nicks: {},
  remember(st) { (st.friends || []).forEach(f => this.nicks[`friend-${f.id}`] = f.nick || f.name || "Freund"); },
  async call(path, body, method = "POST") {
    try { const st = await api(path, { method, body }); this.remember(st); return st; }
    catch (e) { toast(e.message, "err"); throw { silent: true }; }
  },
  /* then: was nach der Einwilligung weitergeht (sonst wird die Seite neu geladen) */
  consent(then) {
    modal({ title: "Teilen mit Freunden erlauben?",
      body: `<div class="cons"><p class="cons-intro">Deine ausgewählten Playlists werden <b>auf deinem PC verschlüsselt</b> und nur als unlesbarer Block an den Server des Entwicklers gesendet.
        Der Server kennt weder Playlist-Namen noch Songs noch dich, nur eine zufällige Kennung und das Datum der letzten Änderung. Lesen kann es nur, wer deinen Schlüssel hat.</p>
        <label class="cons-check"><input type="checkbox" id="shC1"><span>Ich habe die <a href="${PRIVACY_URL}" target="_blank" rel="noopener">Datenschutzerklärung</a> gelesen und bin einverstanden.</span></label>
        <label class="cons-check"><input type="checkbox" id="shC2"><span>Ich erlaube, dass verschlüsselte Playlists an den Server des Entwicklers (Deutschland) gesendet werden.
          Ich teile nur eigene Playlists. Geteilt werden nur Titel, Künstler, Album und Genre, nie Musik oder Cover.</span></label></div>`,
      confirm: "Erlauben", wide: true,
      onConfirm: async box => {
        if (!$("#shC1", box).checked || !$("#shC2", box).checked) { toast("Bitte beide Punkte bestätigen", "err"); throw { silent: true }; }
        await api("/api/consent", { method: "POST", body: { privacy: true, server: { domain: true, share: true } } });
        if (then) setTimeout(then, 60); else route();
      } });
  },
  /* Eine Playlist mit Freunden teilen: fehlt noch etwas (Einwilligung, eigener Bereich), wird es der Reihe nach erledigt */
  async give(name, st, done) {
    if (!st.allowed) return this.consent(async () => this.give(name, await api("/api/share"), done));
    if (!st.active) return modal({ title: "Unter welchem Namen teilst du?", text: "Deine Freunde sehen diesen Namen über deinen Playlists. Er wird verschlüsselt wie alles andere.", confirm: "Weiter",
      body: `<input class="input" id="shNm" maxlength="80" placeholder="z. B. Leons Playlists" aria-label="Name, den Freunde sehen" style="width:100%" autocomplete="off">`,
      onConfirm: async box => { const next = await this.call("/api/share/create", { name: $("#shNm", box).value.trim() }); setTimeout(() => this.give(name, next, done), 60); } });
    const old = st.playlists.find(p => p.local === name);
    await (old ? this.call(`/api/share/playlists/${old.id}/public`, { public: true }) : this.call("/api/share/playlists", { names: [name], public: true })).then(() => { toast(`„${name}“ ist jetzt für Freunde sichtbar`); done?.(); }).catch(() => null);
  },
  async copyKey(key) { const ok = await Clip.write(key); toast(ok ? "Schlüssel kopiert. Schick ihn deinen Freunden" : "Kopieren fehlgeschlagen", ok ? "ok" : "err"); },
  keyCard: (hint, key, cls = "btn--primary") => `<div class="shk"><span class="svi" style="--pc:var(--accent)">${icon("key")}</span><div><b>Schlüssel für Freunde</b><small>${hint}</small><code>${esc(key)}</code></div>
    <button class="btn ${cls}" data-copykey="${esc(key)}">${icon("copy")}Kopieren</button></div>`,
  /* der private Schlüssel steht nur in diesem Fenster und ist zuerst verdeckt */
  secret(key) {
    modal({ title: "Privater Schlüssel", confirm: "Kopieren", cancel: "Schließen",
      text: "Damit verwaltest du deine geteilten Playlists auch auf einem anderen PC oder nach einer Neuinstallation. Behandle ihn wie ein Passwort: Wer ihn hat, kann alles lesen, ändern und löschen.",
      body: `<div class="keyt"><code>${"•".repeat(36)}</code><button class="btn btn--sm btn--ghost" aria-pressed="false">Anzeigen</button></div>`,
      onConfirm: async () => { if (!await Clip.write(key)) throw new Error("Kopieren fehlgeschlagen"); toast("Privater Schlüssel kopiert. Bewahre ihn sicher auf"); } });
    const b = $("#modalBox .keyt .btn"); b.onclick = () => { const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "Verbergen" : "Anzeigen"; b.previousElementSibling.textContent = on ? key : "•".repeat(36); };
  },
  async copy(fid, pid, name) { await refreshMeta(); plMergeTo(`friend-${fid}`, pid, name); },
};
/* Schlüssel aus eingefügtem Text fischen, auch wenn drumherum etwas steht oder er umgebrochen ist */
const firstKey = t => { const s = String(t), find = x => (x.match(/SHT-?(?:O-?(?:[A-Z2-7]-?){80}|P-?(?:[A-Z2-7]-?){55})/i) || [""])[0]; return find(s) || find(s.replace(/\s+/g, "")) || s.trim(); };
/* Karte, solange für einen Bereich die Einwilligung fehlt */
const offCard = (title, text, steps, note, id, label, list = "ol") => `<div class="card off"><h2>${title}</h2><p>${text}</p><${list}>${steps.map(s => `<li>${s}</li>`).join("")}</${list}><p class="note">${note}</p><button class="btn btn--primary" id="${id}">${label}</button></div>`;

Views.share = async main => {
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Freunde</h1></div>${skeletonRows(4)}</div>`;
  const here = main.firstChild, [first, pls] = await Promise.all([api("/api/share"), api("/api/playlists").catch(() => [])]);
  if (!here.isConnected) return;
  const by = new Map(pls.filter(p => p.origin === "lokal").map(p => [p.name, p])), lists = {};
  let st = first; Share.remember(st); here.classList.remove("view-enter");
  if (!st.allowed) {
    here.innerHTML = `<div class="page-head"><h1>Freunde</h1></div>${offCard("Playlists mit Freunden teilen", "Ein Schlüssel genügt, niemand braucht ein Konto.",
      ["Du wählst aus, welche Playlists deine Freunde sehen.", "Du schickst ihnen deinen Schlüssel.", "Sie fügen ihn hier ein, sehen deine Playlists und können sie übernehmen."],
      "Die Playlists laufen verschlüsselt über den Server des Entwicklers in Deutschland. Lesen kann sie nur, wer deinen Schlüssel hat. Deshalb fragt die App vorher.", "shAllow", "Teilen erlauben")}`;
    $("#shAllow", here).onclick = () => Share.consent(); return;
  }
  const now = p => Math.min(st.max || 2000, by.get(p.local)?.count ?? p.count), old = p => by.has(p.local) && now(p) !== p.count;     // seit dem Hochladen kam etwas dazu oder weg
  const more = (id, what, label) => `<button class="icon-btn" data-${what}="${id}" aria-label="${esc(label)}" title="Mehr" aria-haspopup="menu" aria-expanded="false">${icon("chevron")}</button>`;
  const mineRow = p => {
    const l = by.get(p.local), sub = `${nSongs(p.count)}${!p.local ? ", von einem anderen PC" : !l ? ", gibt es auf diesem PC nicht mehr" : old(p) ? `, hier sind es inzwischen ${now(p).toLocaleString("de-DE")}` : ""}`;
    return `<div class="shr">${l ? `<a href="${plHref(l.name)}" tabindex="-1" aria-hidden="true">${mosaic(l)}</a>` : mosaic({})}<div><b>${l ? `<a href="${plHref(l.name)}">${esc(p.name)}</a>` : esc(p.name)}</b><small class="${old(p) ? "on" : ""}">${sub}</small></div>
      <label class="switch"><span>${p.public ? "Sichtbar" : "Verborgen"}</span><input type="checkbox" data-pub="${p.id}" ${p.public ? "checked" : ""} aria-label="„${esc(p.name)}“ für Freunde sichtbar"><span class="track"></span></label>${more(p.id, "pm", `Mehr zu ${p.name}`)}</div>`;
  };
  const mine = () => !st.active ? `<div class="hd2"><h2>Von dir geteilt</h2></div><div class="card opts">
      <div class="r"><span>Unter welchem Namen teilst du?<small>Deine Freunde sehen ihn über deinen Playlists. Er wird verschlüsselt wie alles andere</small></span><input class="input" id="shName" maxlength="80" placeholder="z. B. Leons Playlists" aria-label="Name, den Freunde sehen" autocomplete="off"><button class="btn btn--primary" data-do="create">Loslegen</button></div>
      <div class="r"><span>Du teilst schon auf einem anderen PC?<small>Mit deinem privaten Schlüssel verwaltest du hier dieselben Playlists</small></span><button class="btn" data-do="join">Verbinden</button></div></div>`
    : `<div class="hd2"><h2>Von dir geteilt</h2><span class="grow"></span>${st.playlists.some(old) ? `<button class="btn btn--sm" data-do="sync">${icon("repeat")}Neuen Stand hochladen</button>` : ""}<button class="btn btn--sm btn--primary" data-do="add">${icon("plus")}Playlist teilen</button>${more("", "sm", "Mehr zum Teilen")}</div>
      <div class="card accs">${Share.keyCard("Wer ihn hat, sieht alles, was hier auf „Sichtbar“ steht. Ändern kann er nichts", st.public_key)}${st.playlists.map(mineRow).join("")}</div>
      ${st.playlists.length ? "" : `<p class="note">Noch nichts geteilt. Mit „Playlist teilen“ wählst du aus, was deine Freunde sehen.</p>`}`;
  const flist = f => { const l = lists[f.id]; return !l ? `<p class="note">Lade …</p>` : l.err ? `<p class="note bad">${esc(l.err)}</p>` : !l.length ? `<p class="note">Gerade ist nichts freigegeben.</p>`
    : l.map(p => { const h = svcPlHref(`friend-${f.id}`, p); return `<div class="shr"><a href="${h}" tabindex="-1" aria-hidden="true"><div class="mosaic"><div class="mosaic-ph" style="--g:${svcColor("friend-")}">${icon("stack")}</div></div></a><div><b><a href="${h}">${esc(p.name)}</a></b><small>${nSongs(p.count)}</small></div><button class="btn btn--sm" data-cp="${esc(p.id)}" data-f="${f.id}" data-n="${esc(p.name)}">In meine Playlists</button></div>`; }).join(""); };
  const friends = () => `<div class="hd2"><h2>Von Freunden</h2></div>
    <div class="find"><div class="input-icon">${icon("key")}<input class="input" id="shKey" placeholder="Schlüssel eines Freundes, er beginnt mit SHT-O" aria-label="Schlüssel eines Freundes" autocomplete="off" spellcheck="false"></div><button class="btn" id="shKeyGo">${icon("plus")}Einfügen</button></div>
    ${st.friends.map(f => `<section class="card accs frd"><div class="frd-h"><b>${esc(f.nick || f.name || "Freund")}</b><small>${f.nick && f.name && f.nick !== f.name ? esc(f.name) : ""}</small>${more(f.id, "fm", `Mehr zu ${f.nick || f.name || "Freund"}`)}</div><div data-fl="${f.id}">${flist(f)}</div></section>`).join("")}`;
  const draw = s => {
    st = s || st; if (!here.isConnected) return;
    here.innerHTML = `<div class="page-head"><h1>Freunde</h1></div>${mine()}${friends()}
      <p class="note">Geteilt werden nur Titel, Künstler, Album, ISRC und Genre, nie Musik oder Cover. Alles wird auf deinem PC verschlüsselt (AES-256), der Server sieht nur unlesbare Blöcke und löscht unbenutzte nach einem Jahr. Teile nur eigene Playlists.</p>`;
    hydrateIcons(here);
    linkField($("#shKey", here), $("#shKeyGo", here), addFriend, ["Einfügen", "Hinzufügen"], firstKey, /^SHT-?O/i, "Die Zwischenablage ist leer. Kopiere zuerst den Schlüssel");
    const nm = $("#shName", here); if (nm) nm.onkeydown = e => { if (e.key === "Enter") $("[data-do=create]", here).click(); };
  };
  const send = async (path, body, method, msg) => { const s = await Share.call(path, body, method).catch(() => null); if (s) { if (msg) toast(msg); draw(s); } return s; };
  const load = async (f, fresh = false) => {
    const box = () => $(`[data-fl="${f.id}"]`, here);
    if (fresh) { delete lists[f.id]; if (box()) box().innerHTML = flist(f); }
    try { lists[f.id] = await api(`/api/services/friend-${f.id}/playlists${fresh ? "?refresh=1" : ""}`); } catch (e) { lists[f.id] = { err: e.message }; }
    if (box()) { box().innerHTML = flist(f); hydrateIcons(box()); }
  };
  const addFriend = async key => {
    const had = new Set(st.friends.map(f => f.id)), s = await send("/api/share/friends", { key }); if (!s) return;
    SideSvc.pls = {}; const f = s.friends.find(x => !had.has(x.id)); if (!f) return;
    toast(`${f.name || "Freund"} hinzugefügt`); load(f);
  };
  const ACT = {
    create: () => send("/api/share/create", { name: $("#shName", here).value.trim() }, "POST", "Fertig. Wähle jetzt Playlists aus, die deine Freunde sehen sollen"),
    sync: () => send("/api/share/sync", undefined, "POST", "Deine Freunde sehen jetzt den neuen Stand"),
    join: () => modal({ title: "Mit deinem privaten Schlüssel verbinden", confirm: "Verbinden", text: "Du findest ihn auf deinem anderen PC unter Teilen › Freunde im Menü neben „Playlist teilen“.",
      body: `<input class="input" id="shJoin" placeholder="SHT-P-…" aria-label="Privater Schlüssel" autocomplete="off" spellcheck="false" style="width:100%">`,
      onConfirm: async box => { const s = await Share.call("/api/share/join", { key: firstKey($("#shJoin", box).value) }); toast("Verbunden"); draw(s); } }),
    add: () => {
      const has = new Set(st.playlists.map(p => p.local)), free = [...by.values()].filter(p => p.count && !has.has(p.name));
      if (!free.length) return toast(by.size ? "Alle deine Playlists sind schon geteilt" : "Du hast noch keine eigenen Playlists", "err");
      modal({ title: "Welche Playlists teilen?", confirm: "Teilen", wide: true,
        body: `<div class="input-icon">${icon("search")}<input class="input" id="shQ" placeholder="Playlist suchen" aria-label="Playlist suchen" autocomplete="off" spellcheck="false"></div>
          <div class="shp">${free.map(p => `<label class="shp-r"><input type="checkbox" value="${esc(p.name)}"><span class="dot" style="background:${plColor(p)}"></span><span>${esc(p.name)}</span><em>${p.count.toLocaleString("de-DE")}</em></label>`).join("")}</div>
          <label class="shp-r shp-v"><span>Für Freunde sichtbar<small>Ausgeschaltet liegen sie nur verschlüsselt bereit, zum Beispiel für deinen zweiten PC</small></span><span class="switch"><input type="checkbox" id="shPub" checked><span class="track"></span></span></label>`,
        onConfirm: async box => {
          const names = $$(".shp input:checked", box).map(i => i.value);
          if (!names.length) { toast("Wähle mindestens eine Playlist aus", "err"); throw { silent: true }; }
          const pub = $("#shPub", box).checked, s = await Share.call("/api/share/playlists", { names, public: pub }); toast(pub ? `${nOf(names.length, "Playlist", "Playlists")} geteilt` : "Verschlüsselt abgelegt"); draw(s);
        } });
      const box = $("#modalBox"), ok = $("[data-m=ok]", box), rows = $$(".shp .shp-r", box), n = () => { const c = $$(".shp input:checked", box).length; ok.textContent = c ? `${nOf(c, "Playlist", "Playlists")} teilen` : "Teilen"; ok.disabled = !c; };
      hydrateIcons(box); n(); $(".shp", box).onchange = n;
      $("#shQ", box).oninput = e => { const q = e.target.value.trim().toLowerCase(); rows.forEach(r => r.classList.toggle("hidden", !!q && !r.textContent.toLowerCase().includes(q))); };
    },
  };
  const MENU = {
    sm: () => [
      { label: "Neuen Stand hochladen", hint: "Sonst sehen Freunde den Stand vom letzten Hochladen", icon: "repeat", run: ACT.sync },
      { label: "Namen ändern", hint: `Freunde sehen „${st.name || "Ohne Namen"}“`, icon: "pencil", run: () => modal({ title: "Name, den deine Freunde sehen", confirm: "Speichern", body: `<input class="input" id="shRn" maxlength="80" style="width:100%" value="${esc(st.name)}" aria-label="Name" autocomplete="off">`,
        onConfirm: async box => { draw(await Share.call("/api/share/rename", { name: $("#shRn", box).value.trim() })); toast("Name geändert"); } }) },
      { label: "Privater Schlüssel", hint: "Für deinen zweiten PC", icon: "key", run: () => Share.secret(st.private_key) }, "-",
      { label: "Von diesem PC trennen", icon: "x", bad: true, run: async () => await ask({ title: "Von diesem PC trennen?", confirm: "Trennen", danger: true,
        text: "Deine Freunde sehen die geteilten Playlists weiter. Wieder verbinden kannst du dich nur mit dem privaten Schlüssel. Hast du ihn nicht notiert, kommst du nicht mehr heran." }) && send("/api/share/leave", undefined, "POST", "Getrennt") },
      { label: "Alles löschen", icon: "trash", bad: true, run: async () => await ask({ title: "Alles Geteilte löschen?", confirm: "Endgültig löschen", danger: true,
        text: "Alle geteilten Playlists werden vom Server gelöscht. Beide Schlüssel funktionieren danach nicht mehr, auch nicht bei deinen Freunden. Deine Playlists in der App bleiben." }) && send("/api/share/delete", undefined, "POST", "Vom Server gelöscht") },
    ],
    pm: id => { const p = st.playlists.find(x => x.id === id), l = by.get(p.local); return [
      l && { label: "Playlist öffnen", icon: "stack", run: () => { location.hash = plHref(l.name); } },
      { label: "Nicht mehr teilen", icon: "x", bad: true, run: () => send(`/api/share/playlists/${id}`, undefined, "DELETE", `„${p.name}“ wird nicht mehr geteilt`) }]; },
    fm: id => { const f = st.friends.find(x => x.id === id), n = f.nick || f.name || "Freund"; return [
      { label: "Neu laden", hint: "Holt den neuesten Stand", icon: "repeat", run: () => load(f, true) },
      { label: "Anders nennen", hint: "Den Namen siehst nur du", icon: "pencil", run: () => modal({ title: "Wie soll er oder sie hier heißen?", confirm: "Speichern", text: f.name ? `Leer lassen für „${esc(f.name)}“.` : "", body: `<input class="input" id="shNk" maxlength="60" style="width:100%" value="${esc(f.nick || f.name)}" aria-label="Name" autocomplete="off">`,
        onConfirm: async box => { draw(await Share.call(`/api/share/friends/${id}/nick`, { nick: $("#shNk", box).value.trim() })); } }) }, "-",
      { label: "Entfernen", icon: "trash", bad: true, run: async () => { if (!await ask({ title: `${esc(n)} entfernen?`, confirm: "Entfernen", danger: true, text: "Die geteilten Playlists verschwinden hier. Was du schon übernommen hast, bleibt." })) return; delete lists[id]; SideSvc.pls = {}; send(`/api/share/friends/${id}`, undefined, "DELETE", `${n} entfernt`); } }]; },
  };
  here.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.copykey) return Share.copyKey(d.copykey);
    if (d.cp) return Share.copy(d.f, d.cp, d.n);
    for (const k of ["sm", "pm", "fm"]) if (k in d) return CtxMenu.menu(b, MENU[k](d[k]));
    if (d.do) { const net = d.do === "create" || d.do === "sync"; if (net) b.disabled = true; await ACT[d.do](); if (net && b.isConnected) b.disabled = false; }
  };
  here.onchange = async e => {
    const i = e.target; if (!i.dataset.pub) return;
    const s = await Share.call(`/api/share/playlists/${i.dataset.pub}/public`, { public: i.checked }).catch(() => null);
    if (!s) { i.checked = !i.checked; return; }
    st = s; i.previousElementSibling.textContent = i.checked ? "Sichtbar" : "Verborgen";
  };
  draw(); st.friends.forEach(f => load(f));
};

/* ================================================================= Teilen › Verzeichnis (öffentliche Playlists)
   #/directory?q=&genre=&page= Liste, ?pl=<id> eine Playlist, ?meine eigene Veröffentlichungen, ?neu&name= veröffentlichen */
const PubDir = {
  reasons: {}, genres: [], back: "#/directory",
  day: ts => new Date(ts * 1000).toLocaleDateString("de-DE"),
  href: o => { const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString(); return `#/directory${q ? `?${q}` : ""}`; },
  consent(then) {
    modal({ title: "Playlist-Verzeichnis nutzen?", wide: true, confirm: "Erlauben",
      body: `<div class="cons"><p class="cons-intro">Das Verzeichnis liegt auf dem Server des Entwicklers (Deutschland). Beim <b>Stöbern</b> wird nur die Suchanfrage gesendet.
        <b>Veröffentlichen</b> geht nur einzeln, mit eigener Bestätigung. Dann sind Playlist-Name, dein Pseudonym, Genre, Beschreibung und die Songliste für alle sichtbar.</p>
        <label class="cons-check"><input type="checkbox" id="pdC1"><span>Ich habe die <a href="${PRIVACY_URL}" target="_blank" rel="noopener">Datenschutzerklärung</a> gelesen und bin einverstanden.</span></label>
        <label class="cons-check"><input type="checkbox" id="pdC2"><span>Ich erlaube die Verbindung zum Server des Entwicklers für das öffentliche Verzeichnis.</span></label></div>`,
      onConfirm: async box => {
        if (!$("#pdC1", box).checked || !$("#pdC2", box).checked) { toast("Bitte beide Punkte bestätigen", "err"); throw { silent: true }; }
        await api("/api/consent", { method: "POST", body: { privacy: true, server: { domain: true, verzeichnis: true } } });
        if (then) setTimeout(then, 60); else route();
      } });
  },
  offer(name) { location.hash = this.href({ neu: 1, name }); },
  err: (page, e) => { $(".rows", page)?.remove(); page.insertAdjacentHTML("beforeend", `<div class="notice">${icon("info")}<div>${esc(e.message)}</div><button class="btn btn--sm">Noch einmal</button></div>`); hydrateIcons(page); $(".notice .btn", page).onclick = () => route(); },
  row: (p, href) => `<${href ? `a href="${href}"` : "div"} class="shr pdr">${mosaic({ top: p.genre ? [[0, 0, p.genre, null]] : [] })}<div><b>${esc(p.name)}</b><small>von ${esc(p.alias)}, ${nSongs(p.n)}</small>${p.info ? `<small class="pd-i">${esc(p.info)}</small>` : ""}</div>
    <span class="pd-g">${p.genre ? genreChip(p.genre) : ""}</span><span class="cap">${p.updated ? PubDir.day(p.updated) : ""}</span>${href ? icon("chevron") : ""}</${href ? "a" : "div"}>`,

  /* eine veröffentlichte Playlist: ansehen, reinhören, übernehmen, melden */
  async item(main, id) {
    const crumbs = [this.back, "Verzeichnis"];
    main.innerHTML = `<div class="page">${crumb(...crumbs)}<div class="plh"><div class="plh-art"><div class="mosaic skeleton"></div></div><div class="plh-t"><h1>Lade …</h1></div></div>${skeletonRows(6)}</div>`; hydrateIcons(main);
    const here = main.firstChild; let p;
    try { p = await api(`/api/pubdir/item/${enc(id)}`); } catch (e) { if (here.isConnected) { $(".plh", here).remove(); this.err(here, e); } return; }
    if (!here.isConnected) return;
    const tracks = (p.tracks || []).map(t => withPreview({ ...t, artists: t.artists || [] }));
    main.innerHTML = `<div class="page view-enter">${plHead({ title: p.name, tracks, where: ` von ${esc(p.alias)}`, back: crumbs,
        tools: `<button class="btn btn--primary" id="pdCopy">${icon("download")}In meine Playlists</button>${PLAY_TOOLS("")}<span class="sep"></span><button class="btn btn--ghost" id="pdReport">${icon("flag")}Melden</button>` })}
      ${p.info ? `<p class="pd-info">${esc(p.info)}</p>` : ""}${plFilter([["", "Reihenfolge"], ["title", "Titel"], ["artist", "Künstler"], ["album", "Album"], ["dur", "Länge"]])}
      <p class="note">Aktualisiert am ${this.day(p.updated)}. Inhalte stammen von Nutzern. Rechtswidriges oder Persönliches bitte melden.</p></div>`;
    hydrateIcons(main);
    plList(main, tracks.map(t => ({ t, c3: `<span class="cell-muted">${esc(t.album || "")}</span>`, c4: t.duration_ms ? fmtTime(t.duration_ms / 1000) : "" })), { empty: "Diese Playlist ist leer." });
    $("#pdCopy", main).onclick = async () => { await refreshMeta(); plMergeTo("pubdir", id, p.name); };
    $("#pdReport", main).onclick = () => this.report(p);
  },
  report(p) {
    modal({ title: `„${p.name}“ melden`, confirm: "Meldung senden", danger: true,
      text: "Die Meldung geht an den Betreiber. Melden mehrere Nutzer dieselbe Playlist, ist sie bis zur Prüfung ausgeblendet.",
      body: `<div class="field"><label for="pdRg">Grund</label><select class="select" id="pdRg">${Object.entries(this.reasons).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></div>
        <div class="field" style="margin-top:10px"><label for="pdRt">Begründung (freiwillig)</label><textarea class="input" id="pdRt" maxlength="500" rows="3" style="width:100%"></textarea></div>
        <p class="note">Bitte nur ehrlich melden. Gesendet werden der Grund, deine Begründung und die Kennung deiner Installation, damit niemand mehrfach meldet.</p>`,
      onConfirm: async box => {
        const r = await api("/api/pubdir/report", { method: "POST", body: { id: p.id, grund: $("#pdRg", box).value, text: $("#pdRt", box).value } });
        toast(r.schon_gemeldet ? "Du hast diese Playlist schon gemeldet" : "Danke, die Meldung ist eingegangen");
      } });
  },

  /* Meine Veröffentlichungen */
  async mine(main) {
    main.innerHTML = `<div class="page view-enter">${crumb("#/directory", "Verzeichnis")}<div class="page-head"><h1>Meine Veröffentlichungen</h1></div>${skeletonRows(3)}</div>`; hydrateIcons(main);
    const here = main.firstChild; let d;
    try { d = await api("/api/pubdir/mine"); } catch (e) { if (here.isConnected) this.err(here, e); return; }
    if (!here.isConnected) return;
    const local = Object.fromEntries(Object.entries(d.map || {}).map(([k, v]) => [v, k])), L = d.playlists || [];
    const row = p => `<div class="shr pdm">${mosaic({ top: p.genre ? [[0, 0, p.genre, null]] : [] })}<div><b><a href="${this.href({ pl: p.id })}">${esc(p.name)}</a></b><small>${nSongs(p.n)}, als ${esc(p.alias)}, Stand vom ${this.day(p.updated)}</small>
        <small>${p.status === "sichtbar" ? `Bleibt bis ${this.day(p.loeschung)}, mit jeder Aktualisierung 12 Monate länger` : `<span class="bad">${esc(p.status[0].toUpperCase() + p.status.slice(1))}${p.grund ? `. Grund: ${esc(p.grund)}` : ""}</span>`}</small></div>
      ${local[p.id] ? `<a class="btn btn--sm" href="${this.href({ neu: 1, name: local[p.id], von: "meine" })}">${icon("repeat")}Aktualisieren</a>` : "<span></span>"}<button class="icon-btn" data-del="${p.id}" title="Aus dem Verzeichnis löschen" aria-label="„${esc(p.name)}“ aus dem Verzeichnis löschen">${icon("trash")}</button></div>`;
    here.classList.remove("view-enter");
    here.innerHTML = `${crumb("#/directory", "Verzeichnis")}<div class="page-head"><h1>Meine Veröffentlichungen</h1><div class="actions">${L.length ? `<button class="btn btn--ghost" id="pdAll">${icon("trash")}Alle löschen</button>` : ""}<a class="btn btn--primary" href="${this.href({ neu: 1, von: "meine" })}">${icon("globe")}Playlist veröffentlichen</a></div></div>
      ${L.length ? `<div class="card accs">${L.map(row).join("")}</div><p class="note">Bis zu ${d.max || 20} Playlists. Nach 12 Monaten ohne Aktualisierung löscht der Server eine Playlist von selbst.</p>`
        : `<div class="empty">${icon("globe")}<h3>Noch nichts veröffentlicht</h3><p>Hier siehst du später, was von dir im Verzeichnis steht, und kannst es aktualisieren oder löschen.</p></div>`}`;
    hydrateIcons(here);
    const cut = async (body, title, text, label) => { if (!await ask({ title, text, confirm: label, danger: true })) return; const r = await api("/api/pubdir/delete", { method: "POST", body }); toast(body.alle ? `${nOf(r.geloescht, "Playlist", "Playlists")} gelöscht` : "Gelöscht"); this.mine(main); };
    here.onclick = e => { const b = e.target.closest("[data-del]"); if (b) cut({ id: b.dataset.del }, "Aus dem Verzeichnis löschen?", "Die Playlist verschwindet sofort für alle. Deine eigene Playlist bleibt.", "Löschen").catch(x => toast(x.message, "err")); };
    const all = $("#pdAll", here); if (all) all.onclick = () => cut({ alle: true }, "Alles löschen?", "Alle deine Veröffentlichungen und Meldungen werden auf dem Server sofort gelöscht.", "Alles löschen").catch(x => toast(x.message, "err"));
  },

  /* Playlist veröffentlichen oder aktualisieren: Formular mit Vorschau */
  async publish(main, name, von) {
    const back = von ? [this.href({ meine: 1 }), "Meine Veröffentlichungen"] : name ? [plHref(name, "teilen"), name] : ["#/directory", "Verzeichnis"], head = `${crumb(...back)}<div class="page-head"><div><h1>Playlist veröffentlichen</h1><p>Für alle sichtbar, unter einem Pseudonym. Nur die Songliste, keine Musik und keine Cover.</p></div></div>`;
    main.innerHTML = `<div class="page view-enter">${head}${skeletonRows(3)}</div>`; hydrateIcons(main);
    const here = main.firstChild; let mine, pls;
    try { [mine, pls] = await Promise.all([api("/api/pubdir/mine"), api("/api/playlists")]); } catch (e) { if (here.isConnected) this.err(here, e); return; }
    if (!here.isConnected) return;
    if (!this.genres.length) this.genres = (await api("/api/pubdir").catch(() => null))?.genres || [];
    const own = pls.filter(p => p.origin === "lokal" && p.count), pub = mine.map || {}, F = { pl: own.some(p => p.name === name) ? name : "", alias: mine.alias || "", genre: "", info: "" };
    if (!own.length) { here.innerHTML = `${head}<div class="empty">${icon("stack")}<h3>Noch keine eigene Playlist</h3><p>Veröffentlichen kannst du Playlists, in denen schon Songs sind.</p></div>`; return hydrateIcons(here); }
    here.classList.remove("view-enter");
    here.innerHTML = `${head}<div class="pdf"><div class="pdf-l">
        <div><label class="l" for="pdPl">Playlist</label><select class="select" id="pdPl"><option value="">Bitte wählen</option>${own.map(p => `<option value="${esc(p.name)}">${esc(p.name)} (${p.count})${pub[p.name] ? ", schon veröffentlicht" : ""}</option>`).join("")}</select></div>
        <div><label class="l" for="pdAl">Dein Pseudonym</label><input class="input" id="pdAl" maxlength="32" placeholder="z. B. BassKatze" autocomplete="off"><small>Ein Fantasiename, kein Klarname. Er steht bei allen deinen Veröffentlichungen</small></div>
        <div><label class="l" for="pdGe">Genre (freiwillig)</label><input class="input" id="pdGe" maxlength="60" list="pdGenres" autocomplete="off"><datalist id="pdGenres"></datalist></div>
        <div><label class="l" for="pdIn">Beschreibung (freiwillig)</label><textarea class="input" id="pdIn" maxlength="300" rows="3"></textarea><small>Keine Links, E-Mail-Adressen oder Telefonnummern</small></div>
        <label class="cons-check"><input type="checkbox" id="pdOk1"><span>Mir ist klar: Name, Pseudonym, Genre, Beschreibung und die Songliste (Titel, Künstler, Album, ISRC, Länge, Dienst-Kennungen) sind <b>für alle sichtbar</b>.</span></label>
        <label class="cons-check"><input type="checkbox" id="pdOk2"><span>Die Texte enthalten keine persönlichen Daten und verletzen keine Rechte anderer.</span></label>
        <div class="pdf-go"><button class="btn btn--primary" id="pdGo"></button><span class="note" id="pdWhy"></span></div></div>
      <aside><h2>So sehen es andere</h2><div class="card accs" id="pdPrev"></div><p class="note">Höchstens 500 Songs pro Playlist und ${mine.max || 20} Playlists insgesamt. Löschen geht jederzeit unter „Meine Veröffentlichungen“. Nach 12 Monaten ohne Aktualisierung löscht der Server sie von selbst.</p></aside></div>`;
    hydrateIcons(here);
    const el = id => $(`#${id}`, here), cur = () => own.find(p => p.name === F.pl), was = () => (mine.playlists || []).find(x => x.id === pub[F.pl]);
    const show = () => {
      const p = cur(), why = !p ? "Wähle zuerst eine Playlist" : F.alias.trim().length < 2 ? "Gib noch ein Pseudonym ein" : !el("pdOk1").checked || !el("pdOk2").checked ? "Bestätige noch die beiden Punkte" : "";
      el("pdPrev").innerHTML = this.row({ name: p?.name || "Name der Playlist", alias: F.alias.trim() || "Pseudonym", n: Math.min(500, p?.count || 0), genre: F.genre.trim(), info: F.info.trim(), updated: Date.now() / 1000 }); hydrateIcons(el("pdPrev"));
      el("pdGo").innerHTML = `${icon(was() ? "repeat" : "globe")}${was() ? "Aktualisieren" : "Veröffentlichen"}`; el("pdGo").disabled = !!why; el("pdWhy").textContent = why;
    };
    const pick = v => {        // schon veröffentlicht: bisherige Angaben, sonst das häufigste Genre der Playlist
      F.pl = v; const p = cur(), w = was(), top = (p?.top || []).map(t => t[2]).filter(Boolean);
      F.genre = w ? w.genre || "" : top[0] || ""; F.info = w?.info || ""; el("pdGe").value = F.genre; el("pdIn").value = F.info;
      el("pdGenres").innerHTML = [...new Set([...top, ...this.genres.map(g => g.genre)])].map(g => `<option value="${esc(g)}">`).join(""); show();
    };
    el("pdPl").value = F.pl; el("pdAl").value = F.alias; pick(F.pl);
    here.oninput = e => { const k = { pdAl: "alias", pdGe: "genre", pdIn: "info" }[e.target.id]; if (k) F[k] = e.target.value; if (e.target.id === "pdPl") pick(e.target.value); else show(); };
    el("pdGo").onclick = async () => {
      const b = el("pdGo"); b.disabled = true;
      try {
        const r = await api("/api/pubdir/publish", { method: "POST", body: { name: F.pl, alias: F.alias, genre: F.genre, info: F.info, confirm: true } });
        toast(`„${F.pl}“ steht im Verzeichnis, ${nSongs(r.n)}${r.gekappt ? " (die ersten 500)" : ""}`); location.hash = this.href({ meine: 1 });
      } catch (e) { toast(e.message, "err"); b.disabled = false; }
    };
  },
};

Views.directory = async (main, _x, params) => {
  const P = params || new URLSearchParams(), q = P.get("q") || "", genre = P.get("genre") || "", page = Math.max(0, +(P.get("page") || 0) || 0), sub = P.has("meine") || P.has("neu") || P.get("pl");
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Verzeichnis</h1></div>${skeletonRows(4)}</div>`;
  const here = main.firstChild, c = sub ? await api("/api/consent").catch(() => null) : null;
  let d = sub ? { allowed: !!(c?.server?.domain && c.server.verzeichnis) } : null;
  if (!sub) try { d = await api(`/api/pubdir?${new URLSearchParams({ q, genre, page })}`); } catch (e) { if (here.isConnected) PubDir.err(here, e); return; }
  if (!here.isConnected) return;
  if (d.reasons) PubDir.reasons = d.reasons;
  if (!d.allowed) {
    here.innerHTML = `<div class="page-head"><h1>Verzeichnis</h1></div>${offCard("Öffentliche Playlists von anderen", "Stöbern, reinhören, übernehmen. Und wenn du willst, eigene Playlists für alle veröffentlichen.",
      ["Beim Stöbern wird nur deine Suche gesendet.", "Veröffentlicht wird nichts von allein, sondern nur einzeln und mit Bestätigung.", "Statt deines Namens steht dort ein Pseudonym."],
      "Das Verzeichnis liegt auf dem Server des Entwicklers in Deutschland. Deshalb fragt die App vorher.", "pdAllow", "Verzeichnis erlauben", "ul")}`;
    $("#pdAllow", here).onclick = () => PubDir.consent(); return;
  }
  if (sub && !Object.keys(PubDir.reasons).length) PubDir.reasons = (await api("/api/pubdir").catch(() => null))?.reasons || {};
  if (P.get("pl")) return PubDir.item(main, P.get("pl"));
  if (P.has("neu")) return PubDir.publish(main, P.get("name") || "", P.get("von"));
  if (P.has("meine")) return PubDir.mine(main);
  PubDir.genres = d.genres || []; PubDir.back = PubDir.href({ q, genre, page });
  const pages = Math.max(1, Math.ceil(d.total / (d.seite || 30))), hits = q || genre;
  here.classList.remove("view-enter");
  here.innerHTML = `<div class="page-head"><h1>Verzeichnis</h1><div class="actions"><a class="btn btn--ghost" href="${PubDir.href({ meine: 1 })}">Meine Veröffentlichungen</a><a class="btn btn--primary" href="${PubDir.href({ neu: 1 })}">${icon("globe")}Playlist veröffentlichen</a></div></div>
    <div class="find"><div class="input-icon">${icon("search")}<input class="input" id="pdQ" placeholder="Name, Künstler oder Pseudonym" aria-label="Im Verzeichnis suchen" value="${esc(q)}" maxlength="80" autocomplete="off" spellcheck="false"></div>
      <select class="select" id="pdG" aria-label="Genre"><option value="">Alle Genres</option>${PubDir.genres.map(g => `<option value="${esc(g.genre)}" ${g.genre === genre ? "selected" : ""}>${esc(g.genre)} (${g.n})</option>`).join("")}</select><button class="btn" id="pdGo">Suchen</button></div>
    ${d.playlists.length ? `<div class="hd2"><h2>${nOf(d.total, "Playlist", "Playlists")}${hits ? " gefunden" : ""}</h2>${hits ? `<a class="btn btn--sm btn--ghost" href="#/directory">Alle zeigen</a>` : ""}</div><div class="card accs">${d.playlists.map(p => PubDir.row(p, PubDir.href({ pl: p.id }))).join("")}</div>`
      : `<div class="empty">${icon("globe")}<h3>${hits ? "Nichts gefunden" : "Noch leer"}</h3><p>${hits ? "Versuch ein anderes Wort oder ein anderes Genre." : "Hier stehen Playlists, sobald jemand eine veröffentlicht."}</p>${hits ? `<a class="btn" href="#/directory" style="margin-top:16px">Alle zeigen</a>` : ""}</div>`}
    ${pages > 1 ? `<div class="pgs"><button class="btn btn--sm btn--ghost" data-p="${page - 1}" ${page ? "" : "disabled"}>Zurück</button><span>Seite ${page + 1} von ${pages}</span><button class="btn btn--sm btn--ghost" data-p="${page + 1}" ${page + 1 < pages ? "" : "disabled"}>Weiter</button></div>` : ""}
    <p class="note">Nur Songlisten, keine Musik. Die Inhalte stammen von anderen Nutzern, gemeldete werden geprüft.</p>`;
  hydrateIcons(here);
  const go = (p = 0) => { const h = PubDir.href({ q: $("#pdQ", here).value.trim(), genre: $("#pdG", here).value, page: p }); if (h === location.hash) route(); else location.hash = h; };
  $("#pdGo", here).onclick = () => go(); $("#pdQ", here).onkeydown = e => { if (e.key === "Enter") go(); }; $("#pdG", here).onchange = () => go();
  $$("[data-p]", here).forEach(b => b.onclick = () => go(+b.dataset.p));
};

/* Farbe je Dienst; das Symbol ist überall dasselbe neutrale, keine nachgemachten Logos */
const SVC_COLOR = { spotify: "#1ed760", tidal: "#d6dbe2", youtube: "#ff5a50", soundcloud: "#ff8a3d", deezer: "#b86bff", lastfm: "#ff5d5d", apple: "#fa6a86", shazam: "#4aa6ff" };
const svcColor = sid => SVC_COLOR[sid] || (String(sid).startsWith("friend-") ? "#8b8cf8" : "var(--accent)");
const svi = (sid, small = false) => `<span class="svi ${small ? "s" : ""}" style="--pc:${svcColor(sid)}">${icon({ local: "monitor", link: "globe", url: "globe" }[sid] || (String(sid).startsWith("friend-") ? "heart" : "listen"))}</span>`;

const SORT_LEVELS = [
  [1, "Passende Mixes", "Blöcke von etwa einer Stunde, nach Tempo und Tonart geordnet. Genre egal"],
  [2, "Stimmung", "Chill, Groove, Energie oder Peak"],
  [3, "Stimmung und Tempo", "Zum Beispiel „Peak · 170–180 BPM“"],
  [4, "Grobe Richtung", "Elektronisch, Hip-Hop & R&B, Rock & Indie"],
  [5, "Genre", "Drum & Bass, Phonk, House"],
  [6, "Untergenre", "Zum Beispiel „Drum & Bass – Liquid“. Unsicheres bleibt beim Genre"],
];
const SORT_STATE = { queued: "Es geht los …", loading: "Lade die Songs …", analysing: "Bestimme Genre, Tempo und Tonart …", ai: "Die KI prüft die Genres …" };
/* sets: Vorschläge je Stufe und Mindestgröße. So bleiben Änderungen erhalten, wenn man zwischen den Stufen wechselt */
const Sorter = { job: null, svc: null, pl: null, name: "", items: [], meta: {}, groups: [], sets: {}, dst: "local", pre: "", level: store.get("sortLevel", 6), min: store.get("sortMin", 3), making: false };

/* ---------- Dienste › Konten. Einrichtung, Anmeldung und „Alles einlesen“ sind Unterseiten davon */
const accBad = s => !!s.error && !s.ready;
function accText(s) {
  const imp = s.import, pls = SideSvc.pls[s.id], S = SETUP[s.id];
  if (accBad(s)) return s.error;
  if (s.mode === "import") return `${/^vom Handy/.test(imp.file || "") ? "Vom Handy übernommen am" : "Aus deiner Datei vom"} ${new Date(imp.imported * 1000).toLocaleDateString("de-DE")}, ${nOf(imp.playlists, "Playlist", "Playlists")}${imp.liked ? ` und ${nOf(imp.liked, "Lieblingssong", "Lieblingssongs")}` : ""}`;
  if (s.ready) return (s.id === "lastfm" && !s.login ? `Nur der Benutzername ${s.account}, daher nur öffentliche Lieblingssongs` : s.mode === "profile" ? `Nur der Kanal ${s.account}, daher nur öffentliche Playlists`
    : s.id === "deezer" ? `Öffentliches Profil ${s.account}` : s.account || "Angemeldet") + (Array.isArray(pls) ? `, ${nOf(pls.length, "Playlist", "Playlists")}` : "");
  if (s.id === "tidal") return "Anmelden mit deinem TIDAL-Konto, etwa 1 Minute";
  if (s.needs === "connect" || s.login_ready) return "Eingerichtet. Es fehlt nur noch die Anmeldung";
  if (S) return `Braucht ${S.needs.replace(/ \(.*\)/, "")}, ${S.time}${IMPORT[s.id] ? ". Oder als Datei ohne Einrichtung" : ""}`;
  return s.id === "apple" ? "Mediathek aus der Musik-App speichern und hier laden, geht sofort" : "Datei bei Shazam anfordern, dauert einige Tage. Einfacher ist die Android-App von SH-Tunebridge";
}
const accCap = (s, write) => accBad(s) ? "Pausiert" : !s.ready ? "" : s.kind === "account" && !s.mode && write ? "Lesen und anlegen" : "Nur lesen";
function accMenu(s, write) {
  const id = s.id, n = svcShort(s.name), file = s.mode === "import", own = s.ready && !file, setup = SETUP[id];
  const cut = (label, title, text, path, opt, msg) => ({ label, icon: path.endsWith("/import") ? "trash" : "x", bad: true, run: async () => {
    if (!await ask({ title, text, confirm: label.startsWith("Import") ? "Löschen" : label, danger: true })) return;
    await api(path, opt); svcChanged(); refreshMeta(); toast(msg); route();
  } });
  const leave = "Bei deinem Dienst ändert sich nichts, und du kannst dich jederzeit wieder verbinden.";
  return [
    own && id === "youtube" && !s.mode && !write && { label: "Anlegen erlauben", hint: "Damit die App dort Playlists anlegen darf", icon: "key", run: () => Login.start(id, true) },
    s.ready && id === "lastfm" && !s.login && { label: "Mit Last.fm anmelden", icon: "key", run: () => connectService(id) },
    id === "lastfm" && !s.login && s.needs !== "key" && { label: s.ready ? "Benutzernamen ändern" : "Nur Benutzernamen angeben", icon: "pencil", run: () => askProfile(id) },
    s.mode === "profile" && { label: "Mit Google anmelden", icon: "key", run: () => connectService(id) },
    id === "youtube" && (s.mode === "profile" || !own) && { label: s.mode === "profile" ? "Kanal ändern" : "Nur Kanal-Link nutzen", icon: "globe", run: () => askProfile(id) },
    file && setup && { label: "Direkt verbinden", hint: "Dann bleibt alles von selbst aktuell", icon: "key", run: () => connectService(id) },
    IMPORT[id] && { label: s.import ? "Neuere Datei laden" : "Stattdessen Datei laden", icon: "upload", run: () => connectService(id, "import") },
    setup && (own || s.needs === "connect" || s.login_ready || accBad(s)) && { label: setup.profile ? "Profil ändern" : "Einrichtung ändern", icon: setup.profile ? "pencil" : "sliders", run: () => connectService(id, "connect") },
    "-",
    s.kind === "account" && (own && !s.mode || accBad(s)) && cut("Trennen", `${n} trennen?`, `Die gespeicherte Anmeldung wird von diesem PC gelöscht. Deine Einrichtung bleibt eingetragen. ${leave}`, `/api/platforms/${id}/logout`, { method: "POST" }, `${n} ist getrennt`),
    own && id === "lastfm" && cut(s.login ? "Abmelden" : "Trennen", `Bei Last.fm ${s.login ? "abmelden" : "trennen"}?`, `Dein Schlüssel bleibt eingetragen. ${leave}`, "/api/lastfm/logout", { method: "POST" }, s.login ? "Bei Last.fm abgemeldet" : "Last.fm ist getrennt"),
    own && (id === "deezer" || s.mode === "profile") && cut("Trennen", `${n} trennen?`, `Die App merkt sich dein öffentliches Profil dann nicht mehr. ${leave}`, `/api/services/${id}/profile`, { method: "POST", body: { value: "" } }, `${n} ist getrennt`),
    s.import && cut("Importierte Playlists löschen", "Importierte Playlists löschen?", `Sie werden nur aus SH-Tunebridge entfernt. Bei ${esc(n)} ändert sich nichts.`, `/api/services/${id}/import`, { method: "DELETE" }, "Import gelöscht"),
  ];
}
function askProfile(id) {
  const lf = id === "lastfm";
  modal({ title: lf ? "Dein Benutzername bei Last.fm" : "Dein YouTube-Kanal", confirm: "Prüfen und speichern", cancel: "Abbrechen",
    text: lf ? "Gelesen werden nur deine öffentlichen Lieblingssongs, ohne Anmeldung." : "Gelesen werden nur die öffentlichen Playlists des Kanals. Dafür brauchst du einen YouTube-Schlüssel, siehe „Eigene Schlüssel“ unten auf der Seite.",
    body: `<input class="input" id="pfIn" placeholder="${lf ? "Benutzername oder last.fm/user/…" : "https://www.youtube.com/@deinkanal"}" autocomplete="off" spellcheck="false" style="width:100%">`,
    onConfirm: async box => {
      try { await api(`/api/services/${id}/profile`, { method: "POST", body: { value: $("#pfIn", box).value } }); } catch (e) { toast(e.message, "err"); throw { silent: true }; }
      svcChanged(); toast(lf ? "Benutzername gespeichert" : "Kanal gespeichert"); route();
    } });
}

Views.services = async (main, _, params) => {
  const sid = params.get("svc"), pid = params.get("pl");
  if (params.has("einrichten")) return setupPage(main, params.get("einrichten"), params.get("weg"));
  if (params.has("anmelden")) return Login.page(main);
  if (params.has("einlesen")) return scanAllPage(main);
  if (sid && params.get("view")) return Views.svcPlaylist(main, sid, params.get("view"), params.get("name") || "");
  if (sid && pid) return Views.sortPreview(main, sid, pid, params.get("name") || "");
  if (sid) { history.replaceState(history.state, "", sid.startsWith("friend-") ? "#/share" : plsHref({ dienst: sid })); return route(); }
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><h1>Konten</h1></div>${skeletonRows(4)}</div>`;
  const list = await api("/api/services"), here = $(".page", main); SideSvc.load(list);
  const [plats] = await Promise.all([api("/api/platforms").catch(() => []), Connect.load().catch(() => null)]);
  if (!here?.isConnected) return;
  const can = id => !!plats.find(p => p.id === id)?.can_write, on = list.filter(s => s.ready || s.import || accBad(s)).sort((a, b) => accBad(b) - accBad(a)), off = list.filter(s => !on.includes(s));
  const row = s => `<div class="acr" title="${esc(s.note)}">${svi(s.id)}<div><b>${esc(svcShort(s.name))}</b><small class="${accBad(s) ? "bad" : ""}">${esc(accText(s))}</small></div><span class="cap">${accCap(s, can(s.id))}</span>
    ${accBad(s) ? `<button class="btn btn--primary" data-con="${s.id}">Neu anmelden</button>` : s.ready ? `<a class="btn" href="${plsHref({ dienst: s.id })}">Playlists ansehen</a>` : `<button class="btn" data-con="${s.id}">${s.kind === "file" ? "Datei laden" : s.needs === "connect" || s.login_ready ? "Anmelden" : "Verbinden"}</button>`}
    ${accMenu(s, can(s.id)).some(x => x && x !== "-") && !(s.kind === "file" && !s.import) ? `<button class="icon-btn" data-more="${s.id}" aria-label="Mehr zu ${esc(svcShort(s.name))}" aria-haspopup="menu" aria-expanded="false">${icon("chevron")}</button>` : "<span></span>"}</div>`;
  here.classList.remove("view-enter");
  here.innerHTML = `<div class="page-head"><div><h1>Konten</h1></div>${list.some(s => s.ready) ? `<div class="actions"><a class="btn btn--primary" href="#/services?einlesen=1">${icon("layers")}Alles einlesen</a></div>` : ""}</div>
    ${on.length ? `<div class="hd2"><h2>Verbunden</h2></div><div class="card accs">${on.map(row).join("")}</div>` : ""}
    ${off.length ? `<div class="hd2"><h2>Noch nicht verbunden</h2></div><div class="card accs">${off.map(row).join("")}</div>` : ""}
    <details class="sec sec--keys" id="keySec" ${params.has("schluessel") || Connect.busy.size ? "open" : ""}><summary><span><b>Eigene Schlüssel</b><small>Für Genres und weitere Erkennungsdienste. Alles freiwillig</small></span>${icon("chevron")}</summary>
      <p class="note">Beim Einrichten meldest du dich im Fenster des Anbieters selbst an. SH-Tunebridge liest danach nur den Schlüssel von der Seite ab, prüft ihn und speichert ihn auf diesem PC. Dein Passwort sieht die App nie.</p><div class="accs accs--flat" id="keyRows"></div></details>
    <p class="note">Gelesen werden nur Titel, Künstler und Album, nie Musik.</p>`;
  hydrateIcons(here); Connect.bind($("#keyRows", here));
  here.onclick = e => {
    const c = e.target.closest("[data-con]"), m = e.target.closest("[data-more]"), s = m && list.find(x => x.id === m.dataset.more);
    if (c) connectService(c.dataset.con); else if (m) CtxMenu.menu(m, accMenu(s, can(s.id)));
  };
  if (params.has("schluessel")) setTimeout(() => $("#keySec", here).scrollIntoView({ block: "start" }), 40);   // erst nach route(), das nach oben rollt
};

/* ---------- Alles einlesen: Lieblingssongs und Playlists aller Dienste auf einmal in die Sortier-Vorschau */
async function scanAllPage(main) {
  if (!SideSvc.loaded) await SideSvc.load();
  const svcs = SideSvc.list, pick = store.get("scanAll", { liked: true, own: true, followed: false, off: [] });
  const row = (id, name, hint, on, sid) => `<label class="r">${sid ? svi(sid, true) : ""}<span>${name}${hint ? `<small>${hint}</small>` : ""}</span><span class="switch"><input type="checkbox" data-sa="${id}" ${on ? "checked" : ""}><span class="track"></span></span></label>`;
  main.innerHTML = `<div class="page view-enter">${crumb("#/services", "Konten")}<div class="page-head"><div><h1>Alles einlesen und sortieren</h1>
      <p>Liest deine Musik aus allen gewählten Diensten auf einmal ein und führt doppelte Songs zusammen. Danach siehst du eine Vorschau. Gespeichert wird erst, wenn du dort Playlists anlegst.</p></div></div>
    ${svcs.length ? `<div class="scan"><div class="hd2"><h2>Aus welchen Diensten?</h2></div><div class="card opts">${svcs.map(s => row(`svc:${s.id}`, esc(svcShort(s.name)), esc(accText(s)), !pick.off.includes(s.id), s.id)).join("")}</div>
      <div class="hd2"><h2>Was?</h2></div><div class="card opts">${row("liked", "Lieblingssongs", "", pick.liked)}${row("own", "Eigene Playlists", "", pick.own)}${row("followed", "Gefolgte Playlists anderer", "Oft sehr groß", pick.followed)}</div>
      <button class="btn btn--primary" id="scGo">${icon("layers")}Einlesen starten</button>
      <p class="note">Bis zu 300 Playlists pro Dienst und 80.000 verschiedene Songs. Bittet ein Dienst um eine Pause, wartet die App und macht dann weiter, auch wenn du inzwischen woanders bist. Gelesen wird nur über die offiziellen Schnittstellen mit deinem eigenen Konto.</p></div>`
    : `<div class="empty">${icon("listen")}<h3>Noch kein Dienst verbunden</h3><p>Verbinde unter Konten zuerst einen Dienst oder lade eine Datei.</p><a class="btn btn--primary" href="#/services" style="margin-top:16px">Zu den Konten</a></div>`}</div>`;
  hydrateIcons(main);
  const go = $("#scGo", main); if (!go) return;
  const read = () => {
    const on = id => $(`[data-sa="${id}"]`, main).checked, kinds = ["liked", "own", "followed"].filter(on), sids = svcs.map(s => s.id).filter(id => on(`svc:${id}`));
    store.set("scanAll", { liked: on("liked"), own: on("own"), followed: on("followed"), off: svcs.map(s => s.id).filter(id => !sids.includes(id)) });
    go.disabled = !kinds.length || !sids.length;
    return `${sids.join(",")}|${kinds.join(",")}`;
  };
  main.firstChild.onchange = read; read();
  go.onclick = () => { location.hash = `#/services?svc=__all__&pl=${enc(read())}&name=${enc("Alle Dienste")}`; };
}

/* ---------- Playlist eines Dienstes oder von Freunden: ansehen, reinhören, sortieren lassen, übernehmen */
Views.svcPlaylist = async (main, sid, pid, name) => {
  if (!SideSvc.loaded) await SideSvc.load();
  const friend = sid.startsWith("friend-"), sname = svcShort(SideSvc.list.find(x => x.id === sid)?.name || SVC_NAME(sid)), back = friend ? ["#/share", "Freunde"] : [plsHref({ dienst: sid }), sname];
  main.innerHTML = `<div class="page">${crumb(...back)}<div class="plh"><div class="plh-art"><div class="mosaic skeleton"></div></div><div class="plh-t"><h1>${esc(name)}</h1><p>Lade Songs …</p></div></div><div class="tools"></div>${skeletonRows(6)}</div>`;
  hydrateIcons(main);
  let tracks;
  try { tracks = await svcTracks(sid, pid); }
  catch (e) { $(".plh-t p", main)?.remove(); $(".rows", main)?.remove(); $(".page", main).insertAdjacentHTML("beforeend", `<div class="notice">${icon("info")}<div>${esc(e.message)}</div></div>`); return hydrateIcons(main); }
  if (!location.hash.includes(`view=${encodeURIComponent(pid)}`)) return;
  main.innerHTML = `<div class="page view-enter">${plHead({ title: name, tracks, where: friend ? ` von ${esc(sname)}` : ` bei ${esc(sname)}`, back,
      tools: `<a class="btn btn--primary" href="#/services?svc=${sid}&pl=${enc(pid)}&name=${enc(name)}">${icon("layers")}Sortieren lassen</a>${PLAY_TOOLS("")}<span class="sep"></span>
        <button class="btn btn--ghost" id="plCopy" title="Songs in eine vorhandene oder neue Playlist auf diesem PC übernehmen">${icon("download")}In meine Playlists</button>
        <a class="btn btn--ghost" href="#/transfer?von=${sid}&pl=${enc(pid)}&name=${enc(name)}">${icon("transfer")}Übertragen</a><button class="btn btn--ghost" id="plReload">${icon("repeat")}Neu laden</button>` })}
    ${plFilter([["", "Reihenfolge"], ["title", "Titel"], ["artist", "Künstler"], ["album", "Album"], ["dur", "Länge"]])}
    <p class="note">${friend ? `Geteilt von ${esc(sname)}, Ende-zu-Ende verschlüsselt. Übermittelt werden nur Titel, Künstler und Album.` : `Gelesen über die offizielle Schnittstelle von ${esc(sname)}. Die Liste liegt nur im Arbeitsspeicher. Hörproben (30 Sekunden) kommen direkt vom Anbieter.`}</p></div>`;
  hydrateIcons(main);
  plList(main, tracks.map(t => ({ t, c3: `<span class="cell-muted">${esc(t.album || "")}</span>`, c4: t.duration_ms ? fmtTime(t.duration_ms / 1000) : "" })), { empty: "Diese Playlist ist leer." });
  $("#plCopy", main).onclick = async () => { await refreshMeta(); plMergeTo(sid, pid, name); };
  $("#plReload", main).onclick = async () => { await svcTracks(sid, pid, true).catch(e => toast(e.message, "err")); Views.svcPlaylist(main, sid, pid, name); };
};

/* ---------- Sortieren lassen: auswerten, Vorschläge in sechs Stufen ansehen und ändern, dann anlegen */
Views.sortPreview = async (main, sid, pid, name) => {
  if (!SideSvc.loaded) await SideSvc.load();
  const back = sid === "__all__" ? ["#/services?einlesen=1", "Alles einlesen"] : sid === "link" ? ["#/links", "Songliste"] : [svcPlHref(sid, { id: pid, name }), svcShort(SVC_NAME(sid))];
  main.innerHTML = `<div class="page view-enter">${crumb(...back)}<div class="page-head"><h1>${sid === "__all__" ? "Alles sortieren" : `„${esc(name || "Playlist")}“ sortieren`}</h1></div><div id="srtBody"></div></div>`;
  hydrateIcons(main);
  if (Sorter.job && Sorter.svc === sid && Sorter.pl === pid) sortPoll(); else sortAsk(sid, pid, name);
};

/* Schritt 1: was gleich passiert, dazu die KI-Prüfung */
async function sortAsk(sid, pid, name, err = "") {
  const box = $("#srtBody"), ai = await api("/api/ai").catch(() => null), ok = !!ai?.ready?.[0]; if (!box?.isConnected) return;
  const n = (SideSvc.pls[sid] || []).find?.(p => p.id === pid)?.count, own = sid === "__all__" || sid === "link";
  box.innerHTML = `${err ? `<div class="notice">${icon("info")}<div>${esc(err)}</div></div>` : ""}
    <p class="lead">SH-Tunebridge bestimmt für jeden Song Genre, Tempo, Tonart und Energie und schlägt daraus neue Playlists vor. ${own ? "Deine Listen bleiben, wie sie sind." : `Die Liste bei ${esc(svcShort(SVC_NAME(sid)))} bleibt, wie sie ist.`} Gespeichert wird erst, wenn du etwas anlegst.</p>
    <div class="scan"><div class="card opts"><label class="r"><span>Genres von der KI prüfen lassen<small>${ok ? `${esc(ai.providers.find(p => p.id === ai.provider)?.name || ai.provider)} bekommt nur Künstler, Titel und Tags und ändert ein Genre nur, wo sie sich sicher ist` : `Dafür ist noch keine KI eingerichtet. <a class="lk lk--on" href="#/settings?tab=ki">Einrichten</a>`}</small></span>
        <span class="switch ${ok ? "" : "off"}"><input type="checkbox" id="srtAi" ${ok && ai.review ? "checked" : ""} ${ok ? "" : "disabled"}><span class="track"></span></span></label></div>
      <button class="btn btn--primary" id="srtGo">${icon("layers")}${n ? `${nSongs(n)} auswerten` : "Songs auswerten"}</button>
      <p class="note">Beim ersten Mal fragt die App für jeden Song ein paar Quellen ab. Songs, die sie schon kennt, gehen schnell.</p></div>`;
  hydrateIcons(box);
  const go = $("#srtGo", box);
  go.onclick = async () => {
    go.disabled = true;
    try {
      const r = await api("/api/sort/start", { method: "POST", body: { service: sid, playlist: pid, name, ai_check: $("#srtAi", box).checked } });
      Object.assign(Sorter, { job: r.job, svc: sid, pl: pid, name, items: [], meta: {}, groups: [], sets: {}, making: false, dst: SideSvc.list.some(s => s.id === sid && s.writable && s.mode !== "import") ? sid : "local" });
      sortPoll();
    } catch (e) { toast(e.message, "err"); go.disabled = false; }
  };
}

/* Schritt 2: auswerten. Läuft weiter, wenn man die Seite verlässt */
async function sortPoll() {
  const jid = Sorter.job, box = $("#srtBody"); let P = null;
  while (Sorter.job === jid && box?.isConnected) {
    const j = await api(`/api/sort/${jid}`).catch(e => ({ state: "error", error: e.message === "Auftrag nicht gefunden" ? "Diese Auswertung liegt nicht mehr im Speicher. Bitte neu starten" : e.message }));
    if (Sorter.job !== jid || !box.isConnected) return;
    if (j.state === "done") { Sorter.items = j.items; Sorter.meta = j; return sortDraw(); }
    if (j.state === "error" || j.state === "cancelled") { Sorter.job = null; return sortAsk(Sorter.svc, Sorter.pl, Sorter.name, j.state === "error" ? j.error : ""); }
    if (!P) {
      box.innerHTML = `<div class="card panel scan"><div class="prog"><div><b></b><span class="muted num"></span><button class="btn btn--sm btn--ghost">Abbrechen</button></div><i><b></b></i></div><p class="note" id="srtNow"></p><p class="note">Du kannst inzwischen etwas anderes tun, die Auswertung läuft weiter.</p></div>`;
      P = { t: $(".prog b", box), n: $(".prog .num", box), bar: $(".prog > i b", box), now: $("#srtNow", box) };
      $(".prog .btn", box).onclick = () => api(`/api/sort/${jid}/cancel`, { method: "POST" }).catch(() => null);
    }
    const sc = j.scan, reading = sc && j.state === "loading", [i, n] = reading ? [sc.i, sc.n] : [j.done, j.total];
    P.t.textContent = reading ? "Lese deine Dienste ein …" : SORT_STATE[j.state] || j.state;
    P.n.textContent = n ? `${reading ? "Liste " : ""}${i.toLocaleString("de-DE")} von ${n.toLocaleString("de-DE")}` : "";
    P.bar.classList.toggle("run", !n || j.state === "ai"); P.bar.style.width = n ? `${i / n * 100}%` : "";
    P.now.textContent = [
      reading && `${[sc.dienst, sc.playlist].filter(Boolean).join(" › ")}. Bisher ${nOf(sc.songs, "verschiedener Song", "verschiedene Songs")}${sc.doppelt ? `, ${nOf(sc.doppelt, "doppelter", "doppelte")} zusammengeführt` : ""}.`,
      sc && !reading && scanText(sc), j.cut && `Sehr große Liste: Ausgewertet werden die ersten ${nSongs(n)}, ${nSongs(j.cut)} bleiben außen vor.`,
      (j.pausen || []).length && `Kurze Pause, weil ${j.pausen.map(p => `${p.label} (noch ${p.s} s)`).join(" und ")} darum bittet. Danach geht es von selbst weiter.`].filter(Boolean).join(" ");
    await sleep(1000);
  }
}
const scanText = sc => `Eingelesen: ${nOf(sc.lists, "Liste", "Listen")} mit ${nOf(sc.songs, "verschiedenen Song", "verschiedenen Songs")}${sc.doppelt ? `, ${nOf(sc.doppelt, "doppelter", "doppelte")} zusammengeführt` : ""}.${sc.gekappt ? " Die Obergrenze ist erreicht, nicht alles wurde eingelesen." : ""}`;

/* Schritt 3: die Vorschläge */
const sortKey = () => `${Sorter.level}-${Sorter.min}`;
const sortNoGenre = g => !g.nomusic && g.items.length > 0 && g.items.every(n => !Sorter.items[n].genre);
const sortStale = () => { Sorter.sets = { [sortKey()]: Sorter.groups }; };      // Genre geändert: die anderen Stufen neu rechnen
async function sortDraw() {
  const box = $("#srtBody"), k = sortKey(), it = Sorter.items, m = Sorter.meta;
  try { Sorter.sets[k] ||= (await api(`/api/sort/${Sorter.job}/groups`, { method: "POST", body: { level: Sorter.level, min_size: Sorter.min } })).map(g => ({ ...g, keep: !g.nomusic && !["Unsortiert", "Sonstiges"].includes(g.name) })); }
  catch (e) { return sortAsk(Sorter.svc, Sorter.pl, Sorter.name, e.message); }
  if (!box?.isConnected || k !== sortKey()) return;
  Sorter.groups = Sorter.sets[k];
  const cnt = f => it.reduce((a, t) => a + !!f(t), 0), dst = [["local", "auf diesem PC"], ...SideSvc.list.filter(s => s.writable && s.ready && s.mode !== "import").map(s => [s.id, `bei ${svcShort(s.name)}`])], skip = m.scan?.fehler || [];
  if (!dst.some(d => d[0] === Sorter.dst)) Sorter.dst = "local";
  box.innerHTML = `<div class="lv six" role="group" aria-label="Wie fein sortieren?">${SORT_LEVELS.map(([v, n, h]) => `<button type="button" data-lv="${v}" class="${v === Sorter.level ? "on" : ""}" aria-pressed="${v === Sorter.level}"><b>${n}</b><span>${esc(h)}</span></button>`).join("")}</div>
    ${m.ai_error ? `<div class="notice">${icon("info")}<div>Die KI-Prüfung hat nicht geklappt: ${esc(m.ai_error)}</div></div>` : ""}<div id="srtNote"></div>
    <div class="bar-row"><b id="srtN"></b><label class="muted">Mindestens <select class="select" id="srtMin">${[...new Set([1, 2, 3, 5, 8, Sorter.min])].sort((a, b) => a - b).map(v => `<option value="${v}" ${v === Sorter.min ? "selected" : ""}>${nSongs(v)}</option>`).join("")}</select> pro Playlist</label><span class="grow"></span>
      <button class="btn btn--sm btn--ghost" id="srtAll"></button><button class="btn btn--sm btn--ghost" id="srtRe">${icon("repeat")}Neu auswerten</button></div>
    <div id="srtList"></div>
    <div class="stk" id="srtFoot"><label>Anlegen <select class="select" id="srtDst">${dst.map(([v, n]) => `<option value="${v}" ${v === Sorter.dst ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label><label>Vorsatz <input class="input" id="srtPre" value="${esc(Sorter.pre)}" maxlength="40" placeholder="z. B. Sommer" aria-label="Vorsatz für alle Namen" spellcheck="false"></label><span class="grow"></span><button class="btn btn--primary" id="srtMake"></button></div>
    <p class="note">${[`Genre bei ${cnt(t => t.genre).toLocaleString("de-DE")} von ${nSongs(it.length)} gefunden, davon ${cnt(t => t.subgenre).toLocaleString("de-DE")} mit Untergenre. Tempo bei ${cnt(t => t.bpm).toLocaleString("de-DE")}.`,
      m.ai_fixes ? `Die KI hat ${nOf(m.ai_fixes, "Genre", "Genres")} geändert, sie tragen das Zeichen „KI“.` : m.ai_fixes === 0 ? "Die KI hatte nichts zu ändern." : "", m.scan ? scanText(m.scan) : "",
      m.nomusic ? `${nOf(m.nomusic, "Eintrag ist", "Einträge sind")} laut YouTube keine Musik (Shorts, Gaming, Dokus). ${m.nomusic === 1 ? "Er steht" : "Sie stehen"} ganz unten und ${m.nomusic === 1 ? "wird" : "werden"} nur angelegt, wenn du den Haken setzt.` : "",
      m.cut ? `Nur die ersten ${nSongs(it.length)} wurden sortiert, ${m.cut.toLocaleString("de-DE")} weitere passen nicht in einen Durchgang.` : ""].filter(Boolean).join(" ")}</p>
    ${skip.length ? `<details class="sec"><summary><span><b>${nOf(skip.length, "Liste", "Listen")} übersprungen</b></span>${icon("chevron")}</summary><div class="trb">${skip.slice(0, 50).map(f => `<div><b>${esc(f.dienst)}${f.playlist ? ` › ${esc(f.playlist)}` : ""}</b>${esc(f.grund)}</div>`).join("")}</div></details>` : ""}`;
  hydrateIcons(box); sortList();
  $("#srtMin", box).onchange = e => { Sorter.min = +e.target.value; store.set("sortMin", Sorter.min); sortDraw(); };
  $("#srtDst", box).onchange = e => { Sorter.dst = e.target.value; };
  $("#srtPre", box).oninput = e => { Sorter.pre = e.target.value; };
  $("#srtRe", box).onclick = () => sortAsk(Sorter.svc, Sorter.pl, Sorter.name);
  $("#srtAll", box).onclick = () => { const open = Sorter.groups.filter(g => !g.done), on = !open.every(g => g.keep); open.forEach(g => { g.keep = on; }); sortList(); };
  $("#srtMake", box).onclick = () => sortMake(Sorter.groups.filter(g => g.keep && !g.done));
  $(".lv", box).onclick = e => { const b = e.target.closest("[data-lv]"); if (b) { Sorter.level = +b.dataset.lv; store.set("sortLevel", Sorter.level); sortDraw(); } };
  const list = $("#srtList", box), gOf = e => { const el = e.target.closest("[data-g]"), gi = +el?.dataset.g; return [Sorter.groups[gi], gi, el]; };
  list.onchange = e => {
    const [g, , el] = gOf(e); if (!g) return;
    if (e.target.matches("[data-keep]")) { g.keep = e.target.checked; el.classList.toggle("no", !g.keep && !g.done); sortFoot(); }
    if (e.target.matches("[data-name]")) { g.name = e.target.value.trim() || g.name; e.target.value = g.name; }
  };
  list.onkeydown = e => { if (e.key === "Enter" && e.target.matches("[data-name]")) e.target.blur(); };
  list.onclick = async e => {
    const [g, gi, el] = gOf(e), b = e.target.closest("[data-a]"); if (!g || !b) return;
    if (b.dataset.a === "play") { Player.playList(g.items.map(n => withPreview(Sorter.items[n]))); toast(`„${g.name}“: ${nOf(g.items.length, "Hörprobe", "Hörproben nacheinander")}`); }
    if (b.dataset.a === "open") { g.open = !g.open; sortOpen(el, g, gi); }
    if (b.dataset.a === "one") sortMake([g]);
    if (b.dataset.a === "ai") sortAi(b);
    if (b.dataset.a === "more") sortMenu(b, +b.closest("[data-n]").dataset.n, gi);
  };
}
function sortList() {
  const box = $("#srtList"); if (!box) return;
  Sorter.groups = Sorter.sets[sortKey()] = Sorter.groups.filter(g => g.items.length);
  box.innerHTML = `<div class="sgr hdr" aria-hidden="true"><span></span><span></span><span>Name, zum Ändern anklicken</span><span>Songs</span><span class="bp">Tempo</span><span class="mt">Energie</span></div>${Sorter.groups.map(sortRow).join("")}`;
  hydrateIcons(box);
  Sorter.groups.forEach((g, gi) => { if (g.open) sortOpen($(`.sgr[data-g="${gi}"]`, box), g, gi); });
  sortFoot();
}
function sortRow(g, gi) {
  const it = Sorter.items, first = it[g.items[0]], covers = []; let lo = Infinity, hi = 0;
  for (const n of g.items) { const t = it[n]; if (t.bpm) { lo = Math.min(lo, t.bpm); hi = Math.max(hi, t.bpm); } if (t.cover && covers.length < 4 && !covers.includes(t.cover)) covers.push(t.cover); }
  const en = g.info?.energie, tempo = hi ? Math.round(lo) === Math.round(hi) ? `${Math.round(lo)} BPM` : `${Math.round(lo)}–${Math.round(hi)} BPM` : "";
  return `<div class="sgr ${g.open ? "open" : ""} ${g.keep || g.done ? "" : "no"}" data-g="${gi}"><input type="checkbox" data-keep ${g.keep ? "checked" : ""} aria-label="${esc(g.name)} anlegen">${mosaic({ covers, top: [[0, 0, first.genre, first.subgenre]] })}
    <input class="input" data-name value="${esc(g.name)}" maxlength="100" aria-label="Name der Playlist" spellcheck="false"><span class="num">${nSongs(g.items.length)}</span><span class="num bp">${tempo}</span>
    <span class="mt" ${en != null ? `title="Energie ${Math.round(en * 100)} %"` : ""}>${g.done ? `<em class="made">${icon("check")}Angelegt</em>` : en != null ? `<i><b style="width:${Math.round(en * 100)}%"></b></i>` : ""}</span>
    <button class="icon-btn" data-a="play" aria-label="${esc(g.name)} anhören" title="Hörproben anhören">${icon("play")}</button><button class="icon-btn" data-a="open" aria-expanded="${!!g.open}" aria-label="Songs von ${esc(g.name)} zeigen">${icon("chevron")}</button></div>`;
}
/* Aufgeklappt: die Songs, dazu was man nur mit dieser einen Playlist tun kann */
function sortOpen(row, g, gi) {
  row.classList.toggle("open", g.open); $('[data-a="open"]', row).setAttribute("aria-expanded", String(g.open));
  const old = row.nextElementSibling; if (old?.classList.contains("sgx")) old.remove();
  if (!g.open) return;
  const x = document.createElement("div"), none = sortNoGenre(g), min = g.info?.minuten; x.className = "sgx"; x.dataset.g = gi;
  x.innerHTML = `<div class="bar-row bar-row--sub"><button class="btn btn--sm" data-a="one">${g.done ? "Nochmal anlegen" : "Nur diese anlegen"}</button>${none ? `<button class="btn btn--sm" data-a="ai">${icon("sparkle")}Mit KI prüfen</button>` : ""}
    <span class="muted">${none ? "Zu diesen Songs wurde kein Genre gefunden. Legst du eins fest, merkt es sich die App." : g.nomusic ? "Laut YouTube ist das keine Musik." : min ? `Etwa ${durText(min * 60000)}` : ""}</span></div><div></div>`;
  hydrateIcons(x); row.after(x);
  portions(x.lastElementChild, g.items, sortLine, 60, 400);
}
const sortLine = n => {
  const t = Sorter.items[n], ki = t.ki ? `Die KI hat das Genre geändert. Vorher: ${t.ki.vorher.filter(Boolean).join(" / ") || "keins"}.${t.ki.grund ? ` ${t.ki.grund}` : ""}` : "";
  return `<div class="sgt" data-n="${n}"><div class="thumb-wrap">${thumbHtml(t)}<button class="thumb-play" ${playAttr(withPreview(t))} aria-label="Hörprobe">${icon("play")}</button></div>
    <div class="sl"><div class="cell-title">${esc(t.title)}${ki ? `<span class="you" title="${esc(ki)}">KI</span>` : ""}${t.own ? `<span class="you">von dir</span>` : ""}</div><div class="cell-sub">${esc(t.artist)}</div></div>
    <div class="sgt-g">${t.genre ? genreChip(t.genre, t.subgenre) : `<span class="muted" title="${esc(t.why || "")}">${esc(t.nomusic ? "Keine Musik" : t.why || "Ohne Genre")}</span>`}</div><span class="num bp">${t.bpm ? `${Math.round(t.bpm)} BPM` : ""}</span><span class="num ky">${esc(t.camelot || "")}</span>
    <button class="icon-btn" data-a="more" aria-label="Mehr zu ${esc(t.title)}" aria-haspopup="menu" aria-expanded="false">${icon("chevron")}</button></div>`;
};
function sortFoot() {
  const G = Sorter.groups, open = G.filter(g => !g.done), on = open.filter(g => g.keep), b = $("#srtMake"), all = $("#srtAll"); if (!b) return;
  $("#srtN").textContent = nOf(G.length, "Vorschlag", "Vorschläge");
  all.textContent = open.length && open.every(g => g.keep) ? "Alle abwählen" : "Alle auswählen"; all.disabled = !open.length;
  b.innerHTML = `${icon("plus")}${on.length ? `${nOf(on.length, "Playlist", "Playlists")} mit ${nSongs(on.reduce((a, g) => a + g.items.length, 0))} anlegen` : open.length ? "Nichts ausgewählt" : "Alles angelegt"}`; b.disabled = !on.length || Sorter.making;
}
/* Häufigstes Genre einer Gruppe (ohne Song „skip“), nur wenn eindeutig (mindestens 60 %) */
function sortDominant(g, skip = -1) {
  const c = new Map(), gc = new Map(), top = m => [...m].sort((a, b) => b[1] - a[1])[0]; let n = 0;
  for (const i of g.items) { const t = Sorter.items[i]; if (i === skip || !t.genre) continue; n++; const k = `${t.genre}|${t.subgenre || ""}`; c.set(k, (c.get(k) || 0) + 1); gc.set(t.genre, (gc.get(t.genre) || 0) + 1); }
  const [a, b] = [top(c), top(gc)];
  if (a && a[1] / n >= .6) { const [genre, sub] = a[0].split("|"); return { genre, subgenre: sub || null }; }
  return b && b[1] / n >= .6 ? { genre: b[0], subgenre: null } : null;
}
function sortPut(n, to) { Sorter.groups.forEach(g => { if (g !== to) g.items = g.items.filter(x => x !== n); }); if (!to.items.includes(n)) to.items.push(n); }
/* Song mit neuem Genre in die passende Gruppe legen, sonst eine neue mit dem Genre-Namen. Bei Mixes und Stimmung bleibt er, wo er ist */
function sortPlace(n) {
  const t = Sorter.items[n], from = Sorter.groups.find(g => g.items.includes(n)); if (Sorter.level <= 3) return from.name;
  let to = Sorter.groups.find(g => { const d = !g.nomusic && sortDominant(g, n); return d && d.genre === t.genre && (!t.subgenre || !d.subgenre || d.subgenre === t.subgenre); });
  if (!to) Sorter.groups.push(to = { name: Sorter.level === 6 && t.subgenre ? `${t.genre} – ${t.subgenre}` : t.genre, items: [], info: {}, keep: true });
  sortPut(n, to); return to.name;
}
const sortLearn = async (n, genre, subgenre) => { Sorter.items[n] = await api(`/api/sort/${Sorter.job}/genre`, { method: "POST", body: { i: n, genre, subgenre, learn: true } }); };
function sortMenu(btn, n, gi) {
  const t = Sorter.items[n], G = Sorter.groups;
  const move = to => {
    sortPut(n, to); const d = sortDominant(to, n); sortList();
    const same = !d || (d.genre === t.genre && (!d.subgenre || d.subgenre === t.subgenre)), what = d?.subgenre || d?.genre;
    if (same) return toast(`Verschoben nach „${to.name}“`);
    toastDo(`Verschoben nach „${to.name}“`, `Als ${what} merken`, async () => { await sortLearn(n, d.genre, d.subgenre); sortStale(); sortList(); toast(`Gemerkt. „${t.title}“ gilt jetzt überall als ${what}`); });
  };
  CtxMenu.menu(btn, [
    { label: "Anhören", icon: "play", run: () => Player.playList([withPreview(t)]) },
    { label: t.genre ? "Genre ändern" : "Genre selbst festlegen", icon: "pencil", run: () => GenreDB.pick(t.genre, t.subgenre, `${esc(t.artist)} – ${esc(t.title)}`, async (g, sg) => {
      await sortLearn(n, g, sg); const name = sortPlace(n); sortStale(); sortList(); toast(`Gemerkt: ${sg || g}. Der Song liegt in „${name}“`);
    }) },
    "-",
    G.length > 1 && { label: "In einen anderen Vorschlag legen", icon: "stack", run: () => findMenu(btn, { label: "Verschieben nach", placeholder: "Vorschlag suchen", list: q => G.filter((g, i) => i !== gi && g.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8).map(g => ({ label: g.name, key: g.items.length, icon: "stack", run: () => move(g) })) }) },
    { label: "Neue Playlist mit diesem Song", icon: "plus", run: () => {
      const g = { name: "Neue Playlist", items: [], info: {}, keep: true, open: true }; G.splice(gi + 1, 0, g); sortPut(n, g); sortList();
      const i = $(`.sgr[data-g="${Sorter.groups.indexOf(g)}"] [data-name]`); i?.focus(); i?.select();
    } },
  ]);
}
/* Songs ohne Genre an die KI geben; was sie sicher kennt, wandert in die passende Gruppe. Eigene Änderungen bleiben */
async function sortAi(btn) {
  const jid = Sorter.job, note = $("#srtNote"); btn.disabled = true;
  try {
    const r = await api(`/api/sort/${jid}/ai-unsorted`, { method: "POST" });
    note.innerHTML = `<div class="card panel"><div class="prog"><div><b>Die KI prüft ${nSongs(r.songs)} ohne Genre …</b></div><i><b class="run"></b></i></div><p class="note">Eingeordnet wird nur, was sie wirklich kennt. Deine Änderungen bleiben.</p></div>`;
    for (;;) {
      await sleep(1500); if (Sorter.job !== jid) return;
      const j = await api(`/api/sort/${jid}`); if (j.state !== "done") continue;
      if (j.ai_error) throw new Error(`Die KI-Prüfung hat nicht geklappt: ${j.ai_error}`);
      const hit = j.ai_new || []; hit.forEach(n => { Sorter.items[n] = j.items[n]; sortPlace(n); });
      if (hit.length) { sortStale(); sortList(); }
      if (note.isConnected) note.innerHTML = "";
      return toast(hit.length ? `Die KI hat ${nSongs(hit.length)} eingeordnet, mit „KI“ markiert` : "Die KI kannte keinen dieser Songs sicher genug");
    }
  } catch (e) { note.innerHTML = ""; btn.disabled = false; toast(e.message, "err"); }
}

/* Schritt 4: anlegen, eine Playlist nach der anderen. Bricht es ab, bleibt der Rest ausgewählt */
async function sortMake(groups) {
  if (!groups.length || Sorter.making) return;
  const dst = Sorter.dst, local = dst === "local", at = svcShort(SVC_NAME(dst)), pre = Sorter.pre.trim(), one = groups.length === 1 ? groups[0] : null, songs = groups.reduce((a, g) => a + g.items.length, 0);
  if (!await ask({ title: `${one ? `„${esc(pre ? `${pre} ${one.name}` : one.name)}“` : nOf(groups.length, "Playlist", "Playlists")} ${local ? "auf diesem PC" : `bei ${at}`} anlegen?`, confirm: "Anlegen",
    text: `Zusammen ${nSongs(songs)}. Die ursprüngliche Liste bleibt, wie sie ist.${local ? " Gibt es den Namen schon, kommen die Songs dazu, doppelte werden übersprungen." : ` Songs, die es bei ${esc(at)} nicht gibt, werden übersprungen.`}${one?.done && !local ? " Du hast sie schon einmal angelegt, es entsteht also eine zweite." : ""}` })) return;
  const jid = Sorter.job, note = $("#srtNote"), made = []; let miss = 0, none = 0, err = "", stop = false;
  Sorter.making = true; sortFoot();
  note.innerHTML = `<div class="card panel"><div class="prog"><div><b>Lege Playlists an …</b><span class="muted num"></span><button class="btn btn--sm btn--ghost">Anhalten</button></div><i><b></b></i></div></div>`;
  $(".btn", note).onclick = e => { stop = true; e.target.disabled = true; };
  if (!one) note.scrollIntoView({ block: "nearest" });
  for (const [i, g] of groups.entries()) {
    if (stop || Sorter.job !== jid) break;
    if (note.isConnected) { $(".num", note).textContent = `${i + 1} von ${groups.length}: ${g.name}`; $(".prog > i b", note).style.width = `${i / groups.length * 100}%`; }
    try {
      const r = await api(`/api/sort/${jid}/apply`, { method: "POST", body: { plan: [{ name: g.name, items: g.items }], target: dst, prefix: pre ? `${pre} ` : "" } });
      miss += r.missing || 0; g.keep = false;
      if (r.playlists[0]) { g.done = dst; made.push(r.playlists[0]); } else none++;
    } catch (e) { err = `Bei „${g.name}“ ging es nicht weiter: ${e.message}`; break; }
  }
  Sorter.making = false; delete SideSvc.pls[dst]; refreshMeta();
  if (!note.isConnected) return toast(err || `${nOf(made.length, "Playlist", "Playlists")} angelegt`, err ? "err" : "ok");
  sortList();
  const rest = [miss && `${nOf(miss, "Song war", "Songs waren")} bei ${at} nicht zu finden`, none && `${nOf(none, "Playlist", "Playlists")} ganz ohne Treffer, daher nicht angelegt`, (stop || err) && made.length < groups.length && "Der Rest ist noch ausgewählt"].filter(Boolean).join(". ");
  if (one && made.length && !rest) { note.innerHTML = ""; return toast(`„${made[0].name}“ angelegt`); }
  const links = made.filter(p => p.url).slice(0, 60);
  note.innerHTML = `<div class="card panel"><div class="done ${made.length ? "" : "bad"}">${icon(made.length ? "check" : "info")}<div><b>${made.length ? `${nOf(made.length, "Playlist", "Playlists")} ${local ? "auf diesem PC" : `bei ${esc(at)}`} angelegt` : "Nichts angelegt"}</b><small>${esc([err, rest].filter(Boolean).join(". "))}</small></div>
    ${made.length ? `<a class="btn" href="${local ? "#/playlists" : plsHref({ dienst: dst })}">Playlists ansehen</a>` : ""}</div>${links.length ? `<p class="note">Bei ${esc(at)} öffnen: ${links.map(p => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a>`).join(", ")}</p>` : ""}</div>`;
  hydrateIcons(note);
}

/* ================================================================= „Wo ist was?“ – alter Aufbau (bis v0.14) und neuer Ort */
const MOVED = [["Erkennen", "listen", "Seltene Schalter hinter „Mehr Optionen“"], ["Verlauf", "history", "Dazu „Nicht erkannt“ aus den Einstellungen"], ["Statistik", "stats", ""],
  ["Playlists", "playlists", "Nach Genre gruppiert"], ["Dienste", "services", "Dazu die Schlüssel aus den Einstellungen"], ["Dienst-Playlists", "playlists", "Umschalter „Auf diesem PC, TIDAL, SoundCloud …“ über den Playlists"],
  ["Playlist sortieren", "playlists", "Knopf in jeder Dienst-Playlist, nach einem Link oder über „Alles einlesen“"], ["Neu für dich", "inbox", ""], ["Link einfügen", "links", "Dazu alle Datei-Importe"],
  ["Entdecken", "discover", "„Ähnlich zu einem Song“ ist ein eigener Punkt"], ["Mix erstellen", "mix", "Seltene Schalter hinter „Feineinstellungen“"], ["Teilen", "share", "Auch direkt aus jeder Playlist"],
  ["Verzeichnis", "directory", ""], ["Genre-Datenbank", "genredb", "Heißt jetzt „Genres prüfen“"], ["Set-Planer", "playlists", "Knopf in der Playlist"], ["Doppelte Songs", "dupes", ""],
  ["Aufteilen", "playlists", "Knopf in der Playlist"], ["Übertragen", "transfer", "Auch direkt aus jeder Playlist"], ["Einstellungen", "settings", "15 Seiten wurden 6"]];
Views.wo = async (main) => {
  main.innerHTML = `<div class="page view-enter"><div class="page-head"><div><h1>Wo ist was?</h1><p>Links der Name im alten Aufbau, daneben der neue Ort. Die Suche oben links findet auch die alten Namen.</p></div></div>
    <table class="map"><thead><tr><th>Früher</th><th>Jetzt</th><th>Was anders ist</th></tr></thead><tbody>${MOVED.map(([o, v, n]) => { const A = AREAS.find(a => a.pages.some(p => p[0] === v));
      return `<tr><td>${o}</td><td><a href="#/${v}">${A ? `${A.name} › ${PAGE_NAME[v]}` : "Einstellungen"}</a></td><td>${n}</td></tr>`; }).join("")}</tbody></table></div>`;
};

/* ================================================================= Router */
async function route() {
  const main = $("#main");
  const [path, qs] = (location.hash.slice(1) || "/listen").split("?");
  const params = new URLSearchParams(qs || "");
  const parts = path.split("/").filter(Boolean);
  closeDrawer();
  CtxMenu.close();
  GSearch.close();
  markNav();
  if (parts[0] && parts[0] !== "listen") Meter.stop();
  DiscordUI.view(parts[0] === "services" && params.get("pl") ? "sort" : parts[0] || "listen");
  try {
    if (parts[0] === "playlists" && parts[1]) await Views.playlist(main, decodeURIComponent(parts.slice(1).join("/")), params);
    else await (Views[parts[0]] || Views.listen)(main, null, params);
  } catch (e) {
    main.innerHTML = `<div class="page"><div class="empty">${icon("info")}<h3>Da ist etwas schiefgelaufen</h3><p>${esc(e.message)}</p></div></div>`;
  }
  main.scrollTop = 0;
  Player.sync();
}

/* ================================================================= Globale Suche (Seitenleiste, Strg+K) */
/* [Adresse, Name, Symbol, Bereich, Suchwörter] – auch die Namen des alten Aufbaus führen ans Ziel */
const SEARCH_PAGES = [
  ["#/listen", "Jetzt erkennen", "wave", "Erkennen", "song erkennen shazam mikrofon aufnehmen hören dauer-modus durchgehend"],
  ["#/history", "Verlauf", "clock", "Erkennen", "erkennungsverlauf erkannte songs"],
  ["#/history?zeigen=fehlt", "Nicht erkannt", "search", "Erkennen › Verlauf", "unerkannt fehlende songs ohne treffer genre unbekannt senden"],
  ["#/tracklists", "Mix-Tracklists", "disc", "Erkennen", "dj mix tracklist zeitstempel cue"],
  ["#/playlists", "Playlists", "stack", "Meine Musik", "bibliothek sammlungen dienst-playlists spotify tidal soundcloud"],
  ["#/inbox", "Neu für dich", "inbox", "Meine Musik", "automatischer abgleich neue songs likes einsortieren filter"],
  ["#/dupes", "Doppelte Songs", "dupe", "Meine Musik", "duplikate doppelt aufräumen"],
  ["#/genredb", "Genres prüfen", "tag", "Meine Musik", "genre-datenbank genre festlegen einordnungen gemeinschaft"],
  ["#/stats", "Statistik", "chart", "Meine Musik", "auswertung jahr top künstler genres"],
  ["#/playlists?karte=set", "Set planen", "disc", "Meine Musik › Playlist", "set-planer dj set reihenfolge mix energie"],
  ["#/playlists?karte=aufteilen", "Playlist aufteilen", "split", "Meine Musik › Playlist", "aufteilen nach genre splitten"],
  ["#/playlists?karte=uebertragen", "Playlist übertragen", "transfer", "Meine Musik › Playlist", "zu einem dienst übertragen spotify tidal youtube soundcloud anlegen"],
  ["#/playlists?karte=teilen", "Playlist teilen", "share", "Meine Musik › Playlist", "teilen freunde öffentlich veröffentlichen"],
  ["#/discover", "Stöbern", "compass", "Entdecken", "browsen suchen katalog künstler album charts genre neue musik finden bpm tonart"],
  ["#/similar", "Ähnliche Songs", "sparkle", "Entdecken", "ähnlich zu einem song passt dazu mixbar"],
  ["#/mix", "Mix erstellen", "shuffle", "Entdecken", "neue playlist künstler genre subgenre ähnliche künstler mix generieren tempo bpm tonart camelot energie passend"],
  ["#/services", "Konten", "grid", "Dienste", "spotify tidal youtube soundcloud deezer last.fm verbinden login anmelden youtube-login soundcloud-login oauth schlüssel alles einlesen"],
  ["#/links", "Link oder Datei", "external", "Dienste", "url link einfügen öffnen playlist importieren datei csv m3u zip datenexport shazam"],
  ["#/transfer", "Übertragen", "transfer", "Dienste", "playlist übertragen kopieren zwischen diensten"],
  ["#/share", "Freunde", "share", "Teilen", "playlists teilen freunde schlüssel verschlüsselt"],
  ["#/directory", "Verzeichnis", "globe", "Teilen", "öffentliche playlists melden stöbern"],
  ["#/directory?neu=1", "Playlist veröffentlichen", "globe", "Teilen › Verzeichnis", "öffentlich pseudonym"],
  ["#/directory?meine=1", "Meine Veröffentlichungen", "globe", "Teilen › Verzeichnis", "öffentlich löschen aktualisieren status"],
  ["#/settings", "Einstellungen", "sliders", "", "optionen konfiguration"],
  ["#/wo", "Wo ist was?", "compass", "", "alter neuer aufbau umzug hilfe finden"],
];
// [Reiter, Bezeichnung, Suchwörter] – Treffer öffnen den Reiter und heben die Stelle hervor
const SETTINGS_INDEX = [
  ["version", "Version und Updates", "update aktualisieren version neu changelog jetzt prüfen"],
  ["rechner", "Dieser PC", "rechner version pfad daten ordner konfiguration lizenz"],
  ["rechner", "Alter und neuer Aufbau", "wo ist was früher umzug"],
  ["darstellung", "Darstellung", "aussehen theme farbe"],
  ["darstellung", "Modus", "hell dunkel system theme nacht"],
  ["darstellung", "Akzentfarbe", "farbe akzent"],
  ["darstellung", "Farbschema", "palette graphit nacht farben"],
  ["darstellung", "Hintergrundbild", "bild wallpaper foto"],
  ["darstellung", "Größe", "schrift zoom skalierung größe"],
  ["darstellung", "Ecken", "rundung radius"],
  ["darstellung", "Abstände", "kompakt dichte luftig"],
  ["darstellung", "Animationen", "bewegung animation reduziert"],
  ["darstellung", "Seitenleiste", "sidebar leiste einklappen symbole"],
  ["darstellung", "Schwebe-Icon", "bubble overlay schwebe icon vordergrund"],
  ["darstellung", "Symbol in der Statusleiste", "tray statusleiste symbol uhr"],
  ["schluessel", "Alle Schlüssel", "api key login konto last.fm anmelden"],
  ["schluessel", "Musikdienste", "spotify client id youtube api key schlüssel oauth youtube-login soundcloud-login"],
  ["discord", "Discord-Status", "discord rich presence status freunde"],
  ["discord", "Application ID", "discord application id"],
  ["handy", "Handy koppeln", "handy android smartphone app koppeln qr abgleich wlan"],
  ["handy", "Abgleich im Netz erlauben", "handy netz wlan port"],
  ["ki", "KI-Anbieter", "ki claude openai gemini codex ollama lm studio llama api-keys schlüssel abstimmung"],
  ["ki", "Beim Sortieren mitprüfen", "ki sortieren prüfen"],
  ["llm", "KI auf diesem PC", "lokales llm llama.cpp modell server gemma grafikkarte"],
  ["genres", "Genre-Quellen", "genre quellen last.fm musicbrainz deezer apple soundcloud"],
  ["gelernt", "Gelernte Genres", "genres lernen tags beobachtung neu einordnen nachschlagen unsicher"],
  ["anzeige", "Anzeige im Kreis", "visualisierung spektrum pegel kreis"],
  ["erkenner", "Shazam", "shazam erkennung"],
  ["erkenner", "AudD", "weitere erkennungsdienste zweite erkennung schlüssel"],
  ["erkenner", "ACRCloud", "weitere erkennungsdienste dritte erkennung schlüssel"],
  ["sicherung", "Sicherung", "backup sichern wiederherstellen export import datenbank"],
  ["sicherung", "Automatisch sichern", "backup täglich wöchentlich"],
  ["sicherung", "Sicherungsordner", "backup ordner platte"],
  ["gemeinschaft", "Gemeinschafts-Genre-Datenbank", "gemeinschaft community genres beitragen"],
  ["gemeinschaft", "Genres meiner Bibliothek beitragen", "bibliothek beitragen genres"],
  ["gemeinschaft", "Abgleich", "manuell automatisch abgleichen sync"],
  ["datenschutz", "Einwilligungen", "datenschutz einwilligung senden server dsgvo privatsphäre"],
  ["datenschutz", "Was geht wohin?", "datenfluss dienste übersicht dsgvo"],
  ["datenschutz", "Beim Entwickler gespeichert", "gesendete daten löschen auskunft kennung"],
  ["datenschutz", "Ton vom PC", "audio senden audd acrcloud aufnahme"],
  ["datenschutz", "Offizielle Player", "player eingebettet youtube spotify laden"],
  ["datenschutz", "Ersatz-Hörprobe", "youtube spotify hörprobe fehlt"],
  ["datenschutz", "Öffentliches Playlist-Verzeichnis nutzen", "verzeichnis öffentlich einwilligung"],
  ["datenschutz", "Playlists teilen", "teilen einwilligung verschlüsselt"],
  ["datenschutz", "Handy-Abgleich übers Internet", "unterwegs handy internet abgleich relais einwilligung"],
  ["datenschutz", "Erkennungsverlauf", "verlauf löschen"],
  ["traffic", "Datenverbrauch", "traffic daten mb internet verbrauch"],
  ["speicher", "Zwischenspeicher", "cache speicher leeren song-speicher fingerabdrücke"],
  ["debug", "Debug-Protokoll", "debug log fehler protokoll"],
  ["debug", "Bericht für den Entwickler", "fehlerbericht bericht senden"],
];
const _norm = s => String(s || "").toLocaleLowerCase("de").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
/* Suchwörter ohne Satzzeichen und „und“: „Speicher & Cache“ findet dasselbe wie „speicher cache“ */
const _words = s => _norm(s).split(/[\s&()/,„“"·›]+/).filter(w => w && w !== "und");
/* Ganze Wörter zählen mehr als Wortteile („teilen“ steckt auch in „aufteilen“), der Name des Bereichs am meisten */
function _match(words, label, extra = "", area = "") {
  const l = _norm(label), all = `${l} ${_norm(extra)} ${_norm(area)}`, whole = _words(label);
  if (!words.length || !words.every(w => all.includes(w))) return 0;
  return (l.startsWith(words[0]) ? 3 : 0) + words.filter(w => l.includes(w)).length + words.filter(w => whole.includes(w)).length * 2 + (words.join(" ") === _words(area).join(" ") ? 4 : 0) + 1;
}
const GSearch = {
  sel: 0, items: [], timer: null, seq: 0, scope: "",
  open(q = "", scope = "") {
    CtxMenu.close();                                   // per Strg+K bliebe ein offenes Menü sonst darüber stehen
    this.scope = scope;
    let el = $("#gs");
    if (!el) {
      document.body.insertAdjacentHTML("beforeend", `<div class="gs" id="gs" role="dialog" aria-label="Suche"><div class="gs-box">
        <div class="gs-in">${icon("search")}<input id="gsQ" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div>
        <div class="gs-res" id="gsRes"></div></div></div>`);
      el = $("#gs"); hydrateIcons(el);
      el.onclick = e => { if (e.target === el) this.close(); };
      $("#gsQ").oninput = () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), 160); };
      $("#gsQ").onkeydown = e => {
        if (e.key === "Escape") { e.preventDefault(); this.close(); }
        else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); this.move(e.key === "ArrowDown" ? 1 : -1); }
        else if (e.key === "Enter") { e.preventDefault(); this.go(this.sel); }
      };
    }
    $("#gsQ").placeholder = scope === "settings" ? "In den Einstellungen suchen …" : "Suchen: Seiten, Einstellungen, Playlists, Songs, Verlauf …";
    $("#gsQ").value = q; el.classList.add("open"); $("#gsQ").focus(); this.run();
  },
  close() { $("#gs")?.classList.remove("open"); },
  local(q) {
    const words = _words(q), out = [];
    const add = (group, list, max = 8) => { const l = list.filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, max); if (l.length) out.push([group, l]); };
    if (this.scope !== "settings") add("Seiten & Funktionen", SEARCH_PAGES.map(([h, l, ic, area, kw]) => ({ s: words.length ? _match(words, l, kw, area) : 1, ic, title: l, sub: area, href: h })), words.length ? 8 : 30);
    add("Einstellungen", [...SETTING_TABS.map(([id, l, ic]) => ({ s: !words.length ? (this.scope === "settings" ? 1 : 0) : _match(words, l) ? _match(words, l) + 1 : 0, ic, title: l, sub: `Einstellungen › ${SETTING_PAGES.find(p => p[0] === settingsPage(id))[1]}`, href: `#/settings?tab=${id}` })),
      ...SETTINGS_INDEX.map(([tab, l, kw]) => ({ s: words.length ? _match(words, l, kw) : 0, ic: "sliders", title: l,
        sub: `Einstellungen › ${SETTING_PAGES.find(p => p[0] === settingsPage(tab))[1]}`, href: `#/settings?tab=${tab}&find=${enc(l)}` }))]
      .filter((x, i, a) => a.findIndex(y => y.href === x.href) === i), this.scope === "settings" ? 30 : 8);
    if (this.scope !== "settings" && words.length) {
      add("Deine Playlists", (S.playlists || []).filter(p => p.origin === "lokal").map(p => ({ s: _match(words, p.name), ic: "stack", title: p.name, sub: `${p.count} Songs`, href: `#/playlists/${enc(p.name)}` })));
      const svc = [];
      for (const s of SideSvc.list) for (const p of (Array.isArray(SideSvc.pls[s.id]) ? SideSvc.pls[s.id] : []))
        svc.push({ s: _match(words, p.name), ic: "grid", title: p.name, sub: `${s.name}${p.count != null ? ` · ${p.count} Songs` : ""}`, href: svcPlHref(s.id, p) });
      add("Playlists deiner Dienste", svc);
    }
    return out;
  },
  async run() {
    const q = $("#gsQ").value.trim(), my = ++this.seq;
    let groups = this.local(q);
    this.render(groups, q.length >= 2 && this.scope !== "settings");
    if (q.length < 2 || this.scope === "settings") return;
    let r; try { r = await api(`/api/search?q=${encodeURIComponent(q)}`); } catch { r = { songs: [], history: [] }; }
    if (my !== this.seq) return;
    const fmt = t => (t.artists || []).join(", ");
    if (r.songs.length) groups.push(["Songs in deinen Playlists", r.songs.map(t => ({ ic: "disc", title: t.title, sub: `${fmt(t)} · in ${t.playlists.slice(0, 3).join(", ")}${t.playlists.length > 3 ? " …" : ""}`,
      cover: t.cover, play: t.preview_url ? t : null, act: () => openDrawer(() => api("/api/track", { method: "POST", body: { key: t.key } })) }))]);
    if (r.history.length) groups.push(["Erkennungsverlauf", r.history.map(h => ({ ic: "clock", title: h.title, sub: `${fmt(h)} · ${new Date(h.ts * 1000).toLocaleDateString("de-DE")}`,
      cover: h.cover, act: () => openDrawer(() => api(`/api/recognition/${h.id}`)) }))]);
    this.render(groups, false);
  },
  render(groups, loading) {
    this.items = groups.flatMap(g => g[1]); this.sel = 0;
    let n = 0;
    $("#gsRes").innerHTML = groups.length ? groups.map(([g, l]) => `<div class="gs-group">${esc(g)}</div>${l.map(x => { const i = n++;
      return `<div class="gs-item" data-i="${i}" role="option">${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy">` : `<span class="gs-ic">${icon(x.ic)}</span>`}
        <div class="gs-txt"><b>${esc(x.title)}</b>${x.sub ? `<span>${esc(x.sub)}</span>` : ""}</div>
        ${x.play ? `<button class="icon-btn" ${playAttr(x.play)} title="Reinhören">${icon("play")}</button>` : ""}</div>`; }).join("")}`).join("")
      + (loading ? `<div class="gs-more">Suche Songs …</div>` : "")
      : `<div class="gs-empty">${loading ? "Suche …" : "Nichts gefunden."}</div>`;
    hydrateIcons($("#gsRes")); this.move(0);
    $$(".gs-item", $("#gsRes")).forEach(el => {
      el.onclick = e => { if (!e.target.closest("[data-play]")) this.go(+el.dataset.i); };
      el.onmousemove = () => { if (this.sel !== +el.dataset.i) { this.sel = +el.dataset.i; this.move(0); } };
    });
  },
  move(d) {
    if (!this.items.length) return;
    this.sel = (this.sel + d + this.items.length) % this.items.length;
    $$(".gs-item", $("#gsRes")).forEach(el => el.classList.toggle("on", +el.dataset.i === this.sel));
    $(`.gs-item[data-i="${this.sel}"]`, $("#gsRes"))?.scrollIntoView({ block: "nearest" });
  },
  go(i) {
    const x = this.items[i]; if (!x) return;
    this.close();
    if (x.act) return x.act();
    if (location.hash === x.href) route(); else location.hash = x.href;
  },
};
$("#gsOpen")?.addEventListener("click", () => GSearch.open());
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); GSearch.open(); }
});
/* Einstellungen: Stelle aus der Suche hervorheben (?find=…) – wartet, bis nachgeladene Bereiche da sind */
function settingsFind(label) {
  const want = _norm(label);
  let tries = 0;
  const look = () => {
    const root = $("#setMain"); if (!root) return;
    const els = $$(".r > span, .section-title, .pv-r span, summary b, .set-sec-t b, .btn", root);
    const hit = els.find(el => _norm(el.firstChild?.textContent).trim().startsWith(want)) || els.find(el => _norm(el.textContent).includes(want));
    if (!hit) { if (++tries < 12) setTimeout(look, 250); return; }
    const d = hit.closest("details"); if (d) d.open = true;
    const box = hit.closest(".r, .pv-r, .set-sec-h, summary") || hit;
    box.scrollIntoView({ block: "center", behavior: "smooth" });
    box.classList.remove("find-flash"); void box.offsetWidth; box.classList.add("find-flash");
  };
  setTimeout(look, 150);
}

/* ================================================================= Tastatur */
document.addEventListener("keydown", e => {
  if (e.target.closest("input, textarea, select, [contenteditable=true]")) return;
  if (e.key === "Escape") { if (!$("#modal").dataset.sticky) $("#modal").classList.remove("open"); return closeDrawer(); }
  if (e.code === "Space") {
    e.preventDefault();
    // Datenschutz: Leertaste startet KEINE Erkennung (nur der Klick auf den Kreis), sie steuert nur die Hörprobe
    if (!e.target.closest("button, a")) Player.toggle();
  }
  const nav = { ...Object.fromEntries(AREAS.map((a, i) => [String(i + 1), a.pages[0][0]])), ",": "settings" };
  if ((e.ctrlKey || e.metaKey) && nav[e.key]) { e.preventDefault(); location.hash = "#/" + nav[e.key]; }
});

/* ================================================================= Start */
hydrateIcons();
api("/api/companion").then(c => { if (c?.viz && c.viz !== Meter.viz) { Meter.viz = c.viz; store.set("viz", c.viz); } }).catch(() => {});
/* Leiste ein-/ausklappen (gemerkt); in einem schmalen Fenster immer nur Symbole */
const Side = {
  narrow: matchMedia("(max-width: 860px)"),
  set(min) { store.set("sideMin", min); this.apply(); },
  apply() {
    const min = !!store.get("sideMin", false) || this.narrow.matches;
    $(".app").classList.toggle("side-min", min); $("#sideToggle").classList.toggle("hidden", this.narrow.matches);
    $("#sideToggle").setAttribute("aria-label", min ? "Leiste ausklappen" : "Leiste einklappen");
    Nav.close(); Nav.render();
  },
};
Nav.init(); Side.apply(); Side.narrow.addEventListener("change", () => Side.apply());
Look.load();   // Darstellung vom Server (falls auf einem anderen Weg geändert)
$("#sideToggle").onclick = () => Side.set(!$(".app").classList.contains("side-min"));
Player.init();
Traffic.initClient();
DiscordUI.init();
setInterval(() => Traffic.pill(), 2500); Traffic.pill();
/* Vor/Zurück wie im Browser: Pfeile oben links, Alt+←/→, Maus-Seitentasten.
   Jeder Eintrag im Fensterverlauf bekommt eine Nummer (history.state.tbIdx) – so wissen die Pfeile,
   ob es noch zurück bzw. vor geht. */
const Hist = {
  idx: 0, max: 0, replacing: false,
  init() {
    try { this.max = +sessionStorage.getItem("tb:histMax") || 0; } catch { /* ohne Speicher: nur diese Sitzung */ }
    const st = history.state;
    if (st && typeof st.tbIdx === "number") this.idx = st.tbIdx;
    else history.replaceState({ tbIdx: 0 }, "");
    this.max = Math.max(this.max, this.idx);
    $("#navBack").onclick = () => this.go(-1);
    $("#navFwd").onclick = () => this.go(1);
    document.addEventListener("keydown", e => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); this.go(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); this.go(1); }
    });
    // Maus-Seitentasten (3 = zurück, 4 = vor); preventDefault verhindert, dass das Fenster selbst noch einmal springt
    document.addEventListener("mousedown", e => { if (e.button === 3 || e.button === 4) e.preventDefault(); });
    document.addEventListener("mouseup", e => {
      if (e.button === 3 || e.button === 4) { e.preventDefault(); this.go(e.button === 3 ? -1 : 1); }
    });
    this.render();
  },
  go(d) {
    if (d < 0 && this.idx > 0) history.back();
    else if (d > 0 && this.idx < this.max) history.forward();
  },
  changed() {
    const st = history.state;
    if (st && typeof st.tbIdx === "number") this.idx = st.tbIdx;            // vor/zurück zu bekanntem Eintrag
    else {                                                                  // neue Ansicht (oder ersetzt)
      if (!this.replacing) this.idx += 1;
      this.max = this.idx;                                                  // „Vor“-Einträge sind jetzt weg
      history.replaceState({ tbIdx: this.idx }, "");
    }
    this.replacing = false;
    try { sessionStorage.setItem("tb:histMax", String(this.max)); } catch { /* egal */ }
    this.render();
  },
  render() {
    $("#navBack").disabled = this.idx <= 0;
    $("#navFwd").disabled = this.idx >= this.max;
  },
};
Hist.init();
window.addEventListener("hashchange", () => Hist.changed());
window.addEventListener("hashchange", route);
setTimeout(() => Update.check(), 4000);
Limits.refresh();   // Limit-Hinweis auf allen Seiten
$("#updatePill").addEventListener("click", e => { if (Update.info?.available && !Update.info.dev) { e.preventDefault(); Update.dialog(); } });
setInterval(() => Update.check(), 3600 * 1000);
Promise.all([refreshMeta(), loadPrefs()]).then(() => { SideSvc.load(); }).then(route).then(() => { api("/api/window/ready", { method: "POST" }).catch(() => {}); }).then(() => Consent.checkFirstStart()).catch(e => { $("#main").innerHTML = `<div class="page"><div class="empty"><h3>Backend nicht erreichbar</h3><p>${esc(e.message)}</p></div></div>`; });
