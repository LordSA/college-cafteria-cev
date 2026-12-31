'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { supabase } from '../../lib/supabase';
import { Lock, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

export default function AdminResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password || !confirmPassword) {
      setError('Please provide both password fields');
      return;
    }

    if (password.length < 6) {
      setError('Password must contain at least 6 characters');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        throw updateError;
      }

      setSuccess(true);
      setTimeout(() => {
        router.push('/login');
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Failed to update administrator credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Header />
      <main className="flex-1 flex items-center justify-center py-16 px-4 sm:px-6 lg:px-8 bg-[#fafaf9] text-[#1c1917] min-h-screen">
        <div className="w-full max-w-md space-y-6 bg-white p-8 rounded-3xl border border-[#e7e5e4] shadow-sm">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff1ea] border border-[#FF5200]/30 text-[#FF5200] shadow-xs">
              <Lock className="h-6 w-6" />
            </div>
            <span className="text-[10px] font-black uppercase tracking-widest text-[#FF5200] block mt-4">
              Cafeteria.cev â€¢ Password Update
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-[#1c1917]">Update Admin Password</h1>
            <p className="mt-1 text-xs text-[#57534e]">
              Set new access credentials for canteen administration
            </p>
          </div>

          {success && (
            <div className="flex items-center gap-2 rounded-2xl bg-green-50 border border-green-200 p-3.5 text-xs text-[#269B62]">
              <CheckCircle2 className="h-4 w-4 text-[#269B62] flex-shrink-0" />
              <span>Password successfully updated! Redirecting to login...</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-[#D94A43]">
              <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43] mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="password">
                New Password (min. 6 characters)
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
                className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-4 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="confirmPassword">
                Confirm New Password
              </label>
              <input
                id="confirmPassword"
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
                className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-4 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={loading || success}
              className="w-full min-h-[44px] mt-2 flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-3 text-xs font-black text-white shadow-md disabled:opacity-50 transition active:scale-95"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Updating Password...</span>
                </>
              ) : (
                'Save New Password'
              )}
            </button>
          </form>

          <div className="text-center pt-2 border-t border-[#e7e5e4]">
            <Link
              href="/login"
              className="text-xs font-bold text-[#57534e] hover:text-[#FF5200] transition"
            >
              Return to Administrator Login
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
