import { expect, mock, spyOn, test } from "bun:test";
import { createApp } from "../src/app";
import {
  createCurrentUserService,
  createLoginService,
  createLogoutService,
  createUserService,
  hashSessionToken,
  type LoginUserInput,
  type RegisterUserInput,
} from "../src/services/user-service";

const registrationInput: RegisterUserInput = {
  name: "Admin",
  email: "admin@mail.com",
  password: "admin",
};

const loginInput: LoginUserInput = {
  email: "admin@mail.com",
  password: "admin",
};

test("user registration stores a bcrypt hash and returns only the success response", async () => {
  let insertedUser: { name: string; email: string; password: string } | undefined;
  const register = createUserService(async (user) => {
    insertedUser = user;
  });
  const app = createApp(async () => {}, register);
  const response = await app.handle(
    new Request("http://localhost/api/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(registrationInput),
    }),
  );

  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ data: "OK" });
  expect(insertedUser).toMatchObject({
    name: "Admin",
    email: "admin@mail.com",
  });
  if (!insertedUser) {
    throw new Error("Expected user to be inserted");
  }
  expect(insertedUser.password).not.toBe("admin");
  expect(await Bun.password.verify("admin", insertedUser.password)).toBe(true);
});

test("duplicate email returns the specified conflict response", async () => {
  const duplicateError = Object.assign(
    new Error("Duplicate entry 'admin@mail.com' for key 'users.users_email_unique'"),
    { code: "ER_DUP_ENTRY" },
  );
  const register = createUserService(async () => {
    throw duplicateError;
  });
  const app = createApp(async () => {}, register);
  const response = await app.handle(
    new Request("http://localhost/api/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(registrationInput),
    }),
  );

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: "Email sudah terdaftar" });
});

test("invalid registration input returns 422 without calling the service", async () => {
  let registrationCalled = false;
  const app = createApp(async () => {}, async () => {
    registrationCalled = true;
    return { kind: "created" };
  });
  const response = await app.handle(
    new Request("http://localhost/api/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...registrationInput, email: "invalid-email" }),
    }),
  );

  expect(response.status).toBe(422);
  expect(registrationCalled).toBe(false);
});

test("non-email database errors are not converted to duplicate-email results", async () => {
  const databaseError = Object.assign(
    new Error("Duplicate entry for key 'users.some_other_unique_index'"),
    { code: "ER_DUP_ENTRY" },
  );
  const register = createUserService(async () => {
    throw databaseError;
  });

  await expect(register(registrationInput)).rejects.toBe(databaseError);
});

test("unexpected service errors return a generic JSON response without exposing details", async () => {
  const sensitiveErrorMessage = "SQL query failed with password=secret";
  const errorSpy = spyOn(console, "error").mockImplementation(() => {});
  const app = createApp(
    async () => {},
    async () => {
      throw new Error(sensitiveErrorMessage);
    },
  );

  try {
    const response = await app.handle(
      new Request("http://localhost/api/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(registrationInput),
      }),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal Server Error" });
    expect(errorSpy).toHaveBeenCalledWith("Unhandled application error:", "UNKNOWN");
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(sensitiveErrorMessage);
  } finally {
    mock.restore();
  }
});

test("login verifies bcrypt, stores a session, and returns its UUID token", async () => {
  const passwordHash = await Bun.password.hash("admin", { algorithm: "bcrypt" });
  let insertedSession:
    | { tokenHash: string; userId: number; expiresAt: Date }
    | undefined;
  const login = createLoginService(
    async () => ({ id: 42, password: passwordHash }),
    async (session) => {
      insertedSession = session;
    },
  );
  const app = createApp(async () => {}, async () => ({ kind: "created" }), login);
  const requestStartedAt = Date.now();
  const response = await app.handle(
    new Request("http://localhost/api/users/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(loginInput),
    }),
  );
  const body = await response.json();

  expect(response.status).toBe(200);
  expect(body.data).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );
  expect(insertedSession).toMatchObject({
    tokenHash: hashSessionToken(body.data),
    userId: 42,
  });
  if (!insertedSession) {
    throw new Error("Expected session to be inserted");
  }
  expect(insertedSession.tokenHash).not.toBe(body.data);
  expect(insertedSession.expiresAt.getTime()).toBeGreaterThanOrEqual(
    requestStartedAt + 30 * 24 * 60 * 60 * 1000,
  );
  expect(insertedSession.expiresAt.getTime()).toBeLessThanOrEqual(
    Date.now() + 30 * 24 * 60 * 60 * 1000,
  );
  expect(JSON.stringify(body)).not.toContain(passwordHash);
});

