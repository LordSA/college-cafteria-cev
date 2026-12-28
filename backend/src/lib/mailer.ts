import net from 'node:net';
import tls from 'node:tls';
import type { Env, SupportTicket } from '../types/env';

export interface EmailAttachment {
  filename: string;
  contentType: string;
  content: Uint8Array | string;
}

export interface EmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
  from?: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
}

export interface MailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

function extractEmail(address: string): string {
  const match = address.match(/<([^>]+)>/);
  if (match && match[1]) return match[1].trim();
  return address.trim();
}

function parseRecipientList(addresses: string): string[] {
  return addresses
    .split(',')
    .map((entry) => extractEmail(entry))
    .filter((email) => email.length > 0 && email.includes('@'));
}

function wrapBase64Lines(base64: string): string {
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += 76) {
    chunks.push(base64.slice(i, i + 76));
  }
  return chunks.join('\r\n');
}

function encodeAttachmentBase64(content: Uint8Array | string): string {
  if (typeof content === 'string') {
    return wrapBase64Lines(encodeBase64Utf8(content));
  }
  if (typeof Buffer !== 'undefined') {
    return wrapBase64Lines(Buffer.from(content).toString('base64'));
  }
  let binary = '';
  for (let i = 0; i < content.length; i++) {
    binary += String.fromCharCode(content[i]!);
  }
  return wrapBase64Lines(btoa(binary));
}

function encodeBase64Utf8(value: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(value, 'utf8').toString('base64');
  }
  return btoa(value);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeSmtpData(rawMessage: string): string {
  return rawMessage
    .replace(/\r?\n/g, '\r\n')
    .replace(/(^|\r\n)\./g, '$1..');
}

function sendRawSmtp(
  host: string,
  port: number,
  user: string,
  pass: string,
  from: string,
  recipients: string[],
  rawMessage: string,
  timeoutMs = 7000
): Promise<MailResult> {
  const envelopeFrom = extractEmail(from);
  const ehloDomain = envelopeFrom.split('@')[1] || host;
  const smtpPayload = normalizeSmtpData(rawMessage);

  return new Promise((resolve) => {
    const isDirectTls = port === 465;
    let isTlsActive = isDirectTls;
    let socket: net.Socket | tls.TLSSocket;
    let buffer = '';
    let step = 0;
    let rcptIndex = 0;
    let finished = false;

    const timeout = setTimeout(() => {
      if (!finished) {
        finished = true;
        try {
          socket?.destroy();
        } catch { }
        resolve({ success: false, error: 'SMTP connection timed out' });
      }
    }, timeoutMs);

    function cleanup(res: MailResult) {
      if (!finished) {
        finished = true;
        clearTimeout(timeout);
        try {
          if (res.success) {
            socket.end();
          } else {
            socket.destroy();
          }
        } catch { }
        resolve(res);
      }
    }

    function sendCmd(cmd: string) {
      if (socket.writable) {
        socket.write(cmd + '\r\n');
      }
    }

    function onData(chunk: any) {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line) continue;
        const code = parseInt(line.substring(0, 3), 10);
        const isLastLine = line.charAt(3) === ' ';

        if (!isLastLine) continue;

        if (step === 0 && code === 220) {
          step = 1;
          sendCmd(`EHLO ${ehloDomain}`);
        } else if (step === 1 && code === 250) {
          if (!isTlsActive && port === 587) {
            step = 2;
            sendCmd('STARTTLS');
          } else {
            step = 3;
            sendCmd('AUTH LOGIN');
          }
        } else if (step === 2 && code === 220) {
          isTlsActive = true;
          buffer = '';
          const prevSocket = socket;
          prevSocket.removeAllListeners('data');
          prevSocket.removeAllListeners('error');
          prevSocket.on('error', () => { });
          try {
            const tlsSocket = tls.connect(
              {
                socket: prevSocket,
                host,
                servername: host,
              },
              () => {
                step = 1;
                sendCmd(`EHLO ${ehloDomain}`);
              }
            );
            tlsSocket.on('data', onData);
            tlsSocket.on('error', (err: any) => cleanup({ success: false, error: err?.message || 'TLS error' }));
            socket = tlsSocket;
          } catch (err: any) {
            cleanup({ success: false, error: err?.message || 'Failed to upgrade SMTP socket to TLS' });
          }
        } else if (step === 3 && code === 334) {
          step = 4;
          sendCmd(encodeBase64Utf8(user));
        } else if (step === 4 && code === 334) {
          step = 5;
          sendCmd(encodeBase64Utf8(pass));
        } else if (step === 5 && code === 235) {
          step = 6;
          rcptIndex = 0;
          sendCmd(`MAIL FROM:<${envelopeFrom}>`);
        } else if (step === 6 && code === 250) {
          step = 7;
          const nextRecipient = recipients[rcptIndex];
          rcptIndex += 1;
          sendCmd(`RCPT TO:<${nextRecipient}>`);
        } else if (step === 7 && code === 250) {
          if (rcptIndex < recipients.length) {
            const nextRecipient = recipients[rcptIndex];
            rcptIndex += 1;
            sendCmd(`RCPT TO:<${nextRecipient}>`);
          } else {
            step = 8;
            sendCmd('DATA');
          }
        } else if (step === 8 && code === 354) {
          step = 9;
          socket.write(smtpPayload + '\r\n.\r\n');
        } else if (step === 9 && code === 250) {
          step = 10;
          sendCmd('QUIT');
          cleanup({ success: true, messageId: line });
        } else if (code >= 400) {
          cleanup({ success: false, error: `SMTP server error: ${line}` });
        }
      }
    }

    try {
      if (isDirectTls) {
        socket = tls.connect(
          {
            host,
            port,
            servername: host,
          },
          () => { }
        );
      } else {
        socket = net.connect({ host, port }, () => { });
      }

      socket.on('data', onData);
      socket.on('error', (err: any) => cleanup({ success: false, error: err?.message || 'SMTP socket error' }));
    } catch (err: any) {
      cleanup({ success: false, error: err?.message || 'Failed to open SMTP connection' });
    }
  });
}

