'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Upload,
  RotateCcw,
  Check,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Power,
  RefreshCw,
  Trash2,
} from 'lucide-react';

interface OtaBundleEntry {
  id: string;
  ota_version: string;
  bundle_url: string;
  sha256: string;
  size_bytes: number;
  min_native_version: string;
  notes: string;
  published_at: string;
}

interface OtaConfigState {
  enabled: boolean;
  ota_version: string;
  bundle_url: string;
  sha256: string;
  size_bytes: number;
  min_native_version: string;
  apply_mode: 'next_launch' | 'prompt_reload';
  notes: string;
  previous_bundles: OtaBundleEntry[];
  updated_at?: string;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export function DeveloperOtaTab({ accessToken }: { accessToken?: string }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [otaVersion, setOtaVersion] = useState('1.4.3+1');
  const [bundleUrl, setBundleUrl] = useState('');
  const [sha256, setSha256] = useState('');
  const [sizeBytes, setSizeBytes] = useState(0);
  const [minNativeVersion, setMinNativeVersion] = useState('1.4.3');
  const [applyMode, setApplyMode] = useState<'next_launch' | 'prompt_reload'>('next_launch');
  const [notes, setNotes] = useState('');
  const [previousBundles, setPreviousBundles] = useState<OtaBundleEntry[]>([]);
  const [activeRemoteVersion, setActiveRemoteVersion] = useState<string | null>(null);
  const [activeRemoteUrl, setActiveRemoteUrl] = useState('');
  const [activeRemoteSha, setActiveRemoteSha] = useState('');
  const [activeRemoteSize, setActiveRemoteSize] = useState(0);
  const [activeRemoteMinNative, setActiveRemoteMinNative] = useState('1.4.3');
  const [activeRemoteNotes, setActiveRemoteNotes] = useState('');
  const [activeRemoteUpdatedAt, setActiveRemoteUpdatedAt] = useState('');
  const [testingManifest, setTestingManifest] = useState(false);
  const [manifestTestResult, setManifestTestResult] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    if (!accessToken || !API_BASE_URL) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/ota-config?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to load OTA configuration');
      }
      const d = json.data as OtaConfigState;
      setEnabled(Boolean(d.enabled));
      setOtaVersion(d.ota_version || '1.4.3+1');
      setBundleUrl(d.bundle_url || '');
      setSha256(d.sha256 || '');
      setSizeBytes(Number(d.size_bytes || 0));
      setMinNativeVersion(d.min_native_version || '1.4.3');
      setApplyMode(d.apply_mode === 'prompt_reload' ? 'prompt_reload' : 'next_launch');
      setNotes(d.notes || '');
      setPreviousBundles(Array.isArray(d.previous_bundles) ? d.previous_bundles : []);

