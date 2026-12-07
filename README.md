# 100,000 Flinns

A static family archive measured from Helen Flinn Cryer. The site is built from a RootsMagic GEDCOM. Living relatives stay in the tree under a public name only: **Living Flinn**, or a first name. Their dates and places are not published. Helen is named, and nothing else about her is published.

## Build from the GEDCOM

Put the export at `source/flinns.ged` (this path is gitignored). Then:

```bash
npm install
npm run build
npm run preview
```

`npm run build` runs `python3 scripts/build_data.py` and then `vite build`.

- Data only: `npm run data`
- Site only, using the JSON already in `public/data`: `npm run build:site`
- Dev server: `npm run dev`

The gazetteer used at build time is cached in `gazetteer/` (GeoNames cities with population over 5,000, country names, and admin-1 codes). Resolved place matches are written to `gazetteer/match-cache.json`.

## What the preprocessor writes

`public/data/` holds sharded person records, search indexes, map centuries, and the precomputed pages (fan, generations, stats, surnames, history, lifespans, names, homelands, calendar). The browser never downloads the GEDCOM.

## Host on Vercel

1. Push this repo.
2. In Vercel, import the Origin repository.
3. Framework preset: Vite.
4. Build command: `npm run build:site`
5. Output directory: `dist`

Do not use `npm run build` on Vercel. That command expects `source/flinns.ged`, which is intentionally not in git.

After the site has a public URL, change the Open Graph image tags in `index.html` from `/og.png` to the absolute URL `https://YOUR_DOMAIN/og.png`. WhatsApp only shows the preview image when `og:image` is absolute. The image itself is `public/og.png`, titled “100,000 Flinns”.

## Privacy

Anyone born before 1945 is treated as dead and shown with dates and places. A person born in 1945 or later with no death record is treated as living, as is an undated close relative of a living person. Living people remain in person pages, the fan, the direct line, search, and relationship paths. Dates, places, and full surnames (except the label “Living Flinn”) are omitted for them. Helen is named only. FamilySearch ids and LDS ordinance dates are never written out.
