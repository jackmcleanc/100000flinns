import { useEffect, useState } from "react";
import { A, Kicker, Loading, useLoad } from "../ui";
import {
  formatCount,
  load,
  nearestDay,
  prettyDay,
  todayKey,
  yearLabel,
  type CalEvent,
  type Summary,
} from "../lib";

export default function Home() {
  const { data, error } = useLoad<Summary>("/data/summary.json");
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [exact, setExact] = useState(true);
  const [events, setEvents] = useState<CalEvent[] | null>(null);

  useEffect(() => {
    let live = true;
    load<Record<string, CalEvent[]>>("/data/calendar.json").then((cal) => {
      if (!live) return;
      const today = todayKey();
      const key = nearestDay(Object.keys(cal), today);
      setDayKey(key);
      setExact(key === today);
      setEvents(key ? cal[key] : []);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <main className="page">
      <Kicker>A family archive</Kicker>
      <h1>100,000 Flinns</h1>
      <p className="deck">One hundred thousand relatives, measured from Helen Flinn Cryer.</p>
      <hr className="hero-rule" />
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      {data && (
        <section className="grid-3" aria-label="Totals">
          <div className="stat"><b>{formatCount(data.people)}</b><span>people in the file</span></div>
          <div className="stat"><b>{formatCount(data.directAncestors)}</b><span>direct ancestors of Helen</span></div>
          <div className="stat"><b>{formatCount(data.countries)}</b><span>birth countries on the map</span></div>
        </section>
      )}

      <section className="card today" style={{ marginTop: 16 }} id="today">
        <Kicker>{exact ? "On this day" : "Nearest day in the archive"}</Kicker>
        <h2>{dayKey ? prettyDay(dayKey) : "Looking up the calendar"}</h2>
        {!events && <Loading label="Finding a birthday…" />}
        {events && events.length === 0 && <p className="note">No dated birthday or wedding fell on this day.</p>}
        {events && events.length > 0 && (
          <ul>
            {events.map((event, index) => (
              <li key={`${event.i}-${event.k}-${index}`}>
                <A to={`/person/${event.i}`}>{event.n}</A>
                {" "}
                <span className="meta">
                  {event.k === "born" ? "born" : "married"}
                  {event.y ? ` in ${yearLabel(event.y)}` : ""}
                  {event.p ? ` · ${event.p}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data?.spotlight && (
        <section className="card" style={{ marginTop: 12 }}>
          <Kicker>From the famous shelf</Kicker>
          <h2><A to={`/person/${data.spotlight.i}`}>{data.spotlight.n}</A></h2>
          <p>
            {data.spotlight.y ? <span className="meta">{yearLabel(data.spotlight.y)} · </span> : null}
            {data.spotlight.r ? data.spotlight.r.charAt(0).toUpperCase() + data.spotlight.r.slice(1) : ""}
          </p>
        </section>
      )}
    </main>
  );
}
