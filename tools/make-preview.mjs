// Builds preview/: a copy of the app for the claude.ai preview page, which
// doesn't allow #/path addresses or service workers. Run: node tools/make-preview.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
rmSync("preview", { recursive: true, force: true });
mkdirSync("preview/data", { recursive: true });
mkdirSync("preview/icons", { recursive: true });
copyFileSync("styles.css", "preview/styles.css");
copyFileSync("data/facts.json", "preview/data/facts.json");
for (const f of ["icon-192.png", "apple-touch-icon.png"]) copyFileSync(`icons/${f}`, `preview/icons/${f}`);
let js = readFileSync("app.js", "utf8");
const rep = (a, b) => { if (!js.includes(a)) throw new Error("missing: " + a); js = js.replace(a, b); };
rep('const hash = location.hash.replace(/^#\\/?/, "") || "today";', "const hash = PV.cur;");
rep('$back.addEventListener("click", () => (history.length > 1 ? history.back() : (location.hash = "#/today")));', '$back.addEventListener("click", () => PV.back());');
rep('window.addEventListener("hashchange", route);', "");
rep('const url = new URL(`facts-depth-${depth}.txt`, location.href).href;', 'const url = `https://YOUR-USERNAME.github.io/animal-facts/facts-depth-${depth}.txt`;');
rep('if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});', "");
rep('"use strict";', `"use strict";
// Preview build: in-page navigation.
const PV = {
  stack: ["today"],
  get cur() { return this.stack[this.stack.length - 1]; },
  go(h) { this.stack.push(h); route(); },
  back() { if (this.stack.length > 1) this.stack.pop(); route(); },
};
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="#/"]');
  if (!a) return;
  e.preventDefault();
  const h = a.getAttribute("href").slice(2);
  if (a.closest(".tabs")) PV.stack = [];
  PV.go(h);
}, true);`);
writeFileSync("preview/app.js", js);
writeFileSync("preview/index.html", readFileSync("index.html", "utf8").replace('  <link rel="manifest" href="manifest.webmanifest">\n', ""));
console.log("preview/ built");
