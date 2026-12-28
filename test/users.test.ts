import { expect, test } from "bun:test";
import { createApp } from "../src/app";
import { createUserService, type RegisterUserInput } from "../src/services/user-service";

const registrationInput: RegisterUserInput = {
  name: "Admin",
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
