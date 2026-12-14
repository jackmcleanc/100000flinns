import { Fragment } from "react";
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

type Level = "early" | "legend";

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

/** Year used to judge reliability: birth, else death. Null when undated (modern living relatives). */
function anchorYear(card: Card): number | null {
  if (card.b != null) return card.b;
  if (card.d != null) return card.d;
  return null;
}

function reliability(card: Card): Level | null {
  const y = anchorYear(card);
  if (y == null || y >= 600) return null;
  if (/arthur pendragon/i.test(card.n)) return "legend";
  if (y >= 400) return "early";
  return "legend";
}

const PILL: Record<Level, string> = {
  early: "Early medieval / uncertain",
  legend: "Semi-legendary / legendary",
};

function Pill({ level, text }: { level: Level | "pedigree" | "myth"; text: string }) {
  return <span className={`rel-pill rel-${level}`}>{text}</span>;
}

function ReliabilityDivider() {
  return (
    <div className="rel-banner" role="note">
      <div className="rel-banner-rule"><span>Around AD 600</span></div>
      <h2>Where the paper trail thins out</h2>
      <p>
        Above this point, the line runs through parish, probate and other records, or through
        medieval documents that can often be checked. Below it, no European family tree has a
        proven unbroken paper trail past about AD 600. Everything further back rests on early
        medieval king-lists, saints' lives and later pedigrees, which mix real rulers with legend.
      </p>
      <div className="rel-key">
        <Pill level="early" text={PILL.early} />
        <span>AD 400–600: early medieval, uncertain</span>
        <Pill level="legend" text={PILL.legend} />
        <span>Before AD 400, and King Arthur: semi-legendary or legendary</span>
      </div>
    </div>
  );
}

type Cont = {
  n: string;
  when: string;
  badge: string;
  level: "pedigree" | "myth";
  text: string;
  gapBefore?: string;
};

const CONTINUATION: Cont[] = [
  {
    n: "Manogan (Mynogan)",
    when: "c. 160 BC",
    badge: "Medieval Welsh pedigree · Uncertain / legendary",
    level: "pedigree",
    text: "Named as Beli's father in the medieval Welsh pedigrees. Geoffrey of Monmouth calls Beli \"Heli\" and names his father Digueillus instead. Historians think \"Beli son of Manogan\" likely arose from a garbled Latin reference to the real British king Cunobelinus and his son Adminius.",
  },
  {
    n: "Eneid",
    when: "c. 195 BC",
    badge: "Legendary (Welsh pedigree)",
    level: "pedigree",
    text: "Father of Manogan in the Welsh pedigree lists.",
  },
  {
    n: "Cerwyt",
    when: "c. 225 BC",
    badge: "Legendary (Welsh pedigree)",
    level: "pedigree",
    text: "Father of Eneid in the Welsh pedigree lists.",
  },
  {
    n: "Crydon",
    when: "c. 255 BC",
    badge: "Legendary (Welsh pedigree)",
    level: "pedigree",
    text: "Father of Cerwyt in the Welsh pedigree lists.",
  },
  {
    n: "Dyfnarth",
    when: "c. 285 BC",
    badge: "Legendary (Welsh pedigree)",
    level: "pedigree",
    text: "Father of Crydon in the Welsh pedigree lists.",
  },
  {
    n: "Prydain ap Aedd Mawr",
    when: "Legendary date unknown",
    badge: "Legendary (Welsh pedigree)",
    level: "pedigree",
    text: "Father of Dyfnarth, and son of Aedd Mawr.",
  },
  {
    n: "Aedd Mawr",
    when: "Legendary date unknown",
    badge: "Legendary (Welsh pedigree)",
    level: "pedigree",
    text: "The eponymous, mythic founder-figure of Britain in the Welsh tradition.",
  },
  {
    n: "Brutus of Troy",
    when: "c. 1100 BC",
    badge: "Pure medieval myth",
    level: "myth",
    gapBefore: "Several more legendary kings of Britain, as listed by the medieval chroniclers",
    text: "The legendary first king of Britain, a descendant of Aeneas of Troy. Medieval Welsh and British chroniclers traced their kings back to Aeneas and Troy, above all through Geoffrey of Monmouth's Historia Regum Britanniae (about 1136). This is not historical.",
  },
];

function Continuation({ startGen }: { startGen: number }) {
  return (
    <section className="continuation" aria-labelledby="continuation-title">
      <div className="cont-head">
        <Kicker>Beyond the GEDCOM</Kicker>
        <h2 id="continuation-title">Beyond the GEDCOM: Historical &amp; Legendary Continuation</h2>
        <p>
          The family file ends with King Beli Mawr de Britannia (131 BC). Below him, the medieval Welsh
          pedigrees (<em>Harleian genealogies</em>, <em>Brut y Brenhinedd</em>, <em>Historia Gruffudd ap Cynan</em>)
          carry the line further back. These names come from those outside sources, not from the GEDCOM,
          and they are not counted in the site's people totals. Dates are rough traditional estimates.
        </p>
      </div>
      <div className="stack">
        {CONTINUATION.map((c, idx) => (
          <Fragment key={c.n}>
            {c.gapBefore && (
              <div className="cont-gap" role="note">
                <span aria-hidden="true">⋮</span> {c.gapBefore}
              </div>
            )}
            <article className={`story cont-card cont-${c.level}`}>
              <div className="gen-no cont-no">{startGen + idx + 1}</div>
              <div>
                <Kicker>{idx === 0 ? "Father of Beli Mawr, in the Welsh pedigrees" : "Earlier generation, in the pedigrees"}</Kicker>
                <h2>{c.n}</h2>
                <p className="meta">{c.when}</p>
                <p><Pill level={c.level} text={c.badge} /></p>
                <p>{c.text}</p>
              </div>
            </article>
          </Fragment>
        ))}
      </div>
    </section>
  );
}

export default function Line() {
  const { data, error } = useLoad<{ criterion: string; year: number | null; generations: number; people: Card[] }>("/data/line.json");
  const people = data?.people || [];
  const dividerBefore = people.findIndex((card, idx) => {
    if (idx === 0) return false;
    const y = anchorYear(card);
    const prev = anchorYear(people[idx - 1]);
    return y != null && y < 600 && (prev == null || prev >= 600);
  });
  const lastGen = people.length ? people[people.length - 1].gen : 0;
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
        {people.map((card, idx) => {
          const level = reliability(card);
          return (
            <Fragment key={card.i + "-" + card.gen}>
              {idx === dividerBefore && <ReliabilityDivider />}
              <article className={`${card.lv && card.gen ? "story living" : "story"}${level ? ` rel-card rel-card-${level}` : ""}`}>
                <div className="gen-no">{card.gen}</div>
                <div>
                  <Kicker>{card.gen === 0 ? "Helen" : cap(card.r)}</Kicker>
                  <h2><PersonName id={card.i} name={card.n} /></h2>
                  {!card.lv && <p className="meta">{span(card.b, card.d)}{card.c ? ` · ${card.c}` : ""}</p>}
                  {level && <p className="rel-pill-row"><Pill level={level} text={PILL[level]} /></p>}
                  <p>{sentence(card)}</p>
                </div>
              </article>
            </Fragment>
          );
        })}
      </div>
      {data && people.length > 0 && <Continuation startGen={lastGen} />}
    </main>
  );
}
