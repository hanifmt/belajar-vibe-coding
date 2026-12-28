import { Elysia, t } from "elysia";
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  type CurrentUserResult,
  type LoginUserInput,
  type LoginUserResult,
  type LogoutResult,
  type RegisterUserInput,
} from "../services/user-service";

type RegisterUser = (input: RegisterUserInput) => Promise<
  { kind: "created" } | { kind: "email_exists" }
>;
type LoginUser = (input: LoginUserInput) => Promise<LoginUserResult>;
type CurrentUserLookup = (token: string) => Promise<CurrentUserResult>;
type LogoutUser = (token: string) => Promise<LogoutResult>;

function getBearerToken(authorization: string | undefined): string | undefined {
  const match = authorization?.trim().match(/^Bearer\s+(\S+)$/i);
  return match?.[1];
}

export function createUsersRoute(
  register: RegisterUser = registerUser,
  login: LoginUser = loginUser,
  currentUser: CurrentUserLookup = getCurrentUser,
  logout: LogoutUser = logoutUser,
) {
  return new Elysia()
    .post(
      "/api/users",
      async ({ body, set }) => {
        const result = await register(body);

        if (result.kind === "email_exists") {
          set.status = 409;
          return { error: "Email sudah terdaftar" };
        }

        set.status = 201;
        return { data: "OK" };
      },
      {
        body: t.Object(
          {
            name: t.String({ minLength: 1, maxLength: 255 }),
            email: t.String({ format: "email", minLength: 1, maxLength: 255 }),
            password: t.String({ minLength: 1 }),
          },
          { additionalProperties: false },
        ),
      },
    )
    .post(
      "/api/users/login",
      async ({ body, set }) => {
        const result = await login(body);

        if (result.kind === "invalid_credentials") {
          set.status = 401;
          return { error: "Email atau password salah" };
        }

        set.status = 200;
        return { data: result.token };
      },
      {
        body: t.Object(
          {
            email: t.String({ format: "email", minLength: 1, maxLength: 255 }),
            password: t.String({ minLength: 1 }),
          },
          { additionalProperties: false },
        ),
      },
    )
    .get("/api/users/current", async ({ headers, set }) => {
      const token = getBearerToken(headers.authorization);

      if (!token) {
        set.status = 401;
        return { error: "Unauthorized" };
      }

      const result = await currentUser(token);
      if (result.kind === "unauthorized") {
        set.status = 401;
        return { error: "Unauthorized" };
      }

      set.status = 200;
      return { data: result.user };
    })
    .delete("/api/users/logout", async ({ headers, set }) => {
      const token = getBearerToken(headers.authorization);

      if (!token) {
        set.status = 401;
        return { error: "Unauthorized" };
      }

      const result = await logout(token);
      if (result.kind === "unauthorized") {
        set.status = 401;
        return { error: "Unauthorized" };
      }

      set.status = 200;
      return { data: "OK" };
    });
}
