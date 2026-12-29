"use strict";

const $view = document.getElementById("view");
const $title = document.getElementById("title");
const $back = document.getElementById("back");
const TZ = "America/Los_Angeles";

const THEMES = [
  { id: "savanna", name: "Savanna", note: "Golden grass, acacia shade", bar: "#f3ebdd" },
  { id: "rainforest", name: "Rainforest", note: "Deep canopy greens", bar: "#0f261c" },
  { id: "ocean", name: "Deep Ocean", note: "Midnight blue, coral", bar: "#071a2c" },
  { id: "arctic", name: "Arctic", note: "Ice, snow and glacier blue", bar: "#edf2f5" },
  { id: "nocturnal", name: "Nocturnal", note: "Moonlit, for night owls", bar: "#131118" },
];

let DB = null; // { sources, categories, regions, animals, facts }
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let favs = new Set(store.get("favs", []));
let seen = new Set(store.get("seen", []));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const enc = encodeURIComponent;
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
const icon = (id) => `<svg class="icon"><use href="#i-${id}"/></svg>`;

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 1800);
}

function applyTheme(id) {
  const th = THEMES.find((t) => t.id === id) || THEMES[0];
  document.documentElement.dataset.theme = th.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", th.bar);
}
const currentTheme = () => document.documentElement.dataset.theme || "savanna";

// ---------- data helpers ----------
const fact = (i) => {
  const [id, a, t, d, s, e] = DB.facts[i];
  return { i, id, animal: DB.animals[a], a, t, d, s: s || null, e: e || "" };
};

// ---------- depth (how niche the facts are) ----------
const DEPTHS = [
  { name: "Familiar", note: "Well-known animals and headline facts" },
  { name: "Curious", note: "A step past the basics" },
  { name: "Naturalist", note: "Specific numbers, behaviors and lesser-known species" },
  { name: "Specialist", note: "Biology, anatomy and records" },
  { name: "Deep cut", note: "Obscure species and very specific detail" },
  { name: "Mind-blowing", note: "Jaw-dropping facts, with the full story behind each one" },
];
const MAXD = DEPTHS.length;
// Fact of the Day, random facts and notifications always use Mind-blowing facts.
// The other levels stay stored and are shown on each animal's page.
const depth = MAXD;
const depthName = (d) => DEPTHS[d - 1].name;
// Keeps only facts at the chosen depth. If a small pool has none, widens to the nearest levels.
function atDepth(pool) {
  const all = pool || DB.facts.map((f, i) => i);
  for (let w = 0; w < MAXD; w++) {
    const hit = all.filter((i) => Math.abs(DB.facts[i][3] - depth) <= w);
    if (hit.length) return hit;
  }
  return all;
}
const RANKS = { genus: "Genus", family: "Family", subfamily: "Subfamily", superfamily: "Superfamily", order: "Order", suborder: "Suborder", infraorder: "Infraorder", class: "Class", subclass: "Subclass", infraclass: "Infraclass", phylum: "Phylum", subspecies: "Subspecies" };
// Genus, species and subspecies names are italic; higher ranks are not.
function sciName(a) {
  const italic = !a.rank || a.rank === "genus" || a.rank === "subspecies";
  const n = italic ? `<i>${esc(a.sci)}</i>` : esc(a.sci);
  return a.rank ? `${RANKS[a.rank] || a.rank} ${n}` : n;
}
const factsOf = (a) => DB.byAnimal[a];
const catById = (id) => DB.categories.find((c) => c.id === id);
const regionById = (id) => DB.regions.find((r) => r.id === id);

function prepare(db) {
  db.byAnimal = db.animals.map(() => []);
  db.factIndex = {};
  db.facts.forEach((f, i) => { db.byAnimal[f[1]].push(i); db.factIndex[f[0]] = i; });
  db.countries = {};
  db.animals.forEach((a, ai) => {
    a.countries.forEach((c) => (db.countries[c] ||= new Set()).add(ai));
  });
  return db;
}

