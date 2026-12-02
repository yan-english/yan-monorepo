# Project Name
Yan Flashcards

## Description
This project consists of two main parts: `yan-web` and `yan-api`.

- `yan-web`: A React-based frontend application.
- `yan-api`: A NestJS-based backend application.

## Prerequisites
- Node.js (version 16.x or higher)
- pnpm (version 8.x or higher)
- Docker
## Installation
1. Clone the repository:
    ```sh
    git clone https://github.com/yan-english/yan-monorepo.git
    cd yan-monorepo
    ```

2. Install dependencies for both `yan-web` and `yan-api`:
    ```sh
    pnpm install
    ```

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

The API suite includes HTTP registration and authorization tests with synthetic repositories or permission cache data. Its opt-in PostgreSQL suite requires `YAN_REGISTRATION_TEST_DATABASE_URL` pointing to an explicitly authorized disposable database with `uuid-ossp` installed and permission to create schemas. It creates and removes isolated test schemas. Run it from the workspace root with `pnpm --filter yan-api run test --runInBand --runTestsByPath src/modules/identify/application/user/registration.postgres.spec.ts`.

The frontend request check captures sign-up and sign-in calls once with a stubbed Axios adapter. It verifies request paths and bodies for the checked revision. Continuous frontend coverage and deployed browser behavior require separate checks.

