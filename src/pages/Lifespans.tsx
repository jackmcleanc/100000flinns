import { useEffect, useRef, useState } from "react";
import { Kicker, Loading, PersonName } from "../ui";
import { centuryLabel, centuryTag, load } from "../lib";

type Row = [number, number, number, string];

const CENTURIES = [-1000, -500, 0, 500, 800, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900];

export default function Lifespans() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [century, setCentury] = useState(1600);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [offset, setOffset] = useState(0);
  const [hover, setHover] = useState<Row | null>(null);
  const rowsRef = useRef<Row[]>([]);
  const offsetRef = useRef(0);

  useEffect(() => {
    let live = true;
    setRows(null);
    setOffset(0);
    load<Row[]>(`/data/life/${centuryTag(century)}.json`)
      .then((data) => { if (live) { setRows(data); rowsRef.current = data; } })
      .catch(() => { if (live) { setRows([]); rowsRef.current = []; } });
    return () => { live = false; };
  }, [century]);

  useEffect(() => {
    offsetRef.current = offset;
    const canvas = canvasRef.current;
    const data = rowsRef.current;
    if (!canvas || !data) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#fffaf3";
    ctx.fillRect(0, 0, width, height);
    const start = century;
    const end = Math.max(century + 120, ...data.slice(0, 50).map((r) => r[1]), century + 100);
    const xOf = (year: number) => 48 + ((year - start) / (end - start)) * (width - 64);
    ctx.strokeStyle = "rgba(36,25,16,0.08)";
    ctx.fillStyle = "#5c4b3c";
    ctx.font = "12px Outfit, sans-serif";
    for (let y = start; y <= end; y += 20) {
      const x = xOf(y);
      ctx.beginPath();
      ctx.moveTo(x, 20);
      ctx.lineTo(x, height - 16);
      ctx.stroke();
      ctx.fillText(String(y), x + 2, 16);
    }
    const rowH = 7;
    const first = offset;
    const visible = Math.ceil((height - 36) / rowH);
    data.slice(first, first + visible).forEach((row, i) => {
      const y = 28 + i * rowH;
      ctx.strokeStyle = "rgba(124,47,42,0.75)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(xOf(row[0]), y);
      ctx.lineTo(xOf(row[1]), y);
      ctx.stroke();
    });
  }, [rows, offset, century]);

  const pick = (clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const y = clientY - rect.top;
    const index = offsetRef.current + Math.floor((y - 28) / 7);
    setHover(rowsRef.current[index] || null);
  };

  return (
    <main className="page">
      <Kicker>Time</Kicker>
      <h1>Lifespans</h1>
      <p className="deck">Each line is one person, from birth year to death year. Scroll to move through the century. Tap a line to open that life.</p>
      <div className="row">
        {CENTURIES.map((c) => (
          <button key={c} className={c === century ? "chip on" : "chip"} type="button" onClick={() => setCentury(c)}>{centuryLabel(c)}</button>
        ))}
      </div>
      {!rows && <Loading />}
      {rows && rows.length === 0 && <p className="note">No one in this century has both a birth year and a death year.</p>}
      {rows && rows.length > 0 && (
        <>
          <p className="note">{rows.length.toLocaleString("en-GB")} lives in the {centuryLabel(century)}.</p>
          <canvas
            ref={canvasRef}
            className="life-canvas"
            onMouseMove={(e) => pick(e.clientY)}
            onClick={() => { if (hover) window.history.pushState({}, "", `/person/${hover[2]}`), window.dispatchEvent(new PopStateEvent("popstate")); }}
          />
          <input
            type="range"
            min={0}
            max={Math.max(0, rows.length - 1)}
            value={offset}
            aria-label="Scroll through lives"
            onChange={(e) => setOffset(Number(e.target.value))}
            style={{ width: "100%", marginTop: 8 }}
          />
          {hover && (
            <p><PersonName id={hover[2]} name={hover[3]} /> <span className="meta">{hover[0]}–{hover[1]} · age {hover[1] - hover[0]}</span></p>
          )}
        </>
      )}
    </main>
  );
}
