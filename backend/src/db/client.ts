import "dotenv/config";
import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const database = new Database(process.env.DATABASE_PATH ?? "backend.sqlite");
database.pragma("foreign_keys = ON");
database.exec(readFileSync(join(__dirname, "schema.sql"), "utf8"));

export default database;
