#!/usr/bin/env python3
"""Family Places for 100,000 Flinns.

Scans every PLAC line in the GEDCOM (birth, christening, marriage, death, burial ...),
and sorts matches for three family places into Exact and Nearby (within ~10-15 miles).
No wider county/region bucket is produced. Writes public/data/places-family.json.
Does not touch any other data file.
"""
import json, re, glob, unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GED = ROOT / "source" / "flinns.ged"
OUT = ROOT / "public" / "data" / "places-family.json"

def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = s.replace("'", " ").replace("\u2019", " ")
    return re.sub(r"\s+", " ", s).strip()

def parts(n):
    return [x.strip(" .") for x in re.split(r"[,;/()]", n) if x.strip(" .")]

def word(n, *names):
    return any(re.search(r"(^|[^a-z])" + re.escape(x) + r"([^a-z]|$)", n) for x in names)

def year_of(v):
    if not v:
        return None
    m = re.findall(r"\d{3,4}", v)
    if not m:
        return None
    y = int(m[-1]) if "/" not in v else int(m[0])
    if re.search(r"\bB\.?\s?C\b", v.upper()):
        y = -y
    return y

EV = {"BIRT": "birth", "CHR": "christening", "BAPM": "baptism", "DEAT": "death", "BURI": "burial",
      "CREM": "cremation", "RESI": "residence", "CENS": "census", "PROB": "probate", "WILL": "will",
      "OCCU": "occupation", "EVEN": "event", "MARR": "marriage"}

# ---- parse GEDCOM ----
people = {}   # idx -> dict
gid_idx = {}
fams = {}
events = []   # (pid, kind, place, year)
lines = open(GED, encoding="utf-8-sig", errors="replace").read().split("\n")
cur = None; curf = None; ev = None; evyear = None; idx = -1
all_tags = Counter()
for line in lines:
    if not line:
        continue
    p = line.split(" ", 2)
    lv = p[0]
    if len(p) < 2:
        continue
    if lv == "0":
        cur = curf = None; ev = None
        if len(p) > 2 and p[2] == "INDI":
            idx += 1; cur = idx; gid_idx[p[1]] = idx
            people[idx] = {"gid": p[1], "name": "", "surn": "", "npfx": ""}
        elif len(p) > 2 and p[2] == "FAM":
            curf = p[1]; fams[curf] = {"members": [], "m": []}
        continue
    tag = p[1]; val = p[2] if len(p) > 2 else ""
    if cur is not None:
        if lv == "1":
            ev = tag; evyear = None
            if tag == "NAME" and not people[cur]["name"]:
                people[cur]["name"] = val
        elif lv == "2":
            if tag == "SURN" and not people[cur]["surn"]:
                people[cur]["surn"] = val.strip()
            elif tag == "NPFX":
                people[cur]["npfx"] = val.strip()
            if ev:
                if tag == "DATE" and evyear is None:
                    evyear = year_of(val)
                elif tag == "PLAC":
                    events.append((cur, EV.get(ev, ev.lower()), val.strip(), evyear))
                    all_tags[ev] += 1
    elif curf is not None:
        f = fams[curf]
        if lv == "1":
            ev = "MARR" if tag in ("MARR",) else None
            if tag in ("HUSB", "WIFE"):
                f["members"].append(val)
            if tag == "MARR":
                f["y"] = None
        elif lv == "2" and ev == "MARR":
            if tag == "DATE" and f.get("y") is None:
                f["y"] = year_of(val)
            elif tag == "PLAC":
                f["m"].append((val.strip(), f.get("y")))
                all_tags["MARR"] += 1
for fid, f in fams.items():
    for pl, y in f["m"]:
        for g in f["members"]:
            if g in gid_idx:
                events.append((gid_idx[g], "marriage", pl, y))

print("place events by tag:", dict(all_tags), "person-events incl. spouses:", len(events))

# public records (names as shown on the site, relationship to Helen, privacy)
recs = {}
for pth in glob.glob(str(ROOT / "public" / "data" / "people" / "*.json")):
    for r in json.load(open(pth)):
        recs[r["i"]] = r
