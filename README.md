# Backend Starter

Backend starter project using Bun, ElysiaJS, Drizzle ORM, and MySQL.

## Requirements

- Bun 1.4.5 or later
- MySQL

## Local setup

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to your MySQL connection URL.
2. Install dependencies with `bun install`.
3. Start the development server with `bun run dev`.

The server listens on port `3000` by default. Set `PORT` in `.env` to use a different port.

## Health check

`GET /health` checks the MySQL connection. It returns HTTP `200` when the database is reachable and `503` when it is not.

Unexpected server errors return HTTP `500` with `{"error":"Internal Server Error"}`. Internal exception details are not included in API responses.

## User registration

After applying the database migrations, register a user with `POST /api/users`:

```json
{
  "name": "Admin",
  "email": "admin@mail.com",
  "password": "admin"
}
```

A successful registration returns HTTP `201` with `{"data":"OK"}`. An email that is already registered returns HTTP `409` with `{"error":"Email sudah terdaftar"}`. Passwords are stored as bcrypt hashes and are never included in the response.

## User login

Log in with an existing account using `POST /api/users/login`:

```json
{
  "email": "admin@mail.com",
  "password": "admin"
}
```

A successful login returns HTTP `200` with `{"data":"<UUID session>"}`. The returned token is a secret bearer credential and should be stored securely by the client; the database stores only its SHA-256 digest. Existing sessions are revoked when applying the token-hashing migration, so users must log in again. An unknown email or incorrect password returns HTTP `401` with `{"error":"Email atau password salah"}`.

Login sessions expire 30 days after they are created. An expired token is no longer accepted by the current-user endpoint.

## Current user

Get the public profile associated with a valid login session using `GET /api/users/current`:

```http
Authorization: Bearer <token>
```

A successful request returns HTTP `200` with the user's public profile:

```json
{
  "data": {
    "id": 1,
    "name": "Admin",
    "email": "admin@mail.com",
    "created_at": "2026-12-28T10:00:00.000Z"
  }
}
```

A missing, malformed, or unknown token returns HTTP `401`:

```json
{
  "error": "Unauthorized"
}
```

## User logout

Delete the current session using `DELETE /api/users/logout`:

```http
Authorization: Bearer <token>
```

A successful logout returns HTTP `200` with `{"data":"OK"}` and deletes only the session associated with the supplied token. A missing, malformed, or unknown token returns HTTP `401` with `{"error":"Unauthorized"}`.

## Database schema and migrations

Define tables in `src/db/schema.ts`. Generate a migration after making schema changes with:

```sh
bun run db:generate
```

Apply generated migrations with:

```sh
bun run db:migrate
```

Both commands require `DATABASE_URL`. Keep credentials in `.env`; do not commit that file.

## Checks

```sh
bun run test
bun run typecheck
```