test("unknown email and wrong password return the same error and do not create sessions", async () => {
  const passwordHash = await Bun.password.hash("admin", { algorithm: "bcrypt" });
  const responses = [];
  let sessionInsertions = 0;
  let passwordVerifications = 0;

  for (const scenario of [
    { user: undefined, password: "admin" },
    { user: { id: 42, password: passwordHash }, password: "wrong-password" },
  ]) {
    const login = createLoginService(
      async () => scenario.user,
      async () => {
        sessionInsertions += 1;
      },
      async (password, storedHash) => {
        passwordVerifications += 1;
        return Bun.password.verify(password, storedHash);
      },
    );
    const app = createApp(async () => {}, async () => ({ kind: "created" }), login);
    const response = await app.handle(
      new Request("http://localhost/api/users/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...loginInput, password: scenario.password }),
      }),
    );
    responses.push({ status: response.status, body: await response.json() });
  }

  expect(responses).toEqual([
    { status: 401, body: { error: "Email atau password salah" } },
    { status: 401, body: { error: "Email atau password salah" } },
  ]);
  expect(sessionInsertions).toBe(0);
  expect(passwordVerifications).toBe(2);
});

test("invalid login input returns 422 without calling the login service", async () => {
  let loginCalled = false;
  const app = createApp(
    async () => {},
    async () => ({ kind: "created" }),
    async () => {
      loginCalled = true;
      return { kind: "invalid_credentials" };
    },
  );
  const response = await app.handle(
    new Request("http://localhost/api/users/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...loginInput, email: "invalid-email" }),
    }),
  );

  expect(response.status).toBe(422);
  expect(loginCalled).toBe(false);
});

test("session persistence errors are propagated by the login service", async () => {
  const passwordHash = await Bun.password.hash("admin", { algorithm: "bcrypt" });
  const databaseError = new Error("session insert failed");
  const login = createLoginService(
    async () => ({ id: 42, password: passwordHash }),
    async () => {
      throw databaseError;
    },
  );

  await expect(login(loginInput)).rejects.toBe(databaseError);
});

test("current user returns only public profile fields for a valid bearer token", async () => {
  const token = "550e8400-e29b-41d4-a716-446655440000";
  let receivedTokenHash: string | undefined;
  const currentUser = createCurrentUserService(async (sessionToken) => {
    receivedTokenHash = sessionToken;
    return {
      id: 1,
      name: "Admin",
      email: "admin@mail.com",
      createdAt: new Date("2026-12-28T10:00:00.000Z"),
      expiresAt: new Date(Date.now() + 1000),
    };
  });
  const app = createApp(
    async () => {},
    async () => ({ kind: "created" }),
    async () => ({ kind: "invalid_credentials" }),
    currentUser,
  );
  const response = await app.handle(
    new Request("http://localhost/api/users/current", {
      headers: { authorization: `Bearer ${token}` },
    }),
  );
  const body = await response.json();

  expect(response.status).toBe(200);
  expect(receivedTokenHash).toBe(hashSessionToken(token));
  expect(receivedTokenHash).not.toBe(token);
  expect(body).toEqual({
    data: {
      id: 1,
      name: "Admin",
      email: "admin@mail.com",
      created_at: "2026-12-28T10:00:00.000Z",
    },
  });
  expect(Object.keys(body.data).sort()).toEqual(["created_at", "email", "id", "name"]);
  expect(JSON.stringify(body)).not.toContain(token);
});