function laDate(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function laHour() {
  return +new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date());
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// Walks through every fact exactly once before repeating, one per day.
function factOfDayIndex(dateStr = laDate()) {
  const pool = atDepth();
  const n = pool.length;
  const day = Math.round(Date.parse(dateStr + "T00:00:00Z") / 86400000);
  let step = 7919;
  while (gcd(step, n) !== 1) step += 2;
  return pool[(((day * step) % n) + 3) % n];
}
const randomIndex = (pool) => { const p = atDepth(pool); return p[Math.floor(Math.random() * p.length)]; };

function markSeen(id) {
  if (!seen.has(id)) { seen.add(id); store.set("seen", [...seen]); }
}
function saveBtn(id) {
  const on = favs.has(id);
  return `<button class="chip-btn ${on ? "on" : ""}" data-fav="${id}" aria-pressed="${on}">${icon("saved")}${on ? "Saved" : "Save"}</button>`;
}
function toggleFav(id, btn) {
  if (favs.has(id)) { favs.delete(id); toast("Removed from Saved"); }
  else { favs.add(id); toast("Saved"); }
  store.set("favs", [...favs]);
  if (btn) btn.outerHTML = saveBtn(id);
}
function sourceLink(key, animal) {
  const s = DB.sources[key];
  const url = `https://www.google.com/search?q=${enc(`site:${s.domain} ${animal.name}`)}`;
  return `<a href="${url}" target="_blank" rel="noopener">${esc(s.name)}</a>`;
}
function sourceLine(f) {
  const keys = f.s ? [f.s] : f.animal.src;
  return `Source: ${keys.map((k) => sourceLink(k, f.animal)).join(" · ")}`;
}
function placeLine(a) {
  return a.regions.map((r) => regionById(r).name).join(" · ");
}

// ---------- components ----------
function photoCredit(a) {
  return a.ph ? ` · <a href="${photoPage(a.ph[2], a.ph[3])}" target="_blank" rel="noopener">Photo: ${esc(a.ph[0])}, ${esc(a.ph[1])}</a>` : "";
}
function photo(a) {
  return a.ph ? `<button class="ph" data-photo="${a.id}" aria-label="See photos of ${esc(a.name)}"><img src="images/a/${a.id}.webp" alt="${esc(a.name)}" loading="lazy" decoding="async" width="88" height="88"></button>` : "";
}

// Full-screen photo viewer with swipeable gallery. Slide 1 is the saved thumbnail
// (swapped for the large iNaturalist version when online); the rest are extra
// openly licensed iNaturalist photos listed in data/gallery.json, loaded on demand.
let GALLERY = null;
const loadGallery = () => GALLERY || (GALLERY = fetch("data/gallery.json").then((r) => (r.ok ? r.json() : {})).catch(() => { GALLERY = null; return {}; }));
const S3 = "https://inaturalist-open-data.s3.amazonaws.com/photos/";
// A photo id is either an iNaturalist photo number or, for Wikimedia Commons photos,
// the large image URL (the medium URL and the file page come alongside it).
const isURL = (pid) => typeof pid === "string";
const medURL = (pid, ext) => (isURL(pid) ? ext : `${S3}${pid}/medium.${ext}`);
const photoPage = (pid, page) => (isURL(pid) ? page : `https://www.inaturalist.org/photos/${pid}`);

async function openPhoto(id, start = 0) {
  const a = DB.animals.find((x) => x.id === id);
  if (!a || !a.ph) return;
  const slides = [{ by: a.ph[0], lic: a.ph[1], pid: a.ph[2], ext: isURL(a.ph[2]) ? a.ph[4] : null, page: a.ph[3] }];
  const box = document.createElement("div");
  box.className = "lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", `Photos of ${a.name}`);
  box.innerHTML = `<button class="lb-close" aria-label="Close">×</button>
    <div class="lb-track" tabindex="-1"></div>
    <button class="lb-nav lb-prev" aria-label="Previous photo" hidden>‹</button>
    <button class="lb-nav lb-next" aria-label="Next photo" hidden>›</button>
    <div class="lb-dots" aria-hidden="true"></div>
    <div class="lb-cap"><b>${esc(a.name)}</b> <i>${esc(a.sci)}</i><br><span class="lb-credit"></span></div>`;
  const track = box.querySelector(".lb-track");
  const dots = box.querySelector(".lb-dots");
  const credit = box.querySelector(".lb-credit");
  const prev = box.querySelector(".lb-prev");
  const next = box.querySelector(".lb-next");
  let cur = 0;

  const addSlide = (s, i) => {
    const fig = document.createElement("figure");
    fig.className = "lb-slide";
    const img = document.createElement("img");
    img.alt = `${a.name}, photo ${i + 1}`;
    img.decoding = "async";
    if (i === 0) img.src = `images/a/${a.id}.webp`;
    fig.appendChild(img);
    track.appendChild(fig);
    s.img = img;
  };
  // Load a slide's large image (the first slide tries the file types iNaturalist uses).
  const load = (i) => {
    const s = slides[i];
    if (!s || s.loading || navigator.onLine === false) return;
    s.loading = true;
    const exts = isURL(s.pid) ? [null] : s.ext ? [s.ext] : ["jpg", "jpeg", "png"];
    const tryNext = () => {
      if (!exts.length) { if (i > 0 && !s.img.src) s.img.closest("figure").classList.add("lb-fail"); return; }
      const big = new Image();
      big.onload = () => { s.img.src = big.src; };
      big.onerror = tryNext;
      const ext = exts.shift();
      big.src = isURL(s.pid) ? s.pid : `${S3}${s.pid}/large.${ext}`;
    };
    // Show the quicker medium size first on extra slides so swiping never shows a blank.
    if (i > 0 && s.ext) { s.img.src = medURL(s.pid, s.ext); }
    tryNext();
  };
  const show = (i) => {
    cur = Math.max(0, Math.min(slides.length - 1, i));
    const s = slides[cur];
    credit.innerHTML = `<a href="${photoPage(s.pid, s.page)}" target="_blank" rel="noopener">Photo: ${esc(s.by)}, ${esc(s.lic)}</a>`
      + (slides.length > 1 ? ` <span class="lb-count">${cur + 1} / ${slides.length}</span>` : "");
    [...dots.children].forEach((d, j) => d.classList.toggle("on", j === cur));
    prev.hidden = slides.length < 2 || cur === 0;
    next.hidden = slides.length < 2 || cur === slides.length - 1;
    load(cur); load(cur + 1); load(cur - 1);
  };
  const go = (i) => {
    i = Math.max(0, Math.min(slides.length - 1, i));
    track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
  };

  addSlide(slides[0], 0);
  let raf = 0;
  track.addEventListener("scroll", () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      if (i !== cur) show(i);
    });
  }, { passive: true });
  prev.addEventListener("click", (e) => { e.stopPropagation(); go(cur - 1); });
  next.addEventListener("click", (e) => { e.stopPropagation(); go(cur + 1); });

  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") go(cur + 1);
    else if (e.key === "ArrowLeft") go(cur - 1);
  };
  // Tapping a photo or the controls keeps the viewer open; tapping anywhere else closes it.
  box.addEventListener("click", (e) => {
    if (e.target.closest(".lb-cap a, .lb-nav, .lb-slide img, .lb-dots")) return;
    close();
  });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(box);
  box.querySelector(".lb-close").focus();
  show(0);

  // Add the extra photos once the gallery list arrives (cached after the first time).
  const extra = (await loadGallery())[a.id] || [];
  if (!box.isConnected || !extra.length) return;
  for (const [by, lic, pid, ext, page] of extra) {
    const s = { by, lic, pid, ext, page };
    slides.push(s);
    addSlide(s, slides.length - 1);
  }
  dots.innerHTML = slides.map(() => "<i></i>").join("");
  show(cur);
  if (start > 0) requestAnimationFrame(() => { track.scrollLeft = start * track.clientWidth; show(start); });
}

// Mind-blowing facts have a headline plus the full story underneath.
const factText = (f) => f.e
  ? `<p class="text wild">${esc(f.t)}</p><p class="story">${esc(f.e)}</p>`
  : `<p class="text">${esc(f.t)}</p>`;

function factCard(i, { hero = false, label = "", showAnimal = true } = {}) {
  const f = fact(i);
  markSeen(f.id);
  const a = f.animal;
  const lvl = "";
  const btns = `<div class="actions">${saveBtn(f.id)}<button class="chip-btn" data-share="${i}">${icon("share")}Share</button>${lvl}</div>`;
  const cat = catById(a.cat);
  if (hero) {
    return `<section class="card hero fade${a.ph ? " with-ph" : ""}">
      ${photo(a)}
      <div class="label">${esc(label)}</div>
      <a class="name" href="#/animal/${a.id}">${esc(a.name)}</a>
      <div class="sci">${sciName(a)}</div>
      <div class="meta">${esc(cat.name)} · ${esc(placeLine(a))}</div>
      ${factText(f)}
      <div class="src">${sourceLine(f)}${photoCredit(a)}</div>
      ${btns}
    </section>`;
  }
  return `<article class="card fact${a.ph ? " with-ph" : ""}">
    ${photo(a)}
    ${showAnimal ? `<div class="head">
      <span class="stamp" aria-hidden="true">${a.emoji}</span>
      <div class="who"><a class="name" href="#/animal/${a.id}">${esc(a.name)}</a>
      <span class="sci">${sciName(a)}</span></div>
    </div>` : ""}
    ${factText(f)}
    <div class="src">${sourceLine(f)}${photoCredit(a)}</div>
    ${btns}
  </article>`;
}

function animalRow(ai) {
  const a = DB.animals[ai];
  return `<a class="row" href="#/animal/${a.id}">
    ${a.ph ? `<img class="thumb" src="images/a/${a.id}.webp" alt="" loading="lazy" decoding="async" width="44" height="44">` : `<span class="stamp" aria-hidden="true">${a.emoji}</span>`}
    <span class="info"><b>${esc(a.name)}</b><small><span class="sci">${sciName(a)}</span> · ${plural(factsOf(ai).length, "fact")}</small></span>
    <span class="chev">${icon("chev")}</span></a>`;
}

function pagedFacts(indices, pageSize = 20) {
  const id = "pf" + Math.random().toString(36).slice(2);
  pagedFacts.state[id] = { indices, shown: 0, pageSize };
  setTimeout(() => moreFacts(id), 0);
  return `<div id="${id}"></div><button class="chip-btn more" data-more="${id}" hidden>Show more</button>`;
}
pagedFacts.state = {};
function moreFacts(id) {
  const st = pagedFacts.state[id];
  const box = document.getElementById(id);
  if (!st || !box) return;
  const next = st.indices.slice(st.shown, st.shown + st.pageSize);
  box.insertAdjacentHTML("beforeend", next.map((i) => factCard(i)).join(""));
  st.shown += next.length;
  const btn = document.querySelector(`[data-more="${id}"]`);
  if (btn) {
    btn.hidden = st.shown >= st.indices.length;
    btn.textContent = `Show more (${(st.indices.length - st.shown).toLocaleString()} left)`;
  }
}

// ---------- views ----------
function greeting() {
  const h = laHour();
  const part = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const date = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" }).format(new Date());
  return [part, date];
}

function isStandalone() {
  return window.navigator.standalone || matchMedia("(display-mode: standalone)").matches;
}

