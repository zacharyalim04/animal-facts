#!/usr/bin/env python3
"""Fill photo gaps from openly licensed iNaturalist observation photos.

For animals whose species page has no openly licensed photo, look through
research-grade observations of the exact taxon (most-faved first) and take the
first openly licensed photo. TAXA maps an animal id to the iNaturalist taxon
name to use (and optionally a place id), for renamed species and groups.
"""
import json, os, subprocess, sys, urllib.parse
sys.argv = [sys.argv[0]]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
exec(open(os.path.join(ROOT, "tools", "fetch-photos.py")).read().split("def main():")[0])

TAXA = {
    "sydney-funnel-web-spider": "Atrax robustus", "slow-lorises": "Nycticebus", "olm": "Proteus anguinus",
    "yeti-crab": "Kiwa", "rhinoceros-viper": "Bitis nasicornis", "malagasy-rainbow-frog": "Scaphiophryne gottlebei",
    "false-tomato-frog": "Dyscophus guineti", "black-bellied-salamander": "Desmognathus quadramaculatus",
    "mummichog": "Fundulus heteroclitus", "ogre-faced-spider": "Deinopis", "devil-s-flower-mantis": "Idolomantis diabolica",
    "eastern-lubber-grasshopper": "Romalea microptera", "golden-lancehead": "Bothrops insularis",
    "beaked-sea-snake": "Hydrophis schistosus", "earless-monitor-lizard": "Lanthanotus borneensis",
    "smallmouth-bass": "Micropterus dolomieu", "guam-rail": "Hypotaenidia owstoni", "railroad-worms": "Phengodidae",
    "asiatic-lion": ("Panthera leo", 6681),  # observations in India only (Gir lions)
    "sea-butterflies": "Thecosomata", "helicopter-damselflies": "Mecistogaster", "flapjack-octopus": "Opisthoteuthis",
    "lungfish": "Protopterus", "lake-malawi-cichlids": "Maylandia",
}
LIC = "cc0,cc-by,cc-by-sa,cc-by-nc,cc-by-nc-sa"

def taxon_exact(name):
    res = api(f"taxa/autocomplete?q={urllib.parse.quote(name)}&per_page=10")["results"]
    return next((t for t in res if name.lower() in (t["name"].lower(), (t.get("matched_term") or "").lower())), None)

credits = json.load(open(CREDITS))
for aid, spec in TAXA.items():
    if credits.get(aid):
        continue
    name, place = (spec if isinstance(spec, tuple) else (spec, None))
    t = taxon_exact(name)
    if not t:
        print("no taxon", aid, name); continue
    ph = pick_photo(t)  # species page first, in case a new photo appeared
    if not ph:
        q = f"observations?taxon_id={t['id']}&photo_license={LIC}&quality_grade=research&order_by=votes&per_page=10&photos=true"
        if place: q += f"&place_id={place}"
        for o in api(q)["results"]:
            ph = next((p for p in o.get("photos", []) if p.get("license_code") in OK), None)
            if ph: break
    if not ph:
        print("none    ", aid, name); continue
    raw = get(ph["url"].replace("square", "medium"))
    img = os.path.join(OUT_DIR, aid + ".webp")
    subprocess.run(["convert", "-", "-resize", f"{SIZE}x{SIZE}^", "-gravity", "center", "-extent", f"{SIZE}x{SIZE}",
                    "-strip", "-quality", "68", img], input=raw, check=True)
    credits[aid] = {"by": ph.get("attribution", ""), "lic": ph["license_code"], "taxon": t["name"],
                    "src": f"https://www.inaturalist.org/photos/{ph['id']}"}
    print("ok      ", aid, "->", t["name"], ph["license_code"])
json.dump(credits, open(CREDITS, "w"), ensure_ascii=False, indent=0, sort_keys=True)