test("missing or malformed authorization headers return the same unauthorized response", async () => {
  let currentUserCalled = false;
  const app = createApp(
    async () => {},
    async () => ({ kind: "created" }),
    async () => ({ kind: "invalid_credentials" }),
    async () => {
      currentUserCalled = true;
      return { kind: "unauthorized" };
    },
  );

  for (const authorization of [undefined, "Basic token", "Bearer ", "Bearer token extra"]) {
    const headers = authorization ? { authorization } : undefined;
    const response = await app.handle(
      new Request("http://localhost/api/users/current", { headers }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  }

  expect(currentUserCalled).toBe(false);
});

test("an unknown session token returns unauthorized", async () => {
  const app = createApp(
    async () => {},
    async () => ({ kind: "created" }),
    async () => ({ kind: "invalid_credentials" }),
    createCurrentUserService(async () => undefined),
  );
  const response = await app.handle(
    new Request("http://localhost/api/users/current", {
      headers: { authorization: "Bearer unknown-token" },
    }),
  );

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "Unauthorized" });
});

test("an expired session returns unauthorized", async () => {
  const currentUser = createCurrentUserService(async () => ({
    id: 1,
    name: "Admin",
    email: "admin@mail.com",
    createdAt: new Date("2026-12-28T10:00:00.000Z"),
    expiresAt: new Date(Date.now() - 1),
  }));
  const app = createApp(
    async () => {},
    async () => ({ kind: "created" }),
    async () => ({ kind: "invalid_credentials" }),
    currentUser,
  );
  const response = await app.handle(
    new Request("http://localhost/api/users/current", {
      headers: { authorization: "Bearer expired-token" },
    }),
  );

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "Unauthorized" });
});

test("current-user database errors are not converted into unauthorized results", async () => {
  const databaseError = new Error("session query failed");
  const currentUser = createCurrentUserService(async () => {
    throw databaseError;
  });

  await expect(currentUser("valid-looking-token")).rejects.toBe(databaseError);
});

test("logout deletes only the matching session and returns success", async () => {
  const token = "550e8400-e29b-41d4-a716-446655440000";
  const otherToken = "550e8400-e29b-41d4-a716-446655440001";
  const activeSessions = new Set([hashSessionToken(token), hashSessionToken(otherToken)]);
  let receivedTokenHash: string | undefined;
  const logout = createLogoutService(async (sessionTokenHash) => {
    receivedTokenHash = sessionTokenHash;
    return activeSessions.delete(sessionTokenHash);
  });
  const app = createApp(
    async () => {},
    async () => ({ kind: "created" }),
    async () => ({ kind: "invalid_credentials" }),
    async () => ({ kind: "unauthorized" }),
    logout,
  );
  const response = await app.handle(
    new Request("http://localhost/api/users/logout", {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    }),
  );

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: "OK" });
  expect(receivedTokenHash).toBe(hashSessionToken(token));
  expect(receivedTokenHash).not.toBe(token);
  expect(activeSessions).toEqual(new Set([hashSessionToken(otherToken)]));

  const repeatedLogout = await app.handle(
    new Request("http://localhost/api/users/logout", {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    }),
  );
  expect(repeatedLogout.status).toBe(401);
  expect(await repeatedLogout.json()).toEqual({ error: "Unauthorized" });
});

test("missing or malformed logout headers return unauthorized without calling the service", async () => {
  let logoutCalled = false;
  const app = createApp(
    async () => {},
    async () => ({ kind: "created" }),
    async () => ({ kind: "invalid_credentials" }),
    async () => ({ kind: "unauthorized" }),
    async () => {
      logoutCalled = true;
      return { kind: "unauthorized" };
    },
  );

  for (const authorization of [undefined, "Basic token", "Bearer ", "Bearer token extra"]) {
    const headers = authorization ? { authorization } : undefined;
    const response = await app.handle(
      new Request("http://localhost/api/users/logout", {
        method: "DELETE",
        headers,
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  }

  expect(logoutCalled).toBe(false);
});

test("unknown logout token returns unauthorized", async () => {
  const app = createApp(
    async () => {},
    async () => ({ kind: "created" }),
    async () => ({ kind: "invalid_credentials" }),
    async () => ({ kind: "unauthorized" }),
    createLogoutService(async () => false),
  );
  const response = await app.handle(
    new Request("http://localhost/api/users/logout", {
      method: "DELETE",
      headers: { authorization: "Bearer unknown-token" },
    }),
  );

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "Unauthorized" });
});

test("logout database errors are propagated by the service", async () => {
  const databaseError = new Error("session delete failed");
  const logout = createLogoutService(async () => {
    throw databaseError;
  });

  await expect(logout("valid-looking-token")).rejects.toBe(databaseError);
});