function updateStreak() {
  const today = laDate();
  const s = store.get("streak", { last: null, n: 0 });
  if (s.last === today) return s.n;
  const y = laDate(new Date(Date.now() - 86400000));
  s.n = s.last === y ? s.n + 1 : 1;
  s.last = today;
  store.set("streak", s);
  return s.n;
}

// ---------- news ----------
// Headlines come from data/news.json, refreshed every 3 hours by a GitHub workflow.
// Read straight from the repo first (fresh even before the site republishes), then the
// site's copy, then the last copy saved on this phone (offline).
const NEWS_RAW = "https://raw.githubusercontent.com/zacharyalim04/animal-facts/main/data/news.json";
const WEEK_MS = 7 * 24 * 3600 * 1000;
let NEWS = null;
async function loadNews() {
  if (NEWS) return NEWS;
  let data = null;
  for (const url of [`${NEWS_RAW}?t=${Date.now() / 6e5 | 0}`, "data/news.json"]) {
    try {
      const r = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(6000) });
      if (r.ok) { data = await r.json(); break; }
    } catch {}
  }
  const saved = store.get("news", null);
  if (data && (!saved || Date.parse(data.updated || 0) >= Date.parse(saved.updated || 0))) store.set("news", data);
  else data = saved || { updated: null, items: [] };
  const now = Date.now();
  NEWS = {
    updated: data.updated,
    items: (data.items || []).filter((x) => now - Date.parse(x.d) < WEEK_MS).sort((a, b) => Date.parse(b.d) - Date.parse(a.d)),
  };
  setTimeout(() => { NEWS = null; }, 10 * 60 * 1000); // look again after 10 minutes
  return NEWS;
}
function newsDate(iso) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d) / 60000);
  const day = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const ago = mins < 60 ? `${Math.max(1, mins)}m ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
  return `${day} · ${ago}`;
}
function newsRow(x, { full = false } = {}) {
  const a = x.a ? DB.animals.find((y) => y.id === x.a) : null;
  const thumb = x.img
    ? `<img src="${esc(x.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'nt-blank',textContent:'${a ? a.emoji : "📰"}'}))">`
    : a?.ph ? `<img src="images/a/${a.id}.webp" alt="" loading="lazy">` : `<span class="nt-blank">${a ? a.emoji : "📰"}</span>`;
  return `<article class="news-row${full ? " full" : ""}">
    <a class="nr-link" href="${esc(x.u)}" target="_blank" rel="noopener">
      <span class="nt">${thumb}</span>
      <span class="nb"><b>${esc(x.t)}</b>
        ${full && x.s ? `<span class="ns">${esc(x.s)}</span>` : ""}
        <small><span class="nsrc">${esc(x.src)}</span> · <time datetime="${esc(x.d)}">${newsDate(x.d)}</time></small></span>
    </a>
    ${full && a ? `<a class="pill na" href="#/animal/${a.id}">${a.emoji} ${esc(a.name)} facts</a>` : ""}
  </article>`;
}
function updatedLine(n) {
  return n.updated ? `Updated ${newsDate(n.updated).split(" · ")[1]}` : "";
}

async function fillTodayNews() {
  const box = document.getElementById("today-news");
  if (!box) return;
  const n = await loadNews();
  if (!document.body.contains(box)) return;
  box.innerHTML = n.items.length
    ? n.items.slice(0, 40).map((x) => newsRow(x)).join("") + `<a class="news-more" href="#/news">See all ${n.items.length} stories</a>`
    : `<p class="muted nr-empty">No animal news from the past week yet. Check back soon.</p>`;
  const up = document.getElementById("today-news-updated");
  if (up) up.textContent = updatedLine(n);
}
async function fillNewsPage(src) {
  const box = document.getElementById("news-list");
  if (!box) return;
  const n = await loadNews();
  if (!document.body.contains(box)) return;
  const sources = [...new Set(n.items.map((x) => x.src))].sort();
  const list = src ? n.items.filter((x) => x.src === src) : n.items;
  document.getElementById("news-sub").textContent =
    `${n.items.length.toLocaleString()} ${n.items.length === 1 ? "story" : "stories"} from the past week, newest first${n.updated ? " · " + updatedLine(n) : ""}`;
  document.getElementById("news-chips").innerHTML = [`<a class="chip${src ? "" : " on"}" href="#/news">All</a>`,
    ...sources.map((s) => `<a class="chip${s === src ? " on" : ""}" href="#/news/${enc(s)}">${esc(s)}</a>`)].join("");
  box.innerHTML = list.length ? list.map((x) => newsRow(x, { full: true })).join("")
    : `<div class="empty"><h3>No stories yet</h3>Animal news from the past week shows up here, refreshed every few hours.</div>`;
}


// ---------- range map ----------
// data/world.json (from tools/build-map.py): country outlines plus dots for islands and seas,
// keyed by the place names animals use. The map zooms to the highlighted places.
let WORLD = null;
const loadWorld = () => WORLD || (WORLD = fetch("data/world.json").then((r) => (r.ok ? r.json() : null)).catch(() => { WORLD = null; return null; }));
const MAP_ALIAS = { Scotland: ["United Kingdom"], Congo: ["Republic of the Congo", "Democratic Republic of the Congo"], Korea: ["North Korea", "South Korea"], "New Guinea": ["Papua New Guinea"] };
const shapeBox = {};
function boxOf(w, key) {
  if (shapeBox[key]) return shapeBox[key];
  const n = w.c[key].match(/-?\d+(\.\d+)?/g).map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); }
  return (shapeBox[key] = [x0, y0, x1, y1]);
}
function rangeMap(w, a) {
  const places = a.countries.flatMap((c) => MAP_ALIAS[c] || [c]);
  const land = places.includes("Worldwide"), sea = places.includes("Worldwide oceans");
  const hit = [...new Set(places.filter((k) => w.c[k]))];
  const dots = places.filter((k) => w.dots[k]).map((k) => [k, ...w.dots[k]]);
  // Tiny shapes also get a dot so they can be seen.
  for (const k of hit) { const [x0, y0, x1, y1] = boxOf(w, k); if ((x1 - x0) * (y1 - y0) < 40) dots.push([k, (x0 + x1) / 2, (y0 + y1) / 2, 1]); }
  let box = null;
  const grow = (x0, y0, x1, y1) => { box = box ? [Math.min(box[0], x0), Math.min(box[1], y0), Math.max(box[2], x1), Math.max(box[3], y1)] : [x0, y0, x1, y1]; };
  hit.forEach((k) => grow(...boxOf(w, k)));
  dots.forEach(([, x, y, sz]) => grow(x - sz * 9, y - sz * 9, x + sz * 9, y + sz * 9));
  let vb = [0, 0, w.w, w.h];
  if (box && !land && !sea) {
    let [x0, y0, x1, y1] = box;
    let bw = Math.max(x1 - x0, 150) * 1.3, bh = Math.max(y1 - y0, 75) * 1.3;
    if (bw < bh * 2) bw = bh * 2; else bh = bw / 2;
    bw = Math.min(bw, w.w); bh = Math.min(bh, w.h);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    vb = [Math.max(0, Math.min(w.w - bw, cx - bw / 2)), Math.max(0, Math.min(w.h - bh, cy - bh / 2)), bw, bh];
  }
  const set = new Set(hit);
  const base = Object.keys(w.c).filter((k) => !set.has(k) || land).map((k) => w.c[k]).join("");
  const r = Math.max(2.2, vb[2] / 85);
  return {
    zoomed: vb[2] < w.w,
    svg: `<svg class="rmap${sea ? " sea" : ""}${land ? " land" : ""}" viewBox="${vb.map((v) => v.toFixed(1)).join(" ")}" data-vb="${vb.join(" ")}" data-world="0 0 ${w.w} ${w.h}" role="img" aria-label="Map of where the ${esc(a.name)} lives">
      <rect class="rm-sea" x="-50" y="-50" width="${w.w + 100}" height="${w.h + 100}"/>
      <path class="rm-land" d="${base}"/>
      ${land ? "" : hit.map((k) => `<path class="rm-hit" data-country="${esc(k)}" d="${w.c[k]}"><title>${esc(k)}</title></path>`).join("")}
      ${dots.map(([k, x, y, sz]) => `<g class="rm-dot${sz > 1 ? " rm-seadot" : ""}"><circle class="rm-ring" cx="${x}" cy="${y}" r="${sz > 1 ? sz * 7 : r * 2.2}"/><circle cx="${x}" cy="${y}" r="${sz > 1 ? sz * 5 : r}"><title>${esc(k)}</title></circle></g>`).join("")}
    </svg>`,
  };
}

// ---------- animal pages ----------
// Each animal has its own page: a photo slideshow, name, status, quick info (diet, predators,
// habitat, size…), where it lives, and every stored fact. The quick info lives in
// data/profiles.json (written by build.mjs), loaded the first time an animal page opens.
let PROFILES = null;
const loadProfiles = () => PROFILES || (PROFILES = fetch("data/profiles.json").then((r) => (r.ok ? r.json() : {})).catch(() => { PROFILES = null; return {}; }));
// Accent color and plain-English name for each class.
const TYPES = {
  Mammalia: ["Mammal", "#c97a2a"], Aves: ["Bird", "#2f7fc4"], Reptilia: ["Reptile", "#4a8a36"], Amphibia: ["Amphibian", "#178f81"],
  Actinopterygii: ["Ray-finned fish", "#2d5fb4"], Elasmobranchii: ["Shark or ray", "#4552a0"], Holocephali: ["Chimaera", "#4552a0"],
  Sarcopterygii: ["Lobe-finned fish", "#3d5c94"], Myxini: ["Hagfish", "#5b6f8f"], Petromyzonti: ["Lamprey", "#5b6f8f"],
  Insecta: ["Insect", "#7a9116"], Arachnida: ["Arachnid", "#7049b0"], Malacostraca: ["Crustacean", "#c4502a"], Hexanauplia: ["Crustacean", "#c4502a"],
  Thecostraca: ["Crustacean", "#c4502a"], Branchiopoda: ["Crustacean", "#c4502a"], Chilopoda: ["Centipede", "#9c4f2b"], Diplopoda: ["Millipede", "#9c4f2b"],
  Gastropoda: ["Snail or slug", "#b44c80"], Cephalopoda: ["Cephalopod", "#a33c70"], Bivalvia: ["Bivalve", "#9c6670"],
  Anthozoa: ["Coral or anemone", "#a8459f"], Scyphozoa: ["Jellyfish", "#8a55c4"], Hydrozoa: ["Hydrozoan", "#8a55c4"], Cubozoa: ["Box jellyfish", "#8a55c4"],
  Asteroidea: ["Sea star", "#c95c30"], Echinoidea: ["Sea urchin", "#80457f"], Holothuroidea: ["Sea cucumber", "#806247"], Ophiuroidea: ["Brittle star", "#946033"],
  Polychaeta: ["Bristle worm", "#9c6450"], Clitellata: ["Segmented worm", "#94584f"], Onychophora: ["Velvet worm", "#66578b"], Eutardigrada: ["Tardigrade", "#66768b"],
  Demospongiae: ["Sponge", "#a8861d"], Hexactinellida: ["Glass sponge", "#a8861d"], Merostomata: ["Horseshoe crab", "#6b6647"],
  Chondrichthyes: ["Shark or ray", "#4552a0"], Placodermi: ["Armored fish", "#4b5d7a"], Leptocardii: ["Lancelet", "#5b6f8f"],
  Dinosauria: ["Dinosaur", "#8a6d2a"], Dinocaridida: ["Ancient arthropod", "#7a6a4a"], Trilobita: ["Trilobite", "#7a6a4a"],
  Polyplacophora: ["Chiton", "#8a6670"], Crinoidea: ["Sea lily", "#a05a7a"], Pycnogonida: ["Sea spider", "#6a5a8a"],
  Ascidiacea: ["Sea squirt", "#8a5f9c"], Thaliacea: ["Salp", "#5f7f9c"], Tentaculata: ["Comb jelly", "#4f8fa0"],
  Enteropneusta: ["Acorn worm", "#94704f"], Entognatha: ["Springtail", "#7a9116"],
};
// Animals whose class iNaturalist leaves blank: [label, color] by phylum.
const PHYLA = {
  Ctenophora: ["Comb jelly", "#4f8fa0"], Porifera: ["Sponge", "#a8861d"], Tardigrada: ["Tardigrade", "#66768b"], Onychophora: ["Velvet worm", "#66578b"],
  Nemertea: ["Ribbon worm", "#a0584f"], Chaetognatha: ["Arrow worm", "#5f7f9c"], Bryozoa: ["Moss animal", "#7a8a4a"], Platyhelminthes: ["Flatworm", "#a0584f"],
};
const STATUS = {
  LC: "Least concern", NT: "Near threatened", VU: "Vulnerable", EN: "Endangered", CR: "Critically endangered",
  EW: "Extinct in the wild", EX: "Extinct", DD: "Data deficient", NE: "Not evaluated", VAR: "Status varies by species",
};
const DIET_ICON = { carnivore: "🥩", herbivore: "🌿", omnivore: "🍽️", insectivore: "🐜", piscivore: "🐟", "filter feeder": "🫧", nectarivore: "🌺", frugivore: "🍒", scavenger: "🦴", parasite: "🩸", granivore: "🌾", folivore: "🍃", detritivore: "🍂" };
const activeIcon = (t) => (/night/i.test(t) && /day/i.test(t) ? "🌗" : /night|noct/i.test(t) ? "🌙" : /dawn|dusk|twilight/i.test(t) ? "🌅" : "☀️");
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : "");

function typeOf(a, p) {
  const t = p && (TYPES[p.cls] || PHYLA[p.phy]);
  if (t) return t;
  const c = catById(a.cat);
  return [p?.clsC ? p.clsC.replace(/s$/, "") : c.name.replace(/s$/, ""), c.color || "#8a7a5a"];
}

// Swipeable photo slideshow; tapping a photo opens it full screen.
function setupSlideshow(stage, a) {
  const show = stage.querySelector(".wc-show");
  const track = show.querySelector(".wc-track");
  const dots = [...show.querySelectorAll(".wc-dots i")];
  const count = show.querySelector(".wc-count");
  const n = +show.dataset.photos;
  // Upgrade the first photo to a sharper copy when online.
  const first = track.querySelector("img");
  if (first && a.ph && navigator.onLine !== false) {
    const exts = isURL(a.ph[2]) ? [a.ph[4]] : ["jpg", "jpeg", "png"];
    const tryNext = () => { const ext = exts.shift(); if (!ext) return; const big = new Image(); big.onload = () => { first.src = big.src; }; big.onerror = tryNext; big.src = medURL(a.ph[2], ext); };
    tryNext();
  }
  track.querySelectorAll("img").forEach((img) => img.addEventListener("error", () => img.closest("figure").classList.add("wc-fail"), { once: true }));
  let cur = 0, raf = 0;
  track.addEventListener("scroll", () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      if (i === cur) return;
      cur = i;
      dots.forEach((d, k) => d.classList.toggle("on", k === i));
      if (count) count.textContent = `${i + 1} / ${n}`;
    });
  }, { passive: true });
  track.addEventListener("click", () => openPhoto(a.id, cur));
}

function animalPageHTML(ai, p, extra, world) {
  const a = DB.animals[ai];
  p = p || {};
  const [type, accent] = typeOf(a, p);
  const photos = [[a.ph?.[0], a.ph?.[1], a.ph?.[2], isURL(a.ph?.[2]) ? a.ph[4] : null], ...(extra || [])].filter((x) => x[2]);
  const slides = photos.length
    ? photos.map(([, , pid, ext], k) => `<figure class="wc-slide"><img ${k ? `src="${medURL(pid, ext)}" loading="lazy"` : `src="images/a/${a.id}.webp"`} alt="${esc(a.name)}, photo ${k + 1}" decoding="async" draggable="false"></figure>`).join("")
    : `<figure class="wc-slide wc-noph"><span>${a.emoji}</span></figure>`;
  const tile = (ico, label, val, wide) => (val ? `<div class="ap-tile${wide ? " wide" : ""}"><span class="ap-ico" aria-hidden="true">${ico}</span><dt>${label}</dt><dd>${esc(val)}</dd></div>` : "");
  const all = factsOf(ai);
  const wild = all.filter((i) => DB.facts[i][3] === MAXD);
  const stored = all.filter((i) => DB.facts[i][3] !== MAXD).sort((x, y) => DB.facts[x][3] - DB.facts[y][3]);
  const glance = [
    tile("📏", "Size", p.size), tile("⚖️", "Weight", p.weight), tile("⏳", "Lifespan", p.life), tile(activeIcon(p.act || ""), "Active", p.act),
    tile(DIET_ICON[(p.dt || "").toLowerCase()] || "🍽️", `Diet${p.dt ? ` · ${esc(cap(p.dt))}` : ""}`, p.diet, true),
    tile("⚠️", "Predators", p.pred, true), tile("🏞️", "Habitat", p.hab, true), tile("👥", "Social life", p.social, true),
  ].join("");
  const tax = [p.ordC || p.ord, p.famC && p.famC !== p.ordC ? p.famC : p.fam].filter(Boolean).join(" · ");
  return `<article class="ap" style="--ac:${accent}">
    <div class="ap-hero wc-show" data-photos="${photos.length}">
      <div class="wc-track">${slides}</div>
      ${photos.length > 1 ? `<div class="wc-dots" aria-hidden="true">${photos.map((x, k) => `<i class="${k ? "" : "on"}"></i>`).join("")}</div><span class="wc-count">1 / ${photos.length}</span>` : ""}
    </div>
    <header class="ap-head">
      <div class="wc-kind">${esc(type)}${tax ? ` · ${esc(tax)}` : ""}</div>
      <h2>${esc(a.name)}</h2>
      <div class="wc-sci">${sciName(a)}</div>
      ${STATUS[p.st] ? `<span class="ap-status st-${p.st}">${esc(STATUS[p.st])}</span>` : ""}
    </header>
    <nav class="ap-jump" aria-label="Sections">
      ${glance ? `<button data-jump="ap-glance">At a glance</button>` : ""}
      <button data-jump="ap-where">Where</button>
      ${wild.length ? `<button data-jump="ap-wild">Mind-blowing <small>${wild.length}</small></button>` : ""}
      ${stored.length ? `<button data-jump="ap-more">More facts <small>${stored.length}</small></button>` : ""}
    </nav>
    ${glance ? `<section id="ap-glance" class="card ap-sec"><h3>At a glance</h3><dl class="ap-grid">${glance}</dl></section>` : ""}
    <section id="ap-where" class="card ap-sec"><h3>Where it lives</h3>
      ${world ? (() => { const m = rangeMap(world, a); return `<div class="rm-wrap">${m.svg}${m.zoomed ? `<button class="rm-zoom" data-mapzoom>Show whole world</button>` : ""}</div>`; })() : ""}
      <div class="pills">
        ${a.regions.map((r) => `<a class="pill" href="#/region/${r}">${esc(regionById(r).name)}</a>`).join("")}
        ${a.countries.map((n) => `<a class="pill" href="#/country/${enc(n)}">${esc(n)}</a>`).join("")}
      </div>
    </section>
    ${wild.length ? `<h3 class="section-title" id="ap-wild">Mind-blowing facts <small>${wild.length}</small></h3>${wild.map((i) => factCard(i, { showAnimal: false })).join("")}` : ""}
    ${stored.length ? `<h3 class="section-title" id="ap-more">More facts <small>${stored.length}</small></h3>${stored.map((i) => factCard(i, { showAnimal: false })).join("")}` : ""}
  </article>`;
}
async function showAnimalPage(ai) {
  const box = document.getElementById("ap-box");
  if (!box) return;
  const a = DB.animals[ai];
  const [profiles, gallery, world] = await Promise.all([loadProfiles(), a.ph ? loadGallery() : {}, loadWorld()]);
  if (!box.isConnected) return;
  box.innerHTML = animalPageHTML(ai, profiles[a.id], gallery[a.id], world);
  setupSlideshow(box, a);
}

function renderAnimalSearch(q) {
  const box = document.getElementById("aresults");
  if (!box) return;
  q = q.trim().toLowerCase();
  if (q.length < 2) { box.innerHTML = ""; return; }
  const terms = q.split(/\s+/);
  const hits = DB.animals.map((a, i) => i).filter((i) => {
    const a = DB.animals[i];
    const hay = (a.name + " " + a.sci).toLowerCase();
    return terms.every((t) => hay.includes(t));
  }).sort((x, y) => {
    const ax = DB.animals[x].name.toLowerCase(), ay = DB.animals[y].name.toLowerCase();
    return (ay.startsWith(q) - ax.startsWith(q)) || ax.localeCompare(ay);
  });
  box.innerHTML = hits.length
    ? `<div class="list">${hits.slice(0, 40).map(animalRow).join("")}</div>${hits.length > 40 ? `<p class="muted">${hits.length - 40} more. Keep typing to narrow it down.</p>` : ""}`
    : `<div class="empty"><h3>No animals match</h3>Try another name, or a scientific name.</div>`;
}

const views = {
  today() {
    const [g, date] = greeting();
    const streak = updateStreak();
    const install = !isStandalone() && /iphone|ipad|ipod/i.test(navigator.userAgent)
      ? `<div class="card"><b>Add Wild Facts to your Home Screen</b>
         <p class="muted" style="margin:6px 0 0">In Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>. Once it's added, it works offline.</p></div>`
      : "";
    return {
      title: "Wild Facts",
      html: `
      <div class="greet"><h2>${g}</h2><p>${date}</p></div>
      <div id="fotd">${factCard(factOfDayIndex(), { hero: true, label: "Fact of the day" })}</div>
      <button class="primary" data-random>${icon("shuffle")}Another fact</button>
      <div id="random-slot"></div>
      <section class="card news-card">
        <div class="news-head"><h3>Animal news</h3><small id="today-news-updated"></small><a href="#/news">See all</a></div>
        <div class="news-scroll" id="today-news"><p class="muted nr-empty">Loading the latest stories…</p></div>
      </section>
      ${install}
      <div class="stats">
        <div class="card stat"><b>${DB.facts.length.toLocaleString()}</b><span>facts</span></div>
        <div class="card stat"><b>${seen.size.toLocaleString()}</b><span>read so far</span></div>
        <div class="card stat"><b>${streak}</b><span>day streak</span></div>
      </div>
      <a class="card row learn-promo" href="#/learn"><span class="stamp" aria-hidden="true">🔬</span><span class="info"><b>New: Zoology 101</b><small>Learn the basics of animal science in ${(window.LESSONS || []).length} short lessons</small></span><span class="chev">${icon("chev")}</span></a>
      <h3 class="section-title">Browse by group</h3>
      ${categoryGrid()}
      <h3 class="section-title">Browse by region</h3>
      <div class="chips">${DB.regions.map((r) => `<a class="chip" href="#/region/${r.id}">${esc(r.name)}</a>`).join("")}</div>
      <a class="card row" href="#/settings"><span class="stamp" style="filter:none">${icon("bell")}</span><span class="info"><b>Daily facts at 8am, 2pm and 8pm</b><small>Notifications, themes and more</small></span><span class="chev">${icon("chev")}</span></a>
      `,
      after: fillTodayNews,
    };
  },

  news(src) {
    src = src ? decodeURIComponent(src) : "";
    return {
      title: "News",
      html: `<div class="greet"><h2>Animal news</h2><p id="news-sub">Loading the latest stories…</p></div>
        <div class="chips news-chips" id="news-chips"></div>
        <div id="news-list"></div>
        <p class="muted news-note">Headlines and links from Mongabay, The Guardian, BBC News, ScienceDaily, Phys.org, Smithsonian, Live Science, New Scientist and NPR. Tap a story to read it on the outlet's site.</p>`,
      after: () => fillNewsPage(src),
    };
  },

  explore() {
    return {
      title: "Animals",
      html: `<div class="greet"><h2>Find an animal</h2><p>${plural(DB.animals.length, "animal")}, each with its own page and every stored fact</p></div>
      <input class="search" id="aq" type="search" placeholder="Search animals: penguin, axolotl, Panthera…" autocomplete="off" value="${esc(store.get("lastaq", ""))}">
      <div id="aresults"></div>
      <h3 class="section-title">Animal groups</h3>${categoryGrid()}`,
      after() {
        const q = document.getElementById("aq");
        const run = () => { store.set("lastaq", q.value); renderAnimalSearch(q.value); };
        q.addEventListener("input", debounce(run, 120));
        run();
      },
    };
  },

  cat(id) {
    const c = catById(id);
    if (!c) return notFound();
    const list = DB.animals.map((a, i) => i).filter((i) => DB.animals[i].cat === id).sort((x, y) => DB.animals[x].name.localeCompare(DB.animals[y].name));
    const pool = list.flatMap((i) => factsOf(i));
    return {
      title: c.name,
      back: true,
      html: `
      <div class="greet"><h2>${esc(c.name)}</h2><p>${plural(list.length, "animal")} · ${plural(pool.length, "fact")}</p></div>
      <button class="primary" data-random="${id}" data-kind="cat">${icon("shuffle")}Random fact</button>
      <div id="random-slot"></div>
      <div class="list">${list.map(animalRow).join("")}</div>`,
    };
  },

  world() {
    return {
      title: "World",
      html: `<div class="greet"><h2>Around the world</h2><p>Choose a region, then a country</p></div>
      <div class="grid">${DB.regions.map((r) => {
        const n = DB.animals.filter((a) => a.regions.includes(r.id)).length;
        return `<a class="tile" href="#/region/${r.id}"><span class="wm" aria-hidden="true">${r.emoji}</span><b>${esc(r.name)}</b><small>${plural(n, "animal")}</small></a>`;
      }).join("")}</div>
      <h3 class="section-title">All countries and places</h3>
      <div class="chips wrap">${Object.keys(DB.countries).sort().map((c) => `<a class="chip" href="#/country/${enc(c)}">${esc(c)}</a>`).join("")}</div>`,
    };
  },

  region(id) {
    const r = regionById(id);
    if (!r) return notFound();
    const list = DB.animals.map((a, i) => i).filter((i) => DB.animals[i].regions.includes(id)).sort((x, y) => DB.animals[x].name.localeCompare(DB.animals[y].name));
    const countries = [...new Set(list.flatMap((i) => DB.animals[i].countries))].sort();
    return {
      title: r.name,
      back: true,
      html: `
      <div class="greet"><h2>${esc(r.name)}</h2><p>${plural(list.length, "animal")}</p></div>
      <button class="primary" data-random="${id}" data-kind="region">${icon("shuffle")}Random fact from ${esc(r.name)}</button>
      <div id="random-slot"></div>
      <h3 class="section-title">Countries and places</h3>
      <div class="chips wrap">${countries.map((c) => `<a class="chip" href="#/country/${enc(c)}">${esc(c)}</a>`).join("")}</div>
      <h3 class="section-title">Animals</h3>
      <div class="list">${list.map(animalRow).join("")}</div>`,
    };
  },

  country(name) {
    name = decodeURIComponent(name);
    const set = DB.countries[name];
    if (!set) return notFound();
    const list = [...set].sort((x, y) => DB.animals[x].name.localeCompare(DB.animals[y].name));
    return {
      title: name,
      back: true,
      html: `
      <div class="greet"><h2>${esc(name)}</h2><p>${plural(list.length, "animal")}</p></div>
      <button class="primary" data-random="${enc(name)}" data-kind="country">${icon("shuffle")}Random fact from ${esc(name)}</button>
      <div id="random-slot"></div>
      <div class="list">${list.map(animalRow).join("")}</div>`,
    };
  },

  animal(id) {
    const ai = DB.animals.findIndex((a) => a.id === id);
    if (ai < 0) return notFound();
    const a = DB.animals[ai];
    const about = `<section class="card ety-card"><p class="ety"><b>Name meaning.</b> ${esc(a.ety)}</p>
        <p class="src" style="margin:10px 0 0">Read more: ${a.src.map((k) => sourceLink(k, a)).join(" · ")}${photoCredit(a)}</p></section>`;
    return {
      title: a.name,
      back: true,
      html: `<div id="ap-box"><div class="wc-wait">Loading…</div></div>${about}`,
      after: () => showAnimalPage(ai),
    };
  },

  search() {
    return {
      title: "Search",
      html: `<input class="search" id="q" type="search" placeholder="Try octopus, Japan or hearts" autocomplete="off" value="${esc(store.get("lastq", ""))}">
      <div id="results"></div>`,
      after() {
        const q = document.getElementById("q");
        const run = () => { store.set("lastq", q.value); renderSearch(q.value); };
        q.addEventListener("input", debounce(run, 150));
        run();
        if (!q.value) q.focus();
      },
    };
  },

  saved() {
    const list = [...favs].map((id) => DB.factIndex[id]).filter((i) => i !== undefined).reverse();
    return {
      title: "Saved",
      html: list.length
        ? `<div class="greet"><h2>Saved facts</h2><p>${plural(list.length, "fact")}, kept on this phone</p></div>${pagedFacts(list)}`
        : `<div class="empty"><h3>Nothing saved yet</h3>Tap Save on any fact to keep it here. Saved facts work offline.</div>`,
    };
  },

  settings() {
    const url = new URL(`facts-depth-${depth}.txt`, location.href).href;
    const cur = currentTheme();
    return {
      title: "Settings",
      back: true,
      html: `
      <section class="card guide">
        <h3>Theme</h3>
        <p class="muted" style="margin:0 0 12px">Pick a habitat. Your choice is saved on this phone.</p>
        <div class="themes">${THEMES.map((t) => `
          <button class="swatch ${t.id === cur ? "on" : ""}" data-theme="${t.id}" data-pick-theme="${t.id}" aria-pressed="${t.id === cur}">
            <span class="sky"></span><span class="dot"></span>
            <span>${esc(t.name)}<small>${esc(t.note)}</small></span>
          </button>`).join("")}</div>
      </section>
      <section class="card guide">
        <h3>Daily facts at 8am, 2pm and 8pm</h3>
        <div class="times"><div>8:00<small>morning</small></div><div>2:00<small>afternoon</small></div><div>8:00<small>evening</small></div></div>
        <p class="muted">Web apps on iPhone can't schedule their own notifications, so this uses Apple's <b>Shortcuts</b> app. It takes about three minutes to set up, then you'll get a random mind-blowing fact three times a day.</p>
      </section>
      <section class="card guide">
        <h3>Step 1: Build the shortcut</h3>
        <ol>
          <li>Open <b>Shortcuts</b>, go to the <b>Shortcuts</b> tab and tap <b>+</b>. Name it <b>Wild Fact</b>.</li>
          <li>Add the action <b>Get Contents of URL</b> and paste this address:
            <code class="copybox">${esc(url)}</code>
            <button class="chip-btn" data-copy="${esc(url)}">Copy address</button></li>
          <li>Add <b>Split Text</b> and set it to split by <b>New Lines</b>.</li>
          <li>Add <b>Get Item from List</b> and change “First Item” to <b>Random Item</b>.</li>
          <li>Add <b>Show Notification</b>. Tap its text and choose the <b>Item from List</b> variable. Set the title to <b>Wild Fact</b>.</li>
          <li>Tap ▶︎ to test it, and allow notifications when asked.</li>
        </ol>
      </section>
      <section class="card guide">
        <h3>Step 2: Schedule it three times a day</h3>
        <ol>
          <li>In Shortcuts, open the <b>Automation</b> tab, tap <b>+</b> and choose <b>Time of Day</b>.</li>
          <li>Choose <b>8:00 AM</b> and <b>Daily</b>, select <b>Run Immediately</b>, and turn off <b>Notify When Run</b>.</li>
          <li>Tap <b>Next</b> and pick your <b>Wild Fact</b> shortcut.</li>
          <li>Repeat for <b>2:00 PM</b> and <b>8:00 PM</b>.</li>
        </ol>
        <p class="muted">Times follow your iPhone's clock, so on Pacific time they arrive at 8am, 2pm and 8pm PT. Notifications need an internet connection. Everything else in the app works offline.</p>
      </section>
      <section class="card guide">
        <h3>Sources</h3>
        <p class="muted">Each animal lists the organizations its facts are credited to. Source links search that organization's own website for the animal.</p>
        <div class="pills">${Object.values(DB.sources).map((s) => `<span class="pill">${esc(s.name)}</span>`).join("")}</div>
      </section>
      <section class="card guide">
        <h3>Your data</h3>
        <p class="muted">Saved facts, your streak and your reading count stay on this phone only.</p>
        <button class="chip-btn" data-reset>Reset reading count</button>
      </section>`,
    };
  },
};

