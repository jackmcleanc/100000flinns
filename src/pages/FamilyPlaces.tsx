import { useMemo, useState } from "react";
import { A, Kicker, Loading, PersonName, useLoad } from "../ui";
import { span, yearLabel } from "../lib";

type Ev = { k: string; p: string; y: number | null };
type FP = { i: number; n: string; r: string; b?: number; d?: number; lv?: number; sn?: string; ev: Ev[] };
type Group = {
  count: number; events: number; from: number | null; to: number | null;
  surnames: [string, number][]; people: FP[]; strings: [string, number][];
};
type Spot = { name: string; strings: string[]; kinds: string[]; group: string; people: { i: number; n: string }[] };
type Place = {
  key: string; name: string; exactLabel: string; nearbyLabel: string; note: string;
  groups: { exact: Group; nearby: Group }; spots: Spot[];
};

function relation(r: string): string {
  if (!r || r === "self") return r === "self" ? "Helen herself" : "";
  if (r.includes("Helen")) return r;
  return r + " of Helen";
}

function GroupBlock({ title, subtitle, g }: { title: string; subtitle: string; g: Group }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [shown, setShown] = useState(25);
  const kinds = useMemo(() => Array.from(new Set(g.people.flatMap((p) => p.ev.map((e) => e.k)))).sort(), [g]);
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return g.people.filter((p) =>
      (kind === "all" || p.ev.some((e) => e.k === kind)) &&
      (!query || (p.n + " " + p.r + " " + (p.sn || "") + " " + p.ev.map((e) => e.k + " " + e.p).join(" ")).toLowerCase().includes(query)));
  }, [g, q, kind]);
  return (
    <section className={"card fp-group " + (title.startsWith("Exact") ? "fp-exact" : "fp-nearby")}>
      <Kicker>{title}</Kicker>
      <div className="fp-num">{g.count.toLocaleString("en-GB")}</div>
      <p className="meta">
        {g.count === 1 ? "person" : "people"}
        {g.from != null ? " · events " + yearLabel(g.from) + " to " + yearLabel(g.to!) : ""}
        {g.events ? " · " + g.events + (g.events === 1 ? " matching record" : " matching records") : ""}
      </p>
      <p className="note">{subtitle}</p>
      {g.surnames.length > 0 && <p><strong>Top surnames:</strong> {g.surnames.map(([n, v]) => n + " (" + v + ")").join(", ")}</p>}
      {g.count === 0 && <p className="note">No matches in any place field.</p>}
      {g.count > 0 && (
        <>
          <div className="fp-controls">
            <input value={q} onChange={(e) => { setQ(e.target.value); setShown(25); }} placeholder="Filter by name, relationship or place" aria-label="Filter people" />
            <select value={kind} onChange={(e) => { setKind(e.target.value); setShown(25); }} aria-label="Event type">
              <option value="all">All events</option>
              {kinds.map((k) => <option key={k} value={k}>{k.charAt(0).toUpperCase() + k.slice(1)}</option>)}
            </select>
          </div>
          {rows.length === 0 && <p className="note">No one matches that filter.</p>}
          <ul className="fp-list">
            {rows.slice(0, shown).map((p) => (
              <li key={p.i}>
                <strong><PersonName id={p.i} name={p.n} /></strong>{" "}
                <span className="meta">{!p.lv ? span(p.b, p.d) : ""}{p.r ? (p.lv ? "" : " · ") + relation(p.r) : ""}</span>
                <div className="meta fp-ev">
                  {p.ev.map((e, idx) => (
                    <span key={idx}><em>{e.k}{e.y != null ? " " + yearLabel(e.y) : ""}:</em> {e.p}</span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {shown < rows.length && <button type="button" className="btn secondary" onClick={() => setShown(shown + 50)}>Show more ({(rows.length - shown).toLocaleString("en-GB")} left)</button>}
          {g.strings.length > 0 && (
            <details className="fp-strings">
              <summary>Place strings matched ({g.strings.length})</summary>
              <ul>{g.strings.map(([s, c]) => <li key={s}>{s} <span className="meta">({c})</span></li>)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

function Spots({ place }: { place: Place }) {
  return (
    <section className="card fp-spots">
      <Kicker>Notable spots &amp; graves</Kicker>
      <h3>Places within about 10–15 miles that these relatives are tied to</h3>
      {place.spots.length === 0 ? (
        <p className="note">
          None of the matched records name a specific cemetery, church, castle, abbey or manor here,
          and none of these relatives has a Wikipedia summary to draw on.
        </p>
      ) : (
        <ul className="fp-spot-list">
          {place.spots.map((s) => (
            <li key={s.name}>
              <strong>{s.name}</strong>
              <span className="meta"> · {s.kinds.join(", ")} · {s.group === "exact" ? "in " + place.name.split(" (")[0] : "nearby"}</span>
              <div className="fp-spot-people">
                {s.people.map((p) => <A key={p.i} to={"/person/" + p.i} className="ancestor-chip">{p.n}</A>)}
              </div>
              <div className="meta">Recorded as: {s.strings.join(" · ")}</div>
            </li>
          ))}
        </ul>
      )}
      <p className="note fp-spot-foot">Only spots named in these relatives' own records are listed.</p>
    </section>
  );
}

export default function FamilyPlaces() {
  const { data, error } = useLoad<{ places: Place[] }>("/data/places-family.json");
  const [active, setActive] = useState<string>(() => window.location.hash.slice(1) || "west-bridgford");
  const place = data?.places.find((p) => p.key === active) || data?.places[0];
  return (
    <main className="page">
      <Kicker>Places that matter</Kicker>
      <h1>Family Places</h1>
      <p className="deck">
        Two places on Helen's side of the family. Every place in the records was searched: births,
        christenings, marriages, deaths and burials. Exact matches are kept apart from nearby places
        within about 10–15 miles.
      </p>
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="fp-summary">
            {data.places.map((p) => (
              <button key={p.key} type="button" className={"card fp-tile" + (place?.key === p.key ? " on" : "")} onClick={() => { setActive(p.key); window.history.replaceState({}, "", "/places#" + p.key); }}>
                <strong>{p.name}</strong>
                <span><b>{p.groups.exact.count}</b> exact · <b>{p.groups.nearby.count}</b> nearby</span>
              </button>
            ))}
          </div>
          {place && (
            <div style={{ marginTop: 18 }}>
              <h2>{place.name}</h2>
              {place.note && <p className="note">{place.note}</p>}
              {place.groups.exact.count === 0 && (
                <p className="card fp-none">
                  No records name {place.name.split(" (")[0]} exactly in any birth, christening, marriage, death or burial field.
                  {place.groups.nearby.count === 0 ? " No records fall within about 10–15 miles either." : " Nearby places within about 10–15 miles are below."}
                </p>
              )}
              <div className="stack">
                <Spots place={place} />
                <GroupBlock title="Exact place" subtitle={place.exactLabel} g={place.groups.exact} />
                <GroupBlock title="Nearby (within ~10–15 miles)" subtitle={place.nearbyLabel} g={place.groups.nearby} />
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
