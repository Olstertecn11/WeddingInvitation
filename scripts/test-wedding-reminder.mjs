import { sendWeddingReminder } from "../lib/wedding-reminder-email.js";
import {
  createDatabaseConnection,
  getWeddingReminderRecords,
} from "./wedding-reminder-data.mjs";

const [testEmail, invitationCode] = process.argv
  .slice(2)
  .filter((argument) => argument !== "--");
if (!testEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) {
  throw new Error("Uso: pnpm email:wedding:test -- correo-de-prueba@dominio.com [CODIGO_INVITACION]");
}

const connection = await createDatabaseConnection();
try {
  const records = await getWeddingReminderRecords(connection, invitationCode);
  if (!records.length) {
    throw new Error(invitationCode
      ? "No encontré un RSVP activo con asistencia confirmada para ese código."
      : "No encontré ningún RSVP activo con asistencia confirmada.");
  }
  const record = records[0];
  const result = await sendWeddingReminder(record, testEmail, { test: true });
  console.log(JSON.stringify({
    mode: "test",
    sent: true,
    to: testEmail,
    invitation: record.invitation.displayName,
    confirmedGuests: record.guests
      .filter((guest) => guest.attendanceStatus === "attending")
      .map((guest) => guest.fullName),
    messageId: result.messageId,
  }, null, 2));
} finally {
  await connection.end();
}
