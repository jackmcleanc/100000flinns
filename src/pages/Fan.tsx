import { useMemo, useState } from "react";
import { A, Kicker, Loading, PersonName, useLoad, WikiNote } from "../ui";
import { countryColor, span, yearLabel } from "../lib";

type Node = { i: number; n: string; s: string; lv?: number; b?: number; d?: number; c?: string };

function wedge(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (r: number, a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(r1, a0);
  const [x1, y1] = p(r1, a1);
  const [x2, y2] = p(r0, a1);
  const [x3, y3] = p(r0, a0);
  return `M ${x0} ${y0} A ${r1} ${r1} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${r0} ${r0} 0 ${large} 0 ${x3} ${y3} Z`;
}

export default function Fan() {
  const { data, error } = useLoad<{ depth: number; nodes: Record<string, Node> }>("/data/fan.json");
  const [depth, setDepth] = useState(window.innerWidth < 800 ? 6 : 7);
  const [picked, setPicked] = useState<string>("1");

  const pickedNode = data?.nodes[picked];
  const { slices, outerRings } = useMemo(() => {
    if (!data) return { slices: [] as { num: number; d: string; node?: Node; g: number }[], outerRings: [] as { g: number; r: number; sw: number }[] };
    const out: { num: number; d: string; node?: Node; g: number }[] = [];
    const rings: { g: number; r: number; sw: number }[] = [];
    const cx = 500;
    const cy = 500;
    const inner = 86;
    const outer = 490;
    const use = depth;
    const step = (outer - inner) / use;
    const pad = use > 10 ? 0.001 : 0.004;

    for (let g = 1; g <= use; g++) {
      const slots = 2 ** g;
      const width = (Math.PI * 2) / slots;
      const r0 = inner + (g - 1) * step;
      const r1 = r0 + step - (use > 10 ? 0.6 : 1.2);
      if (g <= 9) {
        for (let s = 0; s < slots; s++) {
          const num = 2 ** g + s;
          const a0 = -Math.PI / 2 + s * width + pad;
          const a1 = a0 + width - pad * 2;
          out.push({ num, d: wedge(cx, cy, r0, r1, a0, a1), node: data.nodes[String(num)], g });
        }
      } else {
        rings.push({ g, r: (r0 + r1) / 2, sw: Math.max(1, r1 - r0) });
        const start = 2 ** g;
        const end = start * 2;
        for (const [key, node] of Object.entries(data.nodes)) {
          const num = Number(key);
          if (num >= start && num < end) {
            const s = num - start;
            const a0 = -Math.PI / 2 + s * width;
            const a1 = a0 + width;
            out.push({ num, d: wedge(cx, cy, r0, r1, a0, a1), node, g });
          }
        }
      }
    }
    return { slices: out, outerRings: rings };
  }, [data, depth]);

  const legendCountries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const slice of slices) {
      const c = slice.node && !slice.node.lv ? slice.node.c : undefined;
      if (c) counts.set(c, (counts.get(c) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [slices]);

  return (
    <main className="page">
      <Kicker>Tree</Kicker>
      <h1>Ancestor fan</h1>
      <p className="deck">Helen is at the centre. Each ring is another generation. Empty slices are unknown ancestors. Colour is the birth country.</p>
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="slider-row" style={{ marginBottom: 12 }}>
            <span>Generations</span>
            <input type="range" min={4} max={15} value={depth} aria-label="Generations shown" onChange={(e) => setDepth(Number(e.target.value))} />
            <strong>{depth}</strong>
          </div>
          <div className="fan-layout">
            <svg className="fan-svg" viewBox="0 0 1000 1000" role="img" aria-label="Ancestor fan chart">
              {outerRings.map((ring) => (
                <circle key={ring.g} cx="500" cy="500" r={ring.r} fill="none" stroke="#efe6d6" strokeWidth={ring.sw} />
              ))}
              {slices.map((slice) => (
                <path
                  key={slice.num}
                  d={slice.d}
                  fill={slice.node ? (slice.node.lv ? "#e4d3b0" : countryColor(slice.node.c)) : "#efe6d6"}
                  stroke={slice.node ? "rgba(255,250,243,0.7)" : "#e3d5c2"}
                  strokeWidth={slice.g > 9 ? 0.4 : 1}
                  strokeDasharray={slice.node ? undefined : "2 3"}
                  onClick={() => slice.node && setPicked(String(slice.num))}
                />
              ))}
              <circle cx="500" cy="500" r="78" fill="#541e1c" />
              <text x="500" y="496" textAnchor="middle" fill="#fffaf3" fontSize="18">Helen</text>
              <text x="500" y="518" textAnchor="middle" fill="#e7d3ae" fontSize="11">Flinn Cryer</text>
            </svg>
            <aside className="card">
              {pickedNode ? (
                <>
                  <Kicker>{picked === "1" ? "Centre" : pickedNode.lv ? "Living" : pickedNode.c || "Country unknown"}</Kicker>
                  <h2><PersonName id={pickedNode.i} name={pickedNode.n} /></h2>
                  <WikiNote id={pickedNode.i} />
                  {!pickedNode.lv && <p className="meta">{span(pickedNode.b, pickedNode.d) || "Dates unknown"}</p>}
                  <A className="btn" to={`/person/${pickedNode.i}`}>Open their page</A>
                </>
              ) : (
                <p className="note">Choose a coloured slice. Pale gaps are ancestors the file does not name.</p>
              )}
              <div className="legend" style={{ marginTop: 16 }}>
                {legendCountries.map((country) => (
                  <span key={country}><i style={{ background: countryColor(country) }} />{country}</span>
                ))}
                <span><i style={{ background: "#e4d3b0" }} />Living</span>
                <span><i style={{ background: "#efe6d6" }} />Unknown</span>
              </div>
              {pickedNode?.b != null && <p className="note">Born {yearLabel(pickedNode.b)}.</p>}
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