// ---------- Learn: Zoology 101 ----------
function lessonDone() { return new Set(store.get("lessonsDone", [])); }

views.learn = function (id) {
  const L = window.LESSONS || [];
  const done = lessonDone();
  if (!id) {
    return {
      title: "Learn",
      html: `<div class="greet"><h2>Zoology 101</h2><p>An introduction to animal science in ${L.length} short lessons</p></div>
      <div class="card learn-intro"><p>Zoology is the science of animals. These lessons cover the basics: how animals are named and sorted, how their bodies work, what they eat, how they grow up, how they evolve and how we protect them. Each lesson ends with a quick quiz and links to animals in the app.</p>
        <div class="learn-progress"><span style="width:${Math.round(done.size / L.length * 100)}%"></span></div>
        <small class="muted">${done.size} of ${L.length} lessons finished</small></div>
      <div class="list">${L.map((l, i) => `<a class="row lesson-row" href="#/learn/${l.id}">
        <span class="stamp lesson-num" aria-hidden="true">${l.emoji}</span>
        <span class="info"><b>${i + 1}. ${esc(l.title)}${done.has(l.id) ? ` <span class="done-tick" aria-label="finished">✓</span>` : ""}</b><small>${esc(l.blurb)}</small></span>
        <span class="chev">${icon("chev")}</span></a>`).join("")}</div>
      <h3 class="section-title">Glossary</h3>
      <div class="card glossary">${(window.GLOSSARY || []).map(([t, d]) => `<p><b>${esc(t)}</b> ${esc(d)}</p>`).join("")}</div>`,
    };
  }
  const i = L.findIndex((l) => l.id === id);
  if (i < 0) return notFound();
  const l = L[i], next = L[i + 1], prev = L[i - 1];
  const byName = new Map(DB.animals.map((a, ai) => [a.name.toLowerCase(), ai]));
  const ex = l.examples.map((n) => byName.get(n.toLowerCase())).filter((x) => x !== undefined);
  const sec = (s) => `<section class="card lesson-sec"><h3>${esc(s.h)}</h3>
    ${(s.p || []).map((t) => `<p>${esc(t)}</p>`).join("")}
    ${s.list ? `<dl class="terms">${s.list.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join("")}</dl>` : ""}
    ${s.after ? `<p class="muted">${esc(s.after)}</p>` : ""}</section>`;
  const quiz = l.quiz.map((q, qi) => `<div class="quiz-q" data-q="${qi}"><p><b>${qi + 1}. ${esc(q.q)}</b></p>
    <div class="quiz-a">${q.a.map((a, ai) => `<button class="chip-btn" data-quiz="${l.id}" data-qi="${qi}" data-ai="${ai}">${esc(a)}</button>`).join("")}</div>
    <p class="quiz-fb" aria-live="polite"></p></div>`).join("");
  return {
    title: "Learn",
    back: true,
    html: `<div class="greet"><p class="lesson-kicker">Lesson ${i + 1} of ${L.length}</p><h2>${l.emoji} ${esc(l.title)}</h2><p>${esc(l.blurb)}</p></div>
      ${l.sections.map(sec).join("")}
      ${ex.length ? `<h3 class="section-title">Meet some examples</h3><div class="list">${ex.map(animalRow).join("")}</div>` : ""}
      <h3 class="section-title">Quick quiz</h3>
      <section class="card quiz" id="quiz">${quiz}<p class="quiz-score muted" id="quiz-score"></p></section>
      <div class="lesson-nav">
        ${prev ? `<a class="chip-btn" href="#/learn/${prev.id}">${icon("back")}${esc(prev.title)}</a>` : `<a class="chip-btn" href="#/learn">All lessons</a>`}
        ${next ? `<a class="chip-btn next" href="#/learn/${next.id}">${esc(next.title)}${icon("chev")}</a>` : `<a class="chip-btn next" href="#/learn">All lessons${icon("chev")}</a>`}
      </div>`,
  };
};

