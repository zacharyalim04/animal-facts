"""Builds data/world.json, the small offline world map used on animal pages.

Input: Natural Earth 1:110m countries (public domain), e.g.
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson
Usage: python3 tools/build-map.py path/to/ne_110m_admin_0_countries.geojson

Countries are projected with the Robinson projection onto a 1000-wide canvas and keyed by the
place names used in data/src (e.g. "United States", "Tanzania"). Places too small for this map
(islands, seas) get a dot position instead.
"""
import json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XS = [1.0000, 0.9986, 0.9954, 0.9900, 0.9822, 0.9730, 0.9600, 0.9427, 0.9216, 0.8962, 0.8679, 0.8350, 0.7986, 0.7597, 0.7186, 0.6732, 0.6213, 0.5722, 0.5322]
YS = [0.0000, 0.0620, 0.1240, 0.1860, 0.2480, 0.3100, 0.3720, 0.4340, 0.4958, 0.5571, 0.6176, 0.6769, 0.7346, 0.7903, 0.8435, 0.8936, 0.9394, 0.9761, 1.0000]
W = 1000.0
R = W / (2 * math.pi * 0.8487)
H = 2 * 1.3523 * R

def robinson(lon, lat):
    a = min(abs(lat), 90) / 5
    i = min(int(a), 17)
    f = a - i
    X = XS[i] + (XS[i + 1] - XS[i]) * f
    Y = YS[i] + (YS[i + 1] - YS[i]) * f
    x = 0.8487 * R * X * math.radians(lon) + W / 2
    y = H / 2 - math.copysign(1.3523 * R * Y, lat)
    return round(x, 1), round(y, 1)

RENAME = {
    "United States of America": "United States", "Czechia": "Czech Republic", "The Bahamas": "Bahamas",
    "United Republic of Tanzania": "Tanzania", "Republic of Serbia": "Serbia", "Somaliland": "Somalia",
    "Northern Cyprus": "Cyprus", "French Southern and Antarctic Lands": "Crozet Islands", "eSwatini": "Eswatini",
}
# Parts of a country drawn as their own place, by a test on the ring's first point.
SPLIT = {
    "France": [("French Guiana", lambda lon, lat: lon < -20)],
    "United States": [("Hawaii", lambda lon, lat: lon < -150 and lat < 30)],
}
# Places too small for the 1:110m map, or seas: [lat, lon, size] (size 1 = island dot, larger = sea).
DOTS = {
    "Andorra": [42.5, 1.5, 1], "Aruba": [12.5, -70.0, 1], "Ascension Island": [-7.95, -14.36, 1], "Barbados": [13.1, -59.6, 1],
    "Bermuda": [32.3, -64.8, 1], "Canary Islands": [28.3, -16.5, 1], "Cayman Islands": [19.3, -81.2, 1], "Christmas Island": [-10.5, 105.7, 1],
    "Comoros": [-11.9, 43.9, 1], "Corsica": [42.0, 9.0, 1], "Dominica": [15.4, -61.4, 1], "Faroe Islands": [62.0, -6.8, 1],
    "French Polynesia": [-17.6, -149.4, 1], "Gibraltar": [36.1, -5.35, 1], "Guadeloupe": [16.25, -61.55, 1], "Guam": [13.45, 144.8, 1],
    "Hawaii": [20.3, -156.5, 1], "Kiribati": [1.9, -157.4, 1], "Maldives": [3.2, 73.2, 1], "Malta": [35.9, 14.4, 1],
    "Martinique": [14.6, -61.0, 1], "Mauritius": [-20.2, 57.5, 1], "Montserrat": [16.7, -62.2, 1], "Palau": [7.5, 134.6, 1],
    "Saint Helena": [-15.95, -5.7, 1], "Samoa": [-13.8, -172.1, 1], "Sardinia": [40.1, 9.0, 1], "Seychelles": [-4.7, 55.5, 1],
    "Sicily": [37.5, 14.1, 1], "Singapore": [1.35, 103.8, 1], "South Georgia": [-54.4, -36.6, 1], "Tonga": [-21.2, -175.2, 1],
    "Tristan da Cunha": [-37.1, -12.3, 1], "Caribbean": [15.0, -74.0, 5], "Mediterranean": [36.0, 17.0, 4], "Red Sea": [20.5, 38.5, 2.5],
}

def main(src):
    feats = json.load(open(src))["features"]
    shapes = {}
    for f in feats:
        name = f["properties"]["ADMIN"]
        name = RENAME.get(name, name)
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        for poly in polys:
            lon0, lat0 = poly[0][0]
            key = name
            for part, test in SPLIT.get(name, []):
                if test(lon0, lat0): key = part
            d = []
            for ring in poly:
                pts = [robinson(lon, max(lat, -86)) for lon, lat in ring]
                out = [pts[0]]
                for p in pts[1:]:
                    if p != out[-1]: out.append(p)
                d.append("M" + "L".join(f"{x:g} {y:g}" for x, y in out) + "Z")
            shapes.setdefault(key, []).append("".join(d))
    dots = {k: [*robinson(lon, lat), s] for k, (lat, lon, s) in DOTS.items()}
    out = {"w": W, "h": round(H, 1), "c": {k: "".join(v) for k, v in sorted(shapes.items())}, "dots": dots}
    p = os.path.join(ROOT, "data/world.json")
    json.dump(out, open(p, "w"), separators=(",", ":"), ensure_ascii=False)
    print(len(out["c"]), "shapes,", len(dots), "dots,", os.path.getsize(p) // 1024, "KB")

if __name__ == "__main__":
    main(sys.argv[1])
