#!/usr/bin/env python3
"""Parse the Flinn RootsMagic GEDCOM into compact public JSON.

Anyone born before 1945 is published in full. Later births with no death
record, and undated close relatives, stay in the tree by name only.
Helen (@I1@) is published by name only. FamilySearch ids, UIDs and LDS
ordinance dates are never written.
"""

from __future__ import annotations

import json
import math
import re
import sys
import time
import unicodedata
import zipfile
from collections import Counter, defaultdict, deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GEDCOM = ROOT / "source" / "flinns.ged"
GAZ = ROOT / "gazetteer"
OUT = ROOT / "public" / "data"
TODAY = (2026, 12, 7)  # site is measured from this export date
# A recorded birth before this year is treated as dead, even with no death record.
DEAD_BEFORE_YEAR = 1945
SHARD = 250
MAX_GEN = 36
FAN_MAX = 2**10 - 1  # generations 0..9

MONTHS = {
    "JAN": 1, "FEB": 2, "MAR": 3, "APR": 4, "MAY": 5, "JUN": 6,
    "JUL": 7, "AUG": 8, "SEP": 9, "OCT": 10, "NOV": 11, "DEC": 12,
}
COURTESY = {
    "mr", "mrs", "miss", "ms", "master", "mister", "spouse", "wife",
    "husband", "senor", "senora", "señor", "señora", "don", "dona",
    "doña", "frau", "herr", "madame", "mme", "mlle", "sig", "sigra",
    "rev", "reverend", "captain", "doctor", "dr", "prof", "professor",
    "mr.", "mrs.", "ms.", "miss.", "mrs-", "frau.", "dom", "donna",
    "frau", "heer", "n.h.", "e", "*e", "*", "spouse of", "wife of",
    "husband of", "queen to",
}
VAGUE = {
    "europe", "europa", "asia", "africa", "americas", "america",
    "north america", "south america", "oceania", "unknown", "at sea",
    "sea", "ocean", "worldwide", "earth", "asia or europe",
    "europe or asia", "various", "other",
}
JUNK_NAME = re.compile(r"generations|unknown|\bmis\b|unnamed|no name|n\.n\.", re.I)


def log(msg: str) -> None:
    print(msg, flush=True)


def dumps(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(dumps(obj), encoding="utf-8")


def norm_key(s: str) -> str:
    s = (s or "").strip().lower().replace("’", "'").replace("`", "'")
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\bst\b", "saint", s)
    s = re.sub(r"\bmt\b", "mount", s)
    return s


def ordinal(n: int) -> str:
    if 10 <= (n % 100) <= 20:
        suf = "th"
    else:
        suf = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suf}"


def great_prefix(n: int) -> str:
    if n <= 0:
        return ""
    if n == 1:
        return "great-"
    if n == 2:
        return "great-great-"
    return f"{ordinal(n)} great-"


def ancestor_word(gen: int, sex: str) -> str:
    noun = {"M": "father", "F": "mother"}.get(sex, "parent")
    base = {"M": "grandfather", "F": "grandmother"}.get(sex, "grandparent")
    if gen == 1:
        return noun
    if gen == 2:
        return base
    n = gen - 2
    if n == 1:
        return f"great-{base}"
    return f"{ordinal(n)} great-{base}"


def descendant_word(gen: int, sex: str) -> str:
    child = {"M": "son", "F": "daughter"}.get(sex, "child")
    if gen == 1:
        return child
    grand = {"M": "grandson", "F": "granddaughter"}.get(sex, "grandchild")
    if gen == 2:
        return grand
    n = gen - 2
    if n == 1:
        return f"great-grand{child}"
    return f"{ordinal(n)} great-grand{child}"


def removed_phrase(rem: int) -> str:
    if rem == 0:
        return ""
    if rem == 1:
        return " once removed"
    if rem == 2:
        return " twice removed"
    return f" {rem} times removed"


def cousin_label(g1: int, g2: int) -> str:
    n = min(g1, g2) - 1
    rem = abs(g1 - g2)
    return f"{ordinal(n)} cousin{removed_phrase(rem)}"


def uncle_word(g1: int, sex: str) -> str:
    noun = {"M": "uncle", "F": "aunt"}.get(sex, "uncle or aunt")
    return f"{great_prefix(g1 - 2)}{noun}"


def niece_word(g2: int, sex: str) -> str:
    noun = {"M": "nephew", "F": "niece"}.get(sex, "nephew or niece")
    return f"{great_prefix(g2 - 2)}{noun}"


def blood_label(g1: int, g2: int, sex: str, half: bool = False) -> str:
    if g1 == 0 and g2 == 0:
        return "self"
    if g2 == 0 and g1 > 0:
        return ancestor_word(g1, sex)
    if g1 == 0 and g2 > 0:
        return descendant_word(g2, sex)
    if g1 == 1 and g2 == 1:
        word = {"M": "brother", "F": "sister"}.get(sex, "sibling")
        return ("half-" + word) if half else word
    if g2 == 1 and g1 > 1:
        return uncle_word(g1, sex)
    if g1 == 1 and g2 > 1:
        return niece_word(g2, sex)
    if g1 >= 2 and g2 >= 2:
        return cousin_label(g1, g2)
    return "relative"


def spouse_phrase(blood: str, sex: str) -> str:
    role = {"M": "husband", "F": "wife"}.get(sex, "spouse")
    if blood in ("brother", "sister", "half-brother", "half-sister"):
        return "brother-in-law" if sex == "M" else "sister-in-law" if sex == "F" else f"{role} of Helen's {blood}"
    if blood in ("son", "daughter"):
        return "son-in-law" if sex == "M" else "daughter-in-law" if sex == "F" else f"{role} of Helen's {blood}"
    if "uncle" in blood or "aunt" in blood:
        who = "uncle" if sex == "M" else "aunt" if sex == "F" else "relative"
        return f"{who} by marriage"
    return f"{role} of Helen's {blood}"


