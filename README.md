# Live Polling & Q&A

A web application for interactive student orientation sessions. It lets a host create questions, share a QR code, manage separate workspaces, collect answers and present results on a shared screen without requiring manual collection.

## Interface

![Participant join view](docs/screenshots/participant-view.png)

*Participant join view — archived interface, cropped for privacy.*

### Host dashboard

![Host dashboard with demo questions and responses](docs/screenshots/host-dashboard.jpg)

*Source-derived private demo with fictional questions and responses.*

### Projector view

![Projector view showing a sample poll and its results](docs/screenshots/projector-view.jpg)

*Sample poll: “Which topic interests you most?” with 20 fictional responses.*

## How it works

```mermaid
flowchart TD
    A[Host creates a workspace and questions] --> B[Share participant QR code]
    B --> C[Students join and answer]
    C --> D[API validates and stores responses]
    D --> E[(Cloudflare D1)]
    E --> F[Projector displays aggregate results]
    E --> G[Host moderates and exports CSV]
    A --> H[Optional question media]
    H --> I[(Cloudflare R2)]
```

The host controls when questions open and close. Participant and display views periodically fetch room state, keeping the screens in sync. Participants can revise answers, send reactions or give ratings; the host can adjust presentation and results settings.

## Project structure

| Path | Purpose |
| --- | --- |
| `app/page.tsx` | Participant view: join, answer and react |
| `app/host/page.tsx` | Host dashboard: workspaces, questions, ratings and moderation |
| `app/display/page.tsx` | Presentation view: questions and aggregate results |
| `app/api/` | Participant, host, display, media and export endpoints |
| `lib/room.ts` | Room state and database queries |
| `lib/host.ts` | Host access and session cookie |
| `components/results.tsx` | Poll, word, numeric and rating visualizations |
| `db/schema.ts`, `drizzle/` | Database schema and migrations |

## Run locally

You need Node.js 22.13+ and pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
cp .dev.vars.example .dev.vars
# Edit .dev.vars to set a unique HOST_CODE for your local demo.
pnpm run build

# Initialize an empty local database (run once per fresh database).
for migration in drizzle/*.sql; do
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js \
    d1 execute DB --local --config dist/server/wrangler.json \
    --persist-to .wrangler/state --file "$migration"
done

pnpm start
```

Open the localhost URL printed by Wrangler. Use `/` for the participant, `/host` for the host and `/display` for the presentation. Use the configured host code to log in. The main workspace starts with example questions on a fresh database.

## Technology

React, TypeScript, Vinext/Next.js-style routing, Cloudflare Workers, D1 (SQLite), R2 object storage, Drizzle ORM and Tailwind CSS.

## Notes

This is a source-only portfolio export of the event application. It contains schema migrations and example prompts, not event participants, their responses or uploaded media. The Sites project ID and deployment-specific bindings have been removed; the local binding names are retained. The original framework setup is kept so the app can be developed locally. Polling is used instead of WebSockets. Before deploying independently, configure your own database and bucket, create a strong host code and review data retention and access controls.
