import { HttpError } from "../../middleware/errorHandler";

export type SendEmailInput = {
  to: string;
  subject: string;
  html?: string;
  text?: string;
};

export type NotificationEmailInput = Omit<SendEmailInput, 'to'> & {
  recipientName?: string;
};

export async function sendNotificationEmail(input: NotificationEmailInput & { to: string }): Promise<void> {
  if (!input.to) {
    throw new HttpError(400, "recipient email is required");
  }

  const provider = process.env.EMAIL_PROVIDER;

  if (!provider || provider === "noop") {
    return;
  }

  if (provider === "smtp") {
    const { sendSmtpEmail } = await import("./smtp.provider");
    await sendSmtpEmail(input);
    return;
  }

  if (provider === "sendgrid") {
    const { sendSendgridEmail } = await import("./sendgrid.provider");
    await sendSendgridEmail(input);
    return;
  }

  if (provider === "postmark") {
    const { sendPostmarkEmail } = await import("./postmark.provider");
    await sendPostmarkEmail(input);
    return;
  }

  throw new HttpError(500, `unsupported email provider: ${provider}`);
}
