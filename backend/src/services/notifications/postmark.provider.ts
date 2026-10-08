import type { NotificationEmailInput } from "./email.service";

export async function sendPostmarkEmail(input: NotificationEmailInput & { to: string }): Promise<void> {
  const apiKey = process.env.POSTMARK_API_KEY;
  if (!apiKey) {
    throw new Error("POSTMARK_API_KEY is not configured");
  }

  const response = await fetch("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: {
      "X-Postmark-Server-Token": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      From: process.env.EMAIL_FROM ?? "",
      To: input.to,
      Subject: input.subject,
      TextBody: input.text,
      HtmlBody: input.html,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Postmark error ${response.status}: ${text}`);
  }
}
