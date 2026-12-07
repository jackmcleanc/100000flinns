import { useMemo, useState } from "react";
import { Kicker, Loading, PersonName, useLoad } from "../ui";
import { centuryLabel, countryColor, yearLabel } from "../lib";
import origins from "../surname-origins.json";

type Detail = { n: string; c: number; cent: Record<string, number>; country: string; samples: [number, string, number][] };
type River = { centuries: number[]; totals?: number[]; series: { n: string; v: number[] }[] };
type Payload = { distinct: number; index: [string, number][]; details: Detail[]; river: River; nearRiver: River };

const PALETTE = ["#7c2f2a", "#2c4d73", "#3e7a42", "#a67c3d", "#6a3e6a", "#1f4e86", "#c4652e", "#2f4a3c", "#8d7b6a", "#541e1c", "#8a4d5c", "#3a5f82"];

function caption(near: boolean, share: boolean, count: number) {
  const who = near
    ? `Helen’s close family surnames (${count} names from her ancestors within 4 generations)`
    : `the surnames that lead each century (${count} names)`;
  return share
    ? `Share of each century held by ${who}.`
    : `Number of people with ${who}, by century.`;
}

function RiverChart({
  centuries,
  series,
  totals,
  share,
  onPick,
}: {
  centuries: number[];
  series: { n: string; v: number[] }[];
  totals: number[];
  share: boolean;
  onPick: (index: number) => void;
}) {
  const width = 720;
  const height = 320;
  const left = 8;
  const bottom = 62;
  const top = 12;
  const plotW = width - left - 8;
  const plotH = height - bottom - top;
  const shown = series.map((item) => ({
    n: item.n,
    v: item.v.map((value, i) => (share ? (totals[i] ? (100 * value) / totals[i] : 0) : value)),
  }));
  const peak = share ? 100 : Math.max(1, ...centuries.map((_, i) => shown.reduce((sum, item) => sum + (item.v[i] || 0), 0)));
  const x = (i: number) => left + ((i + 0.5) * plotW) / centuries.length;
  const cursor = centuries.map(() => top + plotH);
  const paths = shown.map((item) => {
    const topEdge = item.v.map((value, i) => cursor[i] - ((value || 0) / peak) * plotH);
    let d = `M ${x(0) - plotW / centuries.length / 2} ${cursor[0]}`;
    centuries.forEach((_, i) => {
      d += ` L ${x(i) - plotW / centuries.length / 2} ${topEdge[i]} L ${x(i) + plotW / centuries.length / 2} ${topEdge[i]}`;
    });
    for (let i = centuries.length - 1; i >= 0; i--) {
      d += ` L ${x(i) + plotW / centuries.length / 2} ${cursor[i]} L ${x(i) - plotW / centuries.length / 2} ${cursor[i]}`;
    }
    d += " Z";
    centuries.forEach((_, i) => {
      cursor[i] = topEdge[i];
    });
    return d;
  });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Surname river">
      {paths.map((d, i) => (
        <path key={shown[i].n} d={d} fill={PALETTE[i % PALETTE.length]} />
      ))}
      {centuries.map((c, i) => (
        <g key={c} onClick={() => onPick(i)} style={{ cursor: "pointer" }}>
          <rect x={left + (i * plotW) / centuries.length} y={top} width={plotW / centuries.length} height={plotH} fill="transparent" />
          <text x={x(i)} y={height - 18} textAnchor="end" fontSize="12" fill="#241910" transform={`rotate(-40 ${x(i)} ${height - 18})`}>{centuryLabel(c)}</text>
        </g>
      ))}
    </svg>
  );
}

