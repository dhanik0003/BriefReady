# BriefReady · Round 3 release guide

## Release order

1. Review the additive migration in `backend/prisma/migrations/20261215000000_round3/migration.sql`. Test on a disposable Neon branch first. The migration adds a nullable repository ID to Project and creates ClientAccess, Assignment, Feedback, Proposal, GitConnection and TaskExport. Existing owners, approval flags, analyses, shares and authentication tables remain in place. Proposal decisions are a version-checked JSON log. Exports are unique by project, stable requirement key and repository ID.
2. Keep the existing backend environment settings. For each target, verify that DATABASE_URL and DIRECT_URL point at the same intended database. Run `npm ci` then `npm run db:deploy` at the repository root with that target's credentials. The backend Prisma configuration reads DIRECT_URL. Do not use reset or migrate dev on production. Deployment builds only generate the client. The new backend requires the migration, even for existing projects.
3. Configure GitHub on the backend as described below. For local development use AUTH_URL=http://localhost:3000 on the backend and BACKEND_URL=http://localhost:4000 on the frontend. Run `npm run dev` from the root. Keep the existing Google callback at /api/auth/callback/google. The frontend proxies API calls to the backend.
4. For Vercel, use the canonical public frontend origin for AUTH_URL. Set BACKEND_URL on the frontend to the stable backend origin. Keep Neon, Gemini, Auth.js, Google, GitHub and optional Upstash credentials on the backend. Use JUDGE_DEMO_ENABLED=true only during judging. Keep existing project roots and build settings. After verifying the target database migration and configuration, push main. Check that both projects show the new commit as Ready and Current. If either integration skips the commit, deploy that same commit in the affected project. Test /api/health through the frontend, followed by the demo below. Roll back both application deployments if necessary, leaving the additive tables intact.

## GitHub App

Create a GitHub App under Developer settings. Use the frontend as homepage. Register the matching callback URLs, using separate app registrations if desired.

- Local development uses http://localhost:3000/github/callback
- Production uses https://briefready-frontend-pi.vercel.app/github/callback if this remains the canonical frontend. Change the host if AUTH_URL changes.
- Disable webhooks and automatic user authorization during installation. Enable expiring user tokens. Grant repository Issues read and write and the required read-only Metadata permission. No Contents write access is needed. Make the app installable by the intended judges. Install only on selected test repositories with Issues enabled.
- Set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_APP_SLUG and GITHUB_TOKEN_ENCRYPTION_KEY on the backend. Use the App slug from its public URL and a separate 64-character hex secret generated with `openssl rand -hex 32`. Keep the key stable across deployments. Do not commit keys. No private key or GitHub login provider is required.
- Select GitHub tasks, install the app, then explicitly connect the current workspace. State and PKCE bind the callback to the current account. Reconnect after expiration. Disconnect clears the stored connection across that user's projects. Remove the GitHub authorization or installation in GitHub settings to revoke upstream access as well.
- Without configuration the owner can preview issues. Enter acceptance criteria where missing. Review the entire issue before publishing, especially on public repositories. Only confirmed requirements with evidence and no open conflict qualify. Source links require owner authentication. A published issue does not create a public share link.

## Demonstration and live verification

1. Open /judge in one browser. The labeled campus sample includes an owner-approved starting version. Separately test creating a project and running live Gemini analysis with an ordinary account.
2. Under Client review invite a second person's Google email. Copy the private link into another browser profile, sign in with the matching Google identity and accept. An existing Google user should sign in again to record verification. Password login alone does not verify an email. Verify a wrong account, a revoked link and a replayed invitation all fail.
3. Answer the registration question with “Anyone can browse. Only signed-in students may register.” Comment on CSV export. Refresh decisions in the owner window, resolve the comment, incorporate the answer and request review of the new version. Reload /reviews in the client browser, approve that version and sign in again to verify the decision. The owner can still independently approve and publish a share using the existing owner workflow.
4. Refresh decisions. In GitHub tasks select a disposable repository, choose a requirement, review the draft and criteria, then confirm. Open the issue and check the version link. Refresh, verify the export history and confirm that the same requirement cannot create another issue. Disconnect and verify the BriefReady login still works.
5. Under Scope changes compare “Add QR attendance tracking. Add a waitlist. Keep the existing deadline.” Review the advisory impacts. Accept QR tracking and defer the waitlist. Preview, confirm and compare versions in History. Check that the older approval remains and the new draft requires fresh sign-off. Assign the new version, approve it as the client, then export only the new task. Revoke the client and confirm access disappears after refresh.
6. Test Google sign-in after a judge session and again in a clean browser. Check the profile email and that the judge project remains isolated. Verify manual login, an owner share and share revocation.

