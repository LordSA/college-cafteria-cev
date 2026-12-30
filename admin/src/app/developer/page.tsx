'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { SlidingTabs } from '../../components/SlidingTabs';
import { DeveloperPrintDatasheetTab } from '../../components/DeveloperPrintDatasheetTab';
import { DeveloperNotificationsTab } from '../../components/DeveloperNotificationsTab';
import { DeveloperOtaTab } from '../../components/DeveloperOtaTab';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import {
  Loader2,
  Search,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  UserCheck,
  CreditCard,
  Plus,
  Pencil,
  Trash2,
  X,
  Mail,
  Send,
  Eye,
  Check,
  Globe,
  Database,
  HardDrive,
  Download,
  ExternalLink,
  ChevronDown,
  Bell,
} from 'lucide-react';

interface ManagedUser {
  id: string;
  email: string;
  display_name: string | null;
  app_role: 'developer' | 'admin' | 'recharge' | 'staff' | 'printer' | 'customer';
  account_type: 'student' | 'staff_t' | string;
  created_at: string;
}

interface SystemHealthData {
  timestamp: string;
  total_response_time_ms: number;
  services: {
    api_root: { status: string; latency_ms: number };
    database: { status: string; latency_ms: number };
    razorpay_gateway: { status: string; configured: boolean; message: string; latency_ms: number };
    storage_provider: {
      provider: string;
      bucket?: string | null;
      public_url?: string | null;
      status: string;
    };
    smtp_mailer: {
      configured: boolean;
      host: string | null;
      port: string;
      user: string | null;
      from: string | null;
      developer_email: string | null;
      status: string;
    };
  };
  env: {
    environment: string;
    payment_mode: string;
    payment_provider: string;
  };
}

interface PaymentTelemetryData {
  razorpay_gateway_payments: any[];
  razorpay_captured_total_paise?: number;
  razorpay_error: string | null;
  database_payments: any[];
  webhook_events: any[];
}

type ReleaseChannel = 'stable' | 'pre_release' | 'beta' | 'unstable';

interface AppReleaseFormRow {
  id: string;
  version: string;
  apk_url: string;
  channel: ReleaseChannel;
  file_size: string;
  notes: string;
}

const RELEASE_CHANNELS: Array<{
  id: ReleaseChannel;
  label: string;
  activePillClass: string;
  badgeClass: string;
}> = [
    {
      id: 'stable',
      label: 'Stable',
      activePillClass: 'bg-[#269B62]',
      badgeClass: 'bg-green-50 border-green-200 text-[#269B62]',
    },
    {
      id: 'pre_release',
      label: 'Pre-Release',
      activePillClass: 'bg-[#FF5200]',
      badgeClass: 'bg-[#fff1ea] border-[#FF5200]/30 text-[#FF5200]',
    },
    {
      id: 'beta',
      label: 'Beta',
      activePillClass: 'bg-blue-600',
      badgeClass: 'bg-blue-50 border-blue-200 text-blue-700',
    },
    {
      id: 'unstable',
      label: 'Unstable',
      activePillClass: 'bg-[#D94A43]',
      badgeClass: 'bg-red-50 border-red-200 text-[#D94A43]',
    },
  ];

function getChannelMeta(channel: ReleaseChannel) {
  return RELEASE_CHANNELS.find((c) => c.id === channel) ?? RELEASE_CHANNELS[0]!;
}

