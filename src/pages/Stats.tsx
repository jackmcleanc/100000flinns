import { useState } from "react";
import { A, Bars, Kicker, Loading, PersonName, useLoad } from "../ui";
import { cap, centuryLabel, yearLabel } from "../lib";
import origins from "../surname-origins.json";

type Oldest = { i: number; n: string; b: number; d: number; age: number; bd?: string; dd?: string; p: string; r: string };
type Early = { i: number; n: string; y: number; p: string; r: string };
type Stats = {
  totals: Record<string, number>;
  topNames: [string, number][];
  namesByCentury: Record<string, [string, number][]>;
  topSurnames: [string, number][];
  lifespan: { c: number; n: number; median: number; mean?: number; p25: number; p75: number; under20?: number; ancN?: number; ancMedian?: number | null; ancUnder20?: number | null }[];
  familySize: { hist: { size: number; n: number }[]; avgAll: number; avgWithChildren: number };
  oldest: Oldest[];
  marriage: {
    men: { a: string; n: number }[];
    women: { a: string; n: number }[];
    medianMen: number | null;
    medianWomen: number | null;
    nMen: number;
    nWomen: number;
  };
  months: number[];
  countries: [string, number][];
  facts?: {
    children: { c: number; n: number; mean: number; median: number }[];
    moved: {
      both: number; moved: number; share: number;
      pairs: { from: string; to: string; n: number }[];
      byCentury: { c: number; both: number; moved: number }[];
    };
    longestAncestor: { i: number; n: string; age: number; bd: string; dd: string; r: string } | null;
    biggestFamily: { kids: number; father: string; mother: string; fi: number | null; mi: number | null };
    youngestParent: { age: number; i: number; n: string; child: string; ci: number; r: string } | null;
    commonMonth: { name: string; n: number };
    namesByEra: { c: number; name: string; n: number }[];
    furthest: { i: number; n: string; km: number; from: string; to: string; r: string } | null;
    mostMarried: { i: number; n: string; nSpouses: number; r: string } | null;
  };
  earliest: Early[];
  yearMin: number | null;
  yearMax: number | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function surnameColor(index: number, count: number) {
  const stops: [number, number, number][] = [[84, 30, 28], [124, 47, 42], [166, 124, 61], [47, 74, 60]];
  const t = count <= 1 ? 0 : index / (count - 1);
  const scaled = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(scaled));
  const u = scaled - i;
  const rgb = stops[i].map((channel, k) => Math.round(channel + (stops[i + 1][k] - channel) * u));
  return `rgb(${rgb.join(", ")})`;
}