def parse_date(s: str):
    """Return dict y,m,d,approx or None. Years are negative for BC."""
    if not s:
        return None
    raw = s.strip().upper().replace(".", " ")
    raw = re.sub(r"\s+", " ", raw).strip()
    if not raw or raw in {"Y", "UNKNOWN", "?"}:
        return None
    approx = bool(re.match(r"^(ABT|BEF|AFT|EST|CAL|INT|ABOUT|CIRCA|C)\b", raw))
    bc = bool(re.search(r"\bB\.?C\.?E?\.?\b", raw))
    # 1732/33 -> 1733
    slash = re.search(r"(\d{3,4})\s*/\s*(\d{2,4})", raw)
    forced = None
    if slash:
        y1 = int(slash.group(1))
        y2 = int(slash.group(2))
        if y2 < 100:
            y2 = (y1 // 100) * 100 + y2
            if y2 < y1:
                y2 += 100
        forced = y2
        approx = True
    if raw.startswith("BET ") and " AND " in raw:
        nums = [int(x) for x in re.findall(r"\d{1,4}", raw)]
        if len(nums) >= 2:
            y = (nums[0] + nums[1]) // 2
            if bc:
                y = -y
            if not plausible_year(y, bc):
                return None
            return {"y": y, "m": None, "d": None, "approx": True}
    if raw.startswith("FROM ") and " TO " in raw:
        nums = [int(x) for x in re.findall(r"\d{1,4}", raw)]
        if len(nums) >= 2:
            y = (nums[0] + nums[1]) // 2
            if bc:
                y = -y
            if not plausible_year(y, bc):
                return None
            return {"y": y, "m": None, "d": None, "approx": True}
    body = re.sub(r"^(ABT|BEF|AFT|EST|CAL|INT|ABOUT|CIRCA|C)\b\s*", "", raw)
    m = re.search(
        r"(?:(\d{1,2})\s+)?(?:(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+)?(\d{1,4})\b",
        body,
    )
    if not m and forced is None:
        return None
    day = int(m.group(1)) if m and m.group(1) else None
    month = MONTHS.get(m.group(2)) if m and m.group(2) else None
    year = forced if forced is not None else int(m.group(3))
    if bc:
        year = -abs(year)
    if day and (day < 1 or day > 31):
        day = None
    if not plausible_year(year, bc):
        return None
    # A lone small number with no month is too ambiguous (day fragments).
    if month is None and day is None and m and len(m.group(3)) < 3 and not bc and forced is None:
        if year < 100 and not re.fullmatch(r"\d{1,4}", body.strip()):
            return None
    return {"y": year, "m": month, "d": day, "approx": approx}


def has_explicit_month(dt) -> bool:
    """A month counts only when the record names one. A bare year is not 1 January."""
    return bool(dt and dt.get("m") and not dt.get("approx"))


def plausible_year(year: int, bc: bool) -> bool:
    if bc or year < 0:
        return -4000 <= year <= -1
    return 1 <= year <= TODAY[0]


def born_before_1945(dt) -> bool:
    """True when a birth or baptism year is known and falls before 1945."""
    if not dt or dt.get("y") is None:
        return False
    return dt["y"] < DEAD_BEFORE_YEAR


def born_1945_or_later(dt) -> bool:
    if not dt or dt.get("y") is None:
        return False
    return dt["y"] >= DEAD_BEFORE_YEAR


def year_label(y) -> str:
    if y is None:
        return ""
    if y < 0:
        return f"{-y} BC"
    return str(y)


_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def exact_date_text(dt) -> str | None:
    if not dt or dt.get("approx") or not dt.get("m") or not dt.get("d") or dt.get("y") is None:
        return None
    return f"{dt['d']} {_MONTHS[dt['m'] - 1]} {year_label(dt['y'])}"


def completed_age(person: Person):
    """Whole years between exact birth and death dates. None if estimated or implausible."""
    birth, death = person.birth, person.death
    if not exact_date_text(birth) or not exact_date_text(death):
        return None
    age = death["y"] - birth["y"]
    if (death["m"], death["d"]) < (birth["m"], birth["d"]):
        age -= 1
    if age < 1 or age > 110:
        return None
    return age


def century_start(year: int) -> int:
    if year >= 0:
        return (year // 100) * 100
    return -(((-year - 1) // 100 + 1) * 100)


def century_label(start: int) -> str:
    if start >= 0:
        return f"{start}s"
    return f"{-start - 100}s BC" if False else f"{abs(start)}–{abs(start + 99)} BC"


def first_token(givn: str) -> str:
    if not givn:
        return ""
    raw = givn.replace('"', " ").replace("'", " ")
    parts = raw.split()
    if not parts:
        return ""
    t = parts[0]
    t = re.sub(r"[^A-Za-zÀ-ÖØ-öø-ÿ'\-]", "", t)
    if len(t) < 2:
        return ""
    low = t.casefold()
    if low in {"of", "the", "de", "van", "von", "sir", "lady", "king", "queen", "unknown", "infant"}:
        return ""
    if t.isupper() or t.islower():
        return t.title()
    return t


def junk_person_name(name: str) -> bool:
    if not name or not name.strip():
        return True
    return bool(JUNK_NAME.search(name))


# ---------------------------------------------------------------------------
# GEDCOM
# ---------------------------------------------------------------------------

def iter_gedcom(path: Path):
    with path.open(encoding="utf-8-sig", errors="replace") as f:
        for line in f:
            line = line.rstrip("\n").rstrip("\r")
            if not line or not line[0].isdigit():
                continue
            sp = line.find(" ")
            if sp < 0:
                continue
            try:
                level = int(line[:sp])
            except ValueError:
                continue
            rest = line[sp + 1 :]
            pointer = None
            if rest.startswith("@"):
                sp2 = rest.find(" ")
                if sp2 > 1 and rest[sp2 - 1] == "@":
                    pointer = rest[:sp2]
                    rest = rest[sp2 + 1 :]
            sp3 = rest.find(" ")
            if sp3 < 0:
                tag, val = rest, ""
            else:
                tag, val = rest[:sp3], rest[sp3 + 1 :]
            yield level, pointer, tag, val


class Person:
    __slots__ = (
        "i", "gid", "raw", "givn", "surn", "npfx", "nsfx", "sex",
        "birth", "death", "chris", "buri", "bplace", "dplace", "cplace", "uplace",
        "has_deat", "famc", "fams", "display", "gfirst", "surname",
        "by", "dy", "bm", "bd", "father", "mother", "parents_all",
        "living", "tier", "evidence", "curated",
        "_blabel", "_bcountry", "_dlabel", "_dcountry", "_bcoord", "_dcoord",
    )

    def __init__(self, i, gid):
        self.i = i
        self.gid = gid
        self.raw = ""
        self.givn = ""
        self.surn = ""
        self.npfx = ""
        self.nsfx = ""
        self.sex = ""
        self.birth = None
        self.death = None
        self.chris = None
        self.buri = None
        self.bplace = ""
        self.dplace = ""
        self.cplace = ""
        self.uplace = ""
        self.has_deat = False
        self.famc = []
        self.fams = []
        self.display = ""
        self.gfirst = ""
        self.surname = ""
        self.by = None
        self.dy = None
        self.bm = None
        self.bd = None
        self.father = None
        self.mother = None
        self.parents_all = []
        self.living = False
        self.tier = None
        self.evidence = None
        self.curated = None
        self._blabel = ""
        self._bcountry = ""
        self._dlabel = ""
        self._dcountry = ""
        self._bcoord = None
        self._dcoord = None


class Family:
    __slots__ = ("i", "gid", "h", "w", "ch", "marr", "mplace")

    def __init__(self, i, gid):
        self.i = i
        self.gid = gid
        self.h = None
        self.w = None
        self.ch = []
        self.marr = None
        self.mplace = ""


def parse_gedcom(path: Path):
    people = []
    families = []
    gid_p = {}
    gid_f = {}
    cur_p = None
    cur_f = None
    event = None
    t0 = time.time()
    nlines = 0
    for level, pointer, tag, val in iter_gedcom(path):
        nlines += 1
        if level == 0:
            cur_p = None
            cur_f = None
            event = None
            if tag == "INDI" and pointer:
                cur_p = Person(len(people), pointer)
                people.append(cur_p)
                gid_p[pointer] = cur_p.i
            elif tag == "FAM" and pointer:
                cur_f = Family(len(families), pointer)
                families.append(cur_f)
                gid_f[pointer] = cur_f.i
            continue
        if cur_p is not None:
            if level == 1:
                event = tag
                if tag == "NAME":
                    cur_p.raw = val
                elif tag == "SEX":
                    cur_p.sex = val[:1].upper() if val else ""
                elif tag == "DEAT":
                    cur_p.has_deat = True
                elif tag == "FAMC" and val in ("",) or (tag == "FAMC" and val.startswith("@")):
                    cur_p.famc.append(val)
                elif tag == "FAMS" and val.startswith("@"):
                    cur_p.fams.append(val)
            elif level == 2 and event:
                if event == "NAME" and tag == "GIVN":
                    cur_p.givn = val.strip()
                elif event == "NAME" and tag == "SURN":
                    cur_p.surn = val.strip()
                elif event == "NAME" and tag == "NPFX":
                    cur_p.npfx = val.strip()
                elif event == "NAME" and tag == "NSFX":
                    cur_p.nsfx = val.strip()
                elif tag == "DATE" and event in {"BIRT", "DEAT", "CHR", "BURI"}:
                    dt = parse_date(val)
                    if event == "BIRT":
                        cur_p.birth = dt
                    elif event == "DEAT":
                        cur_p.death = dt
                    elif event == "CHR":
                        cur_p.chris = dt
                    elif event == "BURI":
                        cur_p.buri = dt
                elif tag == "PLAC" and event in {"BIRT", "DEAT", "CHR", "BURI"}:
                    if event == "BIRT":
                        cur_p.bplace = val.strip()
                    elif event == "DEAT":
                        cur_p.dplace = val.strip()
                    elif event == "CHR":
                        cur_p.cplace = val.strip()
                    elif event == "BURI":
                        cur_p.uplace = val.strip()
        elif cur_f is not None:
            if level == 1:
                event = tag
                if tag == "HUSB" and val.startswith("@"):
                    cur_f.h = val
                elif tag == "WIFE" and val.startswith("@"):
                    cur_f.w = val
                elif tag == "CHIL" and val.startswith("@"):
                    cur_f.ch.append(val)
            elif level == 2 and event == "MARR":
                if tag == "DATE":
                    cur_f.marr = parse_date(val)
                elif tag == "PLAC":
                    cur_f.mplace = val.strip()
    # resolve ids
    for f in families:
        f.h = gid_p.get(f.h) if f.h else None
        f.w = gid_p.get(f.w) if f.w else None
        f.ch = [gid_p[c] for c in f.ch if c in gid_p]
    for p in people:
        p.famc = [gid_f[x] for x in p.famc if x in gid_f]
        p.fams = [gid_f[x] for x in p.fams if x in gid_f]
    log(f"Parsed {len(people):,} people, {len(families):,} families, {nlines:,} lines in {time.time()-t0:.1f}s")
    return people, families


def finish_names(people: list[Person]) -> None:
    for p in people:
        g = (p.givn or "").strip()
        s = (p.surn or "").strip()
        if (not g or not s) and p.raw:
            m = re.match(r"([^/]*)/([^/]*)/?(.*)$", p.raw)
            if m:
                g = g or m.group(1).strip()
                s = s or m.group(2).strip()
                if not p.nsfx:
                    p.nsfx = m.group(3).strip().strip(",")
            elif not g:
                g = p.raw.strip()
        g = re.sub(r"\s+", " ", g).strip(" ,")
        s = re.sub(r"\s+", " ", s).strip(" ,")
        p.givn = g
        p.surn = s
        base = (g + " " + s).strip() or "Unknown"
        name = base
        tier = classify_title(p.npfx, p.nsfx)
        if tier and p.npfx and norm_key(p.npfx) not in COURTESY:
            if p.npfx.lower() not in name.lower():
                name = f"{p.npfx} {name}"
        ns = (p.nsfx or "").strip()
        if ns and norm_key(ns) not in {"i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "jr", "sr", "esq"}:
            if ns.lower() not in name.lower():
                name = f"{name} {ns}"
        name = re.sub(r"\s+", " ", name).strip()
        if len(name) > 140:
            name = name[:137] + "…"
        p.display = name
        p.gfirst = first_token(g)
        p.surname = s
        p.tier = tier
        # effective dates: birth, else christening; death, else burial
        b = p.birth or p.chris
        d = p.death or p.buri
        if b:
            p.by = b["y"]
            p.bm = b["m"]
            p.bd = b["d"]
        if d:
            p.dy = d["y"]
        # drop impossible ages (death long before birth) — keep the birth, drop the death year
        if p.by is not None and p.dy is not None and p.dy + 1 < p.by:
            p.dy = None


def title_blob(npfx: str, nsfx: str) -> str:
    return norm_key(f"{npfx} {nsfx}")


def classify_title(npfx: str, nsfx: str):
    n = norm_key(npfx)
    s = norm_key(nsfx)
    if n in COURTESY or n.startswith("spouse") or n.startswith("wife of") or n.startswith("husband of"):
        n = ""
    if n.startswith("queen to"):
        n = ""
    blob = (n + " " + s).strip()
    if not blob:
        return None
    if re.search(r"\b(high king|king|queen|emperor|empress|pharaoh|tsar|tzar|czar|sultan|kaiser|caliph|imperator)\b", blob):
        # "king of arms" is a heraldic office
        if re.search(r"\bking of arms\b", blob) and not re.search(r"\bking of (?!arms)", blob):
            pass
        else:
            return "monarch"
    if re.search(r"\b(grand prince|grand duke|grand duchess|prince|princess|infante|infanta|prinz|prinzessin|principessa)\b", blob):
        return "prince"
    if re.search(r"\b(pope|archbishop|cardinal)\b", blob):
        return "noble"
    if re.search(
        r"\b(duke|duchess|herzog|earl|countess|count|graf|grafin|comte|comtesse|conde|condesa|marquess|marquis|marquise|marchese|markgraf|viscount|viscountess|vicomte|baron|baroness|lord|lady|jarl)\b",
        blob,
    ):
        return "noble"
    if n in {"sir", "dame", "sir knight", "knight", "chevalier", "ridder"} or s in {"knight", "knt"}:
        return "knight"
    if n in {"saint", "st"}:
        return "saint"
    return None


def evidence_for(p: Person) -> str:
    return ""


# Curated well-known people. A hit still requires the evidence in `ok`.
def curated_hits(p: Person):
    blob = norm_key(f"{p.display} {p.givn} {p.surn} {p.raw}")
    title = title_blob(p.npfx, p.nsfx)
    y = p.by
    hits = []

    def add(key, label, why):
        hits.append((key, label, why))

    if "conqueror" in blob and "gernon" not in blob and (
        (y and 1020 <= y <= 1036) or "king of england" in title
    ):
        add("conqueror", "William the Conqueror", "the name and dates match William I, called the Conqueror, duke of Normandy and king of England")
    if "charlemagne" in blob and "salzburg" not in blob and (
        (y and 740 <= y <= 755) or "emperor" in title
    ):
        add("charlemagne", "Charlemagne", "the name and dates match Charlemagne, king of the Franks and emperor from 800")
    if ("brian boru" in blob or ("mac cennetig" in blob and "brian" in blob)) and (
        (y and 920 <= y <= 960) or "king" in title
    ):
        add("brian-boru", "Brian Boru", "the name and dates match Brian Boru, high king of Ireland, killed at Clontarf in 1014")
    if re.search(r"\bboudic", blob) or "boadicea" in blob:
        add("boudica", "Boudica", "the family file uses the distinctive name Boudica")
    if "alfred" in blob and "great" in blob and ((y and 840 <= y <= 860) or "king" in title):
        add("alfred", "Alfred the Great", "the name and dates match Alfred the Great, king of the Anglo-Saxons")
    if "eleanor" in blob and "aquitaine" in blob and (y is None or 1118 <= y <= 1126):
        add("eleanor", "Eleanor of Aquitaine", "the name matches Eleanor of Aquitaine")
    if re.search(r"\bhenry\b", blob) and re.search(r"\bviii\b", blob) and (y and 1488 <= y <= 1494) and ("king" in title or "england" in title):
        add("henry-viii", "Henry VIII", "the name and birth year match Henry VIII, king of England")
    if re.search(r"\bhenry\b", blob) and re.search(r"\bv\b", blob) and "viii" not in blob and (y and 1384 <= y <= 1390) and "king" in title:
        add("henry-v", "Henry V", "the name and birth year match Henry V, king of England")
    if "elizabeth" in blob and "queen" in title and y and 1530 <= y <= 1536 and "austria" not in blob:
        add("elizabeth-i", "Elizabeth I", "the name, title and birth year match Elizabeth I, queen of England")
    if "victoria" in blob and "queen" in title and y and 1817 <= y <= 1821 and "prasu" not in blob:
        add("victoria", "Queen Victoria", "the name, title and birth year match Victoria, queen of the United Kingdom")
    if "mary" in blob and ("scots" in blob or "scotland" in title) and "queen" in title and y and 1540 <= y <= 1544:
        add("mary-scots", "Mary, Queen of Scots", "the name, title and birth year match Mary, Queen of Scots")
    if "bruce" in blob and "robert" in blob and "king" in title and y and 1268 <= y <= 1280:
        add("bruce", "Robert the Bruce", "the name, title and birth year match Robert I of Scotland")
    if "wallace" in blob and "william" in blob and y and 1267 <= y <= 1276:
        add("wallace", "William Wallace", "the name and birth year match William Wallace")
    if "nine hostages" in blob or "noigiallach" in blob or "noigiallach" in blob:
        add("niall", "Niall of the Nine Hostages", "the family file uses this distinctive legendary name")
    if "capet" in blob and ("hugh" in blob or "hugues" in blob):
        add("capet", "Hugh Capet", "the name matches Hugh Capet, king of the Franks")
    if ("joan of arc" in blob or "jeanne d arc" in blob or "jeanne darc" in blob) and (y is None or 1408 <= y <= 1416):
        add("joan", "Joan of Arc", "the name matches Joan of Arc")
    if "shakespeare" in blob and "william" in blob and y and 1560 <= y <= 1568:
        add("shakespeare", "William Shakespeare", "the name and birth year match William Shakespeare")
    if "newton" in blob and "isaac" in blob and y and 1640 <= y <= 1646:
        add("newton", "Isaac Newton", "the name and birth year match Isaac Newton")
    if ("churchill" in blob and "winston" in blob and y and 1870 <= y <= 1878):
        add("churchill", "Winston Churchill", "the name and birth year match Winston Churchill")
    if "washington" in blob and "george" in blob and y and 1728 <= y <= 1736:
        add("washington", "George Washington", "the name and birth year match George Washington")
    if "lincoln" in blob and "abraham" in blob and y and 1805 <= y <= 1813:
        add("lincoln", "Abraham Lincoln", "the name and birth year match Abraham Lincoln")
    if "bonaparte" in blob and "napoleon" in blob and y and 1765 <= y <= 1773:
        add("napoleon", "Napoleon Bonaparte", "the name and birth year match Napoleon Bonaparte")
    if "cromwell" in blob and "oliver" in blob and y and 1595 <= y <= 1603:
        add("cromwell", "Oliver Cromwell", "the name and birth year match Oliver Cromwell")
    if "columbus" in blob and ("christopher" in blob or "cristoforo" in blob) and y and 1446 <= y <= 1456:
        add("columbus", "Christopher Columbus", "the name and birth year match Christopher Columbus")
    if "luther" in blob and "martin" in blob and y and 1480 <= y <= 1486:
        add("luther", "Martin Luther", "the name and birth year match Martin Luther")
    if ("genghis" in blob or "chinggis" in blob or "temujin" in blob) and (y is None or 1155 <= y <= 1170):
        add("genghis", "Genghis Khan", "the name matches Genghis Khan")
    if "caesar" in blob and "julius" in blob and y and -110 <= y <= -90:
        add("caesar", "Julius Caesar", "the name and dates match Julius Caesar")
    if "glyndwr" in blob or "glendower" in blob:
        add("glyndwr", "Owain Glyndŵr", "the family file uses this distinctive name")
    if ("kenneth" in blob or "cinaed" in blob) and ("macalpin" in blob or "alpin" in blob) and (y and 800 <= y <= 860 or "king" in title):
        add("macalpin", "Kenneth MacAlpin", "the name matches Cináed mac Ailpín, king of the Picts")
    if "granuaile" in blob or ("grace" in blob and "malley" in blob and y and 1525 <= y <= 1540):
        add("omalley", "Grace O'Malley", "the name and dates match Grace O'Malley")
    return hits


# ---------------------------------------------------------------------------
# Geocoder
# ---------------------------------------------------------------------------

# (name, country display, iso, admin1 hint, lat, lng)
REGIONS = [
    ("Bedfordshire", "England", "GB", "ENG", 52.10, -0.46),
    ("Berkshire", "England", "GB", "ENG", 51.45, -1.25),
    ("Buckinghamshire", "England", "GB", "ENG", 51.80, -0.81),
    ("Cambridgeshire", "England", "GB", "ENG", 52.25, 0.12),
    ("Cheshire", "England", "GB", "ENG", 53.20, -2.60),
    ("Cornwall", "England", "GB", "ENG", 50.40, -4.80),
    ("Cumberland", "England", "GB", "ENG", 54.60, -3.10),
    ("Derbyshire", "England", "GB", "ENG", 53.10, -1.60),
    ("Devon", "England", "GB", "ENG", 50.70, -3.80),
    ("Dorset", "England", "GB", "ENG", 50.75, -2.30),
    ("Durham", "England", "GB", "ENG", 54.70, -1.60),
    ("County Durham", "England", "GB", "ENG", 54.70, -1.60),
    ("Essex", "England", "GB", "ENG", 51.75, 0.60),
    ("Gloucestershire", "England", "GB", "ENG", 51.85, -2.20),
    ("Hampshire", "England", "GB", "ENG", 51.05, -1.30),
    ("Herefordshire", "England", "GB", "ENG", 52.08, -2.72),
    ("Hertfordshire", "England", "GB", "ENG", 51.80, -0.20),
    ("Huntingdonshire", "England", "GB", "ENG", 52.35, -0.18),
    ("Isle of Wight", "England", "GB", "ENG", 50.68, -1.30),
    ("Kent", "England", "GB", "ENG", 51.20, 0.70),
    ("Lancashire", "England", "GB", "ENG", 53.80, -2.60),
    ("Leicestershire", "England", "GB", "ENG", 52.65, -1.15),
    ("Lincolnshire", "England", "GB", "ENG", 53.20, -0.30),
    ("Middlesex", "England", "GB", "ENG", 51.50, -0.35),
    ("Norfolk", "England", "GB", "ENG", 52.65, 1.00),
    ("Northamptonshire", "England", "GB", "ENG", 52.27, -0.85),
    ("Northumberland", "England", "GB", "ENG", 55.25, -2.00),
    ("Nottinghamshire", "England", "GB", "ENG", 53.10, -1.05),
    ("Oxfordshire", "England", "GB", "ENG", 51.76, -1.25),
    ("Rutland", "England", "GB", "ENG", 52.66, -0.64),
    ("Shropshire", "England", "GB", "ENG", 52.65, -2.70),
    ("Somerset", "England", "GB", "ENG", 51.10, -2.90),
    ("Staffordshire", "England", "GB", "ENG", 52.80, -2.05),
    ("Suffolk", "England", "GB", "ENG", 52.20, 1.00),
    ("Surrey", "England", "GB", "ENG", 51.25, -0.45),
    ("Sussex", "England", "GB", "ENG", 50.95, -0.15),
    ("East Sussex", "England", "GB", "ENG", 50.90, 0.25),
    ("West Sussex", "England", "GB", "ENG", 50.95, -0.50),
    ("Warwickshire", "England", "GB", "ENG", 52.28, -1.58),
    ("Westmorland", "England", "GB", "ENG", 54.50, -2.60),
    ("Wiltshire", "England", "GB", "ENG", 51.30, -1.90),
    ("Worcestershire", "England", "GB", "ENG", 52.20, -2.15),
    ("Yorkshire", "England", "GB", "ENG", 54.00, -1.40),
    ("East Riding of Yorkshire", "England", "GB", "ENG", 53.90, -0.50),
    ("North Riding of Yorkshire", "England", "GB", "ENG", 54.25, -1.40),
    ("West Riding of Yorkshire", "England", "GB", "ENG", 53.75, -1.50),
    ("East Riding", "England", "GB", "ENG", 53.90, -0.50),
    ("North Riding", "England", "GB", "ENG", 54.25, -1.40),
    ("West Riding", "England", "GB", "ENG", 53.75, -1.50),
    ("Aberdeenshire", "Scotland", "GB", "SCT", 57.15, -2.60),
    ("Angus", "Scotland", "GB", "SCT", 56.70, -2.90),
    ("Argyll", "Scotland", "GB", "SCT", 56.30, -5.30),
    ("Argyll and Bute", "Scotland", "GB", "SCT", 56.20, -5.50),
    ("Ayrshire", "Scotland", "GB", "SCT", 55.40, -4.50),
    ("Banffshire", "Scotland", "GB", "SCT", 57.50, -3.00),
    ("Berwickshire", "Scotland", "GB", "SCT", 55.80, -2.35),
    ("Bute", "Scotland", "GB", "SCT", 55.75, -5.20),
    ("Caithness", "Scotland", "GB", "SCT", 58.45, -3.30),
    ("Clackmannanshire", "Scotland", "GB", "SCT", 56.12, -3.75),
    ("Dumfriesshire", "Scotland", "GB", "SCT", 55.15, -3.50),
    ("Dunbartonshire", "Scotland", "GB", "SCT", 56.00, -4.50),
    ("East Lothian", "Scotland", "GB", "SCT", 55.95, -2.75),
    ("Fife", "Scotland", "GB", "SCT", 56.25, -3.05),
    ("Inverness-shire", "Scotland", "GB", "SCT", 57.20, -4.70),
    ("Inverness", "Scotland", "GB", "SCT", 57.48, -4.22),
    ("Kincardineshire", "Scotland", "GB", "SCT", 56.90, -2.40),
    ("Lanarkshire", "Scotland", "GB", "SCT", 55.60, -3.80),
    ("Midlothian", "Scotland", "GB", "SCT", 55.85, -3.15),
    ("Moray", "Scotland", "GB", "SCT", 57.50, -3.30),
    ("Orkney", "Scotland", "GB", "SCT", 59.00, -3.00),
    ("Peeblesshire", "Scotland", "GB", "SCT", 55.65, -3.20),
    ("Perthshire", "Scotland", "GB", "SCT", 56.60, -3.80),
    ("Renfrewshire", "Scotland", "GB", "SCT", 55.85, -4.50),
    ("Ross and Cromarty", "Scotland", "GB", "SCT", 57.70, -5.00),
    ("Roxburghshire", "Scotland", "GB", "SCT", 55.50, -2.50),
    ("Selkirkshire", "Scotland", "GB", "SCT", 55.55, -2.95),
    ("Shetland", "Scotland", "GB", "SCT", 60.35, -1.25),
    ("Stirlingshire", "Scotland", "GB", "SCT", 56.10, -4.00),
    ("Sutherland", "Scotland", "GB", "SCT", 58.05, -4.50),
    ("West Lothian", "Scotland", "GB", "SCT", 55.90, -3.50),
    ("Wigtownshire", "Scotland", "GB", "SCT", 54.85, -4.70),
    ("Highlands", "Scotland", "GB", "SCT", 57.30, -4.50),
    ("Glamorgan", "Wales", "GB", "WLS", 51.60, -3.60),
    ("Monmouthshire", "Wales", "GB", "WLS", 51.70, -2.90),
    ("Carmarthenshire", "Wales", "GB", "WLS", 51.85, -4.20),
    ("Pembrokeshire", "Wales", "GB", "WLS", 51.80, -4.90),
    ("Cardiganshire", "Wales", "GB", "WLS", 52.20, -4.00),
    ("Ceredigion", "Wales", "GB", "WLS", 52.20, -4.00),
    ("Brecknockshire", "Wales", "GB", "WLS", 51.95, -3.40),
    ("Breconshire", "Wales", "GB", "WLS", 51.95, -3.40),
    ("Powys", "Wales", "GB", "WLS", 52.30, -3.40),
    ("Radnorshire", "Wales", "GB", "WLS", 52.25, -3.30),
    ("Montgomeryshire", "Wales", "GB", "WLS", 52.60, -3.30),
    ("Denbighshire", "Wales", "GB", "WLS", 53.10, -3.40),
    ("Flintshire", "Wales", "GB", "WLS", 53.20, -3.10),
    ("Caernarfonshire", "Wales", "GB", "WLS", 53.10, -4.20),
    ("Carnarvonshire", "Wales", "GB", "WLS", 53.10, -4.20),
    ("Gwynedd", "Wales", "GB", "WLS", 52.90, -3.90),
    ("Anglesey", "Wales", "GB", "WLS", 53.28, -4.36),
    ("Merionethshire", "Wales", "GB", "WLS", 52.80, -3.80),
    ("Antrim", "Ireland", "IE", "", 54.80, -6.10),
    ("Down", "Ireland", "IE", "", 54.35, -5.90),
    ("Armagh", "Ireland", "IE", "", 54.35, -6.65),
    ("Tyrone", "Ireland", "IE", "", 54.60, -7.20),
    ("Londonderry", "Ireland", "IE", "", 54.90, -7.00),
    ("Derry", "Ireland", "IE", "", 54.90, -7.00),
    ("Fermanagh", "Ireland", "IE", "", 54.35, -7.60),
    ("Donegal", "Ireland", "IE", "", 54.80, -8.00),
    ("Mayo", "Ireland", "IE", "", 53.90, -9.20),
    ("Sligo", "Ireland", "IE", "", 54.20, -8.50),
    ("Leitrim", "Ireland", "IE", "", 54.10, -8.00),
    ("Cavan", "Ireland", "IE", "", 53.99, -7.36),
    ("Monaghan", "Ireland", "IE", "", 54.25, -6.97),
    ("Louth", "Ireland", "IE", "", 53.90, -6.40),
    ("Meath", "Ireland", "IE", "", 53.60, -6.70),
    ("Westmeath", "Ireland", "IE", "", 53.50, -7.40),
    ("Longford", "Ireland", "IE", "", 53.70, -7.70),
    ("Offaly", "Ireland", "IE", "", 53.20, -7.50),
    ("Kings County", "Ireland", "IE", "", 53.20, -7.50),
    ("Laois", "Ireland", "IE", "", 53.00, -7.30),
    ("Queens County", "Ireland", "IE", "", 53.00, -7.30),
    ("Kildare", "Ireland", "IE", "", 53.20, -6.80),
    ("Wicklow", "Ireland", "IE", "", 52.98, -6.40),
    ("Wexford", "Ireland", "IE", "", 52.40, -6.60),
    ("Carlow", "Ireland", "IE", "", 52.70, -6.80),
    ("Kilkenny", "Ireland", "IE", "", 52.65, -7.25),
    ("Waterford", "Ireland", "IE", "", 52.20, -7.50),
    ("Tipperary", "Ireland", "IE", "", 52.50, -8.00),
    ("Limerick", "Ireland", "IE", "", 52.50, -8.70),
    ("Clare", "Ireland", "IE", "", 52.80, -9.00),
    ("Kerry", "Ireland", "IE", "", 52.10, -9.60),
    ("Roscommon", "Ireland", "IE", "", 53.60, -8.20),
    ("Galway", "Ireland", "IE", "", 53.30, -9.00),
    ("Cork", "Ireland", "IE", "", 51.90, -8.50),
    ("Dublin", "Ireland", "IE", "", 53.35, -6.26),
    ("Ulster", "Ireland", "IE", "", 54.60, -7.00),
    ("Leinster", "Ireland", "IE", "", 53.30, -6.80),
    ("Munster", "Ireland", "IE", "", 52.20, -8.60),
    ("Connacht", "Ireland", "IE", "", 53.80, -8.80),
    ("Connaught", "Ireland", "IE", "", 53.80, -8.80),
    ("Normandy", "Normandy", "FR", "", 49.10, 0.10),
    ("Normandie", "Normandy", "FR", "", 49.10, 0.10),
    ("Brittany", "France", "FR", "", 48.20, -2.80),
    ("Bretagne", "France", "FR", "", 48.20, -2.80),
    ("Aquitaine", "France", "FR", "", 44.80, -0.60),
    ("Provence", "France", "FR", "", 43.60, 5.50),
    ("Gascony", "France", "FR", "", 43.90, -0.50),
    ("Anjou", "France", "FR", "", 47.47, -0.55),
    ("Poitou", "France", "FR", "", 46.60, 0.30),
    ("Burgundy", "France", "FR", "", 47.10, 4.80),
    ("Bourgogne", "France", "FR", "", 47.10, 4.80),
    ("Flanders", "Belgium", "BE", "", 51.00, 3.20),
    ("Lombardy", "Italy", "IT", "", 45.60, 9.80),
    ("Tuscany", "Italy", "IT", "", 43.40, 11.10),
    ("Bavaria", "Germany", "DE", "", 48.80, 11.50),
    ("Saxony", "Germany", "DE", "", 51.10, 13.40),
    ("Bohemia", "Czechia", "CZ", "", 49.80, 14.40),
    ("Castile", "Spain", "ES", "", 41.50, -4.00),
    ("Andalusia", "Spain", "ES", "", 37.50, -4.50),
    ("Catalonia", "Spain", "ES", "", 41.80, 1.50),
    ("Transvaal", "South Africa", "ZA", "", -26.20, 28.00),
    ("Cape Colony", "South Africa", "ZA", "", -33.90, 18.40),
    ("Natal", "South Africa", "ZA", "", -29.50, 30.30),
]


class Geocoder:
    def __init__(self):
        self.cities = []  # (name, lat, lng, cc, a1, pop)
        self.by = defaultdict(list)  # (cc, a1 or '', key) -> [idx]
        self.global_name = defaultdict(list)
        self.country_name = {}  # key -> (display, iso)
        self.country_centroid = {}  # iso -> (lat, lng, pop)
        self.admin = {}  # (cc, key) -> (lat, lng, display)
        self.admin_sum = defaultdict(lambda: [0.0, 0.0, 0.0])
        self.country_sum = defaultdict(lambda: [0.0, 0.0, 0.0])
        self.aliases = {}  # key -> dict
        self.regions = {}  # key -> list of region tuples
        self.cache = {}
        self._load()

    def _load(self):
        t0 = time.time()
        # countries
        for line in (GAZ / "countryInfo.txt").read_text(encoding="utf-8", errors="replace").splitlines():
            if not line or line.startswith("#"):
                continue
            p = line.split("\t")
            if len(p) < 5:
                continue
            iso, name = p[0], p[4]
            self.country_name[norm_key(name)] = (name, iso)
        # manual country aliases
        manual = {
            "england": ("England", "GB", "ENG", None),
            "eng": ("England", "GB", "ENG", None),
            "english": ("England", "GB", "ENG", None),
            "scotland": ("Scotland", "GB", "SCT", None),
            "scotia": ("Scotland", "GB", "SCT", None),
            "wales": ("Wales", "GB", "WLS", None),
            "cymru": ("Wales", "GB", "WLS", None),
            "northern ireland": ("Northern Ireland", "GB", "NIR", None),
            "ireland": ("Ireland", "IE", "", None),
            "eire": ("Ireland", "IE", "", None),
            "republic of ireland": ("Ireland", "IE", "", None),
            "united kingdom": ("United Kingdom", "GB", "", None),
            "uk": ("United Kingdom", "GB", "", None),
            "u k": ("United Kingdom", "GB", "", None),
            "great britain": ("United Kingdom", "GB", "", None),
            "britain": ("United Kingdom", "GB", "", None),
            "united states": ("United States", "US", "", None),
            "united states of america": ("United States", "US", "", None),
            "usa": ("United States", "US", "", None),
            "u s a": ("United States", "US", "", None),
            "us": ("United States", "US", "", None),
            "france": ("France", "FR", "", None),
            "francia": ("Francia", "FR", "", (48.5, 2.4)),
            "germany": ("Germany", "DE", "", None),
            "deutschland": ("Germany", "DE", "", None),
            "allemagne": ("Germany", "DE", "", None),
            "prussia": ("Prussia", "DE", "", (52.5, 13.4)),
            "preussen": ("Prussia", "DE", "", (52.5, 13.4)),
            "spain": ("Spain", "ES", "", None),
            "espana": ("Spain", "ES", "", None),
            "espanha": ("Spain", "ES", "", None),
            "italy": ("Italy", "IT", "", None),
            "italia": ("Italy", "IT", "", None),
            "portugal": ("Portugal", "PT", "", None),
            "netherlands": ("Netherlands", "NL", "", None),
            "nederland": ("Netherlands", "NL", "", None),
            "holland": ("Netherlands", "NL", "", None),
            "belgium": ("Belgium", "BE", "", None),
            "belgie": ("Belgium", "BE", "", None),
            "belgica": ("Belgium", "BE", "", None),
            "switzerland": ("Switzerland", "CH", "", None),
            "suisse": ("Switzerland", "CH", "", None),
            "austria": ("Austria", "AT", "", None),
            "osterreich": ("Austria", "AT", "", None),
            "denmark": ("Denmark", "DK", "", None),
            "norway": ("Norway", "NO", "", None),
            "sweden": ("Sweden", "SE", "", None),
            "iceland": ("Iceland", "IS", "", None),
            "poland": ("Poland", "PL", "", None),
            "hungary": ("Hungary", "HU", "", None),
            "czech republic": ("Czechia", "CZ", "", None),
            "czechia": ("Czechia", "CZ", "", None),
            "russia": ("Russia", "RU", "", None),
            "greece": ("Greece", "GR", "", None),
            "turkey": ("Turkey", "TR", "", None),
            "china": ("China", "CN", "", None),
            "south africa": ("South Africa", "ZA", "", None),
            "canada": ("Canada", "CA", "", None),
            "australia": ("Australia", "AU", "", None),
            "new zealand": ("New Zealand", "NZ", "", None),
            "mexico": ("Mexico", "MX", "", None),
            "india": ("India", "IN", "", None),
            "japan": ("Japan", "JP", "", None),
            "egypt": ("Egypt", "EG", "", None),
            "iran": ("Iran", "IR", "", None),
            "persia": ("Persia", "IR", "", (32.0, 53.0)),
            "iraq": ("Iraq", "IQ", "", None),
            "syria": ("Syria", "SY", "", None),
            "israel": ("Israel", "IL", "", None),
            "palestine": ("Palestine", "PS", "", (31.9, 35.2)),
            "holy roman empire": ("Holy Roman Empire", "", "", (50.0, 10.5)),
            "roman empire": ("Roman Empire", "", "", (41.89, 12.49)),
            "byzantine empire": ("Byzantine Empire", "", "", (41.01, 28.98)),
            "byzantium": ("Byzantine Empire", "", "", (41.01, 28.98)),
            "normandy": ("Normandy", "FR", "", (49.1, 0.1)),
            "normandie": ("Normandy", "FR", "", (49.1, 0.1)),
            "duche d normandie": ("Normandy", "FR", "", (49.1, 0.1)),
            "duche de normandie": ("Normandy", "FR", "", (49.1, 0.1)),
            "duchy of normandy": ("Normandy", "FR", "", (49.1, 0.1)),
            "aachener reich": ("Holy Roman Empire", "", "", (50.78, 6.08)),
        }
        for k, (disp, iso, a1, cen) in manual.items():
            self.aliases[k] = {"display": disp, "iso": iso, "a1": a1, "centroid": cen, "vague": False}
        for k in VAGUE:
            self.aliases[k] = {"display": k.title(), "iso": "", "a1": "", "centroid": None, "vague": True}
        # regions
        for rec in REGIONS:
            self.regions.setdefault(norm_key(rec[0]), []).append(rec)
        # cities
        zf = zipfile.ZipFile(GAZ / "cities5000.zip")
        with zf.open("cities5000.txt") as fh:
            for raw in fh:
                line = raw.decode("utf-8", errors="replace")
                p = line.split("\t")
                if len(p) < 15:
                    continue
                try:
                    lat = float(p[4])
                    lng = float(p[5])
                    pop = int(p[14] or 0)
                except ValueError:
                    continue
                name, ascii_name, alts, cc, a1 = p[1], p[2], p[3], p[8], p[10]
                idx = len(self.cities)
                self.cities.append((name, lat, lng, cc, a1, pop))
                keys = []
                for candidate in (name, ascii_name):
                    k = norm_key(candidate)
                    if k and k not in keys:
                        keys.append(k)
                # a few latin alternate names
                n_alt = 0
                for alt in alts.split(","):
                    if n_alt >= 8:
                        break
                    if not alt or len(alt) > 32 or not alt.isascii():
                        continue
                    k = norm_key(alt)
                    if not k or len(k) < 3 or k in keys:
                        continue
                    keys.append(k)
                    n_alt += 1
                for k in keys:
                    self.by[(cc, a1, k)].append(idx)
                    self.by[(cc, "", k)].append(idx)
                    self.global_name[k].append(idx)
                w = pop or 1000
                self.country_sum[cc][0] += lat * w
                self.country_sum[cc][1] += lng * w
                self.country_sum[cc][2] += w
                self.admin_sum[(cc, a1)][0] += lat * w
                self.admin_sum[(cc, a1)][1] += lng * w
                self.admin_sum[(cc, a1)][2] += w
        for cc, (slat, slng, w) in self.country_sum.items():
            if w:
                self.country_centroid[cc] = (slat / w, slng / w)
        # admin names
        admin_names = {}
        for line in (GAZ / "admin1CodesASCII.txt").read_text(encoding="utf-8", errors="replace").splitlines():
            p = line.split("\t")
            if len(p) < 2 or "." not in p[0]:
                continue
            cc, code = p[0].split(".", 1)
            admin_names[(cc, code)] = p[1]
        for (cc, code), name in admin_names.items():
            sm = self.admin_sum.get((cc, code))
            if not sm or not sm[2]:
                continue
            self.admin[(cc, norm_key(name))] = (sm[0] / sm[2], sm[1] / sm[2], name)
        log(f"Gazetteer: {len(self.cities):,} cities in {time.time()-t0:.1f}s")

    def alias_for(self, part: str):
        k = norm_key(part)
        k = re.sub(r"^(kingdom of|republic of|duchy of|duché of)\s+", "", k)
        if k in self.aliases:
            return self.aliases[k]
        # "england." already normed
        if k in self.country_name:
            disp, iso = self.country_name[k]
            cen = self.country_centroid.get(iso)
            return {"display": disp, "iso": iso, "a1": "", "centroid": cen, "vague": False}
        return None

    def _best(self, idxs):
        best = None
        for i in idxs:
            c = self.cities[i]
            if best is None or c[5] > best[5]:
                best = c
        return best

    def _city(self, key, iso, a1):
        if not key or not iso:
            return None
        if a1:
            hit = self.by.get((iso, a1, key))
            if hit:
                return self._best(hit)
        hit = self.by.get((iso, "", key))
        if hit:
            return self._best(hit)
        return None

    def _region(self, key, iso, display):
        recs = self.regions.get(key)
        if not recs:
            return None
        if iso:
            for r in recs:
                if r[2] == iso:
                    return r
        if display:
            for r in recs:
                if r[1] == display:
                    return r
        # British Isles loose match
        if iso in {"GB", "IE"}:
            for r in recs:
                if r[2] in {"GB", "IE"}:
                    return r
        if len(recs) == 1 and not iso:
            return recs[0]
        return None

    def _clean_part(self, part: str) -> str:
        k = norm_key(part)
        k = re.sub(r"^(near|nr|circa|county of|county|co|cnty|kingdom of|parish of)\s+", "", k)
        prev = None
        while prev != k:
            prev = k
            k = re.sub(
                r"\s+(registration district|reg district|rd|district|parish|county|cemetery|churchyard|abbey|cathedral|chapel|church|hospital|workhouse|union|borough|city)$",
                "",
                k,
            )
        return k.strip()

    def geocode(self, place: str):
        if not place:
            return None
        if place in self.cache:
            return self.cache[place]
        parts = [p.strip() for p in place.split(",") if p.strip()]
        if not parts:
            self.cache[place] = None
            return None
        found = []
        for i, part in enumerate(parts):
            al = self.alias_for(part)
            if al and not al["vague"]:
                found.append((i, al))
            elif al and al["vague"]:
                found.append((i, al))
        country = None
        country_idx = None
        # prefer the rightmost non-vague, but upgrade UK to England/Scotland/Wales/NI if present
        specifics = {"England", "Scotland", "Wales", "Northern Ireland", "Normandy", "Ireland"}
        nonvague = [(i, a) for i, a in found if not a["vague"]]
        if nonvague:
            country_idx, country = nonvague[-1]
            if country["display"] in {"United Kingdom", "Great Britain"}:
                for i, a in nonvague:
                    if a["display"] in specifics and a["display"] != "United Kingdom":
                        country_idx, country = i, a
        vague_only = bool(found) and country is None
        local_parts = []
        for i, part in enumerate(parts):
            if country_idx is not None and i == country_idx:
                continue
            al = self.alias_for(part)
            if al and (al["vague"] or (country and al["display"] == country["display"])):
                continue
            local_parts.append(part)
        iso = country["iso"] if country else ""
        a1 = country["a1"] if country else ""
        display = country["display"] if country else ""
        result = None
        # city candidates, most specific first
        for part in local_parts:
            key = self._clean_part(part)
            if not key or key in self.aliases and self.aliases[key].get("vague"):
                continue
            city = self._city(key, iso, a1) if iso else None
            if city:
                label = f"{city[0]}, {display}" if display else city[0]
                result = {"lat": city[1], "lng": city[2], "country": display or self._iso_name(city[3]), "precision": "city", "label": label[:80]}
                break
        if result is None:
            for part in local_parts:
                key = self._clean_part(part)
                reg = self._region(key, iso, display)
                if reg:
                    use_country = display or reg[1]
                    if use_country in {"United Kingdom", "Great Britain"} and reg[1] in {"England", "Scotland", "Wales", "Northern Ireland", "Ireland"}:
                        use_country = reg[1]
                    result = {
                        "lat": reg[4], "lng": reg[5], "country": use_country,
                        "precision": "region", "label": f"{reg[0]}, {use_country}"[:80],
                    }
                    break
        if result is None and iso:
            for part in local_parts:
                key = self._clean_part(part)
                ad = self.admin.get((iso, key))
                if ad:
                    result = {
                        "lat": ad[0], "lng": ad[1], "country": display or self._iso_name(iso),
                        "precision": "region", "label": f"{ad[2]}, {display or self._iso_name(iso)}"[:80],
                    }
                    break
        if result is None and not iso:
            # global city only when the name is unambiguous and populous
            for part in local_parts[:2]:
                key = self._clean_part(part)
                idxs = self.global_name.get(key) or []
                if not idxs:
                    continue
                best = self._best(idxs)
                second_pop = 0
                if len(idxs) > 1:
                    pops = sorted((self.cities[i][5] for i in idxs), reverse=True)
                    second_pop = pops[1]
                if best and best[5] >= 80000 and best[5] >= second_pop * 3:
                    ctry = self._iso_name(best[3])
                    result = {"lat": best[1], "lng": best[2], "country": ctry, "precision": "city", "label": f"{best[0]}, {ctry}"[:80]}
                    break
            if result is None:
                for part in local_parts:
                    reg = self._region(self._clean_part(part), "", "")
                    if reg:
                        result = {
                            "lat": reg[4], "lng": reg[5], "country": reg[1],
                            "precision": "region", "label": f"{reg[0]}, {reg[1]}"[:80],
                        }
                        break
        if result is None and country and not country["vague"]:
            cen = country["centroid"] or (self.country_centroid.get(iso) if iso else None)
            if cen and not vague_only:
                result = {
                    "lat": cen[0], "lng": cen[1], "country": display,
                    "precision": "country", "label": display[:80],
                }
        self.cache[place] = result
        return result

    def _iso_name(self, iso: str) -> str:
        for disp, code in self.country_name.values():
            if code == iso:
                return disp
        return iso


def _iso_name_fast(geo: Geocoder, iso: str) -> str:
    return geo._iso_name(iso)


# ---------------------------------------------------------------------------
# Relationships and living
# ---------------------------------------------------------------------------

def link_families(people, families):
    spouses = [[] for _ in people]
    children = [[] for _ in people]
    for fam in families:
        if fam.h is not None and fam.w is not None:
            if fam.w not in spouses[fam.h]:
                spouses[fam.h].append(fam.w)
            if fam.h not in spouses[fam.w]:
                spouses[fam.w].append(fam.h)
        if fam.h is not None:
            children[fam.h].extend(fam.ch)
        if fam.w is not None:
            children[fam.w].extend(fam.ch)
        # best primary parents from famc
    for p in people:
        best = None
        best_score = -1
        for fid in p.famc:
            fam = families[fid]
            score = (1 if fam.h is not None else 0) + (1 if fam.w is not None else 0)
            if score > best_score:
                best_score = score
                best = fam
        if best is not None:
            if best.h is not None and best.h != p.i:
                p.father = best.h
            if best.w is not None and best.w != p.i and best.w != p.father:
                p.mother = best.w
        seen = set()
        for fid in p.famc:
            fam = families[fid]
            for par in (fam.h, fam.w):
                if par is not None and par != p.i and par not in seen:
                    seen.add(par)
                    p.parents_all.append(par)
    return spouses, children



def impossible_parent_child(parent: Person, child: Person) -> str | None:
    """Reason if the parent->child link is physically impossible, else None.

    Both birth years known: the child must be born 10..110 years after the parent.
    A birth year missing on either side: fall back to death years, only for obvious
    gaps (more than 100 years, a child who died before the parent was 10, or a child
    who died more than 200 years after the parent died). Links with missing dates,
    and normal approximate medieval dates, are kept.
    """
    pb, pd, cb, cd = parent.by, parent.dy, child.by, child.dy
    if pb is not None and cb is not None:
        gap = cb - pb
        if gap > 110:
            return "child born >110 years after parent"
        if gap < 10:
            return "child born <10 years after parent"
        return None
    if pd is not None and cb is not None and cb - pd > 100:
        return "child born >100 years after parent died"
    if pb is not None and cd is not None and pb - cd > 100:
        return "child died >100 years before parent was born"
    if pd is not None and cd is not None and cd - pd > 200:
        return "child died >200 years after parent died"
    if pb is not None and cd is not None and cd - pb < 10:
        return "child died before parent was 10"
    return None


SEVERED_EDGES: set[tuple[int, int]] = set()


def sever_impossible_links(people, families):
    """Detach physically impossible parent->child links before anything walks the tree."""
    reasons = Counter()
    bad_by_child = defaultdict(set)
    for fam in families:
        for cid in fam.ch:
            for par in (fam.h, fam.w):
                if par is None or par == cid or (par, cid) in SEVERED_EDGES:
                    continue
                why = impossible_parent_child(people[par], people[cid])
                if why:
                    SEVERED_EDGES.add((par, cid))
                    bad_by_child[cid].add(par)
                    reasons[why] += 1
                    P, C = people[par], people[cid]
                    log(f"  cut {P.display} ({year_label(P.by) or '?'}/{year_label(P.dy) or '?'}) -> "
                        f"{C.display} ({year_label(C.by) or '?'}/{year_label(C.dy) or '?'}): {why}")
    # Person pages list children from the family child lists: drop a child from a
    # family only when that child is severed from every parent in it.
    for fam in families:
        pars = [x for x in (fam.h, fam.w) if x is not None]
        if pars:
            fam.ch = [c for c in fam.ch if not all((par, c) in SEVERED_EDGES for par in pars)]
    # Detach a child-family only when the child is severed from all of its parents.
    for cid, bad in bad_by_child.items():
        c = people[cid]
        keep = []
        for fid in c.famc:
            fam = families[fid]
            pars = [x for x in (fam.h, fam.w) if x is not None]
            if pars and all(par in bad for par in pars):
                continue
            keep.append(fid)
        c.famc = keep
        c.father = None
        c.mother = None
        c.parents_all = []
        best = None
        best_score = -1
        for fid in c.famc:
            fam = families[fid]
            score = (1 if fam.h is not None else 0) + (1 if fam.w is not None else 0)
            if score > best_score:
                best_score = score
                best = fam
        if best is not None:
            if best.h is not None and best.h != c.i and (best.h, c.i) not in SEVERED_EDGES:
                c.father = best.h
            if best.w is not None and best.w != c.i and best.w != c.father and (best.w, c.i) not in SEVERED_EDGES:
                c.mother = best.w
        seen = set()
        for fid in c.famc:
            fam = families[fid]
            for par in (fam.h, fam.w):
                if par is not None and par != c.i and par not in seen and (par, c.i) not in SEVERED_EDGES:
                    seen.add(par)
                    c.parents_all.append(par)
    log(f"Severed {len(SEVERED_EDGES)} impossible parent-child edges")
    for k, v in reasons.most_common():
        log(f"  {k}: {v}")
    return len(SEVERED_EDGES)


def siblings_of(p, families):
    out = []
    seen = set()
    for fid in p.famc:
        for c in families[fid].ch:
            if c != p.i and c not in seen:
                seen.add(c)
                out.append(c)
    return out


def mark_living(people, families, spouses, helen_i):
    def confirmed_dead(p: Person) -> bool:
        if p.i == helen_i:
            return False
        if born_before_1945(p.birth or p.chris):
            return True
        if p.dy is not None and p.dy <= TODAY[0] and (p.by is None or p.dy + 1 >= p.by):
            return True
        death_place = p.dplace or p.uplace
        if death_place:
            return True
        if p.has_deat and p.by is not None and not born_1945_or_later(p.birth or p.chris):
            return True
        return False

    living = set()
    living.add(helen_i)
    for p in people:
        if p.i == helen_i:
            continue
        if confirmed_dead(p):
            continue
        if born_1945_or_later(p.birth or p.chris):
            living.add(p.i)
    # close undated relatives, two waves
    def undated_private(p: Person) -> bool:
        if confirmed_dead(p):
            return False
        if p.by is not None or p.dy is not None:
            return False
        if p.dplace or p.uplace:
            return False
        return True

    for _wave in range(2):
        extra = []
        for p in people:
            if p.i in living or not undated_private(p):
                continue
            rels = []
            if p.father is not None:
                rels.append(p.father)
            if p.mother is not None:
                rels.append(p.mother)
            rels.extend(p.parents_all)
            rels.extend(spouses[p.i])
            rels.extend(siblings_of(p, families))
            # children
            for fid in p.fams:
                rels.extend(families[fid].ch)
            if any(r in living for r in rels):
                extra.append(p.i)
        if not extra:
            break
        living.update(extra)
    for p in people:
        p.living = p.i in living
    return living


def public_name(p: Person, helen_i: int) -> str:
    if p.i == helen_i:
        return "Helen Flinn Cryer"
    if not p.living:
        return p.display
    if norm_key(p.surname) in {"flinn", "flynn"}:
        return "Living Flinn"
    return p.gfirst or "Living"


def compute_relationships(people, spouses, helen_i):
    n = len(people)
    father = [p.father if p.father is not None else -1 for p in people]
    mother = [p.mother if p.mother is not None else -1 for p in people]
    # BFS ancestors of Helen
    helen_gen = {helen_i: 0}
    up_child = {helen_i: -1}  # ancestor -> child closer to Helen
    up_kind = {}
    q = deque([helen_i])
    while q:
        cur = q.popleft()
        g = helen_gen[cur]
        for par, kind in ((father[cur], "f"), (mother[cur], "m")):
            if par < 0 or par in helen_gen:
                continue
            helen_gen[par] = g + 1
            up_child[par] = cur
            up_kind[par] = kind
            q.append(par)
    # blood solve
    g1s = [-1] * n
    g2s = [-1] * n
    lca = [-1] * n
    via = [-1] * n
    state = [0] * n

    def solve(start):
        stack = [(start, False)]
        while stack:
            p, ready = stack.pop()
            if state[p] == 2:
                continue
            if not ready:
                if state[p] == 1:
                    continue
                state[p] = 1
                stack.append((p, True))
                for par in (father[p], mother[p]):
                    if par >= 0 and state[par] != 2:
                        stack.append((par, False))
                continue
            if p == helen_i:
                g1s[p], g2s[p], lca[p] = 0, 0, p
            elif p in helen_gen:
                g1s[p], g2s[p], lca[p] = helen_gen[p], 0, p
            else:
                best = None
                for par in (father[p], mother[p]):
                    if par < 0 or lca[par] < 0:
                        continue
                    gg1, gg2 = g1s[par], g2s[par] + 1
                    cand = (gg1 + gg2, abs(gg1 - gg2), gg1, gg2, lca[par], par)
                    if best is None or cand < best:
                        best = cand
                if best:
                    _, _, gg1, gg2, gl, par = best
                    g1s[p], g2s[p], lca[p], via[p] = gg1, gg2, gl, par
                else:
                    lca[p] = -2
            state[p] = 2

    for i in range(n):
        if state[i] != 2:
            solve(i)

    pred = [-1] * n
    edge = [" "] * n
    pred[helen_i] = -1
    labels = [""] * n
    how = [""] * n  # blood | spouse | marriage | none

    def step_edge(a, b):
        if father[a] == b:
            return "f"
        if mother[a] == b:
            return "m"
        if father[b] == a or mother[b] == a:
            sx = people[b].sex
            return {"M": "s", "F": "d"}.get(sx, "c")
        if b in spouses[a] or a in spouses[b]:
            sx = people[b].sex
            return {"M": "h", "F": "w"}.get(sx, "u")
        return "?"

    def assign_chain(nodes):
        for a, b in zip(nodes, nodes[1:]):
            if pred[b] == -1:
                pred[b] = a
                edge[b] = step_edge(a, b)

    def chain_up_to(anc):
        nodes = [anc]
        guard = 0
        while nodes[-1] != helen_i and guard < 80:
            nxt = up_child.get(nodes[-1], -1)
            if nxt < 0:
                break
            nodes.append(nxt)
            guard += 1
        nodes.reverse()
        return nodes

    def chain_down_from_lca(person, alc):
        nodes = [person]
        guard = 0
        while nodes[-1] != alc and guard < 80:
            par = via[nodes[-1]]
            if par < 0:
                break
            nodes.append(par)
            guard += 1
        if nodes[-1] != alc:
            return None
        nodes.reverse()
        return nodes

    # blood labels + paths, closest first
    order = [i for i in range(n) if lca[i] >= 0]
    order.sort(key=lambda i: (g1s[i] + g2s[i], i))
    half_of = [False] * n
    for i in order:
        sex = people[i].sex
        half = False
        if g1s[i] == 1 and g2s[i] == 1:
            # sibling: shared parent count
            shared = 0
            if father[i] >= 0 and father[i] == father[helen_i]:
                shared += 1
            if mother[i] >= 0 and mother[i] == mother[helen_i]:
                shared += 1
            # general siblings: compare parents of i and of the child of lca... 
            # For a sibling, lca is the parent generation. Both share the lca as a parent.
            # Half if only one parent matches the sibling's other parent slot.
            # Identify Helen's ancestor who is the sibling's sibling: child of lca toward Helen.
            sib_anchor = up_child.get(lca[i], -1) if g2s[i] == 1 else -1
            # simpler: two people are half-siblings if they share exactly one parent
            if g1s[i] == 1 and g2s[i] == 1:
                fp, mp = father[helen_i], mother[helen_i]
                fi, mi = father[i], mother[i]
                same = set()
                for a in (fp, mp):
                    if a >= 0 and a in (fi, mi):
                        same.add(a)
                half = len(same) == 1
        if i == helen_i:
            labels[i] = "self"
            how[i] = "self"
            continue
        labels[i] = blood_label(g1s[i], g2s[i], sex, half)
        how[i] = "blood"
        half_of[i] = half
        # path
        if pred[i] != -1:
            continue
        alc = lca[i]
        up_nodes = chain_up_to(alc)
        if g2s[i] == 0:
            assign_chain(up_nodes)
            continue
        down = chain_down_from_lca(i, alc)
        if not down:
            continue
        full = up_nodes + down[1:]
        assign_chain(full)

    # spouses of blood relatives
    for i in range(n):
        if how[i] in {"blood", "self"}:
            continue
        best = None
        for sp in spouses[i]:
            if how[sp] not in {"blood", "self"}:
                continue
            dist = g1s[sp] + g2s[sp]
            cand = (dist, sp)
            if best is None or cand < best:
                best = cand
        if not best:
            continue
        sp = best[1]
        labels[i] = spouse_phrase(labels[sp], people[i].sex)
        how[i] = "spouse"
        if pred[i] == -1:
            # path is path to spouse then to i; spouse path should already be assigned
            if sp == helen_i or pred[sp] != -1 or how[sp] == "self":
                pred[i] = sp
                edge[i] = step_edge(sp, i)

    # BFS for everyone else still unlinked, through family edges, without overriding
    graph = [[] for _ in range(n)]
    for i, p in enumerate(people):
        if father[i] >= 0:
            graph[i].append(father[i])
            graph[father[i]].append(i)
        if mother[i] >= 0:
            graph[i].append(mother[i])
            graph[mother[i]].append(i)
        for sp in spouses[i]:
            graph[i].append(sp)
    seen = [False] * n
    seen[helen_i] = True
    q = deque([helen_i])
    bfs_pred = [-1] * n
    while q:
        cur = q.popleft()
        for nxt in graph[cur]:
            if not seen[nxt]:
                seen[nxt] = True
                bfs_pred[nxt] = cur
                q.append(nxt)
    linked = 0
    for i in range(n):
        if how[i] in {"blood", "self", "spouse"}:
            linked += 1
            continue
        if not seen[i]:
            labels[i] = "no documented path to Helen in this file"
            how[i] = "none"
            continue
        # reconstruct and assign preds only where empty
        chain = [i]
        guard = 0
        cur = i
        while cur != helen_i and guard < 80:
            cur = bfs_pred[cur]
            if cur < 0:
                break
            chain.append(cur)
            guard += 1
        chain.reverse()
        if chain and chain[0] == helen_i:
            assign_chain(chain)
            labels[i] = "related by marriage"
            how[i] = "marriage"
            linked += 1
        else:
            labels[i] = "no documented path to Helen in this file"
            how[i] = "none"
    return {
        "pred": pred,
        "edge": "".join(edge),
        "labels": labels,
        "how": how,
        "helen_gen": helen_gen,
        "g1": g1s,
        "g2": g2s,
        "linked": linked,
    }


def generations(people, helen_i):
    father = [p.father if p.father is not None else -1 for p in people]
    mother = [p.mother if p.mother is not None else -1 for p in people]
    frontier = {helen_i: 1}
    min_g = {helen_i: 0}
    rows = []
    for g in range(1, MAX_GEN + 1):
        nxt = defaultdict(int)
        known = 0
        for pid, ways in frontier.items():
            pars = []
            if father[pid] >= 0:
                pars.append(father[pid])
            if mother[pid] >= 0 and mother[pid] != father[pid]:
                pars.append(mother[pid])
            for par in pars:
                if par == pid:
                    continue
                prev = min_g.get(par)
                if prev is not None and g - prev > 18:
                    continue
                known += ways
                nxt[par] += ways
                if prev is None or g < prev:
                    min_g[par] = g
        slots = 2**g
        if known > slots:
            known = slots
        for k, v in list(nxt.items()):
            if v > slots:
                nxt[k] = slots
        unique = len(nxt)
        pct = round(100.0 * known / slots, 2) if slots else 0
        rows.append({"gen": g, "slots": slots, "known": int(known), "unique": unique, "pct": pct})
        if not nxt:
            break
        frontier = nxt
    return rows


def build_fan(people, helen_i, pub_name):
    nodes = {}
    # ahnentafel 1 = Helen
    stack = [1]
    who = {1: helen_i}
    while stack:
        num = stack.pop()
        if num > FAN_MAX:
            continue
        pid = who[num]
        p = people[pid]
        rec = {"i": pid, "n": pub_name(p), "s": p.sex or ""}
        if p.living or pid == helen_i:
            rec["lv"] = 1
        else:
            if p.by is not None:
                rec["b"] = p.by
            if p.dy is not None:
                rec["d"] = p.dy
        nodes[str(num)] = rec
        if num * 2 > FAN_MAX:
            # still record country later after geocode; children not added
            continue
        if p.father is not None and p.father != pid:
            who[num * 2] = p.father
            stack.append(num * 2)
        if p.mother is not None and p.mother != pid and p.mother != p.father:
            who[num * 2 + 1] = p.mother
            stack.append(num * 2 + 1)
    return who, nodes


def direct_line(people, helen_i, living, labels):
    father = [p.father if p.father is not None else -1 for p in people]
    mother = [p.mother if p.mother is not None else -1 for p in people]
    depth = {helen_i: 0}
    parent_ptr = {helen_i: -1}
    stack = [helen_i]
    seen = set()
    best = None
    while stack:
        cur = stack.pop()
        if cur in seen:
            continue
        seen.add(cur)
        p = people[cur]
        d = depth[cur]
        if cur != helen_i and cur not in living and p.by is not None and not junk_person_name(p.display):
            cand = (p.by, -d, cur)
            if best is None or cand < best:
                best = cand
        for par in (father[cur], mother[cur]):
            if par < 0 or par in depth:
                continue
            depth[par] = d + 1
            parent_ptr[par] = cur
            stack.append(par)
    if not best:
        return None
    end = best[2]
    chain = []
    cur = end
    guard = 0
    while cur >= 0 and guard < 80:
        chain.append(cur)
        if cur == helen_i:
            break
        cur = parent_ptr.get(cur, -1)
        guard += 1
    chain.reverse()
    return {"end": end, "chain": chain, "year": best[0], "depth": depth[end], "reached": len(seen)}


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------

EDGE_WORD = {
    "f": "father", "m": "mother", "s": "son", "d": "daughter", "c": "child",
    "h": "husband", "w": "wife", "u": "spouse", "?": "relative",
}


def main():
    if not GEDCOM.exists():
        log(f"Missing GEDCOM at {GEDCOM}")
        sys.exit(1)
    t0 = time.time()
    people, families = parse_gedcom(GEDCOM)
    finish_names(people)
    helen_i = next(p.i for p in people if p.gid == "@I1@")
    spouses, _children = link_families(people, families)
    sever_impossible_links(people, families)
    living = mark_living(people, families, spouses, helen_i)
    log(f"Living / private: {len(living)}")
    for p in people:
        if p.living:
            log(f"  private id {p.i} ged {p.gid} public '{public_name(p, helen_i)}'")

    # curated + evidence
    curated_people = []
    for p in people:
        if p.living:
            continue
        hits = curated_hits(p)
        if hits:
            # keep the strongest single curated label
            p.curated = (hits[0][0], hits[0][2])
            p.tier = p.tier or "monarch"
            curated_people.append(p)
        if p.tier and not p.evidence:
            p.evidence = evidence_for(p)
    log(f"Curated matches: {len(curated_people)}")
    for p in curated_people:
        log(f"  {p.curated[0]}: {p.display} ({year_label(p.by)})")

    log("Relationships…")
    tr = time.time()
    rel = compute_relationships(people, spouses, helen_i)
    log(f"Relationships done in {time.time()-tr:.1f}s; linked {rel['linked']:,}")

    log("Geocoding…")
    geo = Geocoder()
    # cache unique places that belong to non-living events
    place_strings = set()
    for p in people:
        if p.living:
            continue
        for pl in (p.bplace, p.cplace, p.dplace, p.uplace):
            if pl:
                place_strings.add(pl)
    for fam in families:
        if fam.mplace and (fam.h is None or not people[fam.h].living) and (fam.w is None or not people[fam.w].living):
            place_strings.add(fam.mplace)
    tg = time.time()
    for i, pl in enumerate(place_strings):
        geo.geocode(pl)
        if i and i % 10000 == 0:
            log(f"  geocoded {i:,}/{len(place_strings):,}")
    log(f"Geocoded {len(place_strings):,} distinct strings in {time.time()-tg:.1f}s; resolved {sum(1 for v in geo.cache.values() if v):,}")

    def event_place(p: Person, kind: str):
        if p.living:
            return "", None
        if kind == "b":
            raw = p.bplace or (p.cplace if p.birth is None else "")
            # if birth missing, christening place is the proxy
            if not p.bplace and p.cplace:
                raw = p.cplace
        else:
            raw = p.dplace or p.uplace
        if not raw:
            return "", None
        hit = geo.geocode(raw)
        if not hit:
            # still show a shortened raw place, no country
            short = raw if len(raw) < 80 else raw[:77] + "…"
            return short, None
        return hit["label"], hit

    # aggregated map + homelands
    # coord key -> place index
    coord_index = {}
    map_places = []  # [label, lat, lng, country]

    def coord_id(hit):
        if not hit:
            return None
        key = (round(hit["lat"], 3), round(hit["lng"], 3))
        if key in coord_index:
            return coord_index[key]
        idx = len(map_places)
        coord_index[key] = idx
        map_places.append([hit["label"], round(hit["lat"], 5), round(hit["lng"], 5), hit["country"]])
        return idx

    # century -> placeId -> [b,d,m]
    points = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))
    # Up to 8 named people per event kind, so a tap can say who was here.
    spot_notes = defaultdict(lambda: defaultdict(lambda: {"b": [], "d": [], "m": []}))

    def note_score(person: Person) -> int:
        score = 0
        if person.tier:
            score += 5
        if person.curated:
            score += 3
        if person.i in rel["helen_gen"]:
            score += 4
        label = rel["labels"][person.i]
        if label and not label.startswith("no documented"):
            score += 1
        return score

    def push_note(cs: int, cid: int, kind: str, person: Person, year):
        if person.living:
            return
        bucket = spot_notes[cs][cid][kind]
        label = rel["labels"][person.i] or ""
        if label.startswith("no documented") or label == "self":
            label = ""
        parents = []
        if person.father is not None:
            parents.append(public_name(people[person.father], helen_i))
        if person.mother is not None:
            parents.append(public_name(people[person.mother], helen_i))
        spouse = ""
        for fid in person.fams:
            fam = families[fid]
            other = fam.w if fam.h == person.i else fam.h if fam.w == person.i else None
            if other is not None:
                spouse = public_name(people[other], helen_i)
                break
        stub = [
            person.i,
            public_name(person, helen_i)[:90],
            kind,
            year,
            person.by,
            person.dy,
            label[:90],
            ((person.npfx or "")[:40] if person.tier else ""),
            " & ".join(parents)[:90],
            spouse[:70],
        ]
        score = note_score(person)
        if len(bucket) < 8:
            bucket.append((score, stub))
            return
        worst = min(range(len(bucket)), key=lambda i: bucket[i][0])
        if score > bucket[worst][0]:
            bucket[worst] = (score, stub)
    flows = defaultdict(Counter)  # century -> Counter[(a,b)] 
    homeland = Counter()  # label -> births
    homeland_meta = {}
    country_births = Counter()
    country_counts_people = Counter()

    birth_n = death_n = marr_n = 0
    geo_birth = 0
    mapped_people = defaultdict(dict)
    mapped_surn = defaultdict(Counter)

    def note_mapped(century, person, country, prefer):
        slot = mapped_people[century]
        if person.i not in slot:
            slot[person.i] = country or ""
            surn = person.surname or ""
            if len(surn) >= 2 and not junk_person_name(surn):
                mapped_surn[century][surn] += 1
        elif prefer and country:
            slot[person.i] = country

    for p in people:
        if p.living:
            continue
        blabel, bhit = event_place(p, "b")
        dlabel, dhit = event_place(p, "d")
        p._blabel = blabel
        p._bcountry = bhit["country"] if bhit else ""
        p._dlabel = dlabel
        p._dcountry = dhit["country"] if dhit else ""
        p._bcoord = coord_id(bhit)
        p._dcoord = coord_id(dhit)
        if p.by is not None:
            birth_n += 1
            cs = century_start(p.by)
            if p._bcoord is not None:
                points[cs][p._bcoord][0] += 1
                push_note(cs, p._bcoord, "b", p, p.by)
                note_mapped(cs, p, bhit["country"] if bhit else "", True)
                geo_birth += 1
            if bhit:
                homeland[bhit["label"]] += 1
                homeland_meta[bhit["label"]] = (round(bhit["lat"], 4), round(bhit["lng"], 4), bhit["country"])
                country_births[bhit["country"]] += 1
                country_counts_people[bhit["country"]] += 1
        if p.dy is not None and p._dcoord is not None:
            death_n += 1
            dcs = century_start(p.dy)
            points[dcs][p._dcoord][1] += 1
            push_note(dcs, p._dcoord, "d", p, p.dy)
            note_mapped(dcs, p, dhit["country"] if dhit else "", False)
        elif p.dy is not None:
            death_n += 1
        if (
            p.by is not None
            and p._bcoord is not None
            and p._dcoord is not None
            and p._bcoord != p._dcoord
        ):
            flows[century_start(p.by)][(p._bcoord, p._dcoord)] += 1

    for fam in families:
        if fam.marr is None or fam.marr.get("y") is None:
            continue
        if fam.h is not None and people[fam.h].living:
            continue
        if fam.w is not None and people[fam.w].living:
            continue
        marr_n += 1
        hit = geo.geocode(fam.mplace) if fam.mplace else None
        cid = coord_id(hit) if hit else None
        if cid is not None:
            mcs = century_start(fam.marr["y"])
            points[mcs][cid][2] += 1
            for spouse_id in (fam.h, fam.w):
                if spouse_id is not None and not people[spouse_id].living:
                    push_note(mcs, cid, "m", people[spouse_id], fam.marr["y"])
                    note_mapped(mcs, people[spouse_id], hit["country"] if hit else "", False)

    # stats
    log("Aggregating stats…")
    given_cent = defaultdict(Counter)
    given_total = Counter()
    given_country = defaultdict(Counter)
    given_grid = defaultdict(Counter)
    surn_total = Counter()
    surn_display = defaultdict(Counter)
    surn_cent = defaultdict(Counter)
    surn_country = defaultdict(Counter)
    surn_samples = defaultdict(list)
    lifespan_by_c = defaultdict(list)
    anc_life = defaultdict(list)
    month_counts = [0] * 12
    marr_ages_m = []
    marr_ages_f = []
    fam_sizes = Counter()
    oldest = []
    earliest = []

    for p in people:
        if p.living:
            continue
        ctry = getattr(p, "_bcountry", "") or ""
        if p.gfirst and p.by is not None:
            given_total[p.gfirst] += 1
            given_cent[century_start(p.by)][p.gfirst] += 1
            if ctry:
                given_country[p.gfirst][ctry] += 1
                given_grid[p.gfirst][(century_start(p.by), ctry)] += 1
        if p.surname and len(p.surname) >= 2 and not junk_person_name(p.surname):
            key = p.surname.casefold()
            surn_total[key] += 1
            surn_display[key][p.surname] += 1
            if ctry:
                surn_country[key][ctry] += 1
            if len(surn_samples[key]) < 5:
                surn_samples[key].append(p.i)
        if p.by is not None and p.dy is not None:
            age = p.dy - p.by
            if 1 <= age <= 110:
                cstart = century_start(p.by)
                lifespan_by_c[cstart].append(age)
                if p.i in rel["helen_gen"] and p.i != helen_i:
                    anc_life[cstart].append(age)
            exact = completed_age(p)
            if exact is not None and exact >= 70:
                oldest.append((exact, p.by, p.death["m"], p.death["d"], p.i))
        if has_explicit_month(p.birth):
            month_counts[p.birth["m"] - 1] += 1
        if p.by is not None and not junk_person_name(p.display):
            earliest.append((p.by, p.i))

    for fam in families:
        fam_sizes[min(len(fam.ch), 12)] += 1
        if not fam.marr or fam.marr.get("y") is None:
            continue
        my = fam.marr["y"]
        for pid, bucket in ((fam.h, marr_ages_m), (fam.w, marr_ages_f)):
            if pid is None:
                continue
            sp = people[pid]
            if sp.living or sp.by is None:
                continue
            age = my - sp.by
            if 14 <= age <= 70:
                bucket.append(age)

    def median(xs):
        if not xs:
            return None
        ys = sorted(xs)
        m = len(ys) // 2
        if len(ys) % 2:
            return ys[m]
        return round((ys[m - 1] + ys[m]) / 2)

    def pct(xs, q):
        if not xs:
            return None
        ys = sorted(xs)
        i = int(round((len(ys) - 1) * q))
        return ys[i]

    def mean_age(xs):
        return round(sum(xs) / len(xs), 1)

    def under20(xs):
        return round(100.0 * sum(1 for age in xs if age < 20) / len(xs), 1)

    life_rows = []
    for c in sorted(lifespan_by_c):
        xs = lifespan_by_c[c]
        if len(xs) < 15 and c != 1900:
            continue
        ys = anc_life.get(c) or []
        life_rows.append({
            "c": c, "n": len(xs), "median": median(xs), "mean": mean_age(xs),
            "p25": pct(xs, 0.25), "p75": pct(xs, 0.75),
            "under20": under20(xs),
            "ancN": len(ys),
            "ancMedian": median(ys) if len(ys) >= 15 else None,
            "ancUnder20": under20(ys) if ys else None,
        })

    names_by_century = {}
    for c, counter in given_cent.items():
        names_by_century[str(c)] = counter.most_common(8)

    oldest.sort(key=lambda row: (-row[0], row[1], row[2], row[3], row[4]))
    earliest.sort()
    oldest_out = []
    for age, by, _dm, _dd, i in oldest[:25]:
        p = people[i]
        oldest_out.append({
            "i": i,
            "n": public_name(p, helen_i),
            "b": p.by,
            "d": p.dy,
            "bd": exact_date_text(p.birth),
            "dd": exact_date_text(p.death),
            "age": age,
            "p": getattr(p, "_blabel", ""),
            "r": rel["labels"][i],
        })
    early_out = []
    for by, i in earliest[:12]:
        p = people[i]
        early_out.append({
            "i": i, "n": public_name(p, helen_i), "y": by,
            "p": getattr(p, "_blabel", ""), "r": rel["labels"][i],
        })

    def hist_ages(xs):
        bins = [0] * 12  # 14-15, then 5-year from 15... we'll do 15-19 ... 65-70
        # 14, then groups of 5: index (age-15)//5 for 15-69, last is 70
        counts = [0] * 12
        for a in xs:
            idx = 0 if a < 15 else min(11, (a - 15) // 5 + 1)
            counts[idx] += 1
        labels = ["14", "15–19", "20–24", "25–29", "30–34", "35–39", "40–44", "45–49", "50–54", "55–59", "60–64", "65–70"]
        return [{"a": labels[i], "n": counts[i]} for i in range(12)]

    size_hist = [{"size": i, "n": fam_sizes.get(i, 0)} for i in range(0, 13)]
    total_ch = sum(len(f.ch) for f in families)
    fam_with = sum(1 for f in families if f.ch)

    top_surnames = []
    for key, count in surn_total.most_common(40):
        disp = surn_display[key].most_common(1)[0][0]
        top_surnames.append([disp, count])

    def build_facts():
        import statistics

        def km(lat1, lon1, lat2, lon2):
            r = 6371.0
            p1, p2 = math.radians(lat1), math.radians(lat2)
            dphi = math.radians(lat2 - lat1)
            dl = math.radians(lon2 - lon1)
            a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
            return 2 * r * math.asin(min(1.0, math.sqrt(a)))

        parts = {"England", "Scotland", "Wales", "Northern Ireland"}

        def same_country(a, b):
            if not a or not b:
                return False
            if a == b:
                return True
            if a == "United Kingdom" and b in parts:
                return True
            if b == "United Kingdom" and a in parts:
                return True
            return False

        buckets = defaultdict(list)
        for fam in families:
            if fam.h is not None and people[fam.h].living:
                continue
            if fam.w is not None and people[fam.w].living:
                continue
            year = fam.marr["y"] if fam.marr and fam.marr.get("y") else None
            if year is None:
                births = [people[c].by for c in fam.ch if people[c].by is not None]
                year = min(births) if births else None
            if year is None:
                continue
            buckets[century_start(year)].append(len(fam.ch))
        children = []
        for c in sorted(buckets):
            xs = buckets[c]
            if len(xs) < 30:
                continue
            children.append({
                "c": c,
                "n": len(xs),
                "mean": round(statistics.fmean(xs), 2),
                "median": statistics.median(xs),
            })

        both = moved = 0
        pairs = Counter()
        by_cent = defaultdict(lambda: [0, 0])
        for p in people:
            if p.living:
                continue
            a = getattr(p, "_bcountry", "") or ""
            b = getattr(p, "_dcountry", "") or ""
            if not a or not b:
                continue
            both += 1
            cs = century_start(p.by) if p.by is not None else None
            if cs is not None:
                by_cent[cs][0] += 1
            if same_country(a, b):
                continue
            moved += 1
            pairs[(a, b)] += 1
            if cs is not None:
                by_cent[cs][1] += 1

        longest = None
        for pid in rel["helen_gen"]:
            if pid == helen_i or people[pid].living:
                continue
            age = completed_age(people[pid])
            if age is None:
                continue
            if longest is None or age > longest[0]:
                longest = (age, pid)
        longest_out = None
        if longest:
            p = people[longest[1]]
            longest_out = {
                "i": p.i, "n": public_name(p, helen_i), "age": longest[0],
                "bd": exact_date_text(p.birth), "dd": exact_date_text(p.death),
                "r": rel["labels"][p.i],
            }

        biggest = max(families, key=lambda f: len(f.ch))
        def pname(pid):
            return public_name(people[pid], helen_i) if pid is not None else ""
        biggest_out = {
            "kids": len(biggest.ch),
            "father": pname(biggest.h),
            "mother": pname(biggest.w),
            "fi": biggest.h,
            "mi": biggest.w,
        }

        youngest = None
        for fam in families:
            for parent_id in (fam.h, fam.w):
                if parent_id is None:
                    continue
                parent = people[parent_id]
                if parent.living or parent.by is None:
                    continue
                for cid in fam.ch:
                    child = people[cid]
                    if child.living or child.by is None:
                        continue
                    age = child.by - parent.by
                    if 13 <= age <= 50 and (youngest is None or age < youngest[0]):
                        youngest = (age, parent, child)
        youngest_out = None
        if youngest:
            age, parent, child = youngest
            youngest_out = {
                "age": age, "i": parent.i, "n": public_name(parent, helen_i),
                "child": public_name(child, helen_i), "ci": child.i,
                "r": rel["labels"][parent.i],
            }

        month_i = max(range(12), key=lambda i: month_counts[i])
        month_names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

        furthest = None
        for p in people:
            if p.living or p._bcoord is None or p._dcoord is None or p._bcoord == p._dcoord:
                continue
            start = map_places[p._bcoord]
            end = map_places[p._dcoord]
            if "," not in start[0] or "," not in end[0]:
                continue
            dist = km(start[1], start[2], end[1], end[2])
            if furthest is None or dist > furthest[0]:
                furthest = (dist, p, start[0], end[0])
        furthest_out = None
        if furthest:
            dist, p, a, b = furthest
            furthest_out = {
                "i": p.i, "n": public_name(p, helen_i), "km": round(dist),
                "from": a, "to": b, "r": rel["labels"][p.i],
            }

        married = None
        for p in people:
            if p.living:
                continue
            spouses = set()
            for fid in p.fams:
                fam = families[fid]
                other = fam.w if fam.h == p.i else fam.h if fam.w == p.i else None
                if other is not None:
                    spouses.add(other)
            n = len(spouses)
            if n >= 2 and (married is None or n > married[0]):
                married = (n, p)
        married_out = None
        if married:
            n, p = married
            married_out = {"i": p.i, "n": public_name(p, helen_i), "nSpouses": n, "r": rel["labels"][p.i]}

        eras = []
        for c in (1100, 1500, 1800, 1900):
            top = given_cent[c].most_common(1)
            if top:
                eras.append({"c": c, "name": top[0][0], "n": top[0][1]})

        return {
            "children": children,
            "moved": {
                "both": both,
                "moved": moved,
                "share": round(100.0 * moved / both, 1) if both else 0,
                "pairs": [{"from": a, "to": b, "n": n} for (a, b), n in pairs.most_common(8)],
                "byCentury": [
                    {"c": c, "both": vals[0], "moved": vals[1]}
                    for c, vals in sorted(by_cent.items()) if vals[0] >= 20
                ],
            },
            "longestAncestor": longest_out,
            "biggestFamily": biggest_out,
            "youngestParent": youngest_out,
            "commonMonth": {"name": month_names[month_i], "n": month_counts[month_i]},
            "namesByEra": eras,
            "furthest": furthest_out,
            "mostMarried": married_out,
        }

    stats = {
        "totals": {
            "people": len(people),
            "families": len(families),
            "hiddenLiving": len(living),
            "withBirthYear": sum(1 for p in people if not p.living and p.by is not None),
            "withDeathYear": sum(1 for p in people if not p.living and p.dy is not None),
            "marriages": marr_n,
            "linkedToHelen": rel["linked"],
            "directAncestors": max(0, len(rel["helen_gen"]) - 1),
            "countries": len([c for c, n in country_births.items() if n > 0]),
            "geocodedBirths": geo_birth,
            "birthEvents": birth_n,
            "residenceEvents": 0,
        },
        "topNames": given_total.most_common(24),
        "namesByCentury": names_by_century,
        "topSurnames": top_surnames,
        "lifespan": life_rows,
        "familySize": {
            "hist": size_hist,
            "avgAll": round(total_ch / len(families), 2) if families else 0,
            "avgWithChildren": round(total_ch / fam_with, 2) if fam_with else 0,
        },
        "oldest": oldest_out,
        "marriage": {
            "men": hist_ages(marr_ages_m),
            "women": hist_ages(marr_ages_f),
            "medianMen": median(marr_ages_m),
            "medianWomen": median(marr_ages_f),
            "nMen": len(marr_ages_m),
            "nWomen": len(marr_ages_f),
        },
        "months": month_counts,
        "countries": country_births.most_common(30),
        "facts": build_facts(),
        "earliest": early_out,
        "yearMin": earliest[0][0] if earliest else None,
        "yearMax": max((p.dy or p.by or 0) for p in people if not p.living),
    }

    # Place undated and living people in a century without publishing their dates.
    years = {p.i: p.by for p in people if p.by is not None}
    parents = defaultdict(list)
    kids = defaultdict(list)
    for p in people:
        for par in (p.father, p.mother):
            if par is None:
                continue
            parents[p.i].append(par)
            kids[par].append(p.i)
    for _round in range(8):
        changed = False
        for p in people:
            if p.i in years:
                continue
            py = [years[i] for i in parents[p.i] if i in years]
            cy = [years[i] for i in kids[p.i] if i in years]
            est = None
            if py:
                est = int(round(sum(py) / len(py))) + 30
            elif cy:
                est = int(round(sum(cy) / len(cy))) - 30
            if est is not None and TODAY[0] < est <= TODAY[0] + 40:
                est = TODAY[0]
            if est is not None and 400 <= est <= TODAY[0]:
                years[p.i] = est
                changed = True
        if not changed:
            break
    surn_cent.clear()
    for p in people:
        surn = p.surname or ""
        if len(surn) < 2 or junk_person_name(surn):
            continue
        y = years.get(p.i)
        if y is None:
            continue
        key = surn.casefold()
        surn_cent[key][century_start(y)] += 1
        if not surn_display[key]:
            surn_display[key][surn] += 1

    # surname explorer + river
    def surname_disp(key):
        return surn_display[key].most_common(1)[0][0]

    river_centuries = list(range(800, 2100, 100))
    top_keys = []
    seen_keys = set()
    for c in river_centuries:
        ranked = sorted(surn_cent, key=lambda k: -surn_cent[k].get(c, 0))
        picked = 0
        for k in ranked:
            if surn_cent[k].get(c, 0) <= 0:
                break
            if k not in seen_keys:
                seen_keys.add(k)
                top_keys.append(k)
            picked += 1
            if picked >= 5:
                break
    if "flinn" in surn_cent and "flinn" not in seen_keys:
        top_keys.append("flinn")

    def series_for(keys):
        series = []
        for k in keys:
            if k not in surn_cent and not surn_total.get(k):
                continue
            series.append({"n": surname_disp(k), "v": [surn_cent[k].get(c, 0) for c in river_centuries]})
        return series

    river_totals = [sum(counter.get(c, 0) for counter in surn_cent.values()) for c in river_centuries]

    # Surnames of Helen and her ancestors within 4 generations.
    # A living ancestor is included only when their public name already shows the surname.
    close_best = {}
    for p in people:
        gen = rel["helen_gen"].get(p.i)
        if gen is None or gen > 4:
            continue
        surn = p.surname or ""
        if len(surn) < 2 or junk_person_name(surn):
            continue
        if p.living and p.i != helen_i and norm_key(surn) not in {"flinn", "flynn"}:
            continue
        key = surn.casefold()
        if key not in surn_cent:
            continue
        if key not in close_best or gen < close_best[key]:
            close_best[key] = gen
    near_keys = sorted(close_best, key=lambda k: (close_best[k], -sum(surn_cent[k].values()), k))

    index = []
    details = []
    for key, count in surn_total.most_common():
        if count < 2:
            continue
        disp = surname_disp(key)
        index.append([disp, count])
        if count >= 25 or key in near_keys or key in top_keys:
            cents = {str(c): n for c, n in surn_cent[key].items() if n}
            top_c = surn_country[key].most_common(1)
            samples = []
            for i in surn_samples[key][:5]:
                p = people[i]
                samples.append([i, public_name(p, helen_i), p.by or 0])
            details.append({
                "n": disp, "c": count, "cent": cents,
                "country": top_c[0][0] if top_c else "",
                "samples": samples,
            })

    surnames_json = {
        "distinct": len(surn_total),
        "index": index,
        "details": details,
        "river": {"centuries": river_centuries, "totals": river_totals, "series": series_for(top_keys)},
        "nearRiver": {"centuries": river_centuries, "totals": river_totals, "series": series_for(near_keys)},
        "flinn": next((d for d in details if d["n"].casefold() == "flinn"), None),
    }

    # first-name files
    name_letters = defaultdict(dict)
    for name, count in given_total.items():
        letter = name[0].lower()
        if not letter.isalpha():
            letter = "other"
        rec = {"n": count}
        # centuries
        cents = {}
        for c, counter in given_cent.items():
            if counter.get(name):
                cents[str(c)] = counter[name]
        if cents:
            rec["cent"] = cents
        geos = given_country[name].most_common(8)
        if geos:
            rec["geo"] = {k: v for k, v in geos}
        if count >= 4:
            grid = {}
            top_cs = {k for k, _ in geos}
            for (c, ctry), v in given_grid[name].items():
                if ctry in top_cs:
                    grid[f"{c}|{ctry}"] = v
            if grid:
                rec["grid"] = grid
        name_letters[letter][name.lower()] = rec

    # generations + fan
    gen_rows = generations(people, helen_i)
    fan_who, fan_nodes = build_fan(people, helen_i, lambda p: public_name(p, helen_i))
    # add country onto fan nodes now that geocode exists
    for num, pid in fan_who.items():
        p = people[pid]
        node = fan_nodes[str(num)]
        if p.living or pid == helen_i:
            continue
        if getattr(p, "_bcountry", ""):
            node["c"] = p._bcountry

    # direct line
    line = direct_line(people, helen_i, living, rel["labels"])
    line_people = []
    if line:
        # side from first step
        for gen, pid in enumerate(line["chain"]):
            p = people[pid]
            side = ""
            if gen > 0:
                prev = people[line["chain"][gen - 1]]
                if prev.father == pid:
                    side = "father"
                elif prev.mother == pid:
                    side = "mother"
            rec = {
                "gen": gen,
                "i": pid,
                "n": public_name(p, helen_i),
                "s": p.sex or "",
                "r": "the person this tree is measured from" if pid == helen_i else rel["labels"][pid],
                "via": side,
                "lv": 1 if p.living or pid == helen_i else 0,
            }
            if not p.living and pid != helen_i:
                if p.by is not None:
                    rec["b"] = p.by
                if p.dy is not None:
                    rec["d"] = p.dy
                if getattr(p, "_blabel", ""):
                    rec["bp"] = p._blabel
                if getattr(p, "_dlabel", ""):
                    rec["dp"] = p._dlabel
                if getattr(p, "_bcountry", ""):
                    rec["c"] = p._bcountry
            line_people.append(rec)
    line_json = {
        "criterion": "The direct ancestor with the earliest known birth year. Ties go to the longer line.",
        "year": line["year"] if line else None,
        "generations": line["depth"] if line else 0,
        "people": line_people,
    }

    # history
    events = [
        {"id": "charlemagne", "y": 800, "end": 800, "title": "Charlemagne crowned emperor", "where": "Rome",
         "text": "On Christmas Day 800, Pope Leo III crowned Charlemagne emperor in Rome. The new empire covered much of western Europe."},
        {"id": "hastings", "y": 1066, "end": 1066, "title": "The Norman Conquest", "where": "England",
         "text": "William, Duke of Normandy, defeated Harold at Hastings and was crowned king of England that winter."},
        {"id": "magna", "y": 1215, "end": 1215, "title": "Magna Carta", "where": "Runnymede, England",
         "text": "Barons forced King John to seal a charter limiting the king’s power. Later generations treated it as a foundation of English law."},
        {"id": "plague", "y": 1348, "end": 1351, "title": "The Black Death", "where": "Europe",
         "text": "Plague reached England in 1348. Over the next few years it killed a large part of the population of Europe."},
        {"id": "agincourt", "y": 1415, "end": 1415, "title": "Battle of Agincourt", "where": "France",
         "text": "Henry V’s army defeated a larger French force during the Hundred Years’ War."},
        {"id": "roses", "y": 1455, "end": 1487, "title": "The Wars of the Roses", "where": "England",
         "text": "The houses of Lancaster and York fought over the English crown. The wars ended with the Tudor victory."},
        {"id": "reformation", "y": 1517, "end": 1540, "title": "The Reformation", "where": "Europe",
         "text": "Martin Luther’s protest in 1517 split Western Christianity. England broke with Rome under Henry VIII in the 1530s."},
        {"id": "armada", "y": 1588, "end": 1588, "title": "The Spanish Armada", "where": "The English Channel",
         "text": "A Spanish fleet sent against Elizabeth I was broken up in the Channel and by storms."},
        {"id": "ulster", "y": 1609, "end": 1625, "title": "The Plantation of Ulster", "where": "Ulster",
         "text": "Crown grants brought English and Scottish settlers onto land in the north of Ireland."},
        {"id": "civil", "y": 1642, "end": 1651, "title": "The English Civil War", "where": "England",
         "text": "Parliament and Charles I went to war. The king was executed in 1649 and the monarchy was restored in 1660."},
        {"id": "boyne", "y": 1690, "end": 1690, "title": "The Battle of the Boyne", "where": "Ireland",
         "text": "William III defeated James II beside the River Boyne, a date still marked in Ireland."},
        {"id": "union1707", "y": 1707, "end": 1707, "title": "The Act of Union", "where": "Great Britain",
         "text": "The kingdoms of England and Scotland united as the Kingdom of Great Britain."},
        {"id": "industry", "y": 1760, "end": 1840, "title": "The Industrial Revolution", "where": "Britain",
         "text": "Steam power, mills and new factory towns changed how people in Britain worked and where families lived."},
        {"id": "american", "y": 1776, "end": 1783, "title": "The American Revolution", "where": "North America",
         "text": "The thirteen colonies declared independence from Britain in 1776. Fighting ended in 1783."},
        {"id": "french", "y": 1789, "end": 1799, "title": "The French Revolution", "where": "France",
         "text": "The French monarchy fell in 1789, and war spread across Europe in the decade that followed."},
        {"id": "union1801", "y": 1801, "end": 1801, "title": "The union with Ireland", "where": "Ireland and Britain",
         "text": "Ireland was joined with Great Britain to form the United Kingdom."},
        {"id": "famine", "y": 1845, "end": 1852, "title": "The Great Famine", "where": "Ireland",
         "text": "Potato blight destroyed the staple crop. About a million people died and about a million emigrated."},
        {"id": "ww1", "y": 1914, "end": 1918, "title": "The First World War", "where": "Europe and beyond",
         "text": "The Great War killed millions, including many from Britain and Ireland, between 1914 and 1918."},
        {"id": "easter", "y": 1916, "end": 1916, "title": "The Easter Rising", "where": "Dublin",
         "text": "In Easter week 1916, republicans rose against British rule in Dublin."},
        {"id": "ww2", "y": 1939, "end": 1945, "title": "The Second World War", "where": "Worldwide",
         "text": "War returned in 1939. Britain was bombed, and families from Britain and Ireland served at home and abroad."},
    ]

    # direct ancestor records for history
    anc_list = []
    for pid, gen in rel["helen_gen"].items():
        if pid == helen_i or gen <= 0:
            continue
        p = people[pid]
        if p.living or p.by is None:
            continue
        anc_list.append(pid)

    def alive(pid, start, end):
        p = people[pid]
        if p.by is None or p.by > end:
            return None
        if p.dy is not None and p.dy < start:
            return None
        age_at_start = start - p.by
        if p.dy is None and age_at_start > 90:
            return None
        if age_at_start > 100:
            return None
        if age_at_start < 0:
            return {"i": pid, "n": public_name(p, helen_i), "gen": rel["helen_gen"][pid], "age": None, "bornDuring": True, "r": rel["labels"][pid]}
        return {"i": pid, "n": public_name(p, helen_i), "gen": rel["helen_gen"][pid], "age": age_at_start, "bornDuring": False, "r": rel["labels"][pid]}

    history = []
    for ev in events:
        alive_rows = []
        for pid in anc_list:
            row = alive(pid, ev["y"], ev["end"])
            if row:
                alive_rows.append(row)
        alive_rows.sort(key=lambda r: (r["gen"], r["i"]))
        history.append({
            **ev,
            "alive": len(alive_rows),
            "shown": alive_rows[:8],
        })

    # famous list
    famous = []
    for p in people:
        if p.living or not p.tier:
            continue
        famous.append({
            "i": p.i,
            "n": public_name(p, helen_i),
            "y": p.by,
            "d": p.dy,
            "t": "famous" if p.curated else p.tier,
            "tier": p.tier,
            "k": p.curated[0] if p.curated else "",
            "r": rel["labels"][p.i],
            "c": getattr(p, "_bcountry", ""),
            "p": getattr(p, "_blabel", ""),
        })
    tier_rank = {"famous": 0, "monarch": 1, "prince": 2, "noble": 3, "saint": 4, "knight": 5}
    famous.sort(key=lambda r: (0 if r["k"] else 1, tier_rank.get(r["tier"], 9), r["y"] if r["y"] is not None else 9999, r["n"]))

    # spotlight: a curated person with a real path, else earliest monarch
    spotlight = None
    for row in famous:
        if row["k"] and rel["how"][row["i"]] in {"blood", "spouse", "marriage", "self"}:
            spotlight = {k: row[k] for k in ("i", "n", "y", "d", "r", "t", "c")}
            break
    if spotlight is None:
        for row in famous:
            if row["tier"] == "monarch" and rel["how"][row["i"]] == "blood":
                spotlight = {k: row[k] for k in ("i", "n", "y", "d", "r", "t", "c")}
                break

    # calendar
    cal = defaultdict(list)

    def consider(key, rec, score):
        cal[key].append((score, rec))

    for p in people:
        if p.living or pid_blocked(p):
            continue
        dt = p.birth
        if not has_explicit_month(dt) or not dt.get("d"):
            continue
        score = 0
        if p.i in rel["helen_gen"]:
            score += 100
        if p.tier == "monarch" or p.curated:
            score += 40
        if p.by and p.by < 1600:
            score += 5
        consider(f"{dt['m']:02d}-{dt['d']:02d}", {
            "i": p.i, "n": public_name(p, helen_i), "k": "born", "y": dt["y"],
            "p": getattr(p, "_bcountry", "") or "",
        }, score)
    for fam in families:
        if not has_explicit_month(fam.marr) or not fam.marr.get("d"):
            continue
        if fam.h is None or fam.w is None:
            continue
        if people[fam.h].living or people[fam.w].living:
            continue
        a, b = people[fam.h], people[fam.w]
        if junk_person_name(a.display) or junk_person_name(b.display):
            continue
        score = 10
        if a.i in rel["helen_gen"] or b.i in rel["helen_gen"]:
            score += 80
        consider(f"{fam.marr['m']:02d}-{fam.marr['d']:02d}", {
            "i": a.i, "i2": b.i,
            "n": f"{public_name(a, helen_i)} and {public_name(b, helen_i)}",
            "k": "married", "y": fam.marr["y"], "p": "",
        }, score)
    calendar = {}
    for key, rows in cal.items():
        rows.sort(key=lambda x: -x[0])
        seen = set()
        kept = []
        for _, rec in rows:
            sig = (rec["k"], rec["n"], rec["y"])
            if sig in seen:
                continue
            seen.add(sig)
            kept.append(rec)
            if len(kept) >= 6:
                break
        if kept:
            calendar[key] = kept

    # homelands
    home_rows = []
    for label, count in homeland.most_common(100):
        lat, lng, ctry = homeland_meta[label]
        home_rows.append({"n": label, "c": ctry, "b": count, "lat": lat, "lng": lng})

    # people shards, names, search, lifespans
    log("Writing JSON…")
    if OUT.exists():
        import shutil
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    def stub(pid, with_years, force_nonliving_years=True):
        p = people[pid]
        name = public_name(p, helen_i)
        if with_years and not p.living and pid != helen_i:
            return [pid, name, p.by if p.by is not None else None, p.dy if p.dy is not None else None]
        return [pid, name]

    people_shards = defaultdict(list)
    name_shards = defaultdict(list)
    search_buckets = defaultdict(dict)  # letter -> id -> rec
    life_buckets = defaultdict(list)
    year_buckets = defaultdict(list)

    for p in people:
        show_years = not p.living and p.i != helen_i
        fams_out = []
        seen_f = set()
        for fid in p.fams:
            if fid in seen_f:
                continue
            seen_f.add(fid)
            fam = families[fid]
            sp = fam.w if fam.h == p.i else fam.h if fam.w == p.i else None
            if sp is None and fam.h == p.i:
                sp = fam.w
            hide_marr = p.living or (sp is not None and people[sp].living)
            my = None if hide_marr or not fam.marr else fam.marr.get("y")
            mp = None
            if not hide_marr and fam.mplace:
                hit = geo.geocode(fam.mplace)
                mp = hit["label"] if hit else (fam.mplace[:80] if fam.mplace else None)
            kids = []
            for cid in fam.ch:
                if cid == p.i:
                    continue
                kids.append(stub(cid, show_years and not people[cid].living))
            if sp is None and not kids:
                continue
            fams_out.append([
                None if sp is None else sp,
                "" if sp is None else public_name(people[sp], helen_i),
                my,
                mp,
                kids,
            ])
        rec = {
            "i": p.i,
            "n": public_name(p, helen_i),
            "s": p.sex or "",
            "r": rel["labels"][p.i],
        }
        if p.i == helen_i:
            rec["home"] = 1
            rec["lv"] = 1
        elif p.living:
            rec["lv"] = 1
        else:
            if p.by is not None:
                rec["b"] = p.by
            if p.dy is not None:
                rec["d"] = p.dy
            if p.birth and p.birth.get("approx"):
                rec["ba"] = 1
            if getattr(p, "_blabel", ""):
                rec["bp"] = p._blabel
            if getattr(p, "_dlabel", ""):
                rec["dp"] = p._dlabel
            if getattr(p, "_bcountry", ""):
                rec["bc"] = p._bcountry
            if getattr(p, "_dcountry", ""):
                rec["dc"] = p._dcountry
            if p.bm and not p.living:
                rec["bm"] = p.bm
            # christening proxy note
            if p.birth is None and p.chris and p.by is not None:
                rec["chr"] = 1
            if p.tier:
                rec["t"] = p.tier
            if p.i in rel["helen_gen"] and p.i != helen_i:
                rec["anc"] = rel["helen_gen"][p.i]
        if p.father is not None:
            rec["f"] = stub(p.father, show_years)
        if p.mother is not None:
            rec["m"] = stub(p.mother, show_years)
        if fams_out:
            rec["fam"] = fams_out
        people_shards[p.i // SHARD].append(rec)
        name_shards[p.i // SHARD].append(public_name(p, helen_i))

        # Living people stay in search under the public name only: no year, no place.
        pub = public_name(p, helen_i)
        if p.living or p.i == helen_i:
            srec = [p.i, pub, 0, "", ""]
            letters = set()
            for part in pub.split():
                if part[:1].isalpha():
                    letters.add(part[0].lower())
            for ch in letters:
                search_buckets[ch][p.i] = srec
        else:
            srec = [p.i, pub, p.by or 0, getattr(p, "_bcountry", "") or "", getattr(p, "_blabel", "") or ""]
            letters = set()
            if p.surname[:1].isalpha():
                letters.add(p.surname[0].lower())
            if p.gfirst[:1].isalpha():
                letters.add(p.gfirst[0].lower())
            for ch in letters:
                search_buckets[ch][p.i] = srec
            if p.by is not None:
                year_buckets[century_start(p.by)].append([p.i, pub, p.by, getattr(p, "_bcountry", "") or ""])
            if p.by is not None and p.dy is not None and 1 <= (p.dy - p.by) <= 110:
                life_buckets[century_start(p.by)].append([p.by, p.dy, p.i, pub])

    for k, rows in people_shards.items():
        write_json(OUT / "people" / f"{k}.json", rows)
    for k, rows in name_shards.items():
        # names in a shard are in person-id order but only if everyone exists.
        # People are contiguous from 0, so shard k is ids k*SHARD .. 
        write_json(OUT / "nm" / f"{k}.json", rows)
    for ch, mapping in search_buckets.items():
        write_json(OUT / "search" / f"{ch}.json", list(mapping.values()))
    for c, rows in year_buckets.items():
        tag = f"m{-c}" if c < 0 else str(c)
        write_json(OUT / "search" / f"y{tag}.json", rows)
    for c, rows in life_buckets.items():
        rows.sort()
        tag = f"m{-c}" if c < 0 else str(c)
        write_json(OUT / "life" / f"{tag}.json", rows)
    for letter, payload in name_letters.items():
        write_json(OUT / "names" / f"{letter}.json", payload)

    # map files
    write_json(OUT / "map" / "places.json", map_places)
    centuries_present = sorted(set(points) | set(flows))
    map_meta = {
        "centuries": centuries_present,
        "residenceEvents": 0,
        "note": "This export has no residence (RESI) events. The map shows births, marriages and deaths.",
    }
    write_json(OUT / "map" / "meta.json", map_meta)
    for c in centuries_present:
        def pack_people(pid):
            groups = spot_notes[c].get(pid) or {}
            packed = []
            for kind in ("b", "d", "m"):
                packed.extend(stub for _, stub in sorted(groups.get(kind, []), key=lambda row: -row[0]))
            return packed

        plist = [[pid, vals[0], vals[1], vals[2], pack_people(pid)] for pid, vals in points[c].items() if any(vals)]
        fl = flows[c].most_common(250)
        flist = [[a, b, n] for (a, b), n in fl]
        tag = f"m{-c}" if c < 0 else str(c)
        write_json(OUT / "map" / f"{tag}.json", {"p": plist, "f": flist})

    life_by_c = {row["c"]: row for row in life_rows}
    century_stats = {}
    for c in centuries_present:
        people_map = mapped_people.get(c) or {}
        counts = Counter((country or "Other") for country in people_map.values())
        named = [(country, n) for country, n in counts.most_common() if country != "Other"]
        other = counts.get("Other", 0) + sum(n for _, n in named[5:])
        surnames = mapped_surn.get(c)
        top_surn = surnames.most_common(1)[0] if surnames else None
        row = {
            "people": len(people_map),
            "b": sum(v[0] for v in points[c].values()),
            "d": sum(v[1] for v in points[c].values()),
            "m": sum(v[2] for v in points[c].values()),
            "countries": named[:5],
            "other": other,
        }
        if top_surn:
            row["surname"] = top_surn[0]
            row["sn"] = top_surn[1]
        life = life_by_c.get(c)
        if life and life["n"] >= 200 and life.get("mean") is not None:
            row["life"] = life["mean"]
        century_stats[str(c)] = row
    write_json(OUT / "map" / "century-stats.json", century_stats)

    # places index for search (births >= 3)
    place_index = []
    # samples: scan people once into buckets by homeland label — only for labels we keep
    keep_labels = {row["n"] for row in home_rows}
    # also any homeland with count >= 8
    for label, count in homeland.items():
        if count >= 8:
            keep_labels.add(label)
    samples = defaultdict(list)
    for p in people:
        if p.living or p.by is None:
            continue
        lab = None
        # reuse homeland label via coord
        if getattr(p, "_bcoord", None) is not None:
            lab = map_places[p._bcoord][0]
        if lab in keep_labels and len(samples[lab]) < 6:
            samples[lab].append([p.i, public_name(p, helen_i), p.by])
    for label, count in homeland.most_common():
        if count < 3:
            break
        lat, lng, ctry = homeland_meta[label]
        place_index.append({
            "n": label, "c": ctry, "b": count, "lat": lat, "lng": lng,
            "s": samples.get(label, []),
        })

    write_json(OUT / "places.json", place_index)
    write_json(OUT / "generations.json", gen_rows)
    write_json(OUT / "fan.json", {"depth": 9, "nodes": fan_nodes})
    write_json(OUT / "line.json", line_json)
    write_json(OUT / "history.json", history)
    write_json(OUT / "stats.json", stats)
    write_json(OUT / "surnames.json", surnames_json)
    try:
        from dedup_famous import collapse
        famous, dup_payload, dup_report = collapse(famous)
        write_json(OUT / "dup.json", {"alias": dup_payload["alias"], "pool": dup_payload["pool"]})
        log(f"Famous duplicates collapsed: {dup_report['groups']} groups, {dup_report['removed']} extra listings")
    except Exception as exc:  # noqa: BLE001
        log(f"Famous dedup skipped: {exc}")
    write_json(OUT / "famous.json", famous)
    write_json(OUT / "homelands.json", {"places": home_rows, "countries": country_births.most_common(40)})
    write_json(OUT / "calendar.json", calendar)
    # Living ancestors stay in the ancestor list. Their pages show a name only.
    anc_ids = [
        pid for pid, g in rel["helen_gen"].items()
        if pid != helen_i and (people[pid].living or not junk_person_name(people[pid].display))
    ]
    write_json(OUT / "ancestors.json", anc_ids)
    write_json(OUT / "tree.json", {"pred": rel["pred"], "edge": rel["edge"]})

    tier_counts = Counter(p.tier for p in people if p.tier and not p.living)
    summary = {
        "title": "100,000 Flinns",
        "home": {"id": helen_i, "name": "Helen Flinn Cryer"},
        "people": len(people),
        "families": len(families),
        "hiddenLiving": len(living),
        "linkedToHelen": rel["linked"],
        "directAncestors": max(0, len(rel["helen_gen"]) - 1),
        "yearMin": stats["yearMin"],
        "yearMax": stats["yearMax"],
        "countries": stats["totals"]["countries"],
        "births": birth_n,
        "marriages": marr_n,
        "geocodedPlaces": len(map_places),
        "famous": len(famous),
        "famousTiers": dict(tier_counts),
        "curated": len(curated_people),
        "residenceEvents": 0,
        "shard": SHARD,
        "spotlight": spotlight,
        "gen1": gen_rows[0] if gen_rows else None,
        "earliest": early_out[:3],
        "includesLiving": True,
        "exportNote": "Counts come from a RootsMagic GEDCOM of 100,303 people. The tree is mostly ancestors, many of them medieval.",
    }
    write_json(OUT / "summary.json", summary)

    # match cache: only resolved places, compact. Skip if enormous.
    cache_rows = []
    for raw, hit in geo.cache.items():
        if not hit:
            continue
        cache_rows.append([raw, round(hit["lat"], 4), round(hit["lng"], 4), hit["country"], hit["precision"]])
    cache_path = GAZ / "match-cache.json"
    write_json(cache_path, cache_rows)
    log(f"Match cache {cache_path} ({cache_path.stat().st_size/1e6:.1f} MB)")

    make_og_image(ROOT / "public" / "og.png")

    # privacy asserts
    blob = []
    for pth in OUT.rglob("*.json"):
        blob.append(pth.read_text(encoding="utf-8"))
    all_text = "\n".join(blob)
    canaries = [
        "LN63-33W",  # Helen's FamilySearch id
        "Helen Caton",
        "David Struan",
        "_FSFTID",
        "_UID",
    ]
    failed = [c for c in canaries if c in all_text]
    if failed:
        log("PRIVACY ASSERT FAILED: " + ", ".join(failed))
        sys.exit(2)
    # Eileen has no birth year and stays private. People born before 1945 are public.
    if "Eileen Asher" in all_text:
        log("PRIVACY ASSERT FAILED full living names")
        sys.exit(2)
    # relationship unit checks
    assert ancestor_word(16, "M") == "14th great-grandfather"
    assert cousin_label(10, 12) == "9th cousin twice removed"
    assert cousin_label(2, 2) == "1st cousin"
    assert ancestor_word(1, "F") == "mother"
    assert ancestor_word(4, "M") == "2nd great-grandfather"
    # Helen record has no year
    helen_rec = people_shards[helen_i // SHARD]
    helen_obj = next(r for r in helen_rec if r["i"] == helen_i)
    assert helen_obj["n"] == "Helen Flinn Cryer"
    assert "b" not in helen_obj and "bp" not in helen_obj and "d" not in helen_obj
    log("Privacy checks passed.")
    # report
    log("--- SUMMARY ---")
    log(dumps(summary))
    log("--- GEN ---")
    for row in gen_rows[:18]:
        log(f"  gen {row['gen']:2}  {row['known']}/{row['slots']}  {row['pct']}%  unique {row['unique']}")
    log("--- FAMOUS EXAMPLES ---")
    shown = 0
    for row in famous:
        if row["k"] or row["tier"] == "monarch":
            log(f"  [{row['tier']}] {row['n']} ({year_label(row['y'])}) — {row['r']}")
            shown += 1
            if shown >= 25:
                break
    if line:
        log(f"Direct line: {line['depth']} generations to {public_name(people[line['end']], helen_i)} b.{year_label(line['year'])}")
    wiki_cache = GAZ / "wiki-summaries.json"
    if wiki_cache.exists():
        cached = json.loads(wiki_cache.read_text(encoding="utf-8"))
        public_wiki = {pid: {"u": row["u"], "s": row["s"]} for pid, row in cached.items() if row.get("s")}
        write_json(OUT / "wiki.json", public_wiki)
        log(f"Restored {len(public_wiki)} Wikipedia summaries from cache")
    log(f"Done in {time.time()-t0:.1f}s")
    # size
    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    log(f"public/data size {total/1e6:.1f} MB across {sum(1 for _ in OUT.rglob('*.json'))} files")


def pid_blocked(p: Person) -> bool:
    return False


def make_og_image(path: Path):
    from PIL import Image, ImageDraw, ImageFont
    path.parent.mkdir(parents=True, exist_ok=True)
    w, h = 1200, 630
    img = Image.new("RGB", (w, h), "#f4efe4")
    d = ImageDraw.Draw(img)
    # parchment bands
    d.rectangle([0, 0, 28, h], fill="#7c2f2a")
    d.rectangle([28, 0, 40, h], fill="#c4a46a")
    # fan arcs
    cx, cy = 980, 340
    for i, col in enumerate(["#eadcc4", "#d7b48a", "#7c2f2a", "#2f4a3c", "#a67c3d", "#541e1c"]):
        r = 420 - i * 48
        d.arc([cx - r, cy - r, cx + r, cy + r], start=200, end=340, fill=col, width=26)
    font_paths = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf",
    ]
    font_sm = font_paths
    title_font = None
    for fp in font_paths:
        if Path(fp).exists():
            title_font = ImageFont.truetype(fp, 84)
            sub_font = ImageFont.truetype(fp, 32)
            small = ImageFont.truetype(fp, 22)
            break
    else:
        title_font = ImageFont.load_default()
        sub_font = title_font
        small = title_font
    d.text((78, 150), "100,000", fill="#7c2f2a", font=title_font)
    d.text((78, 250), "Flinns", fill="#241910", font=title_font)
    d.rectangle([80, 360, 220, 366], fill="#a67c3d")
    d.text((78, 390), "A family tree measured from", fill="#4a3b2f", font=sub_font)
    d.text((78, 440), "Helen Flinn Cryer", fill="#241910", font=sub_font)
    d.text((78, 540), "Births, migrations and a thousand years of kin", fill="#6b5a48", font=small)
    img.save(path, "PNG", optimize=True)
    log(f"Wrote {path}")


if __name__ == "__main__":
    main()
