import { useEffect, useState } from "react";
import { Kicker, Loading, PersonName, useLoad } from "../ui";
import { cap, loadPerson, type PersonRec, span } from "../lib";

type WikiRow = { u: string; s: string };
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
};

const WIKI_CHRISTIAN_RE =
  /\b(saint|pope|cardinal|archbishop|bishop|abbot|abbess|theologian|reformer|martyr|canonized|canonised|clergyman|cleric|priest|minister|pastor|preacher|missionary|evangelist|monk|nun|friar|prior|prioress|dean of|vicar|rector|church of england|catholic church|protestant|puritan|quaker|methodist|presbyterian|baptist|anglican|lutheran|calvinist|crusade|crusader|knights templar|hospitaller)\b/i;

export default function Christianity() {
  const { data: wiki, error: wikiErr } = useLoad<Record<string, WikiRow>>("/data/wiki.json");
  const { data: famous, error: famousErr } = useLoad<FamousRow[]>("/data/famous.json");
  const [people, setPeople] = useState<FaithPerson[] | null>(null);
  const [shown, setShown] = useState(40);

  useEffect(() => {
    if (!wiki || !famous) return;
    let live = true;

    const chrMap = new Map<number, { wiki?: WikiRow; famousRow?: FamousRow }>();

    for (const [idStr, row] of Object.entries(wiki)) {
      const id = Number(idStr);
      if (!row?.s) continue;
      if (WIKI_CHRISTIAN_RE.test(row.s)) {
        chrMap.set(id, { wiki: row });
      }
    }

    for (const row of famous) {
      if (row.tier === "saint" || WIKI_CHRISTIAN_RE.test(`${row.t} ${row.n}`)) {
        const existing = chrMap.get(row.i);
        if (existing) existing.famousRow = row;
        else chrMap.set(row.i, { wiki: wiki[String(row.i)], famousRow: row });
      }
    }

    const chrIds = [...chrMap.keys()].slice(0, 200);

    Promise.all(chrIds.map((id) => loadPerson(id).catch(() => null))).then((recs) => {
      if (!live) return;
      const out: FaithPerson[] = [];

      for (let idx = 0; idx < chrIds.length; idx++) {
        const id = chrIds[idx];
        const rec = recs[idx] as PersonRec | null;
        if (!rec || rec.lv) continue;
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
  }, [wiki, famous]);

  const error = wikiErr || famousErr;

  return (
    <main className="page">
      <Kicker>Faith &amp; heritage</Kicker>
      <h1>Christianity</h1>
      <p className="deck">
        Saints, bishops, cardinals, reformers, and clergy in the family tree across Christian history.
      </p>
      {error && <p className="empty">{error}</p>}
      {!people && !error && <Loading label="Gathering Christian heritage…" />}
      {people && (
        <>
          {people.length === 0 && <p className="note">No matching people found.</p>}
          <div className="stack">
            {people.slice(0, shown).map((person) => (
              <article key={person.id} className="famous-card">
                <Kicker>{person.tag}</Kicker>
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
          {shown < people.length && (
            <button className="btn secondary" style={{ marginTop: 12 }} type="button" onClick={() => setShown((n) => n + 40)}>
              Show more ({people.length - shown} left)
            </button>
          )}
        </>
      )}
    </main>
  );
}