wiki = json.load(open(ROOT / "public" / "data" / "wiki.json"))

# ---- place rules ----
NOTTS = ["nottinghamshire", "notts", "nttngh", "nottinghamshrie", "nottinghamhire", "nottingham"]

def is_notts(n):
    return word(n, *NOTTS) or "england" in n or len(parts(n)) == 1

def wb_exact(n):
    return word(n, "west bridgford", "west bridgeford")

def nottingham_town(n):
    ps = parts(n)
    if "nottingham" not in ps:
        return False
    k = ps.index("nottingham")
    # town is the first component, or only a church/cemetery/castle name comes before it
    return k == 0 or all(re.search(r"church|chapel|cemetery|castle|yard|hospital", x) for x in ps[:k])

def wb_near(n):
    if word(n, "east bridgford", "east bridgeford", "e. bridgeford", "e bridgeford"):
        return is_notts(n)
    if word(n, "bridgford", "bridgeford") and not wb_exact(n):
        return is_notts(n)
    if word(n, "edwalton", "ruddington", "lady bay", "trent bridge"):
        return is_notts(n)
    if word(n, "gamston"):
        # Gamston next to West Bridgford; require Nottinghamshire so other Gamstons are excluded
        return word(n, *NOTTS)
    if word(n, "wilford"):
        return word(n, *NOTTS)  # Wilford, Suffolk is a different place
    return nottingham_town(n)

FR_OK = lambda n: word(n, "morbihan", "bretagne", "brittany", "breizh", "france") or len(parts(n)) == 1

def jo_exact(n):
    return word(n, "josselin") and FR_OK(n)

def jo_near(n):
    return word(n, "ploermel", "guegon", "lanouee", "hellean", "croix-hellean", "la croix hellean", "guillac") and FR_OK(n)

PLACES = [
    dict(key="west-bridgford", name="West Bridgford", exact=wb_exact, nearby=wb_near,
         exactLabel="West Bridgford (including Wilford Hill Cemetery, West Bridgford)",
         nearbyLabel="Nottingham, East Bridgford, Gamston, Edwalton, Ruddington and Wilford",
         note="Exact means the record names West Bridgford. Nearby covers Nottingham itself, East Bridgford (about 8 miles), Gamston, Edwalton, Ruddington and Wilford, all within about 10 miles. Records that only say Nottinghamshire, or name places further out such as Newark, Worksop or Southwell, are not counted. Wilford in Suffolk is a different place."),
    dict(key="josselin", name="Josselin, Brittany", exact=jo_exact, nearby=jo_near,
         exactLabel="Josselin",
         nearbyLabel="Ploërmel, Guégon, Lanouée, Helléan and La Croix-Helléan",
         note="Exact means the record names Josselin. Nearby covers Ploërmel, Guégon, Lanouée, Helléan and La Croix-Helléan, all within about 10 miles. Records that only say Morbihan or Brittany are not counted."),
]

def surname_of(pid):
    s = people[pid]["surn"]
    if s:
        return s
    m = re.search(r"/([^/]*)/", people[pid]["name"])
    return (m.group(1).strip() if m else "")

def person_row(pid, evs):
    r = recs.get(pid, {})
    living = bool(r.get("lv"))
    seen = set(); evl = []
    for kind, place, y in evs:
        if (kind, place, y) in seen:
            continue
        seen.add((kind, place, y))
        evl.append({"k": kind, "p": place, "y": None if living else y})
    row = {"i": pid, "n": r.get("n") or people[pid]["name"].replace("/", "").strip(),
           "r": r.get("r") or "", "ev": evl}
    if not living:
        if r.get("b") is not None: row["b"] = r["b"]
        if r.get("d") is not None: row["d"] = r["d"]
    else:
        row["lv"] = 1
    birth_ev = [y for kind, _pl, y in evs if kind in ("birth", "christening", "baptism") and y is not None]
    if "b" in row and birth_ev and min(abs(row["b"] - by) for by in birth_ev) > 50:
        # stored birth year contradicts the GEDCOM birth record; show the recorded birth year instead
        row["b"] = birth_ev[0]
    sn = surname_of(pid)
    if sn and not living:
        row["sn"] = sn
    return row

