import { useMemo, useState } from "react";
import { A, Kicker, Loading, useLoad } from "../ui";
import { centuryLabel, countryColor, yearLabel } from "../lib";

type Detail = { n: string; c: number; cent: Record<string, number>; country: string; samples: [number, string, number][] };
type River = { centuries: number[]; series: { n: string; v: number[] }[] };
type Payload = { distinct: number; index: [string, number][]; details: Detail[]; river: River; nearRiver: River };

const PALETTE = ["#7c2f2a", "#2c4d73", "#3e7a42", "#a67c3d", "#6a3e6a", "#1f4e86", "#c4652e", "#2f4a3c", "#8d7b6a", "#541e1c"];

function RiverChart({ river }: { river: River }) {
  const width = 640;
  const height = 280;
  const pad = 28;
  const { paths, max } = useMemo(() => {
    const totals = river.centuries.map((_, i) => river.series.reduce((sum, s) => sum + (s.v[i] || 0), 0));
    const peak = Math.max(1, ...totals);
    const baseline = totals.map((t) => -t / 2);
    const cursor = baseline.slice();
    const built = river.series.map((series) => {
      const top = series.v.map((v, i) => cursor[i] + v);
      const x = (i: number) => pad + (i * (width - pad * 2)) / Math.max(1, river.centuries.length - 1);
      const y = (v: number) => height / 2 - (v / peak) * (height - 50);
      let d = `M ${x(0)} ${y(cursor[0])}`;
      for (let i = 1; i < river.centuries.length; i++) d += ` L ${x(i)} ${y(cursor[i])}`;
      for (let i = river.centuries.length - 1; i >= 0; i--) d += ` L ${x(i)} ${y(top[i])}`;
      d += " Z";
      for (let i = 0; i < cursor.length; i++) cursor[i] = top[i];
      return d;
    });
    return { paths: built, max: peak };
  }, [river]);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Surname river">
      {paths.map((d, i) => (
        <path key={river.series[i].n} d={d} fill={PALETTE[i % PALETTE.length]} opacity={river.series[i].n === "Other surnames" ? 0.35 : 0.9} />
      ))}
      {river.centuries.map((c, i) => (
        <text key={c} x={28 + (i * (width - 56)) / Math.max(1, river.centuries.length - 1)} y={height - 6} textAnchor="middle" fontSize="10" fill="#5c4b3c">
          {String(c).slice(2)}
        </text>
      ))}
      <text x="8" y="16" fontSize="10" fill="#5c4b3c">{max.toLocaleString("en-GB")}</text>
    </svg>
  );
}

export default function Surnames() {
  const { data, error } = useLoad<Payload>("/data/surnames.json");
  const [q, setQ] = useState("");
  const [near, setNear] = useState(false);
  const [pick, setPick] = useState("Flinn");
  const matches = useMemo(() => {
    if (!data) return [];
    const n = q.trim().toLowerCase();
    const rows = n ? data.index.filter((row) => row[0].toLowerCase().includes(n)) : data.index.slice(0, 30);
    return rows.slice(0, 40);
  }, [data, q]);
  const detail = data?.details.find((row) => row.n.toLowerCase() === pick.toLowerCase());

  return (
    <main className="page">
      <Kicker>Names</Kicker>
      <h1>Surnames</h1>
      <p className="deck">
        {data ? `${data.distinct.toLocaleString("en-GB")} distinct surnames.` : "Surnames across the centuries."} The river is a stream of the common names. Flinn itself is a thin ribbon beside the medieval names this file is full of.
      </p>
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="row">
            <button className={!near ? "chip on" : "chip"} type="button" onClick={() => setNear(false)}>Most common</button>
            <button className={near ? "chip on" : "chip"} type="button" onClick={() => setNear(true)}>Near family</button>
          </div>
          <div className="card" style={{ marginTop: 12 }}>
            <RiverChart river={near ? data.nearRiver : data.river} />
            <div className="legend">
              {(near ? data.nearRiver : data.river).series.map((s, i) => (
                <span key={s.n}><i style={{ background: PALETTE[i % PALETTE.length] }} />{s.n}</span>
              ))}
            </div>
          </div>
          <div className="grid-2" style={{ marginTop: 12 }}>
            <section className="card">
              <input className="search" value={q} placeholder="Find a surname" aria-label="Find a surname" onChange={(e) => setQ(e.target.value)} />
              <ul>
                {matches.map(([name, count]) => (
                  <li key={name}>
                    <button type="button" className="btn secondary" style={{ marginTop: 6 }} onClick={() => setPick(name)}>
                      {name} · {count.toLocaleString("en-GB")}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section className="card">
              <h2>{detail?.n || pick}</h2>
              {!detail && <p className="note">This surname is in the index. Open a person search for individual records if it is rare.</p>}
              {detail && (
                <>
                  <p className="meta">{detail.c.toLocaleString("en-GB")} people{detail.country ? ` · often born in ${detail.country}` : ""}</p>
                  <ul>
                    {Object.entries(detail.cent).sort((a, b) => Number(a[0]) - Number(b[0])).map(([c, n]) => (
                      <li key={c}>{centuryLabel(Number(c))}: {n}</li>
                    ))}
                  </ul>
                  <div className="chips">
                    {detail.samples.map((sample) => (
                      <A key={sample[0]} className="ancestor-chip" to={`/person/${sample[0]}`} style={{ background: countryColor(detail.country), color: "#fffaf3" }}>
                        {sample[1]}{sample[2] ? `, ${yearLabel(sample[2])}` : ""}
                      </A>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
