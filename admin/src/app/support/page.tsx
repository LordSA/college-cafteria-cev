'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { AdminSidebar } from '../../components/AdminSidebar';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import {
  Bug,
  AlertTriangle,
  Lightbulb,
  HelpCircle,
  MessageSquare,
  Search,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Loader2,
  X,
  Mail,
  Eye,
  Check,
} from 'lucide-react';

interface SupportTicket {
  id: string;
  ticket_number: string;
  user_id?: string | null;
  name: string;
  email: string;
  type: 'bug' | 'complaint' | 'feedback' | 'inquiry' | 'other';
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  developer_notes?: string | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
  created_at: string;
  updated_at: string;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

const STATUS_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'closed', label: 'Closed' },
];

function formatStatusLabel(status: string): string {
  if (status === 'in_progress') return 'In Progress';
  if (status === 'resolved') return 'Resolved';
  if (status === 'closed') return 'Closed';
  return 'Open';
}

export default function AdminSupportPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, isDeveloper, loading: authLoading, session, role } = useAdminAuth();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [ticketStatus, setTicketStatus] = useState<SupportTicket['status']>('open');
  const [ticketPriority, setTicketPriority] = useState<SupportTicket['priority']>('normal');
  const [developerNotes, setDeveloperNotes] = useState('');
  const [replyMessage, setReplyMessage] = useState('');

  const [savingTicket, setSavingTicket] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!isDeveloper) {
        router.replace(getAdminRoleHomePath(role));
      }
    }
  }, [adminUser, isUnauthorized, isDeveloper, role, authLoading, router]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingTicket) {
        setSelectedTicket(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [savingTicket]);

  const loadTickets = useCallback(async () => {
    if (!session?.access_token) return;

    setLoading(true);
    setErrorMessage(null);
    try {
      const url = new URL(`${API_BASE_URL}/api/v1/admin/support`);
      if (statusFilter !== 'all') url.searchParams.set('status', statusFilter);
      if (typeFilter !== 'all') url.searchParams.set('type', typeFilter);
      if (searchQuery.trim()) url.searchParams.set('q', searchQuery.trim());
      url.searchParams.set('t', Date.now().toString());

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to load support tickets');
      }

      setTickets(body.data || []);
    } catch (err: any) {
      setErrorMessage(err.message || 'Error loading tickets');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, statusFilter, typeFilter, searchQuery]);

  useEffect(() => {
    if (session?.access_token && isDeveloper) {
      loadTickets();
    }
  }, [session?.access_token, isDeveloper, loadTickets]);

  const handleOpenTicket = (ticket: SupportTicket) => {
    setSelectedTicket(ticket);
    setTicketStatus(ticket.status);
    setTicketPriority(ticket.priority);
    setDeveloperNotes(ticket.developer_notes || '');
    setReplyMessage('');
    setModalError(null);
  };

  const handleUpdateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !session?.access_token) return;

    setSavingTicket(true);
    setModalError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/support/${selectedTicket.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          status: ticketStatus,
          priority: ticketPriority,
          developer_notes: developerNotes.trim() || undefined,
          reply_to_user: replyMessage.trim() || undefined,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update support ticket');
      }

      setTickets((prev) =>
        prev.map((t) => (t.id === selectedTicket.id ? (body.data as SupportTicket) : t))
      );

      setSuccessMessage(body.message || 'Ticket updated successfully.');
      setTimeout(() => setSuccessMessage(null), 3500);
      setSelectedTicket(null);
    } catch (err: any) {
      setModalError(err.message || 'Error updating ticket');
    } finally {
      setSavingTicket(false);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    const q = searchQuery.toLowerCase();
    if (!q) return true;
    return (
      t.ticket_number.toLowerCase().includes(q) ||
      t.name.toLowerCase().includes(q) ||
      t.email.toLowerCase().includes(q) ||
      t.subject.toLowerCase().includes(q) ||
      t.message.toLowerCase().includes(q)
    );
  });

  const totalCount = tickets.length;
  const openBugsCount = tickets.filter((t) => t.type === 'bug' && t.status === 'open').length;
  const openComplaintsCount = tickets.filter((t) => t.type === 'complaint' && t.status === 'open').length;
  const resolvedCount = tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length;

  const renderCategoryIcon = (ticketType: SupportTicket['type']) => {
    if (ticketType === 'bug') return <Bug className="h-3.5 w-3.5 text-rose-500" />;
    if (ticketType === 'complaint') return <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />;
    if (ticketType === 'feedback') return <Lightbulb className="h-3.5 w-3.5 text-emerald-500" />;
    if (ticketType === 'inquiry') return <HelpCircle className="h-3.5 w-3.5 text-blue-500" />;
    return <MessageSquare className="h-3.5 w-3.5 text-purple-500" />;
  };

  const renderStatusPill = (status: string) => (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
        status === 'resolved' || status === 'closed'
          ? 'bg-emerald-50 border-emerald-200 text-[#269B62]'
          : status === 'in_progress'
            ? 'bg-blue-50 border-blue-200 text-blue-700'
            : 'bg-amber-50 border-amber-200 text-amber-700'
      }`}
    >
      {formatStatusLabel(status)}
    </span>
  );

  if (authLoading || !adminUser || isUnauthorized || !isDeveloper) {
    return <AdminPageSkeleton variant="table" />;
  }

  return (
    <div className="min-h-screen bg-[#fafaf9] text-[#1c1917] flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-6 pb-28 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6 admin-page-enter">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#e7e5e4] pb-5">
              <div>
                <h1 className="text-2xl font-black tracking-tight text-[#1c1917] sm:text-3xl">
                  Support Desk
                </h1>
                <p className="mt-1 text-xs text-[#57534e]">
                  Review user reports, manage statuses, and dispatch email replies
                </p>
              </div>

              <button
                onClick={loadTickets}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] disabled:opacity-50 transition active:scale-95 shadow-xs self-start sm:self-auto"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#FF5200] ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {successMessage && (
              <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-semibold text-[#269B62]">
                <CheckCircle2 className="h-4 w-4 text-[#269B62] flex-shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-[#D94A43]">
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43] mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div className="rounded-2xl bg-[#fafaf9] border border-[#e7e5e4] p-4">
                <span className="text-[11px] font-bold text-[#57534e]">Total Tickets</span>
                <div className="mt-1.5 text-2xl font-black text-[#1c1917] tabular-nums">{totalCount}</div>
              </div>

              <div className="rounded-2xl bg-rose-50/40 border border-rose-200/70 p-4">
                <span className="text-[11px] font-bold text-rose-700">Open Bugs</span>
                <div className="mt-1.5 text-2xl font-black text-[#D94A43] tabular-nums">{openBugsCount}</div>
              </div>

              <div className="rounded-2xl bg-amber-50/50 border border-amber-200/70 p-4">
                <span className="text-[11px] font-bold text-amber-800">Open Complaints</span>
                <div className="mt-1.5 text-2xl font-black text-amber-700 tabular-nums">{openComplaintsCount}</div>
              </div>

              <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/70 p-4">
                <span className="text-[11px] font-bold text-[#269B62]">Resolved</span>
                <div className="mt-1.5 text-2xl font-black text-[#269B62] tabular-nums">{resolvedCount}</div>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
                {STATUS_OPTIONS.map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setStatusFilter(st.key)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap transition active:scale-95 ${
                      statusFilter === st.key
                        ? 'bg-[#FF5200] text-white shadow-xs'
                        : 'bg-white border border-[#e7e5e4] text-[#57534e] hover:bg-[#fff1ea] hover:text-[#1c1917]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                >
                  <option value="all">All Topics</option>
                  <option value="bug">Bugs</option>
                  <option value="complaint">Complaints</option>
                  <option value="feedback">Feedback</option>
                  <option value="inquiry">Inquiries</option>
                  <option value="other">Other</option>
                </select>

                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3.5 top-2.5 h-3.5 w-3.5 text-[#78716c]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tickets..."
                    className="w-full rounded-full bg-white border border-[#e7e5e4] pl-9 pr-4 py-2 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:outline-none focus:border-[#FF5200] focus:ring-2 focus:ring-[#FF5200]/15 transition"
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="h-20 rounded-2xl border border-[#e7e5e4] admin-skeleton" />
                ))}
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-12 text-center space-y-2">
                <MessageSquare className="h-8 w-8 text-[#78716c] mx-auto" />
                <h2 className="text-sm font-bold text-[#1c1917]">No support tickets found</h2>
                <p className="text-xs text-[#57534e]">
                  Try switching status or topic filters.
                </p>
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {filteredTickets.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => handleOpenTicket(t)}
                      className="rounded-2xl border border-[#e7e5e4] bg-white p-4 shadow-xs space-y-2.5 active:scale-[0.99] transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#FF5200]">
                            #{t.ticket_number}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#fafaf9] border border-[#e7e5e4] px-2 py-0.5 text-[10px] font-bold capitalize text-[#57534e]">
                            {renderCategoryIcon(t.type)}
                            <span>{t.type}</span>
                          </span>
                        </div>
                        {renderStatusPill(t.status)}
                      </div>

                      <div>
                        <p className="text-xs font-bold text-[#1c1917] line-clamp-1">{t.subject}</p>
                        <p className="text-[11px] text-[#57534e] line-clamp-2 mt-0.5">{t.message}</p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[#e7e5e4] text-[11px]">
                        <span className="font-semibold text-[#57534e] truncate max-w-[180px]">
                          {t.name}
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-[#FF5200]">
                          <Eye className="h-3 w-3" />
                          <span>Inspect</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block rounded-2xl bg-white border border-[#e7e5e4] shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-[#1c1917]">
                      <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                        <tr>
                          <th className="px-6 py-3.5 font-bold">Ticket</th>
                          <th className="px-6 py-3.5 font-bold">Topic</th>
                          <th className="px-6 py-3.5 font-bold">Reporter</th>
                          <th className="px-6 py-3.5 font-bold">Subject</th>
                          <th className="px-6 py-3.5 font-bold">Status</th>
                          <th className="px-6 py-3.5 font-bold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e5e4] font-medium">
                        {filteredTickets.map((t) => (
                          <tr key={t.id} className="hover:bg-[#fff1ea]/35 transition-colors">
                            <td className="px-6 py-4 font-mono font-bold text-[#FF5200] whitespace-nowrap">
                              #{t.ticket_number}
                            </td>
                            <td className="px-6 py-4">
                              <span className="inline-flex items-center gap-1.5 capitalize text-[11px] font-bold text-[#57534e]">
                                {renderCategoryIcon(t.type)}
                                <span>{t.type}</span>
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <div className="font-bold text-[#1c1917]">{t.name}</div>
                              <div className="text-[10px] text-[#78716c]">{t.email}</div>
                            </td>
                            <td className="px-6 py-4 max-w-xs">
                              <p className="font-bold text-[#1c1917] line-clamp-1">{t.subject}</p>
                              <p className="text-[11px] text-[#78716c] line-clamp-1">{t.message}</p>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">{renderStatusPill(t.status)}</td>
                            <td className="px-6 py-4 text-right whitespace-nowrap">
                              <button
                                onClick={() => handleOpenTicket(t)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-3.5 py-1.5 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] transition active:scale-95 shadow-2xs"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Inspect</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </main>
        <Footer />
      </div>

      {selectedTicket && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 admin-backdrop-enter"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingTicket) setSelectedTicket(null);
          }}
        >
          <div className="w-full max-w-2xl rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-[#e7e5e4] space-y-4 max-h-[90dvh] overflow-y-auto admin-modal-enter">
            <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#FF5200]">
                  #{selectedTicket.ticket_number}
                </span>
                <span className="rounded-full bg-[#fafaf9] border border-[#e7e5e4] px-2.5 py-0.5 text-[10px] font-bold capitalize text-[#57534e]">
                  {selectedTicket.type}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-[#D94A43]">
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43] mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <h3 className="text-base font-bold text-[#1c1917]">{selectedTicket.subject}</h3>
                <p className="text-xs text-[#57534e] mt-0.5">
                  Reported by <strong>{selectedTicket.name}</strong> ({selectedTicket.email}) &bull;{' '}
                  {new Date(selectedTicket.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#fafaf9] border border-[#e7e5e4] text-xs text-[#1c1917] leading-relaxed whitespace-pre-wrap">
                {selectedTicket.message}
              </div>
            </div>

            <form onSubmit={handleUpdateTicket} className="space-y-4 pt-2 border-t border-[#e7e5e4]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#1c1917] mb-1">Status</label>
                  <select
                    value={ticketStatus}
                    onChange={(e) => setTicketStatus(e.target.value as any)}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  >
                    <option value="open">Open (Needs Attention)</option>
                    <option value="in_progress">In Progress (Investigating)</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1c1917] mb-1">Priority</label>
                  <select
                    value={ticketPriority}
                    onChange={(e) => setTicketPriority(e.target.value as any)}
                    className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1c1917] mb-1">Developer Notes</label>
                <input
                  type="text"
                  value={developerNotes}
                  onChange={(e) => setDeveloperNotes(e.target.value)}
                  placeholder="Visible notes or resolution summary..."
                  className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                />
              </div>

              <div className="rounded-2xl border border-orange-200 bg-[#fff1ea]/40 p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#FF5200]">
                  <Mail className="h-3.5 w-3.5" />
                  <span>Send Email Reply to {selectedTicket.email}</span>
                </div>
                <textarea
                  rows={3}
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder="Optional message sent via SMTP directly to the reporter..."
                  className="w-full rounded-xl border border-[#e7e5e4] bg-white p-3 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTicket(null)}
                  className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-gray-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTicket}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition active:scale-95"
                >
                  {savingTicket ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Save &amp; Dispatch</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
