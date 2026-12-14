# 100,000 Flinns

A static family archive measured from Helen Flinn Cryer. The site is built from a RootsMagic GEDCOM. Living relatives stay in the tree under a public name only: **Living Flinn**, or a first name. Their dates and places are not published. Helen is named, and nothing else about her is published.

Live site: https://100000-flinns.pages.dev (Cloudflare Pages project `100000-flinns`).

## Two ways to build

**1. Site only (what CI does).** Uses the generated JSON already committed in `public/data/`. No GEDCOM needed.

```bash
npm ci
npm run build:site      # vite build -> dist/
npm run preview         # local preview
npm run dev             # dev server
```

**2. Regenerate the data from the GEDCOM.** This needs the raw GEDCOM, which is **not in git** (it contains living people's details; `*.ged` is gitignored).

| What | Path | Read by |
|---|---|---|
| Flinn RootsMagic GEDCOM (mum's side) | `source/flinns.ged` (copy of `/workspace/flinns/flinns.ged` on Jack's box) | `scripts/build_data.py`, `scripts/places_family.py`, `scripts/wiki_summaries.py` |

```bash
mkdir -p source && cp /path/to/flinns.ged source/flinns.ged
npm ci
npm run build           # python3 scripts/build_data.py && vite build
```

Other scripts (run with `python3 scripts/<name>.py` after `build_data.py`):

- `scripts/build_data.py`: GEDCOM parsing, privacy rules, person shards, map centuries, fan, generations, line, history, calendar, etc. Writes `public/data/`.
- `scripts/places_family.py`: the Family Places page data (`public/data/places-family.json`), exact and nearby (about 10-15 miles) matches for the places that matter to the family.
- `scripts/wiki_summaries.py`: Wikipedia/Wikidata summaries (`gazetteer/wiki-summaries.json`).
- `scripts/dedup_famous.py`: de-duplicates the famous-relatives list.

The gazetteer used at build time is in `gazetteer/` (GeoNames cities over 5,000 population, country names, admin-1 codes). Resolved place matches are cached in `gazetteer/match-cache.json`.

## Deploy (Cloudflare Pages)

Production deploys run from GitHub Actions (workflow file, see below) on every push to `main`. It runs `npm ci && npm run build:site` and then:

```bash
npx wrangler pages deploy dist --project-name 100000-flinns --branch main
```

**Activation note:** the workflow lives at `ci/deploy.yml` because the GitHub token on the AI box lacks the `workflow` scope and GitHub refuses pushes that touch `.github/workflows/`. To activate it, run `gh auth refresh -h github.com -s workflow` (browser sign-in as jackmcleanc), then `mkdir -p .github/workflows && git mv ci/deploy.yml .github/workflows/deploy.yml && git commit -am 'Activate deploy workflow' && git push`. Until then, deploy by hand with the commands above.

Repo secrets: `CLOUDFLARE_API_TOKEN` (Pages edit permission) and `CLOUDFLARE_ACCOUNT_ID`. To deploy by hand, export both and run the commands above. SPA routing comes from `public/_redirects`.

Cloudflare's own dashboard Git integration is not used (it would need the Cloudflare GitHub app installed from Jack's GitHub account). Actions is the route.

## What the preprocessor writes

`public/data/` holds sharded person records, search indexes, map centuries, and the precomputed pages (fan, generations, stats, surnames, history, names, homelands, calendar, line, places-family). The browser never downloads the GEDCOM.

## Privacy

Anyone born before 1945 is treated as dead and shown with dates and places. A person born in 1945 or later with no death record is treated as living, as is an undated close relative of a living person. Living people remain in person pages, the fan, the direct line, search, and relationship paths. Dates, places, and full surnames (except the label "Living Flinn") are omitted for them. Helen is named only. FamilySearch ids and LDS ordinance dates are never written out.
