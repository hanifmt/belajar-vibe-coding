# Belajar Vibe Coding

Backend API sederhana untuk registrasi user, login, pengelolaan sesi, dan pemeriksaan kesehatan database. Project ini dibuat dengan Bun, TypeScript, Elysia, Drizzle ORM, dan MySQL.

## Fitur

- Registrasi user dengan password yang di-hash menggunakan bcrypt.
- Login dengan token sesi bearer; database hanya menyimpan digest SHA-256 token.
- API untuk melihat profil user saat ini dan logout.
- Masa berlaku sesi 30 hari.
- Validasi request dan respons error JSON yang tidak membocorkan detail exception.
- Health check koneksi MySQL.

## Technology stack dan library

| Teknologi/library | Kegunaan |
| --- | --- |
| [Bun](https://bun.sh/) | Runtime JavaScript/TypeScript, package manager, dan test runner |
| [TypeScript](https://www.typescriptlang.org/) | Type checking dan pengembangan aplikasi |
| [Elysia](https://elysiajs.com/) | HTTP server, routing, dan validasi request |
| [Drizzle ORM](https://orm.drizzle.team/) | Definisi schema dan query database dengan TypeScript |
| [Drizzle Kit](https://orm.drizzle.team/docs/kit-overview) | Membuat dan menjalankan migrasi database |
| [mysql2](https://sidorares.github.io/node-mysql2/) | Driver koneksi MySQL untuk Drizzle ORM |
| `@types/bun` | Type definitions untuk API Bun |

Versi dependensi yang digunakan tercantum dalam [package.json](./package.json). Project ini menggunakan Bun `1.4.5` atau lebih baru dan MySQL.

## Arsitektur dan struktur folder

Alur request utama:

```text
HTTP request
    -> routes
    -> services
    -> Drizzle ORM
    -> MySQL
```

Struktur source code:

```text
src/
├── app.ts                    # Komposisi aplikasi Elysia dan error handler
├── index.ts                  # Validasi PORT dan menjalankan HTTP server
├── db/
│   ├── index.ts              # Koneksi, health check, dan penutupan pool database
│   └── schema.ts             # Definisi tabel Drizzle
├── routes/
│   └── users-route.ts        # Routing dan validasi request API user
└── services/
    └── user-service.ts       # Logika bisnis registrasi, login, sesi, dan logout

test/
├── health.test.ts            # Test health check
└── users.test.ts             # Test API dan service user

drizzle/
├── *.sql                     # File migrasi SQL
└── meta/                     # Snapshot dan journal migrasi Drizzle
```

### Konvensi penamaan dan tanggung jawab

- File routing diletakkan di `src/routes/` dan menggunakan pola `<resource>-route.ts`, misalnya `users-route.ts`. Route menangani URL, HTTP status, validasi input, dan format response.
- Logika bisnis diletakkan di `src/services/` dengan pola `<resource>-service.ts`, misalnya `user-service.ts`. Service menangani operasi seperti hashing password, autentikasi, dan sesi.
- `src/db/schema.ts` adalah sumber definisi schema Drizzle. `src/db/index.ts` membuat dan mengelola koneksi MySQL.
- `src/app.ts` menyusun route dan menangani error server tak terduga. `src/index.ts` menjadi entry point aplikasi.
- Test menggunakan Bun Test dan disimpan di folder `test/`.

## API

Semua response menggunakan JSON. Input yang tidak valid mengembalikan HTTP `422`. Error server tak terduga mengembalikan HTTP `500` dengan body generik dan tidak menyertakan detail exception.

### Health check

```http
GET /health
```

- `200`: database dapat dijangkau — `{"status":"ok","database":"connected"}`
- `503`: database tidak dapat dijangkau — `{"status":"error","database":"disconnected"}`

### Registrasi user

```http
POST /api/users
Content-Type: application/json
```

Request:

```json
{
  "name": "Admin",
  "email": "admin@mail.com",
  "password": "admin"
}
```

`name` wajib berisi 1–255 karakter, `email` harus valid dan maksimal 255 karakter, dan `password` wajib tidak kosong.

- `201`: `{"data":"OK"}`
- `409`: `{"error":"Email sudah terdaftar"}`
- `422`: body request tidak valid

Password disimpan sebagai bcrypt hash dan tidak dikembalikan dalam response.

### Login

```http
POST /api/users/login
Content-Type: application/json
```

Request:

```json
{
  "email": "admin@mail.com",
  "password": "admin"
}
```

- `200`: `{"data":"<token>"}`
- `401`: `{"error":"Email atau password salah"}` untuk email yang tidak ditemukan atau password yang salah
- `422`: body request tidak valid

Token asli hanya diberikan kepada client saat login. Simpan token dengan aman; database menyimpan digest SHA-256, bukan token mentah. Sesi berlaku 30 hari dan tidak diperpanjang otomatis.

### User saat ini

```http
GET /api/users/current
Authorization: Bearer <token>
```

- `200`:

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

- `401`: `{"error":"Unauthorized"}` jika token tidak ada, tidak valid, tidak dikenal, atau kedaluwarsa

### Logout

```http
DELETE /api/users/logout
Authorization: Bearer <token>
```

- `200`: `{"data":"OK"}`; sesi yang terkait token dihapus
- `401`: `{"error":"Unauthorized"}` jika token tidak ada, tidak valid, atau tidak dikenal

## Schema database

Schema didefinisikan di `src/db/schema.ts` dan migrasinya disimpan di `drizzle/`.

### `users`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | `int` | Primary key, auto increment |
| `name` | `varchar(255)` | Wajib |
| `email` | `varchar(255)` | Wajib, unique |
| `password` | `varchar(255)` | Wajib; berisi bcrypt hash |
| `created_at` | `timestamp` | Wajib, default waktu saat ini |

### `sessions`

| Kolom | Tipe | Aturan |
| --- | --- | --- |
| `id` | `int` | Primary key, auto increment |
| `token_hash` | `varchar(64)` | Wajib, unique; digest SHA-256 token |
| `user_id` | `int` | Wajib, foreign key ke `users.id` |
| `created_at` | `timestamp` | Wajib, default waktu saat ini |
| `expires_at` | `timestamp` | Wajib; waktu kedaluwarsa sesi |

`sessions.user_id` memiliki index dan foreign key dengan penghapusan cascade saat user dihapus. Migrasi `0002` mengisi expiry untuk sesi lama. Migrasi `0003` menghapus sesi lama sebelum mengubah kolom token mentah menjadi `token_hash`; setelah migrasi itu diterapkan, user perlu login kembali.

## Setup dan menjalankan aplikasi

1. Pastikan Bun `1.4.5+` dan MySQL tersedia.
2. Buat database MySQL, jika belum ada:

   ```sql
   CREATE DATABASE belajar_vibe_coding;
   ```

3. Salin `.env.example` menjadi `.env`, lalu sesuaikan koneksi:

   ```env
   PORT=3000
   DATABASE_URL=mysql://user:password@localhost:3306/belajar_vibe_coding
   ```

   Jangan commit file `.env` atau kredensial database.

4. Install dependensi:

   ```sh
   bun install
   ```

5. Terapkan migrasi:

   ```sh
   bun run db:migrate
   ```

6. Jalankan server development dengan hot reload:

   ```sh
   bun run dev
   ```

   Server berjalan di `http://localhost:3000` secara default. Ubah `PORT` di `.env` untuk memakai port lain.

Untuk menjalankan tanpa watch mode, gunakan `bun run start`. Setelah migrasi, user dapat dibuat melalui endpoint registrasi `POST /api/users`.

## Test dan type check

Jalankan seluruh test:

```sh
bun run test
```

Jalankan TypeScript type check:

```sh
bun run typecheck
```

Test tidak memerlukan koneksi database karena service dan health check menggunakan dependency injection.

## Mengubah schema dan migrasi

1. Ubah definisi tabel di `src/db/schema.ts`.
2. Buat migrasi:

   ```sh
   bun run db:generate
   ```

3. Tinjau SQL di `drizzle/` sebelum diterapkan, terutama jika migrasi menghapus atau mengubah data.
4. Terapkan migrasi ke database:

   ```sh
   bun run db:migrate
   ```

Kedua perintah migrasi membutuhkan `DATABASE_URL`.
