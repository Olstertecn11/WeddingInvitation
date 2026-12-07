import {
  createDatabaseConnection,
  getWeddingReminderRecords,
} from "./wedding-reminder-data.mjs";
import { sendWeddingReminder } from "../lib/wedding-reminder-email.js";

const shouldSend = process.argv.includes("--send");
const connection = await createDatabaseConnection();
try {
  const records = await getWeddingReminderRecords(connection);
  const recipients = records.map((record) => ({
    email: record.contactEmail,
    invitation: record.invitation.displayName,
    confirmedGuests: record.guests
      .filter((guest) => guest.attendanceStatus === "attending")
      .map((guest) => guest.fullName),
  }));

  if (!shouldSend) {
    console.log(JSON.stringify({ mode: "preview", total: recipients.length, recipients }, null, 2));
    console.log("Para enviar estos recordatorios, ejecuta: pnpm email:wedding:send -- --send");
  } else {
    const results = [];
    for (const record of records) {
      try {
        const result = await sendWeddingReminder(record);
        results.push({ to: record.contactEmail, ok: true, messageId: result.messageId });
      } catch (error) {
        results.push({ to: record.contactEmail, ok: false, error: error?.message || String(error) });
      }
    }
    console.log(JSON.stringify({ mode: "send", total: results.length, results }, null, 2));
    if (results.some((result) => !result.ok)) process.exitCode = 1;
  }
} finally {
  await connection.end();
}
