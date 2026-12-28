import { expect, mock, spyOn, test } from "bun:test";
import { createApp } from "../src/app";

test("health check reports the database as connected", async () => {
  const app = createApp(async () => {});
  const response = await app.handle(new Request("http://localhost/health"));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    status: "ok",
    database: "connected",
  });
});

test("health check returns unavailable when the database check fails", async () => {
  const errorSpy = spyOn(console, "error").mockImplementation(() => {});
  const app = createApp(async () => {
    throw new Error("connection failed");
  });

  try {
    const response = await app.handle(new Request("http://localhost/health"));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: "error",
      database: "disconnected",
    });
    expect(errorSpy).toHaveBeenCalled();
  } finally {
    mock.restore();
  }
});
