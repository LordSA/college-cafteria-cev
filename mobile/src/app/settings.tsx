import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Updates from 'expo-updates';
import * as WebBrowser from 'expo-web-browser';
import { ArrowLeft, ChevronRight, KeyRound, LogOut, RefreshCw, X } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { getSupabaseClient } from '@/lib/supabase';

export default function SettingsScreen() {
  const router = useRouter();
  const { env, appVersion, session, signOut } = useApp();

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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
      setNotice('OTA updates are disabled in Expo Go / development mode.');
      return;
    }
    setCheckingUpdate(true);
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        setNotice('Your app UI is already up to date.');
        return;
      }
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch {
      setNotice('Could not check for updates right now.');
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FF5200' }} edges={['top']}>
      <View style={{ flex: 1, backgroundColor: '#FAFAF9' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, backgroundColor: '#FF5200', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}>
          <Pressable
            onPress={() => router.back()}
            style={{ width: 36, height: 36, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowLeft size={18} color="#FFFFFF" />
          </Pressable>
          <View>
            <Text style={{ fontSize: 19, fontWeight: '900', color: '#FFFFFF' }}>Settings</Text>
            <Text style={{ fontSize: 11, fontWeight: '600', color: '#FFEDD5' }}>
              Security, updates &amp; legal
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48, gap: 16 }}>
          {notice ? (
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#FED7AA', backgroundColor: '#FFF7ED', paddingHorizontal: 16, paddingVertical: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: '#9A3412' }}>{notice}</Text>
            </View>
          ) : null}

          <View style={{ overflow: 'hidden', borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF' }}>
            <Pressable
              onPress={() => {
                setPasswordError(null);
                setPasswordModalOpen(true);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 15 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 36, height: 36, borderRadius: 9999, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                  <KeyRound size={17} color="#FF5200" />
                </View>
                <View>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#1C1917' }}>Change Password</Text>
                  <Text style={{ fontSize: 11, color: '#78716C' }}>Update your sign-in password</Text>
                </View>
              </View>
              <ChevronRight size={16} color="#A8A29E" />
            </Pressable>

            <Pressable
              onPress={handleCheckUpdates}
              disabled={checkingUpdate}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#F5F5F4', paddingHorizontal: 18, paddingVertical: 15 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 36, height: 36, borderRadius: 9999, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                  <RefreshCw size={17} color="#FF5200" />
                </View>
                <View>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#1C1917' }}>
                    {checkingUpdate ? 'Checking for Updates...' : 'App Updates'}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#78716C' }}>Version {appVersion}</Text>
                </View>
              </View>
              <ChevronRight size={16} color="#A8A29E" />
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
                  paddingHorizontal: 18,
                  paddingVertical: 14,
                  borderTopWidth: idx > 0 ? 1 : 0,
                  borderTopColor: '#F5F5F4',
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '600', color: '#292524' }}>{link.label}</Text>
                <ChevronRight size={16} color="#A8A29E" />
              </Pressable>
            ))}
          </View>

          {session ? (
            <Pressable
              onPress={() => void handleSignOut()}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 9999, backgroundColor: '#17181F', paddingVertical: 15 }}
            >
              <LogOut size={16} color="#FFFFFF" />
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#FFFFFF' }}>Sign Out</Text>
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
            style={{ borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: '#FFFFFF', padding: 24, gap: 14 }}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#1C1917' }}>Change Password</Text>
              <Pressable
                onPress={() => setPasswordModalOpen(false)}
                style={{ width: 32, height: 32, borderRadius: 9999, backgroundColor: '#F5F5F4', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} color="#1C1917" />
              </Pressable>
            </View>

            {passwordError ? (
              <View style={{ borderRadius: 12, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', padding: 12 }}>
                <Text style={{ fontSize: 12, color: '#BE123C' }}>{passwordError}</Text>
              </View>
            ) : null}

            <View>
              <Text style={{ marginBottom: 6, fontSize: 12, fontWeight: '600', color: '#44403C' }}>New Password</Text>
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                placeholder="Min 6 characters"
                placeholderTextColor="#A8A29E"
                style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, color: '#1C1917' }}
              />
            </View>

            <View>
              <Text style={{ marginBottom: 6, fontSize: 12, fontWeight: '600', color: '#44403C' }}>Confirm Password</Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                placeholder="Re-enter password"
                placeholderTextColor="#A8A29E"
                style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, color: '#1C1917' }}
              />
            </View>

            <Pressable
              onPress={handleChangePassword}
              disabled={savingPassword}
              style={{ marginTop: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 9999, backgroundColor: '#FF5200', paddingVertical: 15 }}
            >
              {savingPassword ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#FFFFFF' }}>Update Password</Text>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
