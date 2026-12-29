#!/usr/bin/env python3
"""Fetch one openly licensed photo per animal from iNaturalist.

Usage:
  python3 tools/fetch-photos.py okapi axolotl ...   # specific animal ids
  python3 tools/fetch-photos.py --all               # every animal missing a photo

Writes a small square WebP to images/a/<id>.webp and credits to data/photos.json.
Re-running skips animals that already have a photo, so it can be resumed.
"""
import json, os, subprocess, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "images", "a")
CREDITS = os.path.join(ROOT, "data", "photos.json")
UA = "AnimalFactsImageFetcher/1.0"
# Licences that allow reuse with credit in a free, non-commercial app.
# No-derivatives licences are skipped because the photos are cropped and resized.
OK = {"cc0", "pd", "cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nc-sa"}
SIZE = 200  # px, square; shown at about 84px so it stays sharp on Retina screens

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except Exception as e:  # rate limits or network blips: back off and retry
            code = getattr(e, "code", None)
            if code == 404:
                raise
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("failed: " + url)

def api(path):
    time.sleep(1.1)  # stay under iNaturalist's ~60 requests per minute
    return json.loads(get("https://api.inaturalist.org/v1/" + path))

def pick_photo(taxon):
    p = taxon.get("default_photo")
    if p and p.get("license_code") in OK:
        return p
    full = api(f"taxa/{taxon['id']}")["results"][0]
    for tp in full.get("taxon_photos", []):
        ph = tp.get("photo", {})
        if ph.get("license_code") in OK:
            return ph
    # Fall back to the best-voted openly licensed observation photo of this taxon.
    obs = api(f"observations?taxon_id={taxon['id']}&photos=true&photo_license={','.join(sorted(OK))}"
              f"&order_by=votes&per_page=20")["results"]
    for o in obs:
        for ph in o.get("photos", []):
            if ph.get("license_code") in OK:
                return ph
    return None

def find_taxon(animal, name=None):
    """Exact match on the scientific name (or a synonym of it), then on the common name.
    Never takes a loose fuzzy match, so a wrong animal is never shown."""
    for term in ([name] if name else [animal["sci"], animal["name"]]):
        res = api(f"taxa/autocomplete?q={urllib.parse.quote(term)}&per_page=10")["results"]
        for t in res:
            if term.lower() in (t["name"].lower(), (t.get("matched_term") or "").lower()):
                return t
    return None

def main():
    d = json.load(open(os.path.join(ROOT, "data", "facts.json")))
    animals = d["animals"] if isinstance(d["animals"], list) else list(d["animals"].values())
    by_id = {a["id"]: a for a in animals}
    credits = json.load(open(CREDITS)) if os.path.exists(CREDITS) else {}
    args = sys.argv[1:]
    retry = "--retry-missing" in args
    if retry:
        ids = [a["id"] for a in animals if credits.get(a["id"], "x") is None]
        for i in ids: credits.pop(i)
    else:
        ids = [a["id"] for a in animals] if args == ["--all"] else args
    os.makedirs(OUT_DIR, exist_ok=True)
    done = 0
    for n, aid in enumerate(ids):
        a = by_id[aid]
        if aid in credits and (credits[aid] is None or os.path.exists(os.path.join(OUT_DIR, aid + ".webp"))):
            continue
        try:
            t = find_taxon(a)
            ph = pick_photo(t) if t else None
            if not ph:
                credits[aid] = None
                print("none ", aid)
                continue
            url = (ph.get("medium_url") or ph["url"].replace("square", "medium"))
            raw = get(url)
            dst = os.path.join(OUT_DIR, aid + ".webp")
            subprocess.run(["convert", "-", "-resize", f"{SIZE}x{SIZE}^", "-gravity", "center",
                            "-extent", f"{SIZE}x{SIZE}", "-strip", "-quality", "68", dst],
                           input=raw, check=True)
            credits[aid] = {"by": ph.get("attribution", ""), "lic": ph["license_code"],
                            "taxon": t["name"], "src": f"https://www.inaturalist.org/photos/{ph['id']}"}
            done += 1
            print("ok   ", aid, "->", t["name"], ph["license_code"])
        except Exception as e:
            print("fail ", aid, e)
        if n % 25 == 0:
            json.dump(credits, open(CREDITS, "w"), ensure_ascii=False, indent=0, sort_keys=True)
    json.dump(credits, open(CREDITS, "w"), ensure_ascii=False, indent=0, sort_keys=True)
    print("fetched", done)

main()