function answerQuiz(t) {
  const l = (window.LESSONS || []).find((x) => x.id === t.dataset.quiz);
  const q = l.quiz[+t.dataset.qi];
  const box = t.closest(".quiz-q");
  if (box.dataset.answered) return;
  box.dataset.answered = "1";
  const right = +t.dataset.ai === q.c;
  box.dataset.right = right ? "1" : "0";
  box.querySelectorAll("button").forEach((b) => {
    b.disabled = true;
    if (+b.dataset.ai === q.c) b.classList.add("right");
    else if (b === t) b.classList.add("wrong");
  });
  box.querySelector(".quiz-fb").textContent = right ? "Correct!" : `Not quite. The answer is: ${q.a[q.c]}.`;
  const all = [...document.querySelectorAll(".quiz-q")];
  if (all.every((b) => b.dataset.answered)) {
    const score = all.filter((b) => b.dataset.right === "1").length;
    document.getElementById("quiz-score").textContent = `You got ${score} of ${all.length}. ${score === all.length ? "Perfect score! " : ""}Lesson finished.`;
    const done = lessonDone();
    done.add(l.id);
    store.set("lessonsDone", [...done]);
  }
}

function categoryGrid() {
  return `<div class="grid">${DB.categories.map((c) => {
    const n = DB.animals.filter((a) => a.cat === c.id).length;
    return `<a class="tile" href="#/cat/${c.id}"><span class="wm" aria-hidden="true">${c.emoji}</span><b>${esc(c.name)}</b><small>${plural(n, "animal")}</small></a>`;
  }).join("")}</div>`;
}

