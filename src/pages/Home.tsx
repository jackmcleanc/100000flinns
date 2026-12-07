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

  const randomAncestor = async () => {
    const ids = await load<number[]>("/data/ancestors.json");
    if (!ids.length) return;
    const id = ids[Math.floor(Math.random() * ids.length)];
    window.history.pushState({}, "", `/person/${id}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  return (
    <main className="page">
      <Kicker>A family archive</Kicker>
      <h1>100,000 Flinns</h1>
      <p className="deck">
        One hundred thousand relatives, measured from Helen Flinn Cryer.
        Anyone born before 1945 is shown in full. Living people stay in the tree under a name only — no dates and no places.
      </p>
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
        <p className="note">Birthdays and weddings of people who have a death record. Living relatives are not listed here.</p>
      </section>

      {data?.spotlight && (
        <section className="card" style={{ marginTop: 12 }}>
          <Kicker>From the famous shelf</Kicker>
          <h2><A to={`/person/${data.spotlight.i}`}>{data.spotlight.n}</A></h2>
          <p>
            {data.spotlight.y ? <span className="meta">{yearLabel(data.spotlight.y)} · </span> : null}
            {data.spotlight.r ? data.spotlight.r.charAt(0).toUpperCase() + data.spotlight.r.slice(1) : ""}
          </p>
          <p className="note">{data.spotlight.e}</p>
        </section>
      )}

      <div className="row" style={{ margin: "16px 0" }}>
        <button className="btn" type="button" onClick={randomAncestor}>Random ancestor</button>
        <A className="btn secondary" to="/line">Read the direct line</A>
      </div>

      <nav className="doors" aria-label="Rooms">
        <A className="door" to="/map"><span>Places</span><strong>Time-travel map</strong></A>
        <A className="door" to="/fan"><span>Tree</span><strong>Ancestor fan</strong></A>
        <A className="door" to="/famous"><span>People</span><strong>Famous Flinns</strong></A>
        <A className="door" to="/history"><span>Time</span><strong>World history</strong></A>
      </nav>
      <p className="footer-note">{data?.exportNote}</p>
    </main>
  );
}
