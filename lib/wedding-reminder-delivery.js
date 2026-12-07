import { isValidEmail } from "./rsvp.js";
import { sendWeddingReminder } from "./wedding-reminder-email.js";
import { getWeddingReminderRecords } from "../scripts/wedding-reminder-data.mjs";

const SENDING_LOCK_MINUTES = 30;

export async function getWeddingReminderOverview(connection) {
  const records = await getWeddingReminderRecords(connection);
  const rsvpIds = records.map((record) => record.rsvpId);
  let deliveries = [];

  if (rsvpIds.length) {
    const [rows] = await connection.execute(
      `SELECT rsvp_id, status, sent_at, updated_at
       FROM wedding_reminder_deliveries
       WHERE rsvp_id IN (${rsvpIds.map(() => "?").join(",")})`,
      rsvpIds,
    );
    deliveries = rows;
  }

  const deliveryByRsvp = new Map(
    deliveries.map((delivery) => [Number(delivery.rsvp_id), delivery]),
  );
  const eligible = [];
  const alreadySentRecipients = [];
  let alreadySent = 0;
  let inProgress = 0;
  let invalidEmail = 0;

  for (const record of records) {
    const delivery = deliveryByRsvp.get(Number(record.rsvpId));
    if (delivery?.status === "sent") {
      alreadySent += 1;
      alreadySentRecipients.push({
        rsvpId: Number(record.rsvpId),
        invitation: record.invitation.displayName,
        contactName: record.contactName,
        email: record.contactEmail,
        guests: record.guests
          .filter((guest) => guest.attendanceStatus === "attending")
          .map((guest) => guest.fullName),
        sentAt: delivery.sent_at,
      });
      continue;
    }

    if (!isValidEmail(record.contactEmail || "")) {
      invalidEmail += 1;
      continue;
    }

    const recentLock = delivery?.status === "sending" &&
      new Date(delivery.updated_at).getTime() > Date.now() - SENDING_LOCK_MINUTES * 60_000;
    if (recentLock) {
      inProgress += 1;
      continue;
    }

    eligible.push({
      rsvpId: Number(record.rsvpId),
      invitation: record.invitation.displayName,
      contactName: record.contactName,
      email: record.contactEmail,
      guests: record.guests
        .filter((guest) => guest.attendanceStatus === "attending")
        .map((guest) => guest.fullName),
      previousAttemptFailed: delivery?.status === "failed",
    });
  }

  const [missingRows] = await connection.execute(
    `SELECT COUNT(*) AS total
     FROM invitation_guests ig
     INNER JOIN invitations i ON i.id = ig.invitation_id
     WHERE i.status = 'active'
       AND (ig.attendance_status = 'attending' OR EXISTS (
         SELECT 1
         FROM rsvp_guest_responses rgr
         INNER JOIN rsvps r ON r.id = rgr.rsvp_id
         WHERE rgr.invitation_guest_id = ig.id
           AND r.invitation_id = i.id
           AND rgr.attendance_status = 'attending'
       ))
       AND NOT EXISTS (
         SELECT 1
         FROM rsvps r
         WHERE r.invitation_id = i.id
           AND (r.invitation_guest_id = ig.id OR
             (r.invitation_guest_id IS NULL AND i.link_mode = 'group'))
           AND r.contact_email IS NOT NULL
           AND TRIM(r.contact_email) <> ''
       )`,
  );

  return {
    eligible,
    eligibleCount: eligible.length,
    alreadySent,
    alreadySentRecipients,
    inProgress,
    invalidEmail,
    confirmedWithoutEmail: Number(missingRows[0]?.total || 0),
  };
}

export async function sendWeddingReminderOnce(connection, record) {
  const rsvpId = Number(record.rsvpId);
  const email = String(record.contactEmail || "").trim().toLowerCase();
  if (!Number.isInteger(rsvpId) || rsvpId < 1 || !isValidEmail(email)) {
    return { status: "ineligible", message: "El RSVP no tiene un correo válido." };
  }

  let reserved = false;
  try {
    await connection.beginTransaction();
    const [rsvpRows] = await connection.execute(
      `SELECT r.id, r.contact_email, i.status AS invitation_status
       FROM rsvps r
       INNER JOIN invitations i ON i.id = r.invitation_id
       WHERE r.id = ?
       FOR UPDATE`,
      [rsvpId],
    );

    if (!rsvpRows.length || rsvpRows[0].invitation_status !== "active" ||
        String(rsvpRows[0].contact_email || "").trim().toLowerCase() !== email) {
      await connection.rollback();
      return { status: "ineligible", message: "La invitación o el correo cambió. Actualiza la vista e intenta de nuevo." };
    }

    const [insertResult] = await connection.execute(
      `INSERT IGNORE INTO wedding_reminder_deliveries
       (rsvp_id, recipient_email, status, attempt_count, created_at, updated_at)
       VALUES (?, ?, 'sending', 1, NOW(), NOW())`,
      [rsvpId, email],
    );
    const [deliveryRows] = await connection.execute(
      `SELECT status, updated_at,
              updated_at >= NOW() - INTERVAL ${SENDING_LOCK_MINUTES} MINUTE AS lock_is_recent
       FROM wedding_reminder_deliveries
       WHERE rsvp_id = ?
       FOR UPDATE`,
      [rsvpId],
    );
    const delivery = deliveryRows[0];

    if (insertResult.affectedRows === 1) {
      reserved = true;
    } else if (delivery?.status === "sent") {
      await connection.rollback();
      return { status: "already_sent", message: "El recordatorio ya se envió a este RSVP." };
    } else if (delivery?.status === "sending" && Number(delivery.lock_is_recent)) {
      await connection.rollback();
      return { status: "in_progress", message: "El envío de este recordatorio ya está en curso." };
    } else {
      await connection.execute(
        `UPDATE wedding_reminder_deliveries
         SET recipient_email = ?, status = 'sending', attempt_count = attempt_count + 1,
             last_error = NULL, updated_at = NOW()
         WHERE rsvp_id = ?`,
        [email, rsvpId],
      );
      reserved = true;
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  }

  if (!reserved) return { status: "in_progress" };

  try {
    const result = await sendWeddingReminder(record, email);
    await connection.execute(
      `UPDATE wedding_reminder_deliveries
       SET status = 'sent', sent_at = NOW(), message_id = ?, last_error = NULL,
           updated_at = NOW()
       WHERE rsvp_id = ?`,
      [String(result.messageId || "").slice(0, 255) || null, rsvpId],
    );
    return { status: "sent", email, messageId: result.messageId || null };
  } catch (error) {
    await connection.execute(
      `UPDATE wedding_reminder_deliveries
       SET status = 'failed', last_error = ?, updated_at = NOW()
       WHERE rsvp_id = ?`,
      [String(error?.message || error).slice(0, 1000), rsvpId],
    );
    return { status: "failed", email, message: error?.message || "Falló el envío." };
  }
}
