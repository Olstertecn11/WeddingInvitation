import { NextResponse } from "next/server";
import {
  DOOR_COOKIE,
  getDoorCookieOptions,
  revokeDoorSession,
} from "@/lib/door-auth";

export const runtime = "nodejs";

export async function POST(request) {
  await revokeDoorSession(request.cookies.get(DOOR_COOKIE)?.value);
  const response = NextResponse.json({ message: "Sesión de puerta cerrada." });
  response.cookies.set(DOOR_COOKIE, "", { ...getDoorCookieOptions(), maxAge: 0 });
  return response;
}
