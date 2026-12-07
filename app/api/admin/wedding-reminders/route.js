import { NextResponse } from "next/server";
import { requestIsAdmin } from "@/lib/admin-auth";
import { getPool } from "@/lib/db";
import { getWeddingReminderOverview, sendWeddingReminderOnce } from "@/lib/wedding-reminder-delivery";
import { getWeddingReminderRecords } from "@/scripts/wedding-reminder-data.mjs";

export const runtime = "nodejs";

function unauthorized() {
  return NextResponse.json({ message: "Tu sesión administrativa no es válida." }, { status: 401 });
}

export async function GET(request) {
  if (!(await requestIsAdmin(request))) return unauthorized();

  let connection;
  try {
    connection = await getPool().getConnection();
    const overview = await getWeddingReminderOverview(connection);
    return NextResponse.json(overview, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Wedding reminder preview failed:", error);
    return NextResponse.json({ message: "No pudimos preparar la lista de recordatorios." }, { status: 500 });
  } finally {
    connection?.release();
  }
}

export async function POST(request) {
  if (!(await requestIsAdmin(request))) return unauthorized();

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "La solicitud de envío no es válida." }, { status: 400 });
  }

  const rsvpId = Number(payload.rsvpId);
  if (!Number.isSafeInteger(rsvpId) || rsvpId < 1) {
    return NextResponse.json({ message: "El RSVP indicado no es válido." }, { status: 400 });
  }

  let connection;
  try {
    connection = await getPool().getConnection();
    const records = await getWeddingReminderRecords(connection);
    const record = records.find((item) => Number(item.rsvpId) === rsvpId);
    if (!record) {
      return NextResponse.json({
        status: "ineligible",
        message: "Este RSVP ya no tiene una invitación activa con asistentes confirmados.",
      });
    }

    const result = await sendWeddingReminderOnce(connection, record);
    return NextResponse.json(result, { status: result.status === "failed" ? 502 : 200 });
  } catch (error) {
    console.error("Wedding reminder send failed:", error);
    return NextResponse.json({ status: "failed", message: "No pudimos procesar este recordatorio." }, { status: 500 });
  } finally {
    connection?.release();
  }
}
