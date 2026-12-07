export const SHARD = 250;

const mem = new Map<string, Promise<unknown>>();

export function load<T>(url: string): Promise<T> {
  let pending = mem.get(url) as Promise<T> | undefined;
  if (!pending) {
    pending = fetch(url).then((res) => {
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return res.json() as Promise<T>;
    });
    mem.set(url, pending);
  }
  return pending;
}

export type Stub =
  | [number, string]
  | [number, string, number | null, number | null];

export type Fam = [number | null, string, number | null, string | null, Stub[]];

export type PersonRec = {
  i: number;
  n: string;
  s: string;
  r: string;
  home?: number;
  lv?: number;
  b?: number;
  d?: number;
  ba?: number;
  bp?: string;
  dp?: string;
  bc?: string;
  dc?: string;
  bm?: number;
  chr?: number;
  t?: string;
  e?: string;
  anc?: number;
  f?: Stub;
  m?: Stub;
  fam?: Fam[];
};

export type Summary = {
  title: string;
  home: { id: number; name: string };
  people: number;
  families: number;
  hiddenLiving: number;
  linkedToHelen: number;
  directAncestors: number;
  yearMin: number | null;
  yearMax: number | null;
  countries: number;
  births: number;
  marriages: number;
  geocodedPlaces: number;
  famous: number;
  famousTiers: Record<string, number>;
  curated: number;
  residenceEvents: number;
  shard: number;
  includesLiving?: boolean;
  spotlight: null | {
    i: number;
    n: string;
    y: number | null;
    d?: number | null;
    r: string;
    e: string;
    t: string;
    c?: string;
  };
  earliest: { i: number; n: string; y: number; p: string; r: string }[];
  exportNote: string;
};

export type CalEvent = {
  i: number;
  i2?: number;
  n: string;
  k: "born" | "married";
  y: number | null;
  p: string;
};

export function yearLabel(y?: number | null): string {
  if (y == null) return "";
  if (y < 0) return `${-y} BC`;
  return String(y);
}

export function span(b?: number | null, d?: number | null): string {
  if (b == null && d == null) return "";
  return `${b != null ? yearLabel(b) : "?"}–${d != null ? yearLabel(d) : "?"}`;
}

export function cap(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function centuryStart(year: number): number {
  if (year >= 0) return Math.floor(year / 100) * 100;
  return -((Math.floor((-year - 1) / 100) + 1) * 100);
}

export function centuryLabel(start: number): string {
  if (start >= 0) return `${start}s`;
  return `${-start}–${-(start + 99)} BC`;
}

export function centuryTag(start: number): string {
  return start < 0 ? `m${-start}` : String(start);
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function prettyDay(key: string): string {
  const [m, d] = key.split("-").map(Number);
  if (!m || !d) return key;
  return `${d} ${MONTHS[m - 1]}`;
}

export function todayKey(date = new Date()): string {
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function nearestDay(keys: string[], target: string): string | null {
  if (!keys.length) return null;
  if (keys.includes(target)) return target;
  const doy = (k: string) => {
    const [m, d] = k.split("-").map(Number);
    return (m - 1) * 31 + d;
  };
  const t = doy(target);
  let best = keys[0];
  let bestDist = 999;
  for (const k of keys) {
    let dist = Math.abs(doy(k) - t);
    dist = Math.min(dist, 372 - dist);
    if (dist < bestDist) {
      bestDist = dist;
      best = k;
    }
  }
  return best;
}

export const COUNTRY_COLORS: Record<string, string> = {
  England: "#7c2f2a",
  Scotland: "#2c4d73",
  Wales: "#b84a39",
  Ireland: "#3e7a42",
  "Northern Ireland": "#5c8a7a",
  France: "#1f4e86",
  Normandy: "#3d6ea5",
  Francia: "#4a5a8a",
  Germany: "#b0893e",
  Prussia: "#8d7340",
  Spain: "#c4652e",
  Italy: "#8b5a8e",
  Portugal: "#b56576",
  Netherlands: "#c9843a",
  Belgium: "#a85a3c",
  Switzerland: "#8d4a4a",
  Austria: "#9a4038",
  Denmark: "#a33b45",
  Norway: "#3a5f82",
  Sweden: "#3e6e90",
  Iceland: "#4d7d8c",
  Poland: "#8a4d5c",
  Hungary: "#7a6240",
  Czechia: "#7d5b48",
  Russia: "#5c3e52",
  Greece: "#3a6a96",
  Turkey: "#a85c38",
  "United States": "#3a5688",
  Canada: "#8d3e3e",
  Australia: "#c47a2c",
  "South Africa": "#d49b38",
  China: "#8a3434",
  "Holy Roman Empire": "#7a5c2e",
  "Roman Empire": "#8a4634",
  "Byzantine Empire": "#6a3e6a",
  "United Kingdom": "#6d463c",
};

export function countryColor(name?: string): string {
  if (!name) return "#cbbfae";
  return COUNTRY_COLORS[name] || "#8d7b6a";
}

export const EDGE: Record<string, string> = {
  f: "father",
  m: "mother",
  s: "son",
  d: "daughter",
  c: "child",
  h: "husband",
  w: "wife",
  u: "spouse",
  "?": "relative",
};

export async function loadPerson(id: number, shard = SHARD): Promise<PersonRec | null> {
  const rows = await load<PersonRec[]>(`/data/people/${Math.floor(id / shard)}.json`);
  return rows.find((row) => row.i === id) ?? null;
}

const nameShard = new Map<number, Promise<string[]>>();

export function loadNameShard(shard: number, size = SHARD): Promise<string[]> {
  let pending = nameShard.get(shard);
  if (!pending) {
    pending = load<string[]>(`/data/nm/${shard}.json`);
    nameShard.set(shard, pending);
  }
  return pending;
}

export async function lookupNames(ids: number[], size = SHARD): Promise<(id: number) => string> {
  const shards = [...new Set(ids.map((id) => Math.floor(id / size)))];
  const pairs = await Promise.all(
    shards.map(async (shard) => [shard, await loadNameShard(shard, size)] as const),
  );
  const table = new Map(pairs);
  return (id: number) => table.get(Math.floor(id / size))?.[id % size] ?? "…";
}

export function stubYears(stub?: Stub): string {
  if (!stub || stub.length < 4) return "";
  const b = stub[2];
  const d = stub[3];
  if (b == null && d == null) return "";
  return span(b, d);
}

export function formatCount(n: number): string {
  return n.toLocaleString("en-GB");
}
