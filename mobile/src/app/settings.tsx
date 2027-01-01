import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Appearance, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import * as WebBrowser from 'expo-web-browser';
import { ArrowLeft, ChevronRight, KeyRound, Link, LogOut, Moon, Palette, RefreshCw, Smartphone, Sun, User, X } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { getSupabaseClient } from '@/lib/supabase';

type ThemeMode = 'system' | 'dark' | 'light';
const THEME_STORAGE_KEY = 'cafeteria_theme_mode';

export default function SettingsScreen() {
  const router = useRouter();
  const { env, appVersion, session, profile, signOut } = useApp();

  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [otaStatusText, setOtaStatusText] = useState('Your app UI is already up to date.');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(THEME_STORAGE_KEY)
      .then((saved) => {
        if (saved === 'system' || saved === 'dark' || saved === 'light') {
          setThemeMode(saved);
        }
      })
      .catch(() => {});
  }, []);

  const handleThemeChange = (mode: ThemeMode) => {
    setThemeMode(mode);
    SecureStore.setItemAsync(THEME_STORAGE_KEY, mode).catch(() => {});
    try {
      Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
    } catch {
    }
  };

  const providers = Array.isArray(session?.user?.app_metadata?.providers)
    ? (session.user.app_metadata.providers as string[])
    : [];
  const hasGoogleProvider =
    providers.includes('google') || session?.user?.app_metadata?.provider === 'google';

  const handleChangePassword = async () => {
    setPasswordError(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setPasswordError('Authentication is not configured.');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPasswordError(error.message);
        return;
      }
      setPasswordModalOpen(false);
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Password updated successfully.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCheckUpdates = async () => {
    setNotice(null);
    if (__DEV__ || !Updates.isEnabled) {
      setOtaStatusText('OTA updates are disabled in Expo Go / development mode.');
      return;
    }
    setCheckingUpdate(true);
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        setOtaStatusText('Your app UI is already up to date.');
        return;
      }
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch {
      setOtaStatusText('Could not check for updates right now.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const openWebPage = async (path: string) => {
    await WebBrowser.openBrowserAsync(`${env.webUrl}${path}`).catch(() => {});
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/(tabs)');
  };

  const accountTypeLabel = profile?.approved_account_type || profile?.account_type || 'Student';
  const roleBadge = profile?.app_role ? String(profile.app_role).toUpperCase() : 'STUDENT';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FF5200' }} edges={['top']}>
      <View style={{ flex: 1, backgroundColor: '#FAFAF9' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, backgroundColor: '#FF5200', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 20 }}>
          <Pressable
            onPress={() => router.back()}
            style={{ width: 44, height: 44, borderRadius: 9999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowLeft size={20} color="#1C1917" />
          </Pressable>
          <View>
            <Text style={{ fontSize: 24, fontWeight: '900', color: '#FFFFFF' }}>Settings</Text>
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#FFEDD5' }}>
              Theme, security &amp; account
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 56, gap: 18 }}>
          {notice ? (
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#FED7AA', backgroundColor: '#FFF7ED', paddingHorizontal: 16, paddingVertical: 14 }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: '#9A3412' }}>{notice}</Text>
            </View>
          ) : null}

          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 20, gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Palette size={19} color="#FF5200" />
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#1C1917' }}>Appearance</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {(
                [
                  { id: 'system', label: 'System', Icon: Smartphone },
                  { id: 'dark', label: 'Dark', Icon: Moon },
                  { id: 'light', label: 'Light', Icon: Sun },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = themeMode === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => handleThemeChange(id)}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      borderRadius: 9999,
                      borderWidth: 1.5,
                      borderColor: active ? '#FF5200' : '#E7E5E4',
                      backgroundColor: active ? '#FFF7ED' : '#FFFFFF',
                      paddingVertical: 12,
                    }}
                  >
                    <Icon size={16} color={active ? '#FF5200' : '#44403C'} />
                    <Text style={{ fontSize: 15, fontWeight: active ? '800' : '600', color: active ? '#FF5200' : '#44403C' }}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 20, gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <User size={19} color="#FF5200" />
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#1C1917' }}>Account</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#F5F5F4', paddingTop: 14 }}>
              <Text style={{ fontSize: 15, color: '#78716C' }}>Email</Text>
              <Text style={{ fontSize: 15, fontWeight: '700', color: '#1C1917' }}>
                {profile?.email || session?.user?.email || 'Not signed in'}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 15, color: '#78716C' }}>Account Type</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#1C1917', textTransform: 'capitalize' }}>
                  {accountTypeLabel}
                </Text>
                <View style={{ borderRadius: 9999, backgroundColor: '#FFF7ED', borderWidth: 1, borderColor: '#FED7AA', paddingHorizontal: 12, paddingVertical: 3 }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#FF5200' }}>{roleBadge}</Text>
                </View>
              </View>
            </View>
          </View>

          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: '800', color: '#1C1917' }}>Password</Text>
                <Text style={{ marginTop: 3, fontSize: 14, color: '#78716C' }}>
                  Update your login password
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setPasswordError(null);
                  setPasswordModalOpen(true);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 9999, backgroundColor: '#FF5200', paddingHorizontal: 20, paddingVertical: 12 }}
              >
                <KeyRound size={17} color="#FFFFFF" />
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#FFFFFF' }}>Change</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderTopColor: '#F5F5F4', paddingTop: 16, marginTop: 16 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: '800', color: '#1C1917' }}>Google Sign-In</Text>
                <Text style={{ marginTop: 3, fontSize: 14, color: '#78716C' }}>
                  One-tap Google authentication
                </Text>
              </View>
              {hasGoogleProvider ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9999, backgroundColor: '#DCFCE7', paddingHorizontal: 16, paddingVertical: 9 }}>
                  <Link size={15} color="#15803D" />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#15803D' }}>Connected</Text>
                </View>
              ) : (
                <Pressable
                  onPress={() => setNotice('Sign in with Google from the login screen to link your account.')}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 9 }}
                >
                  <Link size={15} color="#44403C" />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#44403C' }}>Link</Text>
                </Pressable>
              )}
            </View>
          </View>

          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 20, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 13, fontWeight: '800', letterSpacing: 1, color: '#78716C' }}>
                APP &amp; OTA UPDATES
              </Text>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#44403C' }}>
                APK v{appVersion}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 15, color: '#78716C' }}>Active UI Bundle</Text>
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#1C1917' }}>Built-in</Text>
            </View>
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 14 }}>
              <Text style={{ fontSize: 14, color: '#44403C' }}>{otaStatusText}</Text>
            </View>
            <Pressable
              onPress={handleCheckUpdates}
              disabled={checkingUpdate}
              style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', paddingHorizontal: 20, paddingVertical: 12 }}
            >
              <RefreshCw size={17} color="#1C1917" />
              <Text style={{ fontSize: 15, fontWeight: '700', color: '#1C1917' }}>
                {checkingUpdate ? 'Checking...' : 'Check UI Updates'}
              </Text>
            </Pressable>
          </View>

          <View style={{ overflow: 'hidden', borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF' }}>
            {[
              { label: 'Payment & Wallet FAQ', path: '/payment-faq' },
              { label: 'Terms & Conditions', path: '/terms' },
              { label: 'Privacy Policy', path: '/privacy' },
              { label: 'Account & Data Deletion', path: '/delete-account' },
            ].map((link, idx) => (
              <Pressable
                key={link.path}
                onPress={() => void openWebPage(link.path)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 20,
                  paddingVertical: 16,
                  borderTopWidth: idx > 0 ? 1 : 0,
                  borderTopColor: '#F5F5F4',
                }}
              >
                <Text style={{ fontSize: 16, fontWeight: '600', color: '#292524' }}>{link.label}</Text>
                <ChevronRight size={18} color="#A8A29E" />
              </Pressable>
            ))}
          </View>

          {session ? (
            <Pressable
              onPress={() => void handleSignOut()}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 9999, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', paddingVertical: 16 }}
            >
              <LogOut size={18} color="#E11D48" />
              <Text style={{ fontSize: 16, fontWeight: '800', color: '#E11D48' }}>Sign Out</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>

      <Modal visible={passwordModalOpen} transparent animationType="slide" onRequestClose={() => setPasswordModalOpen(false)}>
        <Pressable
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}
          onPress={() => setPasswordModalOpen(false)}
        >
          <Pressable
            style={{ borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: '#FFFFFF', padding: 24, gap: 16 }}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 20, fontWeight: '800', color: '#1C1917' }}>Change Password</Text>
              <Pressable
                onPress={() => setPasswordModalOpen(false)}
                style={{ width: 38, height: 38, borderRadius: 9999, backgroundColor: '#F5F5F4', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={18} color="#1C1917" />
              </Pressable>
            </View>

            {passwordError ? (
              <View style={{ borderRadius: 14, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', padding: 14 }}>
                <Text style={{ fontSize: 14, color: '#BE123C' }}>{passwordError}</Text>
              </View>
            ) : null}

            <View>
              <Text style={{ marginBottom: 6, fontSize: 14, fontWeight: '600', color: '#44403C' }}>New Password</Text>
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                placeholder="Min 6 characters"
                placeholderTextColor="#A8A29E"
                style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: '#1C1917' }}
              />
            </View>

            <View>
              <Text style={{ marginBottom: 6, fontSize: 14, fontWeight: '600', color: '#44403C' }}>Confirm Password</Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                placeholder="Re-enter password"
                placeholderTextColor="#A8A29E"
                style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: '#1C1917' }}
              />
            </View>

            <Pressable
              onPress={handleChangePassword}
              disabled={savingPassword}
              style={{ marginTop: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 9999, backgroundColor: '#FF5200', paddingVertical: 16 }}
            >
              {savingPassword ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ fontSize: 16, fontWeight: '700', color: '#FFFFFF' }}>Update Password</Text>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
