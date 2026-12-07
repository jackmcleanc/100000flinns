import { useEffect, useMemo, useRef, useState } from "react";
import { A, Kicker, Loading, PersonName, useLoad } from "../ui";
import { cap, loadPerson, type PersonRec, span } from "../lib";

type WikiRow = { u: string; s: string };
type MapPlace = [string, number, number, string];
type Category = "church" | "castle" | "ship" | "civic";

type Landmark = {
  id: string;
  placeName: string;
  lat: number;
  lng: number;
  category: Category;
  personId: number;
  personName: string;
  years: string;
  relation: string;
  bio: string;
  wikiUrl: string;
};

const KNOWN_LANDMARKS: { match: RegExp; name: string; lat: number; lng: number; category: Category }[] = [
  { match: /\bcanterbury cathedral|archbishop of canterbury\b/i, name: "Canterbury Cathedral", lat: 51.2798, lng: 1.0831, category: "church" },
  { match: /\bwestminster abbey\b/i, name: "Westminster Abbey", lat: 51.4993, lng: -0.1273, category: "church" },
  { match: /\byork minster|archbishop of york\b/i, name: "York Minster", lat: 53.9623, lng: -1.0819, category: "church" },
  { match: /\bst\.?\s*paul'?s cathedral|bishop of london\b/i, name: "St Paul's Cathedral", lat: 51.5138, lng: -0.0984, category: "church" },
  { match: /\bdurham cathedral|bishop of durham\b/i, name: "Durham Cathedral", lat: 54.7732, lng: -1.5764, category: "church" },
  { match: /\bwinchester cathedral|bishop of winchester\b/i, name: "Winchester Cathedral", lat: 51.0606, lng: -1.3131, category: "church" },
  { match: /\blincoln cathedral|bishop of lincoln\b/i, name: "Lincoln Cathedral", lat: 53.2344, lng: -0.5361, category: "church" },
  { match: /\bsalisbury cathedral|bishop of salisbury\b/i, name: "Salisbury Cathedral", lat: 51.0649, lng: -1.7975, category: "church" },
  { match: /\bely cathedral|bishop of ely\b/i, name: "Ely Cathedral", lat: 52.3986, lng: 0.2643, category: "church" },
  { match: /\bwells cathedral|bishop of bath and wells\b/i, name: "Wells Cathedral", lat: 51.2103, lng: -2.6435, category: "church" },
  { match: /\bnorwich cathedral|bishop of norwich\b/i, name: "Norwich Cathedral", lat: 52.6319, lng: 1.3011, category: "church" },
  { match: /\bgloucester cathedral|bishop of gloucester\b/i, name: "Gloucester Cathedral", lat: 51.8673, lng: -2.2466, category: "church" },
  { match: /\bworcester cathedral|bishop of worcester\b/i, name: "Worcester Cathedral", lat: 52.1886, lng: -2.2207, category: "church" },
  { match: /\bhereford cathedral|bishop of hereford\b/i, name: "Hereford Cathedral", lat: 52.0543, lng: -2.7159, category: "church" },
  { match: /\bexeter cathedral|bishop of exeter\b/i, name: "Exeter Cathedral", lat: 50.7225, lng: -3.5299, category: "church" },
  { match: /\bchester cathedral|bishop of chester\b/i, name: "Chester Cathedral", lat: 53.1917, lng: -2.8906, category: "church" },
  { match: /\bcarlisle cathedral|bishop of carlisle\b/i, name: "Carlisle Cathedral", lat: 54.8946, lng: -2.9388, category: "church" },
  { match: /\bpeterborough cathedral\b/i, name: "Peterborough Cathedral", lat: 52.5726, lng: -0.2392, category: "church" },
  { match: /\brochester cathedral|bishop of rochester\b/i, name: "Rochester Cathedral", lat: 51.389, lng: 0.5032, category: "church" },
  { match: /\bchichester cathedral|bishop of chichester\b/i, name: "Chichester Cathedral", lat: 50.8364, lng: -0.7807, category: "church" },
  { match: /\blichfield cathedral|bishop of lichfield\b/i, name: "Lichfield Cathedral", lat: 52.6855, lng: -1.8305, category: "church" },
  { match: /\bst\.?\s*albans cathedral|abbot of st\.?\s*albans\b/i, name: "St Albans Cathedral", lat: 51.7506, lng: -0.3422, category: "church" },
  { match: /\bst\.?\s*peter'?s basilica|vatican\b/i, name: "St Peter's Basilica, Vatican", lat: 41.9022, lng: 12.4539, category: "church" },
  { match: /\bnotre[- ]dame\b/i, name: "Notre-Dame de Paris", lat: 48.853, lng: 2.3499, category: "church" },
  { match: /\bsalt lake temple\b/i, name: "Salt Lake Temple", lat: 40.7704, lng: -111.8919, category: "church" },
  { match: /\bnauvoo temple\b/i, name: "Nauvoo Temple", lat: 40.5506, lng: -91.3845, category: "church" },
  { match: /\bkirtland temple\b/i, name: "Kirtland Temple", lat: 41.6251, lng: -81.3621, category: "church" },
  { match: /\btower of london\b/i, name: "Tower of London", lat: 51.5081, lng: -0.0759, category: "castle" },
  { match: /\bwindsor castle\b/i, name: "Windsor Castle", lat: 51.4839, lng: -0.6044, category: "castle" },
  { match: /\bhampton court\b/i, name: "Hampton Court Palace", lat: 51.4036, lng: -0.3378, category: "castle" },
  { match: /\bedinburgh castle\b/i, name: "Edinburgh Castle", lat: 55.9486, lng: -3.1999, category: "castle" },
  { match: /\bstirling castle\b/i, name: "Stirling Castle", lat: 56.1238, lng: -3.9478, category: "castle" },
  { match: /\bpalace of holyrood|holyroodhouse\b/i, name: "Palace of Holyroodhouse", lat: 55.9527, lng: -3.1723, category: "castle" },
  { match: /\bwarwick castle\b/i, name: "Warwick Castle", lat: 52.2795, lng: -1.585, category: "castle" },
  { match: /\balnwick castle\b/i, name: "Alnwick Castle", lat: 55.4156, lng: -1.7059, category: "castle" },
  { match: /\barundel castle\b/i, name: "Arundel Castle", lat: 50.8562, lng: -0.5536, category: "castle" },
  { match: /\bdover castle\b/i, name: "Dover Castle", lat: 51.1295, lng: 1.3235, category: "castle" },
  { match: /\bblenheim palace\b/i, name: "Blenheim Palace", lat: 51.8419, lng: -1.3614, category: "castle" },
  { match: /\bchatsworth house\b/i, name: "Chatsworth House", lat: 53.2275, lng: -1.6114, category: "castle" },
  { match: /\bhatfield house\b/i, name: "Hatfield House", lat: 51.7606, lng: -0.2091, category: "castle" },
  { match: /\bburghley house\b/i, name: "Burghley House", lat: 52.6427, lng: -0.4533, category: "castle" },
  { match: /\bhardwick hall\b/i, name: "Hardwick Hall", lat: 53.1677, lng: -1.3095, category: "castle" },
  { match: /\bcastle howard\b/i, name: "Castle Howard", lat: 54.1214, lng: -0.9058, category: "castle" },
  { match: /\blongleat\b/i, name: "Longleat House", lat: 51.1869, lng: -2.2738, category: "castle" },
  { match: /\bglamis castle\b/i, name: "Glamis Castle", lat: 56.6203, lng: -3.0029, category: "castle" },
  { match: /\bknole\b/i, name: "Knole House", lat: 51.266, lng: 0.2063, category: "castle" },
  { match: /\bhms victory\b/i, name: "HMS Victory (Portsmouth Historic Dockyard)", lat: 50.8018, lng: -1.1096, category: "ship" },
  { match: /\bmary rose\b/i, name: "Mary Rose Museum, Portsmouth", lat: 50.8022, lng: -1.1092, category: "ship" },
  { match: /\bcutty sark\b/i, name: "Cutty Sark, Greenwich", lat: 51.4829, lng: -0.0096, category: "ship" },
  { match: /\bmayflower\b/i, name: "Mayflower Steps, Plymouth", lat: 50.3662, lng: -4.1342, category: "ship" },
  { match: /\buniversity of oxford|oxford college|balliol|merton|new college|magdalen|christ church, oxford\b/i, name: "University of Oxford", lat: 51.7548, lng: -1.2544, category: "civic" },
  { match: /\buniversity of cambridge|trinity college, cambridge|king'?s college, cambridge|st john'?s college, cambridge\b/i, name: "University of Cambridge", lat: 52.2053, lng: 0.1218, category: "civic" },
  { match: /\beton college\b/i, name: "Eton College", lat: 51.4918, lng: -0.6088, category: "civic" },
  { match: /\bpalace of westminster|house of commons|house of lords\b/i, name: "Palace of Westminster", lat: 51.4995, lng: -0.1248, category: "civic" },
  { match: /\bbritish museum\b/i, name: "The British Museum", lat: 51.5194, lng: -0.127, category: "ship" },
  { match: /\broyal society\b/i, name: "The Royal Society, London", lat: 51.5059, lng: -0.1322, category: "civic" },
];

const IMPACT_RE =
  /\b(built|founded|erected|constructed|commissioned|endowed|cathedral|abbey|minster|castle|palace|manor|hall|museum|hms\s+\w+|ship|flagship|captain of|admiral|cardinal|archbishop|bishop of|dean of|abbot of|college|university|hospital)\b/i;

const CATEGORY_COLOR: Record<Category, string> = {
  church: "#7c2f2a",
  castle: "#a67c3d",
  ship: "#2c4d73",
  civic: "#2f4a3c",
};

const CATEGORY_LABEL: Record<Category, string> = {
  church: "Cathedrals & Abbeys",
  castle: "Castles & Houses",
  ship: "Ships & Museums",
  civic: "Universities & Civic",
};

function inferCategory(text: string): Category {
  if (/\b(hms\s+\w+|ship|flagship|vessel|navy|admiral|museum|dockyard)\b/i.test(text)) return "ship";
  if (/\b(cathedral|abbey|minster|church|chapel|cardinal|archbishop|bishop|abbot|temple|basilica)\b/i.test(text)) return "church";
  if (/\b(castle|palace|house|manor|hall|fortress|tower)\b/i.test(text)) return "castle";
  return "civic";
}

export default function Landmarks() {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const layerRef = useRef<import("leaflet").LayerGroup | null>(null);

  const { data: wiki, error: wikiErr } = useLoad<Record<string, WikiRow>>("/data/wiki.json");
  const { data: mapPlaces, error: placesErr } = useLoad<MapPlace[]>("/data/map/places.json");
  const [landmarks, setLandmarks] = useState<Landmark[] | null>(null);
  const [cat, setCat] = useState<"all" | Category>("all");
  const [picked, setPicked] = useState<Landmark | null>(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    if (!wiki || !mapPlaces) return;
    let live = true;

    const placeLookup = new Map<string, MapPlace>();
    for (const mp of mapPlaces) {
      placeLookup.set(mp[0].toLowerCase(), mp);
    }

    const matched: { id: number; wiki: WikiRow; known?: (typeof KNOWN_LANDMARKS)[number] }[] = [];
    for (const [idStr, row] of Object.entries(wiki)) {
      if (!row?.s) continue;
      const known = KNOWN_LANDMARKS.find((item) => item.match.test(row.s));
      if (known) {
        matched.push({ id: Number(idStr), wiki: row, known });
      } else if (IMPACT_RE.test(row.s) && matched.length < 180) {
        matched.push({ id: Number(idStr), wiki: row });
      }
    }

    Promise.all(matched.map((m) => loadPerson(m.id).catch(() => null))).then((recs) => {
      if (!live) return;
      const out: Landmark[] = [];
      for (let i = 0; i < matched.length; i++) {
        const m = matched[i];
        const rec: PersonRec | null = recs[i];
        if (!rec || rec.lv) continue;
        let lat: number | null = null;
        let lng: number | null = null;
        let placeName = "";
        let category: Category = inferCategory(m.wiki.s);

        if (m.known) {
          lat = m.known.lat;
          lng = m.known.lng;
          placeName = m.known.name;
          category = m.known.category;
        } else {
          const candidates = [rec.bp, rec.dp].filter(Boolean) as string[];
          for (const c of candidates) {
            const mp = placeLookup.get(c.toLowerCase());
            if (mp) {
              lat = mp[1];
              lng = mp[2];
              placeName = mp[0];
              break;
            }
          }
        }
        if (lat == null || lng == null) continue;
        out.push({
          id: `${m.id}-${placeName}`,
          placeName,
          lat,
          lng,
          category,
          personId: m.id,
          personName: rec.n,
          years: span(rec.b, rec.d),
          relation: rec.r || "",
          bio: m.wiki.s,
          wikiUrl: m.wiki.u,
        });
      }
      setLandmarks(out);
    });

    return () => {
      live = false;
    };
  }, [wiki, mapPlaces]);

  const visible = useMemo(() => {
    if (!landmarks) return [];
    return cat === "all" ? landmarks : landmarks.filter((item) => item.category === cat);
  }, [landmarks, cat]);

  useEffect(() => {
    if (!host.current || mapRef.current || !landmarks) return;
    let dead = false;
    (async () => {
      const leaflet = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      if (dead || !host.current) return;
      const L = leaflet.default;
      const map = L.map(host.current, { scrollWheelZoom: true, worldCopyJump: true }).setView([52.5, -1.5], 5);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 18,
      }).addTo(map);
      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerRef.current = group;
      setMapReady(true);
    })();
    return () => {
      dead = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [landmarks]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group || !mapReady) return;
    let live = true;
    (async () => {
      const L = (await import("leaflet")).default;
      if (!live) return;
      group.clearLayers();
      const bounds: import("leaflet").LatLngExpression[] = [];
      for (const item of visible) {
        const marker = L.circleMarker([item.lat, item.lng], {
          radius: 7,
          color: "#fffaf3",
          weight: 1.5,
          fillColor: CATEGORY_COLOR[item.category],
          fillOpacity: 0.9,
        });
        marker.bindTooltip(`${item.placeName} — ${item.personName}`, { direction: "top" });
        marker.on("click", () => setPicked(item));
        group.addLayer(marker);
        bounds.push([item.lat, item.lng]);
      }
      if (bounds.length) {
        map.fitBounds(bounds as import("leaflet").LatLngBoundsExpression, { padding: [28, 28], maxZoom: 7 });
      }
    })();
    return () => {
      live = false;
    };
  }, [visible, mapReady]);

  const error = wikiErr || placesErr;

  return (
    <main className="page">
      <Kicker>Places to visit</Kicker>
      <h1>Landmarks</h1>
      <p className="deck">
        Cathedrals, castles, historic houses, universities, ships, and museums shaped by your ancestors—places you can still visit today. Tap any pin on the map to see who was connected to it.
      </p>
      {error && <p className="empty">{error}</p>}
      {!landmarks && !error && <Loading label="Mapping ancestor landmarks…" />}
      {landmarks && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <button type="button" className={cat === "all" ? "chip on" : "chip"} onClick={() => setCat("all")}>
              All ({landmarks.length.toLocaleString("en-GB")})
            </button>
            {(["church", "castle", "ship", "civic"] as const).map((key) => {
              const count = landmarks.filter((item) => item.category === key).length;
              return (
                <button key={key} type="button" className={cat === key ? "chip on" : "chip"} onClick={() => setCat(key)}>
                  {CATEGORY_LABEL[key]} ({count})
                </button>
              );
            })}
          </div>
          <div className="map-wrap" style={{ height: 480, marginBottom: 16 }}>
            <div ref={host} style={{ height: "100%" }} />
            {picked && (
              <aside className="map-sheet" role="dialog" aria-label={picked.placeName}>
                <div className="row">
                  <button className="chip" type="button" onClick={() => setPicked(null)}>Close</button>
                </div>
                <Kicker>{CATEGORY_LABEL[picked.category]}</Kicker>
                <h2>{picked.placeName}</h2>
                <p className="who"><PersonName id={picked.personId} name={picked.personName} /></p>
                {picked.years && <p className="meta">{picked.years}</p>}
                {picked.relation && <p><strong>{cap(picked.relation)}</strong></p>}
                <p className="note">
                  {picked.bio}{" "}
                  <a href={picked.wikiUrl} target="_blank" rel="noreferrer">Read more on Wikipedia</a>
                </p>
                <A className="btn" to={`/person/${picked.personId}`}>Open their page</A>
              </aside>
            )}
          </div>
          <div className="stack">
            {visible.slice(0, 40).map((item) => (
              <article key={item.id} className="famous-card" onClick={() => {
                setPicked(item);
                mapRef.current?.setView([item.lat, item.lng], 11);
              }} style={{ cursor: "pointer" }}>
                <Kicker>{CATEGORY_LABEL[item.category]} · {item.placeName}</Kicker>
                <h2><PersonName id={item.personId} name={item.personName} /></h2>
                <p className="meta">{item.years || "Dates unknown"}{item.relation ? ` · ${cap(item.relation)}` : ""}</p>
                <p className="note">{item.bio}</p>
              </article>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
