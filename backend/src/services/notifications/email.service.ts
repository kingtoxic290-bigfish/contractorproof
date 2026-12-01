import { HttpError } from "../../middleware/errorHandler";

export type SendEmailInput = {
  to: string;
  subject: string;
  html?: string;
  text?: string;
};

export type EmailDeliveryResult = {
  status: "SENT" | "FAILED";
  provider: string;
  error?: string;
};

export type NotificationEmailInput = Omit<SendEmailInput, 'to'> & {
  recipientName?: string;
};

export async function sendNotificationEmail(input: NotificationEmailInput & { to: string }): Promise<EmailDeliveryResult> {
  if (!input.to) {
    throw new HttpError(400, "recipient email is required");
  }

  const provider = process.env.EMAIL_PROVIDER;

  if (!provider || provider === "noop") {
    return { status: "SENT", provider: "noop", error: undefined };
  }

  try {
    if (provider === "smtp") {
      const { sendSmtpEmail } = await import("./smtp.provider");
      await sendSmtpEmail(input);
      return { status: "SENT", provider: "smtp", error: undefined };
    }

    if (provider === "sendgrid") {
      const { sendSendgridEmail } = await import("./sendgrid.provider");
      await sendSendgridEmail(input);
      return { status: "SENT", provider: "sendgrid", error: undefined };
    }

    if (provider === "postmark") {
      const { sendPostmarkEmail } = await import("./postmark.provider");
      await sendPostmarkEmail(input);
      return { status: "SENT", provider: "postmark", error: undefined };
    }

    throw new HttpError(500, `unsupported email provider: ${provider}`);
  } catch (e: any) {
    return { status: "FAILED", provider: provider || "unknown", error: String(e?.message || e) };
  }
}
