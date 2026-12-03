// Flags new facts (from data/src/x*.txt) that closely repeat another fact about the same animal.
// Run after `node build.mjs`. Usage: node tools/near-dupes.mjs [threshold]
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const th = +(process.argv[2] || 0.5);
const dropAt = process.argv[3] === "--drop" ? +(process.argv[4] || 0.75) : null;
const drop = new Set();
const ok = new Set(readFileSync("tools/near-dupes-ok.txt", "utf8").split("\n").map((l) => l.trim()).filter(Boolean));
const db = JSON.parse(readFileSync("data/facts.json", "utf8"));
const fresh = new Set();
for (const f of readdirSync("data/src").filter((f) => /^x.*\.txt$/.test(f)))
  for (const l of readFileSync(`data/src/${f}`, "utf8").split("\n"))
    if (l.startsWith("- ")) fresh.add(l.slice(2).replace(/\s*\[[a-z]+\]$/, "").trim());
const STOP = new Set("the a an of to and in on is are its it their they them can for by with as at from or that this be up than which about has have more most some when into one two over also only".split(" "));
const words = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(es|s)$/, "")));
const by = {};
db.facts.forEach((f) => (by[f[1]] ||= []).push(f[2]));
let n = 0;
for (const [a, list] of Object.entries(by)) {
  const nameW = words(db.animals[a].name + " " + db.animals[a].name.split(" ").map((w) => w + "s").join(" "));
  const ws = list.map((t) => new Set([...words(t)].filter((w) => !nameW.has(w))));
  for (let i = 0; i < list.length; i++) {
    if (!fresh.has(list[i]) || ok.has(list[i])) continue;
    for (let j = 0; j < list.length; j++) {
      if (i === j || (fresh.has(list[j]) && j > i)) continue;
      const inter = [...ws[i]].filter((w) => ws[j].has(w)).length;
      const sim = inter / Math.min(ws[i].size, ws[j].size || 1);
      if (sim >= th && inter >= 3) { n++; if (dropAt !== null && sim >= dropAt) { drop.add(list[i]); continue; } console.log(`${db.animals[a].name} (${sim.toFixed(2)})\n  NEW: ${list[i]}\n  OLD: ${list[j]}`); }
    }
  }
}
if (drop.size) {
  for (const f of readdirSync("data/src").filter((f) => /^x.*\.txt$/.test(f))) {
    const lines = readFileSync(`data/src/${f}`, "utf8").split("\n");
    const kept = lines.filter((l) => !(l.startsWith("- ") && drop.has(l.slice(2).replace(/\s*\[[a-z]+\]$/, "").trim())));
    if (kept.length !== lines.length) writeFileSync(`data/src/${f}`, kept.join("\n"));
  }
  console.log("dropped", drop.size, "repeats");
}
console.log(n, "possible repeats among", fresh.size, "new facts");
