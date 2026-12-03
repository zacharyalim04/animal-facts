"use strict";

const $view = document.getElementById("view");
const $title = document.getElementById("title");
const $back = document.getElementById("back");
const TZ = "America/Los_Angeles";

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

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 1800);
}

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
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return p; // YYYY-MM-DD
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
function toggleFav(id, btn) {
  if (favs.has(id)) { favs.delete(id); toast("Removed from Saved"); }
  else { favs.add(id); toast("Saved 💖"); }
  store.set("favs", [...favs]);
  if (btn) { btn.classList.toggle("on", favs.has(id)); btn.textContent = favs.has(id) ? "💖 Saved" : "🤍 Save"; }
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

// ---------- components ----------
function factCard(i, { hero = false, label = "", showAnimal = true } = {}) {
  const f = fact(i);
  markSeen(f.id);
  const fav = favs.has(f.id);
  const btns = `
    <div class="actions">
      <button class="chip-btn ${fav ? "on" : ""}" data-fav="${f.id}">${fav ? "💖 Saved" : "🤍 Save"}</button>
      <button class="chip-btn" data-share="${i}">📤 Share</button>
    </div>`;
  if (hero) {
    return `<section class="card hero pop">
      <span class="tag">${esc(label)}</span>
      <div class="big">${f.animal.emoji}</div>
      <a class="name" href="#/animal/${f.animal.id}">${esc(f.animal.name)} ›</a>
      <p class="text">${esc(f.t)}</p>
      <div class="src">${sourceLine(f)}</div>
      ${btns}
    </section>`;
  }
  const cat = catById(f.animal.cat);
  return `<article class="card fact">
    ${showAnimal ? `<div class="head">
      <div class="emoji">${f.animal.emoji}</div>
      <div><a class="name" href="#/animal/${f.animal.id}">${esc(f.animal.name)}</a>
      <div class="meta">${cat.emoji} ${esc(cat.name)}</div></div>
    </div>` : ""}
    <p class="text">${esc(f.t)}</p>
    <div class="src">${sourceLine(f)}</div>
    ${btns}
  </article>`;
}

function animalRow(ai) {
  const a = DB.animals[ai];
  return `<a class="row" href="#/animal/${a.id}">
    <span class="e">${a.emoji}</span>
    <span class="info"><b>${esc(a.name)}</b><small>${plural(factsOf(ai).length, "fact")} · ${esc(a.countries.slice(0, 3).join(", "))}${a.countries.length > 3 ? "…" : ""}</small></span>
    <span class="chev">›</span></a>`;
}

function pagedFacts(indices, pageSize = 20) {
  // Renders a list of fact cards with a "show more" button.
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
  if (h < 5) return ["Night owl mode 🦉", "The nocturnal animals are wide awake too."];
  if (h < 12) return ["Good morning! ☀️", "Rise and shine like a sunbathing lizard."];
  if (h < 17) return ["Good afternoon! 🌤️", "Perfect time for a fact break."];
  if (h < 21) return ["Good evening! 🌙", "The fireflies are just getting started."];
  return ["Sweet dreams soon 💤", "Did you know sea otters hold hands while they sleep?"];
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
    const [g, sub] = greeting();
    const streak = updateStreak();
    const fod = factOfDayIndex();
    const install = !isStandalone() && /iphone|ipad|ipod/i.test(navigator.userAgent)
      ? `<div class="card"><b>📲 Put Wild Facts on your Home Screen</b>
         <p class="muted">Tap the <b>Share</b> button in Safari, then <b>Add to Home Screen</b>. It works offline once added!</p></div>`
      : "";
    return {
      title: "Wild Facts",
      html: `
      <div class="greet"><h2>${g}</h2><p>${sub}</p></div>
      ${factCard(fod, { hero: true, label: "⭐ Fact of the Day" })}
      <button class="primary" data-random>🎲 Surprise me with a fact!</button>
      <div id="random-slot"></div>
      ${install}
      <div class="stats">
        <div class="card stat"><b>${DB.facts.length.toLocaleString()}</b><span>facts</span></div>
        <div class="card stat"><b>${seen.size.toLocaleString()}</b><span>discovered</span></div>
        <div class="card stat"><b>${streak}🔥</b><span>day streak</span></div>
      </div>
      <h3 class="section-title">Pick a critter crew</h3>
      ${categoryGrid()}
      <h3 class="section-title">Explore the world</h3>
      <div class="chips">${DB.regions.map((r) => `<a class="chip" href="#/region/${r.id}">${r.emoji} ${esc(r.name)}</a>`).join("")}</div>
      <a class="card row" href="#/settings"><span class="e">🔔</span><span class="info"><b>Get facts at 8am, 2pm & 8pm</b><small>Set up your daily fact notifications</small></span><span class="chev">›</span></a>
      `,
    };
  },

  explore() {
    return { title: "Animals", html: `<div class="greet"><h2>Choose your crew</h2><p>${plural(DB.animals.length, "animal")} to meet</p></div>${categoryGrid()}` };
  },

  cat(id) {
    const c = catById(id);
    if (!c) return notFound();
    const list = DB.animals.map((a, i) => i).filter((i) => DB.animals[i].cat === id).sort((x, y) => DB.animals[x].name.localeCompare(DB.animals[y].name));
    const pool = list.flatMap((i) => factsOf(i));
    return {
      title: `${c.emoji} ${c.name}`,
      back: true,
      html: `
      <button class="primary" data-random="${id}" data-kind="cat">🎲 Random ${esc(c.name.toLowerCase())} fact</button>
      <div id="random-slot"></div>
      <p class="muted">${plural(list.length, "animal")} · ${plural(pool.length, "fact")}</p>
      <div class="list">${list.map(animalRow).join("")}</div>`,
    };
  },

  world() {
    return {
      title: "World",
      html: `<div class="greet"><h2>Where in the wild?</h2><p>Pick a region, then a country</p></div>
      <div class="grid">${DB.regions.map((r) => {
        const n = DB.animals.filter((a) => a.regions.includes(r.id)).length;
        return `<a class="tile" href="#/region/${r.id}"><span class="e">${r.emoji}</span><b>${esc(r.name)}</b><small>${plural(n, "animal")}</small></a>`;
      }).join("")}</div>
      <h3 class="section-title">All countries & places</h3>
      <div class="chips" style="flex-wrap:wrap">${Object.keys(DB.countries).sort().map((c) => `<a class="chip" href="#/country/${enc(c)}">${esc(c)}</a>`).join("")}</div>`,
    };
  },

  region(id) {
    const r = regionById(id);
    if (!r) return notFound();
    const list = DB.animals.map((a, i) => i).filter((i) => DB.animals[i].regions.includes(id)).sort((x, y) => DB.animals[x].name.localeCompare(DB.animals[y].name));
    const countries = [...new Set(list.flatMap((i) => DB.animals[i].countries))].sort();
    return {
      title: `${r.emoji} ${r.name}`,
      back: true,
      html: `
      <button class="primary" data-random="${id}" data-kind="region">🎲 Random fact from ${esc(r.name)}</button>
      <div id="random-slot"></div>
      <h3 class="section-title">Countries & places</h3>
      <div class="chips" style="flex-wrap:wrap">${countries.map((c) => `<a class="chip" href="#/country/${enc(c)}">${esc(c)}</a>`).join("")}</div>
      <h3 class="section-title">${plural(list.length, "animal")}</h3>
      <div class="list">${list.map(animalRow).join("")}</div>`,
    };
  },

  country(name) {
    name = decodeURIComponent(name);
    const set = DB.countries[name];
    if (!set) return notFound();
    const list = [...set].sort((x, y) => DB.animals[x].name.localeCompare(DB.animals[y].name));
    return {
      title: `📍 ${name}`,
      back: true,
      html: `
      <button class="primary" data-random="${enc(name)}" data-kind="country">🎲 Random fact from ${esc(name)}</button>
      <div id="random-slot"></div>
      <h3 class="section-title">${plural(list.length, "animal")}</h3>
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
      <section class="card animal-hero pop">
        <div class="big">${a.emoji}</div>
        <h2>${esc(a.name)}</h2>
        <div><a class="pill" href="#/cat/${c.id}">${c.emoji} ${esc(c.name)}</a>
        ${a.regions.map((r) => `<a class="pill" href="#/region/${r}">${regionById(r).emoji} ${esc(regionById(r).name)}</a>`).join("")}</div>
        <div style="margin-top:6px">${a.countries.map((n) => `<a class="pill" href="#/country/${enc(n)}">📍 ${esc(n)}</a>`).join("")}</div>
        <p class="src" style="margin-top:12px">Read more: ${a.src.map((k) => sourceLink(k, a)).join(" · ")}</p>
      </section>
      ${factsOf(ai).map((i) => factCard(i, { showAnimal: false })).join("")}`,
    };
  },

  search() {
    return {
      title: "Search",
      html: `<input class="search" id="q" type="search" placeholder="Try “octopus”, “Japan”, “hearts”…" autocomplete="off" value="${esc(store.get("lastq", ""))}">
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
        ? `<p class="muted">${plural(list.length, "saved fact")}</p>${pagedFacts(list)}`
        : `<div class="empty"><span class="e">💖</span>Tap <b>Save</b> on any fact and it will live here, even offline.</div>`,
    };
  },

  settings() {
    const url = new URL("facts.txt", location.href).href;
    return {
      title: "Notifications",
      back: true,
      html: `
      <section class="card guide">
        <h3>🔔 Fun facts at 8am, 2pm & 8pm</h3>
        <div class="times"><div>☀️ 8:00<small>AM</small></div><div>🌤️ 2:00<small>PM</small></div><div>🌙 8:00<small>PM</small></div></div>
        <p class="muted">iPhone web apps can't schedule their own alerts, so we use Apple's built-in <b>Shortcuts</b> app. Set it up once (about 3 minutes) and you'll get a random fact from the ${DB.facts.length.toLocaleString()}-fact bank three times a day.</p>
      </section>
      <section class="card guide">
        <h3>Step 1 · Build the shortcut</h3>
        <ol>
          <li>Open the <b>Shortcuts</b> app → <b>Shortcuts</b> tab → tap <b>+</b>. Name it <b>Wild Fact</b>.</li>
          <li>Add the action <b>Get Contents of URL</b> and paste this address:
            <code class="copybox" id="facturl">${esc(url)}</code>
            <button class="chip-btn" data-copy="${esc(url)}">📋 Copy address</button></li>
          <li>Add <b>Split Text</b> → set it to split by <b>New Lines</b>.</li>
          <li>Add <b>Get Item from List</b> → change “First Item” to <b>Random Item</b>.</li>
          <li>Add <b>Show Notification</b> → tap the text, then pick the <b>Item from List</b> variable. Change the title to <b>🐾 Wild Fact</b>.</li>
          <li>Tap ▶︎ to test it. Allow notifications when asked.</li>
        </ol>
      </section>
      <section class="card guide">
        <h3>Step 2 · Schedule it 3 times a day</h3>
        <ol>
          <li>In Shortcuts, open the <b>Automation</b> tab → <b>+</b> → <b>Time of Day</b>.</li>
          <li>Choose <b>8:00 AM</b>, <b>Daily</b>, then select <b>Run Immediately</b> and turn <b>Notify When Run</b> off.</li>
          <li>Tap <b>Next</b> and pick your <b>Wild Fact</b> shortcut.</li>
          <li>Repeat for <b>2:00 PM</b> and <b>8:00 PM</b>.</li>
        </ol>
        <p class="muted">Times follow your iPhone's clock. Set to Pacific time, they arrive at 8am, 2pm and 8pm PT. You need an internet connection for the notification. Everything else in the app works offline.</p>
      </section>
      <section class="card guide">
        <h3>📚 Where the facts come from</h3>
        <p class="muted">Each animal lists its sources. The links search that organization's own site for the animal:</p>
        <p>${Object.values(DB.sources).map((s) => `<span class="pill">${esc(s.name)}</span>`).join(" ")}</p>
      </section>
      <section class="card guide">
        <h3>🧹 Your data</h3>
        <p class="muted">Saved facts, your streak and your discovered count stay on this phone only.</p>
        <button class="chip-btn" data-reset>Reset discovered count</button>
      </section>`,
    };
  },
};

function categoryGrid() {
  return `<div class="grid">${DB.categories.map((c) => {
    const n = DB.animals.filter((a) => a.cat === c.id).length;
    return `<a class="tile colored" style="background:${c.color}" href="#/cat/${c.id}"><span class="e">${c.emoji}</span><b>${esc(c.name)}</b><small>${plural(n, "animal")}</small></a>`;
  }).join("")}</div>`;
}

function notFound() {
  return { title: "Hmm…", back: true, html: `<div class="empty"><span class="e">🙈</span>We couldn't find that one.</div>` };
}

function renderSearch(q) {
  const box = document.getElementById("results");
  q = q.trim().toLowerCase();
  if (q.length < 2) {
    box.innerHTML = `<div class="empty"><span class="e">🔎</span>Search ${DB.facts.length.toLocaleString()} facts by animal, country or any word.</div>`;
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
    const a = DB.animals[f[1]];
    const hay = (f[2] + " " + a.name).toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
  box.innerHTML = (animalHits.length ? `<h3 class="section-title">Animals</h3><div class="list">${animalHits.slice(0, 30).map(animalRow).join("")}</div>` : "")
    + (factHits.length ? `<h3 class="section-title">${plural(factHits.length, "fact")}</h3>${pagedFacts(factHits)}` : "")
    + (!animalHits.length && !factHits.length ? `<div class="empty"><span class="e">🦥</span>No matches yet. Try another word!</div>` : "");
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
  if (!route.keepScroll) window.scrollTo(0, 0);
}

$back.addEventListener("click", () => (history.length > 1 ? history.back() : (location.hash = "#/today")));
window.addEventListener("hashchange", route);

document.addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.fav) toggleFav(t.dataset.fav, t);
  else if (t.dataset.share) {
    const f = fact(+t.dataset.share);
    const text = `${f.animal.emoji} ${f.animal.name}: ${f.t}`;
    if (navigator.share) { try { await navigator.share({ title: "Wild Fact", text }); } catch {} }
    else { await copy(text); toast("Copied to clipboard"); }
  } else if (t.hasAttribute("data-random")) {
    const pool = t.dataset.kind ? randomPool(t.dataset.kind, t.dataset.random) : null;
    const slot = document.getElementById("random-slot");
    slot.innerHTML = factCard(randomIndex(pool));
    slot.firstElementChild.classList.add("pop");
  } else if (t.dataset.more) moreFacts(t.dataset.more);
  else if (t.dataset.copy) { await copy(t.dataset.copy); toast("Address copied 📋"); }
  else if (t.hasAttribute("data-reset")) { seen = new Set(); store.set("seen", []); toast("Reset!"); }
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
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  try {
    const res = await fetch("data/facts.json");
    DB = prepare(await res.json());
    route();
  } catch (err) {
    $view.innerHTML = `<div class="empty"><span class="e">🙈</span>Couldn't load the facts. Check your connection and reopen the app.</div>`;
  }
})();
