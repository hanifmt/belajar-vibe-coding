import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDatabase } from "../db";
import { sessions, users } from "../db/schema";

const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

/** Menghasilkan digest SHA-256 untuk token sesi sebelum token dicari atau disimpan. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type RegisterUserInput = {
  name: string;
  email: string;
  password: string;
};

export type RegisterUserResult = { kind: "created" } | { kind: "email_exists" };

export type LoginUserInput = {
  email: string;
  password: string;
};

export type LoginUserResult =
  | { kind: "authenticated"; token: string }
  | { kind: "invalid_credentials" };

export type CurrentUserProfile = {
  id: number;
  name: string;
  email: string;
  created_at: string;
};

export type CurrentUserResult =
  | { kind: "authenticated"; user: CurrentUserProfile }
  | { kind: "unauthorized" };

export type LogoutResult = { kind: "logged_out" } | { kind: "unauthorized" };

type InsertUser = (
  user: Pick<typeof users.$inferInsert, "name" | "email" | "password">,
) => Promise<void>;
type PasswordHasher = (password: string) => Promise<string>;
type UserCredentials = Pick<typeof users.$inferSelect, "id" | "password">;
type FindUserByEmail = (email: string) => Promise<UserCredentials | undefined>;
type InsertSession = (
  session: Pick<
    typeof sessions.$inferInsert,
    "tokenHash" | "userId" | "expiresAt"
  >,
) => Promise<void>;
type PasswordVerifier = (password: string, passwordHash: string) => Promise<boolean>;
type TokenGenerator = () => string;
type CurrentUserRecord = Pick<
  typeof users.$inferSelect,
  "id" | "name" | "email" | "createdAt"
> &
  Pick<typeof sessions.$inferSelect, "expiresAt">;
type FindUserBySessionToken = (tokenHash: string) => Promise<CurrentUserRecord | undefined>;
type DeleteSessionByToken = (tokenHash: string) => Promise<boolean>;

const dummyPasswordHash = Bun.password.hash(crypto.randomUUID(), {
  algorithm: "bcrypt",
});

/** Memastikan error duplicate entry berasal dari unique index email users. */
function isEmailDuplicateError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }

  if (error.code !== "ER_DUP_ENTRY") {
    return false;
  }

  const message =
    "message" in error && typeof error.message === "string" ? error.message : "";
  const sqlMessage =
    "sqlMessage" in error && typeof error.sqlMessage === "string" ? error.sqlMessage : "";

  return `${message} ${sqlMessage}`.includes("users_email_unique");
}

/** Membuat service registrasi yang menyimpan password bcrypt dan mengenali email duplikat. */
export function createUserService(
  insertUser: InsertUser = async (user) => {
    await getDatabase().insert(users).values(user);
  },
  hashPassword: PasswordHasher = (password) =>
    Bun.password.hash(password, { algorithm: "bcrypt" }),
) {
  return async (input: RegisterUserInput): Promise<RegisterUserResult> => {
    const passwordHash = await hashPassword(input.password);

    try {
      await insertUser({
        name: input.name,
        email: input.email,
        password: passwordHash,
      });
    } catch (error) {
      if (isEmailDuplicateError(error)) {
        return { kind: "email_exists" };
      }

      throw error;
    }

    return { kind: "created" };
  };
}

export const registerUser = createUserService();

/** Membuat service login yang memverifikasi password dan menyimpan sesi 30 hari. */
export function createLoginService(
  findUserByEmail: FindUserByEmail = async (email) => {
    const [user] = await getDatabase()
      .select({ id: users.id, password: users.password })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return user;
  },
  insertSession: InsertSession = async (session) => {
    await getDatabase().insert(sessions).values(session);
  },
  verifyPassword: PasswordVerifier = (password, passwordHash) =>
    Bun.password.verify(password, passwordHash),
  generateToken: TokenGenerator = () => crypto.randomUUID(),
) {
  return async (input: LoginUserInput): Promise<LoginUserResult> => {
    const user = await findUserByEmail(input.email);
    const passwordHash = user?.password ?? (await dummyPasswordHash);
    const passwordMatches = await verifyPassword(input.password, passwordHash);

    if (!user || !passwordMatches) {
      return { kind: "invalid_credentials" };
    }

    const token = generateToken();
    await insertSession({
      tokenHash: hashSessionToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    });
    return { kind: "authenticated", token };
  };
}

export const loginUser = createLoginService();

/** Membuat service pencarian profil user dari token sesi yang belum kedaluwarsa. */
export function createCurrentUserService(
  findUserBySessionToken: FindUserBySessionToken = async (tokenHash) => {
    const [user] = await getDatabase()
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);
    return user;
  },
) {
  return async (token: string): Promise<CurrentUserResult> => {
    const user = await findUserBySessionToken(hashSessionToken(token));
    if (!user || user.expiresAt.getTime() <= Date.now()) {
      return { kind: "unauthorized" };
    }

    return {
      kind: "authenticated",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        created_at: user.createdAt.toISOString(),
      },
    };
  };
}

export const getCurrentUser = createCurrentUserService();

/** Membuat service logout yang menghapus sesi berdasarkan digest token. */
export function createLogoutService(
  deleteSessionByToken: DeleteSessionByToken = async (tokenHash) => {
    const [result] = await getDatabase()
      .delete(sessions)
      .where(eq(sessions.tokenHash, tokenHash));
    return result.affectedRows === 1;
  },
) {
  return async (token: string): Promise<LogoutResult> => {
    const deleted = await deleteSessionByToken(hashSessionToken(token));
    return deleted ? { kind: "logged_out" } : { kind: "unauthorized" };
  };
}

export const logoutUser = createLogoutService();
