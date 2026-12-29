// Builds data/facts.json (used by the app) and facts.txt (used by the iPhone
// Shortcuts notifications) from the plain-text fact files in data/src/.
//
// Source file format (one file per category, e.g. data/src/mammals.txt):
//
//   # category: mammals
//   @ Giant Panda | 🐼 | asia | China | sdzoo, natgeo
//   - A fact about pandas.
//   - Another fact. [si]          <- optional per-fact source override
//
// Header fields: name | emoji | region keys | countries | source keys
//   @+ Giant Panda                 <- adds more facts to an animal defined earlier
//   ! Headline. | The full story, three sentences or more.   <- a "Mind-blowing" fact (depth 6)
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

const SOURCES = {
  natgeo: ["National Geographic", "nationalgeographic.com"],
  ngkids: ["National Geographic Kids", "kids.nationalgeographic.com"],
  si: ["Smithsonian's National Zoo & Conservation Biology Institute", "nationalzoo.si.edu"],
  smag: ["Smithsonian Magazine", "smithsonianmag.com"],
  sdzoo: ["San Diego Zoo Wildlife Alliance", "animals.sandiegozoo.org"],
  mbay: ["Monterey Bay Aquarium", "montereybayaquarium.org"],
  noaa: ["NOAA Fisheries", "fisheries.noaa.gov"],
  noaaocean: ["NOAA Ocean Service", "oceanservice.noaa.gov"],
  ap: ["Animal Planet", "animalplanet.com"],
  wwf: ["World Wildlife Fund", "worldwildlife.org"],
  bbc: ["BBC Earth & BBC Wildlife", "discoverwildlife.com"],
  ausmus: ["Australian Museum", "australian.museum"],
  nhm: ["Natural History Museum, London", "nhm.ac.uk"],
  amnh: ["American Museum of Natural History", "amnh.org"],
  cornell: ["Cornell Lab of Ornithology", "allaboutbirds.org"],
  audubon: ["National Audubon Society", "audubon.org"],
  usfws: ["U.S. Fish & Wildlife Service", "fws.gov"],
  nps: ["National Park Service", "nps.gov"],
  awf: ["African Wildlife Foundation", "awf.org"],
  britannica: ["Encyclopaedia Britannica", "britannica.com"],
  oceana: ["Oceana", "oceana.org"],
  woods: ["Woods Hole Oceanographic Institution", "whoi.edu"],
  mbari: ["Monterey Bay Aquarium Research Institute", "mbari.org"],
  floridamus: ["Florida Museum of Natural History", "floridamuseum.ufl.edu"],
  smithnh: ["Smithsonian National Museum of Natural History", "naturalhistory.si.edu"],
  rspb: ["RSPB", "rspb.org.uk"],
  zsl: ["Zoological Society of London", "zsl.org"],
  antarctica: ["British Antarctic Survey", "bas.ac.uk"],
  polar: ["Polar Bears International", "polarbearsinternational.org"],
  nwf: ["National Wildlife Federation", "nwf.org"],
};

const CATEGORIES = {
  mammals: ["Mammals", "🦁", "#ffd6a5"],
  "marine-mammals": ["Marine Mammals", "🐋", "#a0c4ff"],
  birds: ["Birds", "🦜", "#caffbf"],
  reptiles: ["Reptiles", "🦎", "#d0f4de"],
  amphibians: ["Amphibians", "🐸", "#b9fbc0"],
  fish: ["Fish & Sharks", "🐠", "#9bf6ff"],
  "sea-creatures": ["Sea Creatures", "🐙", "#bdb2ff"],
  bugs: ["Insects & Spiders", "🐞", "#ffc6ff"],
};

const REGIONS = {
  africa: ["Africa", "🌍"],
  asia: ["Asia", "🌏"],
  europe: ["Europe", "🏰"],
  "north-america": ["North America", "🌎"],
  "south-america": ["Central & South America", "🌴"],
  oceania: ["Australia & Oceania", "🦘"],
  polar: ["Arctic & Antarctic", "🧊"],
  oceans: ["Oceans of the World", "🌊"],
};

