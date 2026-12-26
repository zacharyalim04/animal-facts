"""Fetch class / order / family and IUCN status for every animal from iNaturalist.
Writes data/taxa.json: {animal_id: {"cls","clsC","ord","ordC","fam","famC","st","ext"}}"""
import json, time, urllib.request, sys, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ids = json.load(open(os.path.join(root, "data/taxon-ids.json")))
out_p = os.path.join(root, "data/taxa.json")
out = json.load(open(out_p)) if os.path.exists(out_p) else {}
by_tax = {}
for a, t in ids.items():
    if a not in out: by_tax.setdefault(t, []).append(a)
tax = list(by_tax)
for k in range(0, len(tax), 30):
    chunk = tax[k:k+30]
    url = "https://api.inaturalist.org/v1/taxa/" + ",".join(map(str, chunk))
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "wild-facts-app/1.0"})
            d = json.load(urllib.request.urlopen(req, timeout=60)); break
        except Exception as e:
            print("retry", e, file=sys.stderr); time.sleep(5 * (attempt + 1))
    else: continue
    for t in d["results"]:
        anc = {x["rank"]: x for x in t.get("ancestors", [])}
        anc[t.get("rank")] = t
        g = lambda r, f: (anc.get(r) or {}).get(f)
        cs = t.get("conservation_status") or {}
        st = cs.get("status") if (cs.get("authority") or "").startswith("IUCN") else None
        rec = {"phy": g("phylum", "name"), "cls": g("class", "name"), "clsC": g("class", "preferred_common_name"),
               "ord": g("order", "name"), "ordC": g("order", "preferred_common_name"),
               "fam": g("family", "name"), "famC": g("family", "preferred_common_name"),
               "st": st.upper() if st else None, "ext": bool(t.get("extinct"))}
        for a in by_tax.get(t["id"], []): out[a] = rec
    json.dump(out, open(out_p, "w"), separators=(",", ":"), sort_keys=True)
    print(k + len(chunk), "/", len(tax), file=sys.stderr)
    time.sleep(1.1)
