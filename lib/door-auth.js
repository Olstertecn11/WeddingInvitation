import crypto from "node:crypto";
import { getPool } from "@/lib/db";
import { verifyAdminPassword } from "@/lib/admin-auth";

export const DOOR_COOKIE = "wedding_door";
const SESSION_TTL_SECONDS = 60 * 60 * 12;

function hashSessionToken(token = "") {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function findDoorUserByUsername(username) {
  const normalized = String(username || "").trim().toLowerCase();
  if (!normalized) return null;
  const [rows] = await getPool().execute(
    `SELECT id, username, password_hash, is_active
     FROM door_users WHERE username = ? LIMIT 1`,
    [normalized],
  );
  return rows[0] || null;
}

export { verifyAdminPassword as verifyDoorPassword };

export async function createDoorSession(user, request) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  await getPool().execute(
    `INSERT INTO door_sessions (door_user_id, token_hash, user_agent, expires_at)
     VALUES (?, ?, ?, FROM_UNIXTIME(?))`,
    [
      user.id,
      hashSessionToken(token),
      String(request.headers.get("user-agent") || "").slice(0, 500) || null,
      expiresAt,
    ],
  );
  await getPool().execute(
    "UPDATE door_users SET last_login_at = NOW() WHERE id = ?",
    [user.id],
  );
  return token;
}

export async function getDoorSession(token = "") {
  if (!token) return null;
  const [rows] = await getPool().execute(
    `SELECT s.id, s.door_user_id, u.username
     FROM door_sessions s
     INNER JOIN door_users u ON u.id = s.door_user_id
     WHERE s.token_hash = ? AND s.expires_at > NOW()
       AND s.revoked_at IS NULL AND u.is_active = 1
     LIMIT 1`,
    [hashSessionToken(token)],
  );
  return rows[0] || null;
}

export async function isValidDoorSession(token = "") {
  return Boolean(await getDoorSession(token));
}

export async function requestIsDoor(request) {
  return isValidDoorSession(request.cookies.get(DOOR_COOKIE)?.value);
}

export async function revokeDoorSession(token = "") {
  if (!token) return;
  await getPool().execute(
    `UPDATE door_sessions SET revoked_at = NOW()
     WHERE token_hash = ? AND revoked_at IS NULL`,
    [hashSessionToken(token)],
  );
}

export function getDoorCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
  };
}
