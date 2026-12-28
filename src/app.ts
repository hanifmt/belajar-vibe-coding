import { Elysia } from "elysia";
import { checkDatabaseConnection } from "./db";
import { createUsersRoute } from "./routes/users-route";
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
  type RegisterUserResult,
} from "./services/user-service";

type DatabaseCheck = () => Promise<void>;
type UserRegistration = (input: RegisterUserInput) => Promise<RegisterUserResult>;
type UserLogin = (input: LoginUserInput) => Promise<LoginUserResult>;
type CurrentUserLookup = (token: string) => Promise<CurrentUserResult>;
type UserLogout = (token: string) => Promise<LogoutResult>;

export function createApp(
  databaseCheck: DatabaseCheck = checkDatabaseConnection,
  userRegistration: UserRegistration = registerUser,
  userLogin: UserLogin = loginUser,
  currentUser: CurrentUserLookup = getCurrentUser,
  userLogout: UserLogout = logoutUser,
) {
  return new Elysia()
    .onError(({ code, set }) => {
      if (
        code === "VALIDATION" ||
        code === "NOT_FOUND" ||
        code === "PARSE" ||
        code === "INVALID_COOKIE_SIGNATURE"
      ) {
        return;
      }

      console.error("Unhandled application error:", code);
      set.status = 500;
      return { error: "Internal Server Error" };
    })
    .use(createUsersRoute(userRegistration, userLogin, currentUser, userLogout))
    .get("/health", async ({ set }) => {
      try {
        await databaseCheck();
        return { status: "ok", database: "connected" };
      } catch (error) {
        console.error("Health check could not reach MySQL:", error);
        set.status = 503;
        return { status: "error", database: "disconnected" };
      }
    });
}
