'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { loginWithGoogle, setupTauriDeepLinkListener } from '@/lib/tauriAuth';

export type AccountType = 'student' | 'staff_t';
export type StaffApprovalStatus = 'not_requested' | 'pending' | 'approved' | 'rejected';
export type AppRole = 'developer' | 'admin' | 'recharge' | 'staff' | 'printer' | 'customer';

export interface UserProfile {
  id: string;
  display_name: string | null;
  phone?: string | null;
  avatar_key: string | null;
  avatar_url?: string | null;
  account_type: AccountType;
  requested_account_type: AccountType;
  approved_account_type: AccountType;
  staff_approval_status: StaffApprovalStatus;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  app_role: AppRole;
  created_at: string;
  updated_at: string;
}

interface SignUpParams {
  email: string;
  password: string;
  displayName: string;
  accountType?: AccountType;
}

interface SignInParams {
  email: string;
  password: string;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  session: Session | null;
  loading: boolean;
  error: string | null;
  signUp: (params: SignUpParams) => Promise<{ success: boolean; error?: string }>;
  signIn: (params: SignInParams) => Promise<{ success: boolean; error?: string }>;
  signInWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<{ success: boolean; error?: string }>;
  updateProfileInfo: (params: { displayName: string; phone?: string }) => Promise<{ success: boolean; error?: string }>;
  updateAvatarKey: (avatarKey: string) => Promise<{ success: boolean; error?: string }>;
  refreshProfile: () => Promise<void>;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function TauriAuthListener() {
  useEffect(() => {
    let cleanup: (() => void) | undefined;

    setupTauriDeepLinkListener().then((unlisten) => {
      cleanup = unlisten;
    });

    return () => {
      if (cleanup) cleanup();
    };
  }, []);

  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async (userId: string, userMeta?: Record<string, any>, userEmail?: string, accessToken?: string) => {
    try {
      const normalizeAccountType = (val: any): AccountType => {
        if (val === 'staff' || val === 'staff_t') return 'staff_t';
        return 'student';
      };

      if (accessToken) {
        try {
          const meRes = await fetch(`${API_BASE_URL}/api/v1/auth/me?t=${Date.now()}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: 'no-store',
          });
          if (meRes.ok) {
            const meJson = await meRes.json();
            const srvProfile = meJson?.data?.profile;
            if (srvProfile) {
              setProfile({
                id: srvProfile.id || userId,
                display_name: srvProfile.display_name || userMeta?.display_name || null,
                phone: srvProfile.phone || userMeta?.phone || userMeta?.phone_number || null,
                avatar_key: srvProfile.avatar_key ?? userMeta?.avatar_key ?? null,
                account_type: normalizeAccountType(srvProfile.account_type),
                requested_account_type: normalizeAccountType(srvProfile.account_type),
                approved_account_type: normalizeAccountType(srvProfile.account_type),
                staff_approval_status: srvProfile.account_type === 'staff_t' ? 'approved' : 'not_requested',
                reviewed_by: null,
                reviewed_at: null,
                app_role: srvProfile.app_role || 'customer',
                created_at: srvProfile.created_at || new Date().toISOString(),
                updated_at: srvProfile.updated_at || new Date().toISOString(),
              });
              return;
            }
          }
        } catch { }
      }

      const { data, error: profileErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (profileErr) {
        throw profileErr;
      }

      if (data) {
        setProfile({
          id: data.id,
          display_name: data.display_name,
          phone: data.phone || userMeta?.phone || userMeta?.phone_number || null,
          avatar_key: data.avatar_key ?? userMeta?.avatar_key ?? null,
          account_type: normalizeAccountType(data.account_type),
          requested_account_type: normalizeAccountType(data.account_type),
          approved_account_type: normalizeAccountType(data.account_type),
          staff_approval_status: data.account_type === 'staff_t' ? 'approved' : 'not_requested',
          reviewed_by: null,
          reviewed_at: null,
          app_role: data.app_role || 'customer',
          created_at: data.created_at,
          updated_at: data.updated_at,
        });
      } else {
        const reqType = normalizeAccountType(userMeta?.account_type);
        const appType = reqType === 'staff_t' ? 'staff_t' : 'student';
        setProfile({
          id: userId,
          display_name: userMeta?.display_name || (userEmail ? userEmail.split('@')[0] : 'User'),
          phone: userMeta?.phone || userMeta?.phone_number || null,
          avatar_key: userMeta?.avatar_key || null,
          account_type: appType,
          requested_account_type: reqType,
          approved_account_type: appType,
          staff_approval_status: reqType === 'staff_t' ? 'pending' : 'not_requested',
          app_role: 'customer',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }
    } catch {
      const rawType = userMeta?.account_type;
      const reqType = rawType === 'staff' || rawType === 'staff_t' ? 'staff_t' : 'student';
      const appType = reqType === 'staff_t' ? 'staff_t' : 'student';
      setProfile({
        id: userId,
        display_name: userMeta?.display_name || (userEmail ? userEmail.split('@')[0] : 'User'),
        phone: userMeta?.phone || userMeta?.phone_number || null,
        avatar_key: userMeta?.avatar_key || null,
        account_type: appType,
        requested_account_type: reqType,
        approved_account_type: appType,
        staff_approval_status: reqType === 'staff_t' ? 'pending' : 'not_requested',
        app_role: 'customer',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await fetchProfile(user.id, user.user_metadata, user.email, session?.access_token);
    }
  }, [user, session?.access_token, fetchProfile]);

  useEffect(() => {
    let mounted = true;

    async function initializeSession() {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!mounted) return;

        const currentSession = sessionData.session;
        setSession(currentSession);
        setUser(currentSession?.user ?? null);

        if (currentSession?.user) {
          await fetchProfile(
            currentSession.user.id,
            currentSession.user.user_metadata,
            currentSession.user.email,
            currentSession.access_token
          );
        } else {
          setProfile(null);
        }
      } catch (err: any) {
        if (mounted) setError(err.message || 'Session initialization error');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    initializeSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (!mounted) return;
      setSession(newSession);
      setUser(newSession?.user ?? null);

      if (newSession?.user) {
        await fetchProfile(
          newSession.user.id,
          newSession.user.user_metadata,
          newSession.user.email,
          newSession.access_token
        );
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    let unlistenDeepLink: (() => void) | undefined;
    setupTauriDeepLinkListener().then((unlisten) => {
      if (mounted) {
        unlistenDeepLink = unlisten;
      } else {
        unlisten?.();
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      unlistenDeepLink?.();
    };
  }, [fetchProfile]);

  const signUp = async ({ email, password, displayName, accountType }: SignUpParams) => {
    setError(null);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: displayName,
            account_type: accountType || 'student',
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        return { success: false, error: signUpError.message };
      }

      if (data.user) {
        setUser(data.user);
        setSession(data.session);
        await fetchProfile(
          data.user.id,
          { display_name: displayName, account_type: accountType || 'student' },
          email,
          data.session?.access_token
        );
      }

      return { success: true };
    } catch (err: any) {
      const msg = err.message || 'Signup failed';
      setError(msg);
      return { success: false, error: msg };
    }
  };

  const signIn = async ({ email, password }: SignInParams) => {
    setError(null);
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return { success: false, error: signInError.message };
      }

      if (data.user) {
        setUser(data.user);
        setSession(data.session);
        await fetchProfile(
          data.user.id,
          data.user.user_metadata,
          data.user.email,
          data.session?.access_token
        );
      }

      return { success: true };
    } catch (err: any) {
      const msg = err.message || 'Login failed';
      setError(msg);
      return { success: false, error: msg };
    }
  };

  const signInWithGoogle = async () => {
    setError(null);
    try {
      const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

      if (isTauri) {
        await loginWithGoogle();
        return { success: true };
      }

      const { error: oAuthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/` : undefined,
        },
      });

      if (oAuthError) {
        setError(oAuthError.message);
        return { success: false, error: oAuthError.message };
      }

      return { success: true };
    } catch (err: any) {
      const msg = err.message || 'Google sign-in failed';
      setError(msg);
      return { success: false, error: msg };
    }
  };

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUser(null);
      setSession(null);
      setProfile(null);
    }
  };

  const updateDisplayName = async (newDisplayName: string) => {
    if (!user) {
      return { success: false, error: 'Not authenticated' };
    }

    try {
      const { error: dbError } = await supabase
        .from('profiles')
        .update({ display_name: newDisplayName })
        .eq('id', user.id);

      if (dbError) {
        throw dbError;
      }

      await supabase.auth.updateUser({
        data: { display_name: newDisplayName },
      });

      await refreshProfile();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update profile' };
    }
  };

  const updateProfileInfo = async (params: { displayName: string; phone?: string }) => {
    if (!user) {
      return { success: false, error: 'Not authenticated' };
    }

    try {
      const updateData: Record<string, any> = { display_name: params.displayName };
      if (params.phone !== undefined) {
        updateData.phone = params.phone;
      }

      try {
        await supabase
          .from('profiles')
          .update(updateData)
          .eq('id', user.id);
      } catch { }

      await supabase.auth.updateUser({
        data: {
          display_name: params.displayName,
          phone: params.phone,
        },
      });

      await refreshProfile();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update profile' };
    }
  };

  const updateAvatarKey = async (avatarKey: string) => {
    if (!user) {
      return { success: false, error: 'Not authenticated' };
    }

    try {
      let persistedAvatarKey = avatarKey;

      if (session?.access_token) {
        const res = await fetch(`${API_BASE_URL}/api/v1/auth/me/profile`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ avatar_key: avatarKey }),
        });

        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.success) {
          throw new Error(body?.error?.message || 'Failed to update profile avatar');
        }
        persistedAvatarKey = body.data?.avatar_key ?? avatarKey;
      } else {
        const { error: dbError } = await supabase
          .from('profiles')
          .update({ avatar_key: avatarKey })
          .eq('id', user.id);

        if (dbError) {
          throw dbError;
        }
      }

      try {
        await supabase.auth.updateUser({
          data: { avatar_key: persistedAvatarKey },
        });
      } catch { }

      setProfile((prev) =>
        prev
          ? {
            ...prev,
            avatar_key: persistedAvatarKey,
            updated_at: new Date().toISOString(),
          }
          : prev
      );

      await fetchProfile(user.id, { ...user.user_metadata, avatar_key: persistedAvatarKey }, user.email, session?.access_token);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update profile avatar' };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        loading,
        error,
        signUp,
        signIn,
        signInWithGoogle,
        signOut,
        updateDisplayName,
        updateProfileInfo,
        updateAvatarKey,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