function notFound() {
  return { title: "Not found", back: true, html: `<div class="empty"><h3>Not found</h3>That page doesn't exist.</div>` };
}

function renderSearch(q) {
  const box = document.getElementById("results");
  q = q.trim().toLowerCase();
  if (q.length < 2) {
    box.innerHTML = `<div class="empty"><h3>Search ${plural(DB.animals.length, "animal")} and ${DB.facts.length.toLocaleString()} facts</h3>Type an animal to open its page and every stored fact, or search any word.</div>`;
    return;
  }
  const terms = q.split(/\s+/);
  const animalHits = DB.animals.map((a, i) => i).filter((i) => {
    const a = DB.animals[i];
    const hay = (a.name + " " + a.sci + " " + a.countries.join(" ")).toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
  const factHits = DB.facts.map((f, i) => i).filter((i) => {
    const f = DB.facts[i];
    const hay = (f[2] + " " + (f[5] || "") + " " + DB.animals[f[1]].name).toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
  box.innerHTML = (animalHits.length ? `<h3 class="section-title">Animals</h3><div class="list">${animalHits.slice(0, 30).map(animalRow).join("")}</div>` : "")
    + (factHits.length ? `<h3 class="section-title">${plural(factHits.length, "fact")}</h3>${pagedFacts(factHits)}` : "")
    + (!animalHits.length && !factHits.length ? `<div class="empty"><h3>No matches</h3>Try another word.</div>` : "");
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

function randomPool(kind, key) {
  const ids = DB.animals.map((a, i) => i).filter((i) => {
    const a = DB.animals[i];
    if (kind === "cat") return a.cat === key;
    if (kind === "region") return a.regions.includes(key);
    if (kind === "country") return a.countries.includes(decodeURIComponent(key));
    return true;
  });
  return ids.flatMap((i) => factsOf(i));
}

// ---------- router ----------
function route() {
  if (!DB) return;
  const hash = location.hash.replace(/^#\/?/, "") || "today";
  const [name, ...args] = hash.split("/");
  const view = views[name] ? views[name](...args) : notFound();
  $title.textContent = view.title;
  document.title = view.title === "Wild Facts" ? "Wild Facts" : `${view.title} · Wild Facts`;
  $back.hidden = !view.back;
  $view.innerHTML = view.html;
  pagedFacts.state = Object.fromEntries(Object.entries(pagedFacts.state).filter(([id]) => document.getElementById(id)));
  const tabFor = { cat: "explore", animal: "explore", region: "world", country: "world", settings: "today" };
  const tab = tabFor[name] || name;
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
  if (view.after) view.after();
  window.scrollTo(0, 0);
}

$back.addEventListener("click", () => (history.length > 1 ? history.back() : (location.hash = "#/today")));
window.addEventListener("hashchange", route);

function animateViewBox(svg, to) {
  const from = svg.getAttribute("viewBox").split(" ").map(Number);
  const t0 = performance.now(), dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 600;
  const step = (now) => {
    const k = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
    svg.setAttribute("viewBox", from.map((v, i) => (v + (to[i] - v) * e).toFixed(1)).join(" "));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
document.addEventListener("click", (e) => {
  const c = e.target.closest?.(".rm-hit");
  if (c && DB.countries[c.dataset.country]) location.hash = `#/country/${enc(c.dataset.country)}`;
});
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.photo) openPhoto(t.dataset.photo);
  else if (t.dataset.fav) toggleFav(t.dataset.fav, t);
  else if (t.dataset.share) shareFact(+t.dataset.share); else if (t.hasAttribute("data-random")) {
    const pool = t.dataset.kind ? randomPool(t.dataset.kind, t.dataset.random) : null;
    const slot = document.getElementById("random-slot");
    slot.innerHTML = factCard(randomIndex(pool));
    slot.firstElementChild.classList.add("fade");
  } else if (t.dataset.more) moreFacts(t.dataset.more);
  else if (t.hasAttribute("data-mapzoom")) {
    const svg = t.parentElement.querySelector("svg");
    const out = t.dataset.out !== "1";
    animateViewBox(svg, (out ? svg.dataset.world : svg.dataset.vb).split(" ").map(Number));
    t.dataset.out = out ? "1" : "0";
    t.textContent = out ? "Zoom back in" : "Show whole world";
  }
  else if (t.dataset.quiz) answerQuiz(t);
  else if (t.dataset.jump) document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: "smooth", block: "start" });
  else if (t.dataset.copy) { await copy(t.dataset.copy); toast("Address copied"); }
  else if (t.dataset.pickTheme) {
    applyTheme(t.dataset.pickTheme);
    store.set("theme", t.dataset.pickTheme);
    document.querySelectorAll("[data-pick-theme]").forEach((b) => {
      const on = b.dataset.pickTheme === t.dataset.pickTheme;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
    });
    toast(`${THEMES.find((x) => x.id === t.dataset.pickTheme).name} theme`);
  } else if (t.hasAttribute("data-reset")) { seen = new Set(); store.set("seen", []); toast("Reading count reset"); }
});

// ---------- sharing ----------
// Shares the fact with the animal's photo attached when the device supports it.
// Uses the sharper iNaturalist photo when online, else the saved thumbnail as a JPEG.
const shareFiles = new Map();
async function photoFile(a) {
  if (!a.ph) return null;
  if (shareFiles.has(a.id)) return shareFiles.get(a.id);
  const name = a.name.replace(/[^\w-]+/g, "-").toLowerCase();
  let blob = null;
  if (navigator.onLine !== false) {
    for (const ext of isURL(a.ph[2]) ? [a.ph[4]] : ["jpg", "jpeg", "png"]) {
      try {
        const r = await fetch(medURL(a.ph[2], ext), { signal: AbortSignal.timeout(2500) });
        if (r.ok) { blob = await r.blob(); break; }
      } catch { break; }
    }
  }
  if (!blob) {
    try {
      const img = new Image();
      img.src = `images/a/${a.id}.webp`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0);
      blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.9));
    } catch { blob = null; }
  }
  const type = blob?.type || "image/jpeg";
  const file = blob ? new File([blob], `${name}.${type.includes("png") ? "png" : "jpg"}`, { type }) : null;
  shareFiles.set(a.id, file);
  return file;
}

