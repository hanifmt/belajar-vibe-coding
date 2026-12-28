import { sql } from "drizzle-orm";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { createPool, type Pool } from "mysql2";
import { schema } from "./schema";

type Database = MySql2Database<typeof schema> & { $client: Pool };

let pool: Pool | undefined;
let database: Database | undefined;

export function getDatabase(): Database {
  if (database) {
    return database;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL must be set to connect to MySQL.");
  }

  const newPool = createPool(connectionString);
  const newDatabase = drizzle(newPool, { schema, mode: "default" });
  pool = newPool;
  database = newDatabase;
  return newDatabase;
}

export async function checkDatabaseConnection() {
  const database = getDatabase();
  await database.execute(sql`select 1`);
}

export async function closeDatabase() {
  const currentPool = pool;
  if (currentPool) {
    await new Promise<void>((resolve, reject) => {
      currentPool.end((error) => (error ? reject(error) : resolve()));
    });
    pool = undefined;
    database = undefined;
  }
}
