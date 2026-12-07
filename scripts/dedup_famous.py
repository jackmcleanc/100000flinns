#!/usr/bin/env python3
"""Collapse duplicate famous listings. Tree records are left unchanged.

Group by Wikipedia URL when one is known. Otherwise group a normalised name
with birth or death years within 10 years and a matching title or place.
Keep the record closest to Helen, then the one with the most complete data.
"""

from __future__ import annotations

import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FAMOUS = ROOT / "public" / "data" / "famous.json"
WIKI = ROOT / "public" / "data" / "wiki.json"
DUP = ROOT / "public" / "data" / "dup.json"
PEOPLE = ROOT / "public" / "data" / "people"

STOP = {
    "queen", "king", "sir", "dame", "lady", "lord", "saint", "st", "prince", "princess",
    "duke", "duchess", "earl", "count", "countess", "baron", "baroness", "of", "the",
    "de", "la", "le", "du", "des", "van", "von", "verch", "ferch", "ap", "mac", "and",
    "daughter", "son", "wife", "husband", "emperor", "empress", "high", "great", "grand",
    "byzantine", "norman", "saxon", "anglo", "flemish", "holy", "royal", "principessa",
    "princesse", "graf", "grafin", "herzogin", "markgraf", "infant", "infanta",
    "comte", "comtesse", "conde", "condesa", "condé", "infante", "infanta", "roi", "reine",
    "duc", "duchesse", "don", "dona", "doña", "graf", "herzog", "vicomte", "marquis",
    "marchese", "marchesa", "marques", "marquesa", "conte", "contessa",
    "margrave", "santo", "santa", "san", "herr", "freiherr", "prinz", "prinzessin",
}
COMMON_GIVEN = {
    "william", "henry", "john", "richard", "robert", "thomas", "edward", "elizabeth",
    "mary", "anne", "alice", "margaret", "hugh", "roger", "walter", "geoffrey",
    "gilbert", "ralph", "simon", "peter", "philip", "louis", "charles", "james",
    "david", "alexander", "joan", "isabel", "isabelle", "catherine", "eleanor",
    "matilda", "maud", "agnes", "beatrice", "blanche", "constance", "edith",
    "emma", "helen", "jane", "joan", "margaret", "philippa", "ada", "adam",
    "alan", "alfred", "andrew", "anthony", "arthur", "baldwin", "bernard",
    "brian", "christopher", "clement", "conrad", "duncan", "edgar", "edmund",
    "frederick", "fulk", "geoffrey", "george", "gerald", "godfrey", "guy",
    "harold", "herbert", "humphrey", "ivan", "jack", "joseph", "juliana",
    "katherine", "lawrence", "leonard", "malcolm", "martin", "matthew",
    "michael", "nicholas", "oliver", "otto", "patrick", "paul", "raymond",
    "reginald", "stephen", "theobald", "warin", "william",
}
TITLE_WORDS = (
    "king", "queen", "prince", "princess", "duke", "earl", "saint", "sir",
    "lord", "emperor", "empress", "count", "baron",
)


