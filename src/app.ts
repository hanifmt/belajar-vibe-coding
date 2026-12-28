import { Elysia } from "elysia";
import { checkDatabaseConnection } from "./db";

type DatabaseCheck = () => Promise<void>;

export function createApp(databaseCheck: DatabaseCheck = checkDatabaseConnection) {
  return new Elysia().get("/health", async ({ set }) => {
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
