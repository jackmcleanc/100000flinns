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

function Legendary() {
  return (
    <section className="legend-continue" aria-label="Legendary continuation">
      <Kicker>Legend and tradition</Kicker>
      <h2>Legendary continuation</h2>
      <p>
        No ancestor of Helen in this file is the biblical Adam or Eve. People named Adam, Eve, Seth, Noah, or Japheth here are medieval, with dates after about 700.
      </p>
      <p>
        The line above ends with Šagarakti-Šuriaš, a Kassite king of Babylon. Babylonian King List A names his father as Kudur-Enlil and his son as Kaštiliašu IV, and the list stays inside that dynasty. Kudur-Enlil is not in this file. Geoffrey of Monmouth, the Irish Lebor Gabála, and Snorri’s Prologue trace other royal legends, to Troy or toward Japheth, and give no pedigree from this king to Adam.
      </p>
      <p className="note">
        In the file, Hesychias of Vienne, born 419, is linked as the child of Ashur-rabi II, born 1045 BC. The king lists do not record that join.
      </p>
      <ul className="sources">
        <li><a href="https://en.wikipedia.org/wiki/Shagarakti-Shuriash" target="_blank" rel="noreferrer">Šagarakti-Šuriaš</a>, citing Babylonian King List A (British Museum BM 33332)</li>
        <li><a href="https://en.wikipedia.org/wiki/Geoffrey_of_Monmouth" target="_blank" rel="noreferrer">Geoffrey of Monmouth</a></li>
        <li><a href="https://en.wikipedia.org/wiki/Lebor_Gab%C3%A1la_%C3%89renn" target="_blank" rel="noreferrer">Lebor Gabála Érenn</a></li>
        <li><a href="https://en.wikipedia.org/wiki/Prose_Edda" target="_blank" rel="noreferrer">Snorri, Prologue to the Prose Edda</a></li>
      </ul>
    </section>
  );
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
      {data && <Legendary />}
    </main>
  );
}
