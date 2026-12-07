import {
  createDatabaseConnection,
  getWeddingReminderRecords,
} from "./wedding-reminder-data.mjs";
import {
  getWeddingReminderOverview,
  sendWeddingReminderOnce,
} from "../lib/wedding-reminder-delivery.js";

const shouldSend = process.argv.includes("--send");
const connection = await createDatabaseConnection();
try {
  const records = await getWeddingReminderRecords(connection);
  const overview = await getWeddingReminderOverview(connection);

  if (!shouldSend) {
    console.log(JSON.stringify({
      mode: "preview",
      pending: overview.eligibleCount,
      alreadySent: overview.alreadySent,
      inProgress: overview.inProgress,
      confirmedWithoutEmail: overview.confirmedWithoutEmail,
      invalidEmail: overview.invalidEmail,
      recipients: overview.eligible.map(({ email, invitation, contactName, guests, previousAttemptFailed }) => ({
        email,
        invitation,
        contactName,
        confirmedGuests: guests,
        previousAttemptFailed,
      })),
    }, null, 2));
    console.log("Para enviar estos recordatorios, ejecuta: pnpm email:wedding:send -- --send");
  } else {
    const results = [];
    for (const recipient of overview.eligible) {
      const record = records.find((item) => Number(item.rsvpId) === recipient.rsvpId);
      if (!record) continue;
      const result = await sendWeddingReminderOnce(connection, record);
      results.push({
        to: recipient.email,
        invitation: recipient.invitation,
        status: result.status,
        messageId: result.messageId || undefined,
        error: result.status === "failed" ? result.message : undefined,
      });
    }
    console.log(JSON.stringify({
      mode: "send",
      attempted: results.length,
      sent: results.filter((result) => result.status === "sent").length,
      skipped: results.filter((result) => ["already_sent", "in_progress", "ineligible"].includes(result.status)).length,
      failed: results.filter((result) => result.status === "failed").length,
      results,
    }, null, 2));
    if (results.some((result) => result.status === "failed")) process.exitCode = 1;
  }
} finally {
  await connection.end();
}
