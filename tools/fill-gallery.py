#!/usr/bin/env python3
"""Top up the photo viewer so every animal has at least MIN photos (main photo + gallery).

Usage: python3 tools/fill-gallery.py [animal_id ...]

For animals whose curated iNaturalist taxon photos ran out, this adds openly licensed
photos from research-grade iNaturalist observations of the same taxon (most-faved first,
one photo per observation so the pictures differ). Taxon ids come from data/taxon-ids.json,
which only holds exact scientific-name matches, so the wrong animal is never shown.
Writes data/gallery.json in place. Resumable.
"""
import json, os, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAL = os.path.join(ROOT, "data", "gallery.json")
IDS = os.path.join(ROOT, "data", "taxon-ids.json")
PHOTOS = os.path.join(ROOT, "data", "photos.json")
UA = "wild-facts-builder"
OK = {"cc0", "cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nc-sa"}
MIN, MAX = 5, 5  # at least MIN photos in total; at most MAX extra photos


def api(path):
    time.sleep(1.1)
    for attempt in range(5):
        try:
            req = urllib.request.Request("https://api.inaturalist.org/v1/" + path, headers={"User-Agent": UA})
            return json.load(urllib.request.urlopen(req, timeout=60))
        except Exception as e:
            if getattr(e, "code", None) == 404:
                raise
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("failed " + path)


def credit(attr):
    import re
    m = re.match(r"^\(c\)\s*(.*?),\s*(some|no) rights", attr or "")
    if m:
        return m.group(1).strip()
    m = re.search(r"uploaded by (.*)$", attr or "")
    return (m.group(1) if m else (attr or "").split(",")[0]).strip() or "iNaturalist user"


def main():
    gal = json.load(open(GAL))
    ids = json.load(open(IDS))
    photos = json.load(open(PHOTOS))
    facts = json.load(open(os.path.join(ROOT, "data", "facts.json")))["animals"]
    animals = facts if isinstance(facts, list) else list(facts.values())
    want = set(sys.argv[1:])
    todo = []
    for a in animals:
        aid = a["id"]
        if want and aid not in want:
            continue
        p = photos.get(aid)
        if not p or "inaturalist" not in (p.get("src") or "") or not ids.get(aid):
            continue
        have = 1 + len(gal.get(aid, []))
        if have < MIN:
            todo.append(aid)
    print("to fill:", len(todo), flush=True)
    for n, aid in enumerate(todo):
        cur = gal.get(aid, [])
        seen = {int(photos[aid]["src"].rstrip("/").split("/")[-1])} | {x[2] for x in cur}
        try:
            res = api(f"observations?taxon_id={ids[aid]}&quality_grade=research&photos=true"
                      f"&photo_license={','.join(sorted(OK))}&order_by=votes&per_page=60")["results"]
            if len(res) < 10:  # rare animals: allow observations that aren't research grade yet
                res += api(f"observations?taxon_id={ids[aid]}&photos=true&photo_license={','.join(sorted(OK))}"
                           f"&order_by=votes&per_page=60")["results"]
        except Exception as e:
            print("fail", aid, e, flush=True)
            continue
        added = 0
        for o in res:
            if len(cur) >= MAX:
                break
            for ph in o.get("photos", []):
                lic = (ph.get("license_code") or "").lower()
                if lic not in OK or ph["id"] in seen:
                    continue
                url = ph.get("url") or ""
                ext = url.rsplit(".", 1)[-1].split("?")[0].lower()
                if ext not in ("jpg", "jpeg", "png", "gif"):
                    ext = "jpg"
                by = credit(ph.get("attribution"))
                if by.lower().startswith("no rights") or by == "iNaturalist user":
                    u = o.get("user") or {}
                    by = u.get("name") or u.get("login") or "iNaturalist user"
                cur.append([by, lic.upper().replace("CC-", "CC "), ph["id"], ext])
                seen.add(ph["id"])
                added += 1
                break  # one photo per observation
        gal[aid] = cur
        print(f"{n + 1}/{len(todo)} {aid} +{added} -> {1 + len(cur)}", flush=True)
        if n % 20 == 0:
            json.dump(gal, open(GAL, "w"), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    json.dump(gal, open(GAL, "w"), ensure_ascii=False, sort_keys=True, separators=(",", ":"))


main()
