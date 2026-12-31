import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Updates from 'expo-updates';
import { LogOut, RefreshCw } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { updateMyProfile } from '@/lib/api';

export default function ProfileScreen() {
  const router = useRouter();
  const { session, profile, refreshProfile, signOut } = useApp();

  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.display_name || '');
    setPhone(profile?.phone || '');
  }, [profile?.display_name, profile?.phone]);

  const handleSave = async () => {
    if (!session?.access_token) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await updateMyProfile(session.access_token, {
        display_name: displayName.trim() || undefined,
        phone: phone.trim() || null,
      });
      if (!res.success) {
        setMessage(res.error?.message || 'Could not update profile.');
        return;
      }
      await refreshProfile();
      setMessage('Profile updated.');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckUpdates = async () => {
    setMessage(null);
    if (__DEV__ || !Updates.isEnabled) {
      setMessage('OTA updates are disabled in Expo Go / development mode.');
      return;
    }
    setCheckingUpdate(true);
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        setMessage('You are on the latest version.');
        return;
      }
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch {
      setMessage('Could not check for updates right now.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  if (!session) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-white px-6">
        <Text className="text-xl font-bold text-slate-900">Profile & Settings</Text>
        <Text className="mt-2 text-center text-sm text-slate-500">
          Sign in to manage your Cafeteria CEV profile.
        </Text>
        <Pressable
          onPress={() => router.push('/(auth)/login')}
          className="mt-6 rounded-full bg-orange-500 px-8 py-3.5"
        >
          <Text className="text-sm font-bold text-white">Sign In</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-slate-50" edges={['top']}>
      <View className="border-b border-slate-100 bg-white px-5 py-3.5">
        <Text className="text-xl font-bold text-slate-900">Profile</Text>
      </View>

      <ScrollView contentContainerClassName="px-5 pb-12 pt-4 gap-4">
        <View className="rounded-3xl border border-slate-100 bg-white p-5">
          <Text className="text-base font-bold text-slate-900">
            {profile?.display_name || session.user.email}
          </Text>
          <Text className="mt-0.5 text-xs text-slate-500">{profile?.email || session.user.email}</Text>
          {profile?.account_type ? (
            <View className="mt-3 self-start rounded-full bg-orange-50 px-3 py-1">
              <Text className="text-[11px] font-bold uppercase text-orange-700">
                {profile.account_type}
              </Text>
            </View>
          ) : null}
        </View>

        <View className="rounded-3xl border border-slate-100 bg-white p-5 gap-4">
          <Text className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Account Details
          </Text>

          <View>
            <Text className="mb-1.5 text-xs font-semibold text-slate-700">Display Name</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900"
            />
          </View>

          <View>
            <Text className="mb-1.5 text-xs font-semibold text-slate-700">Phone</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900"
            />
          </View>

          <Pressable
            onPress={handleSave}
            disabled={saving}
            className="items-center justify-center rounded-full bg-orange-500 py-3.5"
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text className="text-sm font-bold text-white">Save Changes</Text>
            )}
          </Pressable>
        </View>

        <Pressable
          onPress={handleCheckUpdates}
          disabled={checkingUpdate}
          className="flex-row items-center justify-center gap-2 rounded-full border border-slate-200 bg-white py-3.5"
        >
          <RefreshCw size={16} color="#0F172A" />
          <Text className="text-sm font-semibold text-slate-900">
            {checkingUpdate ? 'Checking...' : 'Check for App Updates'}
          </Text>
        </Pressable>

        {message ? (
          <View className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3">
            <Text className="text-xs font-medium text-orange-800">{message}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => void signOut()}
          className="flex-row items-center justify-center gap-2 rounded-full bg-slate-900 py-4"
        >
          <LogOut size={16} color="#FFFFFF" />
          <Text className="text-sm font-bold text-white">Sign Out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
