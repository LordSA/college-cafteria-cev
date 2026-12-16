'use client';

import { useEffect, useState } from 'react';
import {
  Bell,
  Loader2,
  Send,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  Sparkles,
} from 'lucide-react';

type NotificationCategory =
  | 'order_updates'
  | 'canteen_status'
  | 'app_updates'
  | 'pay_later_dues'
  | 'announcements';

interface NotificationConfigState {
  enabled: boolean;
  android_push_enabled: boolean;
  poll_interval_seconds: number;
  types: Record<NotificationCategory, boolean>;
}

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'offer' | 'urgent';
  active: boolean;
  created_at: string;
  created_by?: string;
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

const TYPE_META: Array<{
  key: NotificationCategory;
  title: string;
  description: string;
}> = [
  {
    key: 'order_updates',
    title: 'Order Status & Pickup Ready',
    description: 'Notify students/faculty when their order is confirmed, ready for pickup, or collected.',
  },
  {
    key: 'canteen_status',
    title: 'Canteen Open / Closed Status',
    description: 'Broadcast live status transitions whenever the canteen opens or closes.',
  },
  {
    key: 'app_updates',
    title: 'App Update Alerts',
    description: 'Surface release update notifications inside the bell drawer and Android notification bar.',
  },
  {
    key: 'pay_later_dues',
    title: 'Faculty Pay Later Dues',
    description: 'Remind verified faculty users about pending Pay Later balances.',
  },
  {
    key: 'announcements',
    title: 'Custom Announcements',
    description: 'Show developer/admin custom notices and special offers published below.',
  },
];

