import { createApp } from "./app";
import { closeDatabase } from "./db";

const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid port number.");
}

const app = createApp()
  .onStop(closeDatabase)
  .listen(port);

console.info(`Backend listening at ${app.server?.url}`);