      setActiveRemoteVersion(d.ota_version || null);
      setActiveRemoteUrl(d.bundle_url || '');
      setActiveRemoteSha(d.sha256 || '');
      setActiveRemoteSize(Number(d.size_bytes || 0));
      setActiveRemoteMinNative(d.min_native_version || '1.4.3');
      setActiveRemoteNotes(d.notes || '');
      setActiveRemoteUpdatedAt(d.updated_at || '');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to fetch OTA config');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const persistOta = async (payload: OtaConfigState, feedback: string) => {
    if (!accessToken || !API_BASE_URL) return false;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/ota-config`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to save OTA config');
      }
      setSuccessMsg(feedback);
      await loadConfig();
      return true;
    } catch (err: any) {
      setErrorMsg(err?.message || 'OTA configuration save failed');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleUploadZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken || !API_BASE_URL) return;

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const form = new FormData();
      form.append('file', file);
      form.append('ota_version', otaVersion.trim() || '1.4.3+1');

      const res = await fetch(`${API_BASE_URL}/api/v1/admin/system/ota-upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Bundle ZIP upload failed');
      }

      setBundleUrl(json.data.bundle_url || '');
      setSha256(json.data.sha256 || '');
      setSizeBytes(Number(json.data.size_bytes || 0));
      setSuccessMsg(
        `Uploaded ${file.name} (${(Number(json.data.size_bytes || 0) / 1024).toFixed(1)} KB). Click Save & Publish OTA to push live.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to upload ZIP archive');
    } finally {
      setUploading(false);
    }
  };

  const handleSavePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const shouldArchiveOld =
      Boolean(activeRemoteUrl) &&
      Boolean(activeRemoteSha) &&
      (activeRemoteSha !== sha256.trim().toLowerCase() || activeRemoteVersion !== otaVersion.trim());

    const nextPrev: OtaBundleEntry[] = shouldArchiveOld
      ? [
          {
            id: `ota-${Date.now()}`,
            ota_version: activeRemoteVersion || '1.0.0',
            bundle_url: activeRemoteUrl,
            sha256: activeRemoteSha,
            size_bytes: activeRemoteSize,
            min_native_version: activeRemoteMinNative || '1.0.0',
            notes: activeRemoteNotes,
            published_at: activeRemoteUpdatedAt || new Date().toISOString(),
          },
          ...previousBundles,
        ].slice(0, 15)
      : previousBundles;

    await persistOta(
      {
        enabled,
        ota_version: otaVersion.trim() || '1.4.3+1',
        bundle_url: bundleUrl.trim(),
        sha256: sha256.trim().toLowerCase(),
        size_bytes: sizeBytes,
        min_native_version: minNativeVersion.trim() || '1.4.3',
        apply_mode: applyMode,
        notes: notes.trim(),
        previous_bundles: nextPrev,
      },
      enabled
        ? `OTA bundle v${otaVersion.trim()} published to Tauri Android clients.`
        : 'OTA delivery saved (currently paused).'
    );
  };

  const handleToggleDisable = async () => {
    await persistOta(
      {
        enabled: false,
        ota_version: otaVersion.trim() || '1.4.3+1',
        bundle_url: bundleUrl.trim(),
        sha256: sha256.trim().toLowerCase(),
        size_bytes: sizeBytes,
        min_native_version: minNativeVersion.trim() || '1.4.3',
        apply_mode: applyMode,
        notes: notes.trim(),
        previous_bundles: previousBundles,
      },
      'OTA delivery disabled. App clients will keep their current verified bundle or APK fallback.'
    );
  };

  const handleRollback = async (entry: OtaBundleEntry) => {
    const remainingPrev = previousBundles.filter((b) => b.id !== entry.id);
    await persistOta(
      {
        enabled: true,
        ota_version: entry.ota_version,
        bundle_url: entry.bundle_url,
        sha256: entry.sha256,
        size_bytes: entry.size_bytes,
        min_native_version: entry.min_native_version,
        apply_mode: applyMode,
        notes: entry.notes || `Rolled back to v${entry.ota_version}`,
        previous_bundles: remainingPrev,
      },
      `Rolled back active OTA bundle to v${entry.ota_version}.`
    );
  };

  const handleDeletePreviousBundle = async (entry: OtaBundleEntry) => {
    const remainingPrev = previousBundles.filter((b) => b.id !== entry.id);
    await persistOta(
      {
        enabled,
        ota_version: otaVersion.trim() || '1.4.3+1',
        bundle_url: bundleUrl.trim(),
        sha256: sha256.trim().toLowerCase(),
        size_bytes: sizeBytes,
        min_native_version: minNativeVersion.trim() || '1.4.3',
        apply_mode: applyMode,
        notes: notes.trim(),
        previous_bundles: remainingPrev,
      },
      `Removed OTA bundle v${entry.ota_version} and cleaned up R2 storage.`
    );
  };

  const handleClearPreviousBundles = async () => {
    if (previousBundles.length === 0) return;
    await persistOta(
      {
        enabled,
        ota_version: otaVersion.trim() || '1.4.3+1',
        bundle_url: bundleUrl.trim(),
        sha256: sha256.trim().toLowerCase(),
        size_bytes: sizeBytes,
        min_native_version: minNativeVersion.trim() || '1.4.3',
        apply_mode: applyMode,
        notes: notes.trim(),
        previous_bundles: [],
      },
      'Removed all old OTA bundles from config and R2 storage.'
    );
  };

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[#57534e]">
        <Loader2 className="h-6 w-6 animate-spin text-[#FF5200]" />
        <span>Loading OTA web update configuration...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-[#D94A43] flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-xs font-semibold text-[#269B62] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleSavePublish}
          className="lg:col-span-2 rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7e5e4] pb-4">
            <h2 className="text-base font-black text-[#1c1917]">
              OTA Web Bundle
            </h2>
            <label className="inline-flex items-center gap-2 rounded-full border border-[#e7e5e4] bg-[#fafaf9] px-3.5 py-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#FF5200]"
              />
              <span className="text-xs font-bold text-[#1c1917]">
                {enabled ? 'Active' : 'Paused'}
              </span>
            </label>
          </div>

          <div className="rounded-2xl border border-dashed border-[#FF5200]/40 bg-[#fff1ea]/60 p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold text-[#1c1917]">
              Upload Bundle Archive (.zip)
            </span>
            <label className="inline-flex items-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-2 text-xs font-bold text-white cursor-pointer shadow-xs transition shrink-0">
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              <span>{uploading ? 'Uploading...' : 'Upload .zip'}</span>
              <input
                type="file"
                accept=".zip,application/zip"
                onChange={handleUploadZip}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1c1917] mb-1">
                OTA Version Tag
              </label>
              <input
                type="text"
                value={otaVersion}
                onChange={(e) => setOtaVersion(e.target.value)}
                placeholder="e.g. 1.4.3+2"
                required
                className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1c1917] mb-1">
                Min Compatible APK Version
              </label>
              <input
                type="text"
                value={minNativeVersion}
                onChange={(e) => setMinNativeVersion(e.target.value)}
                placeholder="e.g. 1.4.3"
                required
                className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1c1917] mb-1">
                Apply Behavior on Android
              </label>
              <select
                value={applyMode}
                onChange={(e) => setApplyMode(e.target.value === 'prompt_reload' ? 'prompt_reload' : 'next_launch')}
                className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
              >
                <option value="next_launch">Apply Silently on Next Launch (Recommended)</option>
                <option value="prompt_reload">Show &quot;Tap to Refresh&quot; Pill Immediately</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1c1917] mb-1">
                Release Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Short summary of UI / bug fixes"
                className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1c1917] mb-1">
              Bundle Archive URL
            </label>
            <input
              type="text"
              value={bundleUrl}
              onChange={(e) => setBundleUrl(e.target.value)}
              placeholder="/api/v1/store-status/ota-bundle/ota/customer/..."
              className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1c1917] mb-1">
                SHA-256 Digest (64 hex chars)
              </label>
              <input
                type="text"
                value={sha256}
                onChange={(e) => setSha256(e.target.value)}
                placeholder="Auto-filled on upload"
                className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1c1917] mb-1">
                Size (Bytes)
              </label>
              <input
                type="number"
                value={sizeBytes}
                onChange={(e) => setSizeBytes(Number(e.target.value || 0))}
                className="w-full rounded-xl border border-[#e7e5e4] bg-white px-3.5 py-2 font-mono text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#e7e5e4]">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2.5 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50 transition"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>{saving ? 'Saving...' : 'Save & Publish OTA'}</span>
            </button>

            {enabled && (
              <button
                type="button"
                onClick={handleToggleDisable}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-4 py-2 text-xs font-bold text-[#D94A43] transition"
              >
                <Power className="h-3.5 w-3.5" />
                <span>Pause OTA</span>
              </button>
            )}
          </div>
        </form>

        <div className="space-y-4">
          <div className="rounded-3xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">
              Live Manifest Check
            </h3>
            <button
              type="button"
              disabled={testingManifest || !API_BASE_URL}
              onClick={async () => {
                if (!API_BASE_URL) return;
                setTestingManifest(true);
                setManifestTestResult(null);
                try {
                  const res = await fetch(
                    `${API_BASE_URL}/api/v1/store-status/ota-manifest?native_version=${encodeURIComponent(minNativeVersion || '1.4.3')}&t=${Date.now()}`,
                    { cache: 'no-store' }
                  );
                  const json = await res.json();
                  const d = json?.data;
                  setManifestTestResult(
                    d?.update_available
                      ? `Live OK: v${d.ota_version} (${d.apply_mode})`
                      : `Manifest OK: update_available=false (enabled=${Boolean(d?.enabled)}, compatible=${Boolean(d?.compatible)})`
                  );
                } catch (err: any) {
                  setManifestTestResult(`Manifest Error: ${err?.message || 'Unreachable'}`);
                } finally {
                  setTestingManifest(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-[#e7e5e4] bg-[#fafaf9] hover:bg-[#fff1ea] hover:border-[#FF5200]/40 px-3 py-2 text-xs font-bold text-[#1c1917] transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingManifest ? 'animate-spin text-[#FF5200]' : 'text-[#FF5200]'}`} />
              <span>{testingManifest ? 'Checking...' : 'Test Live Manifest'}</span>
            </button>
            {manifestTestResult && (
              <div className="rounded-xl border border-[#e7e5e4] bg-[#fafaf9] p-2.5 font-mono text-[10px] text-[#1c1917] break-all">
                {manifestTestResult}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534e]">
                Previous OTA Bundles
              </h3>
              {previousBundles.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearPreviousBundles}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 py-1 text-[10px] font-bold text-[#D94A43] transition disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Clear All</span>
                </button>
              )}
            </div>
            {previousBundles.length === 0 ? (
              <p className="text-xs text-[#78716c]">No previous bundles archived.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {previousBundles.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-[#e7e5e4] bg-[#fafaf9] p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-[#1c1917]">
                        v{entry.ota_version}
                      </div>
                      <div className="text-[10px] text-[#57534e] truncate">
                        Min APK v{entry.min_native_version} · {(entry.size_bytes / 1024).toFixed(0)} KB
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRollback(entry)}
                        disabled={saving}
                        className="inline-flex items-center gap-1 rounded-full border border-[#FF5200]/40 bg-[#fff1ea] hover:bg-[#FF5200] text-[#FF5200] hover:text-white px-3 py-1 text-[11px] font-bold transition disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Rollback</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePreviousBundle(entry)}
                        disabled={saving}
                        title={`Delete v${entry.ota_version} from R2`}
                        aria-label={`Delete v${entry.ota_version} from R2`}
                        className="inline-flex items-center justify-center rounded-full border border-red-200 bg-red-50 hover:bg-red-100 text-[#D94A43] p-1.5 transition disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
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
