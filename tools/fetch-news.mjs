// Fetch animal news headlines from major outlets' RSS feeds into data/news.json.
// Runs every 3 hours from .github/workflows/news.yml. No dependencies.
//
// Keeps only stories from the past 7 days, newest first. Each story stores the
// headline, a one-sentence teaser, the outlet, the date, a link to the article
// and (when the feed provides one) the outlet's own thumbnail URL. If a headline
// names an animal in the app, the story also links to that animal's page.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const WEEK = 7 * 24 * 3600 * 1000;
const MAX_ITEMS = 120;
const PER_SOURCE = 30;

// focus: true for wildlife-only feeds (any animal word is enough);
// false for general science feeds (the headline itself must be about animals).
const FEEDS = [
  { src: "Mongabay", url: "https://news.mongabay.com/feed/", focus: true },
  { src: "The Guardian", url: "https://www.theguardian.com/environment/wildlife/rss", focus: true },
  { src: "BBC News", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", focus: false },
  { src: "ScienceDaily", url: "https://www.sciencedaily.com/rss/plants_animals/animals.xml", focus: true },
  { src: "Phys.org", url: "https://phys.org/rss-feed/biology-news/plants-animals/", focus: true },
  { src: "Smithsonian", url: "https://www.smithsonianmag.com/rss/science-nature/", focus: false },
  { src: "Live Science", url: "https://www.livescience.com/feeds/all", focus: false },
  { src: "New Scientist", url: "https://www.newscientist.com/subject/life/feed/", focus: false },
  { src: "NPR", url: "https://feeds.npr.org/1025/rss.xml", focus: false },
];
// For local testing: NEWS_TEST_FEED=http://localhost:port/feed.xml node tools/fetch-news.mjs
if (process.env.NEWS_TEST_FEED) FEEDS.splice(0, FEEDS.length, { src: "Test", url: process.env.NEWS_TEST_FEED, focus: false });

// ---------- animal vocabulary ----------
const db = JSON.parse(readFileSync("data/facts.json", "utf8"));
const animals = Array.isArray(db.animals) ? db.animals : Object.values(db.animals);
const GENERIC = /\b(animals?|wildlife|species|mammals?|birds?|reptiles?|amphibians?|insects?|fish(es)?|marine life|predators?|prey|zoo|endangered species|extinct|poach\w*|biodiversity|habitat loss)\b/i;
// Animal names that are also common words, or too vague, to count on their own.
const SKIP = new Set(["sole", "ling", "chub", "asp", "permit", "drum", "dace", "roach", "rudd", "ruffe", "tench", "bream",
  "pollock", "whiting", "hake", "smelt", "gar", "skate", "ray", "seal", "kite", "swift", "crane", "jay", "robin",
  "martin", "rail", "tit", "bat", "duck", "turkey", "bug", "monarch", "admiral", "emperor", "king", "queen", "ruff",
  "dory", "grunt", "jack", "puffer", "angel", "devil", "ghost", "bobcat", "cobra", "mustang", "jaguar", "puma", "viper"]);
const names = [];
for (const a of animals) {
  const full = a.name.toLowerCase();
  if (full.length >= 4 && !SKIP.has(full)) names.push([full, a.id]);
}
names.sort((x, y) => y[0].length - x[0].length); // longest first, so "snow leopard" beats "leopard"
// Hand-picked animal words, safe in any headline.
const CURATED = ["whale", "dolphin", "porpoise", "shark", "elephant", "tiger", "lion", "leopard", "cheetah", "bear", "wolf", "wolves",
  "bee", "wasp", "butterfly", "butterflies", "frog", "toad", "salamander", "newt", "turtle", "tortoise", "coral", "octopus",
  "octopuses", "squid", "penguin", "gorilla", "chimpanzee", "chimp", "bonobo", "orangutan", "rhino", "rhinoceros", "giraffe",
  "zebra", "hippo", "koala", "kangaroo", "wallaby", "wallabies", "otter", "owl", "eagle", "hawk", "falcon", "vulture", "parrot",
  "songbird", "seabird", "bird", "snake", "python", "viper", "lizard", "gecko", "iguana", "crocodile", "alligator", "spider",
  "scorpion", "ant", "beetle", "moth", "insect", "salmon", "trout", "tuna", "cod", "crab", "lobster", "shrimp", "krill", "jellyfish",
  "deer", "moose", "elk", "reindeer", "caribou", "bison", "fox", "foxes", "monkey", "ape", "primate", "lemur", "rodent", "squirrel",
  "mouse", "mice", "rat", "hedgehog", "porcupine", "bat", "badger", "beaver", "seal", "walrus", "manatee", "dugong", "panda",
  "sloth", "armadillo", "pangolin", "hyena", "jaguar", "puma", "cougar", "lynx", "starling", "sparrow", "pigeon", "crow", "raven",
  "albatross", "flamingo", "pelican", "heron", "stork", "crane", "swan", "goose", "geese", "duck", "hummingbird", "woodpecker",
  "dinosaur", "tyrannosaur", "pterosaur", "mammoth", "mosquito", "worm", "eel", "stingray", "seahorse", "clownfish",
  "orca", "narwhal", "camel", "llama", "horse", "donkey", "dog", "cat", "cattle", "cow", "pig", "sheep", "goat", "chicken", "poultry"];
const plainRe = (list) => new RegExp(`\\b(${list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(e?s)?\\b`, "i");
// Strict: hand-picked words plus full animal names (for general science feeds).
const strictRe = plainRe([...CURATED, ...names.map(([n]) => n)]);
// Loose: also the last word of every animal name (for wildlife-only feeds).
const lastWords = animals.map((a) => a.name.toLowerCase().split(/[\s-]+/).pop().replace(/s$/, "")).filter((w) => w.length >= 3 && !SKIP.has(w));
const looseRe = plainRe([...CURATED, ...lastWords]);

function aboutAnimals(title, summary, focus) {
  if (strictRe.test(title) || GENERIC.test(title)) return true;
  return focus && (looseRe.test(title) || looseRe.test(summary) || GENERIC.test(summary));
}
function matchAnimal(title) {
  const t = title.toLowerCase();
  for (const [n, id] of names) {
    const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(e?s)?\\b`);
    if (re.test(t)) return id;
  }
  return null;
}

// ---------- tiny RSS/Atom parser ----------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–" };
function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}
const strip = (s) => decode(decode(s).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
}
function attr(block, name, a) {
  const m = block.match(new RegExp(`<${name}\\b[^>]*\\b${a}="([^"]+)"`, "i"));
  return m ? decode(m[1]) : "";
}
function teaser(text) {
  if (!text) return "";
  const first = text.match(/^(.{40,220}?[.!?])(\s|$)/);
  let s = first ? first[1] : text;
  if (s.length > 200) s = s.slice(0, 197).replace(/\s+\S*$/, "") + "…";
  return s;
}
function parse(xml, feed) {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  return blocks.map((b) => {
    const title = strip(tag(b, "title"));
    let link = strip(tag(b, "link")) || attr(b, "link", "href");
    const date = new Date(strip(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date")));
    const desc = tag(b, "description") || tag(b, "summary") || tag(b, "content");
    const img = attr(b, "media:thumbnail", "url") || attr(b, "media:content", "url")
      || (/image\//.test(attr(b, "enclosure", "type")) ? attr(b, "enclosure", "url") : "")
      || ((decode(desc).match(/<img[^>]+src="([^"]+)"/i) || [])[1] || "");
    return { t: title, s: teaser(strip(desc)), u: link, src: feed.src, d: isNaN(date) ? null : date.toISOString(), img: /^https:\/\//.test(img) ? img : "" };
  }).filter((x) => x.t && /^https?:\/\//.test(x.u) && x.d);
}

// ---------- run ----------
const now = Date.now();
const old = existsSync("data/news.json") ? JSON.parse(readFileSync("data/news.json", "utf8")).items || [] : [];
const fresh = [];
for (const feed of FEEDS) {
  try {
    const res = await fetch(feed.url, { headers: { "User-Agent": "WildFactsNews/1.0 (RSS reader)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = parse(await res.text(), feed).filter((x) => aboutAnimals(x.t, x.s, feed.focus));
    console.log(`${feed.src}: ${items.length} animal stories`);
    fresh.push(...items);
  } catch (e) {
    console.log(`${feed.src}: failed (${e.message}), keeping earlier stories`);
  }
}

// Merge with earlier runs (so a failing feed doesn't empty the list), drop duplicates,
// keep the past week, newest first, and cap each outlet so no single one dominates.
const key = (x) => x.t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const seen = new Set();
const focusOf = Object.fromEntries(FEEDS.map((f) => [f.src, f.focus]));
const merged = [...fresh, ...old.filter((x) => x.src in focusOf && aboutAnimals(x.t, x.s, focusOf[x.src]))]
  .filter((x) => now - Date.parse(x.d) < WEEK && Date.parse(x.d) <= now + 3600e3)
  .sort((a, b) => Date.parse(b.d) - Date.parse(a.d))
  .filter((x) => { const k = key(x); const u = x.u.split("?")[0]; if (seen.has(k) || seen.has(u)) return false; seen.add(k); seen.add(u); return true; });
const perSource = {};
const items = merged.filter((x) => (perSource[x.src] = (perSource[x.src] || 0) + 1) <= PER_SOURCE).slice(0, MAX_ITEMS)
  .map((x) => ({ ...x, a: matchAnimal(x.t) || undefined }));

writeFileSync("data/news.json", JSON.stringify({ updated: new Date(now).toISOString(), items }, null, 0) + "\n");
console.log(`saved ${items.length} stories from the past week`);
