# Testing strategy

Choose the smallest test that proves the behavior at risk. Cover observable outcomes such as a visible error, an HTTP response, a persisted row, or denied access. Add a regression test for material bugs and cover changed contracts with both success and failure cases. Use coverage reports to find important untested behavior. The project sets no universal coverage threshold.

Run `pnpm run verify` from the workspace root after `pnpm install --frozen-lockfile`. The [README](../../README.md#engineering-verification) lists the package and workspace commands. The [engineering baseline](engineering-baseline.md#current-verification) records measured results and environment limits.

## `yan-web`

| Test level | Prefer it for | Examples |
| --- | --- | --- |
| Unit | Pure validation, response mapping, and session transitions | Invalid fields produce field errors. A refresh failure clears the expected session state and settles waiting requests. |
| Component or route integration | Behavior that depends on a page, its providers, or navigation | A valid form sends one request. A failed request displays a useful error. Protected navigation sends a signed-out user to sign-in. Use the real route and provider for the behavior under test and stub HTTP at the client boundary. |

Run `pnpm --filter yan-web run test` for the Vitest suite. The Axios contract spec checks request methods, paths, bodies, role-field omission, the registration intent, and auth-token handling. Route tests render the app in jsdom with Testing Library and stub the Axios adapter. Assert on accessible controls, visible errors, navigation, and request effects. Keep pure and request-boundary tests in the default Node environment. [Vitest config](../../packages/yan-web/vitest.config.ts) · [request spec](../../packages/yan-web/src/api/authApi.test.ts) · [route spec](../../packages/yan-web/src/routers/authRoutes.test.tsx)

To run the request contract alone, use `pnpm --filter yan-web run test src/api/authApi.test.ts`.

## `yan-api`

| Test level | Prefer it for | Examples |
| --- | --- | --- |
| Unit with Jest | Domain rules and use-case decisions that can run without services | Test invalid input at the appropriate boundary, duplicate-user handling, and permission decisions. Use small fakes for repositories or the cache when the decision is the subject of the test. |
| HTTP integration with Supertest | Routing, validation, exception mapping, permissions, and contract shape | Exercise the app’s HTTP prefix and validation and error setup. Assert status and response body, including malformed requests and the difference between `401` and `403`. |
| Service-backed integration | TypeORM behavior, migrations, transactions, and Redis-dependent sessions or permissions | Apply migrations to a fresh PostgreSQL database. Where a migration touches existing data, migrate representative prior data and assert it survives. Verify role persistence and approved refresh expiry, rotation, and revocation against Redis. |

Run `pnpm --filter yan-api run test` for Jest unit and Supertest HTTP tests. Jest also uses the same configuration for watch, debug, and coverage. The fast HTTP suite binds to loopback and uses synthetic repositories and cache data. Use disposable services for service-backed tests, supply explicit connection settings, and close connections during teardown. [Jest config](../../packages/yan-api/test/jest.config.ts) · [registration HTTP spec](../../packages/yan-api/src/modules/identify/application/user/registration.http.spec.ts)

For a targeted HTTP check, use `pnpm --filter yan-api run test --runTestsByPath src/modules/identify/application/user/registration.http.spec.ts`.

### PostgreSQL registration integration

Set `YAN_REGISTRATION_TEST_DATABASE_URL` to an authorized disposable PostgreSQL database. Install the `uuid-ossp` extension in `public` and grant the test user permission to create schemas. Leave the variable unset for ordinary verification. The tests create and drop schemas with unique names. They cover fresh and existing migrations, role preservation, duplicate registration races, and rollback.

```sh
pnpm --filter yan-api run test --runTestsByPath src/modules/identify/application/user/registration.postgres.spec.ts
```

### Full-app API smoke test

Run `pnpm --filter yan-api run test:e2e` with disposable PostgreSQL and Redis. Supply the test target explicitly via `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USERNAME`, `DATABASE_PASSWORD`, `DATABASE_SSL`, and `REDIS_URL`. Provide a synthetic `JWT_SECRET` generated with `openssl rand -hex 32`. The HTTP listener uses an ephemeral loopback port. The smoke test boots `AppModule` and checks the root greeting. Registration migrations have their own suite, and browser-to-API checks require the running application. [E2E config](../../packages/yan-api/test/jest-e2e.config.ts) · [smoke spec](../../packages/yan-api/test/app.e2e-spec.ts) · [database settings](../../packages/yan-api/src/modules/identify/infrastructure/database/config/db/database.module.ts) · [Redis settings](../../packages/yan-api/src/app.module.ts)

## Coverage reports

Run `pnpm --filter yan-api run test:cov` and `pnpm --filter yan-web run test:cov`. Reports show statements, branches, functions, and lines across each package's application source and write to that package's ignored `coverage/` directory. Leave both service test variables unset to reproduce the fast API coverage report. The full-app smoke test and live browser flow have separate verification. Use the reports to find missed behaviors and apply the risk-based expectations above. Coverage percentages are informational.

## Integrated application

Start with a small browser smoke flow against the built web app and a running API with isolated data services. Verify registration, sign-in, a protected route after reload, and sign-out followed by denied access. Use the approved auth contract for exact expectations. Verify token expiry, revocation, and concurrent refresh primarily in focused tests where timing and state are easier to control. Include a direct browser visit to a non-root route in the release-image smoke check.

### Authentication verification

Use an explicitly authorized disposable PostgreSQL database and Redis instance. Run the service-backed tests with `YAN_REGISTRATION_TEST_DATABASE_URL` and `YAN_AUTH_TEST_REDIS_URL` set to those targets. The Redis test connects two clients and cleans up the keys it creates. Leave both variables unset for the service-free suite.

For the retained browser tests, apply migrations to the disposable database and start the built API with those database settings, the disposable `REDIS_URL`, `API_HOST=127.0.0.1`, a synthetic `JWT_SECRET`, and `JWT_EXPIRES_IN=6s`. Serve the built web app with `pnpm --filter yan-web run preview --host 127.0.0.1 --port 5173 --strictPort` so the browser can use `http://localhost:5173`. Run with a locally installed Chrome and an isolated browser profile.

```sh
YAN_AUTH_E2E=1 pnpm --filter yan-web run test:e2e:auth
```

The opt-in suite exercises the real browser, API, PostgreSQL, and Redis. It creates synthetic registrations and checks reload, expiry, cross-tab rotation, sign-out, and independent device sessions. Use a fresh disposable environment or clean it up after the run.

## Verification by change risk

| Change | Evidence to collect |
| --- | --- |
| Documentation or formatting | Review scope and links or run the relevant formatting check. |
| Local UI or domain behavior | Run the available package checks and focused unit or component tests for the changed behavior. |
| API or browser-to-API contract | Add HTTP assertions and verify the affected caller. Run the integrated smoke when the change crosses the app boundary. |
| Authentication, authorization, or migrations | Cover permitted and denied behavior, relevant failure or retry paths, and data integrity. Use real PostgreSQL or Redis where its behavior matters. Follow the workflow’s separate-review requirements. |
| Image or runtime configuration | Build from a clean checkout and exercise the affected startup, routing, or connectivity path. |

The workspace `verify` command provides the local lint, type, build, and fast test baseline for future CI use. Current CI runs workspace lint. Use isolated services for changes to auth, contracts, migrations, or deployment configuration where persistence or service behavior is at risk. [Current verification workflow](../../.github/workflows/verify.yml) · [workflow quality gates](../../.ai-workflow/framework/core/quality-gates.md)
