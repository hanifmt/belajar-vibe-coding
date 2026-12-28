import { getDatabase } from "../db";
import { users } from "../db/schema";

export type RegisterUserInput = {
  name: string;
  email: string;
  password: string;
};

export type RegisterUserResult = { kind: "created" } | { kind: "email_exists" };

type InsertUser = (
  user: Pick<typeof users.$inferInsert, "name" | "email" | "password">,
) => Promise<void>;
type PasswordHasher = (password: string) => Promise<string>;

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
