# Coding conventions

Yan Flashcards keeps its pnpm workspace, React/Vite frontend, and NestJS backend. These conventions apply to new and changed code. The [engineering baseline](engineering-baseline.md) records existing gaps and follow-up work. The [testing strategy](testing-strategy.md) explains how to verify changes.

## Existing practice

| Area | Patterns to preserve |
| --- | --- |
| Workspace | The pnpm lockfile serves both TypeScript packages. Each package owns its build and lint configuration. [Workspace](../../pnpm-workspace.yaml), [root scripts](../../package.json) |
| `yan-web` | React Router composes pages and layouts. The app provides a Material UI theme, and pages use `sx` and colocated style definitions. Axios handles HTTP. Auth forms already consume an auth context. [App composition](../../packages/yan-web/src/App.tsx), [routes](../../packages/yan-web/src/routers/index.tsx), [theme](../../packages/yan-web/src/utils/theme.ts), [HTTP client](../../packages/yan-web/src/config/axios.ts) |
| `yan-api` | The `identify` module uses Nest controllers, CQRS handlers, domain models, repository ports, and TypeORM repositories. Swagger decorators describe HTTP endpoints. PostgreSQL migrations define the schema, and Redis is configured for sessions and permissions. [Module wiring](../../packages/yan-api/src/modules/identify/identify.module.ts), [database migrations](../../packages/yan-api/src/modules/identify/infrastructure/database/migrations/), [Swagger setup](../../packages/yan-api/src/swagger.config.ts), [data services](../../docker-compose.yml) |
| Formatting | The API uses ESLint with Prettier. The web uses ESLint with TypeScript and React rules. [API lint](../../packages/yan-api/.eslintrc.js), [API formatter](../../packages/yan-api/.prettierrc), [web lint](../../packages/yan-web/eslint.config.js) |

## Adopted standards

### Workspace

- Use pnpm and the workspace lockfile. Package manifests own the dependencies their code uses. Align the Node and pnpm versions used for development, CI, and image builds when updating the toolchain.
- Use descriptive names and follow the surrounding file conventions. Apply naming and formatting improvements to the affected files. Keep formatting-only work separate from behavioral changes when it would obscure the diff.
- Use one formatting policy for shared style choices and keep package-specific lint rules. Verification commands should be check-only. Provide an explicit fix command when formatting or linting can rewrite files.
- Use the same entry-point names for equivalent package checks as those checks are added or repaired. `lint`, `typecheck`, `build`, and `test` are the target names. Use the [baseline](engineering-baseline.md#current-verification) for the available commands and their limitations.

### `yan-web`

- Compose routes and layouts in the router. Keep form state and validation near the page. Extract reusable components or hooks when they have a second caller or isolate behavior worth testing.
- Use the MUI theme for shared colors, spacing, and typography. Use `sx` for component-level styling and `styles.ts` for colocated style definitions that merit a separate file.
- Give each feature one typed HTTP boundary built on the shared Axios instance. Keep paths, request types, response mapping, and server-error normalization at that boundary. Explicitly handle loading, validation, and failure in the UI.
- Give auth state, storage, and session transitions a single owner behind the auth provider. Route access should read that state. Coordinate concurrent refresh requests so all callers settle on success or failure. The API enforces authorization for protected data and operations.
- Read the API base URL from the web configuration boundary. Treat all values delivered to the browser as public.

### `yan-api`

- Keep controllers focused on HTTP input, status, and response mapping. Put use-case policy in CQRS handlers and domain invariants in domain code. Keep TypeORM entities, query construction, and database-specific errors in persistence. Use explicit types for repository inputs and results, including possible missing records.
- Validate request bodies, query parameters, and path values at runtime. Validate limits and sort fields before querying. Expose explicit response DTOs. Keep controller behavior, DTOs, and Swagger aligned when changing a contract.
- Use the existing `BaseResponse` envelope for new JSON endpoints where a body is appropriate. Keep HTTP status and error codes consistent. Return safe client errors for expected failures and a generic server error for unexpected failures. Review compatibility with existing callers before changing a public contract.
- Express authorization in terms of registered routes, methods, and permissions. Treat public access as an explicit decision. Use server-owned role assignment for public registration.
- Log operation names, outcomes, and safe identifiers. Exclude passwords, token values, credential-bearing headers, and whole request or entity payloads from logs. Load signing secrets from environment configuration and require an explicit value in shared environments.
- Validate configuration at startup and use the same database configuration contract for the API and migration tooling. Use migrations for shared schema changes and keep ordinary seed operations separate from disposable database resets.