export function DeveloperNotificationsTab({ accessToken }: { accessToken?: string }) {
  const [config, setConfig] = useState<NotificationConfigState>({
    enabled: true,
    android_push_enabled: true,
    poll_interval_seconds: 20,
    types: {
      order_updates: true,
      canteen_status: true,
      app_updates: true,
      pay_later_dues: true,
      announcements: true,
    },
  });
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'offer' | 'urgent'>('info');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadNotificationSettings() {
      if (!accessToken || !API_BASE_URL) {
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/notification-config?t=${Date.now()}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        });
        const json = await res.json();
        if (active && res.ok && json.success && json.data) {
          if (json.data.config) setConfig(json.data.config);
          if (Array.isArray(json.data.announcements)) setAnnouncements(json.data.announcements);
        }
      } catch {
      } finally {
        if (active) setLoading(false);
      }
    }

    loadNotificationSettings();
    return () => {
      active = false;
    };
  }, [accessToken]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !API_BASE_URL) return;

    setSavingConfig(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/notification-config`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(config),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to update notification settings');
      }
      if (json.data) setConfig(json.data);
      setSuccessMsg('Customer notification settings saved.');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save settings');
    } finally {
      setSavingConfig(false);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !API_BASE_URL || !annTitle.trim() || !annMessage.trim()) return;

    setPublishing(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/notifications/announcements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          title: annTitle.trim(),
          message: annMessage.trim(),
          severity: annSeverity,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to publish announcement');
      }
      if (Array.isArray(json.data?.announcements)) {
        setAnnouncements(json.data.announcements);
      }
      setAnnTitle('');
      setAnnMessage('');
      setAnnSeverity('info');
      setSuccessMsg('Announcement pushed to customer app notifications.');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to publish announcement');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!accessToken || !API_BASE_URL) return;
    setDeletingId(id);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/admin/system/notifications/announcements/${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data)) {
        setAnnouncements(json.data);
      }
    } catch {
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#666666]">
        <Loader2 className="h-6 w-6 animate-spin text-[#F47721]" />
        <span className="text-xs font-semibold">Loading notification settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {successMsg && (
        <div className="flex items-center gap-2 rounded-2xl bg-green-50 border border-green-200 p-3.5 text-xs text-[#269B62]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-2xl bg-red-50 border border-red-200 p-3.5 text-xs text-[#D94A43]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <form onSubmit={handleSaveConfig} className="rounded-2xl border border-[#EEEEEE] bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between border-b border-[#EEEEEE] pb-4">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-[#F47721]" />
              <div>
                <h2 className="text-sm font-bold text-[#252525]">Customer Notification Types</h2>
                <p className="text-[11px] text-[#666666]">
                  Choose which notification types appear in the customer app &amp; Android tray
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5 cursor-pointer">
              <div>
                <span className="block text-xs font-bold text-[#252525]">Enable Customer Notifications</span>
                <span className="block text-[11px] text-[#666666]">
                  Master toggle for bell inbox, in-app banners, and mobile push alerts
                </span>
              </div>
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="h-4 w-4 rounded border-gray-300 text-[#F47721] focus:ring-[#F47721]"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Smartphone className="h-4 w-4 text-[#F47721] shrink-0" />
                <div>
                  <span className="block text-xs font-bold text-[#252525]">Android Tray Notifications (APK)</span>
                  <span className="block text-[11px] text-[#666666]">
                    Dispatch native Android status-bar alerts inside the mobile app
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.android_push_enabled}
                disabled={!config.enabled}
                onChange={(e) => setConfig((prev) => ({ ...prev, android_push_enabled: e.target.checked }))}
                className="h-4 w-4 rounded border-gray-300 text-[#F47721] focus:ring-[#F47721] disabled:opacity-40"
              />
            </label>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#EEEEEE]">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#666666]">
              Allowed Categories
            </span>
            {TYPE_META.map((item) => {
              const checked = config.types[item.key];
              return (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#EEEEEE] bg-white hover:bg-[#FFF7F0]/40 p-3 cursor-pointer transition"
                >
                  <div>
                    <span className="block text-xs font-bold text-[#252525]">{item.title}</span>
                    <span className="block text-[11px] text-[#666666] mt-0.5">{item.description}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!config.enabled}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        types: {
                          ...prev.types,
                          [item.key]: e.target.checked,
                        },
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[#F47721] focus:ring-[#F47721] disabled:opacity-40"
                  />
                </label>
              );
            })}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#252525] mb-1">
              Sync Poll Interval (Seconds)
            </label>
            <select
              value={config.poll_interval_seconds}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  poll_interval_seconds: parseInt(e.target.value, 10) || 20,
                }))
              }
              className="w-full rounded-xl border border-[#EEEEEE] bg-white px-3.5 py-2 text-xs font-bold text-[#252525] focus:border-[#F47721] focus:outline-none"
            >
              <option value={15}>Every 15 seconds (Fast)</option>
              <option value={20}>Every 20 seconds (Default)</option>
              <option value={30}>Every 30 seconds</option>
              <option value={60}>Every 60 seconds</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#F47721] hover:bg-[#E06310] py-2.5 px-5 text-xs font-black text-white shadow-xs disabled:opacity-50 transition"
          >
            {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            <span>Save Notification Rules</span>
          </button>
        </form>

        <div className="space-y-5">
          <form onSubmit={handlePublishAnnouncement} className="rounded-2xl border border-[#EEEEEE] bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-[#EEEEEE] pb-3">
              <Sparkles className="h-4 w-4 text-[#F47721]" />
              <div>
                <h3 className="text-sm font-bold text-[#252525]">Send Custom Announcement</h3>
                <p className="text-[11px] text-[#666666]">
                  Publish a live notice or offer shown when Custom Announcements are enabled
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] mb-1">Title</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="e.g. Saturday Special Biryani Ready!"
                className="w-full rounded-xl border border-[#EEEEEE] bg-white px-3.5 py-2 text-xs text-[#252525] focus:border-[#F47721] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] mb-1">Message</label>
              <textarea
                required
                minLength={2}
                maxLength={600}
                rows={3}
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                placeholder="Order directly on the menu before 2:00 PM."
                className="w-full rounded-xl border border-[#EEEEEE] bg-white px-3.5 py-2 text-xs text-[#252525] focus:border-[#F47721] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] mb-1">Notification Style</label>
              <select
                value={annSeverity}
                onChange={(e) => setAnnSeverity(e.target.value as 'info' | 'offer' | 'urgent')}
                className="w-full rounded-xl border border-[#EEEEEE] bg-white px-3.5 py-2 text-xs font-bold text-[#252525] focus:border-[#F47721] focus:outline-none"
              >
                <option value="info">Standard Notice</option>
                <option value="offer">Special / Menu Highlight</option>
                <option value="urgent">Important Alert</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={publishing}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#252525] hover:bg-black py-2.5 px-5 text-xs font-bold text-white disabled:opacity-50 transition"
            >
              {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              <span>Publish Announcement</span>
            </button>
          </form>

          <div className="rounded-2xl border border-[#EEEEEE] bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#666666]">
              Published Announcements ({announcements.length})
            </h3>
            {announcements.length === 0 ? (
              <p className="text-xs text-[#888888] py-4 text-center">
                No active announcements published yet.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {announcements.map((ann) => (
                  <div
                    key={ann.id}
                    className="rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] p-3 flex items-start justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#252525] truncate">{ann.title}</span>
                        <span className="rounded-full bg-white border border-[#EEEEEE] px-2 py-0.5 text-[9px] font-bold uppercase text-[#F47721]">
                          {ann.severity}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#666666] leading-relaxed">{ann.message}</p>
                    </div>
                    <button
                      type="button"
                      disabled={deletingId === ann.id}
                      onClick={() => handleDeleteAnnouncement(ann.id)}
                      className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-[#D94A43] hover:bg-red-100 shrink-0 disabled:opacity-40"
                      title="Delete announcement"
                    >
                      {deletingId === ann.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
