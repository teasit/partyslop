// Sends mails over the operator's own mail account (SMTP_URL, MAIL_FROM). Only needed for forgotten
// passwords (server/accounts.ts): without it everything else works the same.
import { createTransport } from 'nodemailer';
import type { Config } from './config.ts';

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

export class Mailer {
  #transport: ReturnType<typeof createTransport> | null = null;
  #from: string;

  constructor(config: Pick<Config, 'smtpUrl' | 'mailFrom'>) {
    this.#from = config.mailFrom;
    if (!config.smtpUrl || !config.mailFrom) return;
    let host: string;
    try {
      host = new URL(config.smtpUrl).hostname;
    } catch {
      // (never print it: the password is in there)
      console.warn('[mail] SMTP_URL ist keine gültige Adresse – es werden keine Mails verschickt');
      return;
    }
    this.#transport = createTransport({
      url: config.smtpUrl,
      // the login and the link never go over the internet in the clear
      requireTLS: !LOCAL.has(host),
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
  }

  get enabled(): boolean {
    return !!this.#transport;
  }

  /** Sends a text mail to exactly one address. */
  async send(to: string, subject: string, text: string): Promise<void> {
    if (!this.#transport) throw new Error('no mail account');
    // an object, not a string: nothing in it can turn into a second address
    await this.#transport.sendMail({
      from: this.#from,
      to: { name: '', address: to },
      subject,
      text,
    });
  }
}