function ReleaseChannelToggle({
  value,
  onChange,
  compact = false,
}: {
  value: ReleaseChannel;
  onChange: (next: ReleaseChannel) => void;
  compact?: boolean;
}) {
  const activeIdx = Math.max(
    0,
    RELEASE_CHANNELS.findIndex((c) => c.id === value)
  );
  const activeMeta = RELEASE_CHANNELS[activeIdx] ?? RELEASE_CHANNELS[0]!;

  return (
    <div
      className={`relative grid grid-cols-4 items-center rounded-full border border-[#e7e5e4] bg-[#fafaf9] p-1 select-none ${compact ? 'h-8' : 'h-10'
        }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-full shadow-sm transition-transform duration-300 ease-out ${activeMeta.activePillClass}`}
        style={{ transform: `translateX(${activeIdx * 100}%)` }}
      />
      {RELEASE_CHANNELS.map((opt) => {
        const isActive = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`relative z-10 flex items-center justify-center rounded-full font-bold transition-colors whitespace-nowrap ${compact ? 'text-[10px]' : 'text-[11px]'
              } ${isActive ? 'text-white' : 'text-[#57534e] hover:text-[#1c1917]'}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export default function DeveloperPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, isDeveloper, loading: authLoading, session, role } = useAdminAuth();

  const [activeTab, setActiveTab] = useState<'users' | 'admins' | 'api_status' | 'payments' | 'smtp' | 'qr_expiry' | 'download_config' | 'ota_updates' | 'print_datasheet' | 'notifications'>('users');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [healthData, setHealthData] = useState<SystemHealthData | null>(null);
  const [paymentTelemetry, setPaymentTelemetry] = useState<PaymentTelemetryData | null>(null);
  const [paymentSearchQuery, setPaymentSearchQuery] = useState('');
  const [refreshingPayments, setRefreshingPayments] = useState(false);

  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createName, setCreateName] = useState('');
  const [createAccountType, setCreateAccountType] = useState<'student' | 'staff_t'>('student');
  const [creatingUser, setCreatingUser] = useState(false);

  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editAccountType, setEditAccountType] = useState<'student' | 'staff_t'>('student');
  const [editRole, setEditRole] = useState<string>('customer');
  const [savingEdit, setSavingEdit] = useState(false);

  const [showCreateAdminModal, setShowCreateAdminModal] = useState(false);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'admin' | 'staff' | 'recharge' | 'printer' | 'developer'>('admin');
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  const [showAssignAdminModal, setShowAssignAdminModal] = useState(false);
  const [assignCandidateId, setAssignCandidateId] = useState('');
  const [assignRole, setAssignRole] = useState<'admin' | 'staff' | 'recharge' | 'printer' | 'developer'>('admin');
  const [assigningAdmin, setAssigningAdmin] = useState(false);

  const [inspectingPayment, setInspectingPayment] = useState<any | null>(null);

  const [testEmailTo, setTestEmailTo] = useState('');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<string | null>(null);

  const [usersVisibleCount, setUsersVisibleCount] = useState(20);
  const usersLoadMoreRef = useRef<HTMLDivElement | null>(null);

  const CUSTOM_EMAIL_DRAFT_KEY = 'cev_dev_custom_email_draft_v1';
  const [showCustomEmailModal, setShowCustomEmailModal] = useState(false);
  const [customMailTo, setCustomMailTo] = useState('');
  const [customMailSubject, setCustomMailSubject] = useState('');
  const [customMailBody, setCustomMailBody] = useState('');
  const [customMailIsHtml, setCustomMailIsHtml] = useState(false);
  const [customMailDraftStatus, setCustomMailDraftStatus] = useState<string | null>(null);
  const [sendingCustomEmail, setSendingCustomEmail] = useState(false);
  const [customMailFeedback, setCustomMailFeedback] = useState<string | null>(null);
  const [draftHydrated, setDraftHydrated] = useState(false);

  const [qrEnabled, setQrEnabled] = useState(true);
  const [qrMode, setQrMode] = useState<'daily_cutoff' | 'duration_hours'>('daily_cutoff');
  const [qrCutoffTime, setQrCutoffTime] = useState('22:00');
  const [qrDurationHours, setQrDurationHours] = useState(12);
  const [savingQrConfig, setSavingQrConfig] = useState(false);

  const [latestVersion, setLatestVersion] = useState('1.0.0');
  const [latestApkUrl, setLatestApkUrl] = useState('');
  const [latestChannel, setLatestChannel] = useState<ReleaseChannel>('pre_release');
  const [latestSize, setLatestSize] = useState('');
  const [latestNotes, setLatestNotes] = useState('');
  const [notifyUpdate, setNotifyUpdate] = useState(false);
  const [previousReleases, setPreviousReleases] = useState<AppReleaseFormRow[]>([]);
  const [googlePlayUrl, setGooglePlayUrl] = useState('');
  const [appStoreUrl, setAppStoreUrl] = useState('');
  const [savingDownloadConfig, setSavingDownloadConfig] = useState(false);

  const [showNewReleaseModal, setShowNewReleaseModal] = useState(false);
  const [showRemoveLatestModal, setShowRemoveLatestModal] = useState(false);
  const [expandedOldReleaseId, setExpandedOldReleaseId] = useState<string | null>(null);
  const [showTooOldAdminBuilds, setShowTooOldAdminBuilds] = useState(false);
  const [loadingTooOldAdminBuilds, setLoadingTooOldAdminBuilds] = useState(false);
  const [newRelVersion, setNewRelVersion] = useState('');
  const [newRelApkUrl, setNewRelApkUrl] = useState('');
  const [newRelChannel, setNewRelChannel] = useState<ReleaseChannel>('stable');
  const [newRelSize, setNewRelSize] = useState('');
  const [newRelNotes, setNewRelNotes] = useState('');
  const [newRelNotifyUpdate, setNewRelNotifyUpdate] = useState(true);

  const [wbMode, setWbMode] = useState<'day' | 'month' | 'week' | 'range' | 'all'>('month');
  const [wbDate, setWbDate] = useState<string>(() =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [wbMonth, setWbMonth] = useState<string>(() =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7)
  );
  const [wbFrom, setWbFrom] = useState<string>(() =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [wbTo, setWbTo] = useState<string>(() =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [downloadingWorkbook, setDownloadingWorkbook] = useState(false);
  const [monthlyArchiveInfo, setMonthlyArchiveInfo] = useState<{
    status: {
      last_emailed_month: string | null;
      last_purged_month: string | null;
      emailed_to: string[];
      last_run_at: string | null;
      last_deleted_orders_count: number;
      last_preserved_pay_later_count: number;
      last_error: string | null;
    };
    next_ended_month_key: string;
    next_purge_month_key: string;
    recipients: string[];
  } | null>(null);
  const [runningMonthlyArchive, setRunningMonthlyArchive] = useState(false);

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

  const loadData = async () => {
    if (!session?.access_token) return;

    setLoading(true);
    setErrorMessage(null);
    try {
      const headers = { Authorization: `Bearer ${session.access_token}` };

      const [usersRes, healthRes, payRes, qrRes, downloadRes, archiveRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/v1/admin/users?t=${Date.now()}`, { headers }).catch(() => null),
        fetch(`${API_BASE_URL}/api/v1/admin/system/health?t=${Date.now()}`, { headers }).catch(() => null),
        fetch(`${API_BASE_URL}/api/v1/admin/system/payments?t=${Date.now()}`, { headers }).catch(() => null),
        fetch(`${API_BASE_URL}/api/v1/admin/system/qr-expiry?t=${Date.now()}`, { headers }).catch(() => null),
        fetch(`${API_BASE_URL}/api/v1/admin/system/download-config?t=${Date.now()}`, { headers }).catch(() => null),
        fetch(`${API_BASE_URL}/api/v1/admin/system/monthly-archive-status?t=${Date.now()}`, { headers }).catch(() => null),
      ]);

      if (usersRes && usersRes.ok) {
        const uJson = await usersRes.json();
        if (uJson.success) setUsers(uJson.data || []);
      }

      if (healthRes && healthRes.ok) {
        const hJson = await healthRes.json();
        if (hJson.success) setHealthData(hJson.data || null);
      }

      if (payRes && payRes.ok) {
        const pJson = await payRes.json();
        if (pJson.success) setPaymentTelemetry(pJson.data || null);
      }

      if (qrRes && qrRes.ok) {
        const qJson = await qrRes.json();
        if (qJson.success && qJson.data) {
          setQrEnabled(Boolean(qJson.data.enabled));
          setQrMode(qJson.data.mode === 'duration_hours' ? 'duration_hours' : 'daily_cutoff');
          setQrCutoffTime(qJson.data.cutoff_time || '22:00');
          setQrDurationHours(Number(qJson.data.duration_hours || 12));
        }
      }

      if (downloadRes && downloadRes.ok) {
        const dJson = await downloadRes.json();
        if (dJson.success && dJson.data) {
          setLatestVersion(dJson.data.latest_version || '1.0.0');
          setLatestApkUrl(dJson.data.latest_apk_url || '');
          setLatestChannel(
            dJson.data.latest_channel === 'stable' ||
              dJson.data.latest_channel === 'beta' ||
              dJson.data.latest_channel === 'unstable'
              ? dJson.data.latest_channel
              : 'pre_release'
          );
          setLatestSize(dJson.data.latest_size || '');
          setLatestNotes(dJson.data.latest_notes || '');
          setNotifyUpdate(Boolean(dJson.data.notify_update));
          setPreviousReleases(Array.isArray(dJson.data.previous_releases) ? dJson.data.previous_releases : []);
          setGooglePlayUrl(dJson.data.google_play_url || '');
          setAppStoreUrl(dJson.data.app_store_url || '');
        }
      }

      if (archiveRes && archiveRes.ok) {
        const aJson = await archiveRes.json();
        if (aJson.success && aJson.data) {
          setMonthlyArchiveInfo(aJson.data);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load developer system metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (session?.access_token && isDeveloper) {
      loadData();
    }
  }, [session?.access_token, isDeveloper]);

  const handleRoleChange = async (targetUserId: string, nextRole: string) => {
    if (!session?.access_token) return;

    setUpdatingUserId(targetUserId);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/users/${targetUserId}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ role: nextRole }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update user authorization role');
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === targetUserId ? { ...u, app_role: nextRole as any } : u))
      );
      setSuccessMessage(`Updated authorization for user to ${nextRole.toUpperCase()}.`);
      setTimeout(() => setSuccessMessage(null), 3500);
    } catch (err: any) {
      setErrorMessage(err.message || 'Role change failed');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleToggleClassification = async (user: ManagedUser) => {
    if (!session?.access_token) return;
    const nextType = user.account_type === 'staff_t' ? 'student' : 'staff_t';

    setUpdatingUserId(user.id);
    setErrorMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ account_type: nextType }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update account classification');
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, account_type: nextType } : u))
      );
      setSuccessMessage(`User classification changed to ${nextType === 'staff_t' ? 'Teacher' : 'Student'}.`);
      setTimeout(() => setSuccessMessage(null), 3500);
    } catch (err: any) {
      setErrorMessage(err.message || 'Classification update failed');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleOpenEditUser = (user: ManagedUser) => {
    setEditingUser(user);
    setEditName(user.display_name || '');
    setEditEmail(user.email || '');
    setEditPassword('');
    setEditAccountType(user.account_type === 'staff_t' ? 'staff_t' : 'student');
    setEditRole(user.app_role);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !session?.access_token) return;

    setSavingEdit(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          display_name: editName.trim(),
          email: editEmail.trim(),
          password: editPassword.trim() || undefined,
          account_type: editAccountType,
          app_role: editRole,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update user profile');
      }

      setUsers((prev) =>
        prev.map((u) =>
          u.id === editingUser.id
            ? {
              ...u,
              display_name: editName.trim() || null,
              email: editEmail.trim(),
              account_type: editAccountType,
              app_role: editRole as any,
            }
            : u
        )
      );

      setSuccessMessage('User updated successfully.');
      setTimeout(() => setSuccessMessage(null), 3500);
      setEditingUser(null);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to update user');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteUser = async (user: ManagedUser) => {
    if (!session?.access_token) return;
    if (!confirm(`Are you sure you want to delete user "${user.display_name || user.email}"? This action is permanent.`)) {
      return;
    }

    setUpdatingUserId(user.id);
    setErrorMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/users/${user.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to delete user');
      }

      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setSuccessMessage('User account deleted.');
      setTimeout(() => setSuccessMessage(null), 3500);
    } catch (err: any) {
      setErrorMessage(err.message || 'User deletion failed');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;

    if (!createEmail.trim() || !createPassword.trim()) {
      setErrorMessage('Email and password are required.');
      return;
    }

    setCreatingUser(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          email: createEmail.trim(),
          password: createPassword.trim(),
          display_name: createName.trim() || undefined,
          account_type: createAccountType,
          app_role: 'customer',
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to create user');
      }

      setSuccessMessage('New user created successfully.');
      setTimeout(() => setSuccessMessage(null), 3500);
      setShowCreateUserModal(false);
      setCreateEmail('');
      setCreatePassword('');
      setCreateName('');
      await loadData();
    } catch (err: any) {
      setErrorMessage(err.message || 'Error creating user');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;

    if (!newAdminEmail.trim() || !newAdminPassword.trim()) {
      setErrorMessage('Email and temporary password are required.');
      return;
    }

    setCreatingAdmin(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/admins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          email: newAdminEmail.trim(),
          password: newAdminPassword.trim(),
          display_name: newAdminName.trim() || undefined,
          role: newAdminRole,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to create admin');
      }

      setSuccessMessage(`New ${newAdminRole.toUpperCase()} created successfully.`);
      setTimeout(() => setSuccessMessage(null), 3500);
      setShowCreateAdminModal(false);
      setNewAdminEmail('');
      setNewAdminPassword('');
      setNewAdminName('');
      await loadData();
    } catch (err: any) {
      setErrorMessage(err.message || 'Error creating admin');
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleAssignAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token || !assignCandidateId) return;

    setAssigningAdmin(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/admins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          user_id: assignCandidateId,
          role: assignRole,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to assign admin role');
      }

      setSuccessMessage(`Assigned ${assignRole.toUpperCase()} authority to user.`);
      setTimeout(() => setSuccessMessage(null), 3500);
      setShowAssignAdminModal(false);
      await loadData();
    } catch (err: any) {
      setErrorMessage(err.message || 'Error assigning admin role');
    } finally {
      setAssigningAdmin(false);
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;

    setSendingTestEmail(true);
    setTestEmailResult(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/test-email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ to: testEmailTo.trim() || undefined }),
      });

      const body = await res.json();
      setTestEmailResult(body.message || (body.success ? 'Email delivered successfully' : body.error?.message || 'Email delivery failed'));
    } catch (err: any) {
      setTestEmailResult(`Error dispatching test email: ${err.message}`);
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleSaveQrConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;

    setSavingQrConfig(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/qr-expiry`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          enabled: qrEnabled,
          mode: qrMode,
          cutoff_time: qrCutoffTime,
          duration_hours: qrDurationHours,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to save QR expiration configuration');
      }

      setSuccessMessage('QR code expiration configuration updated successfully.');
      setTimeout(() => setSuccessMessage(null), 4000);
    } catch (err: any) {
      setErrorMessage(err.message || 'Error saving QR expiration configuration');
    } finally {
      setSavingQrConfig(false);
    }
  };

  const handleAddPreviousRelease = () => {
    const nextId = `rel-${Date.now()}`;
    setPreviousReleases((prev) => [
      ...prev,
      {
        id: nextId,
        version: '',
        apk_url: '',
        channel: 'stable',
        file_size: '',
        notes: '',
      },
    ]);
    setShowTooOldAdminBuilds(true);
    setExpandedOldReleaseId(nextId);
  };

  const handleUpdatePreviousRelease = (
    id: string,
    field: keyof AppReleaseFormRow,
    value: string
  ) => {
    setPreviousReleases((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleRemovePreviousRelease = (id: string) => {
    setPreviousReleases((prev) => prev.filter((row) => row.id !== id));
    setExpandedOldReleaseId((curr) => (curr === id ? null : curr));
  };

  const handleLoadTooOldAdminBuilds = () => {
    if (loadingTooOldAdminBuilds) return;
    setLoadingTooOldAdminBuilds(true);
    setTimeout(() => {
      setShowTooOldAdminBuilds(true);
      setLoadingTooOldAdminBuilds(false);
    }, 320);
  };

  const persistDownloadConfig = async (payload: {
    latest_version: string;
    latest_apk_url: string;
    latest_channel: ReleaseChannel;
    latest_size: string;
    latest_notes: string;
    notify_update: boolean;
    previous_releases: AppReleaseFormRow[];
    google_play_url: string;
    app_store_url: string;
  }, message = 'APK & Store download configuration updated successfully.') => {
    if (!session?.access_token) return false;

    setSavingDownloadConfig(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/download-config`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          latest_version: payload.latest_version.trim() || '1.0.0',
          latest_apk_url: payload.latest_apk_url.trim(),
          latest_channel: payload.latest_channel,
          latest_size: payload.latest_size.trim(),
          latest_notes: payload.latest_notes.trim(),
          notify_update: Boolean(payload.notify_update),
          previous_releases: payload.previous_releases
            .map((r) => ({
              ...r,
              version: r.version.trim(),
              apk_url: r.apk_url.trim(),
              file_size: r.file_size.trim(),
              notes: r.notes.trim(),
            }))
            .filter((r) => r.version || r.apk_url),
          google_play_url: payload.google_play_url.trim(),
          app_store_url: payload.app_store_url.trim(),
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to save app download configuration');
      }

      if (body.data) {
        setLatestVersion(body.data.latest_version || '1.0.0');
        setLatestApkUrl(body.data.latest_apk_url || '');
        setLatestChannel(body.data.latest_channel || 'pre_release');
        setLatestSize(body.data.latest_size || '');
        setLatestNotes(body.data.latest_notes || '');
        setNotifyUpdate(Boolean(body.data.notify_update));
        setPreviousReleases(Array.isArray(body.data.previous_releases) ? body.data.previous_releases : []);
      }

      setSuccessMessage(message);
      setTimeout(() => setSuccessMessage(null), 4000);
      return true;
    } catch (err: any) {
      setErrorMessage(err.message || 'Error saving download configuration');
      return false;
    } finally {
      setSavingDownloadConfig(false);
    }
  };

  const handleSaveDownloadConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistDownloadConfig({
      latest_version: latestVersion,
      latest_apk_url: latestApkUrl,
      latest_channel: latestChannel,
      latest_size: latestSize,
      latest_notes: latestNotes,
      notify_update: notifyUpdate,
      previous_releases: previousReleases,
      google_play_url: googlePlayUrl,
      app_store_url: appStoreUrl,
    });
  };

  const openNewReleaseModal = () => {
    setNewRelVersion('');
    setNewRelApkUrl('');
    setNewRelChannel('stable');
    setNewRelSize('');
    setNewRelNotes('');
    setNewRelNotifyUpdate(true);
    setShowNewReleaseModal(true);
  };

  const handlePublishNewRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRelVersion.trim()) {
      setErrorMessage('New release version is required.');
      return;
    }

    const shouldArchiveCurrent = Boolean(latestApkUrl.trim() || latestVersion.trim());
    const nextPrevious: AppReleaseFormRow[] = shouldArchiveCurrent
      ? [
        {
          id: `rel-${Date.now()}`,
          version: latestVersion.trim() || '1.0.0',
          apk_url: latestApkUrl.trim(),
          channel: latestChannel,
          file_size: latestSize.trim(),
          notes: latestNotes.trim(),
        },
        ...previousReleases,
      ]
      : previousReleases;

    const ok = await persistDownloadConfig(
      {
        latest_version: newRelVersion,
        latest_apk_url: newRelApkUrl,
        latest_channel: newRelChannel,
        latest_size: newRelSize,
        latest_notes: newRelNotes,
        notify_update: newRelNotifyUpdate,
        previous_releases: nextPrevious,
        google_play_url: googlePlayUrl,
        app_store_url: appStoreUrl,
      },
      `Published v${newRelVersion.trim()} as Latest Release and moved previous release into Older APK Versions.`
    );

    if (ok) {
      setShowNewReleaseModal(false);
    }
  };

  const handleRemoveCurrentRelease = async () => {
    const removedVersion = latestVersion.trim() || '1.0.0';
    const promoted = previousReleases[0];
    const nextPrevious = promoted ? previousReleases.slice(1) : [];

    const ok = await persistDownloadConfig(
      promoted
        ? {
          latest_version: promoted.version || '1.0.0',
          latest_apk_url: promoted.apk_url,
          latest_channel: promoted.channel,
          latest_size: promoted.file_size,
          latest_notes: promoted.notes,
          notify_update: false,
          previous_releases: nextPrevious,
          google_play_url: googlePlayUrl,
          app_store_url: appStoreUrl,
        }
        : {
          latest_version: '1.0.0',
          latest_apk_url: '',
          latest_channel: 'pre_release',
          latest_size: '',
          latest_notes: '',
          notify_update: false,
          previous_releases: [],
          google_play_url: googlePlayUrl,
          app_store_url: appStoreUrl,
        },
      promoted
        ? `Removed v${removedVersion} and promoted v${promoted.version || '1.0.0'} to Latest Release.`
        : `Removed v${removedVersion}. Latest APK release slot cleared.`
    );

    if (ok) {
      setShowRemoveLatestModal(false);
      setExpandedOldReleaseId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.toLowerCase();
    return (
      u.email.toLowerCase().includes(q) ||
      (u.display_name && u.display_name.toLowerCase().includes(q)) ||
      u.app_role.toLowerCase().includes(q) ||
      u.account_type.toLowerCase().includes(q)
    );
  });

  const visibleUsers = filteredUsers.slice(0, usersVisibleCount);
  const hasMoreUsers = usersVisibleCount < filteredUsers.length;

  useEffect(() => {
    setUsersVisibleCount(20);
  }, [searchQuery]);

  useEffect(() => {
    if (activeTab !== 'users' || !hasMoreUsers) return;
    const target = usersLoadMoreRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setUsersVisibleCount((prev) => prev + 20);
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeTab, hasMoreUsers, filteredUsers.length]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_EMAIL_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.to === 'string') setCustomMailTo(parsed.to);
        if (typeof parsed.subject === 'string') setCustomMailSubject(parsed.subject);
        if (typeof parsed.body === 'string') setCustomMailBody(parsed.body);
        if (typeof parsed.isHtml === 'boolean') setCustomMailIsHtml(parsed.isHtml);
        if (parsed.to || parsed.subject || parsed.body) {
          setCustomMailDraftStatus('Draft restored');
        }
      }
    } catch {}
    setDraftHydrated(true);
  }, []);

  useEffect(() => {
    if (!draftHydrated) return;
    const timer = window.setTimeout(() => {
      try {
        if (!customMailTo && !customMailSubject && !customMailBody && !customMailIsHtml) {
          localStorage.removeItem(CUSTOM_EMAIL_DRAFT_KEY);
          setCustomMailDraftStatus(null);
          return;
        }
        localStorage.setItem(
          CUSTOM_EMAIL_DRAFT_KEY,
          JSON.stringify({
            to: customMailTo,
            subject: customMailSubject,
            body: customMailBody,
            isHtml: customMailIsHtml,
            savedAt: new Date().toISOString(),
          })
        );
        const nowTime = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        });
        setCustomMailDraftStatus(`Auto-saved at ${nowTime}`);
      } catch {}
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draftHydrated, customMailTo, customMailSubject, customMailBody, customMailIsHtml]);

  const handleSaveCustomDraftNow = () => {
    try {
      localStorage.setItem(
        CUSTOM_EMAIL_DRAFT_KEY,
        JSON.stringify({
          to: customMailTo,
          subject: customMailSubject,
          body: customMailBody,
          isHtml: customMailIsHtml,
          savedAt: new Date().toISOString(),
        })
      );
      const nowTime = new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setCustomMailDraftStatus(`Saved at ${nowTime}`);
    } catch {}
  };

  const handleClearCustomDraft = () => {
    setCustomMailTo('');
    setCustomMailSubject('');
    setCustomMailBody('');
    setCustomMailIsHtml(false);
    setCustomMailFeedback(null);
    setCustomMailDraftStatus(null);
    try {
      localStorage.removeItem(CUSTOM_EMAIL_DRAFT_KEY);
    } catch {}
  };

  const handleSendCustomEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;
    setSendingCustomEmail(true);
    setCustomMailFeedback(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/send-custom-email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          to: customMailTo.trim(),
          subject: customMailSubject.trim(),
          message: customMailBody,
          is_html: customMailIsHtml,
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body?.error?.message || body?.message || 'Failed to send email');
      }
      setSuccessMessage(`Custom email sent to ${customMailTo.trim()}.`);
      handleClearCustomDraft();
      setShowCustomEmailModal(false);
    } catch (err: any) {
      setCustomMailFeedback(err?.message || 'Failed to send custom email');
    } finally {
      setSendingCustomEmail(false);
    }
  };

  const adminUsersList = users.filter((u) => u.app_role !== 'customer');
  const studentUsersList = users.filter((u) => u.account_type === 'student');
  const teacherUsersList = users.filter((u) => u.account_type === 'staff_t');

  if (authLoading || !adminUser || !isDeveloper) {
    return <AdminPageSkeleton variant="table" />;
  }

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-8 pb-28 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6 admin-page-enter">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#e7e5e4] pb-6">
              <div>
                <h1 className="text-2xl font-black tracking-tight text-[#1c1917] sm:text-3xl">
                  Developer Kottaa
                </h1>
              </div>

              <button
                onClick={loadData}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] disabled:opacity-50 transition shadow-xs self-start sm:self-auto"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#FF5200] ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh Data</span>
              </button>
            </div>

            {successMessage && (
              <div className="flex items-center gap-2 rounded-2xl bg-green-50 border border-green-200 p-4 text-xs text-[#269B62]">
                <CheckCircle2 className="h-4 w-4 text-[#269B62] flex-shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-[#D94A43]">
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43] mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div>
              <SlidingTabs
                value={activeTab}
                onChange={setActiveTab}
                items={[
                  { key: 'users', label: `Users (${users.length})` },
                  { key: 'admins', label: `Admins (${adminUsersList.length})` },
                  { key: 'api_status', label: 'API & System Health' },
                  { key: 'payments', label: 'Payments' },
                  { key: 'smtp', label: 'SMTP' },
                  { key: 'qr_expiry', label: 'QR Expiry' },
                  { key: 'download_config', label: 'APK Configure' },
                  { key: 'ota_updates', label: 'OTA Updates' },
                  { key: 'print_datasheet', label: 'Print Datasheet' },
                  { key: 'notifications', label: 'Notifications', icon: <Bell className="h-3.5 w-3.5" /> },
                ]}
              />
            </div>

            {activeTab === 'users' && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl bg-white border border-[#e7e5e4] p-5 shadow-xs">
                    <span className="text-xs font-semibold text-[#57534e]">Total Users</span>
                    <div className="mt-2 text-2xl font-black text-[#1c1917]">{users.length}</div>
                  </div>
                  <div className="rounded-2xl bg-white border border-[#e7e5e4] p-5 shadow-xs">
                    <span className="text-xs font-semibold text-[#57534e]">Registered Students</span>
                    <div className="mt-2 text-2xl font-black text-[#1c1917]">{studentUsersList.length}</div>
                  </div>
                  <div className="rounded-2xl bg-white border border-[#e7e5e4] p-5 shadow-xs">
                    <span className="text-xs font-semibold text-[#57534e]">Faculty Teachers</span>
                    <div className="mt-2 text-2xl font-black text-[#FF5200]">{teacherUsersList.length}</div>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-[#e7e5e4] shadow-xs overflow-hidden">
                  <div className="p-5 border-b border-[#e7e5e4] flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#fafaf9]">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-[#1c1917]">Users</h2>
                      <span className="text-xs text-[#78716c]">
                        ({visibleUsers.length} of {filteredUsers.length})
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
                      <div className="relative w-full sm:w-64">
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search users..."
                          className="w-full rounded-full bg-white border border-[#e7e5e4] hover:border-gray-300 pl-9 pr-4 py-1.5 text-xs font-medium text-[#1c1917] placeholder:text-[#78716c] focus:outline-none focus:border-[#FF5200] focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                        />
                        <Search className="absolute left-3 top-2 h-3.5 w-3.5 text-[#78716c]" />
                      </div>

                      <button
                        onClick={() => setShowCreateUserModal(true)}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-2 text-xs font-bold text-white shadow-xs transition"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add User</span>
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-[#1c1917]">
                      <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                        <tr>
                          <th className="px-6 py-3.5 font-bold">User</th>
                          <th className="px-6 py-3.5 font-bold">Email</th>
                          <th className="px-6 py-3.5 font-bold">Classification</th>
                          <th className="px-6 py-3.5 font-bold">Role</th>
                          <th className="px-6 py-3.5 font-bold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e5e4] font-medium">
                        {loading ? (
                          <tr>
                            <td colSpan={5} className="py-12 text-center text-[#57534e]">
                              <Loader2 className="h-6 w-6 animate-spin text-[#FF5200] mx-auto mb-2" />
                              <span>Loading user directory...</span>
                            </td>
                          </tr>
                        ) : filteredUsers.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-12 text-center text-[#57534e]">
                              No users match your search query.
                            </td>
                          </tr>
                        ) : (
                          visibleUsers.map((u) => (
                            <tr key={u.id} className="hover:bg-[#fff1ea]/30 transition-colors">
                              <td className="px-6 py-4">
                                <div className="font-bold text-[#1c1917]">
                                  {u.display_name || 'Unnamed Diner'}
                                </div>
                                <div className="text-[10px] font-mono text-[#78716c] mt-0.5">
                                  {u.id.slice(0, 8)}...
                                </div>
                              </td>
                              <td className="px-6 py-4 text-[#57534e]">
                                {u.email}
                              </td>
                              <td className="px-6 py-4">
                                <button
                                  type="button"
                                  onClick={() => handleToggleClassification(u)}
                                  disabled={updatingUserId === u.id}
                                  title="Click to toggle between Student and Teacher"
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition ${u.account_type === 'staff_t'
                                    ? 'bg-[#fff1ea] border-[#FF5200]/30 text-[#FF5200] hover:bg-[#ffe4d6]'
                                    : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                                    }`}
                                >
                                  {updatingUserId === u.id ? (
                                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                  ) : (
                                    <UserCheck className="h-2.5 w-2.5" />
                                  )}
                                  <span>{u.account_type === 'staff_t' ? 'Teacher' : 'Student'}</span>
                                </button>
                              </td>
                              <td className="px-6 py-4">
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${u.app_role === 'developer' || u.app_role === 'admin'
                                    ? 'bg-[#fff1ea] border-[#FF5200]/30 text-[#FF5200]'
                                    : u.app_role === 'staff'
                                      ? 'bg-green-50 border-green-200 text-[#269B62]'
                                      : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e]'
                                    }`}
                                >
                                  {u.app_role.toUpperCase()}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    onClick={() => handleOpenEditUser(u)}
                                    title="Edit user details and password"
                                    className="p-1.5 rounded-full border border-[#e7e5e4] hover:bg-[#fff1ea] text-[#1c1917] hover:text-[#FF5200] transition shadow-2xs"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteUser(u)}
                                    disabled={updatingUserId === u.id}
                                    title="Delete user account"
                                    className="p-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 text-[#D94A43] transition shadow-2xs disabled:opacity-40"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {!loading && filteredUsers.length > 0 && (
                    <div
                      ref={usersLoadMoreRef}
                      className="border-t border-[#e7e5e4] bg-[#fafaf9] px-6 py-3.5 flex items-center justify-between text-xs text-[#57534e]"
                    >
                      <span className="font-semibold">
                        Showing <span className="font-bold text-[#1c1917]">{visibleUsers.length}</span> of{' '}
                        <span className="font-bold text-[#1c1917]">{filteredUsers.length}</span> users
                      </span>
                      {hasMoreUsers ? (
                        <button
                          type="button"
                          onClick={() => setUsersVisibleCount((prev) => prev + 20)}
                          className="rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-1.5 text-xs font-bold text-[#FF5200] transition"
                        >
                          Load More
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold text-[#269B62]">All loaded</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'admins' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#e7e5e4] pb-4">

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowAssignAdminModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] transition shadow-xs"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-[#FF5200]" />
                      <span>Promote User</span>
                    </button>
                    <button
                      onClick={() => setShowCreateAdminModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-2 text-xs font-bold text-white shadow-xs transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add New Admin</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-[#e7e5e4] shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-[#1c1917]">
                      <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                        <tr>
                          <th className="px-6 py-3.5 font-bold">Admin Member</th>
                          <th className="px-6 py-3.5 font-bold">Email</th>
                          <th className="px-6 py-3.5 font-bold">Current Privilege</th>
                          <th className="px-6 py-3.5 font-bold text-right">Adjust Authority</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e5e4] font-medium">
                        {adminUsersList.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-12 text-center text-[#57534e]">
                              No active administrators configured.
                            </td>
                          </tr>
                        ) : (
                          adminUsersList.map((u) => (
                            <tr key={u.id} className="hover:bg-[#fff1ea]/30 transition-colors">
                              <td className="px-6 py-4">
                                <div className="font-bold text-[#1c1917]">
                                  {u.display_name || 'Admin User'}
                                </div>
                                <div className="text-[10px] font-mono text-[#78716c]">
                                  {u.id.slice(0, 10)}...
                                </div>
                              </td>
                              <td className="px-6 py-4 text-[#57534e]">
                                {u.email}
                              </td>
                              <td className="px-6 py-4">
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${u.app_role === 'developer'
                                    ? 'bg-purple-50 border-purple-200 text-purple-700'
                                    : u.app_role === 'admin'
                                      ? 'bg-[#fff1ea] border-[#FF5200]/30 text-[#FF5200]'
                                      : u.app_role === 'staff'
                                        ? 'bg-green-50 border-green-200 text-[#269B62]'
                                        : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e]'
                                    }`}
                                >
                                  {u.app_role.toUpperCase()}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-right">
                                {updatingUserId === u.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin text-[#FF5200] ml-auto" />
                                ) : (
                                  <select
                                    value={u.app_role}
                                    onChange={(e) => handleRoleChange(u.id, e.target.value)}
                                    className="rounded-lg bg-white border border-[#e7e5e4] px-2.5 py-1 text-xs font-semibold text-[#1c1917] focus:outline-none focus:border-[#FF5200]"
                                  >
                                    <option value="developer">Developer (Full Control)</option>
                                    <option value="admin">Admin (Operations & Menu)</option>
                                    <option value="staff">Staff (Scan & Inventory)</option>
                                    <option value="recharge">Recharge (Wallet Top-up Operator)</option>
                                    <option value="printer">Printer (Hardware Kiosk)</option>
                                    <option value="customer">Revoke (Demote to Customer)</option>
                                  </select>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'api_status' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-4">
                  <div>
                    <h2 className="text-sm font-bold text-[#1c1917]">System & API Telemetry</h2>
                    <p className="text-xs text-[#57534e] mt-0.5">
                      Live status, response latency, and database connectivity measurements
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#78716c]">Latency</span>
                    <p className="text-sm font-black text-[#269B62]">
                      {healthData?.total_response_time_ms ?? '—'} ms
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-2xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Globe className="h-4 w-4 text-[#FF5200]" />
                        <span className="text-xs font-bold text-[#1c1917]">Core API Engine</span>
                      </div>
                      <span className="rounded-full bg-green-50 border border-green-200 px-2 py-0.5 text-[10px] font-bold text-[#269B62]">
                        {healthData?.services?.api_root?.status ?? 'Active'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#57534e] space-y-1">
                      <p>Hono Cloudflare Worker runtime</p>
                      <p>Response Latency: <strong>{healthData?.services?.api_root?.latency_ms ?? 1}ms</strong></p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Database className="h-4 w-4 text-[#FF5200]" />
                        <span className="text-xs font-bold text-[#1c1917]">PostgreSQL Database</span>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${healthData?.services?.database?.status === 'healthy'
                        ? 'bg-green-50 border-green-200 text-[#269B62]'
                        : 'bg-red-50 border-red-200 text-[#D94A43]'
                        }`}>
                        {healthData?.services?.database?.status ?? 'Connecting'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#57534e] space-y-1">
                      <p>Supabase REST & RLS Schema</p>
                      <p>Ping Latency: <strong>{healthData?.services?.database?.latency_ms ?? '—'}ms</strong></p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-[#FF5200]" />
                        <span className="text-xs font-bold text-[#1c1917]">Razorpay Gateway</span>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${healthData?.services?.razorpay_gateway?.status === 'healthy'
                        ? 'bg-green-50 border-green-200 text-[#269B62]'
                        : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}>
                        {healthData?.services?.razorpay_gateway?.status ?? 'Unconfigured'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#57534e] space-y-1">
                      <p>API Status: <strong>{healthData?.services?.razorpay_gateway?.message ?? 'Testing'}</strong></p>
                      <p>Gateway Latency: <strong>{healthData?.services?.razorpay_gateway?.latency_ms ?? '—'}ms</strong></p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <HardDrive className="h-4 w-4 text-[#FF5200]" />
                        <span className="text-xs font-bold text-[#1c1917]">Storage Provider</span>
                      </div>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${healthData?.services?.storage_provider?.status === 'configured'
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}>
                        {healthData?.services?.storage_provider?.provider ?? 'r2'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#57534e] space-y-1">
                      <p>Bucket: <strong>{healthData?.services?.storage_provider?.bucket || 'Not set'}</strong></p>
                      <p>Public CDN: <strong>{healthData?.services?.storage_provider?.public_url || 'Worker Media Proxy'}</strong></p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Mail className="h-4 w-4 text-[#FF5200]" />
                        <span className="text-xs font-bold text-[#1c1917]">SMTP Mail Delivery</span>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${healthData?.services?.smtp_mailer?.configured
                        ? 'bg-green-50 border-green-200 text-[#269B62]'
                        : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}>
                        {healthData?.services?.smtp_mailer?.configured ? 'Ready' : 'Unconfigured'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#57534e] space-y-1">
                      <p>Host: <strong>{healthData?.services?.smtp_mailer?.host || 'Not set'}</strong></p>
                      <p>Port: <strong>{healthData?.services?.smtp_mailer?.port || '587'}</strong></p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'payments' && (() => {
              const q = paymentSearchQuery.trim().toLowerCase();
              const matchesSearch = (obj: any) => !q || JSON.stringify(obj || {}).toLowerCase().includes(q);
              const filteredGateway = (paymentTelemetry?.razorpay_gateway_payments || []).filter(matchesSearch);
              const filteredDatabase = (paymentTelemetry?.database_payments || []).filter(matchesSearch);
              const filteredWebhooks = (paymentTelemetry?.webhook_events || []).filter(matchesSearch);
              const netGatewayCapturedPaise = filteredGateway
                .filter((p: any) => p.status === 'captured' || p.status === 'refunded')
                .reduce((acc: number, p: any) => acc + Math.max(0, Number(p.amount || 0) - Number(p.amount_refunded || 0)), 0);

              const handleRefreshPayments = async (searchText = paymentSearchQuery) => {
                if (!session?.access_token) return;
                setRefreshingPayments(true);
                try {
                  const url = new URL(`${API_BASE_URL}/api/v1/admin/system/payments`);
                  if (searchText.trim()) url.searchParams.set('search', searchText.trim());
                  url.searchParams.set('t', String(Date.now()));
                  const res = await fetch(url.toString(), {
                    headers: { Authorization: `Bearer ${session.access_token}` },
                  });
                  const json = await res.json();
                  if (res.ok && json.success) {
                    setPaymentTelemetry(json.data || null);
                  }
                } finally {
                  setRefreshingPayments(false);
                }
              };

              const handleDownloadWorkbook = async () => {
                if (!session?.access_token) return;
                setDownloadingWorkbook(true);
                setErrorMessage(null);
                try {
                  const params = new URLSearchParams({ mode: wbMode, t: String(Date.now()) });
                  if (wbMode === 'day' || wbMode === 'week') params.set('date', wbDate);
                  else if (wbMode === 'month') params.set('month', wbMonth);
                  else if (wbMode === 'range') {
                    params.set('from', wbFrom);
                    params.set('to', wbTo || wbFrom);
                  }
                  const res = await fetch(
                    `${API_BASE_URL}/api/v1/admin/system/payments-workbook?${params.toString()}`,
                    { headers: { Authorization: `Bearer ${session.access_token}` } }
                  );
                  if (!res.ok) {
                    const errJson = await res.json().catch(() => null);
                    throw new Error(errJson?.error?.message || 'Failed to generate multi-sheet export');
                  }
                  const blob = await res.blob();
                  const cd = res.headers.get('Content-Disposition') || '';
                  const fnameMatch = /filename="([^"]+)"/.exec(cd);
                  const filename = fnameMatch?.[1] || `cafeteria-cev-ledger-${wbMode}.xlsx`;
                  const dlUrl = window.URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = dlUrl;
                  a.download = filename;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  window.URL.revokeObjectURL(dlUrl);
                  setSuccessMessage(`Downloaded ${filename} with multi-sheet operational logs.`);
                  setTimeout(() => setSuccessMessage(null), 3500);
                } catch (err: any) {
                  setErrorMessage(err?.message || 'Failed to download multi-sheet workbook');
                } finally {
                  setDownloadingWorkbook(false);
                }
              };

              const handleTriggerMonthlyArchive = async () => {
                if (!session?.access_token) return;
                setRunningMonthlyArchive(true);
                setErrorMessage(null);
                try {
                  const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/monthly-archive-run`, {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${session.access_token}`,
                    },
                    body: JSON.stringify({ force: false }),
                  });
                  const json = await res.json();
                  if (!res.ok || !json.success) {
                    throw new Error(json?.error?.message || 'Monthly archive email run failed');
                  }
                  setSuccessMessage(
                    json.data?.skipped
                      ? json.data.reason
                      : `Emailed ${json.data?.endedMonthKey} workbook to ${(json.data?.emailedTo || []).length} recipients.`
                  );
                  const statusRes = await fetch(
                    `${API_BASE_URL}/api/v1/admin/system/monthly-archive-status?t=${Date.now()}`,
                    { headers: { Authorization: `Bearer ${session.access_token}` } }
                  );
                  if (statusRes.ok) {
                    const sJson = await statusRes.json();
                    if (sJson.success) setMonthlyArchiveInfo(sJson.data);
                  }
                } catch (err: any) {
                  setErrorMessage(err?.message || 'Failed to execute monthly archive email');
                } finally {
                  setRunningMonthlyArchive(false);
                }
              };

              return (
              <div className="space-y-6">
                {paymentTelemetry?.razorpay_error && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 flex items-start gap-2.5">
                    <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Gateway Notice</p>
                      <p className="mt-0.5 text-[11px]">{paymentTelemetry.razorpay_error}</p>
                    </div>
                  </div>
                )}

                <div className="rounded-3xl bg-white border border-[#e7e5e4] p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7e5e4] pb-4">
                    <h3 className="text-sm font-black text-[#1c1917]">
                      Export Sheet (.xlsx)
                    </h3>
                    <button
                      type="button"
                      onClick={handleDownloadWorkbook}
                      disabled={downloadingWorkbook}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-black text-white shadow-sm disabled:opacity-50 transition whitespace-nowrap"
                    >
                      {downloadingWorkbook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                      <span>{downloadingWorkbook ? 'Preparing...' : 'Download (.xlsx)'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { key: 'day', label: 'Single Day' },
                        { key: 'month', label: 'Month' },
                        { key: 'week', label: '7-Day Week' },
                        { key: 'range', label: 'Custom Range' },
                        { key: 'all', label: 'All Time' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setWbMode(opt.key)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                          wbMode === opt.key
                            ? 'border-[#FF5200] bg-[#fff1ea] text-[#FF5200]'
                            : 'border-[#e7e5e4] bg-[#fafaf9] text-[#57534e] hover:text-[#1c1917]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}

                    {(wbMode === 'day' || wbMode === 'week') && (
                      <input
                        type="date"
                        value={wbDate}
                        onChange={(e) => e.target.value && setWbDate(e.target.value)}
                        className="rounded-full border border-[#e7e5e4] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                      />
                    )}

                    {wbMode === 'month' && (
                      <input
                        type="month"
                        value={wbMonth}
                        onChange={(e) => e.target.value && setWbMonth(e.target.value)}
                        className="rounded-full border border-[#e7e5e4] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                      />
                    )}

                    {wbMode === 'range' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="date"
                          value={wbFrom}
                          onChange={(e) => {
                            if (e.target.value) {
                              setWbFrom(e.target.value);
                              if (!wbTo || e.target.value > wbTo) setWbTo(e.target.value);
                            }
                          }}
                          className="rounded-full border border-[#e7e5e4] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                        />
                        <span className="text-xs text-[#78716c]">to</span>
                        <input
                          type="date"
                          value={wbTo}
                          min={wbFrom}
                          onChange={(e) => e.target.value && setWbTo(e.target.value)}
                          className="rounded-full border border-[#e7e5e4] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  {monthlyArchiveInfo && (
                    <div className="rounded-2xl border border-[#e7e5e4] bg-[#fafaf9] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px]">
                      <div className="space-y-0.5 text-[#57534e]">
                        <p className="font-bold text-[#1c1917]">
                          Month-End Archive ({monthlyArchiveInfo.recipients.length} recipients)
                        </p>
                        <p>
                          Mailed: <strong>{monthlyArchiveInfo.status.last_emailed_month || 'None'}</strong>
                          {' · '}Purged: <strong>{monthlyArchiveInfo.status.last_purged_month || 'None'}</strong>
                        </p>
                        {monthlyArchiveInfo.status.last_error && (
                          <p className="text-[#D94A43] font-semibold">
                            {monthlyArchiveInfo.status.last_error}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleTriggerMonthlyArchive}
                        disabled={runningMonthlyArchive}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-1.5 text-[11px] font-bold text-[#1c1917] hover:text-[#FF5200] disabled:opacity-50 transition self-start sm:self-auto"
                      >
                        {runningMonthlyArchive ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3 text-[#FF5200]" />}
                        <span>Send {monthlyArchiveInfo.next_ended_month_key}</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-white border border-[#e7e5e4] p-4 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="relative flex-1">
                      <Search className="h-4 w-4 text-[#78716c] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={paymentSearchQuery}
                        onChange={(e) => setPaymentSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleRefreshPayments(paymentSearchQuery);
                          }
                        }}
                        placeholder="Search by Razorpay payment ID, order #, email, contact, method, status, or webhook event..."
                        className="w-full rounded-xl border border-[#e7e5e4] bg-[#fafaf9] pl-10 pr-9 py-2.5 text-xs font-medium text-[#1c1917] placeholder:text-[#78716c] focus:bg-white focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/15 transition"
                      />
                      {paymentSearchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentSearchQuery('');
                            handleRefreshPayments('');
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#78716c] hover:text-[#1c1917] hover:bg-gray-100 transition"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRefreshPayments(paymentSearchQuery)}
                      disabled={refreshingPayments}
                      className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-2.5 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition whitespace-nowrap"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${refreshingPayments ? 'animate-spin' : ''}`} />
                      <span>{refreshingPayments ? 'Syncing...' : 'Search & Sync'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl bg-[#fafaf9] border border-[#e7e5e4] p-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534e] block">
                        Net Gateway Captured
                      </span>
                      <span className="mt-1 block text-base font-black text-[#269B62] tabular-nums">
                        ₹{(netGatewayCapturedPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#fafaf9] border border-[#e7e5e4] p-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534e] block">
                        Gateway Records
                      </span>
                      <span className="mt-1 block text-base font-black text-[#1c1917] tabular-nums">
                        {filteredGateway.length}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#fafaf9] border border-[#e7e5e4] p-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534e] block">
                        DB Payments
                      </span>
                      <span className="mt-1 block text-base font-black text-[#1c1917] tabular-nums">
                        {filteredDatabase.length}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#fafaf9] border border-[#e7e5e4] p-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534e] block">
                        Webhook Events
                      </span>
                      <span className="mt-1 block text-base font-black text-[#FF5200] tabular-nums">
                        {filteredWebhooks.length}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-[#e7e5e4] shadow-xs overflow-hidden">
                  <div className="p-4 border-b border-[#e7e5e4] bg-[#fafaf9] flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">
                      Razorpay Gateway Charges ({filteredGateway.length})
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-[#1c1917]">
                      <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                        <tr>
                          <th className="px-4 py-3 font-bold">Payment &amp; RZP Order ID</th>
                          <th className="px-4 py-3 font-bold">Order # &amp; Customer</th>
                          <th className="px-4 py-3 font-bold">Amount / Fee</th>
                          <th className="px-4 py-3 font-bold">Method / VPA</th>
                          <th className="px-4 py-3 font-bold">Status &amp; Reason</th>
                          <th className="px-4 py-3 font-bold">Timestamp (IST)</th>
                          <th className="px-4 py-3 font-bold text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e5e4] font-medium">
                        {filteredGateway.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-[#57534e]">
                              No gateway transactions match your filter or API keys are unconfigured.
                            </td>
                          </tr>
                        ) : (
                          filteredGateway.map((p: any) => (
                            <tr key={p.id} className="hover:bg-[#fff1ea]/30 transition-colors align-top">
                              <td className="px-4 py-3.5">
                                <div className="font-mono text-[11px] font-bold text-[#1c1917]">{p.id}</div>
                                {p.order_id && (
                                  <div className="font-mono text-[10px] text-[#78716c] mt-0.5">{p.order_id}</div>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {p.order_number ? (
                                    <span className="font-mono text-[11px] font-bold text-[#1c1917]">#{p.order_number}</span>
                                  ) : (
                                    <span className="text-[11px] text-[#78716c]">No linked order</span>
                                  )}
                                  {p.pay_later_settlement && (
                                    <span className="rounded-full bg-purple-50 border border-purple-200 px-1.5 py-0.5 text-[9px] font-bold text-purple-700">
                                      Pay Later
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#57534e] mt-0.5 truncate max-w-[190px]">
                                  {p.customer_name || p.email || '—'}
                                </div>
                                {(p.email || p.contact) && (
                                  <div className="text-[10px] text-[#78716c] truncate max-w-[190px]">
                                    {[p.email, p.contact].filter(Boolean).join(' • ')}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="font-bold text-[#FF5200] tabular-nums">
                                  ₹{(Number(p.amount || 0) / 100).toFixed(2)}
                                </div>
                                {Number(p.amount_refunded || 0) > 0 && (
                                  <div className="text-[10px] font-semibold text-purple-700">
                                    Refunded ₹{(Number(p.amount_refunded) / 100).toFixed(2)}
                                  </div>
                                )}
                                {Number(p.fee || 0) > 0 && (
                                  <div className="text-[10px] text-[#78716c]">
                                    Fee ₹{(Number(p.fee) / 100).toFixed(2)}{Number(p.tax || 0) > 0 ? ` + Tax ₹${(Number(p.tax) / 100).toFixed(2)}` : ''}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-[#57534e] text-[11px]">
                                <div className="uppercase font-semibold">{p.method || '—'}</div>
                                {(p.vpa || p.bank || p.wallet) && (
                                  <div className="text-[10px] text-[#78716c] truncate max-w-[140px]">
                                    {p.vpa || p.bank || p.wallet}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${p.status === 'captured'
                                  ? 'bg-green-50 border-green-200 text-[#269B62]'
                                  : p.status === 'refunded'
                                    ? 'bg-purple-50 border-purple-200 text-purple-700'
                                    : p.status === 'failed'
                                      ? 'bg-red-50 border-red-200 text-[#D94A43]'
                                      : 'bg-amber-50 border-amber-200 text-amber-700'
                                  }`}>
                                  {p.status}
                                </span>
                                {p.error_description && (
                                  <div className="text-[10px] text-[#D94A43] mt-1 max-w-[180px] line-clamp-2">
                                    {p.error_description}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-[#78716c] text-[11px] whitespace-nowrap">
                                {new Date(p.created_at * 1000).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata',
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setInspectingPayment(p)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FF5200] hover:underline"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>JSON</span>
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-[#e7e5e4] shadow-xs overflow-hidden">
                  <div className="p-4 border-b border-[#e7e5e4] bg-[#fafaf9] flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">
                      Internal Database Payments Ledger ({filteredDatabase.length})
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-[#1c1917]">
                      <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                        <tr>
                          <th className="px-4 py-3 font-bold">Internal &amp; Razorpay ID</th>
                          <th className="px-4 py-3 font-bold">Order # &amp; Stage</th>
                          <th className="px-4 py-3 font-bold">Customer</th>
                          <th className="px-4 py-3 font-bold">Amount</th>
                          <th className="px-4 py-3 font-bold">Method</th>
                          <th className="px-4 py-3 font-bold">Status</th>
                          <th className="px-4 py-3 font-bold">Created (IST)</th>
                          <th className="px-4 py-3 font-bold text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e5e4] font-medium">
                        {filteredDatabase.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-10 text-center text-[#57534e]">
                              No database payments match your search.
                            </td>
                          </tr>
                        ) : (
                          filteredDatabase.map((p: any) => (
                            <tr key={p.id} className="hover:bg-[#fff1ea]/30 transition-colors align-top">
                              <td className="px-4 py-3.5 font-mono text-[11px]">
                                <div className="text-[#1c1917] font-bold">{p.id.slice(0, 8)}...</div>
                                {(p.razorpay_payment_id || p.razorpay_order_id) && (
                                  <div className="text-[10px] text-[#78716c] mt-0.5">
                                    {p.razorpay_payment_id || p.razorpay_order_id}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="font-bold text-[#1c1917]">
                                  {p.orders?.order_number ? `#${p.orders.order_number}` : '—'}
                                </div>
                                {p.orders?.stage && (
                                  <div className="text-[10px] text-[#78716c] uppercase mt-0.5">
                                    {p.orders.stage}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="text-[11px] font-semibold text-[#1c1917]">
                                  {p.customer_name || '—'}
                                </div>
                                {p.customer_email && (
                                  <div className="text-[10px] text-[#78716c]">{p.customer_email}</div>
                                )}
                              </td>
                              <td className="px-4 py-3.5 font-bold text-[#1c1917] tabular-nums">
                                ₹{(Number(p.amount || 0) / 100).toFixed(2)}
                              </td>
                              <td className="px-4 py-3.5 uppercase text-[10px] text-[#57534e] font-semibold">
                                {p.payment_method || '—'}
                              </td>
                              <td className="px-4 py-3.5">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${p.status === 'paid' || p.status === 'completed' || p.status === 'captured'
                                  ? 'bg-green-50 border-green-200 text-[#269B62]'
                                  : p.status === 'failed'
                                    ? 'bg-red-50 border-red-200 text-[#D94A43]'
                                    : 'bg-amber-50 border-amber-200 text-amber-700'
                                  }`}>
                                  {p.status}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 text-[11px] text-[#78716c] whitespace-nowrap">
                                {new Date(p.created_at).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata',
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setInspectingPayment(p)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FF5200] hover:underline"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>JSON</span>
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-[#e7e5e4] shadow-xs overflow-hidden">
                  <div className="p-4 border-b border-[#e7e5e4] bg-[#fafaf9] flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">
                      Razorpay Webhook Events ({filteredWebhooks.length})
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-[#1c1917]">
                      <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                        <tr>
                          <th className="px-4 py-3 font-bold">Event Type</th>
                          <th className="px-4 py-3 font-bold">Entity / Reference</th>
                          <th className="px-4 py-3 font-bold">Processing Status</th>
                          <th className="px-4 py-3 font-bold">Received (IST)</th>
                          <th className="px-4 py-3 font-bold text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e5e4] font-medium">
                        {filteredWebhooks.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-10 text-center text-[#57534e]">
                              No webhook events recorded for this filter.
                            </td>
                          </tr>
                        ) : (
                          filteredWebhooks.map((ev: any) => (
                            <tr key={ev.id} className="hover:bg-[#fff1ea]/30 transition-colors">
                              <td className="px-4 py-3.5 font-mono text-[11px] font-bold text-[#1c1917]">
                                {ev.event || ev.event_type || 'webhook'}
                              </td>
                              <td className="px-4 py-3.5 font-mono text-[10px] text-[#57534e]">
                                {ev.razorpay_payment_id || ev.razorpay_order_id || ev.provider_event_id || ev.id}
                              </td>
                              <td className="px-4 py-3.5">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  ev.processed || ev.status === 'processed'
                                    ? 'bg-green-50 border-green-200 text-[#269B62]'
                                    : 'bg-amber-50 border-amber-200 text-amber-700'
                                }`}>
                                  {ev.status || (ev.processed ? 'processed' : 'received')}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 text-[11px] text-[#78716c] whitespace-nowrap">
                                {ev.created_at
                                  ? new Date(ev.created_at).toLocaleString('en-IN', {
                                      timeZone: 'Asia/Kolkata',
                                      dateStyle: 'short',
                                      timeStyle: 'short',
                                    })
                                  : '—'}
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setInspectingPayment(ev)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FF5200] hover:underline"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>JSON</span>
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
              );
            })()}

            {activeTab === 'smtp' && (
              <div className="space-y-6">
                <div className="grid gap-6 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">Current Configuration</h3>
                    <div className="space-y-3 text-xs">
                      <div className="flex items-center justify-between py-2 border-b border-[#e7e5e4]">
                        <span className="text-[#78716c]">SMTP Status:</span>
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${healthData?.services?.smtp_mailer?.configured
                          ? 'bg-green-50 border-green-200 text-[#269B62]'
                          : 'bg-amber-50 border-amber-200 text-amber-700'
                          }`}>
                          {healthData?.services?.smtp_mailer?.configured ? 'Active' : 'Missing Credentials'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between py-2 border-b border-[#e7e5e4]">
                        <span className="text-[#78716c]">SMTP Host:</span>
                        <code className="font-mono text-[#1c1917] font-bold">
                          {healthData?.services?.smtp_mailer?.host || 'Not configured'}
                        </code>
                      </div>

                      <div className="flex items-center justify-between py-2 border-b border-[#e7e5e4]">
                        <span className="text-[#78716c]">SMTP Port:</span>
                        <code className="font-mono text-[#1c1917] font-bold">
                          {healthData?.services?.smtp_mailer?.port || '587'}
                        </code>
                      </div>

                      <div className="flex items-center justify-between py-2 border-b border-[#e7e5e4]">
                        <span className="text-[#78716c]">Sender (From):</span>
                        <code className="font-mono text-[#1c1917]">
                          {healthData?.services?.smtp_mailer?.from}
                        </code>
                      </div>

                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#78716c]">Developer Alert Target:</span>
                        <code className="font-mono text-[#FF5200] font-bold">
                          {healthData?.services?.smtp_mailer?.developer_email}
                        </code>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">
                        Send Email &amp; Diagnostics
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomMailFeedback(null);
                          setShowCustomEmailModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5200]/30 bg-[#fff1ea] hover:bg-[#FF5200] px-3.5 py-1.5 text-xs font-bold text-[#FF5200] hover:text-white transition"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        <span>
                          Write Custom Email
                          {(customMailTo || customMailSubject || customMailBody) ? ' (Draft)' : ''}
                        </span>
                      </button>
                    </div>

                    <form onSubmit={handleSendTestEmail} className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1">
                          Test Recipient Email
                        </label>
                        <input
                          type="email"
                          required
                          value={testEmailTo}
                          onChange={(e) => setTestEmailTo(e.target.value)}
                          placeholder="your-email@cev.ac.in"
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={sendingTestEmail}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition"
                      >
                        {sendingTestEmail ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Dispatching...</span>
                          </>
                        ) : (
                          <>
                            <Send className="h-3.5 w-3.5" />
                            <span>Send Test Email</span>
                          </>
                        )}
                      </button>

                      {testEmailResult && (
                        <div className="mt-3 p-3 rounded-xl bg-[#fafaf9] border border-[#e7e5e4] text-xs font-mono text-[#1c1917]">
                          {testEmailResult}
                        </div>
                      )}
                    </form>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'qr_expiry' && (
              <div className="space-y-6">
                <form onSubmit={handleSaveQrConfig} className="grid gap-6 sm:grid-cols-2">
                  <div className="rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-xs space-y-5">
                    <div className="border-b border-[#e7e5e4] pb-4">
                      <h3 className="text-sm font-bold text-[#1c1917]">QR Expiration Rules</h3>
                    </div>

                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-[#1c1917]">
                        Expiration Status
                      </span>
                      <button
                        type="button"
                        onClick={() => setQrEnabled(!qrEnabled)}
                        className="relative grid grid-cols-2 items-center w-full h-11 rounded-full bg-[#F4F4F5] p-1 border border-[#e7e5e4] cursor-pointer transition-colors"
                      >
                        <span
                          className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${qrEnabled
                            ? 'translate-x-0 bg-[#269B62]'
                            : 'translate-x-full bg-stone-600'
                            }`}
                        />
                        <span className={`relative z-10 text-center text-xs font-bold transition-colors ${qrEnabled ? 'text-white' : 'text-[#57534e]'}`}>
                          Enforced
                        </span>
                        <span className={`relative z-10 text-center text-xs font-bold transition-colors ${!qrEnabled ? 'text-white' : 'text-[#57534e]'}`}>
                          Disabled (Never)
                        </span>
                      </button>
                    </div>

                    {qrEnabled && (
                      <>
                        <div className="space-y-2">
                          <span className="block text-xs font-semibold text-[#1c1917]">
                            Expiration Mode
                          </span>
                          <button
                            type="button"
                            onClick={() => setQrMode(qrMode === 'daily_cutoff' ? 'duration_hours' : 'daily_cutoff')}
                            className="relative grid grid-cols-2 items-center w-full h-11 rounded-full bg-[#F4F4F5] p-1 border border-[#e7e5e4] cursor-pointer transition-colors"
                          >
                            <span
                              className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${qrMode === 'daily_cutoff'
                                ? 'translate-x-0 bg-[#FF5200]'
                                : 'translate-x-full bg-[#FF5200]'
                                }`}
                            />
                            <span className={`relative z-10 text-center text-xs font-bold transition-colors ${qrMode === 'daily_cutoff' ? 'text-white' : 'text-[#57534e]'}`}>
                              Daily Cutoff Time
                            </span>
                            <span className={`relative z-10 text-center text-xs font-bold transition-colors ${qrMode === 'duration_hours' ? 'text-white' : 'text-[#57534e]'}`}>
                              Fixed Duration
                            </span>
                          </button>
                        </div>

                        {qrMode === 'daily_cutoff' ? (
                          <div className="space-y-2.5">
                            <label className="block text-xs font-semibold text-[#1c1917]" htmlFor="qrCutoffTime">
                              Daily Cutoff Time (IST — Asia/Kolkata)
                            </label>
                            <input
                              id="qrCutoffTime"
                              type="time"
                              required
                              value={qrCutoffTime}
                              onChange={(e) => setQrCutoffTime(e.target.value)}
                              className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                { label: '7:00 PM', val: '19:00' },
                                { label: '8:00 PM', val: '20:00' },
                                { label: '9:00 PM', val: '21:00' },
                                { label: '10:00 PM', val: '22:00' },
                                { label: '11:59 PM', val: '23:59' },
                              ].map((preset) => (
                                <button
                                  key={preset.val}
                                  type="button"
                                  onClick={() => setQrCutoffTime(preset.val)}
                                  className={`rounded-full px-3 py-1 text-[11px] font-bold border transition ${qrCutoffTime === preset.val
                                    ? 'bg-[#fff1ea] border-[#FF5200] text-[#FF5200]'
                                    : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e] hover:border-gray-300'
                                    }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <label className="block text-xs font-semibold text-[#1c1917]" htmlFor="qrDurationHours">
                              Validity Duration After Order (Hours)
                            </label>
                            <input
                              id="qrDurationHours"
                              type="number"
                              min={1}
                              max={168}
                              required
                              value={qrDurationHours}
                              onChange={(e) => setQrDurationHours(Math.min(168, Math.max(1, parseInt(e.target.value || '1', 10))))}
                              className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              {[1, 2, 4, 6, 12, 24].map((hrs) => (
                                <button
                                  key={hrs}
                                  type="button"
                                  onClick={() => setQrDurationHours(hrs)}
                                  className={`rounded-full px-3 py-1 text-[11px] font-bold border transition ${qrDurationHours === hrs
                                    ? 'bg-[#fff1ea] border-[#FF5200] text-[#FF5200]'
                                    : 'bg-[#fafaf9] border-[#e7e5e4] text-[#57534e] hover:border-gray-300'
                                    }`}
                                >
                                  {hrs} hr{hrs > 1 ? 's' : ''}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    <div className="pt-3 border-t border-[#e7e5e4]">
                      <button
                        type="submit"
                        disabled={savingQrConfig}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] py-2.5 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50 transition active:scale-95"
                      >
                        {savingQrConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        <span>{savingQrConfig ? 'Saving Configuration...' : 'Save QR Expiry Settings'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-xs space-y-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">Active Policy</h3>
                    <div className="rounded-2xl bg-[#fafaf9] border border-[#e7e5e4] p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-2.5">
                        <span className="text-[#57534e]">Status:</span>
                        <span className={`font-bold ${qrEnabled ? 'text-[#269B62]' : 'text-stone-500'}`}>
                          {qrEnabled ? 'Enforced' : 'Disabled'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-2.5">
                        <span className="text-[#57534e]">Mode:</span>
                        <span className="font-bold text-[#1c1917]">
                          {qrEnabled ? (qrMode === 'daily_cutoff' ? 'Daily Cutoff' : 'Fixed Hours') : 'None'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#57534e]">Rule (IST):</span>
                        <span className="font-mono font-bold text-[#FF5200]">
                          {!qrEnabled
                            ? 'No expiration'
                            : qrMode === 'daily_cutoff'
                              ? `Daily at ${qrCutoffTime}`
                              : `${qrDurationHours}h after order`}
                        </span>
                      </div>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {activeTab === 'download_config' && (
              <div className="space-y-6">
                <form onSubmit={handleSaveDownloadConfig} className="grid gap-6 lg:grid-cols-2 items-start">
                  <div className="space-y-5">
                    <div className="rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-xs space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7e5e4] pb-4">
                        <h2 className="text-sm font-bold text-[#1c1917]">Latest Release</h2>

                        <div className="flex items-center gap-2">
                          {(latestApkUrl.trim() ||
                            latestNotes.trim() ||
                            latestSize.trim() ||
                            previousReleases.length > 0 ||
                            (latestVersion.trim() && latestVersion.trim() !== '1.0.0')) && (
                              <button
                                type="button"
                                onClick={() => setShowRemoveLatestModal(true)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-2 text-xs font-bold text-[#D94A43] transition active:scale-95"
                                title="Remove current release"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Remove</span>
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={openNewReleaseModal}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition active:scale-95"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>New Release</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="latestVersionInput">
                            Version
                          </label>
                          <input
                            id="latestVersionInput"
                            type="text"
                            required
                            value={latestVersion}
                            onChange={(e) => setLatestVersion(e.target.value)}
                            placeholder="1.0.0"
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 font-mono text-xs font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="latestSizeInput">
                            APK File Size
                          </label>
                          <input
                            id="latestSizeInput"
                            type="text"
                            value={latestSize}
                            onChange={(e) => setLatestSize(e.target.value)}
                            placeholder="e.g. 24 MB"
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                          />
                        </div>
                      </div>

                      <div>
                        <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">
                          Channel
                        </span>
                        <ReleaseChannelToggle value={latestChannel} onChange={setLatestChannel} />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="latestApkUrlInput">
                          Download URL
                        </label>
                        <input
                          id="latestApkUrlInput"
                          type="url"
                          value={latestApkUrl}
                          onChange={(e) => setLatestApkUrl(e.target.value)}
                          placeholder="https://.../cafeteria-cev.apk"
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="latestNotesInput">
                          Release Notes
                        </label>
                        <input
                          id="latestNotesInput"
                          type="text"
                          value={latestNotes}
                          onChange={(e) => setLatestNotes(e.target.value)}
                          placeholder="Short summary of this build"
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                        />
                      </div>

                      <label className="flex items-center gap-3 rounded-2xl border border-[#e7e5e4] bg-[#fafaf9] p-3.5 cursor-pointer hover:border-[#FF5200]/40 transition">
                        <input
                          type="checkbox"
                          checked={notifyUpdate}
                          onChange={(e) => setNotifyUpdate(e.target.checked)}
                          className="h-4 w-4 rounded border-gray-300 accent-[#FF5200]"
                        />
                        <span className="text-xs font-bold text-[#1c1917]">
                          Prompt older mobile app users to update
                        </span>
                      </label>
                    </div>

                    <div className="rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-xs space-y-4">
                      <div className="border-b border-[#e7e5e4] pb-3">
                        <h3 className="text-sm font-bold text-[#1c1917]">Store Links</h3>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="googlePlayUrlInput">
                          Google Play Store URL
                        </label>
                        <input
                          id="googlePlayUrlInput"
                          type="url"
                          value={googlePlayUrl}
                          onChange={(e) => setGooglePlayUrl(e.target.value)}
                          placeholder="Leave blank if unavailable"
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="appStoreUrlInput">
                          Apple App Store URL
                        </label>
                        <input
                          id="appStoreUrlInput"
                          type="url"
                          value={appStoreUrl}
                          onChange={(e) => setAppStoreUrl(e.target.value)}
                          placeholder="Leave blank if unavailable"
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                        />
                      </div>

                      <div className="pt-2 border-t border-[#e7e5e4]">
                        <button
                          type="submit"
                          disabled={savingDownloadConfig}
                          className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] py-2.5 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50 transition active:scale-95"
                        >
                          {savingDownloadConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                          <span>{savingDownloadConfig ? 'Saving...' : 'Save Download Configuration'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div className="rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-xs space-y-4">
                      <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                        <h3 className="text-sm font-bold text-[#1c1917]">Older Versions</h3>
                        <button
                          type="button"
                          onClick={handleAddPreviousRelease}
                          className="inline-flex items-center gap-1 rounded-full border border-[#e7e5e4] bg-[#fafaf9] hover:bg-[#fff1ea] px-3 py-1.5 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] transition"
                        >
                          <Plus className="h-3.5 w-3.5 text-[#FF5200]" />
                          <span>Add Version</span>
                        </button>
                      </div>

                      {previousReleases.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-5 text-center text-xs text-[#78716c]">
                          No older releases added.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {(showTooOldAdminBuilds ? previousReleases : previousReleases.slice(0, 3)).map((rel, idx) => {
                            const isExpanded = expandedOldReleaseId === rel.id;
                            const channelMeta = getChannelMeta(rel.channel);
                            return (
                              <div
                                key={rel.id}
                                className={`rounded-2xl border transition-colors ${isExpanded
                                  ? 'border-[#FF5200]/50 bg-[#fafaf9]'
                                  : 'border-[#e7e5e4] bg-[#fafaf9] hover:border-gray-300'
                                  }`}
                              >
                                <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedOldReleaseId(isExpanded ? null : rel.id)}
                                    className="flex-1 flex items-center justify-between gap-2 text-left min-w-0"
                                  >
                                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                                      <span className="font-mono text-xs font-bold text-[#1c1917]">
                                        {rel.version.trim() ? `v${rel.version.trim()}` : 'Untitled Version'}
                                      </span>
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${channelMeta.badgeClass}`}
                                      >
                                        {channelMeta.label}
                                      </span>
                                      {rel.file_size.trim() && (
                                        <span className="font-mono text-[10px] text-[#78716c]">
                                          {rel.file_size.trim()}
                                        </span>
                                      )}
                                      {idx >= 3 && (
                                        <span className="rounded-full bg-gray-100 border border-[#e7e5e4] px-2 py-0.5 text-[9px] font-semibold text-[#78716c]">
                                          Archived
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#57534e] flex-shrink-0">
                                      <Pencil className="h-3 w-3 text-[#FF5200]" />
                                      <span>{isExpanded ? 'Editing' : 'Edit'}</span>
                                      <ChevronDown
                                        className={`h-3.5 w-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180 text-[#FF5200]' : ''
                                          }`}
                                      />
                                    </div>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleRemovePreviousRelease(rel.id)}
                                    className="p-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 text-[#D94A43] transition flex-shrink-0"
                                    title="Remove version"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                {isExpanded && (
                                  <div className="border-t border-[#e7e5e4] px-3.5 pb-3.5 pt-3 space-y-3">
                                    <div>
                                      <label className="block text-[11px] font-semibold text-[#57534e] mb-1">
                                        Version Tag
                                      </label>
                                      <input
                                        type="text"
                                        value={rel.version}
                                        onChange={(e) => handleUpdatePreviousRelease(rel.id, 'version', e.target.value)}
                                        placeholder="e.g. 0.9.5"
                                        className="w-full rounded-lg border border-[#e7e5e4] bg-white px-3 py-1.5 font-mono text-xs font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                                      />
                                    </div>

                                    <div>
                                      <span className="block text-[11px] font-semibold text-[#57534e] mb-1">
                                        Channel
                                      </span>
                                      <ReleaseChannelToggle
                                        compact
                                        value={rel.channel}
                                        onChange={(next) => handleUpdatePreviousRelease(rel.id, 'channel', next)}
                                      />
                                    </div>

                                    <div>
                                      <label className="block text-[11px] font-semibold text-[#57534e] mb-1">
                                        Download URL
                                      </label>
                                      <input
                                        type="url"
                                        value={rel.apk_url}
                                        onChange={(e) => handleUpdatePreviousRelease(rel.id, 'apk_url', e.target.value)}
                                        placeholder="https://.../cafeteria-v0.9.5.apk"
                                        className="w-full rounded-lg border border-[#e7e5e4] bg-white px-3 py-1.5 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                                      />
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5">
                                      <div>
                                        <label className="block text-[11px] font-semibold text-[#57534e] mb-1">
                                          File Size
                                        </label>
                                        <input
                                          type="text"
                                          value={rel.file_size}
                                          onChange={(e) => handleUpdatePreviousRelease(rel.id, 'file_size', e.target.value)}
                                          placeholder="e.g. 22 MB"
                                          className="w-full rounded-lg border border-[#e7e5e4] bg-white px-3 py-1.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[11px] font-semibold text-[#57534e] mb-1">
                                          Short Note
                                        </label>
                                        <input
                                          type="text"
                                          value={rel.notes}
                                          onChange={(e) => handleUpdatePreviousRelease(rel.id, 'notes', e.target.value)}
                                          placeholder="Short note"
                                          className="w-full rounded-lg border border-[#e7e5e4] bg-white px-3 py-1.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                                        />
                                      </div>
                                    </div>

                                    <div className="flex justify-end">
                                      <button
                                        type="button"
                                        onClick={() => setExpandedOldReleaseId(null)}
                                        className="inline-flex items-center gap-1 rounded-full border border-[#e7e5e4] bg-white px-3 py-1 text-[11px] font-bold text-[#57534e] hover:text-[#1c1917] transition"
                                      >
                                        <Check className="h-3 w-3 text-[#269B62]" />
                                        <span>Done</span>
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {previousReleases.length > 3 && !showTooOldAdminBuilds && (
                            <button
                              type="button"
                              onClick={handleLoadTooOldAdminBuilds}
                              disabled={loadingTooOldAdminBuilds}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-dashed border-[#e7e5e4] bg-[#fafaf9] hover:bg-[#fff1ea] hover:border-[#FF5200]/40 px-4 py-2.5 text-xs font-bold text-[#57534e] hover:text-[#FF5200] transition disabled:opacity-70"
                            >
                              <Loader2
                                className={`h-3.5 w-3.5 text-[#FF5200] ${loadingTooOldAdminBuilds ? 'animate-spin' : ''
                                  }`}
                              />
                              <span>
                                {loadingTooOldAdminBuilds
                                  ? 'Loading...'
                                  : `Show all older versions (${previousReleases.length - 3} more)`}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-xs space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">Live Summary</h3>
                        <a
                          href="https://cafeteria.cev.ac.in/download/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FF5200] hover:underline"
                        >
                          <span>Open Download Page</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      <div className="rounded-2xl bg-[#fafaf9] border border-[#e7e5e4] p-4 space-y-3 text-xs">
                        <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-2.5">
                          <span className="text-[#57534e]">Latest APK:</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-[#1c1917]">v{latestVersion || '1.0.0'}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${getChannelMeta(latestChannel).badgeClass}`}
                            >
                              {getChannelMeta(latestChannel).label}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-2.5">
                          <span className="text-[#57534e]">Direct APK Link:</span>
                          <span className={`font-bold ${latestApkUrl.trim() ? 'text-[#269B62]' : 'text-[#D94A43]'}`}>
                            {latestApkUrl.trim() ? 'Active' : 'Not Set'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-2.5">
                          <span className="text-[#57534e]">Older Builds:</span>
                          <span className="font-mono font-bold text-[#1c1917]">
                            {previousReleases.filter((r) => r.apk_url.trim()).length}
                          </span>
                        </div>

                        <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-2.5">
                          <span className="text-[#57534e]">Google Play:</span>
                          <span className={`font-bold ${googlePlayUrl.trim() ? 'text-[#269B62]' : 'text-[#78716c]'}`}>
                            {googlePlayUrl.trim() ? 'Active' : 'Unavailable'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="text-[#57534e]">App Store:</span>
                          <span className={`font-bold ${appStoreUrl.trim() ? 'text-[#269B62]' : 'text-[#78716c]'}`}>
                            {appStoreUrl.trim() ? 'Active' : 'Unavailable'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {activeTab === 'ota_updates' && (
              <DeveloperOtaTab accessToken={session?.access_token} />
            )}

            {activeTab === 'print_datasheet' && (
              <DeveloperPrintDatasheetTab accessToken={session?.access_token} />
            )}

            {activeTab === 'notifications' && (
              <DeveloperNotificationsTab accessToken={session?.access_token} />
            )}

            {showNewReleaseModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
                <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-[#e7e5e4] space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                      <Download className="h-4 w-4 text-[#FF5200]" />
                      <span>Publish New APK Release</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowNewReleaseModal(false)}
                      className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {(latestVersion.trim() || latestApkUrl.trim()) && (
                    <div className="rounded-xl bg-[#fff1ea] border border-[#FF5200]/30 p-3 text-[11px] text-[#1c1917]">
                      Current <span className="font-mono font-bold">v{latestVersion || '1.0.0'}</span> will automatically move into{' '}
                      <span className="font-bold">Older APK Versions</span> (editable).
                    </div>
                  )}

                  <form onSubmit={handlePublishNewRelease} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1">Version Tag</label>
                        <input
                          type="text"
                          required
                          value={newRelVersion}
                          onChange={(e) => setNewRelVersion(e.target.value)}
                          placeholder="1.1.0"
                          className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 font-mono text-xs font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1">File Size (Optional)</label>
                        <input
                          type="text"
                          value={newRelSize}
                          onChange={(e) => setNewRelSize(e.target.value)}
                          placeholder="24 MB"
                          className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">Release Stability</span>
                      <ReleaseChannelToggle value={newRelChannel} onChange={setNewRelChannel} />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Direct .APK Download URL</label>
                      <input
                        type="url"
                        required
                        value={newRelApkUrl}
                        onChange={(e) => setNewRelApkUrl(e.target.value)}
                        placeholder="https://github.com/.../releases/download/v1.1.0/cafeteria.apk"
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Release Note (Optional)</label>
                      <input
                        type="text"
                        value={newRelNotes}
                        onChange={(e) => setNewRelNotes(e.target.value)}
                        placeholder="Bug fixes and performance updates"
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                      />
                    </div>

                    <label className="flex items-start gap-2.5 rounded-xl border border-[#e7e5e4] bg-[#fafaf9] p-3 cursor-pointer hover:border-[#FF5200]/40 transition">
                      <input
                        type="checkbox"
                        checked={newRelNotifyUpdate}
                        onChange={(e) => setNewRelNotifyUpdate(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[#FF5200] focus:ring-[#FF5200]"
                      />
                      <div>
                        <span className="block text-xs font-bold text-[#1c1917]">
                          Notify Update to Mobile App Users
                        </span>
                        <span className="block text-[11px] text-[#57534e] mt-0.5">
                          Prompts older APK versions to update directly in-app until they reach this version.
                        </span>
                      </div>
                    </label>

                    <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#e7e5e4]">
                      <button
                        type="button"
                        onClick={() => setShowNewReleaseModal(false)}
                        className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-stone-50 transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingDownloadConfig}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition"
                      >
                        {savingDownloadConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        <span>Publish New Release</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {showRemoveLatestModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
                <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-[#e7e5e4] space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                      <Trash2 className="h-4 w-4 text-[#D94A43]" />
                      <span>Remove Current Release</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowRemoveLatestModal(false)}
                      className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {previousReleases.length > 0 ? (
                    <div className="rounded-xl bg-[#fff1ea] border border-[#FF5200]/30 p-3.5 text-xs text-[#1c1917] space-y-1.5">
                      <p>
                        Removing current <span className="font-mono font-bold">v{latestVersion || '1.0.0'}</span> will immediately promote{' '}
                        <span className="font-mono font-bold text-[#FF5200]">
                          v{previousReleases[0]?.version || '1.0.0'}
                        </span>{' '}
                        to the <span className="font-bold">Latest Android APK Release</span>.
                      </p>
                      {previousReleases[0]?.notes && (
                        <p className="text-[11px] text-[#57534e]">{previousReleases[0].notes}</p>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-[#D94A43]">
                      Removing current <span className="font-mono font-bold">v{latestVersion || '1.0.0'}</span> will clear the direct APK link until you publish another build.
                    </div>
                  )}

                  <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#e7e5e4]">
                    <button
                      type="button"
                      onClick={() => setShowRemoveLatestModal(false)}
                      className="rounded-xl border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-gray-50 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingDownloadConfig}
                      onClick={handleRemoveCurrentRelease}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#D94A43] hover:bg-red-700 px-5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition"
                    >
                      {savingDownloadConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      <span>{previousReleases.length > 0 ? 'Remove & Promote Previous' : 'Remove Current Release'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showCreateUserModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
                <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-[#e7e5e4] space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                      <Plus className="h-4 w-4 text-[#FF5200]" />
                      <span>Create New User Account</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowCreateUserModal(false)}
                      className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form onSubmit={handleCreateUser} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Full Name</label>
                      <input
                        type="text"
                        value={createName}
                        onChange={(e) => setCreateName(e.target.value)}
                        placeholder="John Doe"
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Email Address</label>
                      <input
                        type="email"
                        required
                        value={createEmail}
                        onChange={(e) => setCreateEmail(e.target.value)}
                        placeholder="student@cev.ac.in"
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Temporary Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={createPassword}
                        onChange={(e) => setCreatePassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Campus Classification</label>
                      <select
                        value={createAccountType}
                        onChange={(e) => setCreateAccountType(e.target.value as any)}
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                      >
                        <option value="student">Student (Standard Meal Ordering)</option>
                        <option value="staff_t">Teacher (Post-Pay Active)</option>
                      </select>
                    </div>

                    <div className="pt-4 flex items-center justify-end gap-2 border-t border-[#e7e5e4]">
                      <button
                        type="button"
                        onClick={() => setShowCreateUserModal(false)}
                        className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-stone-50 transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={creatingUser}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition"
                      >
                        {creatingUser ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        <span>Create Account</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {editingUser && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
                <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-[#e7e5e4] space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                      <Pencil className="h-4 w-4 text-[#FF5200]" />
                      <span>Edit User Details & Password</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form onSubmit={handleSaveEditUser} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Full Name</label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Email Address</label>
                      <input
                        type="email"
                        required
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Reset Password</label>
                      <input
                        type="password"
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        placeholder="Leave blank to retain current password"
                        minLength={6}
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1">Classification</label>
                        <select
                          value={editAccountType}
                          onChange={(e) => setEditAccountType(e.target.value as any)}
                          className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs text-[#1c1917] focus:border-[#FF5200]"
                        >
                          <option value="student">Student</option>
                          <option value="staff_t">Teacher</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1">Role Authority</label>
                        <select
                          value={editRole}
                          onChange={(e) => setEditRole(e.target.value)}
                          className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3 py-2 text-xs text-[#1c1917] focus:border-[#FF5200]"
                        >
                          <option value="customer">Customer</option>
                          <option value="staff">Staff</option>
                          <option value="recharge">Recharge</option>
                          <option value="printer">Printer</option>
                          <option value="admin">Admin</option>
                          <option value="developer">Developer</option>
                        </select>
                      </div>
                    </div>

                    <div className="pt-4 flex items-center justify-end gap-2 border-t border-[#e7e5e4]">
                      <button
                        type="button"
                        onClick={() => setEditingUser(null)}
                        className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-stone-50 transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition"
                      >
                        {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {showCreateAdminModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
                <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-[#e7e5e4] space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                      <Plus className="h-4 w-4 text-[#FF5200]" />
                      <span>Provision New Administrator</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowCreateAdminModal(false)}
                      className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form onSubmit={handleCreateAdmin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Full Name</label>
                      <input
                        type="text"
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="Admin Name"
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Admin Email</label>
                      <input
                        type="email"
                        required
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="admin@cev.ac.in"
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Temporary Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newAdminPassword}
                        onChange={(e) => setNewAdminPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Role Authority Tier</label>
                      <select
                        value={newAdminRole}
                        onChange={(e) => setNewAdminRole(e.target.value as any)}
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200]"
                      >
                        <option value="admin">Admin (Operations & Menu)</option>
                        <option value="staff">Staff (Kitchen Dispatch & Inventory)</option>
                        <option value="recharge">Recharge (Wallet Top-up Operator)</option>
                        <option value="printer">Printer (Hardware Bill & QR Kiosk)</option>
                        <option value="developer">Developer (Full Control & Debug)</option>
                      </select>
                    </div>

                    <div className="pt-4 flex items-center justify-end gap-2 border-t border-[#e7e5e4]">
                      <button
                        type="button"
                        onClick={() => setShowCreateAdminModal(false)}
                        className="rounded-xl border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={creatingAdmin}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-bold text-white disabled:opacity-50 transition"
                      >
                        {creatingAdmin ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        <span>Create Admin</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {showAssignAdminModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
                <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl border border-[#e7e5e4] space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-[#FF5200]" />
                      <span>Promote Existing User to Admin</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAssignAdminModal(false)}
                      className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form onSubmit={handleAssignAdmin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Select Candidate User</label>
                      <select
                        required
                        value={assignCandidateId}
                        onChange={(e) => setAssignCandidateId(e.target.value)}
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200]"
                      >
                        <option value="">Select a user...</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.display_name || 'Unnamed'} ({u.email}) - {u.app_role.toUpperCase()}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1">Target Authority Tier</label>
                      <select
                        value={assignRole}
                        onChange={(e) => setAssignRole(e.target.value as any)}
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200]"
                      >
                        <option value="admin">Admin (Operations & Menu)</option>
                        <option value="staff">Staff (Kitchen Dispatch & Inventory)</option>
                        <option value="recharge">Recharge (Wallet Top-up Operator)</option>
                        <option value="printer">Printer (Hardware Bill & QR Kiosk)</option>
                        <option value="developer">Developer (Full Control & Debug)</option>
                      </select>
                    </div>

                    <div className="pt-4 flex items-center justify-end gap-2 border-t border-[#e7e5e4]">
                      <button
                        type="button"
                        onClick={() => setShowAssignAdminModal(false)}
                        className="rounded-xl border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={assigningAdmin || !assignCandidateId}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-bold text-white disabled:opacity-50 transition"
                      >
                        {assigningAdmin ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        <span>Assign Authority</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {inspectingPayment && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
                <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-xl border border-[#e7e5e4] space-y-4">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-[#FF5200]" />
                      <span>Razorpay Payload Inspection ({inspectingPayment.id})</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setInspectingPayment(null)}
                      className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <pre className="p-4 rounded-2xl bg-[#161822] text-[#269B62] font-mono text-[11px] overflow-x-auto max-h-96">
                    {JSON.stringify(inspectingPayment, null, 2)}
                  </pre>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setInspectingPayment(null)}
                      className="rounded-full bg-[#1c1917] px-4 py-2 text-xs font-bold text-white hover:bg-black transition"
                    >
                      Close Inspector
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showCustomEmailModal && (
              <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
                <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-3xl bg-white shadow-2xl border border-[#e7e5e4] overflow-hidden admin-modal-enter">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] px-6 py-4 bg-[#fafaf9]">
                    <div>
                      <h3 className="text-sm font-black text-[#1c1917]">Compose Custom Email</h3>
                      {customMailDraftStatus && (
                        <p className="text-[11px] font-medium text-[#269B62] mt-0.5">
                          {customMailDraftStatus}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCustomEmailModal(false)}
                      className="rounded-full p-1.5 text-[#57534e] hover:bg-stone-200/70 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <form onSubmit={handleSendCustomEmail} className="flex-1 overflow-y-auto p-6 space-y-4">
                    {customMailFeedback && (
                      <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-[#D94A43]">
                        {customMailFeedback}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-[#1c1917] mb-1">
                        To (comma-separated for multiple)
                      </label>
                      <input
                        type="text"
                        required
                        value={customMailTo}
                        onChange={(e) => setCustomMailTo(e.target.value)}
                        placeholder="user@cev.ac.in, admin@cev.ac.in"
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#1c1917] mb-1">
                        Subject
                      </label>
                      <input
                        type="text"
                        required
                        value={customMailSubject}
                        onChange={(e) => setCustomMailSubject(e.target.value)}
                        placeholder="Cafeteria CEV Update"
                        className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-[#1c1917]">
                        Message
                      </label>
                      <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#57534e] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={customMailIsHtml}
                          onChange={(e) => setCustomMailIsHtml(e.target.checked)}
                          className="h-3.5 w-3.5 accent-[#FF5200]"
                        />
                        <span>Send as HTML</span>
                      </label>
                    </div>

                    <textarea
                      required
                      rows={8}
                      value={customMailBody}
                      onChange={(e) => setCustomMailBody(e.target.value)}
                      placeholder={customMailIsHtml ? '<p>Hello...</p>' : 'Write your message here...'}
                      className="w-full rounded-2xl border border-[#e7e5e4] bg-[#fafaf9] focus:bg-white px-4 py-3 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 font-sans leading-relaxed"
                    />

                    <div className="pt-3 border-t border-[#e7e5e4] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSaveCustomDraftNow}
                          className="rounded-full border border-[#e7e5e4] bg-[#fafaf9] hover:bg-stone-100 px-3.5 py-2 text-xs font-bold text-[#1c1917] transition"
                        >
                          Save Draft
                        </button>
                        <button
                          type="button"
                          onClick={handleClearCustomDraft}
                          className="rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-3.5 py-2 text-xs font-bold text-[#D94A43] transition"
                        >
                          Clear
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowCustomEmailModal(false)}
                          className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:text-[#1c1917] transition"
                        >
                          Close
                        </button>
                        <button
                          type="submit"
                          disabled={sendingCustomEmail}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-black text-white shadow-sm disabled:opacity-50 transition"
                        >
                          {sendingCustomEmail ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          <span>{sendingCustomEmail ? 'Sending...' : 'Send Email'}</span>
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </main>
        <Footer />
      </div>
    </div>
  );
}
