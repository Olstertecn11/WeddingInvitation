import nodemailer from "nodemailer";
import QRCode from "qrcode";

const WEDDING = {
  couple: "Oliver & Analucía",
  date: "Domingo, 13 de diciembre de 2026",
  hours: "12:00 p. m. — 5:00 p. m.",
  arrival: "Te recomendamos llegar entre 11:30 y 11:45 a. m.; la ceremonia iniciará puntualmente.",
  venue: "Ermita de la Santa Cruz, Antigua Guatemala",
  map: "https://www.google.com/maps/search/?api=1&query=Ermita+de+la+Santa+Cruz+Antigua+Guatemala",
  dress: "Formal de día: traje en tonos neutros o naturales y vestido midi o largo. El evento incluye piedra y jardín; recomendamos zapatos cómodos y tacón ancho.",
  parking: "Si vienen en carro, les pedimos buscar parqueo por su cuenta en los alrededores de la Ermita de la Santa Cruz, en Antigua Guatemala. Les recomendamos llegar con tiempo para encontrar un espacio cercano.",
  gifts: "Su presencia es nuestro mayor regalo. No recibiremos regalos físicos. Si desean tener un detalle con nosotros, pueden dejar un sobre con efectivo en el buzón durante la celebración o enviarnos su regalo por transferencia bancaria.",
  giftAccount: "Banrural · Cuenta monetaria n.º 3375024916",
};

const COLORS = {
  terracotta: "#8e4736",
  terracottaDark: "#754337",
  sage: "#3f493d",
  cream: "#fffaf3",
  paper: "#efe5da",
  ink: "#3f3732",
  muted: "#685a50",
};

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function siteUrl() {
  const value = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  if (!value) throw new Error("Configura NEXT_PUBLIC_SITE_URL para crear los QR.");
  return value;
}

function qrItems(record) {
  const base = siteUrl();
  if (record.invitation.linkMode === "group") {
    return [{
      name: "Acceso familiar",
      url: `${base}/${encodeURIComponent(record.invitation.code)}`,
      guests: record.guests.filter((guest) => guest.attendanceStatus === "attending"),
    }];
  }

  return record.guests
    .filter((guest) => guest.attendanceStatus === "attending")
    .map((guest) => ({
      name: guest.fullName,
      url: `${base}/${encodeURIComponent(guest.code)}`,
      guests: [guest],
    }));
}

function qrSection(items) {
  return items.map((item, index) => {
    const cid = `wedding-guest-qr-${index}@oliver-analucia`;
    const names = item.guests.map((guest) => escapeHtml(guest.fullName)).join(", ");
    return {
      cid,
      url: item.url,
      html: `<td align="center" valign="top" style="padding:14px 8px; width:50%;">
        <img src="cid:${cid}" width="140" height="140" alt="Código QR de ${escapeHtml(item.name)}" style="display:block; width:140px; max-width:100%; height:auto; border:8px solid #ffffff;">
        <p style="margin:12px 0 4px; color:${COLORS.sage}; font-family:Georgia,'Times New Roman',serif; font-size:19px;">${escapeHtml(item.name)}</p>
        <p style="margin:0; color:${COLORS.muted}; font-size:12px; line-height:1.6;">${names}</p>
      </td>`,
    };
  });
}

