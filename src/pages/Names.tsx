import { useState } from "react";
import { Bars, Kicker } from "../ui";
import { centuryLabel, countryColor, load } from "../lib";

type NameRec = { n: number; cent?: Record<string, number>; geo?: Record<string, number>; grid?: Record<string, number> };

export default function Names() {
  const [q, setQ] = useState("Mary");
  const [rec, setRec] = useState<NameRec | null | undefined>(undefined);
  const [error, setError] = useState("");

  const search = async (name: string) => {
    const query = name.trim();
    if (query.length < 2) return;
    setError("");
    setRec(undefined);
    const letter = query[0].toLowerCase();
    try {
      const file = await load<Record<string, NameRec>>(`/data/names/${letter}.json`);
      setRec(file[query.toLowerCase()] || null);
    } catch {
      setError("That letter is not in the name index.");
      setRec(null);
    }
  };

  const centuries = rec?.cent ? Object.keys(rec.cent).map(Number).sort((a, b) => a - b) : [];
  const countries = rec?.geo ? Object.keys(rec.geo) : [];
  const maxCell = rec?.grid ? Math.max(1, ...Object.values(rec.grid)) : 1;

  return (
    <main className="page">
      <Kicker>Names</Kicker>
      <h1>First-name heat</h1>
      <p className="deck">Type a given name. The archive shows when it was used, and in which birth countries.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void search(q); }}>
        <input className="search" value={q} aria-label="Given name" onChange={(e) => setQ(e.target.value)} />
        <button className="btn" type="submit">Look up</button>
      </form>
      {error && <p className="empty">{error}</p>}
      {rec === undefined && <p className="note">Try Mary, John, Elizabeth or William.</p>}
      {rec === null && <p className="note">No one recorded with that given name, or it was spelled differently.</p>}
      {rec && (
        <>
          <p><strong>{q}</strong> · {rec.n.toLocaleString("en-GB")} people</p>
          {centuries.length > 0 && (
            <section className="card">
              <h2>When</h2>
              <Bars rows={centuries.map((c) => ({ label: centuryLabel(c), value: rec.cent?.[String(c)] || 0 }))} />
            </section>
          )}
          {countries.length > 0 && (
            <section className="card" style={{ marginTop: 12 }}>
              <h2>Where</h2>
              <Bars rows={countries.map((c) => ({ label: c, value: rec.geo?.[c] || 0, color: countryColor(c) }))} />
            </section>
          )}
          {rec.grid && centuries.length > 0 && (
            <div className="table-wrap card" style={{ marginTop: 12 }}>
              <table className="heat">
                <thead>
                  <tr>
                    <th />
                    {centuries.map((c) => <th key={c}>{centuryLabel(c)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {countries.map((country) => (
                    <tr key={country}>
                      <th>{country}</th>
                      {centuries.map((c) => {
                        const value = rec.grid?.[`${c}|${country}`] || 0;
                        const alpha = value ? 0.15 + 0.85 * (value / maxCell) : 0;
                        return (
                          <td key={c}>
                            <span className="swatch" style={{ background: `rgba(124,47,42,${alpha})` }} title={`${value}`} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
