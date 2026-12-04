# Engineering baseline

The [coding conventions](coding-conventions.md) and [testing strategy](testing-strategy.md) describe project standards. The December 2 discovery snapshot follows the current verification results.

## Current verification

YAN-003 was verified locally on Node 20.19.0 and pnpm 8.15.5 using a clean frozen-lockfile install. CI is configured for Node 20 and pnpm 8.15.8. [CI configuration](../../.github/workflows/verify.yml)

| Check | Result |
| --- | --- |
| `pnpm run lint` and `pnpm run typecheck` | **Passed** for both packages. Web ESLint reports one existing Fast Refresh warning. |
| `pnpm run test` | **Passed.** The API ran 44 unit and HTTP cases and skipped five PostgreSQL cases. The web ran six request and token-storage cases and four rendered auth route cases. |
| `pnpm run build` | **Passed** for both packages. The API emitted `packages/yan-api/dist/packages/yan-api/src/main.js`. Vite emitted `packages/yan-web/dist/index.html` and reported a large bundle chunk. |
| Package `test:cov` commands | **Passed.** The fast API suite measured 68.51% statements, 50% branches, 47.23% functions, and 67.60% lines. The web suite measured 65.63% statements, 56.17% branches, 50% functions, and 65.63% lines. The reports cover package application source. See the [coverage policy](testing-strategy.md#coverage-reports). |
| PostgreSQL registration integration | **Pending.** Jest discovers the suite and skips it without the opt-in URL. Execution requires the [disposable PostgreSQL setup](testing-strategy.md#postgresql-registration-integration). |
| Full-app API smoke test | **Pending.** The spec typechecks and Jest discovers it. Execution requires the [disposable PostgreSQL and Redis setup](testing-strategy.md#full-app-api-smoke-test). |

## December 2 discovery snapshot

This review inspected local `main` at `532e6ffde46a` using Node 23.10.0, pnpm 8.15.5, and installed dependencies. The package build commands ran in a temporary copy of the reviewed commit.

**Passed** and **Failed** are executed local results. **Observed** means the repository establishes the finding by inspection. **Not run** means runtime behavior remains unverified.

| Check | Command or evidence | Result |
| --- | --- | --- |
| API build | `pnpm run api:build` | **Passed.** The emitted entry point was `packages/yan-api/dist/packages/yan-api/src/main.js`. |
| Web build | `pnpm run web:build` | **Failed.** `tsc -b` reported `TS6306` and `TS6310` for the reference to `tsconfig.node.json`. The separate no-emit checks against `tsconfig.app.json` and `tsconfig.node.json` passed. [Build script](../../packages/yan-web/package.json), [TypeScript entry config](../../packages/yan-web/tsconfig.json) |
| API lint, check-only | `pnpm --filter yan-api exec eslint "{src,apps,libs,test}/**/*.ts" --no-cache` | **Failed.** ESLint reported 23 Prettier errors. The package’s regular lint script uses `--fix`, so the workspace CI command can rewrite source during lint. [API scripts](../../packages/yan-api/package.json), [CI configuration](../../.github/workflows/verify.yml) |
| Web lint | `pnpm --filter yan-web run lint --no-cache` | **Passed** with one Fast Refresh warning for the hook export in `AuthProvider.tsx`. [Auth provider](../../packages/yan-web/src/provider/AuthProvider.tsx) |
| API unit spec | Targeted `src/app.controller.spec.ts` using Jest and the configuration at the reviewed revision | **Failed** during TypeScript compilation. The API config included only Node globals. Jest could not resolve globals such as `describe` and `expect`, so zero assertions ran. [TypeScript config](../../packages/yan-api/tsconfig.json), [unit spec](../../packages/yan-api/src/app.controller.spec.ts) |
| Workspace test and CI | Manifest and workflow inspection | **Observed.** `pnpm run test` calls a web `test` script that is absent. Lint is the verification workflow’s only active check. The test step is commented out. [Root scripts](../../package.json), [web scripts](../../packages/yan-web/package.json), [CI configuration](../../.github/workflows/verify.yml) |
| API Supertest spec | `pnpm --filter yan-api run test:e2e` | **Not run.** The spec initializes `AppModule` directly and asserts `GET /` returns the greeting. Identity routes and production HTTP bootstrap are outside its coverage. [Spec](../../packages/yan-api/test/app.e2e-spec.ts), [bootstrap](../../packages/yan-api/src/main.ts) |
| Integrated, image, and deployment checks | Browser flow, service-backed regression tests, clean-checkout image builds, and live environments | **Not run.** This review gives no runtime evidence for these checks or for remote branch protection. |

### Findings at the reviewed revision

- **Public registration accepts role choices.** The middleware exempts user creation, and the handler accepts roles supplied by the caller when those roles exist. The role seed includes a privileged role. [Public route configuration](../../packages/yan-api/src/app.module.ts), [create-user handler](../../packages/yan-api/src/modules/identify/application/user/command/create-user/create-user.handler.ts), [role seed](../../packages/yan-api/src/modules/identify/infrastructure/database/seeds/role.seeder.ts)
- **Login logs sensitive data.** The controller logs the request body, and the login handler logs issued tokens. JWT registration allows a checked-in fallback secret. Use in live environments remains unverified. [Login controller](../../packages/yan-api/src/modules/identify/application/user/command/login/login.http.controller.ts), [login handler](../../packages/yan-api/src/modules/identify/application/user/command/login/login.handler.ts), [JWT registration](../../packages/yan-api/src/modules/identify/identify.module.ts)
- **The web and API auth contracts differ.** The active client reverses the sign-in and sign-up paths. The browser expects a different token response shape and calls a sign-out route that the API does not register. The registration form collects names that the API’s current create-user command does not accept. Failed refresh can leave concurrent browser requests pending. [Web auth client](../../packages/yan-web/src/api/authApi.ts), [web response types](../../packages/yan-web/src/types/auth.type.ts), [create-user command](../../packages/yan-api/src/modules/identify/application/user/command/create-user/create-user.command.ts), [login response](../../packages/yan-api/src/modules/identify/application/user/command/login/login.http.controller.ts), [refresh response](../../packages/yan-api/src/modules/identify/application/user/command/refresh-token/refresh-token.http.controller.ts), [web refresh logic](../../packages/yan-web/src/config/axios.ts)
- **The API lacks a uniform runtime validation and failure path.** Authorization uses substring matching on the request path, some responses bypass the JSON envelope, and the catch-all filter assumes errors expose `getStatus()`. [Middleware](../../packages/yan-api/src/commons/application/identify.middleware.ts), [request DTO example](../../packages/yan-api/src/modules/identify/application/user/command/create-user/create-user.request.dto.ts), [exception filter](../../packages/yan-api/src/commons/application/http.exception.filter.ts)
- **Release inputs and runtime settings have drifted.** The web image copies an npm lockfile absent from the workspace and expects `build`, while Vite defaults to `dist`. The API image expects a root-level build artifact that the release workflow does not produce. The web API URL, API CORS origin, and Redis registration target localhost in code. [Web Dockerfile](../../packages/yan-web/Dockerfile), [Vite config](../../packages/yan-web/vite.config.ts), [API Dockerfile](../../packages/yan-api/Dockerfile), [release workflow](../../.github/workflows/release.yml), [web HTTP client](../../packages/yan-web/src/config/axios.ts), [API bootstrap](../../packages/yan-api/src/main.ts), [Redis registration](../../packages/yan-api/src/app.module.ts)
- **Routine setup can remove data.** Both `init-data:seed` and `permissions:update` drop the schema before rebuilding and seeding. The API runtime and migration CLI load database configuration through different paths. [API scripts](../../packages/yan-api/package.json), [runtime database module](../../packages/yan-api/src/modules/identify/infrastructure/database/config/db/database.module.ts), [migration data source](../../packages/yan-api/src/modules/identify/infrastructure/database/config/db/data-source.ts)

## Adopted authentication direction

Public registration retains the first and last name fields already shown in the frontend. The server assigns standard roles. Sign-out revokes the refresh-token session on the server. The detailed HTTP and session contract requires a separate review before implementation.

## Future engineering tasks

P0 addresses security risk first. P1 restores core behavior, verification, or safe delivery. P2 is incremental maintenance. Assign and review implementation scope per task.

| Priority | Task | Completion evidence |
| --- | --- | --- |
| P0 | Remove credential logging and insecure signing defaults | Sensitive values are absent from relevant logs, shared environments require explicit signing configuration, and prior exposure has been assessed. |
| P0 | Secure public role assignment | The server owns the assigned role. Regression checks show public input cannot grant elevated access. Coordinate any public contract change with the auth contract review. |
| P1 | Review the detailed auth contract | Agree on and review registration fields, routes, responses, refresh behavior, and sign-out semantics before changing the implementation. |
| P1 | Repair the web/API auth flow | After contract approval, verify registration with names, sign-in, refresh success and concurrent failure, and server-side session revocation on sign-out. |
| P1 | Harden API authorization and errors | Verify route and method permissions, malformed input, expected HTTP statuses, and safe responses on unexpected failures. |
| P1 | Use the workspace verification baseline in CI | CI reports check-only lint, type checking, builds, and fast test results using the workspace commands. |
| P1 | Make release images reproducible | A clean lockfile-based checkout produces both images. Verify runtime configuration, startup, and direct navigation to a browser route. |
| P1 | Make database setup safe | The API and migration tooling share one configuration contract. Ordinary setup and updates preserve existing data. Explicit resets are restricted to verified disposable targets. |
| P2 | Standardize naming and formatting incrementally | Apply the [coding conventions](coding-conventions.md) in affected files and consolidate redundant code with coverage of behavior that callers rely on. |
