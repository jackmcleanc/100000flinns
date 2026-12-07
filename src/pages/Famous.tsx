import { useMemo, useState } from "react";
import { A, Kicker, Loading, useLoad } from "../ui";
import { cap, centuryStart, centuryTag, load, yearLabel } from "../lib";

type FamousRow = {
  i: number;
  n: string;
  y: number | null;
  d: number | null;
  t: string;
  tier: string;
  k: string;
  e: string;
  r: string;
  c: string;
  p: string;
};
type SearchRow = [number, string, number, string, string?];
type PlaceHit = { n: string; c: string; b: number; s: [number, string, number][] };

const TIERS = [
  ["monarch", "Monarchs"],
  ["prince", "Princes"],
  ["noble", "Nobility"],
  ["saint", "Saints"],
  ["knight", "Knights"],
] as const;

export default function Famous() {
  const { data, error } = useLoad<FamousRow[]>("/data/famous.json");
  const [tiers, setTiers] = useState<Set<string>>(new Set(["monarch", "prince"]));
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(40);
  const [peopleHits, setPeopleHits] = useState<SearchRow[] | null>(null);
  const [placeHits, setPlaceHits] = useState<PlaceHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const row of data || []) c[row.tier] = (c[row.tier] || 0) + 1;
    return c;
  }, [data]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (data || []).filter((row) => {
      if (!tiers.has(row.tier) && !(row.k && tiers.has("monarch"))) return false;
      if (!query) return true;
      return [row.n, row.p, row.c, row.r, row.y ? String(row.y) : ""].join(" ").toLowerCase().includes(query);
    });
  }, [data, tiers, q]);

  const runSearch = async () => {
    const query = q.trim();
    if (query.length < 2) return;
    setSearching(true);
    try {
      if (/^-?\d{2,4}$/.test(query)) {
        const year = Number(query);
        const tag = centuryTag(centuryStart(year));
        const rows = await load<SearchRow[]>(`/data/search/y${tag}.json`);
        setPeopleHits(rows.filter((row) => row[2] === year).slice(0, 30));
        setPlaceHits([]);
      } else {
        const letter = query[0].toLowerCase();
        const [rows, places] = await Promise.all([
          load<SearchRow[]>(`/data/search/${letter}.json`).catch(() => [] as SearchRow[]),
          load<PlaceHit[]>("/data/places.json"),
        ]);
        const nq = query.toLowerCase();
        setPeopleHits(
          rows
            .filter((row) => row[1].toLowerCase().includes(nq) || (row[3] || "").toLowerCase().includes(nq) || (row[4] || "").toLowerCase().includes(nq))
            .slice(0, 30),
        );
        setPlaceHits(places.filter((place) => place.n.toLowerCase().includes(nq) || place.c.toLowerCase().includes(nq)).slice(0, 8));
      }
    } finally {
      setSearching(false);
    }
  };

  const toggle = (tier: string) => {
    setTiers((current) => {
      const next = new Set(current);
      if (next.has(tier)) next.delete(tier);
      else next.add(tier);
      return next;
    });
    setShown(40);
  };

  return (
    <main className="page">
      <Kicker>People</Kicker>
      <h1>Famous Flinns</h1>
      <p className="deck">
        Titles are taken from the family file. A monarch, prince, noble, saint or knight is listed only when the file itself records that title.
        Well-known names are included only when the name and the dates agree. Nothing here is an independent proof of fame.
      </p>
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          void runSearch();
        }}
      >
        <input
          className="search"
          value={q}
          placeholder="Search a name, place or year"
          aria-label="Search a name, place or year"
          onChange={(event) => setQ(event.target.value)}
        />
        <button className="btn" type="submit">Search</button>
      </form>
      {searching && <Loading label="Searching…" />}
      {peopleHits && (
        <section style={{ marginTop: 14 }}>
          <h2>People</h2>
          {peopleHits.length === 0 && <p className="note">No matching person under that spelling.</p>}
          <div className="stack">
            {peopleHits.map((row) => (
              <A key={row[0]} className="result" to={`/person/${row[0]}`} style={{ display: "block" }}>
                <strong>{row[1]}</strong>
                <div className="meta">{row[2] ? yearLabel(row[2]) : "Living relative, or year unknown"}{row[4] ? ` · ${row[4]}` : row[3] ? ` · ${row[3]}` : ""}</div>
              </A>
            ))}
          </div>
          {placeHits && placeHits.length > 0 && (
            <>
              <h2 style={{ marginTop: 18 }}>Places</h2>
              <div className="stack">
                {placeHits.map((place) => (
                  <article key={place.n} className="result">
                    <strong>{place.n}</strong>
                    <div className="meta">{place.b.toLocaleString("en-GB")} births</div>
                    <div className="chips">
                      {place.s.map((sample) => (
                        <A key={sample[0]} className="ancestor-chip" to={`/person/${sample[0]}`}>{sample[1]}{sample[2] ? `, ${yearLabel(sample[2])}` : ""}</A>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      <div className="row" style={{ margin: "16px 0" }}>
        {TIERS.map(([id, label]) => (
          <button key={id} type="button" className={tiers.has(id) ? "chip on" : "chip"} onClick={() => toggle(id)}>
            {label} {counts[id] ? `(${counts[id].toLocaleString("en-GB")})` : ""}
          </button>
        ))}
      </div>
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      <div className="stack">
        {filtered.slice(0, shown).map((row) => (
          <article key={row.i} className="famous-card">
            <Kicker>{row.k ? "Name and dates match a known figure" : row.tier}</Kicker>
            <h2><A to={`/person/${row.i}`}>{row.n}</A></h2>
            <p className="meta">
              {row.y ? yearLabel(row.y) : "Year unknown"}
              {row.d ? `–${yearLabel(row.d)}` : ""}
              {row.p ? ` · ${row.p}` : row.c ? ` · ${row.c}` : ""}
            </p>
            <p><strong>{cap(row.r || "Relationship not recorded")}</strong></p>
            <p className="note">{row.e}</p>
          </article>
        ))}
      </div>
      {shown < filtered.length && (
        <button className="btn secondary" style={{ marginTop: 12 }} type="button" onClick={() => setShown((n) => n + 40)}>
          Show more ({filtered.length - shown} left)
        </button>
      )}
    </main>
  );
}
