import { NextResponse } from "next/server";
import {
  createDoorSession,
  DOOR_COOKIE,
  findDoorUserByUsername,
  getDoorCookieOptions,
  verifyDoorPassword,
} from "@/lib/door-auth";

export const runtime = "nodejs";

const DUMMY_HASH = "scrypt$16384$8$1$0000000000000000000000==$0000000000000000000000==";

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const username = String(body.username || "").trim().toLowerCase().slice(0, 100);
    const password = String(body.password || "").slice(0, 200);
    if (!username || !password) {
      return NextResponse.json({ message: "El usuario y la contraseña son obligatorios." }, { status: 400 });
    }

    const user = await findDoorUserByUsername(username);
    const validPassword = await verifyDoorPassword(password, user?.password_hash || DUMMY_HASH);
    if (!user || !user.is_active || !validPassword) {
      return NextResponse.json({ message: "El usuario o la contraseña no son correctos." }, { status: 401 });
    }

    const token = await createDoorSession(user, request);
    const response = NextResponse.json({ message: "Sesión de puerta iniciada." });
    response.cookies.set(DOOR_COOKIE, token, getDoorCookieOptions());
    return response;
  } catch (error) {
    console.error("Door login failed:", error);
    return NextResponse.json({ message: "No fue posible iniciar sesión." }, { status: 500 });
  }
}