export default function Stats() {
  const { data, error } = useLoad<Stats>("/data/stats.json");
  const [pickedSurname, setPickedSurname] = useState<string | null>(null);
  if (error) return <main className="page"><p className="empty">{error}</p></main>;
  if (!data) return <main className="page"><Loading /></main>;
  const life = data.lifespan.filter((row) => row.c >= 200 && row.c <= 1900 && (row.n >= 200 || row.c === 1900));
  const originText = (name: string) => {
    const key = Object.keys(origins).find((item) => item.toLowerCase() === name.toLowerCase());
    return key ? (origins as Record<string, string>)[key] : "The origin of this surname is not recorded here.";
  };

  return (
    <main className="page">
      <Kicker>Patterns</Kicker>
      <h1>The numbers</h1>
      <p className="deck">
        From {data.yearMin != null ? yearLabel(data.yearMin) : "the earliest dated record"} to {yearLabel(data.yearMax)}.
      </p>
      <section className="grid-3">
        <div className="stat"><b>{data.totals.people.toLocaleString("en-GB")}</b><span>people in the file</span></div>
        <div className="stat"><b>{data.totals.families.toLocaleString("en-GB")}</b><span>families</span></div>
        <div className="stat"><b>{data.totals.marriages.toLocaleString("en-GB")}</b><span>dated marriages</span></div>
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Lifespan by century of birth</h2>
        <p className="note">Median age at death for everyone with both a birth year and a death year, and for direct ancestors where that group has at least 15 people. The 1900s bar is only people born that century who already have a death date. Anyone still living is left out. In this file those deaths are mostly people born before 1930, so the bar is a small, old sample, not a young one.</p>
        <LifespanChart rows={life} />
        <p className="note">
          These ages sit well above the life expectancy often quoted for the past, about 30 to 40. Infant and child deaths were rarely written down. A direct ancestor had to live long enough to have a child. The file leans toward nobility and gentry, who have fuller records and often better food. Only people with both a birth year and a death year are counted. Ages under 1 or over 110 are left out, not rounded to a limit. Before 1500 about 2% of these recorded deaths are under 20, and almost none of the direct ancestors are. In the 1600s and 1700s that share rises to about 14–16%.
        </p>
      </section>

      <div className="grid-2" style={{ marginTop: 12 }}>
        <section className="card">
          <h2>Given names</h2>
          <Bars rows={data.topNames.slice(0, 12).map(([label, value]) => ({ label, value }))} />
        </section>
        <section className="card">
          <h2>Surnames</h2>
          <p className="note">Tap a name for its origin.</p>
          {data.topSurnames.slice(0, 12).map(([label, value], index, list) => {
            const max = Math.max(...list.map((row) => row[1]));
            return (
              <button key={label} type="button" className="bar-row surname-btn" onClick={() => setPickedSurname(label)}>
                <span className="bar-label">{label}</span>
                <span className="bar-track">
                  <span style={{ width: `${(100 * value) / max}%`, background: surnameColor(index, list.length) }} />
                </span>
                <b>{value.toLocaleString("en-GB")}</b>
              </button>
            );
          })}
        </section>
      </div>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Names in a century</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Century</th><th>Most common given names</th></tr></thead>
            <tbody>
              {Object.keys(data.namesByCentury).map(Number).sort((a, b) => a - b).filter((c) => c >= 800 && c <= 1900).map((c) => (
                <tr key={c}>
                  <td>{centuryLabel(c)}</td>
                  <td>{data.namesByCentury[String(c)].map(([n, k]) => `${n} (${k})`).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Birth month</h2>
        <p className="note">Only births with a recorded month are counted. A year on its own is left out, and it is not read as 1 January. January is still the fullest month, about 14% of these births, against about 6% to 9% in the other months.</p>
        <Bars rows={data.months.map((value, i) => ({ label: MONTHS[i], value }))} />
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Age at marriage</h2>
        <p className="note">
          Median {data.marriage.medianMen ?? "—"} for men ({data.marriage.nMen.toLocaleString("en-GB")}) and {data.marriage.medianWomen ?? "—"} for women ({data.marriage.nWomen.toLocaleString("en-GB")}).
          Ages outside 14 to 70 are left out.
        </p>
        <Bars rows={data.marriage.women.map((row, i) => ({ label: row.a, value: row.n + (data.marriage.men[i]?.n || 0) }))} />
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Children in a family</h2>
        <p className="note">Average {data.familySize.avgAll} children in every family, and {data.familySize.avgWithChildren} where at least one child is recorded. “12” means 12 or more.</p>
        <Bars rows={data.familySize.hist.map((row) => ({ label: String(row.size), value: row.n }))} />
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Birth countries of everyone in the tree</h2>
        <Bars rows={data.countries.slice(0, 12).map(([label, value]) => ({ label, value }))} />
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Oldest people</h2>
        <p className="note">Ages between 70 and 110, from dates the file does not mark as approximate.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Person</th><th>Age</th><th>Years</th><th>Relation</th></tr></thead>
            <tbody>
              {data.oldest.map((row) => (
                <tr key={row.i}>
                  <td><PersonName id={row.i} name={row.n} /><div className="meta">{row.p}</div></td>
                  <td>{row.age}</td>
                  <td>{row.bd && row.dd ? `${row.bd} – ${row.dd}` : `${row.b}–${row.d}`}</td>
                  <td>{cap(row.r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Earliest records</h2>
        <ul>
          {data.earliest.map((row) => (
            <li key={row.i}>
              <PersonName id={row.i} name={row.n} /> — {yearLabel(row.y)}{row.p ? `, ${row.p}` : ""}. {cap(row.r)}.
            </li>
          ))}
        </ul>
      </section>

      {data.facts && <Facts facts={data.facts} />}
      {pickedSurname && (
        <div className="sheet-backdrop" onClick={() => setPickedSurname(null)}>
          <aside className="origin-pop" role="dialog" aria-label={pickedSurname} onClick={(event) => event.stopPropagation()}>
            <h2>{pickedSurname}</h2>
            <p>{originText(pickedSurname)}</p>
            <button className="btn" type="button" onClick={() => setPickedSurname(null)}>Close</button>
          </aside>
        </div>
      )}
    </main>
  );
}

function LifespanChart({ rows }: { rows: { c: number; n: number; median: number; ancMedian?: number | null }[] }) {
  const w = 640;
  const h = 240;
  const left = 36;
  const bottom = 72;
  const top = 16;
  const maxY = 100;
  const x = (i: number) => left + (i * (w - left - 8)) / Math.max(1, rows.length - 1);
  const y = (v: number) => top + (1 - v / maxY) * (h - bottom - top);
  const line = rows.map((row, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(row.median)}`).join(" ");
  const anc = rows.map((row, i) => row.ancMedian == null ? null : `${x(i)},${y(row.ancMedian)}`);
  let ancPath = "";
  anc.forEach((point, i) => {
    if (!point) return;
    const prev = i > 0 && anc[i - 1];
    ancPath += `${prev ? "L" : "M"} ${point} `;
  });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="Median lifespan by century">
      {[0, 25, 50, 75, 100].map((tick) => (
        <g key={tick}>
          <line x1={left} x2={w - 8} y1={y(tick)} y2={y(tick)} stroke="rgba(36,25,16,0.12)" />
          <text x={4} y={y(tick) + 4} fontSize="11" fill="#5c4b3c">{tick}</text>
        </g>
      ))}
      <path d={line} fill="none" stroke="#7c2f2a" strokeWidth="2.5" />
      <path d={ancPath} fill="none" stroke="#2f4a3c" strokeWidth="2" />
      {rows.map((row, i) => (
        <g key={row.c}>
          <circle cx={x(i)} cy={y(row.median)} r="3.5" fill="#7c2f2a" />
          {row.ancMedian != null && <circle cx={x(i)} cy={y(row.ancMedian)} r="3" fill="#2f4a3c" />}
          <text x={x(i)} y={h - 46} textAnchor="end" fontSize="11" fill="#241910" transform={`rotate(-45 ${x(i)} ${h - 46})`}>{centuryLabel(row.c)}</text>
        </g>
      ))}
      <text x={left} y={h - 6} fontSize="11" fill="#7c2f2a">Everyone</text>
      <text x={left + 78} y={h - 6} fontSize="11" fill="#2f4a3c">Direct ancestors</text>
    </svg>
  );
}

function Facts({ facts }: { facts: NonNullable<Stats["facts"]> }) {
  const kids = facts.children.filter((row) => row.c >= 800 && row.c <= 1900);
  const w = 640;
  const h = 200;
  const left = 28;
  const bottom = 46;
  const maxY = Math.max(4, ...kids.map((row) => row.mean));
  const x = (i: number) => left + (i * (w - left - 8)) / Math.max(1, kids.length - 1);
  const y = (v: number) => 12 + (1 - v / maxY) * (h - bottom - 12);
  const path = (key: "mean" | "median") => kids.map((row, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(row[key])}`).join(" ");
  return (
    <>
      <section className="card" style={{ marginTop: 12 }}>
        <h2>Children in a family, over time</h2>
        <p className="note">Mean and median number of recorded children. A family is dated by the marriage year, or by the first child’s birth if there is no marriage year. Early centuries are likely under-recorded, and families with no dated children are missing, so the early averages sit high.</p>
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="Children per family by century">
          <path d={path("mean")} fill="none" stroke="#7c2f2a" strokeWidth="2.5" />
          <path d={path("median")} fill="none" stroke="#2f6b4f" strokeWidth="2.5" />
          {kids.map((row, i) => (
            <text key={row.c} x={x(i)} y={h - 16} textAnchor="middle" fontSize="11" fill="#241910">{centuryLabel(row.c)}</text>
          ))}
        </svg>
        <div className="legend">
          <span><i style={{ background: "#7c2f2a" }} />Mean</span>
          <span><i style={{ background: "#2f6b4f" }} />Median</span>
        </div>
      </section>
      <section className="card" style={{ marginTop: 12 }}>
        <h2>Moved country</h2>
        <p>
          <strong>{facts.moved.moved.toLocaleString("en-GB")}</strong> people were born in one country and died in another,
          out of <strong>{facts.moved.both.toLocaleString("en-GB")}</strong> with both a birthplace and a death or burial place
          ({facts.moved.share}%). England, Scotland, Wales and Northern Ireland are not counted as a move to or from the label “United Kingdom”.
        </p>
        <ul>
          {facts.moved.pairs.slice(0, 6).map((pair) => (
            <li key={`${pair.from}-${pair.to}`}>{pair.from} → {pair.to}: {pair.n.toLocaleString("en-GB")}</li>
          ))}
        </ul>
      </section>
      <section className="card" style={{ marginTop: 12 }}>
        <h2>From the records</h2>
        <ul className="facts">
          {facts.longestAncestor && <li>Longest-lived direct ancestor with exact dates: <PersonName id={facts.longestAncestor.i} name={facts.longestAncestor.n} />, {facts.longestAncestor.age} ({facts.longestAncestor.bd} – {facts.longestAncestor.dd}). {cap(facts.longestAncestor.r)}.</li>}
          <li>Largest recorded family: {facts.biggestFamily.kids} children{facts.biggestFamily.father || facts.biggestFamily.mother ? `, ${[facts.biggestFamily.father, facts.biggestFamily.mother].filter(Boolean).join(" and ")}` : ""}.</li>
          {facts.youngestParent && <li>Youngest parent in the dated records: <PersonName id={facts.youngestParent.i} name={facts.youngestParent.n} />, about {facts.youngestParent.age} at the birth of <PersonName id={facts.youngestParent.ci} name={facts.youngestParent.child} />.</li>}
          <li>Most common birth month, where a month is recorded: {facts.commonMonth.name} ({facts.commonMonth.n.toLocaleString("en-GB")}).</li>
          {facts.namesByEra.map((era) => <li key={era.c}>Most common given name in the {centuryLabel(era.c)}: {era.name} ({era.n.toLocaleString("en-GB")}).</li>)}
          {facts.furthest && <li>Furthest plotted journey from birthplace to death place: <PersonName id={facts.furthest.i} name={facts.furthest.n} />, about {facts.furthest.km.toLocaleString("en-GB")} km, {facts.furthest.from} to {facts.furthest.to}.</li>}
          {facts.mostMarried && <li>Most marriages recorded: <PersonName id={facts.mostMarried.i} name={facts.mostMarried.n} />, {facts.mostMarried.nSpouses} spouses.</li>}
        </ul>
      </section>
    </>
  );
}
