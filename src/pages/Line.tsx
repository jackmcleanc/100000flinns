import { Kicker, Loading, PersonName, useLoad } from "../ui";
import { cap, span } from "../lib";

type Card = {
  gen: number;
  i: number;
  n: string;
  s: string;
  r: string;
  via: string;
  lv: number;
  b?: number;
  d?: number;
  bp?: string;
  dp?: string;
  c?: string;
};

function sentence(card: Card): string {
  if (card.gen === 0) {
    return "The line starts with Helen Flinn Cryer. Every generation after this is one step further back.";
  }
  if (card.lv) {
    return `${cap(card.r || "A parent")} of Helen.`;
  }
  const born = card.b != null
    ? `Born ${card.b < 0 ? `${-card.b} BC` : card.b}${card.bp ? ` in ${card.bp}` : ""}.`
    : "No birth year is recorded.";
  const died = card.d != null ? ` Died ${card.d < 0 ? `${-card.d} BC` : card.d}${card.dp ? ` in ${card.dp}` : ""}.` : "";
  return `${cap(card.r)}. ${born}${died}`;
}

export default function Line() {
  const { data, error } = useLoad<{ criterion: string; year: number | null; generations: number; people: Card[] }>("/data/line.json");
  return (
    <main className="page">
      <Kicker>Story</Kicker>
      <h1>Longest line</h1>
      <p className="deck">{data?.criterion || "The oldest direct line back from Helen."}</p>
      {data && (
        <p className="note">
          {data.generations} generations
          {data.year != null ? `, back to ${data.year < 0 ? `${-data.year} BC` : data.year}` : ""}.
        </p>
      )}
      {error && <p className="empty">{error}</p>}
      {!data && !error && <Loading />}
      <div className="stack" style={{ marginTop: 12 }}>
        {(data?.people || []).map((card) => (
          <article key={card.i + "-" + card.gen} className={card.lv && card.gen ? "story living" : "story"}>
            <div className="gen-no">{card.gen}</div>
            <div>
              <Kicker>{card.gen === 0 ? "Helen" : cap(card.r)}</Kicker>
              <h2><PersonName id={card.i} name={card.n} /></h2>
              {!card.lv && <p className="meta">{span(card.b, card.d)}{card.c ? ` · ${card.c}` : ""}</p>}
              <p>{sentence(card)}</p>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
