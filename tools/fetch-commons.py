#!/usr/bin/env python3
"""Top up animals that iNaturalist can't fill to MIN photos, using Wikimedia Commons.

Usage:
  python3 tools/fetch-commons.py            # every animal with fewer than MIN photos
  python3 tools/fetch-commons.py olm ...    # specific animal ids

Only animals that already have a main photo (from iNaturalist) are topped up. Looks in the
Commons category named after the animal's scientific name (falling back to a title search
for that exact name) and keeps JPEG photos (plus PNGs for extinct animals, where most
images are reconstructions) under CC0, public domain, CC BY or CC BY-SA. The app shows
the Commons thumbnails directly; gallery entries are
[author, licence, 1280px URL, 500px URL, file page] so it can tell them apart from
iNaturalist ones.
"""
import html, json, os, re, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAL = os.path.join(ROOT, "data", "gallery.json")
PHOTOS = os.path.join(ROOT, "data", "photos.json")
UA = "wild-facts-builder/1.0"
API = "https://commons.wikimedia.org/w/api.php?"
MIN = 5
SKIP = re.compile(r"\b(drawing|illustration|plate|museum label|map|range|distribution|logo|stamp|coin|flag|coat of arms|label|sign|poster|cover|banknote|chart|graph)\b", re.I)
LIC = re.compile(r"^(cc0|public domain|pd\b.*|cc by(-sa)? \d(\.\d)?.*)$", re.I)


def api(params):
    params = {**params, "format": "json", "formatversion": "2"}
    url = API + urllib.parse.urlencode(params)
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read())
        except Exception:
            time.sleep(3 * (attempt + 1))
    return {}


def clean(s):
    s = html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()
    s = re.sub(r"\s+", " ", s)
    return s[:60].rstrip(" ,;") or "Wikimedia Commons"


def files_for(sci, art_ok):
    """Usable files for a scientific name. Living animals get JPEG photos only (PNGs are
    mostly drawings); prehistoric ones may also use PNG reconstructions."""
    mimes = ("image/jpeg", "image/png") if art_ok else ("image/jpeg",)
    pages = []
    res = api({"action": "query", "generator": "categorymembers", "gcmtitle": "Category:" + sci,
               "gcmtype": "file", "gcmlimit": "50", "prop": "imageinfo",
               "iiprop": "url|size|mime|extmetadata", "iiurlwidth": "1280"})
    pages += res.get("query", {}).get("pages", [])
    if len(pages) < 3:
        res = api({"action": "query", "generator": "search", "gsrsearch": f'intitle:"{sci}" filetype:bitmap',
                   "gsrnamespace": "6", "gsrlimit": "30", "prop": "imageinfo",
                   "iiprop": "url|size|mime|extmetadata", "iiurlwidth": "1280"})
        pages += [p for p in res.get("query", {}).get("pages", []) if sci.lower() in p["title"].lower()]
    out, seen = [], set()
    for p in pages:
        ii = (p.get("imageinfo") or [{}])[0]
        if p["title"] in seen or ii.get("mime") not in mimes:
            continue
        seen.add(p["title"])
        if ii.get("width", 0) < 500 or SKIP.search(p["title"]):
            continue
        meta = ii.get("extmetadata", {})
        lic = clean(meta.get("LicenseShortName", {}).get("value"))
        if not LIC.match(lic):
            continue
        lic = "PD" if lic.lower().startswith(("public domain", "pd")) else lic.upper().replace("CC BY", "CC BY")
        by = clean(meta.get("Artist", {}).get("value"))
        big = (ii.get("thumburl") or ii["url"]).split("?")[0]
        out.append({"by": by, "lic": lic, "page": ii.get("descriptionurl", "").split("?")[0],
                    "large": big, "med": re.sub(r"/1280px-", "/500px-", big)})
    return out


def main():
    gal = json.load(open(GAL))
    photos = json.load(open(PHOTOS))
    d = json.load(open(os.path.join(ROOT, "data", "facts.json")))
    animals = d["animals"] if isinstance(d["animals"], list) else list(d["animals"].values())
    prof = json.load(open(os.path.join(ROOT, "data", "profiles.json")))
    want = set(sys.argv[1:])
    todo = [a for a in animals if (not want or a["id"] in want)
            and photos.get(a["id"]) and 1 + len(gal.get(a["id"], [])) < MIN]
    print("to fill:", len(todo), flush=True)
    for n, a in enumerate(todo):
        aid, sci = a["id"], a["sci"].strip()
        files = files_for(sci, prof.get(aid, {}).get("st") == "EX") if sci else []
        time.sleep(0.5)
        cur = gal.get(aid, [])
        have = {x[4] for x in cur if len(x) > 4} | {(photos.get(aid) or {}).get("src")}
        files = [f for f in files if f["page"] not in have]
        added = 0
        for f in files:
            if 1 + len(cur) >= MIN:
                break
            cur.append([f["by"], f["lic"], f["large"], f["med"], f["page"]])
            added += 1
        if cur:
            gal[aid] = cur
        print(f"{n + 1}/{len(todo)} {aid} +{added} -> {1 + len(cur)}", flush=True)
    json.dump(gal, open(GAL, "w"), ensure_ascii=False, sort_keys=True, separators=(",", ":"))


main()
