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
  const [id, a, t, s] = DB.facts[i];
  return { i, id, animal: DB.animals[a], a, t, s };
};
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
  const n = DB.facts.length;
  const day = Math.round(Date.parse(dateStr + "T00:00:00Z") / 86400000);
  let step = 7919;
  while (gcd(step, n) !== 1) step += 2;
  return (((day * step) % n) + 3) % n;
}
const randomIndex = (pool) => (pool ? pool[Math.floor(Math.random() * pool.length)] : Math.floor(Math.random() * DB.facts.length));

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
function factCard(i, { hero = false, label = "", showAnimal = true } = {}) {
  const f = fact(i);
  markSeen(f.id);
  const btns = `<div class="actions">${saveBtn(f.id)}<button class="chip-btn" data-share="${i}">${icon("share")}Share</button></div>`;
  const cat = catById(f.animal.cat);
  if (hero) {
    return `<section class="card hero fade">
      <div class="label">${esc(label)}</div>
      <a class="name" href="#/animal/${f.animal.id}">${esc(f.animal.name)}</a>
      <div class="meta">${esc(cat.name)} · ${esc(placeLine(f.animal))}</div>
      <p class="text">${esc(f.t)}</p>
      <div class="src">${sourceLine(f)}</div>
      ${btns}
    </section>`;
  }
  return `<article class="card fact">
    ${showAnimal ? `<div class="head">
      <span class="stamp" aria-hidden="true">${f.animal.emoji}</span>
      <div><a class="name" href="#/animal/${f.animal.id}">${esc(f.animal.name)}</a>
      <div class="meta">${esc(cat.name)}</div></div>
    </div>` : ""}
    <p class="text">${esc(f.t)}</p>
    <div class="src">${sourceLine(f)}</div>
    ${btns}
  </article>`;
}

function animalRow(ai) {
  const a = DB.animals[ai];
  return `<a class="row" href="#/animal/${a.id}">
    <span class="stamp" aria-hidden="true">${a.emoji}</span>
    <span class="info"><b>${esc(a.name)}</b><small>${plural(factsOf(ai).length, "fact")} · ${esc(a.countries.slice(0, 3).join(", "))}${a.countries.length > 3 ? "…" : ""}</small></span>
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
      ${factCard(factOfDayIndex(), { hero: true, label: "Fact of the day" })}
      <button class="primary" data-random>${icon("shuffle")}Another fact</button>
      <div id="random-slot"></div>
      ${install}
      <div class="stats">
        <div class="card stat"><b>${DB.facts.length.toLocaleString()}</b><span>facts</span></div>
        <div class="card stat"><b>${seen.size.toLocaleString()}</b><span>read so far</span></div>
        <div class="card stat"><b>${streak}</b><span>day streak</span></div>
      </div>
      <h3 class="section-title">Browse by group</h3>
      ${categoryGrid()}
      <h3 class="section-title">Browse by region</h3>
      <div class="chips">${DB.regions.map((r) => `<a class="chip" href="#/region/${r.id}">${esc(r.name)}</a>`).join("")}</div>
      <a class="card row" href="#/settings"><span class="stamp" style="filter:none">${icon("bell")}</span><span class="info"><b>Daily facts at 8am, 2pm and 8pm</b><small>Notifications, themes and more</small></span><span class="chev">${icon("chev")}</span></a>
      `,
    };
  },

  explore() {
    return { title: "Animals", html: `<div class="greet"><h2>Animal groups</h2><p>${plural(DB.animals.length, "animal")}, ${DB.facts.length.toLocaleString()} facts</p></div>${categoryGrid()}` };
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
    const c = catById(a.cat);
    return {
      title: a.name,
      back: true,
      html: `
      <section class="card hero animal-hero fade">
        <div class="label">${esc(c.name)} · ${plural(factsOf(ai).length, "fact")}</div>
        <h2>${esc(a.name)}</h2>
        <div class="pills">
          <a class="pill" href="#/cat/${c.id}">${esc(c.name)}</a>
          ${a.regions.map((r) => `<a class="pill" href="#/region/${r}">${esc(regionById(r).name)}</a>`).join("")}
          ${a.countries.map((n) => `<a class="pill" href="#/country/${enc(n)}">${esc(n)}</a>`).join("")}
        </div>
        <p class="src" style="margin:14px 0 0">Read more: ${a.src.map((k) => sourceLink(k, a)).join(" · ")}</p>
      </section>
      ${factsOf(ai).map((i) => factCard(i, { showAnimal: false })).join("")}`,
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
    const url = new URL("facts.txt", location.href).href;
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
        <p class="muted">Web apps on iPhone can't schedule their own notifications, so this uses Apple's <b>Shortcuts</b> app. It takes about three minutes to set up, then you'll get a random fact from all ${DB.facts.length.toLocaleString()} three times a day.</p>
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
    box.innerHTML = `<div class="empty"><h3>Search ${DB.facts.length.toLocaleString()} facts</h3>Search by animal, country or any word.</div>`;
    return;
  }
  const terms = q.split(/\s+/);
  const animalHits = DB.animals.map((a, i) => i).filter((i) => {
    const a = DB.animals[i];
    const hay = (a.name + " " + a.countries.join(" ")).toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
  const factHits = DB.facts.map((f, i) => i).filter((i) => {
    const f = DB.facts[i];
    const hay = (f[2] + " " + DB.animals[f[1]].name).toLowerCase();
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

document.addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.fav) toggleFav(t.dataset.fav, t);
  else if (t.dataset.share) {
    const f = fact(+t.dataset.share);
    const text = `${f.animal.name}: ${f.t}`;
    if (navigator.share) { try { await navigator.share({ title: "Wild Fact", text }); } catch {} }
    else { await copy(text); toast("Copied to clipboard"); }
  } else if (t.hasAttribute("data-random")) {
    const pool = t.dataset.kind ? randomPool(t.dataset.kind, t.dataset.random) : null;
    const slot = document.getElementById("random-slot");
    slot.innerHTML = factCard(randomIndex(pool));
    slot.firstElementChild.classList.add("fade");
  } else if (t.dataset.more) moreFacts(t.dataset.more);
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
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  try {
    const res = await fetch("data/facts.json");
    DB = prepare(await res.json());
    route();
  } catch (err) {
    $view.innerHTML = `<div class="empty"><h3>Couldn't load the facts</h3>Check your connection and reopen the app.</div>`;
  }
})();
