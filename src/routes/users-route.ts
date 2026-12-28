import { Elysia, t } from "elysia";
import { registerUser, type RegisterUserInput } from "../services/user-service";

type RegisterUser = (input: RegisterUserInput) => Promise<
  { kind: "created" } | { kind: "email_exists" }
>;

export function createUsersRoute(register: RegisterUser = registerUser) {
  return new Elysia().post(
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
  );
}
