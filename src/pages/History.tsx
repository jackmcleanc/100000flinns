import { A, Kicker, Loading, useLoad } from "../ui";

type Shown = { i: number; n: string; gen: number; age: number | null; bornDuring: boolean; r: string };
type Event = {
  id: string; y: number; end: number; title: string; where: string; text: string;
  alive: number; shown: Shown[];
};

export default function HistoryPage() {
  const { data, error } = useLoad<Event[]>("/data/history.json");
  return (
    <main className="page">
      <Kicker>Time</Kicker>
      <h1>The family in world history</h1>
      <p className="deck">
        Direct ancestors of Helen who were alive, as far as the dates allow, when these events happened.
        The closest generations are named. Living relatives are not given ages.
      </p>
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      <div className="timeline">
        {(data || []).map((event) => (
          <article key={event.id} className="event">
            <Kicker>{event.y === event.end ? event.y : `${event.y}–${event.end}`} · {event.where}</Kicker>
            <h2>{event.title}</h2>
            <p>{event.text}</p>
            <p className="meta">{event.alive ? `${event.alive} direct ancestors overlap these years.` : "No dated direct ancestor overlaps these years."}</p>
            <div className="chips">
              {event.shown.map((person) => (
                <A key={person.i} className="ancestor-chip" to={`/person/${person.i}`}>
                  {person.n}
                  {person.bornDuring ? " · born during it" : person.age != null ? ` · age ${person.age}` : ""}
                </A>
              ))}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
