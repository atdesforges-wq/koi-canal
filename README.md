# Koi Canal

A maze-chase game. You are a koi in a garden's canals: eat every grain of rice, stay ahead of four snapping turtles, and eat a lotus to send them into their shells.

It plays like the arcade classics, but the name, characters, mazes, art and sounds are its own.

## Layout

| Path | What it is |
| --- | --- |
| `packages/engine` | All the rules, in plain TypeScript with no browser or Node code. Both apps use it as it is. |
| `apps/web` | The Next.js app: canvas drawing, controls, sound, and the score API. |
| `apps/mobile` | The iPhone and iPad app, made with Expo. |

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

Coolify can build this repository itself, and deploy again on each push to `main`:

1. **+ New**, choose this repository, and pick the **Dockerfile** build pack. Leave the base directory as `/`.
2. Set **Ports Exposes** to `3000`.
3. Under **Persistent Storage**, add a **Volume Mount** with the destination path `/data`. Without it, scores are lost at each deploy.
4. Add your domain and deploy.

If the server is too small to build, let it download the image instead. GitHub Actions tests each push to `main` and publishes `ghcr.io/atdesforges-wq/koi-canal:latest`. Choose **Docker Image** in step 1 and enter that name. The package has to be public on GitHub, or Coolify needs a login for `ghcr.io`.

No environment variables are needed: `PORT` (3000) and `DATA_DIR` (`/data`) are already set. The image has its own health check, on `/api/health`, which Coolify uses as long as the dashboard's **Healthcheck** is off. Run a single instance, because the scores are in one SQLite file.

## Score API

| Request | Result |
| --- | --- |
| `POST /api/runs` | Starts a ranked game: `{ runId, seed, rules }` |
| `POST /api/scores` | Takes `{ runId, name, inputs }` and returns `{ id, rank, score, scores }` |
| `GET /api/scores` | The top ten |
| `POST /api/scores/report` | Takes `{ id }` to report the name on a score, and returns `{ ok: true }` |
| `GET /api/health` | 200 when the database can be opened |

The client never sends a score. It sends the player's steering, and the server plays the game again from the seed it gave out and records what comes of it. That works because the engine is deterministic: integers only, its own random numbers, and 60 fixed steps a second. This stops made-up scores, though not a bot that plays well.

If you change the rules in `packages/engine`, raise `RULES_VERSION`. Clients with another version still play, but their games aren't ranked.

## Names on the score list

The server refuses offensive names (`apps/web/lib/names.ts`). Players can report the ones that get through, and a score is hidden once three different callers have reported it. To look after the list by hand, open the app's **Terminal** in Coolify and run:

```
node scores.mjs list          # every score, the hidden and reported ones first
node scores.mjs remove 12     # erases score 12 for good
node scores.mjs keep 12       # puts score 12 back, and later reports don't hide it
```

The [privacy policy](https://koi.tethadam.com/privacy) describes what is stored. Change `apps/web/app/privacy/page.tsx` when that changes.

## The iPhone and iPad app

`apps/mobile` is an Expo app that plays by the same rules (`@koi/engine`) and saves to the same score API. It has its own `package.json` and lockfile, and is not one of the root workspaces, so that React Native stays out of the web build. `src/scene.ts` there is `apps/web/lib/scene.ts` redrawn with React Native Skia, so change how something looks in both.

```
cd apps/mobile
npm install
npm run typecheck
npx expo start                                        # try it in Expo Go
npx eas-cli build -p ios --profile production --auto-submit   # to TestFlight
```

The app talks to `https://koi.tethadam.com`. Set `EXPO_PUBLIC_API_URL` to use another server.
