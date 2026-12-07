#!/usr/bin/env python3
"""Join _FSFTID to Wikidata P2889 and cache English Wikipedia lead summaries.

The Wikidata side is gazetteer/wikidata-enwiki.json: every P2889 value that
has an English Wikipedia article, with its sitelink count. Matching is exact
on the FamilySearch id. Living people are skipped. Only the top 20% by
sitelink count are kept. Summaries are cached so a later run does not refetch.
"""

from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GEDCOM = ROOT / "source" / "flinns.ged"
WIKIDATA = ROOT / "gazetteer" / "wikidata-enwiki.json"
CACHE = ROOT / "gazetteer" / "wiki-summaries.json"
PUBLIC = ROOT / "public" / "data" / "wiki.json"
PEOPLE = ROOT / "public" / "data" / "people"
UA = "FlinnsFamilyArchive/1.0 (https://100000-flinns.netlify.app)"


def fsftids() -> dict[str, int]:
    out: dict[str, int] = {}
    idx = -1
    with GEDCOM.open(encoding="utf-8-sig", errors="replace") as fh:
        for line in fh:
            if line.startswith("0 @") and " INDI" in line:
                idx += 1
            elif line.startswith("1 _FSFTID ") and idx >= 0:
                out[line.split(" ", 2)[2].strip()] = idx
    return out


def living_ids() -> set[int]:
    found = set()
    for path in PEOPLE.glob("*.json"):
        for rec in json.loads(path.read_text(encoding="utf-8")):
            if rec.get("lv"):
                found.add(rec["i"])
    return found


def two_sentences(text: str) -> str:
    text = re.sub(r"\s+", " ", text or "").strip()
    parts = re.split(r"(?<=[.!?])\s+", text)
    out = " ".join(parts[:2]).strip()
    if len(out) > 420:
        out = out[:417].rsplit(" ", 1)[0] + "…"
    return out


def fetch_summary(title: str) -> str:
    url = "https://en.wikipedia.org/api/rest_v1/page/summary/" + urllib.parse.quote(title, safe="")
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if data.get("type") == "disambiguation":
        return ""
    return two_sentences(data.get("extract") or "")


def title_of(article: str) -> str:
    return urllib.parse.unquote(article.rsplit("/wiki/", 1)[-1])


def main() -> None:
    ids = fsftids()
    living = living_ids()
    wikidata = json.loads(WIKIDATA.read_text(encoding="utf-8"))
    best: dict[int, tuple[int, str]] = {}
    for fs, links, article in wikidata:
        pid = ids.get(fs)
        if pid is None or pid in living:
            continue
        if "en.wikipedia.org/wiki/" not in article:
            continue
        links = int(links)
        if pid not in best or links > best[pid][0]:
            best[pid] = (links, article)
    ranked = sorted(best.items(), key=lambda item: (-item[1][0], item[0]))
    keep_n = (len(ranked) * 20 + 99) // 100 if ranked else 0
    chosen = ranked[:keep_n]
    print(f"matched {len(ranked)} in this tree; keeping top {keep_n}", flush=True)

    cache = {}
    if CACHE.exists():
        cache = json.loads(CACHE.read_text(encoding="utf-8"))
    todo = [(pid, links, article) for pid, (links, article) in chosen if str(pid) not in cache]
    print(f"summaries to fetch {len(todo)}; cached {keep_n - len(todo)}", flush=True)

    def one(row):
        pid, links, article = row
        try:
            text = fetch_summary(title_of(article))
        except Exception as exc:  # noqa: BLE001
            return pid, links, article, "", str(exc)
        return pid, links, article, text, ""

    done = 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(one, row) for row in todo]
        for fut in as_completed(futures):
            pid, links, article, text, err = fut.result()
            cache[str(pid)] = {"u": article, "s": text, "links": links}
            done += 1
            if err:
                print(f"fail {pid} {err}", flush=True)
            if done % 50 == 0:
                CACHE.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                print(f"fetched {done}/{len(todo)}", flush=True)
            time.sleep(0.02)
    # Drop anyone who fell out of the top 20% on a later run.
    kept_ids = {str(pid) for pid, _ in chosen}
    cache = {pid: row for pid, row in cache.items() if pid in kept_ids and row.get("s")}
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    public = {pid: {"u": row["u"], "s": row["s"]} for pid, row in cache.items()}
    PUBLIC.write_text(json.dumps(public, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {len(public)} summaries", flush=True)
    examples = sorted(cache.values(), key=lambda row: -row["links"])[:8]
    for row in examples:
        print(row["links"], row["u"], row["s"][:140], flush=True)


if __name__ == "__main__":
    main()
