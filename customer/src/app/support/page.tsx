'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthContext';
import {
  ArrowLeft,
  Bug,
  AlertTriangle,
  Lightbulb,
  HelpCircle,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send,
  RefreshCw,
} from 'lucide-react';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

interface UserTicket {
  id: string;
  ticket_number: string;
  type: string;
  subject: string;
  message: string;
  status: string;
  priority: string;
  developer_notes?: string | null;
  created_at: string;
}

const TICKET_TYPES: Array<{
  id: 'bug' | 'complaint' | 'feedback' | 'inquiry' | 'other';
  label: string;
  icon: typeof Bug;
}> = [
  { id: 'bug', label: 'Bug Report', icon: Bug },
  { id: 'complaint', label: 'Complaint', icon: AlertTriangle },
  { id: 'feedback', label: 'Feedback', icon: Lightbulb },
  { id: 'inquiry', label: 'Inquiry', icon: HelpCircle },
  { id: 'other', label: 'Other', icon: MessageSquare },
];

function formatTicketStatus(status: string): string {
  if (status === 'in_progress') return 'In Progress';
  if (status === 'resolved') return 'Resolved';
  if (status === 'closed') return 'Closed';
  return 'Open';
}

export default function CustomerSupportPage() {
  const router = useRouter();
  const { user, profile, session } = useAuth();

  const [activeView, setActiveView] = useState<'new' | 'history'>('new');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [type, setType] = useState<'bug' | 'complaint' | 'feedback' | 'inquiry' | 'other'>('bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<{ ticket_number: string; email_note?: string } | null>(null);
  const [myTickets, setMyTickets] = useState<UserTicket[]>([]);

  useEffect(() => {
    if (profile?.display_name && !name) setName(profile.display_name);
    if (user?.email && !email) setEmail(user.email);
  }, [user, profile, name, email]);

  const loadMyTickets = useCallback(async () => {
    if (!session?.access_token) return;
    setLoadingHistory(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/support/me?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          setMyTickets(json.data || []);
        }
      }
    } catch {
    } finally {
      setLoadingHistory(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    if (session?.access_token) {
      loadMyTickets();
    }
  }, [session?.access_token, loadMyTickets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !email.trim() || !subject.trim() || !message.trim()) {
      setError('All fields are required.');
      return;
    }

    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }

    if (subject.trim().length < 3) {
      setError('Subject must be at least 3 characters.');
      return;
    }

    if (message.trim().length < 10) {
      setError('Detailed message must be at least 10 characters.');
      return;
    }

    if (!API_BASE_URL) {
      setError('Support service API URL is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }

      const res = await fetch(`${API_BASE_URL}/api/v1/support`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          type,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });

      const rawText = await res.text();
      let body: any = null;
      try {
        body = rawText ? JSON.parse(rawText) : null;
      } catch {
        throw new Error(`Unexpected response from server (${res.status})`);
      }

      if (!res.ok || !body?.success) {
        const issueMsg = Array.isArray(body?.error?.issues) ? body.error.issues[0]?.message : undefined;
        throw new Error(body?.error?.message || issueMsg || 'Could not submit support ticket');
      }

      const emailNote = body?.email_status?.developer_notified
        ? `Acknowledgment sent to ${email.trim()}.`
        : 'Recorded and queued for our team.';

      setSubmittedTicket({
        ticket_number: body.data?.ticket_number || 'NEW',
        email_note: emailNote,
      });
      setSubject('');
      setMessage('');
      if (session?.access_token) {
        loadMyTickets();
      }
    } catch (err: any) {
      setError(err?.message || 'Error submitting ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Header />

      <div className="md:hidden sticky top-0 z-30">
        <header className="rounded-b-[2rem] bg-gradient-to-br from-[#FF683B] to-[#FF4C33] px-4 pt-tauri-header pb-4 text-white shadow-md shadow-orange-500/15">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.back()}
              aria-label="Go back"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 transition active:scale-95 shrink-0"
            >
              <ArrowLeft className="h-4 w-4 text-white" />
            </button>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-white">
                Support
              </h1>
              <p className="text-[11px] text-white/85">
                Report an issue or reach our team
              </p>
            </div>
          </div>
        </header>
      </div>

      <main className="flex-1 pt-4 pb-28 md:py-8 md:pb-16 px-4 sm:px-6 lg:px-8 bg-[#fafaf9] dark:bg-[#0c0d11] min-h-[82vh]">
        <div className="mx-auto max-w-2xl flex flex-col gap-5">
          <div className="hidden md:block">
            <div className="rounded-3xl bg-gradient-to-r from-[#FF683B] to-[#FF4C33] p-6 text-white shadow-lg shadow-orange-500/15">
              <h1 className="font-display text-2xl font-bold tracking-tight">Support &amp; Feedback</h1>
              <p className="mt-1 text-xs text-white/90">
                Order query, payment issue, or suggestion — reach the Cafeteria CEV team directly.
              </p>
            </div>
          </div>

          {session?.access_token && (
            <div className="inline-flex w-full sm:w-auto self-start rounded-full border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setActiveView('new')}
                className={`flex-1 sm:flex-initial rounded-full px-4 py-2 text-xs font-bold transition active:scale-95 ${
                  activeView === 'new'
                    ? 'bg-[#ff5e3a] text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                New Ticket
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveView('history');
                  loadMyTickets();
                }}
                className={`flex-1 sm:flex-initial rounded-full px-4 py-2 text-xs font-bold transition active:scale-95 tabular-nums ${
                  activeView === 'history'
                    ? 'bg-[#ff5e3a] text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                My Tickets ({myTickets.length})
              </button>
            </div>
          )}

          {activeView === 'new' ? (
            submittedTicket ? (
              <div className="rounded-3xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-[#161822] p-6 sm:p-8 text-center space-y-4 shadow-xs">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-950/40 text-[#269B62]">
                  <CheckCircle2 className="h-7 w-7" />
                </div>

                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-600 dark:text-emerald-400">
                    Ticket Submitted
                  </span>
                  <h2 className="font-mono text-2xl font-black text-stone-900 dark:text-white mt-1">
                    #{submittedTicket.ticket_number}
                  </h2>
                  <p className="mt-2 text-xs text-stone-600 dark:text-stone-300 max-w-md mx-auto leading-relaxed">
                    {submittedTicket.email_note}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubmittedTicket(null)}
                    className="inline-flex items-center justify-center rounded-full bg-[#ff5e3a] hover:bg-[#e04f2c] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-orange-500/20 transition active:scale-95"
                  >
                    Submit Another
                  </button>
                  {session?.access_token && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedTicket(null);
                        setActiveView('history');
                      }}
                      className="inline-flex items-center justify-center rounded-full border border-stone-200 dark:border-white/15 bg-white dark:bg-white/5 px-5 py-2.5 text-xs font-bold text-stone-700 dark:text-stone-200 transition active:scale-95"
                    >
                      View My Tickets
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 sm:p-6 shadow-xs space-y-5">
                {error && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/20 p-3.5 text-xs text-rose-800 dark:text-rose-300">
                    <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                      Topic
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {TICKET_TYPES.map((item) => {
                        const Icon = item.icon;
                        const active = type === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setType(item.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold border transition active:scale-95 ${
                              active
                                ? 'border-[#ff5e3a] bg-[#ff5e3a] text-white shadow-xs'
                                : 'border-stone-200 dark:border-white/10 bg-stone-50/70 dark:bg-[#121316] text-stone-600 dark:text-stone-300 hover:border-stone-300'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                        Your Name
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Full name"
                        className="w-full rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-50/60 dark:bg-[#121316] px-4 py-2.5 text-xs text-stone-900 dark:text-white focus:bg-white dark:focus:bg-[#161822] focus:border-[#ff5e3a] focus:outline-none focus:ring-2 focus:ring-[#ff5e3a]/15 transition"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@cev.ac.in"
                        className="w-full rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-50/60 dark:bg-[#121316] px-4 py-2.5 text-xs text-stone-900 dark:text-white focus:bg-white dark:focus:bg-[#161822] focus:border-[#ff5e3a] focus:outline-none focus:ring-2 focus:ring-[#ff5e3a]/15 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                      Subject
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Short summary (e.g. Order #CAF-... pickup issue)"
                      className="w-full rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-50/60 dark:bg-[#121316] px-4 py-2.5 text-xs text-stone-900 dark:text-white focus:bg-white dark:focus:bg-[#161822] focus:border-[#ff5e3a] focus:outline-none focus:ring-2 focus:ring-[#ff5e3a]/15 transition"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Details
                      </label>
                      <span className={`text-[10px] font-semibold tabular-nums ${message.trim().length < 10 ? 'text-stone-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {message.trim().length}/10+ chars
                      </span>
                    </div>
                    <textarea
                      required
                      minLength={10}
                      rows={4}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Describe what happened or share your feedback..."
                      className="w-full rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-50/60 dark:bg-[#121316] p-3.5 text-xs text-stone-900 dark:text-white focus:bg-white dark:focus:bg-[#161822] focus:border-[#ff5e3a] focus:outline-none focus:ring-2 focus:ring-[#ff5e3a]/15 transition leading-relaxed"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-full bg-[#ff5e3a] hover:bg-[#e04f2c] px-6 py-3 text-xs font-bold text-white shadow-md shadow-orange-500/20 disabled:opacity-50 transition active:scale-[0.98]"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        <span>Submit Ticket</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            )
          ) : (
            <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 dark:border-white/10 pb-3">
                <h2 className="font-display text-base font-bold text-stone-900 dark:text-white">
                  Your Past Tickets
                </h2>
                <button
                  type="button"
                  onClick={loadMyTickets}
                  disabled={loadingHistory}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-200 dark:border-white/10 px-3 py-1 text-[11px] font-bold text-stone-600 dark:text-stone-300 hover:text-[#ff5e3a] transition active:scale-95"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingHistory ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {loadingHistory && myTickets.length === 0 ? (
                <div className="space-y-3 py-2">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="h-20 rounded-2xl bg-stone-100 dark:bg-white/5 animate-pulse" />
                  ))}
                </div>
              ) : myTickets.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <MessageSquare className="h-7 w-7 text-stone-300 dark:text-stone-600 mx-auto" />
                  <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    You haven&apos;t submitted any support tickets yet.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {myTickets.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-2xl border border-stone-200/70 dark:border-white/10 bg-stone-50/50 dark:bg-[#121316] p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#ff5e3a]">
                            #{t.ticket_number}
                          </span>
                          <span className="rounded-full bg-white dark:bg-white/5 border border-stone-200/80 dark:border-white/10 px-2 py-0.5 text-[10px] font-bold capitalize text-stone-500 dark:text-stone-400">
                            {t.type}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            t.status === 'resolved' || t.status === 'closed'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-500/30 dark:text-emerald-300'
                              : t.status === 'in_progress'
                                ? 'bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/30 dark:border-blue-500/30 dark:text-blue-300'
                                : 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/30 dark:border-amber-500/30 dark:text-amber-300'
                          }`}
                        >
                          {formatTicketStatus(t.status)}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-stone-900 dark:text-white">
                        {t.subject}
                      </p>
                      <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed line-clamp-3">
                        {t.message}
                      </p>

                      {t.developer_notes && (
                        <div className="rounded-xl bg-white dark:bg-white/5 border border-stone-200/70 dark:border-white/10 p-2.5 text-[11px] text-stone-700 dark:text-stone-300">
                          <span className="font-bold text-[#ff5e3a]">Reply: </span>
                          <span>{t.developer_notes}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </>
  );
}
