import { Kicker, Loading, useLoad } from "../ui";
import { countryColor } from "../lib";

type Place = { n: string; c: string; b: number; lat: number; lng: number };

export default function Homelands() {
  const { data, error } = useLoad<{ places: Place[]; countries: [string, number][] }>("/data/homelands.json");
  const max = Math.max(1, ...(data?.places || []).map((p) => p.b));
  return (
    <main className="page">
      <Kicker>Places</Kicker>
      <h1>Family homelands</h1>
      <p className="deck">Places ranked by how many people in the file were born there. A town that could not be pinned down is counted with its county or country.</p>
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="legend" style={{ marginBottom: 12 }}>
            {data.countries.slice(0, 8).map(([name, count]) => (
              <span key={name}><i style={{ background: countryColor(name) }} />{name} · {count.toLocaleString("en-GB")}</span>
            ))}
          </div>
          <ol className="stack" style={{ padding: 0, listStyle: "none" }}>
            {data.places.map((place, index) => (
              <li key={place.n} className="card" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 12 }}>
                <strong style={{ fontFamily: "var(--serif)", fontSize: "1.4rem" }}>{index + 1}</strong>
                <div>
                  <h2 style={{ margin: 0 }}>{place.n}</h2>
                  <div className="bar-track" style={{ margin: "8px 0" }}>
                    <span style={{ width: `${(100 * place.b) / max}%`, background: countryColor(place.c) }} />
                  </div>
                  <span className="meta">{place.b.toLocaleString("en-GB")} births</span>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
