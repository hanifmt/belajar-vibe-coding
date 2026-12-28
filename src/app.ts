import { Elysia } from "elysia";
import { checkDatabaseConnection } from "./db";
import { createUsersRoute } from "./routes/users-route";
import {
  getCurrentUser,
  loginUser,
  registerUser,
  type CurrentUserResult,
  type LoginUserInput,
  type LoginUserResult,
  type RegisterUserInput,
  type RegisterUserResult,
} from "./services/user-service";

type DatabaseCheck = () => Promise<void>;
type UserRegistration = (input: RegisterUserInput) => Promise<RegisterUserResult>;
type UserLogin = (input: LoginUserInput) => Promise<LoginUserResult>;
type CurrentUserLookup = (token: string) => Promise<CurrentUserResult>;

export function createApp(
  databaseCheck: DatabaseCheck = checkDatabaseConnection,
  userRegistration: UserRegistration = registerUser,
  userLogin: UserLogin = loginUser,
  currentUser: CurrentUserLookup = getCurrentUser,
) {
  return new Elysia()
    .use(createUsersRoute(userRegistration, userLogin, currentUser))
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