export async function sendEmail(env: Env, options: EmailOptions): Promise<MailResult> {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS?.trim();
  const port = parseInt(env.SMTP_PORT?.trim() || '587', 10);
  const from = options.from?.trim() || env.SMTP_FROM?.trim();
  const recipients = parseRecipientList(options.to);

  if (!host || !user || !pass || !from) {
    return {
      success: false,
      error: 'SMTP credentials unconfigured in backend environment',
    };
  }

  if (recipients.length === 0) {
    return {
      success: false,
      error: 'No valid recipient email address provided',
    };
  }

  const messageId = `<${Date.now()}.${Math.random().toString(36).substring(2)}@${host}>`;
  const altBoundary = `====_Alt_${Date.now()}_====`;
  const mixedBoundary = `====_Mixed_${Date.now()}_====`;
  const attachments = options.attachments || [];

  const textOrAltBody = options.html
    ? [
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        '',
        `--${altBoundary}`,
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: 7bit',
        '',
        options.text,
        '',
        `--${altBoundary}`,
        'Content-Type: text/html; charset=utf-8',
        'Content-Transfer-Encoding: 7bit',
        '',
        options.html,
        '',
        `--${altBoundary}--`,
      ].join('\r\n')
    : [
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: 7bit',
        '',
        options.text,
      ].join('\r\n');

  let body = textOrAltBody;
  if (attachments.length > 0) {
    const attachmentParts = attachments.map((att) =>
      [
        `--${mixedBoundary}`,
        `Content-Type: ${att.contentType}; name="${att.filename}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${att.filename}"`,
        '',
        encodeAttachmentBase64(att.content),
      ].join('\r\n')
    );

    body = [
      `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
      '',
      `--${mixedBoundary}`,
      textOrAltBody,
      '',
      ...attachmentParts,
      '',
      `--${mixedBoundary}--`,
    ].join('\r\n');
  }

  const headers = [
    `From: ${from}`,
    `To: ${recipients.join(', ')}`,
    ...(options.replyTo ? [`Reply-To: ${extractEmail(options.replyTo)}`] : []),
    `Subject: ${options.subject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
  ];

  const rawMessage = [...headers, body].join('\r\n');

  try {
    return await sendRawSmtp(
      host,
      port,
      user,
      pass,
      from,
      recipients,
      rawMessage,
      attachments.length > 0 ? 15000 : 7000
    );
  } catch (err: any) {
    return { success: false, error: err.message || 'SMTP dispatch failed' };
  }
}

export async function sendTicketCreatedEmails(
  env: Env,
  ticket: SupportTicket
): Promise<{ userMail: MailResult; devMail: MailResult }> {
  const devEmail = env.DEVELOPER_EMAIL?.trim() || env.SMTP_USER?.trim() || 'developer@cev.ac.in';
  const safeName = escapeHtml(ticket.name);
  const safeEmail = escapeHtml(ticket.email);
  const safeSubject = escapeHtml(ticket.subject);
  const safeMessage = escapeHtml(ticket.message);
  const safeType = escapeHtml(ticket.type);
  const safeTicketNum = escapeHtml(ticket.ticket_number);

  const userHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #eeeeee; border-radius: 16px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h2 style="color: #F47721; margin: 0; font-size: 24px; font-weight: 800;">Cafteria CEV Support</h2>
        <p style="color: #666666; font-size: 13px; margin-top: 4px;">Ticket #${safeTicketNum}</p>
      </div>
      <p style="color: #252525; font-size: 14px; line-height: 1.6;">Hello <strong>${safeName}</strong>,</p>
      <p style="color: #252525; font-size: 14px; line-height: 1.6;">Thank you for contacting Cafteria CEV. We have received your ${safeType} report and our engineering team is reviewing it.</p>
      <div style="background-color: #FFF7F0; border-left: 4px solid #F47721; padding: 14px; border-radius: 8px; margin: 20px 0;">
        <p style="margin: 0; font-size: 12px; color: #888888; text-transform: uppercase; font-weight: 700;">Subject</p>
        <p style="margin: 4px 0 10px 0; font-size: 14px; font-weight: 700; color: #252525;">${safeSubject}</p>
        <p style="margin: 0; font-size: 12px; color: #888888; text-transform: uppercase; font-weight: 700;">Description</p>
        <p style="margin: 4px 0 0 0; font-size: 13px; color: #555555; white-space: pre-wrap;">${safeMessage}</p>
      </div>
      <p style="color: #252525; font-size: 13px; line-height: 1.6;">You will receive an email update as soon as our developers have investigated or resolved this ticket.</p>
      <div style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #eeeeee; text-align: center; color: #888888; font-size: 11px;">
        Cafeteria CEV • College of Engineering Vadakara
      </div>
    </div>
  `;

  const userText = `Hello ${ticket.name},\r\n\r\nWe received your ticket #${ticket.ticket_number} (${ticket.type.toUpperCase()}): "${ticket.subject}".\r\n\r\nOur engineering team is actively investigating it.\r\n\r\nDescription:\r\n${ticket.message}\r\n\r\nCafeteria CEV`;

  const devHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #eeeeee; border-radius: 16px; background-color: #ffffff;">
      <h3 style="color: #D94A43; margin-top: 0;">New Support Ticket: #${safeTicketNum}</h3>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 16px 0;">
        <tr><td style="padding: 6px 0; color: #888888; width: 120px;">Type:</td><td style="font-weight: 700; text-transform: uppercase; color: #F47721;">${safeType}</td></tr>
        <tr><td style="padding: 6px 0; color: #888888;">Reporter:</td><td><strong>${safeName}</strong> (${safeEmail})</td></tr>
        <tr><td style="padding: 6px 0; color: #888888;">User ID:</td><td><code>${ticket.user_id || 'Guest'}</code></td></tr>
        <tr><td style="padding: 6px 0; color: #888888;">Subject:</td><td><strong>${safeSubject}</strong></td></tr>
      </table>
      <div style="background-color: #FAFAFA; border: 1px solid #eeeeee; padding: 12px; border-radius: 8px; font-size: 13px; color: #333333; white-space: pre-wrap;">${safeMessage}</div>
      <p style="margin-top: 20px; font-size: 12px; color: #666666;">Open the Developer Portal in Admin to review and reply.</p>
    </div>
  `;

  const devText = `[NEW SUPPORT TICKET] #${ticket.ticket_number}\r\nType: ${ticket.type}\r\nFrom: ${ticket.name} (${ticket.email})\r\nSubject: ${ticket.subject}\r\n\r\n${ticket.message}`;

  const [devMail, userMail] = await Promise.all([
    sendEmail(env, {
      to: devEmail,
      replyTo: ticket.email,
      subject: `[Cafteria Alert] New ${ticket.type.toUpperCase()}: #${ticket.ticket_number} - ${ticket.subject}`,
      html: devHtml,
      text: devText,
    }),
    sendEmail(env, {
      to: ticket.email,
      subject: `[Cafteria CEV] Ticket Received: ${ticket.subject} (#${ticket.ticket_number})`,
      html: userHtml,
      text: userText,
    }),
  ]);

  return { userMail, devMail };
}

export async function sendTicketReplyEmail(
  env: Env,
  params: {
    ticket: SupportTicket;
    replyMessage: string;
    developerName?: string;
  }
): Promise<MailResult> {
  const { ticket, replyMessage } = params;
  const safeName = escapeHtml(ticket.name);
  const safeSubject = escapeHtml(ticket.subject);
  const safeReply = escapeHtml(replyMessage);
  const safeTicketNum = escapeHtml(ticket.ticket_number);
  const safeStatus = escapeHtml(ticket.status);

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #eeeeee; border-radius: 16px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h2 style="color: #F47721; margin: 0; font-size: 24px; font-weight: 800;">Cafteria CEV Support</h2>
        <p style="color: #666666; font-size: 13px; margin-top: 4px;">Update on Ticket #${safeTicketNum}</p>
      </div>
      <p style="color: #252525; font-size: 14px; line-height: 1.6;">Hello <strong>${safeName}</strong>,</p>
      <p style="color: #252525; font-size: 14px; line-height: 1.6;">Our development team has provided an update regarding your ticket: <strong>"${safeSubject}"</strong>.</p>
      <div style="background-color: #F4FBF7; border-left: 4px solid #269B62; padding: 16px; border-radius: 8px; margin: 20px 0;">
        <p style="margin: 0 0 6px 0; font-size: 12px; color: #269B62; text-transform: uppercase; font-weight: 700;">Developer Response</p>
        <p style="margin: 0; font-size: 13px; color: #252525; line-height: 1.6; white-space: pre-wrap;">${safeReply}</p>
      </div>
      <p style="color: #666666; font-size: 12px;">Ticket Status: <strong style="text-transform: uppercase; color: #252525;">${safeStatus}</strong></p>
      <div style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #eeeeee; text-align: center; color: #888888; font-size: 11px;">
        Cafeteria CEV • College of Engineering Vadakara
      </div>
    </div>
  `;

  const text = `Hello ${ticket.name},\r\n\r\nUpdate on ticket #${ticket.ticket_number} (${ticket.subject}):\r\n\r\n${replyMessage}\r\n\r\nStatus: ${ticket.status.toUpperCase()}\r\n\r\nCafeteria CEV`;

  return sendEmail(env, {
    to: ticket.email,
    subject: `[Cafteria CEV] Update on Ticket #${ticket.ticket_number}: ${ticket.subject}`,
    html,
    text,
  });
}
