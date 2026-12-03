#!/usr/bin/env python3
"""Re-fetch photos for animals whose first match was wrong, using an explicit
iNaturalist taxon name; drop the photo when no exact match exists."""
import json, os, subprocess, sys, time, urllib.parse, urllib.request
sys.argv = [sys.argv[0]]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
exec(open(os.path.join(ROOT, "tools", "fetch-photos.py")).read().split("def main():")[0])

FIX = {
  "hairy-frog": "Trichobatrachus robustus", "domestic-pig": "Sus domesticus", "dingo": "Canis familiaris dingo",
  "mouflon": "Ovis gmelini", "fire-skink": "Lepidothyris fernandi", "sandfish": "Scincus scincus",
  "mountain-coati": "Nasuella olivacea", "black-bellied-salamander": "Desmognathus quadramaculatus",
  "asian-horned-frog": "Pelobatrachus nasutus", "alpaca": "Vicugna pacos", "vicun-a": "Vicugna vicugna",
  "wolverine": "Gulo gulo", "termites": "Termitoidae", "parrotfish": "Scarinae", "lungfish": "Dipnoi",
  "surinam-toad": "Pipa pipa", "giant-swallowtail": "Papilio cresphontes", "clouded-yellow": "Colias croceus",
  "african-golden-cat": "Caracal aurata", "gudgeon": "Gobio gobio", "asiatic-lion": "Panthera leo persica",
  "water-holding-frog": "Cyclorana platycephala", "bowmouth-guitarfish": "Rhina ancylostomus",
  "flapjack-octopus": "Opisthoteuthis californiana", "helicopter-damselflies": "Pseudostigmatinae",
  "owlflies": "Ascalaphinae", "sea-butterflies": "Thecosomata", "rhamphorhynchus": None, "tiktaalik": None,
  "hallucigenia": None, "diprotodon": None, "iguanodon": None, "oviraptor": None,
}
credits = json.load(open(CREDITS))
for aid, name in FIX.items():
    img = os.path.join(OUT_DIR, aid + ".webp")
    if os.path.exists(img): os.remove(img)
    credits[aid] = None
    if not name: print("drop ", aid); continue
    res = api(f"taxa?q={urllib.parse.quote(name)}&per_page=10")["results"]
    t = next((x for x in res if x["name"].lower() == name.lower()), None)
    ph = pick_photo(t) if t else None
    if not ph: print("none ", aid, name); continue
    raw = get(ph.get("medium_url") or ph["url"].replace("square", "medium"))
    subprocess.run(["convert", "-", "-resize", f"{SIZE}x{SIZE}^", "-gravity", "center", "-extent", f"{SIZE}x{SIZE}",
                    "-strip", "-quality", "68", img], input=raw, check=True)
    credits[aid] = {"by": ph.get("attribution", ""), "lic": ph["license_code"], "taxon": t["name"],
                    "src": f"https://www.inaturalist.org/photos/{ph['id']}"}
    print("ok   ", aid, "->", t["name"])
json.dump(credits, open(CREDITS, "w"), ensure_ascii=False, indent=0, sort_keys=True)
