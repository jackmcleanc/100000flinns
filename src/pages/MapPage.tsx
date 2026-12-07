import { useEffect, useRef, useState } from "react";
import { A, Kicker, Loading, PersonName, WikiNote } from "../ui";
import { cap, centuryLabel, centuryTag, load, span, yearLabel } from "../lib";

type Place = [string, number, number, string];
type MapPerson = [number, string, string, number | null, number | null, number | null, string, string, string, string];
type Century = { p: [number, number, number, number, MapPerson[]?][]; f: [number, number, number][] };
type CenturyStat = {
  people: number;
  b: number;
  d: number;
  m: number;
  countries: [string, number][];
  other: number;
  surname?: string;
  sn?: number;
  life?: number;
};
type Sheet = { place: string; people: MapPerson[]; focus: number | null };

const KIND: Record<string, string> = { b: "Born", d: "Died", m: "Married" };
const COUNTRY_COLORS = ["#7c2f2a", "#a67c3d", "#2f4a3c", "#541e1c", "#8d6840", "#c4b49a"];

function CenturyPanel({
  label,
  stat,
  open,
  onToggle,
}: {
  label: string;
  stat: CenturyStat | null;
  open: boolean;
  onToggle: () => void;
}) {
  const rows = stat ? [...stat.countries, ["Other", stat.other] as [string, number]].filter((row) => row[1] > 0) : [];
  const max = Math.max(1, ...rows.map((row) => row[1]));
  return (
    <aside className="map-stats">
      <button className="map-stats-toggle" type="button" aria-expanded={open} onClick={onToggle}>
        <span>{label || "This century"}</span>
        <strong>{stat ? `${stat.people.toLocaleString("en-GB")} on the map` : "Century totals"}</strong>
      </button>
      <div className={open ? "map-stats-body open" : "map-stats-body"}>
        <p className="kicker">{label}</p>
        {!stat && <p className="note">No mapped events in this century.</p>}
        {stat && (
          <>
            <p className="map-stat-people"><b>{stat.people.toLocaleString("en-GB")}</b> people with a mapped event</p>
            <div className="map-countries">
              {rows.map(([name, count], index) => (
                <div className="map-country" key={name}>
                  <span>{name}</span>
                  <span className="bar-track">
                    <span style={{ width: `${(100 * count) / max}%`, background: COUNTRY_COLORS[Math.min(index, COUNTRY_COLORS.length - 1)] }} />
                  </span>
                  <b>{count.toLocaleString("en-GB")}</b>
                </div>
              ))}
            </div>
            <p className="meta">{stat.b.toLocaleString("en-GB")} births · {stat.m.toLocaleString("en-GB")} marriages · {stat.d.toLocaleString("en-GB")} deaths</p>
            {stat.surname && <p>Most common surname: <strong>{stat.surname}</strong> <span className="meta">({stat.sn?.toLocaleString("en-GB")})</span></p>}
            {stat.life != null && <p>Average lifespan: <strong>{stat.life}</strong> years</p>}
          </>
        )}
      </div>
    </aside>
  );
}

