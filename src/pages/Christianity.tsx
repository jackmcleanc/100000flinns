import { useEffect, useMemo, useState } from "react";
import { Kicker, Loading, PersonName, useLoad } from "../ui";
import { cap, loadPerson, type PersonRec, span } from "../lib";

type WikiRow = { u: string; s: string };
type PlaceHit = { n: string; c: string; b: number; s: [number, string, number][] };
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

type FaithPerson = {
  id: number;
  name: string;
  years: string;
  place: string;
  relation: string;
  direct: boolean;
  bio: string;
  wikiUrl?: string;
  tag: string;
  section: "lds" | "christian";
};

const WIKI_LDS_RE =
  /\b(latter[- ]day|mormon|lds\b|church of jesus christ|joseph smith|brigham young|nauvoo|kirtland|book of mormon|quorum of the twelve|first presidency|deseret|utah territory|salt lake|pioneer company|relief society|reorganized church|community of christ)\b/i;

const PLACE_LDS_RE =
  /\b(utah|salt lake|nauvoo|kirtland|provo|ogden|logan, utah|st\.?\s*george, utah|manti|lehi, utah|bountiful|winter quarters|far west, missouri|deseret)\b/i;

const WIKI_CHRISTIAN_RE =
  /\b(saint|pope|cardinal|archbishop|bishop|abbot|abbess|theologian|reformer|martyr|canonized|canonised|clergyman|cleric|priest|minister|pastor|preacher|missionary|evangelist|monk|nun|friar|prior|prioress|dean of|vicar|rector|church of england|catholic church|protestant|puritan|quaker|methodist|presbyterian|baptist|anglican|lutheran|calvinist|crusade|crusader|knights templar|hospitaller)\b/i;

export default function Christianity() {
  const { data: wiki, error: wikiErr } = useLoad<Record<string, WikiRow>>("/data/wiki.json");
  const { data: places, error: placesErr } = useLoad<PlaceHit[]>("/data/places.json");
  const { data: famous, error: famousErr } = useLoad<FamousRow[]>("/data/famous.json");
  const [people, setPeople] = useState<FaithPerson[] | null>(null);
  const [tab, setTab] = useState<"lds" | "christian">("lds");
  const [directOnly, setDirectOnly] = useState(false);
  const [shown, setShown] = useState(40);

  useEffect(() => {
    if (!wiki || !places || !famous) return;
    let live = true;

    const ldsMap = new Map<number, { wiki?: WikiRow; placeLabel?: string }>();
    const chrMap = new Map<number, { wiki?: WikiRow; famousRow?: FamousRow }>();

    for (const [idStr, row] of Object.entries(wiki)) {
      const id = Number(idStr);
      if (!row?.s) continue;
      if (WIKI_LDS_RE.test(row.s)) {
        ldsMap.set(id, { wiki: row });
      } else if (WIKI_CHRISTIAN_RE.test(row.s)) {
        chrMap.set(id, { wiki: row });
      }
    }

    for (const place of places) {
      if (!PLACE_LDS_RE.test(place.n)) continue;
      for (const sample of place.s) {
        const id = sample[0];
        const existing = ldsMap.get(id);
        if (existing) {
          if (!existing.placeLabel) existing.placeLabel = place.n;
        } else {
          ldsMap.set(id, { placeLabel: place.n });
        }
      }
    }

    for (const row of famous) {
      if (ldsMap.has(row.i)) continue;
      if (row.tier === "saint" || WIKI_CHRISTIAN_RE.test(`${row.t} ${row.n}`)) {
        const existing = chrMap.get(row.i);
        if (existing) existing.famousRow = row;
        else chrMap.set(row.i, { wiki: wiki[String(row.i)], famousRow: row });
      }
    }

    const ldsIds = [...ldsMap.keys()];
    const chrIds = [...chrMap.keys()].slice(0, 200);
    const allIds = [...new Set([...ldsIds, ...chrIds])];

    Promise.all(allIds.map((id) => loadPerson(id).catch(() => null))).then((recs) => {
      if (!live) return;
      const recMap = new Map<number, PersonRec>();
      for (let idx = 0; idx < allIds.length; idx++) {
        const rec = recs[idx];
        if (rec && !rec.lv) recMap.set(allIds[idx], rec);
      }

      const out: FaithPerson[] = [];

      for (const id of ldsIds) {
        const rec = recMap.get(id);
        if (!rec) continue;
        const meta = ldsMap.get(id)!;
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
          section: "lds",
        });
      }

      for (const id of chrIds) {
        const rec = recMap.get(id);
        if (!rec) continue;
        const meta = chrMap.get(id)!;
        const years = span(rec.b, rec.d);
        const place = [rec.bp, rec.dp && rec.dp !== rec.bp ? `died ${rec.dp}` : ""].filter(Boolean).join(" · ") || meta.famousRow?.p || "";
        const bio = meta.wiki?.s
          ? meta.wiki.s
          : meta.famousRow?.t
            ? `Recorded as ${meta.famousRow.t}.`
            : "Notable Christian figure in the family archive.";
        out.push({
          id,
          name: rec.n,
          years,
          place,
          relation: rec.r || meta.famousRow?.r || "",
          direct: Boolean(rec.anc),
          bio,
          wikiUrl: meta.wiki?.u,
          tag: meta.famousRow?.tier === "saint" ? "Saint" : "Christian figure",
          section: "christian",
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
  }, [wiki, places, famous]);

  const ldsList = useMemo(() => (people || []).filter((p) => p.section === "lds"), [people]);
  const chrList = useMemo(() => (people || []).filter((p) => p.section === "christian"), [people]);

  const activeList = useMemo(() => {
    const base = tab === "lds" ? ldsList : chrList;
    return directOnly ? base.filter((p) => p.direct) : base;
  }, [tab, ldsList, chrList, directOnly]);

  const error = wikiErr || placesErr || famousErr;

  return (
    <main className="page">
      <Kicker>Faith &amp; heritage</Kicker>
      <h1>Christianity</h1>
      <p className="deck">
        Ancestors and relatives connected to Christian history—split between Latter-day Saint (LDS) pioneers and figures, and saints, bishops, cardinals, reformers, and clergy across the wider Christian tradition.
      </p>
      {error && <p className="empty">{error}</p>}
      {!people && !error && <Loading label="Gathering Christian heritage…" />}
      {people && (
        <>
          <div className="row" style={{ margin: "16px 0 8px" }}>
            <button type="button" className={tab === "lds" ? "chip on" : "chip"} onClick={() => { setTab("lds"); setShown(40); }}>
              Latter-day Saints (LDS) ({ldsList.length.toLocaleString("en-GB")})
            </button>
            <button type="button" className={tab === "christian" ? "chip on" : "chip"} onClick={() => { setTab("christian"); setShown(40); }}>
              Important Christians ({chrList.length.toLocaleString("en-GB")})
            </button>
            <button type="button" className={directOnly ? "chip on" : "chip"} onClick={() => { setDirectOnly((v) => !v); setShown(40); }}>
              Direct ancestors only
            </button>
          </div>
          {activeList.length === 0 && <p className="note">No matching people in this section.</p>}
          <div className="stack">
            {activeList.slice(0, shown).map((person) => (
              <article key={`${person.section}-${person.id}`} className="famous-card">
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
          {shown < activeList.length && (
            <button className="btn secondary" style={{ marginTop: 12 }} type="button" onClick={() => setShown((n) => n + 40)}>
              Show more ({activeList.length - shown} left)
            </button>
          )}
        </>
      )}
    </main>
  );
}