export default function Surnames() {
  const { data, error } = useLoad<Payload>("/data/surnames.json");
  const [q, setQ] = useState("");
  const [near, setNear] = useState(false);
  const [share, setShare] = useState(false);
  const [tip, setTip] = useState(4);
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
          <div className="control-block">
            <span className="control-label" id="show-label">Show</span>
            <div className="segment" role="group" aria-labelledby="show-label">
              <button className={!near ? "on" : ""} type="button" aria-pressed={!near} onClick={() => setNear(false)}>Most common in the tree</button>
              <button className={near ? "on" : ""} type="button" aria-pressed={near} onClick={() => setNear(true)}>Helen’s close family names</button>
            </div>
          </div>
          <div className="control-block">
            <span className="control-label" id="measure-label">Measure</span>
            <div className="segment" role="group" aria-labelledby="measure-label">
              <button className={!share ? "on" : ""} type="button" aria-pressed={!share} onClick={() => setShare(false)}>Number of people</button>
              <button className={share ? "on" : ""} type="button" aria-pressed={share} onClick={() => setShare(true)}>Share of each century</button>
            </div>
          </div>
          <div className="card" style={{ marginTop: 12 }}>
            <RiverView data={data} near={near} share={share} tip={tip} onPick={setTip} />
          </div>
          <section className="card" style={{ marginTop: 12 }}>
            <h2>Name origins</h2>
            {Object.entries(origins).map(([name, text]) => (
              <p key={name}><button type="button" className="text-btn" onClick={() => setPick(name)}><strong>{name}.</strong></button> {text}</p>
            ))}
          </section>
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
                  <p>{(origins as Record<string, string>)[detail.n] || Object.entries(origins).find(([name]) => name.toLowerCase() === detail.n.toLowerCase())?.[1] || "The origin of this surname is not recorded here."}</p>
                  <p className="meta">{detail.c.toLocaleString("en-GB")} people{detail.country ? ` · often born in ${detail.country}` : ""}</p>
                  <ul>
                    {Object.entries(detail.cent).sort((a, b) => Number(a[0]) - Number(b[0])).map(([c, n]) => (
                      <li key={c}>{centuryLabel(Number(c))}: {n}</li>
                    ))}
                  </ul>
                  <div className="chips">
                    {detail.samples.map((sample) => (
                      <span key={sample[0]} className="ancestor-chip" style={{ background: countryColor(detail.country), color: "#fffaf3" }}>
                        <PersonName id={sample[0]} name={sample[1]} />{sample[2] ? `, ${yearLabel(sample[2])}` : ""}
                      </span>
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

function RiverView({
  data, near, share, tip, onPick,
}: {
  data: Payload;
  near: boolean;
  share: boolean;
  tip: number;
  onPick: (index: number) => void;
}) {
  const river = near ? data.nearRiver : data.river;
  const centuries = river.centuries;
  const series = river.series.filter((row) => row.n !== "Other surnames" && row.v.some((value) => value > 0));
  const totals = river.totals && river.totals.length === centuries.length
    ? river.totals
    : centuries.map((_, i) => series.reduce((sum, row) => sum + (row.v[i] || 0), 0));
  const index = Math.max(0, Math.min(tip, centuries.length - 1));
  return (
    <>
      <p className="chart-caption">{caption(near, share, series.length)}</p>
      <p className="note">Tap a century. Living people are counted by name only.</p>
      <RiverChart centuries={centuries} series={series} totals={totals} share={share} onPick={onPick} />
      <div className="legend">
        {series.map((row, i) => (row.v[index] ? (
          <span key={row.n}><i style={{ background: PALETTE[i % PALETTE.length] }} />{row.n}</span>
        ) : null))}
      </div>
      <div className="river-tip">
        <strong>{centuryLabel(centuries[index])}</strong>
        <ul>
          {series.map((row, i) => ({ row, i, count: row.v[index] || 0 }))
            .filter((item) => item.count > 0)
            .sort((a, b) => b.count - a.count)
            .map(({ row, i, count }) => {
              const pct = totals[index] ? Math.round((1000 * count) / totals[index]) / 10 : 0;
              return <li key={row.n}><i style={{ background: PALETTE[i % PALETTE.length] }} />{row.n}: {count.toLocaleString("en-GB")} ({pct}%)</li>;
            })}
        </ul>
      </div>
    </>
  );
}
