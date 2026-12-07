import { A, Bars, Kicker, Loading, useLoad } from "../ui";
import { cap, centuryLabel, yearLabel } from "../lib";

type Oldest = { i: number; n: string; b: number; d: number; age: number; p: string; r: string };
type Early = { i: number; n: string; y: number; p: string; r: string };
type Stats = {
  totals: Record<string, number>;
  topNames: [string, number][];
  namesByCentury: Record<string, [string, number][]>;
  topSurnames: [string, number][];
  lifespan: { c: number; n: number; median: number; p25: number; p75: number }[];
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
  occupations: unknown[];
  occupationNote: string;
  countries: [string, number][];
  earliest: Early[];
  yearMin: number | null;
  yearMax: number | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function Stats() {
  const { data, error } = useLoad<Stats>("/data/stats.json");
  if (error) return <main className="page"><p className="empty">{error}</p></main>;
  if (!data) return <main className="page"><Loading /></main>;
  const life = data.lifespan.filter((row) => row.c >= 800 && row.c <= 1900);
  const maxMed = Math.max(1, ...life.map((row) => row.p75 || row.median));

  return (
    <main className="page">
      <Kicker>Patterns</Kicker>
      <h1>The numbers</h1>
      <p className="deck">
        From {data.yearMin != null ? yearLabel(data.yearMin) : "the earliest dated record"} to {yearLabel(data.yearMax)}.
        Living relatives are counted in the total, and left out of the date charts.
      </p>
      <section className="grid-3">
        <div className="stat"><b>{data.totals.people.toLocaleString("en-GB")}</b><span>people, including living relatives</span></div>
        <div className="stat"><b>{data.totals.families.toLocaleString("en-GB")}</b><span>families</span></div>
        <div className="stat"><b>{data.totals.marriages.toLocaleString("en-GB")}</b><span>dated marriages of people who have died</span></div>
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Lifespan by century of birth</h2>
        <p className="note">Median age, with the middle half of ages shaded. Only ages from 1 to 105, so a bad date does not stretch the chart.</p>
        <svg viewBox={`0 0 ${life.length * 36} 180`} width="100%" role="img" aria-label="Median lifespan by century">
          {life.map((row, i) => {
            const x = i * 36 + 8;
            const y = (v: number) => 150 - (v / maxMed) * 130;
            return (
              <g key={row.c}>
                <rect x={x} y={y(row.p75)} width="16" height={Math.max(2, y(row.p25) - y(row.p75))} fill="#e7d3ae" />
                <circle cx={x + 8} cy={y(row.median)} r="4" fill="#7c2f2a" />
                <text x={x + 8} y="172" textAnchor="middle" fontSize="9" fill="#5c4b3c">{String(row.c).slice(2)}</text>
              </g>
            );
          })}
        </svg>
      </section>

      <div className="grid-2" style={{ marginTop: 12 }}>
        <section className="card">
          <h2>Given names</h2>
          <Bars rows={data.topNames.slice(0, 12).map(([label, value]) => ({ label, value }))} />
        </section>
        <section className="card">
          <h2>Surnames</h2>
          <Bars rows={data.topSurnames.slice(0, 12).map(([label, value]) => ({ label, value }))} />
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
        <p className="note">Only dates that name a month. Approximate years are left out.</p>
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
        <h2>Birthplaces by country</h2>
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
                  <td><A to={`/person/${row.i}`}>{row.n}</A><div className="meta">{row.p}</div></td>
                  <td>{row.age}</td>
                  <td>{row.b}–{row.d}</td>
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
              <A to={`/person/${row.i}`}>{row.n}</A> — {yearLabel(row.y)}{row.p ? `, ${row.p}` : ""}. {cap(row.r)}.
            </li>
          ))}
        </ul>
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Occupations</h2>
        <p>{data.occupationNote}</p>
      </section>
    </main>
  );
}
