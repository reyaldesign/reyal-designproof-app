import nodemailer from 'nodemailer';

export async function notify(subject: string, text: string, recipients?: string[]) {
  const to = recipients?.length ? recipients.join(', ') : process.env.NOTIFY_EMAIL || process.env.ADMIN_EMAIL;
  if (!process.env.SMTP_HOST || !to) return console.log(`[mail disabled] ${subject}\n${text}`);
  try {
    await nodemailer
      .createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
      .sendMail({ from: process.env.MAIL_FROM || to, to, subject, text });
  } catch (e) {
    console.error('mail failed', e); // never fail a client's Send because email is down
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Post to Slack through an Incoming Webhook. Off unless SLACK_WEBHOOK_URL is set; never fails a client's action. */
export async function slack(title: string, body: string) {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return;
  const text = `*${esc(title)}*\n${esc(body).slice(0, 2800)}`;
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(5000) });
    if (!r.ok) console.error('slack failed', r.status);
  } catch (e) {
    console.error('slack failed', e);
  }
}

/** Mail with one file attached. Returns an error text when it cannot be sent. */
export async function sendFile(to: string, subject: string, text: string, file: { name: string; content: string }): Promise<string | null> {
  if (!process.env.SMTP_HOST) return 'Email is not set up on this server.';
  try {
    await nodemailer
      .createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined })
      .sendMail({ from: process.env.MAIL_FROM || process.env.ADMIN_EMAIL, to, subject, text, attachments: [{ filename: file.name, content: file.content, contentType: 'text/csv' }] });
    return null;
  } catch (e) {
    console.error('mail failed', e);
    return 'The email could not be sent. Try again in a moment.';
  }
}
