import { useMemo } from "react";
import { Kicker, Loading, PersonName, useLoad, type WikiRow } from "../ui";
import { cap } from "../lib";

type Event = {
  id: string; y: number; end: number; title: string; where: string; text: string;
  alive: number;
};

type FamousRow = {
  i: number;
  n: string;
  y: number | null;
  d: number | null;
  t: string;
  tier: string;
  k: string;
  e: string;
  r: string;
  c: string;
  p: string;
};

const EVENT_RULES: Record<string, RegExp> = {
  charlemagne: /\b(charlemagne|carolingian|frankish|franks|pope leo iii|holy roman|emperor of the romans|king of the franks|aachen|pepin)\b/i,
  hastings: /\b(hastings|norman conquest|william the conqueror|william i of england|domesday|companion of william|duke of normandy|harold godwinson|1066|norman nobleman|anglo-norman|granted land|barony|normandy)\b/i,
  magna: /\b(magna carta|runnymede|surety|sureties|barons'? war|king john|rebel baron|twenty-five|1215|charter of liberties|baron)\b/i,
  plague: /\b(black death|plague|pestilence|1348|1349|1350|1351)\b/i,
  agincourt: /\b(agincourt|azincourt|hundred years|henry v|harfleur|1415|battle of)\b/i,
  roses: /\b(wars of the roses|bosworth|towton|tewkesbury|barnet|wakefield|st albans|lancastrian|yorkist|richard iii|henry vii|edward iv|henry vi|warwick the kingmaker|mortimer's cross)\b/i,
  reformation: /\b(reformation|henry viii|dissolution of the monasteries|protestant|luther|cranmer|thomas cromwell|act of supremacy|catholic|anne boleyn|cardinal wolsey|tyndale|martyr)\b/i,
  armada: /\b(armada|elizabeth i|francis drake|howard of effingham|tilbury|1588|spanish fleet|privy council)\b/i,
  ulster: /\b(plantation of ulster|ulster|undertaker|londonderry|donegal|tyrone|fermanagh|armagh|james i|james vi)\b/i,
  civil: /\b(civil war|royalist|parliamentarian|cavalier|roundhead|naseby|marston moor|edgehill|charles i|oliver cromwell|worcester|covenanter|new model army|long parliament)\b/i,
  boyne: /\b(boyne|jacobite|william iii|james ii|williamite|aughrim|londonderry|glorious revolution|1690)\b/i,
  union1707: /\b(act of union|1707|scottish parliament|queen anne|parliament of great britain|treaty of union)\b/i,
  industry: /\b(industrial|steam|railway|canal|factory|mill|cotton|ironworks|coal|engineer|inventor|loom|textile)\b/i,
  american: /\b(american revolution|revolutionary war|continental army|independence|bunker hill|yorktown|loyalist|george washington|1776|colonies)\b/i,
  french: /\b(french revolution|bastille|napoleon|guillotine|jacobin|waterloo|trafalgar|napoleonic)\b/i,
  union1801: /\b(act of union|1800|1801|irish parliament|1798|united irishman|united kingdom)\b/i,
  famine: /\b(famine|potato|emigrat|ireland|irish|1845|1846|1847|1848)\b/i,
  ww1: /\b(first world war|world war i|great war|somme|ypres|gallipoli|killed in action|western front|1914|1915|1916|1917|1918)\b/i,
  easter: /\b(easter rising|1916|dublin|sinn|irish volunteers|proclamation)\b/i,
  ww2: /\b(second world war|world war ii|blitz|d-day|raf|royal navy|dunkirk|1939|1940|1941|1942|1943|1944|1945)\b/i,
};

function overlapsEvent(row: FamousRow, start: number, end: number) {
  if (row.y == null && row.d == null) return false;
  const birth = row.y ?? (row.d != null ? row.d - 65 : 0);
  const death = row.d ?? (row.y != null ? row.y + 70 : 0);
  return birth <= end && death >= start;
}

function shortSummary(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const sentences = clean.match(/[^.!?]+[.!?]+/g);
  if (sentences && sentences.length > 0) {
    const two = sentences.slice(0, 2).join(" ").trim();
    if (two.length <= 260) return two;
    return sentences[0].trim();
  }
  return clean.length > 240 ? `${clean.slice(0, 237).trim()}…` : clean;
}

export default function HistoryPage() {
  const { data: events, error } = useLoad<Event[]>("/data/history.json");
  const { data: famous } = useLoad<FamousRow[]>("/data/famous.json");
  const { data: wiki } = useLoad<Record<string, WikiRow>>("/data/wiki.json");

  const matchedEvents = useMemo(() => {
    if (!events || !famous || !wiki) return [];
    const out: { event: Event; people: { i: number; n: string; r: string; age: number | null; summary: string }[] }[] = [];

    for (const ev of events) {
      const rule = EVENT_RULES[ev.id];
      if (!rule) continue;

      const seenUrls = new Set<string>();
      const hits: { i: number; n: string; r: string; age: number | null; summary: string }[] = [];

      for (const row of famous) {
        const w = wiki[String(row.i)];
        if (!w?.s) continue;
        if (seenUrls.has(w.u)) continue;
        if (!overlapsEvent(row, ev.y, ev.end)) continue;

        const haystack = `${row.n} ${w.s}`;
        if (!rule.test(haystack)) continue;

        seenUrls.add(w.u);
        const age = row.y != null && row.y <= ev.y ? ev.y - row.y : null;
        hits.push({ i: row.i, n: row.n, r: row.r, age, summary: shortSummary(w.s) });
        if (hits.length >= 5) break;
      }

      if (hits.length > 0) {
        out.push({ event: ev, people: hits });
      }
    }
    return out;
  }, [events, famous, wiki]);

  const loading = (!events || !famous || !wiki) && !error;

  return (
    <main className="page">
      <Kicker>Time</Kicker>
      <h1>The family in world history</h1>
      <p className="deck">
        Up to five figures in the tree directly involved in or affected by each event—how they were connected to it and how they are related to Helen. Hover any name for a summary, or click to open Wikipedia.
      </p>
      {error && <p className="empty">{error}</p>}
      {loading && <Loading />}
      <div className="timeline">
        {matchedEvents.map(({ event, people }) => (
          <article key={event.id} className="event">
            <Kicker>{event.y === event.end ? event.y : `${event.y}–${event.end}`} · {event.where}</Kicker>
            <h2>{event.title}</h2>
            <p>{event.text}</p>
            <ul className="history-people" style={{ listStyle: "none", padding: 0, margin: "12px 0 0", display: "flex", flexDirection: "column", gap: 10 }}>
              {people.map((person) => (
                <li key={person.i} style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
                  <div>
                    <strong><PersonName id={person.i} name={person.n} /></strong>
                    {person.r && (
                      <span className="meta"> · {cap(person.r)} of Helen</span>
                    )}
                    {person.age != null && person.age >= 0 && person.age <= 100 && (
                      <span className="meta"> (age {person.age})</span>
                    )}
                  </div>
                  <p className="note" style={{ margin: "4px 0 0" }}>{person.summary}</p>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </main>
  );
}
