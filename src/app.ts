import { Elysia } from "elysia";
import { checkDatabaseConnection } from "./db";
import { createUsersRoute } from "./routes/users-route";
import {
  registerUser,
  type RegisterUserInput,
  type RegisterUserResult,
} from "./services/user-service";

type DatabaseCheck = () => Promise<void>;
type UserRegistration = (input: RegisterUserInput) => Promise<RegisterUserResult>;

export function createApp(
  databaseCheck: DatabaseCheck = checkDatabaseConnection,
  userRegistration: UserRegistration = registerUser,
) {
  return new Elysia()
    .use(createUsersRoute(userRegistration))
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
