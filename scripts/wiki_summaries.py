#!/usr/bin/env python3
"""Join _FSFTID to Wikidata P2889 and cache English Wikipedia lead summaries.

The Wikidata side is gazetteer/wikidata-enwiki.json: every P2889 value that
has an English Wikipedia article, with its sitelink count. Matching is exact
on the FamilySearch id. Living people are skipped. Every remaining match is
kept. Extracts are fetched in batches of 20 and cached so a later run does
not refetch.
"""

from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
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


def title_of(article: str) -> str:
    return urllib.parse.unquote(article.rsplit("/wiki/", 1)[-1]).replace("_", " ")


def fetch_extracts(titles: list[str]) -> dict[str, str]:
    """One extracts query, at most 20 titles. Returns the requested title -> text."""
    params = urllib.parse.urlencode({
        "action": "query",
        "prop": "extracts",
        "exintro": "1",
        "explaintext": "1",
        "exsentences": "2",
        "redirects": "1",
        "format": "json",
        "formatversion": "2",
        "titles": "|".join(titles),
    })
    req = urllib.request.Request(
        "https://en.wikipedia.org/w/api.php?" + params,
        headers={"User-Agent": UA, "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    query = data.get("query") or {}
    normalized = {row["from"]: row["to"] for row in query.get("normalized") or []}
    redirects = {row["from"]: row["to"] for row in query.get("redirects") or []}
    by_title = {}
    for page in query.get("pages") or []:
        if page.get("missing") or page.get("invalid"):
            continue
        by_title[page.get("title") or ""] = two_sentences(page.get("extract") or "")

    def resolve(title: str) -> str:
        key = title
        seen = set()
        while key not in seen and (key in normalized or key in redirects):
            seen.add(key)
            key = normalized.get(key, redirects.get(key, key))
        return by_title.get(key, "")

    return {title: resolve(title) for title in titles}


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
    chosen = ranked
    print(f"matched {len(ranked)} living-excluded people; keeping all", flush=True)

    cache = {}
    if CACHE.exists():
        cache = json.loads(CACHE.read_text(encoding="utf-8"))
    have = {
        pid for pid, (links, article) in chosen
        if cache.get(str(pid), {}).get("u") == article and "s" in cache.get(str(pid), {})
    }
    todo = [(pid, links, article) for pid, (links, article) in chosen if pid not in have]
    print(f"summaries to fetch {len(todo)}; cached {len(have)}", flush=True)

    by_title: dict[str, list[tuple[int, int, str]]] = {}
    for pid, links, article in todo:
        by_title.setdefault(title_of(article), []).append((pid, links, article))
    titles = list(by_title)
    done = 0
    for start in range(0, len(titles), 20):
        batch = titles[start:start + 20]
        try:
            extracts = fetch_extracts(batch)
            err = ""
        except Exception as exc:  # noqa: BLE001
            extracts = {}
            err = str(exc)
            print(f"batch fail {start}: {err}", flush=True)
        for title in batch:
            text = extracts.get(title, "")
            for pid, links, article in by_title[title]:
                if err and not text:
                    continue
                cache[str(pid)] = {"u": article, "s": text, "links": links}
                done += 1
        if (start // 20) % 5 == 0:
            CACHE.parent.mkdir(parents=True, exist_ok=True)
            CACHE.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(f"fetched {done}/{len(todo)}", flush=True)
        time.sleep(0.2)
    kept_ids = {str(pid) for pid, _ in chosen}
    cache = {pid: row for pid, row in cache.items() if pid in kept_ids and row.get("u")}
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    public = {pid: {"u": row["u"], "s": row.get("s") or ""} for pid, row in cache.items() if row.get("u")}
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    PUBLIC.write_text(json.dumps(public, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {len(public)} wikipedia links, {sum(1 for row in public.values() if row.get('s'))} with summaries", flush=True)
    examples = sorted(cache.values(), key=lambda row: -row["links"])[:8]
    for row in examples:
        print(row["links"], row["u"], row["s"][:140], flush=True)


if __name__ == "__main__":
    main()
