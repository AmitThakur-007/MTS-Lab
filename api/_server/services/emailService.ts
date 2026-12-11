import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { withTimeout } from './resilientClient';

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: Array<{ filename: string; content: Buffer | string; contentType?: string }>;
}

export interface EmailSendResult {
  success: boolean;
  status: 'sent' | 'failed';
  provider: 'resend' | 'smtp' | 'gmail' | 'ethereal' | 'none';
  messageId?: string;
  previewUrl?: string;
  error?: string;
}

const EMAIL_TIMEOUT_MS = 10_000;

let cachedResendKey: string | null = null;
let cachedResendClient: Resend | null = null;
let cachedSmtpKey: string | null = null;
let cachedSmtpTransporter: nodemailer.Transporter | null = null;
let cachedGmailKey: string | null = null;
let cachedGmailTransporter: nodemailer.Transporter | null = null;
let cachedTestTransporter: nodemailer.Transporter | null = null;

function getResendClient(apiKey: string): Resend {
  if (!cachedResendClient || cachedResendKey !== apiKey) {
    cachedResendKey = apiKey;
    cachedResendClient = new Resend(apiKey);
  }
  return cachedResendClient;
}

function getSmtpTransporter(): nodemailer.Transporter {
  const host = process.env.SMTP_HOST || '';
  const port = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  const key = `${host}:${port}:${secure}:${user}:${pass.length}`;

  if (!cachedSmtpTransporter || cachedSmtpKey !== key) {
    cachedSmtpKey = key;
    cachedSmtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      connectionTimeout: EMAIL_TIMEOUT_MS,
      greetingTimeout: EMAIL_TIMEOUT_MS,
      socketTimeout: EMAIL_TIMEOUT_MS,
      auth: { user, pass },
    });
  }
  return cachedSmtpTransporter;
}

function getGmailTransporter(): nodemailer.Transporter {
  const user = process.env.GMAIL_USER || '';
  const pass = process.env.GMAIL_APP_PASSWORD || '';
  const key = `${user}:${pass.length}`;
  if (!cachedGmailTransporter || cachedGmailKey !== key) {
    cachedGmailKey = key;
    cachedGmailTransporter = nodemailer.createTransport({
      service: 'gmail',
      connectionTimeout: EMAIL_TIMEOUT_MS,
      greetingTimeout: EMAIL_TIMEOUT_MS,
      socketTimeout: EMAIL_TIMEOUT_MS,
      auth: { user, pass },
    });
  }
  return cachedGmailTransporter;
}

export async function sendEmailDetailed(options: EmailOptions): Promise<EmailSendResult> {
  const fromAddress = process.env.SMTP_FROM || 'MTS Lab Support <support@mobiletechnologystation.com.np>';

  // 1. Resend API (non-idempotent dispatch: bounded timeout, never blindly retried after submission)
  const resendApiKey = process.env.RESEND_API_KEY;
  if (resendApiKey && resendApiKey.trim().length > 0) {
    try {
      const resend = getResendClient(resendApiKey.trim());
      const { data, error } = await withTimeout(
        () =>
          resend.emails.send({
            from: fromAddress,
            to: options.to,
            subject: options.subject,
            html: options.html,
            text: options.text,
            attachments: options.attachments?.map((att) => ({
              filename: att.filename,
              content: att.content,
            })),
          }),
        EMAIL_TIMEOUT_MS,
        'resend-send-email'
      );

      if (error) {
        console.error('[RESEND ERROR] Failed to send email:', error.message);
        return { success: false, status: 'failed', provider: 'resend', error: error.message };
      }

      return { success: true, status: 'sent', provider: 'resend', messageId: data?.id };
    } catch (err: any) {
      console.error('[RESEND EXCEPTION]', err?.message || 'Resend dispatch error');
      return { success: false, status: 'failed', provider: 'resend', error: err?.message || 'Resend error' };
    }
  }

  // 2. Custom SMTP (pooled transporter + socket timeouts, no blind retry)
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const transporter = getSmtpTransporter();
      const info = await withTimeout(
        () =>
          transporter.sendMail({
            from: fromAddress,
            to: options.to,
            subject: options.subject,
            html: options.html,
            text: options.text,
            attachments: options.attachments,
          }),
        EMAIL_TIMEOUT_MS,
        'smtp-send-email'
      );

      return { success: true, status: 'sent', provider: 'smtp', messageId: info.messageId };
    } catch (err: any) {
      console.error('[SMTP EXCEPTION]', err?.message || 'SMTP dispatch error');
      return { success: false, status: 'failed', provider: 'smtp', error: err?.message || 'SMTP error' };
    }
  }

  // 3. Gmail App Password
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    try {
      const transporter = getGmailTransporter();
      const info = await withTimeout(
        () =>
          transporter.sendMail({
            from: fromAddress,
            to: options.to,
            subject: options.subject,
            html: options.html,
            text: options.text,
            attachments: options.attachments,
          }),
        EMAIL_TIMEOUT_MS,
        'gmail-send-email'
      );

      return { success: true, status: 'sent', provider: 'gmail', messageId: info.messageId };
    } catch (err: any) {
      console.error('[GMAIL EXCEPTION]', err?.message || 'Gmail dispatch error');
      return { success: false, status: 'failed', provider: 'gmail', error: err?.message || 'Gmail error' };
    }
  }

  // 4. Authenticated Development / Test SMTP (Ethereal)
  try {
    if (!cachedTestTransporter) {
      const testAccount = await withTimeout(
        () => nodemailer.createTestAccount(),
        EMAIL_TIMEOUT_MS,
        'ethereal-create-account'
      );
      cachedTestTransporter = nodemailer.createTransport({
        host: testAccount.smtp.host,
        port: testAccount.smtp.port,
        secure: testAccount.smtp.secure,
        connectionTimeout: EMAIL_TIMEOUT_MS,
        greetingTimeout: EMAIL_TIMEOUT_MS,
        socketTimeout: EMAIL_TIMEOUT_MS,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
    }

    const info = await withTimeout(
      () =>
        cachedTestTransporter!.sendMail({
          from: fromAddress,
          to: options.to,
          subject: options.subject,
          html: options.html,
          text: options.text,
          attachments: options.attachments,
        }),
      EMAIL_TIMEOUT_MS,
      'ethereal-send-email'
    );

    const preview = nodemailer.getTestMessageUrl(info) || undefined;
    return {
      success: true,
      status: 'sent',
      provider: 'ethereal',
      messageId: info.messageId,
      previewUrl: preview,
    };
  } catch (err: any) {
    console.error('[TEST EMAIL DISPATCH ERROR]', err?.message || err);
    return {
      success: false,
      status: 'failed',
      provider: 'none',
      error: 'No email service configured and test dispatch failed.',
    };
  }
}

export async function sendEmail(options: EmailOptions): Promise<boolean> {
  const result = await sendEmailDetailed(options);
  return result.success;
}
