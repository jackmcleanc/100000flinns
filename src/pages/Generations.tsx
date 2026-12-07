import { Kicker, Loading, useLoad } from "../ui";

type Row = { gen: number; slots: number; known: number; unique: number; pct: number };

export default function Generations() {
  const { data, error } = useLoad<Row[]>("/data/generations.json");
  const shown = (data || []).filter((row) => row.gen <= 24);
  const colorFor = (pct: number) => {
    const t = Math.max(0, Math.min(100, pct)) / 100;
    const mix = (a: number[], b: number[], u: number) => a.map((v, i) => Math.round(v + (b[i] - v) * u));
    const red = [124, 47, 42];
    const amber = [166, 124, 61];
    const green = [47, 107, 79];
    const rgb = t < 0.5 ? mix(red, amber, t * 2) : mix(amber, green, (t - 0.5) * 2);
    return `rgb(${rgb.join(",")})`;
  };

  return (
    <main className="page">
      <Kicker>Tree</Kicker>
      <h1>Completeness</h1>
      <p className="deck">
        Each generation back from Helen has 2, 4, 8, then 2ⁿ ancestor slots.
        The percentage is how many of those slots the file can fill. The same person can fill more than one slot when cousins married.
      </p>
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="legend" style={{ marginBottom: 10 }}>
            <span><i style={{ background: colorFor(100) }} />100% known</span>
            <span><i style={{ background: colorFor(50) }} />50%</span>
            <span><i style={{ background: colorFor(0) }} />0% — the empty track is the missing share</span>
          </div>
          <div className="card">
            {shown.map((row) => (
              <div className="bar-row" key={row.gen} style={{ marginBottom: 8 }}>
                <span className="bar-label">Gen {row.gen}</span>
                <span className="bar-track" title={`${row.known.toLocaleString("en-GB")} of ${row.slots.toLocaleString("en-GB")} slots`}>
                  <span style={{ width: `${Math.min(100, row.pct)}%`, background: colorFor(row.pct) }} />
                </span>
                <b>{row.pct}%</b>
              </div>
            ))}
          </div>
          <div className="table-wrap card" style={{ marginTop: 12 }}>
            <table>
              <thead>
                <tr><th>Generation</th><th>Known slots</th><th>Possible</th><th>People</th><th>%</th></tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.gen}>
                    <td>{row.gen}</td>
                    <td>{row.known.toLocaleString("en-GB")}</td>
                    <td>{row.slots.toLocaleString("en-GB")}</td>
                    <td>{row.unique.toLocaleString("en-GB")}</td>
                    <td>{row.pct}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
