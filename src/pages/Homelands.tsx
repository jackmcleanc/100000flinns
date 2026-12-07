import { Kicker, Loading, useLoad } from "../ui";
import { countryColor } from "../lib";

type Place = { n: string; c: string; b: number; lat: number; lng: number };

function placeLabel(place: Place) {
  if (place.n.trim().toLowerCase() === place.c.trim().toLowerCase()) {
    return `${place.n} (no region noted)`;
  }
  return place.n;
}

export default function Homelands() {
  const { data, error } = useLoad<{ places: Place[]; countries: [string, number][] }>("/data/homelands.json");
  const max = Math.max(1, ...(data?.places || []).map((p) => p.b));
  return (
    <main className="page">
      <Kicker>Places</Kicker>
      <h1>Family homelands</h1>
      <p className="deck">Birthplaces of everyone in the tree. The country totals match the Stats page. The place list below is finer: a bare country name means the record could only be located to that country, so France can outrank any single English county even though more people were born in England.</p>
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <h2>Birth countries of everyone in the tree</h2>
          <div className="legend" style={{ marginBottom: 12 }}>
            {data.countries.slice(0, 8).map(([name, count]) => (
              <span key={name}><i style={{ background: countryColor(name) }} />{name} · {count.toLocaleString("en-GB")}</span>
            ))}
          </div>
          <h2>Recorded birthplaces</h2>
          <ol className="stack" style={{ padding: 0, listStyle: "none" }}>
            {data.places.map((place, index) => (
              <li key={place.n} className="card" style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 12 }}>
                <strong style={{ fontFamily: "var(--serif)", fontSize: "1.4rem" }}>{index + 1}</strong>
                <div>
                  <h2 style={{ margin: 0 }}>{placeLabel(place)}</h2>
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
