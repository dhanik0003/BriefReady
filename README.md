# BriefReady

BriefReady turns real client requests into requirements, clarification questions and a versioned brief. Sign in with Google, create a project, paste the request, and run analysis. Review the evidence and open questions before approving and sharing a version.

## Services

| Workspace | Local address | Responsibility |
| --- | --- | --- |
| `frontend/` | `http://localhost:3000` | Next.js interface and same-origin forwarding of `/api/*` |
| `backend/` | `http://localhost:4000` | Next.js API service, Auth.js, Neon/PostgreSQL, Prisma, AI provider and brief generation |
| `packages/contracts/` | Shared package | Request schemas and public data types |

The web client talks to the frontend origin. The frontend forwards API and Auth.js requests to the backend, so browser session cookies and CSRF checks use the public frontend origin.

## Local setup

Use Node.js 22.18 or newer and run these commands from the repository root.

```sh
npm ci
cp frontend/.env.example frontend/.env
cp backend/.env.example backend/.env
```

1. Create a development branch in the [Neon Console](https://console.neon.tech/). In `backend/.env`, set `DATABASE_URL` to the pooled connection string and `DIRECT_URL` to the direct connection string for the same branch. Retain the TLS options from Neon.
2. Create a Google OAuth **Web application** client in the [Google Cloud Console](https://console.cloud.google.com/auth/clients). Register `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI. Add your account as a test user if the consent screen is in testing. Set `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` and `AUTH_SECRET` in `backend/.env`. Generate the latter with `openssl rand -base64 32`. Keep `AUTH_URL=http://localhost:3000`.
3. Configure one real AI provider in `backend/.env`. For OpenAI, set `AI_PROVIDER=openai`, `OPENAI_API_KEY` and `OPENAI_MODEL` to a chat model available to your key that supports JSON mode. The same pattern applies to Gemini and OpenRouter using their respective variables. Analysis submits the original request and its category to the selected provider.
4. Apply the initial migration to the development branch and start both services.

```sh
npm run db:deploy
npm run dev
```

Open [BriefReady](http://localhost:3000) and sign in. [Backend health](http://localhost:3000/api/health) checks that the frontend can reach the backend and reports whether auth and AI settings are present. A successful sign-in and project analysis verify the providers themselves.

Run each service separately with `npm run dev -w backend` and `npm run dev -w frontend`. Use `npm run db:dev` to create migrations after changing the schema in development.

## Deploy to Vercel

Import the same repository as **two Vercel projects**. Use the Next.js preset and Node.js 22 or newer. Enable source files outside the Root Directory so both projects can resolve the workspace dependency.

| Vercel project | Root Directory | Environment |
| --- | --- | --- |
| Backend | `backend` | Neon URLs, Auth.js settings, Google credentials and AI provider settings from `backend/.env.example` |
| Frontend | `frontend` | `BACKEND_URL=https://<backend-domain>` |

1. Decide the stable public frontend origin. Set that exact origin in the backend’s `AUTH_URL`. Register `https://<frontend-domain>/api/auth/callback/google` with Google.
2. Run `npm run db:deploy` once with `DIRECT_URL` pointing to the production branch. The Vercel builds generate the Prisma client without changing your database schema.
3. Deploy the backend, set its stable origin in the frontend’s `BACKEND_URL`, and deploy the frontend. If you change the backend origin, rebuild the frontend so the forwarding rule uses the new origin.
4. Open `https://<frontend-domain>/api/health`, then verify Google sign-in, a saved project, AI analysis, clarification, and approval. Open an approved share link in a private window and verify revocation from the authenticated workspace.

Use a separate backend, database branch, and OAuth callback for preview environments if you need authenticated previews. The frontend's public origin and the backend’s `AUTH_URL` must match. For distributed per-account AI rate limiting, set both Upstash REST variables in the backend. For platform setup, see the [Vercel monorepo guide](https://vercel.com/docs/monorepos/monorepo-faq).

## Docker and other Node hosting

After populating `backend/.env` and applying the database migration, run `docker compose up --build`. The frontend proxies to the backend over the Compose network.

On other Node hosting platforms, run `npm ci` from the workspace root and build each service with `npm run build -w backend` or `npm run build -w frontend`. Start each with the corresponding `npm run start -w …`; each server accepts the host's `PORT`. Supply `BACKEND_URL` to the frontend at build and runtime. Keep database, OAuth and AI secrets in the backend environment.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The authenticated persistence test requires the running local app, a disposable Neon branch, and a live AI configuration. Run `BRIEFREADY_TEST_DATABASE=disposable npm run test:persistence`. It creates two temporary accounts, verifies access isolation, tests a competing refinement, and checks share revocation and project deletion. It exercises the Google-backed session model using temporary database sessions. Use your browser to verify a real OAuth consent and callback.

## Email and password sign-in

Apply the migration with `npm run db:deploy`. Users can create an account or sign in with email and password at `/sign-in`. Google sign-in is available independently. An existing Google account must continue using Google.

## Hackathon judge access

Set `JUDGE_DEMO_ENABLED=true` on the backend and share the deployed frontend URL ending in `/judge`. Judges can also select **Judge demo login** on the sign-in page. Each visit opens an isolated sample project without credentials. Configure the database, Auth.js secret, public frontend URL, and AI provider on the backend. The optional Upstash connection applies shared demo sign-in and analysis limits. Disable the setting after judging.

## Round 3

See [ROUND3.md](ROUND3.md) for the additive migration, GitHub App setup, client invitation flow, scope changes, release checks and demo script. Apply the migration before the new backend starts serving requests.
