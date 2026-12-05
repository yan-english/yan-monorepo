# Project Name
Yan Flashcards

## Description
This project consists of two main parts: `yan-web` and `yan-api`.

- `yan-web`: A React-based frontend application.
- `yan-api`: A NestJS-based backend application.

## Prerequisites

- Node.js 20 and pnpm 8.15.8 match the verification workflow.
- Docker is used for local PostgreSQL and Redis.

## Installation
1. Clone the repository:
    ```sh
    git clone https://github.com/yan-english/yan-monorepo.git
    cd yan-monorepo
    ```

2. Install dependencies for both `yan-web` and `yan-api`:
    ```sh
    pnpm install --frozen-lockfile
    ```

## Engineering verification

Run `pnpm run verify` from the workspace root. It runs lint, type checking, tests, and builds for both packages. Leave `YAN_REGISTRATION_TEST_DATABASE_URL` and `YAN_AUTH_TEST_REDIS_URL` unset for a run without PostgreSQL or Redis. The API HTTP tests need an ephemeral loopback port.

| Check | Workspace | Single package |
| --- | --- | --- |
| Lint | `pnpm run lint` | `pnpm --filter yan-api run lint` |
| Type checking | `pnpm run typecheck` | `pnpm --filter yan-api run typecheck` |
| Tests | `pnpm run test` | `pnpm --filter yan-api run test` |
| Build | `pnpm run build` | `pnpm --filter yan-api run build` |

Substitute `yan-web` for `yan-api` to check the web package. Use `lint:fix` explicitly to apply lint fixes. Builds write ignored `dist/` directories in each package. `pnpm --filter yan-api run start:prod` uses the compiled API entry point and requires the same runtime settings as local API startup.

Each package provides `test:cov` for coverage. See the [testing strategy](docs/engineering/testing-strategy.md) for coverage expectations, targeted commands, and opt-in service checks.

## Running the Applications

### Running `yan-web`
```bash
pnpm run web:dev
```

### Running `yan-api`
1. In `packages/yan-api`, create `.env` from `.env.example`. Run `openssl rand -hex 32` and set `JWT_SECRET` in `.env` to the output. Keep the file private and reuse the key across local restarts.


2. Run docker compose file to start the depends servives such as the database and the caching:
```bash
 docker compose up -d
```

3. Seed data to the database:
```bash
pnpm run init-data:seed
```
After ran the seed data, we have the admin account with the following information:
  ```
  email: admin@gmail.com
  password: Admin@1234
  ```
4. Start the API server:

```bash
 pnpm run start:dev
```

5. See the API documentation at `http://localhost:3000/docs`

### JWT signing in shared environments

The API requires `JWT_SECRET` at startup. Generate a separate key for each environment from at least 32 random bytes and inject it through that environment's secret store. Use the same key across all API replicas in the environment. The Kubernetes deployment expects a pre-provisioned Secret named `yan-api-jwt` with the key `JWT_SECRET` in the deployment namespace.

`JWT_EXPIRES_IN` is optional and defaults to `10h`. Use a duration such as `30m` or `10h` to set it explicitly. Startup fails if either setting is invalid. Keep an existing qualifying key to preserve access tokens. If you replace the signing key, access tokens signed with the old key will fail verification.

### Public registration rollout

The API assigns the `User` role with zero permission grants when it handles `POST /api/users`. New clients send `intent: "register"` in the JSON body. Legacy registration requests can send a `roles` array without `intent`. The server ignores the array's contents. An unmarked email-and-password request returns `400` so cached frontend versions cannot create an account by attempting to sign in.

1. Close public registration at ingress before the transition. Older API instances still honor client-supplied role names, even after the migration.
2. Apply the additive `ProvisionStandardUserRole` migration with the migration runner, using explicit database settings for the intended environment. Fresh development setups get `User` from the migration before the bootstrap seed creates `Admin`. On existing databases use `migration:run` and keep the existing accounts and links. The `init-data:seed` command drops the schema and is for disposable setup. If an existing `User` role has permission grants, registration returns `503` until the configuration is resolved.
3. Deploy the secured API. After taking the older instances out of service, confirm the updated API instances have reloaded role permissions from PostgreSQL before reopening `POST /api/users`.
4. Publish the updated frontend. Users with cached builds need to reload to pick up the corrected sign-up and sign-in routes. During rollback, retain the additive role row and its links. If the API rollback would restore the vulnerable behavior, keep public registration closed.

#### Registration verification

The standard API suite covers public registration and authorization over HTTP with test repositories and cache data. The web suite covers registration and login requests at the Axios boundary and exercises validation, errors, and navigation through the rendered routes.

The [PostgreSQL registration suite](docs/engineering/testing-strategy.md#postgresql-registration-integration) exercises migrations and persistence against a disposable database.

### Authentication sessions and rollout

Access tokens use `JWT_EXPIRES_IN`, which defaults to `10h`. Tokens issued for a device session expire no later than that session's 90-day hard deadline. Sign-out revokes refresh and session restoration for that device. An already-issued access token can still authorize otherwise permitted API requests until its own expiry. Refresh credentials expire after 30 days of inactivity or 90 days from sign-in, whichever comes first.

When a protected write receives an authentication failure, the browser can recover the session and ask the user to submit the change again. Only protected reads are retried automatically. If a refresh response is lost after Redis commits the rotation, the browser uses a newer pair for the same login if available. Otherwise it clears that login and asks the user to sign in. An explicit sign-out already in progress holds the old revocation proof in memory for the bounded request, then discards it. Session clearance leaves no credential for a later background revocation attempt. An unreachable refresh session expires on the server.

Apply the additive user-name migration before starting the updated API. Drain old API instances and their in-flight auth requests before routing auth traffic to the updated instances. Old instances rotate legacy Redis sessions with separate reads and writes, which can race the new atomic exchange and leave a refreshable legacy successor. They cannot refresh the new token format or revoke its device sessions. Send auth traffic to one version at a time, then publish the matching web build. A legacy credential with time remaining can be exchanged once on the updated API. Users whose credentials were exchanged or issued by the new API may need to sign in after an application rollback. Retain the nullable name columns and roll back only to a version with the existing credential and public-registration protections.

