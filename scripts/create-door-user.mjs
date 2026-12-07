import crypto from "node:crypto";
import { promisify } from "node:util";
import mysql from "mysql2/promise";

const scrypt = promisify(crypto.scrypt);
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keyLength: 64 };

function requiredEnv(key) {
  const value = process.env[key];
  if (!value) throw new Error(`${key} is required`);
  return value;
}

async function hashPassword(password) {
  if (password.length < 12) throw new Error("DOOR_PASSWORD must contain at least 12 characters");
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT_PARAMS.keyLength, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
  });
  return [
    "scrypt",
    SCRYPT_PARAMS.N,
    SCRYPT_PARAMS.r,
    SCRYPT_PARAMS.p,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

const username = requiredEnv("DOOR_USERNAME").trim().toLowerCase();
const passwordHash = await hashPassword(requiredEnv("DOOR_PASSWORD"));
const connection = await mysql.createConnection({
  host: requiredEnv("DATABASE_HOST"),
  port: Number(process.env.DATABASE_PORT || 3306),
  database: requiredEnv("DATABASE_NAME"),
  user: requiredEnv("DATABASE_USER"),
  password: requiredEnv("DATABASE_PASSWORD"),
  ssl: process.env.DATABASE_SSL === "false" ? undefined : { rejectUnauthorized: true },
});

try {
  const [result] = await connection.execute(
    `INSERT INTO door_users (username, password_hash, is_active, updated_at)
     VALUES (?, ?, 1, NOW())
     ON DUPLICATE KEY UPDATE
       password_hash = VALUES(password_hash),
       is_active = 1,
       updated_at = NOW()`,
    [username, passwordHash],
  );
  console.log(JSON.stringify({ username, action: result.insertId ? "created" : "updated" }));
} finally {
  await connection.end();
}