export default function MapPage() {
  const host = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const clusterRef = useRef<{ clearLayers: () => void; addLayer: (layer: unknown) => void } | null>(null);
  const [meta, setMeta] = useState<{ centuries: number[]; note: string } | null>(null);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<"all" | "birth" | "death" | "marriage">("all");
  const [flowsOn, setFlowsOn] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [century, setCentury] = useState<Century | null>(null);
  const [centuryStats, setCenturyStats] = useState<Record<string, CenturyStat> | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const openRef = useRef<(place: string, people: MapPerson[]) => void>(() => {});
  openRef.current = (place, people) => {
    setPlaying(false);
    const unique: MapPerson[] = [];
    const seen = new Set<string>();
    for (const person of people) {
      const key = `${person[0]}:${person[2]}:${person[3]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(person);
      if (unique.length >= 24) break;
    }
    setSheet({ place, people: unique, focus: unique.length === 1 ? 0 : null });
  };
  const flowsRef = useRef<Century["f"]>([]);
  const placesRef = useRef<Place[]>([]);
  const flowsOnRef = useRef(true);

  useEffect(() => {
    flowsOnRef.current = flowsOn;
  }, [flowsOn]);

  useEffect(() => {
    let live = true;
    Promise.all([
      load<{ centuries: number[]; note: string }>("/data/map/meta.json"),
      load<Place[]>("/data/map/places.json"),
      load<Record<string, CenturyStat>>("/data/map/century-stats.json"),
    ]).then(([m, p, stats]) => {
      if (!live) return;
      setMeta(m);
      setPlaces(p);
      setCenturyStats(stats);
      placesRef.current = p;
      const modern = m.centuries.findIndex((c) => c >= 1800);
      setIndex(modern >= 0 ? modern : Math.max(0, m.centuries.length - 1));
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!host.current || mapRef.current || !places) return;
    let dead = false;
    let raf = 0;
    (async () => {
      const leaflet = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      await import("leaflet.markercluster/dist/MarkerCluster.css");
      await import("leaflet.markercluster/dist/MarkerCluster.Default.css");
      await import("leaflet.markercluster");
      if (dead || !host.current) return;
      const L = leaflet.default;
      const map = L.map(host.current, { scrollWheelZoom: true, worldCopyJump: true }).setView([52.5, -1.5], 5);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 18,
      }).addTo(map);
      const cluster = (L as unknown as { markerClusterGroup: (o: object) => import("leaflet").Layer & { on: Function; clearLayers: () => void; addLayer: (layer: unknown) => void } }).markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 46,
        spiderfyOnMaxZoom: true,
        zoomToBoundsOnClick: false,
      });
      cluster.on("clusterclick", (event: { layer: { getAllChildMarkers: () => { flinnPeople?: MapPerson[]; flinnPlace?: string }[] } }) => {
        const people: MapPerson[] = [];
        let place = "";
        for (const marker of event.layer.getAllChildMarkers()) {
          if (!place && marker.flinnPlace) place = marker.flinnPlace;
          people.push(...(marker.flinnPeople || []));
        }
        openRef.current(place || "These places", people);
      });
      map.addLayer(cluster);
      mapRef.current = map;
      clusterRef.current = cluster;
      setMapReady(true);
      const canvas = canvasRef.current;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const draw = () => {
        if (!canvas || !mapRef.current) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, rect.width, rect.height);
        if (!flowsOnRef.current) return;
        const t = reduced ? 0 : performance.now() / 1000;
        const plist = placesRef.current;
        for (const [a, b, n] of flowsRef.current.slice(0, 180)) {
          const pa = plist[a];
          const pb = plist[b];
          if (!pa || !pb) continue;
          const p1 = map.latLngToContainerPoint([pa[1], pa[2]]);
          const p2 = map.latLngToContainerPoint([pb[1], pb[2]]);
          const mx = (p1.x + p2.x) / 2;
          const my = (p1.y + p2.y) / 2;
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.hypot(dx, dy) || 1;
          const lift = Math.min(90, len * 0.22);
          const cx = mx - (dy / len) * lift;
          const cy = my + (dx / len) * lift;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.quadraticCurveTo(cx, cy, p2.x, p2.y);
          ctx.strokeStyle = "rgba(124, 47, 42, 0.45)";
          ctx.lineWidth = Math.min(5, 1 + Math.log2(n + 1));
          ctx.setLineDash(reduced ? [] : [7, 12]);
          ctx.lineDashOffset = reduced ? 0 : -((t * 36) % 80);
          ctx.stroke();
        }
        if (!reduced && flowsOnRef.current) raf = requestAnimationFrame(draw);
      };
      map.on("move zoom resize", draw);
      raf = requestAnimationFrame(draw);
    })();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [places]);

  useEffect(() => {
    if (!meta) return;
    const start = meta.centuries[index];
    if (start == null) return;
    let live = true;
    load<Century>(`/data/map/${centuryTag(start)}.json`).then((data) => {
      if (!live) return;
      setCentury(data);
      flowsRef.current = data.f;
    });
    return () => {
      live = false;
    };
  }, [meta, index]);

  useEffect(() => {
    const map = mapRef.current;
    const cluster = clusterRef.current;
    if (!map || !cluster || !places || !century) return;
    let live = true;
    (async () => {
      const L = (await import("leaflet")).default;
      if (!live) return;
      cluster.clearLayers();
      const bounds: import("leaflet").LatLngExpression[] = [];
      for (const row of century.p) {
        const count = mode === "birth" ? row[1] : mode === "death" ? row[2] : mode === "marriage" ? row[3] : row[1] + row[2] + row[3];
        if (!count) continue;
        const place = places[row[0]];
        if (!place) continue;
        const marker = L.circleMarker([place[1], place[2]], {
          radius: Math.max(4, Math.min(22, 3 + Math.sqrt(count))),
          color: "#541e1c",
          weight: 1,
          fillColor: mode === "death" ? "#2f4a3c" : mode === "marriage" ? "#a67c3d" : "#7c2f2a",
          fillOpacity: 0.82,
        });
        const wanted = mode === "birth" ? "b" : mode === "death" ? "d" : mode === "marriage" ? "m" : "";
        const named = (row[4] || []).filter((person) => !wanted || person[2] === wanted);
        const dot = marker as unknown as { flinnPeople?: MapPerson[]; flinnPlace?: string };
        dot.flinnPeople = named;
        dot.flinnPlace = place[0];
        marker.on("click", () => openRef.current(place[0], named));
        marker.bindTooltip(`${place[0]} · ${count.toLocaleString("en-GB")}`, { direction: "top" });
        cluster.addLayer(marker);
        bounds.push([place[1], place[2]]);
      }
      if (bounds.length) map.fitBounds(bounds as import("leaflet").LatLngBoundsExpression, { padding: [24, 24], maxZoom: 6 });
    })();
    return () => {
      live = false;
    };
  }, [century, mode, places, mapReady]);

  useEffect(() => {
    if (!playing || !meta) return;
    const id = window.setInterval(() => {
      setIndex((value) => (value + 1) % meta.centuries.length);
    }, 1100);
    return () => window.clearInterval(id);
  }, [playing, meta]);

  const start = meta?.centuries[index];

function PersonNote({ person, place }: { person: MapPerson; place: string }) {
  const [id, name, kind, year, born, died, rel, title, parents, spouse] = person;
  const event = `${KIND[kind] || "Recorded"} here${year != null ? ` in ${yearLabel(year)}` : ""}`;
  const life = born != null || died != null ? (died == null && born != null ? `Born ${yearLabel(born)}` : span(born, died)) : "";
  return (
    <div>
      <p className="kicker">{title || "A relative"}</p>
      <p className="who"><PersonName id={id} name={name} /></p>
      {life && <p className="meta">{life}</p>}
      <p>{event}{place ? `, ${place}` : ""}.</p>
      {rel && <p><strong>{cap(rel)}</strong></p>}
      <WikiNote id={id} />
      {parents && <p className="meta">Parents: {parents}</p>}
      {spouse && <p className="meta">Spouse: {spouse}</p>}
      <A className="btn" to={`/person/${id}`}>Open their page</A>
    </div>
  );
}

  return (
    <main className="page">
      <Kicker>Places</Kicker>
      <h1>Time-travel map</h1>
      <p className="deck">Births, marriages and deaths, century by century. Arcs follow people from where they were born to where they died.</p>
      {!meta || !places ? <Loading label="Unfolding the map…" /> : null}
      <div className="card">
        <div className="slider-row">
          <button className="btn" type="button" onClick={() => setPlaying((v) => !v)} disabled={!meta}>
            {playing ? "Pause" : "Play"}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(0, (meta?.centuries.length || 1) - 1)}
            value={index}
            aria-label="Century"
            onChange={(event) => {
              setPlaying(false);
              setIndex(Number(event.target.value));
            }}
          />
          <strong>{start == null ? "…" : centuryLabel(start)}</strong>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          {(["all", "birth", "death", "marriage"] as const).map((item) => (
            <button key={item} className={mode === item ? "chip on" : "chip"} type="button" onClick={() => setMode(item)}>
              {item === "all" ? "All events" : item[0].toUpperCase() + item.slice(1)}
            </button>
          ))}
          <button className={flowsOn ? "chip on" : "chip"} type="button" onClick={() => setFlowsOn((v) => !v)}>
            Migration arcs
          </button>
        </div>
      </div>
      <div className="map-layout">
      <div className="map-wrap">
        <div ref={host} style={{ height: "100%" }} />
        <canvas ref={canvasRef} className="mig-canvas" />
        {sheet && (
          <aside className="map-sheet" role="dialog" aria-label={sheet.place}>
            <div className="row">
              {sheet.focus != null && sheet.people.length > 1 && (
                <button className="chip" type="button" onClick={() => setSheet({ ...sheet, focus: null })}>List</button>
              )}
              <button className="chip" type="button" onClick={() => setSheet(null)}>Close</button>
            </div>
            <h2>{sheet.place}</h2>
            {sheet.focus == null && (
              <ul className="map-people">
                {sheet.people.map((person, i) => (
                  <li key={`${person[0]}-${person[2]}-${i}`}>
                    <div className="map-person">
                      <strong><PersonName id={person[0]} name={person[1]} /></strong>
                      <button type="button" onClick={() => setSheet({ ...sheet, focus: i })}>
                        <span>{KIND[person[2]] || "Recorded"}{person[3] != null ? ` ${yearLabel(person[3])}` : ""}{person[6] ? ` · ${person[6]}` : ""}</span>
                      </button>
                    </div>
                  </li>
                ))}
                {sheet.people.length === 0 && <li className="note">No named people for this view.</li>}
              </ul>
            )}
            {sheet.focus != null && sheet.people[sheet.focus] && (
              <PersonNote person={sheet.people[sheet.focus]} place={sheet.place} />
            )}
          </aside>
        )}
      </div>
      <CenturyPanel
        label={start == null ? "" : centuryLabel(start)}
        stat={start == null ? null : centuryStats?.[String(start)] || null}
        open={statsOpen}
        onToggle={() => setStatsOpen((value) => !value)}
      />
      </div>
    </main>
  );
}