// Start preparing the photo the moment a finger touches Share, so the share sheet opens fast.
document.addEventListener("pointerdown", (e) => {
  const b = e.target.closest("[data-share]");
  if (b) photoFile(fact(+b.dataset.share).animal);
}, { passive: true });

async function shareFact(i) {
  const f = fact(i);
  const text = `${f.animal.name}: ${f.t}${f.e ? "\n\n" + f.e : ""}`;
  if (!navigator.share) { await copy(text); toast("Copied to clipboard"); return; }
  const file = await photoFile(f.animal);
  const data = file && navigator.canShare?.({ files: [file] }) ? { title: "Wild Fact", text, files: [file] } : { title: "Wild Fact", text };
  try {
    await navigator.share(data);
  } catch (e) {
    // Some browsers only allow sharing straight after a tap; the photo is ready now, so a second tap works.
    if (e.name === "NotAllowedError" && data.files) toast("Photo ready, tap Share again");
  }
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
  }
}

// ---------- boot ----------
(async function boot() {
  applyTheme(currentTheme());
  if ("serviceWorker" in navigator) {
    // Always check for a new version of the app; once it takes over, reload so it shows right away.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
  }
  try {
    const res = await fetch("data/facts.json");
    DB = prepare(await res.json());
    route();
  } catch (err) {
    $view.innerHTML = `<div class="empty"><h3>Couldn't load the facts</h3>Check your connection and reopen the app.</div>`;
  }
})();
