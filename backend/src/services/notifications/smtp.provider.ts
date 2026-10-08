import type { NotificationEmailInput } from "./email.service";

export async function sendSmtpEmail(input: NotificationEmailInput & { to: string }): Promise<void> {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (!host || !user || !pass) {
    throw new Error("SMTP configuration is incomplete");
  }

  try {
    // nodemailer is an optional dependency for SMTP delivery.
    // It is not installed in the base project; import it dynamically when configured.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const nodemailer = require("nodemailer");
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM ?? user,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
  } catch (error) {
    throw new Error(`SMTP send failed: ${(error as Error).message}`);
  }
}
