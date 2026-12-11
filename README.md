# AA LLM Benchmarking

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![Built with Wrangler](https://img.shields.io/badge/built%20with-Wrangler-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/wrangler/)
[![CI](https://github.com/dromerosm/aa-llm-benchmarking/actions/workflows/ci.yml/badge.svg)](https://github.com/dromerosm/aa-llm-benchmarking/actions/workflows/ci.yml)
[![Live site](https://img.shields.io/badge/live-llm--benchmarks.diegoromero.es-2ea44f)](https://llm-benchmarks.diegoromero.es)

A Cloudflare Worker application that visualizes LLM plus speech, image, and video benchmark data from the [Artificial Analysis](https://artificialanalysis.ai/) API.

**Live:** https://llm-benchmarks.diegoromero.es

The project serves a static frontend from Cloudflare Assets and keeps model retrieval behind an internal Worker-to-Worker service binding. The browser does not call the upstream-backed data service directly.

## What This Project Includes

- `Leaderboard` view with filtering, sorting, pagination, and expandable metrics
- `Intelligence Timeline` view with an SVG scatter plot by release date and intelligence
- `Speech, Image, Video & Music` view aggregating the Artificial Analysis free API media endpoints, with links to the Artificial Analysis model pages or source leaderboards
- Cloudflare Worker runtime entrypoint for public asset handling
- Internal models Worker reachable only through a service binding
- Wrangler configuration for local development and deployment
- Edge caching and in-isolate memory caching for normalized API responses
- A cron trigger refreshes upstream data every 6 hours; visitor requests never call the Artificial Analysis API
- Durable Object coordination to cap upstream requests at 80 per UTC day, inside the Artificial Analysis free tier quota
- Durable Object pacing to keep at least 3 seconds between upstream API requests
- Security hardening through response headers, secret handling, and method restrictions
- CSP headers that stay compatible with Cloudflare challenge and analytics script injection
- Google Analytics 4 measurement (`G-B8118TCBQY`) on every HTML page, loaded from `public/analytics.js`
- `robots.txt` and `sitemap.xml` served from `public/`

## Cloudflare Architecture

This project is designed for Cloudflare Workers with static assets and a private internal data service:

- Static files are served from `public/`
- Public request handling runs in `src/worker.js`
- Internal upstream retrieval runs in `src/models-worker.js`
- The public Worker serves frontend assets through the `ASSETS` binding
- The public Worker fetches LLM and media payloads from the internal Worker through the `MODELS_SERVICE` service binding
- The internal Worker owns the Artificial Analysis API key, edge cache, and upstream budget Durable Object
- `/api/models` is intentionally not exposed publicly

Key runtime files:

- [src/worker.js](src/worker.js)
- [src/models-worker.js](src/models-worker.js)
- [src/model-service.js](src/model-service.js)
- [src/media-service.js](src/media-service.js)
- [src/shared-cache.js](src/shared-cache.js)
- [src/security.js](src/security.js)
- [src/upstream-budget.js](src/upstream-budget.js)
- [wrangler.jsonc](wrangler.jsonc)
- [wrangler.models.jsonc](wrangler.models.jsonc)

## Requirements

- Node.js 18 or newer
- npm
- A valid Artificial Analysis API key
- A Cloudflare account for deployment

## Installation

```bash
npm ci
```

Wrangler is installed as a project dev dependency and is used for local development and deployment.

## Local Development

Cloudflare recommends storing local Worker secrets in `.dev.vars` or `.env`. This project requires `API_KEY_AA`.

1. Install dependencies:

```bash
npm ci
```

2. Create your local secrets file and add your Artificial Analysis API key:

```bash
cp .dev.vars.example .dev.vars
```

```env
API_KEY_AA="your_artificial_analysis_api_key"
```

3. Start the local Cloudflare Worker runtime:

```bash
npm run dev
```

Wrangler serves static assets from `public/`, runs the public Worker from `src/worker.js`, and connects it to `src/models-worker.js` through a local service binding on:

- `http://localhost:8787/`
- `http://localhost:8787/evolution`
- `http://localhost:8787/speech-image-video`

4. Verify the public routes:

```bash
curl -I http://localhost:8787/
curl -I http://localhost:8787/evolution
curl -I http://localhost:8787/speech-image-video
curl -I http://localhost:8787/api/models
```

Expected:

- `/` returns `200`
- `/evolution` returns `200`
- `/speech-image-video` returns `200`
- `/api/models` returns `404` (intentionally not exposed publicly)

## Deploying to Cloudflare

Log in to Cloudflare if needed:

```bash
npx wrangler login
```

Set the production secret on the internal models Worker:

```bash
npx wrangler secret put API_KEY_AA -c wrangler.models.jsonc
```

Deploy:

```bash
npm run deploy
```

`npm run deploy` now runs a Lighthouse check against `/` and `/evolution` before pushing the Workers to Cloudflare.

Wrangler will deploy:

- the internal models Worker first
- the public Worker second
- the static assets in `public/`
- the custom domain `llm-benchmarks.diegoromero.es`

Production URLs:

- `https://llm-benchmarks.diegoromero.es/`
- `https://llm-benchmarks.diegoromero.es/evolution`
- `https://llm-benchmarks.diegoromero.es/speech-image-video`

## Cloudflare Security Deployment

The production recommendations from [SECURITY.md](SECURITY.md) for:

1. WAF managed rules
2. Rate limiting for a public data endpoint if you reintroduce one

are implemented as Terraform infrastructure in:

- [infra/cloudflare/README.md](infra/cloudflare/README.md)
- [infra/cloudflare/main.tf](infra/cloudflare/main.tf)

This adds:

- zone-level Cloudflare Managed Ruleset execution
- zone-level Cloudflare OWASP Core Ruleset execution
- optional zone-level rate limiting for `GET` and `HEAD` requests to `/api/models`

Basic workflow:

```bash
cd infra/cloudflare
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform plan
terraform apply
```

Important:

- If you already manage Cloudflare rulesets for the target zone, import and reconcile them before applying Terraform.
- The default WAF configuration assumes a paid Cloudflare plan because it uses the Cloudflare Managed Ruleset and OWASP Core Ruleset.

## Available Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `wrangler dev -c wrangler.jsonc -c wrangler.models.jsonc` | Run the public Worker and the private models Worker together in local development. |
| `npm start` | `wrangler dev -c wrangler.jsonc -c wrangler.models.jsonc` | Alias for local development. |
| `npm run lighthouse` | `node ./scripts/run-lighthouse-check.mjs` | Run Lighthouse against `/` and `/evolution`, starting `wrangler dev` automatically if needed. |
| `npm run deploy` | `wrangler deploy -c wrangler.models.jsonc --secrets-file .env && wrangler deploy -c wrangler.jsonc` | Deploy the internal models Worker first and then the public Worker. |
| `npm run deploy:public` | `wrangler deploy -c wrangler.jsonc` | Deploy only the public Worker. |
| `npm run deploy:models` | `wrangler deploy -c wrangler.models.jsonc --secrets-file .env` | Deploy only the private models Worker with secrets. |
| `npm run types` | `wrangler types -c wrangler.jsonc -c wrangler.models.jsonc` | Generate Cloudflare runtime types from both Worker configs. |

## Project Structure

```text
.
├── .github/              # CI workflow, issue/PR templates, Dependabot
├── public/               # Static frontend served from Cloudflare Assets
│   ├── index.html
│   ├── evolution.html
│   ├── speech-image-video.html
│   ├── app.js
│   ├── evolution.js
│   ├── speech-image-video.js
│   ├── analytics.js      # Google Analytics 4 configuration
│   ├── theme.js
│   ├── styles.css
│   ├── robots.txt
│   ├── sitemap.xml
│   └── favicon.ico
├── src/                  # Worker runtime code
│   ├── model-service.js
│   ├── media-service.js
│   ├── models-worker.js  # Internal models Worker
│   ├── error.js
│   ├── security.js
│   ├── shared-cache.js   # Read path and scheduled refresh
│   ├── upstream-budget.js
│   └── worker.js         # Public Worker entrypoint
├── infra/cloudflare/     # Terraform for WAF and rate limiting
├── scripts/              # Lighthouse check
├── .dev.vars.example
├── AGENTS.md
├── CONTRIBUTING.md
├── LICENSE
├── README.md
├── SECURITY.md
├── package.json
├── wrangler.jsonc        # Public Worker config
├── wrangler.dev.jsonc    # Local dev overrides
└── wrangler.models.jsonc # Internal models Worker config
```

## Application Routes

| Route | Method | Description |
| --- | --- | --- |
| `/` | `GET` | Main leaderboard page. |
| `/evolution` | `GET` | Timeline chart page. |
| `/speech-image-video` | `GET` | Aggregated speech, image, and video page. |
| `/api/models` | `GET`, `HEAD` | Intentionally unavailable from the public Worker and returns `404`. |

All other non-asset or unsupported methods return the appropriate Worker response status.

## Upstream API

The app reads the free tier of the Artificial Analysis Data API v2. The legacy
`/api/v2/data/*` endpoints are retired on November 4, 2026
([migration guide](https://artificialanalysis.ai/data-api/migrate-v2-data)).

| Data | Endpoint |
| --- | --- |
| Language models | `/api/v2/language/models/free` (paginated, 200 models per page) |
| Text to image | `/api/v2/media/text-to-image/models/free` |
| Image editing | `/api/v2/media/image-editing/models/free` |
| Text to speech | `/api/v2/media/text-to-speech/models/free` |
| Speech to speech | `/api/v2/media/speech-to-speech/models/free` |
| Speech to text | `/api/v2/media/speech-to-text/models/free` |
| Text to video | `/api/v2/media/text-to-video/models/free` |
| Image to video | `/api/v2/media/image-to-video/models/free` |
| Text to video with audio | `/api/v2/media/text-to-video-audio/models/free` |
| Image to video with audio | `/api/v2/media/image-to-video-audio/models/free` |
| Music, instrumental | `/api/v2/media/music/instrumental/models/free` |
| Music, with vocals | `/api/v2/media/music/with-vocals/models/free` |

All requests send `API_KEY_AA` in the `x-api-key` header. Free keys get 100
requests per 24-hour window, shared by every key in the same account scope. A
full refresh costs one request per language model page (4 in December 2026) plus
one per media endpoint (11).

The free responses leave out some fields the legacy API sent:

- language models: per-benchmark scores (GPQA, MMLU-Pro, LiveCodeBench, HLE,
  SciCode, MATH-500, AIME), the Math index, and the blended price
- media models: rank, appearances, release date, and category breakdowns; speech to text and music entries also have no slug

The Worker rebuilds the 3:1 blended price from input and output prices and
ranks each media leaderboard by ELO. The other fields are no longer shown.

Speed and latency come from `performance_v3` (`mean_output_tokens_per_second`,
`mean_time_to_first_token_seconds`, `mean_time_to_first_answer_token_seconds`).
The older `performance` object returns null from December 10, 2026. The v3
values average the run medians of each benchmark workload over the past 5 days
([methodology](https://artificialanalysis.ai/methodology/performance-benchmarking)),
so they are not directly comparable with the old medians. `performance_v3` is
null when a model has no measurements in the latest window.

The free tier returns `artificial_analysis_coding_index` as null for every
model, so the app no longer shows a Coding column.

## Data Model

The internal models Worker returns normalized upstream data shaped for the frontend and injects it into the HTML payload served by the public Worker:

```json
{
  "apiStatus": 200,
  "apiTier": "free",
  "intelligenceIndexVersion": 5,
  "refreshedAt": "2026-10-30T13:52:07.019Z",
  "models": [
    {
      "id": "uuid",
      "slug": "gpt-5-4-nano",
      "name": "GPT-5.4 nano (xhigh)",
      "creatorId": "uuid",
      "creator": "OpenAI",
      "releaseDate": "2026-03-17",
      "intelligence": 44,
      "priceBlended": 0.463,
      "priceInput": 0.2,
      "priceOutput": 1.25,
      "outputSpeed": 157.828,
      "latency": 2.444,
      "firstAnswerToken": 2.444,
      "detailsUrl": "https://artificialanalysis.ai/models/gpt-5-4-nano"
    }
  ],
  "cache": {
    "hit": true,
    "layer": "edge",
    "persistent": true,
    "expiresAt": "2026-10-30T19:52:07.019Z"
  }
}
```

Notes:

- Missing upstream values are normalized to `null`
- `detailsUrl` points to the public Artificial Analysis model page
- `priceBlended` is computed as `(3 × priceInput + priceOutput) / 4`
- `cache.layer` can be `memory`, `edge`, `shared`, `network`, `stale-edge`, `stale-memory`, or `stale-shared`

## Caching Strategy

Upstream data is refreshed on a schedule, not by visitors:

- a cron trigger on the internal Worker runs every 15 minutes (`*/15 * * * *` in `wrangler.models.jsonc`)
- each run asks the `UpstreamBudgetCoordinator` Durable Object how old the stored payload is, and only calls Artificial Analysis when it is 6 hours old, so the model list and the media leaderboards refresh about 4 times a day each
- a failed refresh is retried on the next run, 15 minutes later
- the refreshed payload is stored in the Durable Object, which is the single copy shared by every data center
- upstream requests are capped at `80` per UTC day and paced at least 3 seconds apart; a full refresh of both payloads uses 15 requests, so four refreshes a day use about 60 and leave room for local development inside the free quota of 100

Visitor requests only read, in this order:

1. In-isolate memory cache
2. Cloudflare Cache API (`caches.default`) of the data center
3. The payload stored in the Durable Object (`shared`), which is then written to the two layers above

Copies stay valid for 6 hours 30 minutes after a refresh, so the next refresh lands before they expire. If the scheduled refresh keeps failing, requests serve the newest stale copy (`stale-shared`, `stale-edge`, or `stale-memory`) and ask the Durable Object again every 5 minutes. Right after the first deployment, before the first scheduled run, requests return `503`.

To trigger the scheduled handler locally, run `npm run dev -- --test-scheduled` and open `http://127.0.0.1:8787/__scheduled`. Each run that is due spends upstream quota.

Important Cloudflare note:

- Cache API entries are not globally replicated between data centers in the same way as tiered caching
- the edge cache is only a local copy; the Durable Object holds the shared one

This behavior is based on Cloudflare’s Cache API and Workers cache guidance:

- [Configuration - Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/)
- [How the Cache works](https://developers.cloudflare.com/workers/reference/how-the-cache-works/)
- [Static Assets](https://developers.cloudflare.com/workers/static-assets/)

## Security Hardening

This refactor includes:

- secret-based API key handling through Wrangler and Worker bindings
- no committed runtime secrets
- a private service binding between the public Worker and the internal models Worker
- `workers_dev: false` on the internal models Worker so it is not reachable on a public `workers.dev` URL
- `404` for the former public `/api/models` route
- `GET` and `HEAD` restriction on the internal models endpoint
- `405` responses for unsupported methods
- security headers for HTML and API responses
- CSP for HTML responses
- `noopener noreferrer` on external links
- sanitized upstream values before HTML injection paths
- generic upstream failure responses with generated error IDs instead of leaking raw upstream response bodies

See [SECURITY.md](SECURITY.md) for the full security analysis.

## Security Headers

The Worker applies these defensive headers:

- `Content-Security-Policy`
- `Cross-Origin-Opener-Policy`
- `Cross-Origin-Resource-Policy`
- `Permissions-Policy`
- `Referrer-Policy`
- `Strict-Transport-Security` on HTTPS
- `X-Content-Type-Options`
- `X-Frame-Options`

One deliberate tradeoff remains:

- `style-src` allows `'unsafe-inline'`

Reason:

- the current UI uses runtime style updates for tooltip positioning and interaction states

If you want a stricter CSP later, the next step is to refactor those DOM style writes away from inline style updates.

## Analytics

Every HTML page loads Google Analytics 4 (measurement ID `G-B8118TCBQY`, the shared diegoromero.es property). The page includes the same-origin `public/analytics.js`, which configures GA4 with IP anonymization, Google signals off, and ad personalization signals off. It adds the `gtag.js` loader from `www.googletagmanager.com` only when the host is `diegoromero.es` or one of its subdomains, so local and preview builds send nothing to GA4. Nothing is loaded until the visitor accepts the cookie notice that `analytics.js` shows; rejecting, or never choosing, keeps GA4 off. The choice is shared by every diegoromero.es site for 12 months, and the footer's "Cookie settings" link reopens the notice. Returning visitors who accepted get the loader after the first scroll, click or key press, an idle moment (3.5 s at most) or the page being hidden, so it stays off the critical path. The same file runs on every diegoromero.es site; only the measurement ID and host pattern change. The cookie policy is at https://diegoromero.es/en/cookies/.

To exclude your own visits, open any page once with `?internal=1`. The flag is stored in `localStorage` and those hits are tagged `traffic_type: internal`, which the GA4 "Internal Traffic" data filter drops. Open a page with `?internal=0` to clear it.

The CSP allows only the Google hosts GA4 needs; see [SECURITY.md](SECURITY.md#third-party-analytics).

## Frontend Features

### Leaderboard

The main view includes:

- summary cards
- a top-5 model panel
- sortable table
- creator, price, search, and scored-only filters
- expandable secondary metrics
- pagination

### Intelligence Timeline

The timeline view includes:

- creator multi-select
- a time range combo with 7 days, 30 days, 3 months, 6 months, Max, and Custom
- From and To date inputs, plus a range bar under the chart with a histogram of releases; drag the window or its edges to zoom in time
- scroll on the chart to zoom the dates, drag to pan, and double-click to show all dates; the Y axis refits to the visible points
- all of these controls share one date window, so they always agree
- search and minimum intelligence filters
- priced-only toggle
- interactive labels and tooltip
- PNG export of the current chart view
- SVG chart rendering without external charting libraries

### Speech, Image, Video & Music

The media view includes:

- one aggregated table across text to image, image editing, text to speech, speech to speech, speech to text, text and image to video (with and without audio), and instrumental and vocal music
- a headline score per leaderboard: ELO for the arenas, Big Bench Audio for speech to speech, and AA-WER (lower is better) for speech to text
- model-name links to the Artificial Analysis model page for text to speech, and to the source leaderboard for the other endpoints, which have no per-model pages
- endpoint and creator filters
- one leader card per leaderboard family
- sortable ELO and rank columns, with rank computed from the headline score inside each endpoint
- expandable columns for modality, CI95, and the extra speech to speech scores (Full-Duplex-Bench, τ-Voice)
- pagination

## Validation

Recommended local validation:

```bash
npm ci
cp .dev.vars.example .dev.vars
# add API_KEY_AA
npm run dev
```

Then check:

```bash
curl -I http://localhost:8787/
curl -I http://localhost:8787/evolution
curl -I http://localhost:8787/speech-image-video
curl -I http://localhost:8787/api/models
```

Expected:

- `/` => `200`
- `/evolution` => `200`
- `/speech-image-video` => `200`
- `/api/models` => `404`

And open:

- `http://localhost:8787/`
- `http://localhost:8787/evolution`
- `http://localhost:8787/speech-image-video`

`npm run lighthouse` launches the system Google Chrome (or Chromium) through `chrome-launcher`, so Chrome must be installed.

Terraform configuration for WAF and rate limiting was added, but it was not applied from this environment because that requires your Cloudflare zone credentials and state ownership decisions for rulesets.

## Troubleshooting

### `wrangler dev` fails because a secret is missing

Set local secrets in `.dev.vars` or use Wrangler secrets in a deployed environment.

### The page renders but upstream data is missing

Common causes:

- invalid `API_KEY_AA` on the internal models Worker
- upstream Artificial Analysis outage or rate limit
- outbound network issue
- the scheduled refresh is failing; check the internal Worker logs for `Scheduled refresh failed` or `Scheduled refresh skipped`
- the shared daily upstream refresh budget was exhausted before the next UTC reset
- the public Worker could not reach the `MODELS_SERVICE` binding

### The timeline shows fewer models than the table

This is expected. The timeline only plots models with both:

- `releaseDate`
- `intelligence`

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the
workflow and [AGENTS.md](AGENTS.md) for repository conventions. For security
issues, follow the private reporting process in [SECURITY.md](SECURITY.md).

## Attribution

This project depends on Artificial Analysis data and methodology.

References:

- https://artificialanalysis.ai/
- https://artificialanalysis.ai/leaderboards/models
- https://artificialanalysis.ai/methodology
- https://artificialanalysis.ai/api-reference

The Artificial Analysis name and logo are trademarks of Artificial Analysis and
are used here only for attribution. This repository does not redistribute the
official brand kit. To obtain the official logos and brand assets, see the
[Artificial Analysis website](https://artificialanalysis.ai/).

## License

This project is licensed under the [MIT License](LICENSE).
