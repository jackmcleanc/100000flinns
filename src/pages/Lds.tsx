import { useEffect, useMemo, useState } from "react";
import { Kicker, Loading, PersonName, useLoad } from "../ui";
import { cap, load, loadPerson, type PersonRec, span } from "../lib";

type WikiRow = { u: string; s: string };
type PlaceHit = { n: string; c: string; b: number; s: [number, string, number][] };
type LdsPerson = {
  id: number;
  name: string;
  years: string;
  place: string;
  relation: string;
  direct: boolean;
  bio: string;
  wikiUrl?: string;
  tag: string;
};

const WIKI_LDS_RE =
  /\b(latter[- ]day|mormon|lds\b|church of jesus christ|joseph smith|brigham young|nauvoo|kirtland|book of mormon|quorum of the twelve|first presidency|deseret|utah territory|salt lake|pioneer company|relief society|reorganized church|community of christ)\b/i;

const PLACE_LDS_RE =
  /\b(utah|salt lake|nauvoo|kirtland|provo|ogden|logan, utah|st\.?\s*george, utah|manti|lehi, utah|bountiful|winter quarters|far west, missouri|deseret)\b/i;

export default function Lds() {
  const { data: wiki, error: wikiErr } = useLoad<Record<string, WikiRow>>("/data/wiki.json");
  const { data: places, error: placesErr } = useLoad<PlaceHit[]>("/data/places.json");
  const [people, setPeople] = useState<LdsPerson[] | null>(null);
  const [filter, setFilter] = useState<"all" | "direct" | "bio">("all");
  const [shown, setShown] = useState(40);

  useEffect(() => {
    if (!wiki || !places) return;
    let live = true;

    const candidates = new Map<number, { wiki?: WikiRow; placeLabel?: string }>();

    for (const [idStr, row] of Object.entries(wiki)) {
      if (row?.s && WIKI_LDS_RE.test(row.s)) {
        candidates.set(Number(idStr), { wiki: row });
      }
    }

    for (const place of places) {
      if (!PLACE_LDS_RE.test(place.n)) continue;
      for (const sample of place.s) {
        const id = sample[0];
        const existing = candidates.get(id);
        if (existing) {
          if (!existing.placeLabel) existing.placeLabel = place.n;
        } else {
          candidates.set(id, { placeLabel: place.n });
        }
      }
    }

    const ids = [...candidates.keys()];
    Promise.all(ids.map((id) => loadPerson(id).catch(() => null))).then((recs) => {
      if (!live) return;
      const out: LdsPerson[] = [];
      for (let idx = 0; idx < ids.length; idx++) {
        const id = ids[idx];
        const rec: PersonRec | null = recs[idx];
        const meta = candidates.get(id)!;
        if (!rec || rec.lv) continue;
        const years = span(rec.b, rec.d);
        const place = [rec.bp, rec.dp && rec.dp !== rec.bp ? `died ${rec.dp}` : ""].filter(Boolean).join(" · ") || meta.placeLabel || "";
        const bio = meta.wiki?.s
          ? meta.wiki.s
          : `Connected to ${meta.placeLabel || rec.bp || rec.dp || "an early Latter-day Saint settlement"}${rec.t ? `. Recorded as ${rec.t}.` : "."}`;
        out.push({
          id,
          name: rec.n,
          years,
          place,
          relation: rec.r || "",
          direct: Boolean(rec.anc),
          bio,
          wikiUrl: meta.wiki?.u,
          tag: meta.wiki ? "LDS biography" : "LDS settlement",
        });
      }
      out.sort((a, b) => {
        if (Boolean(a.wikiUrl) !== Boolean(b.wikiUrl)) return a.wikiUrl ? -1 : 1;
        if (a.direct !== b.direct) return a.direct ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      setPeople(out);
    });

    return () => {
      live = false;
    };
  }, [wiki, places]);

  const filtered = useMemo(() => {
    if (!people) return [];
    if (filter === "direct") return people.filter((p) => p.direct);
    if (filter === "bio") return people.filter((p) => Boolean(p.wikiUrl));
    return people;
  }, [people, filter]);

  const error = wikiErr || placesErr;

  return (
    <main className="page">
      <Kicker>Faith &amp; heritage</Kicker>
      <h1>LDS</h1>
      <p className="deck">
        Relatives and ancestors in the archive with documented links to The Church of Jesus Christ of Latter-day Saints—through historical biographies or ties to early LDS settlements such as Nauvoo, Kirtland, and Utah.
      </p>
      {error && <p className="empty">{error}</p>}
      {!people && !error && <Loading label="Finding LDS-linked ancestors…" />}
      {people && (
        <>
          <div className="row" style={{ margin: "16px 0" }}>
            <button type="button" className={filter === "all" ? "chip on" : "chip"} onClick={() => { setFilter("all"); setShown(40); }}>
              All ({people.length.toLocaleString("en-GB")})
            </button>
            <button type="button" className={filter === "direct" ? "chip on" : "chip"} onClick={() => { setFilter("direct"); setShown(40); }}>
              Direct ancestors ({people.filter((p) => p.direct).length.toLocaleString("en-GB")})
            </button>
            <button type="button" className={filter === "bio" ? "chip on" : "chip"} onClick={() => { setFilter("bio"); setShown(40); }}>
              With biography ({people.filter((p) => p.wikiUrl).length.toLocaleString("en-GB")})
            </button>
          </div>
          {filtered.length === 0 && <p className="note">No matching people in this filter.</p>}
          <div className="stack">
            {filtered.slice(0, shown).map((person) => (
              <article key={person.id} className="famous-card">
                <Kicker>{person.direct ? `${person.tag} · Direct ancestor` : person.tag}</Kicker>
                <h2><PersonName id={person.id} name={person.name} /></h2>
                <p className="meta">
                  {person.years || "Dates unknown"}
                  {person.place ? ` · ${person.place}` : ""}
                </p>
                {person.relation && <p><strong>{cap(person.relation)}</strong></p>}
                <p className="note">
                  {person.bio}
                  {person.wikiUrl && (
                    <>
                      {" "}
                      <a href={person.wikiUrl} target="_blank" rel="noreferrer">Read more on Wikipedia</a>
                    </>
                  )}
                </p>
              </article>
            ))}
          </div>
          {shown < filtered.length && (
            <button className="btn secondary" style={{ marginTop: 12 }} type="button" onClick={() => setShown((n) => n + 40)}>
              Show more ({filtered.length - shown} left)
            </button>
          )}
        </>
      )}
    </main>
  );
}
