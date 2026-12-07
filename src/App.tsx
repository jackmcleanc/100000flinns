import { useEffect, useState } from "react";
import { GoProvider, A } from "./ui";
import Home from "./pages/Home";
import MapPage from "./pages/MapPage";
import Famous from "./pages/Famous";
import Person from "./pages/Person";
import Generations from "./pages/Generations";
import Fan from "./pages/Fan";
import Stats from "./pages/Stats";
import Surnames from "./pages/Surnames";
import HistoryPage from "./pages/History";
import Lifespans from "./pages/Lifespans";
import Names from "./pages/Names";
import Homelands from "./pages/Homelands";
import Line from "./pages/Line";
import Christianity from "./pages/Christianity";
import Landmarks from "./pages/Landmarks";

const LINKS = [
  ["/", "Home"],
  ["/map", "Map"],
  ["/landmarks", "Landmarks"],
  ["/famous", "Famous Flinns"],
  ["/fan", "Ancestor fan"],
  ["/generations", "Generations"],
  ["/line", "Longest line"],
  ["/stats", "Stats"],
  ["/surnames", "Surnames"],
  ["/names", "First names"],
  ["/homelands", "Homelands"],
  ["/history", "World history"],
  ["/lifespans", "Lifespans"],
  ["/christianity", "Christianity"],
] as const;

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#541e1c" stroke="#a67c3d" strokeWidth="1.6" />
      <path d="M20 31V17" stroke="#e7d3ae" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M20 22C16.5 21 13.8 18.6 12.6 15.2" fill="none" stroke="#e7d3ae" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M20 22C23.5 21 26.2 18.6 27.4 15.2" fill="none" stroke="#e7d3ae" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M20 17C18.2 14.4 17.8 12.2 18.2 10.4" fill="none" stroke="#e7d3ae" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M20 17C21.8 14.4 22.2 12.2 21.8 10.4" fill="none" stroke="#e7d3ae" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12.2" cy="14.2" r="2.2" fill="#e7d3ae" />
      <circle cx="27.8" cy="14.2" r="2.2" fill="#e7d3ae" />
      <circle cx="17.8" cy="9.8" r="2" fill="#a67c3d" />
      <circle cx="22.2" cy="9.8" r="2" fill="#a67c3d" />
      <circle cx="20" cy="31" r="2" fill="#a67c3d" />
    </svg>
  );
}

export default function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (to: string) => {
    if (to !== window.location.pathname) window.history.pushState({}, "", to);
    setPath(to);
    setMore(false);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    const titles: Record<string, string> = {
      "/": "100,000 Flinns",
      "/map": "Time-travel map · 100,000 Flinns",
      "/landmarks": "Landmarks · 100,000 Flinns",
      "/famous": "Famous Flinns",
      "/fan": "Ancestor fan · 100,000 Flinns",
      "/generations": "Completeness · 100,000 Flinns",
      "/line": "Longest line · 100,000 Flinns",
      "/stats": "Statistics · 100,000 Flinns",
      "/surnames": "Surnames · 100,000 Flinns",
      "/names": "First names · 100,000 Flinns",
      "/homelands": "Homelands · 100,000 Flinns",
      "/history": "In world history · 100,000 Flinns",
      "/lifespans": "Lifespans · 100,000 Flinns",
      "/christianity": "Christianity · 100,000 Flinns",
    };
    document.title = titles[path] || (path.startsWith("/person/") ? "A relative · 100,000 Flinns" : "100,000 Flinns");
  }, [path]);

  let page = <Home />;
  if (path === "/map") page = <MapPage />;
  else if (path === "/landmarks") page = <Landmarks />;
  else if (path === "/famous") page = <Famous />;
  else if (path === "/fan") page = <Fan />;
  else if (path === "/generations") page = <Generations />;
  else if (path === "/line") page = <Line />;
  else if (path === "/stats") page = <Stats />;
  else if (path === "/surnames") page = <Surnames />;
  else if (path === "/names") page = <Names />;
  else if (path === "/homelands") page = <Homelands />;
  else if (path === "/history") page = <HistoryPage />;
  else if (path === "/lifespans") page = <Lifespans />;
  else if (path === "/christianity" || path === "/lds") page = <Christianity />;
  else if (path.startsWith("/person/")) {
    const id = Number(path.split("/")[2]);
    page = Number.isFinite(id) ? <Person id={id} /> : <Home />;
  } else if (path !== "/") {
    page = (
      <main className="page">
        <h1>Page not in the archive</h1>
        <A to="/" className="btn">Back home</A>
      </main>
    );
  }

  return (
    <GoProvider go={go}>
      <a className="skip" href="#content">Skip to content</a>
      <header className="topbar">
        <A to="/" className="brand">
          <BrandMark />
          <strong><span className="brand-num">100,000</span> Flinns</strong>
        </A>
        <nav className="desktop-nav" aria-label="Primary">
          {LINKS.map(([href, label]) => (
            <A key={href} to={href} className={path === href ? "active" : ""}>{label}</A>
          ))}
        </nav>
      </header>
      <div id="content">{page}</div>
      <nav className="bottom-nav" aria-label="Mobile">
        <A to="/" className={path === "/" ? "active" : ""}><Icon d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />Home</A>
        <A to="/map" className={path === "/map" ? "active" : ""}><Icon d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z M12 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />Map</A>
        <A to="/famous" className={path === "/famous" ? "active" : ""}><Icon d="M12 3l2.2 6.4H21l-5.4 4 2 6.6L12 16.8 6.4 20l2-6.6L3 9.4h6.8z" />People</A>
        <A to="/fan" className={path === "/fan" ? "active" : ""}><Icon d="M12 20c4-4 6-8 6-12a6 6 0 0 0-12 0c0 4 2 8 6 12z" />Tree</A>
        <button type="button" onClick={() => setMore(true)} aria-expanded={more}><Icon d="M4 7h16M4 12h16M4 17h16" />More</button>
      </nav>
      {more && (
        <>
          <div className="sheet-backdrop" onClick={() => setMore(false)} />
          <nav className="sheet" aria-label="All sections">
            <h2>The rooms</h2>
            {LINKS.map(([href, label]) => (
              <A key={href} to={href} className={path === href ? "active" : ""}>{label}</A>
            ))}
          </nav>
        </>
      )}
    </GoProvider>
  );
}
