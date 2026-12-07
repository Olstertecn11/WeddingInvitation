import { NextResponse } from "next/server";
import { requestIsAdmin } from "@/lib/admin-auth";
import { requestIsDoor } from "@/lib/door-auth";
import { cleanText } from "@/lib/invitations";
import { getPool } from "@/lib/db";

export const runtime = "nodejs";

function unauthorized() {
  return NextResponse.json({ message: "Inicia sesión con una cuenta autorizada para puerta." }, { status: 401 });
}

async function requestCanAccessDoor(request) {
  return (await requestIsDoor(request)) || (await requestIsAdmin(request));
}

const attendingSql = `(
  ig.attendance_status = 'attending' OR EXISTS (
    SELECT 1 FROM rsvp_guest_responses rgr
    INNER JOIN rsvps r ON r.id = rgr.rsvp_id
    WHERE rgr.invitation_guest_id = ig.id
      AND r.invitation_id = ig.invitation_id
      AND rgr.attendance_status = 'attending'
  )
)`;

export async function GET(request) {
  if (!(await requestCanAccessDoor(request))) return unauthorized();
  try {
    const [totals] = await getPool().execute(
      `SELECT COUNT(*) AS expected,
              SUM(ig.checked_in_at IS NOT NULL) AS checkedIn
       FROM invitation_guests ig
       INNER JOIN invitations i ON i.id = ig.invitation_id
       WHERE i.status = 'active' AND ${attendingSql}`,
    );
    const [guests] = await getPool().execute(
      `SELECT ig.id, ig.full_name AS fullName, ig.checked_in_at AS checkedInAt,
              i.display_name AS invitationName
       FROM invitation_guests ig
       INNER JOIN invitations i ON i.id = ig.invitation_id
       WHERE i.status = 'active' AND ig.checked_in_at IS NOT NULL
         AND ${attendingSql}
       ORDER BY ig.checked_in_at DESC, ig.full_name`,
    );
    return NextResponse.json({
      expected: Number(totals[0]?.expected || 0),
      checkedIn: Number(totals[0]?.checkedIn || 0),
      guests,
    });
  } catch (error) {
    console.error("Check-in dashboard failed:", error);
    return NextResponse.json({ message: "No pudimos consultar las entradas." }, { status: 500 });
  }
}

export async function POST(request) {
  if (!(await requestCanAccessDoor(request))) return unauthorized();
  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "No pudimos leer el código escaneado." }, { status: 400 });
  }

  const scanned = cleanText(payload.code, 500);
  let code = scanned;
  try {
    if (/^https?:\/\//i.test(scanned)) {
      const url = new URL(scanned);
      code = decodeURIComponent(url.pathname.split("/").filter(Boolean).at(-1) || "");
    }
  } catch {
    return NextResponse.json({ message: "El QR no contiene un enlace válido." }, { status: 400 });
  }
  code = cleanText(code, 64);
  if (!code) return NextResponse.json({ message: "No encontramos un código en el QR." }, { status: 400 });

  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const [guestCodes] = await connection.execute(
      `SELECT ig.id AS guestId, ig.invitation_id AS invitationId,
              ig.full_name AS fullName, i.display_name AS invitationName,
              i.status, 'individual' AS scanMode
       FROM invitation_guests ig
       INNER JOIN invitations i ON i.id = ig.invitation_id
       WHERE ig.code = ? LIMIT 1 FOR UPDATE`,
      [code],
    );
    const [groupCodes] = guestCodes.length ? [[]] : await connection.execute(
      `SELECT id AS invitationId, display_name AS invitationName, status,
              'group' AS scanMode
       FROM invitations WHERE code = ? AND link_mode = 'group' LIMIT 1 FOR UPDATE`,
      [code],
    );
    const target = guestCodes[0] || groupCodes[0];
    if (!target || target.status !== "active") {
      await connection.rollback();
      return NextResponse.json({ message: "QR no válido o invitación desactivada." }, { status: 404 });
    }

    let guests;
    if (target.scanMode === "group") {
      const [rows] = await connection.execute(
        `SELECT ig.id AS guestId, ig.full_name AS fullName,
                ig.checked_in_at AS checkedInAt
         FROM invitation_guests ig
         WHERE ig.invitation_id = ? AND ${attendingSql}
         ORDER BY ig.is_primary DESC, ig.id FOR UPDATE`,
        [target.invitationId],
      );
      guests = rows;
    } else {
      const [rows] = await connection.execute(
        `SELECT ig.id AS guestId, ig.full_name AS fullName,
                ig.checked_in_at AS checkedInAt
         FROM invitation_guests ig
         WHERE ig.id = ? AND ${attendingSql} FOR UPDATE`,
        [target.guestId],
      );
      guests = rows;
    }

    if (!guests.length) {
      await connection.rollback();
      return NextResponse.json({ message: "Esta persona no tiene asistencia confirmada." }, { status: 409 });
    }
    const alreadyEntered = guests.filter((guest) => guest.checkedInAt);
    const waitingToEnter = guests.filter((guest) => !guest.checkedInAt);
    if (!waitingToEnter.length) {
      await connection.rollback();
      return NextResponse.json({
        message: "Este QR ya fue utilizado. La entrada ya quedó registrada.",
        alreadyUsed: true,
        guests: guests.map((guest) => ({ ...guest, checkedIn: Boolean(guest.checkedInAt) })),
      }, { status: 409 });
    }

    await connection.execute(
      `UPDATE invitation_guests SET checked_in_at = NOW(), updated_at = NOW()
       WHERE id IN (${waitingToEnter.map(() => "?").join(",")}) AND checked_in_at IS NULL`,
      waitingToEnter.map((guest) => guest.guestId),
    );
    await connection.commit();
    return NextResponse.json({
      message: guests.length === 1
        ? "Entrada autorizada. ¡Bienvenido!"
        : alreadyEntered.length
          ? `Entrada autorizada para ${waitingToEnter.length} personas nuevas; ${alreadyEntered.length} ya habían ingresado.`
          : `Entrada autorizada para ${waitingToEnter.length} personas.`,
      alreadyUsed: false,
      guests: guests.map((guest) => ({ ...guest, checkedIn: true })),
    });
  } catch (error) {
    await connection.rollback();
    console.error("Guest check-in failed:", error);
    return NextResponse.json({ message: "No pudimos registrar la entrada." }, { status: 500 });
  } finally {
    connection.release();
  }
}
