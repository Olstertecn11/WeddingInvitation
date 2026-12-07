import mysql from "mysql2/promise";

export async function createDatabaseConnection() {
  return mysql.createConnection({
    host: process.env.DATABASE_HOST,
    port: Number(process.env.DATABASE_PORT || 3306),
    database: process.env.DATABASE_NAME,
    user: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
    ssl: process.env.DATABASE_SSL === "false"
      ? undefined
      : { rejectUnauthorized: true },
  });
}

export async function getWeddingReminderRecords(connection, invitationCode = null) {
  const codeFilter = invitationCode
    ? "AND (i.code = ? OR ig.code = ?)"
    : "";
  const params = invitationCode ? [invitationCode, invitationCode] : [];
  const [rows] = await connection.execute(
    `SELECT r.id AS rsvp_id, r.contact_name, r.contact_email,
            i.id AS invitation_id, i.code AS invitation_code,
            i.display_name, i.link_mode,
            ig.id AS guest_id, ig.code AS guest_code, ig.full_name,
            CASE
              WHEN rgr.attendance_status IS NOT NULL
                   AND rgr.attendance_status <> 'pending'
                THEN rgr.attendance_status
              ELSE COALESCE(ig.attendance_status, 'pending')
            END AS attendance_status
     FROM rsvps r
     INNER JOIN invitations i ON i.id = r.invitation_id
     INNER JOIN invitation_guests ig ON ig.invitation_id = i.id
     LEFT JOIN rsvp_guest_responses rgr
       ON rgr.rsvp_id = r.id AND rgr.invitation_guest_id = ig.id
     WHERE i.status = 'active'
       AND (r.invitation_guest_id IS NULL OR r.invitation_guest_id = ig.id)
       ${codeFilter}
     ORDER BY r.id, ig.is_primary DESC, ig.id`,
    params,
  );

  const byRsvp = new Map();
  for (const row of rows) {
    let record = byRsvp.get(Number(row.rsvp_id));
    if (!record) {
      record = {
        rsvpId: row.rsvp_id,
        contactName: row.contact_name,
        contactEmail: row.contact_email,
        invitation: {
          id: row.invitation_id,
          code: row.invitation_code,
          displayName: row.display_name,
          linkMode: row.link_mode,
        },
        guests: [],
      };
      byRsvp.set(Number(row.rsvp_id), record);
    }
    record.guests.push({
      id: row.guest_id,
      code: row.guest_code,
      fullName: row.full_name,
      attendanceStatus: row.attendance_status,
    });
  }

  return [...byRsvp.values()].filter((record) =>
    record.guests.some((guest) => guest.attendanceStatus === "attending"),
  );
}