## Verification scope and limitations

Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. For the integration suite export DATABASE_URL for a disposable migrated database in the shell and run `BRIEFREADY_TEST_DATABASE=disposable npm run test:round3`. It creates temporary accounts, intercepts external API calls and deletes its own records. Never point it at production. For Playwright, install Chromium with `npx playwright install chromium`. With a disposable database, the same DATABASE_URL for the app and runner, and a configured AI provider, run `BRIEFREADY_TEST_DATABASE=disposable npm run test:e2e`. The two-browser test uses seeded verified sessions. Live OAuth consent and real issue creation require the manual checks above.

The scope workspace uses the latest version and requires owner approval or at least one named client approval. It blocks stale writes. Deferred changes stay in history. Recompare them against the latest approved baseline after applying a request. The explicit-removal guard uses English wording. Exact quote checks cannot establish semantic accuracy. Review model interpretations, manually edited brief sections and dependency suggestions before approval. Issue batches support up to five tasks. The label picker loads the first 100 labels. A failed request can be retried. A pending reservation must age 90 seconds before recovery. An ambiguous failure searches up to 1,000 recent issues for a matching marker. When no match is found the reservation remains under reconciliation to avoid a duplicate. Deleted markers or requests that never reached GitHub may need manual investigation. Judge data persists after sign-out.

## Acceptance matrix

Numbers follow sections 4, 5 and 6 of the supplied brief. Verified refers to exercised service logic with Prisma on isolated PostgreSQL using PGlite. GitHub and Gemini responses were intercepted in tests. Browser interaction, live providers and production have separate verification requirements.

| Area | Criteria | Status | Evidence or remaining check |
| --- | --- | --- | --- |
| Client | 1–7 | IMPLEMENTED AND VERIFIED | Project and invite creation, verified identity, isolation, answers, objections, owner incorporation and new version |
| Client | 8 | IMPLEMENTED AND VERIFIED | Named decisions for versions 2 and 3 |
| Client | 9 | IMPLEMENTED BUT NOT VERIFIED | Decisions persisted in the test database. Check real reauthentication |
| Client | 10 | IMPLEMENTED AND VERIFIED | Revised draft initially has no approval |
| Client | 11 | IMPLEMENTED BUT NOT VERIFIED | Service isolation tested. Direct HTTP checks need running servers |
| Client | 12 | IMPLEMENTED AND VERIFIED | Revoked membership loses review access |
| Scope | 1–2 | IMPLEMENTED AND VERIFIED | Current approved baseline and submitted message |
| Scope | 3–4 | IMPLEMENTED BUT NOT VERIFIED | Structured fixtures and validation tested. Verify live Gemini and browser presentation |
| Scope | 5–12 | IMPLEMENTED AND VERIFIED | Removal checks, mixed decisions, preview generation, stable keys, unchanged baseline, history, stale request and repeat protection, fresh approval |
| Scope | 13 | IMPLEMENTED BUT NOT VERIFIED | Persisted history read back. Verify across browser sessions |
| GitHub | 1–2 | BLOCKED | Real installation and repository selection require GitHub App credentials |
| GitHub | 3–5 | IMPLEMENTED BUT NOT VERIFIED | Service selection and drafts tested. Browser editing and confirmation need live checks |
| GitHub | 6–8 | BLOCKED | Real creation, issue contents and returned links need an authorized test repository |
| GitHub | 9–11 | IMPLEMENTED AND VERIFIED | Persistent export mapping, repeat export, partial failure, retry and timeout recovery with mocked GitHub |
| GitHub | 12–13 | IMPLEMENTED BUT NOT VERIFIED | Owner checks and disconnect exercised at service level. Verify client HTTP denial and continued login in browser |

## Files

- Backend changes cover .env.example, auth.ts, app/api/[[...path]]/route.ts, lib/judge.ts, lib/projects.ts, lib/provider.ts and prisma/schema.prisma.
- New backend files include lib/collaboration.ts, lib/scope.ts, lib/github.ts, lib/round3.test.ts, lib/round3.integration.ts and the Round 3 SQL migration.
- Frontend changes cover app/sign-in/page.tsx, app/style.css, components/dashboard.tsx, components/project.tsx and components/review.tsx.
- New frontend files include app/reviews/page.tsx, app/github/callback/page.tsx, components/workflow.tsx and components/tasks.tsx.
- Shared changes cover packages/contracts/index.ts, package.json, README.md, this guide and tests/round3.spec.ts.
