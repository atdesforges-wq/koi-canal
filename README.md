# Koi Canal

A maze-chase game. You are a koi in a garden's canals: eat every grain of rice, stay ahead of four snapping turtles, and eat a lotus to send them into their shells.

It plays like the arcade classics, but the name, characters, mazes, art and sounds are its own.

## Layout

| Path | What it is |
| --- | --- |
| `packages/engine` | All the rules, in plain TypeScript with no browser or Node code. The iOS app can use it as it is. |
| `apps/web` | The Next.js app: canvas drawing, controls, sound, and the score API. |

## Run it

Needs Node 22.13 or later.

```
npm install
npm run dev        # http://localhost:3000
npm test
npm run typecheck
```

Scores go into a SQLite file in `apps/web/data`. Set `DATA_DIR` to keep it somewhere else.

## Deploy on Coolify

Each push to `main` runs the tests, then GitHub Actions builds the image and publishes it as `ghcr.io/atdesforges-wq/koi-canal:latest`. The server only downloads it, so a small one is enough.

1. **+ New**, choose **Docker Image**, and enter `ghcr.io/atdesforges-wq/koi-canal:latest`.
2. Set **Ports Exposes** to `3000`.
3. Under **Persistent Storage**, add a **Volume Mount** with the destination path `/data`. Without it, scores are lost at each deploy.
4. Add your domain and deploy. Redeploy to pick up a newer image.

The package has to be public on GitHub, or Coolify needs a login for `ghcr.io`. No environment variables are needed: `PORT` (3000) and `DATA_DIR` (`/data`) are already set.

The image has its own health check, on `/api/health`. Coolify uses it as long as the dashboard's **Healthcheck** is off. Run a single instance, because the scores are in one SQLite file.

On a server with at least 2 cores you can have Coolify build the repository itself instead, with the **Dockerfile** build pack.

## Score API

| Request | Result |
| --- | --- |
| `POST /api/runs` | Starts a ranked game: `{ runId, seed, rules }` |
| `POST /api/scores` | Takes `{ runId, name, inputs }` and returns `{ id, rank, score, scores }` |
| `GET /api/scores` | The top ten |
| `GET /api/health` | 200 when the database can be opened |

The client never sends a score. It sends the player's steering, and the server plays the game again from the seed it gave out and records what comes of it. That works because the engine is deterministic: integers only, its own random numbers, and 60 fixed steps a second. This stops made-up scores, though not a bot that plays well.

If you change the rules in `packages/engine`, raise `RULES_VERSION`. Clients with another version still play, but their games aren't ranked.

## The iOS app, later

An Expo app for iPhone and iPad would go in `apps/mobile`. It can use `@koi/engine` directly (`RecordedGame`, `steer`, `step`) and the same score API. `apps/web/lib/scene.ts` shows how everything is drawn, and needs a version for a native canvas such as React Native Skia.
