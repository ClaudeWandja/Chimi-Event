import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import type { EnvironmentVariables } from '../../config/env.js';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: Array<{ filename: string; content: Buffer; contentType: string }>;
}

/** Interface d'envoi : remplaçable (tests, autre prestataire) sans toucher au reste. */
export interface MailTransport {
  send(mail: OutgoingMail): Promise<void>;
}

export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');

export class MailNotConfiguredError extends Error {
  constructor() {
    super('Le serveur de courriel n’est pas configuré (SMTP_HOST).');
  }
}

/**
 * Envoi SMTP. En développement, SMTP_HOST pointe vers Mailpit (http://localhost:8025) :
 * les messages y sont interceptés et n'atteignent jamais de vrais destinataires.
 */
@Injectable()
export class SmtpMailTransport implements MailTransport {
  private transporter: Transporter | null = null;
  private readonly from: string;

  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {
    this.from = config.get('MAIL_FROM', { infer: true }) ?? 'no-reply@example.test';
  }

  async send(mail: OutgoingMail): Promise<void> {
    const host = this.config.get('SMTP_HOST', { infer: true });
    if (!host) throw new MailNotConfiguredError();
    const port = this.config.get('SMTP_PORT', { infer: true }) ?? 587;
    this.transporter ??= nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      // En production, jamais de courriel (données personnelles) envoyé en clair.
      requireTLS: this.config.get('NODE_ENV', { infer: true }) === 'production',
      auth: this.config.get('SMTP_USER', { infer: true })
        ? {
            user: this.config.get('SMTP_USER', { infer: true }),
            pass: this.config.get('SMTP_PASSWORD', { infer: true }),
          }
        : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    await this.transporter.sendMail({ from: this.from, ...mail });
  }
}