def fold(value: str) -> str:
    text = unicodedata.normalize("NFKD", value or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return text.lower().replace("æ", "ae").replace("œ", "oe")


def core_tokens(name: str) -> list[str]:
    text = re.sub(r"[^a-z0-9\s]", " ", fold(name))
    out = []
    for token in text.split():
        if token in STOP or token.isdigit() or len(token) < 3:
            continue
        if re.fullmatch(r"[ivx]+", token):
            continue
        out.append(re.sub(r"(.)\1+", r"\1", token))
    return out


def numerals(name: str) -> set[str]:
    return set(re.findall(r"\b(?:viii|vii|vi|iv|ix|iii|ii|xi|xii|xiii|v|x|i|\d{1,2})\b", fold(name)))


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if abs(len(a) - len(b)) > 2:
        return 3
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[-1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def close(a: str, b: str) -> bool:
    if a == b:
        return True
    if min(len(a), len(b)) < 5 or abs(len(a) - len(b)) > 2:
        return False
    limit = 1 if min(len(a), len(b)) < 8 else 2
    return levenshtein(a, b) <= limit


PLACES = {
    "england", "france", "scotland", "ireland", "wales", "spain", "italy", "germany",
    "normandy", "jerusalem", "castile", "portugal", "norway", "sweden", "denmark",
    "poland", "hungary", "sicily", "aquitaine", "burgundy", "flanders", "britain",
    "bretagne", "rome", "roman", "empire", "united", "kingdom", "london", "paris",
    "york", "anjou", "maine", "provence", "champagne", "blois", "holland", "saxony",
    "bavaria", "bohemia", "cyprus", "antioch", "leon", "galicia", "aragon", "navarre",
    "wessex", "mercia", "northumbria", "kent", "essex", "sussex", "anglia", "iceland",
    "russia", "ukraine", "greece", "egypt", "syria", "persia", "india", "china",
}


def primary_name(name: str) -> str:
    for raw, stem in token_pairs(name):
        if raw in PLACES or stem in PLACES:
            continue
        return stem
    return ""


def years_close(a: dict, b: dict) -> bool:
    by1, by2 = a.get("y"), b.get("y")
    dy1, dy2 = a.get("d"), b.get("d")
    if by1 is not None and by2 is not None and abs(by1 - by2) > 25:
        return False
    birth_ok = by1 is not None and by2 is not None and abs(by1 - by2) <= 10
    death_ok = dy1 is not None and dy2 is not None and abs(dy1 - dy2) <= 10
    if dy1 is not None and dy2 is not None and abs(dy1 - dy2) > 40 and not birth_ok:
        return False
    return birth_ok or death_ok


def title_or_place(a: dict, b: dict) -> bool:
    if a.get("k") and a.get("k") == b.get("k"):
        return True
    if a.get("tier") and a.get("tier") == b.get("tier"):
        return True
    na, nb = fold(a.get("n") or ""), fold(b.get("n") or "")
    if any(word in na and word in nb for word in TITLE_WORDS):
        return True
    pa, pb = fold(a.get("p") or ""), fold(b.get("p") or "")
    if pa and pb and (pa == pb or pa in pb or pb in pa):
        return True
    ca, cb = fold(a.get("c") or ""), fold(b.get("c") or "")
    return bool(ca and ca == cb)


def rel_distance(label: str) -> int:
    text = fold(label)
    if not text or "not recorded" in text:
        return 500
    if text == "self":
        return 0
    base = text.split(" by marriage")[0]
    dist = 200
    match = re.search(r"(\d+)(?:st|nd|rd|th) great-", base)
    if match:
        dist = int(match.group(1)) + 2
    elif "great-great-" in base:
        dist = 4
    elif base.startswith("great-"):
        dist = 3
    elif "grand" in base:
        dist = 2
    elif re.search(r"\b(father|mother|parent|brother|sister|sibling|son|daughter|child)\b", base):
        dist = 1
    elif re.search(r"\b(aunt|uncle|niece|nephew)\b", base):
        dist = 3
    else:
        cousin = re.search(r"(\d+)(?:st|nd|rd|th) cousin", base)
        if cousin:
            removed = 0
            if "once removed" in base:
                removed = 1
            elif "twice removed" in base:
                removed = 2
            else:
                times = re.search(r"(\d+) times removed", base)
                if times:
                    removed = int(times.group(1))
            dist = int(cousin.group(1)) + 1 + removed
        elif "cousin" in base:
            dist = 4
    if "wife of" in text or "husband of" in text or " by marriage" in text or "spouse" in text:
        dist += 1
    return dist


def completeness(row: dict) -> int:
    score = 0
    if row.get("y") is not None:
        score += 4
    if row.get("d") is not None:
        score += 4
    place = row.get("p") or ""
    country = row.get("c") or ""
    if place:
        score += 2
    if place and country and place != country:
        score += 2
    if country:
        score += 1
    if row.get("k"):
        score += 1
    return score


def norm_url(url: str) -> str:
    text = fold(urllib_unquote(url or ""))
    text = text.split("#", 1)[0].rstrip("/")
    return text.replace("_", " ")


def urllib_unquote(url: str) -> str:
    from urllib.parse import unquote
    return unquote(url)


COMMON_STEM = {re.sub(r"(.)\1+", r"\1", name) for name in COMMON_GIVEN}


def token_pairs(name: str) -> list[tuple[str, str]]:
    text = re.sub(r"[^a-z0-9\s]", " ", fold(name))
    out = []
    for token in text.split():
        if token in STOP or token.isdigit() or len(token) < 3:
            continue
        if re.fullmatch(r"[ivx]+", token):
            continue
        out.append((token, re.sub(r"(.)\1+", r"\1", token)))
    return out


def is_common(raw: str, stem: str) -> bool:
    if raw in COMMON_GIVEN or stem in COMMON_GIVEN or raw in COMMON_STEM or stem in COMMON_STEM:
        return True
    for name in COMMON_GIVEN:
        if abs(len(stem) - len(name)) <= 3 and (stem.startswith(name) or name.startswith(stem) or stem.startswith(re.sub(r"(.)\1+", r"\1", name))):
            return True
    return False


def same_person_name(a: str, b: str) -> bool:
    left, right = primary_name(a), primary_name(b)
    if not left or not right:
        return False
    if not (close(left, right) or (len(left) >= 4 and len(right) >= 4 and (left.startswith(right) or right.startswith(left)))):
        return False
    extras = []
    for side, primary in ((a, left), (b, right)):
        extras.append([
            stem for raw, stem in token_pairs(side)
            if stem != primary and stem not in PLACES and raw not in PLACES
        ])
    long = [[token for token in side if len(token) >= 5] for side in extras]
    if long[0] and long[1]:
        return any(close(x, y) for x in long[0] for y in long[1])
    if any(extras):
        return False
    return len(left) >= 6 and len(right) >= 6


def names_match(a: str, b: str) -> bool:
    nums_a, nums_b = numerals(a), numerals(b)
    if nums_a and nums_b and nums_a != nums_b:
        return False
    return same_person_name(a, b)


def load_wiki() -> dict[str, dict]:
    if WIKI.exists():
        return json.loads(WIKI.read_text(encoding="utf-8"))
    cache = ROOT / "gazetteer" / "wiki-summaries.json"
    if not cache.exists():
        return {}
    raw = json.loads(cache.read_text(encoding="utf-8"))
    return {pid: {"u": row.get("u") or "", "s": row.get("s") or ""} for pid, row in raw.items()}


def collapse(famous: list[dict], wiki: dict[str, dict] | None = None) -> tuple[list[dict], dict, dict]:
    if wiki is None:
        wiki = load_wiki()
    url_of = {int(pid): norm_url(row.get("u") or "") for pid, row in wiki.items() if row.get("u")}

    def bucket_keys(index: int) -> list[str]:
        keys = []
        for raw, stem in token_pairs(famous[index].get("n") or ""):
            if is_common(raw, stem) or stem in PLACES or raw in PLACES or len(stem) < 4:
                continue
            keys.append(stem[:4])
        if not keys:
            for _raw, stem in token_pairs(famous[index].get("n") or ""):
                if len(stem) >= 4:
                    keys.append(stem[:4])
                    break
        return keys[:3]

    def span_ok(members: list[int], extra: int) -> bool:
        rows = [famous[i] for i in members] + [famous[extra]]
        births = [r["y"] for r in rows if r.get("y") is not None]
        deaths = [r["d"] for r in rows if r.get("d") is not None]
        birth_span = max(births) - min(births) if len(births) >= 2 else 0
        death_span = max(deaths) - min(deaths) if len(deaths) >= 2 else 0
        if len(births) >= 2 and birth_span <= 15:
            return True
        if len(deaths) >= 2 and death_span <= 12 and birth_span <= 25:
            return True
        return len(births) < 2 and (len(deaths) < 2 or death_span <= 12)

    assigned = [-1] * len(famous)
    clusters: dict[int, list[int]] = {}
    bucket_of: dict[str, list[int]] = defaultdict(list)
    next_id = 0

    def add_cluster(members: list[int]) -> None:
        nonlocal next_id
        cid = next_id
        next_id += 1
        clusters[cid] = list(members)
        for member in members:
            assigned[member] = cid
        for key in bucket_keys(members[0]):
            bucket_of[key].append(cid)

    by_url: dict[str, list[int]] = defaultdict(list)
    for index, row in enumerate(famous):
        url = url_of.get(row["i"])
        if url:
            by_url[url].append(index)
    for group in by_url.values():
        if len(group) > 1:
            add_cluster(group)

    for index, row in enumerate(famous):
        if assigned[index] >= 0:
            continue
        placed = False
        seen = set()
        for key in bucket_keys(index):
            for cid in bucket_of.get(key, ()):
                if cid in seen:
                    continue
                seen.add(cid)
                rep = clusters[cid][0]
                same_url = bool(url_of.get(row["i"]) and url_of.get(row["i"]) == url_of.get(famous[rep]["i"]))
                same_key = bool(row.get("k") and row.get("k") == famous[rep].get("k"))
                if not same_url and not years_close(famous[rep], row):
                    continue
                if not same_url and not span_ok(clusters[cid], index):
                    continue
                if not same_url and not same_key and not names_match(famous[rep]["n"], row["n"]):
                    continue
                if not same_url and not title_or_place(famous[rep], row):
                    continue
                clusters[cid].append(index)
                assigned[index] = cid
                placed = True
                break
            if placed:
                break
        if not placed:
            add_cluster([index])

    def keeper_of(members: list[int]) -> int:
        return min(members, key=lambda index: (rel_distance(famous[index].get("r") or ""), -completeness(famous[index]), famous[index]["i"]))

    kept: list[dict] = []
    alias: dict[str, int] = {}
    examples = []
    groups = 0
    removed = 0
    for index, row in enumerate(famous):
        members = clusters[assigned[index]]
        if len(members) == 1:
            kept.append(row)
            continue
        keeper = keeper_of(members)
        if index == min(members):
            groups += 1
            removed += len(members) - 1
            kept.append(famous[keeper])
            if len(examples) < 6:
                examples.append({
                    "kept": famous[keeper]["n"],
                    "rel": famous[keeper].get("r") or "",
                    "also": [famous[other]["n"] for other in members if other != keeper][:4],
                    "n": len(members),
                })
        if row["i"] != famous[keeper]["i"]:
            alias[str(row["i"])] = famous[keeper]["i"]

    pool = daily_pool(wiki, famous)
    payload = {"alias": alias, "pool": pool, "groups": groups, "removed": removed, "examples": examples}
    largest = max((len(members) for members in clusters.values()), default=1)
    return kept, payload, {"groups": groups, "removed": removed, "largest": largest, "examples": examples, "pool": len(pool), "wiki": len(wiki)}


def daily_pool(wiki: dict[str, dict], famous: list[dict]) -> list[int]:
    famous_rel = {row["i"]: row for row in famous}
    by_url: dict[str, list[int]] = defaultdict(list)
    for pid, row in wiki.items():
        if row.get("u"):
            by_url[norm_url(row["u"])].append(int(pid))
    contested = [pid for ids in by_url.values() if len(ids) > 1 for pid in ids]
    extra = person_facts([pid for pid in contested if pid not in famous_rel])

    def rank(pid: int) -> tuple:
        row = famous_rel.get(pid) or extra.get(pid) or {}
        return (rel_distance(row.get("r") or ""), -completeness(row), pid)

    pool = []
    for ids in by_url.values():
        pool.append(min(ids, key=rank))
    pool.sort()
    return pool


def person_facts(ids: list[int]) -> dict[int, dict]:
    needed = set(ids)
    if not needed:
        return {}
    found: dict[int, dict] = {}
    shards = {pid // 250 for pid in needed}
    for shard in shards:
        path = PEOPLE / f"{shard}.json"
        if not path.exists():
            continue
        for rec in json.loads(path.read_text(encoding="utf-8")):
            if rec.get("i") in needed:
                found[rec["i"]] = {"r": rec.get("r") or "", "y": rec.get("b"), "d": rec.get("d"), "p": rec.get("bp") or "", "c": rec.get("bc") or ""}
    return found


def main() -> None:
    famous = json.loads(FAMOUS.read_text(encoding="utf-8"))
    kept, payload, report = collapse(famous)
    FAMOUS.write_text(json.dumps(kept, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    DUP.write_text(json.dumps({"alias": payload["alias"], "pool": payload["pool"]}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
