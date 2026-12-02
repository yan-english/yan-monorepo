# Testing strategy

Choose the smallest test that proves the behavior at risk. Cover observable outcomes such as a visible error, an HTTP response, a persisted row, or denied access. Add a regression test for material bugs and cover changed contracts with both success and failure cases. Use coverage reports to find important untested behavior. The project sets no universal coverage threshold.

The [engineering baseline](engineering-baseline.md#current-verification) records available commands, actual results, and gaps. The checks below describe the adopted testing approach. New test tooling and CI enforcement belong to their respective future tasks.

## `yan-web`

| Test level | Prefer it for | Examples |
| --- | --- | --- |
| Unit | Pure validation, response mapping, and session transitions | Invalid fields produce field errors. A refresh failure clears the expected session state and settles waiting requests. |
| Component or route integration | Behavior that depends on a page, its providers, or navigation | A valid form sends one request. A failed request displays a useful error. Protected navigation sends a signed-out user to sign-in. Use the real route and provider for the behavior under test and stub HTTP at the client boundary. |

The web package currently has ESLint and a build script. It has no `test` script or web runner. Add a Vite-compatible runner when a retained test needs one, and add component helpers when assertions need the rendered UI. Prefer assertions on accessible controls and visible outcomes. [Web package scripts](../../packages/yan-web/package.json), [router](../../packages/yan-web/src/routers/index.tsx), [auth provider](../../packages/yan-web/src/provider/AuthProvider.tsx)

## `yan-api`

| Test level | Prefer it for | Examples |
| --- | --- | --- |
| Unit with Jest | Domain rules and use-case decisions that can run without services | Test invalid input at the appropriate boundary, duplicate-user handling, and permission decisions. Use small fakes for repositories or the cache when the decision is the subject of the test. |
| HTTP integration with Supertest | Routing, validation, exception mapping, permissions, and contract shape | Exercise the app’s HTTP prefix and validation and error setup. Assert status and response body, including malformed requests and the difference between `401` and `403`. |
| Service-backed integration | TypeORM behavior, migrations, transactions, and Redis-dependent sessions or permissions | Apply migrations to a fresh PostgreSQL database. Where a migration touches existing data, migrate representative prior data and assert it survives. Verify role persistence and approved refresh expiry, rotation, and revocation against Redis. |

Keep Jest and Supertest. Use a common configuration for the unit test, watch, and coverage entry points. Keep fast tests independent of PostgreSQL and Redis. Use Compose or equivalent disposable services for tests that need them. Supply explicit test connection settings, isolate data by run, seed only the required fixtures, and close the app and service connections during teardown. Run resets only on verified disposable targets. The current Supertest spec boots `AppModule` and asserts the root greeting. Production bootstrap coverage is a future improvement. [Jest config](../../packages/yan-api/src/jest.config.ts), [Supertest spec](../../packages/yan-api/test/app.e2e-spec.ts), [runtime bootstrap](../../packages/yan-api/src/main.ts), [Compose](../../docker-compose.yml)

## Integrated application

Start with a small browser smoke flow against the built web app and a running API with isolated data services. Verify registration, sign-in, a protected route after reload, and sign-out followed by denied access. Use the approved auth contract for exact expectations. Verify token expiry, revocation, and concurrent refresh primarily in focused tests where timing and state are easier to control. Include a direct browser visit to a non-root route in the release-image smoke check.

## Verification by change risk

| Change | Evidence to collect |
| --- | --- |
| Documentation or formatting | Review scope and links or run the relevant formatting check. |
| Local UI or domain behavior | Run the available package checks and focused unit or component tests for the changed behavior. |
| API or browser-to-API contract | Add HTTP assertions and verify the affected caller. Run the integrated smoke when the change crosses the app boundary. |
| Authentication, authorization, or migrations | Cover permitted and denied behavior, relevant failure or retry paths, and data integrity. Use real PostgreSQL or Redis where its behavior matters. Follow the workflow’s separate-review requirements. |
| Image or runtime configuration | Build from a clean checkout and exercise the affected startup, routing, or connectivity path. |

The first proposed CI gates are check-only lint, type checking, both builds, and fast tests. Once the isolated service setup is available, run service-backed checks for changes to auth, contracts, migrations, or deployment configuration. Run the integrated smoke before publishing images once it is established. Current CI runs the workspace lint command, and its test step is commented out. [Current verification workflow](../../.github/workflows/verify.yml), [workflow quality gates](../../.ai-workflow/framework/core/quality-gates.md)
