#!/usr/bin/env python3
"""Fetch extra openly licensed photos per animal from iNaturalist for the swipeable photo viewer.

Usage: python3 tools/fetch-gallery.py

Uses the species already matched for each animal's main photo (data/photos.json).
Writes data/gallery.json: { animal_id: [[photographer, licence, photo_id, ext], ...] }
with up to MAX extra photos (the main photo is not repeated). Resumable: animals already
in gallery.json are skipped, and taxon ids are cached in data/taxon-ids.json.
"""
import json, os, re, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHOTOS = os.path.join(ROOT, "data", "photos.json")
OUT = os.path.join(ROOT, "data", "gallery.json")
IDS = os.path.join(ROOT, "data", "taxon-ids.json")
UA = "AnimalFactsImageFetcher/1.0"
OK = {"cc0", "pd", "cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nc-sa"}
MAX = 5

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except Exception as e:
            if getattr(e, "code", None) == 404:
                raise
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("failed: " + url)

def api(path):
    time.sleep(1.1)  # stay under iNaturalist's ~60 requests per minute
    return json.loads(get("https://api.inaturalist.org/v1/" + path))

def load(p):
    try:
        return json.load(open(p))
    except Exception:
        return {}

def save(p, d):
    tmp = p + ".tmp"
    json.dump(d, open(tmp, "w"), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    os.replace(tmp, p)

def credit(attr):
    m = re.match(r"^\(c\)\s*(.*?),\s*(some|no) rights", attr)
    if m:
        return m.group(1).strip()
    m = re.search(r"uploaded by (.*)$", attr)
    return (m.group(1) if m else attr.split(",")[0]).strip()

def main():
    photos = load(PHOTOS)
    gallery = load(OUT)
    ids = load(IDS)
    todo = [a for a in photos if photos[a] and photos[a].get("taxon") and a not in gallery]
    # 1. Taxon ids (exact scientific-name match only, so the wrong animal is never shown).
    # Three requests in flight at once, still started no faster than one per second.
    import threading
    from concurrent.futures import ThreadPoolExecutor
    lock = threading.Lock()
    last = [0.0]
    def lookup(a):
        with lock:
            wait = last[0] + 1.0 - time.time()
            if wait > 0:
                time.sleep(wait)
            last[0] = time.time()
        name = photos[a]["taxon"]
        try:
            res = json.loads(get(f"https://api.inaturalist.org/v1/taxa/autocomplete?q={urllib.parse.quote(name)}&per_page=10"))["results"]
        except Exception as e:
            print("skip", a, e, flush=True)
            return a, "skip"
        return a, next((t["id"] for t in res if name.lower() in (t["name"].lower(), (t.get("matched_term") or "").lower())), None)
    need = [a for a in todo if a not in ids]
    with ThreadPoolExecutor(3) as ex:
        for n, (a, tid) in enumerate(ex.map(lookup, need)):
            if tid != "skip":
                ids[a] = tid
            if n % 100 == 0:
                save(IDS, ids)
                print("ids", n, "/", len(need), flush=True)
    save(IDS, ids)
    # 2. Curated taxon photos, 30 species per request.
    batch = [a for a in todo if ids.get(a)]
    for i in range(0, len(batch), 30):
        chunk = batch[i:i + 30]
        by_tid = {}
        for a in chunk:
            by_tid.setdefault(ids[a], []).append(a)
        try:
            res = api("taxa/" + ",".join(str(t) for t in by_tid))["results"]
        except Exception as e:
            print("batch failed", e, flush=True)
            continue
        for t in res:
            for a in by_tid.get(t["id"], []):
                main_id = int(photos[a]["src"].rstrip("/").split("/")[-1])
                out = []
                for tp in t.get("taxon_photos", []):
                    ph = tp.get("photo") or {}
                    if ph.get("license_code") not in OK or ph.get("id") == main_id:
                        continue
                    url = ph.get("url") or ""
                    ext = url.rsplit(".", 1)[-1].lower() if "." in url else "jpg"
                    if ext not in ("jpg", "jpeg", "png", "gif"):
                        ext = "jpg"
                    lic = ph["license_code"].upper().replace("CC-", "CC ")
                    out.append([credit(ph.get("attribution", "")), lic, ph["id"], ext])
                    if len(out) >= MAX:
                        break
                gallery[a] = out
        for a in chunk:
            gallery.setdefault(a, [])
        save(OUT, gallery)
        print("photos", i + len(chunk), "/", len(batch), flush=True)
    print("done:", sum(1 for v in gallery.values() if v), "animals with extra photos,",
          sum(len(v) for v in gallery.values()), "photos", flush=True)

if __name__ == "__main__":
    main()