SPOT_WORDS = re.compile(r"cemetery|church|churchyard|chapel|cathedral|castle|chateau|abbey|abbaye|priory|prieure|manor|hall|basilique|couvent|convent|chantry", re.I)

def spot_name(place):
    ps = [x.strip() for x in place.split(",") if x.strip()]
    for x in ps:
        if SPOT_WORDS.search(x):
            return x
    return ps[0] if ps else place

out = []
for P in PLACES:
    buckets = {"exact": defaultdict(list), "nearby": defaultdict(list)}
    strings = {"exact": Counter(), "nearby": Counter()}
    for pid, kind, place, y in events:
        n = norm(place)
        if P["exact"](n):
            buckets["exact"][pid].append((kind, place, y)); strings["exact"][place] += 1
        elif P["nearby"](n):
            buckets["nearby"][pid].append((kind, place, y)); strings["nearby"][place] += 1
    for pid in list(buckets["nearby"]):
        if pid in buckets["exact"]:
            del buckets["nearby"][pid]
    groups = {}
    for g in ("exact", "nearby"):
        ppl = [person_row(pid, evs) for pid, evs in buckets[g].items()]
        def sort_year(x):
            ys = [e["y"] for e in x["ev"] if e["y"] is not None]
            if ys: return min(ys)
            return x["b"] if x.get("b") is not None else 9999
        ppl.sort(key=lambda x: (sort_year(x), x["n"]))
        # date span: dated matching events plus the matched people's own birth/death years
        years = [e["y"] for x in ppl for e in x["ev"] if e["y"] is not None]
        for x in ppl:
            birth_ev = [e["y"] for e in x["ev"] if e["k"] in ("birth", "christening", "baptism") and e["y"] is not None]
            for k in ("b", "d"):
                y = x.get(k)
                if y is None:
                    continue
                # skip a stored birth year that contradicts the GEDCOM birth event (bad stored date)
                if k == "b" and birth_ev and min(abs(y - by) for by in birth_ev) > 50:
                    continue
                years.append(y)
        surn = Counter(x["sn"] for x in ppl if x.get("sn"))
        groups[g] = {"count": len(ppl), "events": sum(len(x["ev"]) for x in ppl),
                     "from": min(years) if years else None, "to": max(years) if years else None,
                     "surnames": surn.most_common(8), "people": ppl,
                     "strings": strings[g].most_common()}
    # Notable spots: only spots named in the matched people's own place strings
    spots = {}
    for g in ("exact", "nearby"):
        for x in groups[g]["people"]:
            for e in x["ev"]:
                if SPOT_WORDS.search(e["p"]):
                    key = spot_name(e["p"])
                    key = re.sub(r"^of ", "", key)
                    if re.sub(r"[^a-z]", "", key.lower()) in ("stmaryschurchyard",):
                        key = "St Mary's Churchyard, Nottingham"
                    s = spots.setdefault(key, {"name": key, "strings": set(), "people": {}, "kinds": set(), "group": g})
                    s["strings"].add(e["p"]); s["kinds"].add(e["k"])
                    s["people"][x["i"]] = x["n"]
                    if g == "exact": s["group"] = "exact"
    spot_list = []
    for s in spots.values():
        spot_list.append({"name": s["name"], "strings": sorted(s["strings"]), "kinds": sorted(s["kinds"]),
                          "group": s["group"], "people": [{"i": i, "n": n} for i, n in s["people"].items()]})
    spot_list.sort(key=lambda s: -len(s["people"]))
    out.append({"key": P["key"], "name": P["name"], "exactLabel": P["exactLabel"], "nearbyLabel": P["nearbyLabel"],
                "note": P["note"], "groups": groups, "spots": spot_list})
    print(P["name"], {g: (groups[g]["count"], groups[g]["events"]) for g in groups}, "spots:", [(s["name"], len(s["people"])) for s in spot_list])
    for g in groups:
        print("   ", g, groups[g]["strings"])

OUT.write_text(json.dumps({"places": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("wrote", OUT, OUT.stat().st_size)
