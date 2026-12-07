import { useEffect, useState } from "react";
import { A, Kicker, Loading } from "../ui";
import {
  EDGE,
  cap,
  load,
  loadPerson,
  lookupNames,
  span,
  stubYears,
  yearLabel,
  type PersonRec,
  type Stub,
  type Summary,
} from "../lib";

function Mini({ stub, center }: { stub: Stub; center?: boolean }) {
  return (
    <A className={center ? "mini center" : "mini"} to={`/person/${stub[0]}`}>
      <b>{stub[1]}</b>
      <span>{stubYears(stub) || (center ? "" : "Open")}</span>
    </A>
  );
}

export default function Person({ id }: { id: number }) {
  const [person, setPerson] = useState<PersonRec | null | undefined>(undefined);
  const [homeId, setHomeId] = useState<number | null>(null);
  const [steps, setSteps] = useState<{ id: number; name: string; edge: string | null }[] | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setPerson(undefined);
    setSteps(null);
    setOpen(false);
    setError("");
    Promise.all([loadPerson(id), load<Summary>("/data/summary.json")])
      .then(([row, summary]) => {
        if (!live) return;
        setPerson(row);
        setHomeId(summary.home.id);
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : "Could not open this person");
      });
    return () => {
      live = false;
    };
  }, [id]);

  const showPath = async () => {
    if (homeId == null || !person) return;
    const tree = await load<{ pred: number[]; edge: string }>("/data/tree.json");
    const seq: number[] = [];
    const guard = new Set<number>();
    let cur = person.i;
    while (cur !== -1 && !guard.has(cur) && seq.length < 80) {
      guard.add(cur);
      seq.push(cur);
      cur = tree.pred[cur];
    }
    seq.reverse();
    const nameOf = await lookupNames(seq);
    setSteps(
      seq.map((pid, index) => ({
        id: pid,
        name: nameOf(pid),
        edge: index === 0 ? null : EDGE[tree.edge[pid]] || "relative",
      })),
    );
    setOpen(true);
  };

  if (error) {
    return <main className="page"><p className="empty">{error}</p></main>;
  }
  if (person === undefined) {
    return <main className="page"><Loading /></main>;
  }
  if (!person) {
    return (
      <main className="page">
        <h1>Not in this file</h1>
        <A to="/" className="btn">Home</A>
      </main>
    );
  }

  const living = Boolean(person.lv);
  const visible = open && steps ? (steps.length > 14 ? [...steps.slice(0, 4), null, ...steps.slice(-4)] : steps) : [];

  return (
    <main className="page">
      <Kicker>{person.home ? "Home person" : living ? "Living relative" : person.t || "Relative"}</Kicker>
      <h1>{person.n}</h1>
      {person.home && (
        <p className="deck">Everyone else on this site is measured from Helen Flinn Cryer. Nothing beyond her name is published.</p>
      )}
      {living && !person.home && (
        <p className="deck">This person stays in the tree. Dates and places are not shown.</p>
      )}
      {!living && (
        <p className="meta">
          {person.b != null && person.d == null
            ? `${person.chr ? "Baptised" : "Born"} ${yearLabel(person.b)}`
            : span(person.b, person.d) || "Dates not recorded"}
          {person.ba ? " (approximate)" : ""}
          {person.bc ? ` · ${person.bc}` : ""}
        </p>
      )}
      {person.r && person.r !== "self" && <p><strong>{cap(person.r)}</strong></p>}
      {person.e && !living && <p className="note">{person.e}</p>}

      {!living && (person.bp || person.dp) && (
        <div className="grid-2" style={{ margin: "12px 0" }}>
          {person.bp && <article className="card"><Kicker>Birth</Kicker><p>{person.bp}</p></article>}
          {person.dp && <article className="card"><Kicker>Death</Kicker><p>{person.dp}</p></article>}
        </div>
      )}

      <section className="card">
        <h2>Family</h2>
        <div className="tree">
          <div className="tree-parents">
            {person.f && <Mini stub={person.f} />}
            {person.m && <Mini stub={person.m} />}
            {!person.f && !person.m && <p className="note">Parents are not recorded.</p>}
          </div>
          <Mini stub={[person.i, person.n]} center />
          {(person.fam || []).map((fam, index) => (
            <div key={index} style={{ width: "100%" }}>
              {fam[0] != null && (
                <div className="tree-parents">
                  <A className="mini" to={`/person/${fam[0]}`}>
                    <b>{fam[1] || "Spouse"}</b>
                    <span>{fam[2] ? `Married ${yearLabel(fam[2])}` : "Spouse"}{fam[3] ? ` · ${fam[3]}` : ""}</span>
                  </A>
                </div>
              )}
              <div className="tree-kids">
                {fam[4].map((child) => <Mini key={child[0]} stub={child} />)}
              </div>
            </div>
          ))}
          {(!person.fam || person.fam.length === 0) && <p className="note">No spouse or children recorded.</p>}
        </div>
      </section>

      <section className="card" style={{ marginTop: 12 }}>
        <h2>Path to Helen</h2>
        {!open && (
          <button className="btn" type="button" onClick={() => void showPath()}>Show the steps</button>
        )}
        {open && steps && steps.length < 2 && <p>{cap(person.r || "No documented path to Helen in this file.")}</p>}
        {open && steps && steps.length >= 2 && steps[0]?.id !== homeId && (
          <p>The link does not reach Helen in a single chain. {cap(person.r)}</p>
        )}
        {open && steps && steps.length >= 2 && (
          <ol className="path">
            {visible.map((step, index) =>
              step ? (
                <li key={`${step.id}-${index}`}>
                  {step.edge && <div className="meta">→ {step.edge}</div>}
                  <A className="who" to={`/person/${step.id}`}>{step.name}</A>
                </li>
              ) : (
                <li key={`gap-${index}`} className="meta">… {steps.length - 8} more steps …</li>
              ),
            )}
          </ol>
        )}
      </section>
    </main>
  );
}
