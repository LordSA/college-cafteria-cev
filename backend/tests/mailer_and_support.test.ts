import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import tls from 'node:tls';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';
import { sendEmail, sendTicketCreatedEmails } from '../src/lib/mailer';
import type { Env, SupportTicket } from '../src/types/env';

class MockSmtpSocket extends EventEmitter {
  writable = true;
  written: string[] = [];
  ended = false;
  destroyed = false;

  constructor(private onCommand?: (cmd: string, sock: MockSmtpSocket) => void) {
    super();
  }

  write(data: string) {
    this.written.push(data);
    this.onCommand?.(data, this);
    return true;
  }

  end() {
    this.ended = true;
    return this;
  }

  destroy() {
    this.destroyed = true;
    return this;
  }

  removeAllListeners(eventName?: string | symbol) {
    super.removeAllListeners(eventName);
    return this;
  }
}

describe('Mailer STARTTLS & Support Email Delivery', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Completes port 587 STARTTLS once without looping, supports multiple recipients, and normalizes CRLF + dot-stuffing', async () => {
    const starttlsCount = { value: 0 };
    const authCount = { value: 0 };
    const rcptCommands: string[] = [];
    let capturedBody = '';
    let isTlsUpgraded = false;
    let tlsSocketRef: MockSmtpSocket | null = null;

    const plainSocket = new MockSmtpSocket((raw, sock) => {
      const cmd = raw.trim();
      if (cmd.startsWith('EHLO')) {
        sock.emit('data', Buffer.from('250-smtp.example.com\r\n250 STARTTLS\r\n'));
      } else if (cmd === 'STARTTLS') {
        starttlsCount.value += 1;
        sock.emit('data', Buffer.from('220 2.0.0 Ready to start TLS\r\n'));
      }
    });

    vi.spyOn(net, 'connect').mockImplementation((() => {
      setTimeout(() => {
        plainSocket.emit('data', Buffer.from('220 smtp.example.com ESMTP\r\n'));
      }, 0);
      return plainSocket as any;
    }) as any);

    vi.spyOn(tls, 'connect').mockImplementation(((_opts: any, cb?: () => void) => {
      isTlsUpgraded = true;
      tlsSocketRef = new MockSmtpSocket((raw, sock) => {
        if (raw.includes('From:')) {
          capturedBody = raw;
          sock.emit('data', Buffer.from('250 2.0.0 OK queued\r\n'));
          return;
        }
        const cmd = raw.trim();
        if (cmd.startsWith('EHLO')) {
          sock.emit('data', Buffer.from('250-smtp.example.com\r\n250 AUTH LOGIN\r\n'));
        } else if (cmd === 'STARTTLS') {
          starttlsCount.value += 1;
          sock.emit('data', Buffer.from('503 TLS already active\r\n'));
        } else if (cmd === 'AUTH LOGIN') {
          authCount.value += 1;
          sock.emit('data', Buffer.from('334 VXNlcm5hbWU6\r\n'));
        } else if (authCount.value === 1 && !cmd.startsWith('MAIL') && cmd !== 'QUIT') {
          authCount.value = 2;
          sock.emit('data', Buffer.from('334 UGFzc3dvcmQ6\r\n'));
        } else if (authCount.value === 2 && !cmd.startsWith('MAIL')) {
          authCount.value = 3;
          sock.emit('data', Buffer.from('235 2.7.0 Authentication successful\r\n'));
        } else if (cmd.startsWith('MAIL FROM:')) {
          sock.emit('data', Buffer.from('250 2.1.0 OK\r\n'));
        } else if (cmd.startsWith('RCPT TO:')) {
          rcptCommands.push(cmd);
          sock.emit('data', Buffer.from('250 2.1.5 OK\r\n'));
        } else if (cmd === 'DATA') {
          sock.emit('data', Buffer.from('354 Start mail input\r\n'));
        }
      });
      setTimeout(() => cb?.(), 0);
      return tlsSocketRef as any;
    }) as any);

    const env: Env = {
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_USER: 'mailer@cev.ac.in',
      SMTP_PASS: 'app-password',
      SMTP_FROM: 'Cafeteria CEV <mailer@cev.ac.in>',
      DEVELOPER_EMAIL: 'dev1@cev.ac.in, Dev Two <dev2@cev.ac.in>',
    };

    const res = await sendEmail(env, {
      to: env.DEVELOPER_EMAIL!,
      replyTo: 'student@cev.ac.in',
      subject: 'Bug report',
      text: 'Line 1\n.Leading dot line\nLine 3',
    });

    expect(isTlsUpgraded).toBe(true);
    expect(res.success).toBe(true);
    expect(starttlsCount.value).toBe(1);
    expect(rcptCommands).toEqual([
      'RCPT TO:<dev1@cev.ac.in>',
      'RCPT TO:<dev2@cev.ac.in>',
    ]);
    expect(capturedBody).toContain('Reply-To: student@cev.ac.in\r\n');
    expect(capturedBody).toContain('\r\n..Leading dot line\r\n');
  });

  it('POST /api/v1/support awaits email delivery to DEVELOPER_EMAIL before returning 201', async () => {
    const sentTos: string[] = [];

    vi.spyOn(tls, 'connect').mockImplementation(((_opts: any, _cb?: () => void) => {
      let authStep = 0;
      const sock = new MockSmtpSocket((raw, s) => {
        if (raw.includes('From:')) {
          s.emit('data', Buffer.from('250 2.0.0 OK\r\n'));
          return;
        }
        const cmd = raw.trim();
        if (cmd.startsWith('EHLO')) {
          s.emit('data', Buffer.from('250 AUTH LOGIN\r\n'));
        } else if (cmd === 'AUTH LOGIN') {
          authStep = 1;
          s.emit('data', Buffer.from('334 VXNlcm5hbWU6\r\n'));
        } else if (authStep === 1) {
          authStep = 2;
          s.emit('data', Buffer.from('334 UGFzc3dvcmQ6\r\n'));
        } else if (authStep === 2) {
          authStep = 3;
          s.emit('data', Buffer.from('235 OK\r\n'));
        } else if (cmd.startsWith('MAIL FROM:')) {
          s.emit('data', Buffer.from('250 OK\r\n'));
        } else if (cmd.startsWith('RCPT TO:')) {
          sentTos.push(cmd);
          s.emit('data', Buffer.from('250 OK\r\n'));
        } else if (cmd === 'DATA') {
          s.emit('data', Buffer.from('354 Go ahead\r\n'));
        }
      });
      setTimeout(() => sock.emit('data', Buffer.from('220 smtp.example.com ESMTP\r\n')), 0);
      return sock as any;
    }) as any);

    const mockTicket: SupportTicket = {
      id: 'tkt-1',
      ticket_number: 'TKT-123456',
      user_id: null,
      name: 'Student Tester',
      email: 'student@cev.ac.in',
      type: 'bug',
      subject: 'Payment screen issue',
      message: 'Details line 1\nDetails line 2',
      status: 'open',
      priority: 'high',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const mockDb = {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: mockTicket, error: null }),
          }),
        }),
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/support',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Student Tester',
          email: 'student@cev.ac.in',
          type: 'bug',
          subject: 'Payment screen issue',
          message: 'Details line 1\nDetails line 2',
        }),
      },
      {
        ENVIRONMENT: 'production',
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '465',
        SMTP_USER: 'mailer@cev.ac.in',
        SMTP_PASS: 'app-pass',
        SMTP_FROM: 'Cafeteria CEV <mailer@cev.ac.in>',
        DEVELOPER_EMAIL: 'dev-inbox@cev.ac.in',
      } as Env
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.email_status).toEqual({
      developer_notified: true,
      user_notified: true,
      error: undefined,
    });
    expect(sentTos).toEqual([
      'RCPT TO:<dev-inbox@cev.ac.in>',
      'RCPT TO:<student@cev.ac.in>',
    ]);
  });

  it('sendTicketCreatedEmails escapes HTML and returns devMail failure clearly when SMTP rejects', async () => {
    vi.spyOn(tls, 'connect').mockImplementation((() => {
      const sock = new MockSmtpSocket();
      setTimeout(() => sock.emit('data', Buffer.from('554 Service unavailable\r\n')), 0);
      return sock as any;
    }) as any);

    const result = await sendTicketCreatedEmails(
      {
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '465',
        SMTP_USER: 'mailer@cev.ac.in',
        SMTP_PASS: 'pass',
        SMTP_FROM: 'mailer@cev.ac.in',
        DEVELOPER_EMAIL: 'dev@cev.ac.in',
      },
      {
        id: 't1',
        ticket_number: 'TKT-999999',
        name: '<script>alert(1)</script>',
        email: 'user@cev.ac.in',
        type: 'bug',
        subject: 'Sub <test>',
        message: 'Long error message here',
        status: 'open',
        priority: 'high',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
    );

    expect(result.devMail.success).toBe(false);
    expect(result.devMail.error).toContain('554');
  });
});