export async function buildWeddingReminderEmail(record) {
  const items = qrItems(record);
  if (!items.length) throw new Error("La invitación no tiene asistentes confirmados.");

  const qrParts = qrSection(items);
  const qrRows = [];
  for (let index = 0; index < qrParts.length; index += 2) {
    const secondCell = qrParts[index + 1]?.html || '<td width="50%"></td>';
    qrRows.push(`<tr>${qrParts[index].html}${secondCell}</tr>`);
  }
  const imageAttachments = await Promise.all(qrParts.map(async (part) => ({
    filename: `${part.cid}.png`,
    content: await QRCode.toBuffer(part.url, {
      type: "png",
      width: 368,
      margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: COLORS.terracottaDark, light: "#ffffff" },
    }),
    contentType: "image/png",
    cid: part.cid,
    contentDisposition: "inline",
  })));

  const confirmedNames = record.guests
    .filter((guest) => guest.attendanceStatus === "attending")
    .map((guest) => guest.fullName);
  const greetingName = record.contactName || record.invitation.displayName;
  const names = confirmedNames.map(escapeHtml).join(", ");
  const html = `<!doctype html>
  <html lang="es"><head><meta charset="utf-8"></head>
  <body style="margin:0; padding:0; background:${COLORS.paper}; color:${COLORS.ink}; font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${COLORS.paper}; padding:28px 12px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px; background:${COLORS.cream}; border:1px solid #dac7b9;">
          <tr><td align="center" style="padding:34px 28px 28px; color:${COLORS.cream}; background:${COLORS.terracottaDark};">
            <p style="margin:0 0 10px; font-family:Georgia,'Times New Roman',serif; font-size:30px;">O &amp; A</p>
            <p style="margin:0; font-size:11px; letter-spacing:2px; text-transform:uppercase;">Nos vemos muy pronto</p>
            <h1 style="margin:18px 0 0; font-family:Georgia,'Times New Roman',serif; font-size:36px; line-height:1.1; font-weight:400;">${escapeHtml(greetingName)}</h1>
          </td></tr>
          <tr><td style="padding:28px 28px 8px; font-size:16px; line-height:1.8;">
            <p style="margin:0 0 14px;">¡Ya falta poco! Nos alegra mucho que nos acompañes a celebrar nuestra boda.</p>
            <p style="margin:0; color:${COLORS.muted};"><strong>Personas confirmadas:</strong> ${names}</p>
            <p style="margin:12px 0 0; color:${COLORS.muted}; font-size:14px; line-height:1.65;"><strong>Sobre tu invitación:</strong> es exclusiva para las personas cuyos nombres aparecen en esta lista y no contempla acompañantes adicionales. Gracias por ayudarnos a cuidar la organización de este día.</p>
          </td></tr>
          <tr><td style="padding:18px 20px 24px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3ebe2; border:1px solid #e1d1c2;">
              <tr><td align="center" style="padding:20px 16px;">
                <p style="margin:0 0 7px; color:${COLORS.terracotta}; font-size:11px; letter-spacing:2px; text-transform:uppercase;">Reserva la fecha</p>
                <p style="margin:0 0 6px; color:${COLORS.sage}; font-family:Georgia,'Times New Roman',serif; font-size:25px;">${WEDDING.date}</p>
                <p style="margin:0 0 12px; font-size:16px;">${WEDDING.hours}</p>
                <p style="margin:0 0 5px;"><strong>${WEDDING.venue}</strong></p>
                <p style="margin:0; color:${COLORS.muted}; font-size:14px;">${WEDDING.arrival}</p>
              </td></tr>
            </table>
          </td></tr>
          <tr><td style="padding:0 28px 22px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-left:3px solid ${COLORS.sage};"><tr><td style="padding:4px 16px;">
              <h2 style="margin:0 0 8px; color:${COLORS.sage}; font-family:Georgia,'Times New Roman',serif; font-size:24px; font-weight:400;">Unos detalles para el día</h2>
              <p style="margin:0 0 14px; line-height:1.75;"><strong>Código de vestimenta: Formal de día.</strong><br>${WEDDING.dress}</p>
              <p style="margin:0 0 14px; line-height:1.75;"><strong>Parqueo</strong><br>${WEDDING.parking}</p>
              <p style="margin:0; line-height:1.75;"><strong>Un detalle sobre los regalos</strong><br>${WEDDING.gifts}<br><strong>${WEDDING.giftAccount}</strong></p>
            </td></tr></table>
          </td></tr>
          <tr><td align="center" style="padding:0 28px 26px;">
            <a href="${WEDDING.map}" style="display:inline-block; padding:12px 19px; background:${COLORS.sage}; color:#ffffff; text-decoration:none; font-size:12px; letter-spacing:1px; text-transform:uppercase;">Ver ubicación</a>
          </td></tr>
          <tr><td style="padding:24px 24px 12px; text-align:center; background:#f3ebe2;">
            <p style="margin:0 0 5px; color:${COLORS.terracotta}; font-size:11px; letter-spacing:2px; text-transform:uppercase;">Tu acceso personal</p>
            <p style="margin:0; color:${COLORS.muted}; font-size:13px; line-height:1.6;">Presenta el código QR correspondiente al llegar. Si recibiste un QR por persona, cada invitado debe mostrar el suyo.</p>
          </td></tr>
          <tr><td style="padding:0 14px 22px; background:#f3ebe2;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${qrRows.join("")}</table></td></tr>
          <tr><td align="center" style="padding:20px 28px 28px; color:#8e7a6b; font-family:Georgia,'Times New Roman',serif; font-style:italic;">Con mucho cariño,<br>Oliver &amp; Analucía</td></tr>
        </table>
      </td></tr>
    </table>
  </body></html>`;

  const text = [
    `Nos vemos muy pronto — ${WEDDING.couple}`,
    "",
    `Hola ${greetingName}, ¡ya falta poco! Nos alegra que nos acompañes.`,
    `Personas confirmadas: ${confirmedNames.join(", ")}`,
    "INVITACIÓN: Es exclusiva para las personas cuyos nombres aparecen en la lista de confirmados y no contempla acompañantes adicionales. Gracias por ayudarnos a cuidar la organización de este día.",
    "",
    WEDDING.date,
    WEDDING.hours,
    WEDDING.venue,
    WEDDING.arrival,
    `Ubicación: ${WEDDING.map}`,
    "",
    "Código de vestimenta: Formal de día.",
    WEDDING.dress,
    "",
    "Parqueo",
    WEDDING.parking,
    "",
    `REGALOS: ${WEDDING.gifts}`,
    WEDDING.giftAccount,
    "",
    "Adjuntamos tus códigos QR personales como imágenes. Presenta el QR correspondiente al llegar.",
    ...items.map((item) => `${item.name}: ${item.url}`),
    "",
    "Con mucho cariño, Oliver & Analucía",
  ].join("\n");

  return {
    subject: "Recordatorio de nuestra boda | Oliver & Analucía · 13 de diciembre",
    html,
    text,
    attachments: imageAttachments,
  };
}

function getSmtpConfig() {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: pass } = process.env;
  const from = process.env.MAIL_FROM || process.env.SMTP_FROM;
  if (!host || !user || !pass || !from) {
    throw new Error("Configura SMTP_HOST, SMTP_USER, SMTP_PASSWORD y MAIL_FROM.");
  }
  return {
    transport: {
      host,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      connectionTimeout: Number(process.env.SMTP_TIMEOUT_MS || 5000),
      greetingTimeout: Number(process.env.SMTP_TIMEOUT_MS || 5000),
      socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS || 8000),
      auth: { user, pass },
    },
    from,
  };
}

export async function sendWeddingReminder(record, to = record.contactEmail, { test = false } = {}) {
  if (!to) throw new Error("La invitación no tiene un correo destinatario.");
  const message = await buildWeddingReminderEmail(record);
  const smtp = getSmtpConfig();
  const transporter = nodemailer.createTransport(smtp.transport);
  return transporter.sendMail({
    from: smtp.from,
    to,
    ...message,
    subject: test ? `[PRUEBA] ${message.subject}` : message.subject,
  });
}