const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---- Scientific names (data/taxonomy/*.txt) ----
// Line format: Name in fact files | Scientific name | rank (blank = species) | what the name means | new display name (optional)
const TAX = new Map();
for (const file of readdirSync("data/taxonomy").filter((f) => f.endsWith(".txt")).sort()) {
  readFileSync(`data/taxonomy/${file}`, "utf8").split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const [name, sci, rank, ety, rename] = line.split("|").map((x) => (x ?? "").trim());
    if (!name || !sci || !ety) { console.error(`taxonomy/${file}:${i + 1} incomplete`); process.exit(1); }
    const key = slug(name);
    if (TAX.has(key)) { console.error(`taxonomy/${file}:${i + 1} duplicate ${name}`); process.exit(1); }
    TAX.set(key, { sci, rank: rank || "", ety, rename: rename || "" });
  });
}
const displayName = (n) => TAX.get(slug(n))?.rename || n;
const errors = [];
const animals = [];
const facts = [];
const seenText = new Set();
const seenAnimal = new Set();

for (const file of readdirSync("data/src").filter((f) => f.endsWith(".txt")).sort((a, b) => (/^zz/.test(a) - /^zz/.test(b)) || (a[0] === "x") - (b[0] === "x") || a.localeCompare(b))) {
  const lines = readFileSync(`data/src/${file}`, "utf8").split("\n");
  let cat = null;
  let cur = null;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const where = `${file}:${i + 1}`;
    if (!line) return;
    if (line.startsWith("# category:")) {
      cat = line.split(":")[1].trim();
      if (!CATEGORIES[cat]) errors.push(`${where} unknown category ${cat}`);
      return;
    }
    if (line.startsWith("#")) return;
    if (line.startsWith("@+")) {
      // "@+ Name" adds more facts to an animal defined earlier.
      const id = slug(displayName(line.slice(2).trim()));
      cur = animals.find((a) => a.id === id);
      if (!cur) errors.push(`${where} unknown animal to extend ${id}`);
      return;
    }
    if (line.startsWith("@")) {
      const parts = line.slice(1).split("|").map((p) => p.trim());
      if (parts.length !== 5) { errors.push(`${where} bad header`); return; }
      const [rawName, emoji, regs, countries, srcs] = parts;
      const tax = TAX.get(slug(rawName));
      if (!tax) errors.push(`${where} no scientific name for ${rawName}`);
      const name = displayName(rawName);
      let id = slug(name);
      if (seenAnimal.has(id)) errors.push(`${where} duplicate animal ${name}`);
      seenAnimal.add(id);
      const regions = regs.split(",").map((s) => s.trim()).filter(Boolean);
      regions.forEach((r) => REGIONS[r] || errors.push(`${where} unknown region ${r}`));
      const src = srcs.split(",").map((s) => s.trim()).filter(Boolean);
      src.forEach((s) => SOURCES[s] || errors.push(`${where} unknown source ${s}`));
      cur = { id, name, emoji, cat, sci: tax?.sci || "", rank: tax?.rank || "", ety: tax?.ety || "", regions, countries: countries.split(",").map((s) => s.trim()).filter(Boolean), src };
      animals.push(cur);
      return;
    }
    if (line.startsWith("-") || line.startsWith("!")) {
      if (!cur) { errors.push(`${where} fact before animal`); return; }
      const wild = line.startsWith("!");
      let text = line.slice(1).trim();
      let src = null;
      const m = text.match(/\s*\[([a-z]+)\]$/);
      if (m) {
        src = m[1];
        text = text.slice(0, m.index).trim();
        if (!SOURCES[src]) errors.push(`${where} unknown source ${src}`);
      }
      let story = "";
      if (wild) {
        const k = text.indexOf(" | ");
        if (k < 0) { errors.push(`${where} wild fact needs "Headline | story"`); return; }
        story = text.slice(k + 3).trim();
        text = text.slice(0, k).trim();
        if ((story.match(/[.!?]["”')]?(\s|$)/g) || []).length < 3) errors.push(`${where} wild fact story needs 3+ sentences`);
      }
      // A mind-blowing fact may share its headline with a short fact; the story makes it different.
      const key = (wild ? "!" : "") + text.toLowerCase();
      if (seenText.has(key)) errors.push(`${where} duplicate fact`);
      seenText.add(key);
      const id = createHash("sha1").update(cur.id + "|" + (wild ? "!" : "") + text).digest("hex").slice(0, 10);
      facts.push(wild ? { id, a: animals.indexOf(cur), t: text, s: src, e: story, d: 6 } : { id, a: animals.indexOf(cur), t: text, s: src });
      return;
    }
    errors.push(`${where} unrecognised line: ${line.slice(0, 40)}`);
  });
}

for (const [i, a] of animals.entries()) {
  if (!facts.some((f) => f.a === i)) errors.push(`no facts for ${a.name}`);
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

// ---- Depth: 1 (familiar) to 5 (deep cut); 6 (mind-blowing) is set by "!" lines ----
// Scored from how well-known the animal is and how specific the fact is,
// then split into five equal-sized bands.
const FAMOUS = new Set(`African Elephant,Asian Elephant,Giraffe,Lion,Cheetah,Leopard,Hippopotamus,Plains Zebra,White Rhinoceros,Black Rhinoceros,
Western Lowland Gorilla,Mountain Gorilla,Chimpanzee,Meerkat,Ring-tailed Lemur,Giant Panda,Red Panda,Bengal Tiger,Snow Leopard,Bornean Orangutan,
Gray Wolf,Brown Bear,Grizzly Bear,American Black Bear,Red Fox,European Hedgehog,Moose,Reindeer,Raccoon,North American Beaver,American Bison,
Brown-throated Sloth,Capybara,Llama,Alpaca,Jaguar,Red Kangaroo,Koala,Platypus,Tasmanian Devil,Common Wombat,Polar Bear,Blue Whale,Humpback Whale,
Orca,Bottlenose Dolphin,Sea Otter,Walrus,California Sea Lion,Narwhal,Domestic Dog,Domestic Cat,Horse,Cow,Domestic Pig,Sheep,Goat,Rabbit,Chicken,
Emperor Penguin,Bald Eagle,Common Ostrich,American Flamingo,Ruby-throated Hummingbird,Atlantic Puffin,Barn Owl,Snowy Owl,Peregrine Falcon,
Indian Peafowl,Mallard,Common Raven,Komodo Dragon,Green Sea Turtle,American Alligator,Saltwater Crocodile,Panther Chameleon,King Cobra,
Green Anaconda,Galápagos Giant Tortoise,Axolotl,Poison Dart Frog,Red-eyed Tree Frog,Great White Shark,Whale Shark,Clownfish,Seahorse,
Giant Pacific Octopus,Giant Squid,Moon Jellyfish,Sea Star,Coral,Honeybee,Monarch Butterfly,Ladybug,Firefly,Ant,Dragonfly,Praying Mantis,
Tarantula,Scorpion,Squirrel,African Savanna Elephant,European Rabbit,Seven-spot Ladybird,Western Honeybee,Fireflies,Ants,Dragonflies,European Mantis,Tarantulas,Scorpions,Seahorses,Corals,Sea Stars,Poison Dart Frogs,Ocellaris Clownfish,Great Hammerhead,Giant Oceanic Manta Ray,Eastern Gray Squirrel,Hamster,Guinea Pig,Pufferfish,Manta Ray,Hammerhead Shark,Lobster,American Lobster,Tyrannosaurus Rex,Triceratops,Stegosaurus,Velociraptor,Woolly Mammoth,Megalodon,Saber-toothed Cat,Brachiosaurus`
  .split(",").map((x) => x.trim()));
const TECH = /\b(species|subspecies|genus|protein|receptor|vertebra|neuron|chloroplast|parthenogen|neoteny|keratin|echolocat|bacteria|pigment|toxin|tetrodotoxin|metabol|hydrothermal|ultraviolet|electric field|magnetic|organ|gland|enzyme|antifreeze|plankton|krill|larva|molt|torpor|hibernat|incisor|ossicone|proboscis|melon|baleen|syrinx|crop milk|radula|polyp|photosynth|bioluminescen|biofluorescen|marsupial|monotreme|rodent|crustacean|arthropod|mollusk|cephalopod|amphibian|primate|carnivore|clone|DNA|genome|study|studies|researchers|scientists|experiment|described|discovered|rediscovered|census|survey|record)/gi;
function depthScore(f, a, nFacts) {
  let s = FAMOUS.has(a.name) ? 0 : nFacts <= 2 ? 2.2 : 1.2;
  if (/\d/.test(f.t)) s += 0.8;
  if (/\b(1[5-9]\d\d|20\d\d)\b/.test(f.t)) s += 1;
  s += Math.min(2, (f.t.match(TECH) || []).length) * 0.7;
  if (f.t.length > 120) s += 0.4;
  return s;
}
const counts = animals.map((a, i) => facts.filter((f) => f.a === i).length);
const ranked = facts
  .map((f, i) => [f, i]).filter(([f]) => !f.e).map(([f, i]) => ({ i, score: depthScore(f, animals[f.a], counts[f.a]), tie: f.id }))
  .sort((x, y) => x.score - y.score || x.tie.localeCompare(y.tie));
ranked.forEach((r, rank) => { facts[r.i].d = 1 + Math.floor((rank * 5) / ranked.length); });

// Photos (fetched by tools/fetch-photos.py): ph = [photographer, licence, iNaturalist photo id].
// Wikimedia Commons photos (tools/fetch-commons.py): ph = [photographer, licence, large URL, file page, medium URL].
let photos = {};
try { photos = JSON.parse(readFileSync("data/photos.json", "utf8")); } catch {}
for (const a of animals) {
  const p = photos[a.id];
  if (!p) continue;
  const by = (p.by.match(/^\(c\)\s*(.*?),\s*(some|no) rights/) || [, p.by.split(",")[0]])[1].trim();
  const lic = p.lic.toUpperCase().replace(/^CC-/, "CC ");
  a.ph = p.img ? [p.by, lic, p.img, p.src, p.med] : [by, lic, Number(p.src.split("/").pop())];
}

// Animal card profiles (data/profiles/*.txt) merged with iNaturalist taxonomy (data/taxa.json, from tools/fetch-taxa.py).
// Written to data/profiles.json, which the app loads when an animal's card opens.
let taxa = {};
try { taxa = JSON.parse(readFileSync("data/taxa.json", "utf8")); } catch {}
const profiles = {};
const byName = new Map(animals.map((a) => [a.name, a]));
for (const file of readdirSync("data/profiles").filter((f) => f.endsWith(".txt")).sort()) {
  for (const raw of readFileSync(`data/profiles/${file}`, "utf8").split("\n")) {
    const ln = raw.trim();
    if (!ln || ln.startsWith("#")) continue;
    const p = ln.split("|").map((x) => x.trim());
    const a = byName.get(p[0]);
    if (!a) { console.error(`profile for unknown animal: ${p[0]} (${file})`); continue; }
    if (p.length !== 11) { console.error(`profile needs 11 fields: ${p[0]} (${file})`); continue; }
    const [, dt, diet, pred, hab, size, weight, life, act, social, st] = p;
    profiles[a.id] = { dt, diet, pred, hab, size, weight, life, act, social, st };
  }
}
for (const a of animals) {
  const t = taxa[a.id];
  if (!t) continue;
  const p = (profiles[a.id] ||= {});
  Object.assign(p, { phy: t.phy, cls: t.cls, clsC: t.clsC, ord: t.ord, ordC: t.ordC, fam: t.fam, famC: t.famC });
  if (t.st) p.st = t.st;
  if (t.ext) p.st = "EX";
}
writeFileSync("data/profiles.json", JSON.stringify(profiles));
console.log(`profiles: ${Object.values(profiles).filter((p) => p.diet).length} written, ${Object.keys(profiles).length} with taxonomy`);

const out = {
  version: createHash("sha1").update(JSON.stringify([animals, facts, profiles]) + readFileSync("app.js", "utf8") + readFileSync("learn.js", "utf8") + readFileSync("styles.css", "utf8") + readFileSync("index.html", "utf8")).digest("hex").slice(0, 8),
  sources: Object.fromEntries(Object.entries(SOURCES).map(([k, [name, domain]]) => [k, { name, domain }])),
  categories: Object.entries(CATEGORIES).map(([id, [name, emoji, color]]) => ({ id, name, emoji, color })),
  regions: Object.entries(REGIONS).map(([id, [name, emoji]]) => ({ id, name, emoji })),
  animals,
  facts: facts.map((f) => (f.e ? [f.id, f.a, f.t, f.d, f.s || 0, f.e] : f.s ? [f.id, f.a, f.t, f.d, f.s] : [f.id, f.a, f.t, f.d])),
};
writeFileSync("data/facts.json", JSON.stringify(out));
const line = (f) => `${animals[f.a].emoji} ${animals[f.a].name}: ${f.t}${f.e ? " " + f.e : ""}`;
writeFileSync(
  "facts.txt",
  facts.map(line).join("\n") + "\n",
);
for (let d = 1; d <= 6; d++) {
  writeFileSync(
    `facts-depth-${d}.txt`,
    facts.filter((f) => f.d === d).map(line).join("\n") + "\n",
  );
}
// Bump the service worker cache name so phones pick up new facts.
const sw = readFileSync("sw.js", "utf8").replace(/const VERSION = ".*?";/, `const VERSION = "${out.version}";`);
writeFileSync("sw.js", sw);

const byCat = {};
animals.forEach((a, i) => { byCat[a.cat] = (byCat[a.cat] || 0) + facts.filter((f) => f.a === i).length; });
console.log(`${animals.length} animals, ${facts.length} facts, version ${out.version}`);
console.log(byCat);
for (let d = 1; d <= 6; d++) console.log(`depth ${d}:`, facts.filter((f) => f.d === d).length);
