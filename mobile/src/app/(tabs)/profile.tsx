import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Updates from 'expo-updates';
import * as WebBrowser from 'expo-web-browser';
import { ChevronRight, LogOut, Receipt, RefreshCw, Wallet } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import {
  fetchPayLaterPending,
  initiatePayLaterSettlement,
  updateMyProfile,
  verifyPayLaterSettlement,
} from '@/lib/api';
import { formatRupeesFromPaise, formatWalletBalanceFromPaise } from '@/lib/format';
import { getRazorpayModule } from '@/lib/nativeBridges';
import type { PendingPayLaterSummary } from '@/types/api';

export default function ProfileScreen() {
  const router = useRouter();
  const { env, appVersion, session, profile, wallet, refreshProfile, signOut } = useApp();

  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [settling, setSettling] = useState(false);
  const [payLater, setPayLater] = useState<PendingPayLaterSummary | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const isFacultyOrStaff = ['faculty', 'staff', 'staff_t'].includes(
    profile?.approved_account_type || profile?.account_type || ''
  );

  const loadPayLater = useCallback(async () => {
    if (!session?.access_token || !isFacultyOrStaff) {
      setPayLater(null);
      return;
    }
    const data = await fetchPayLaterPending(session.access_token);
    setPayLater(data);
  }, [isFacultyOrStaff, session?.access_token]);

  useEffect(() => {
    setDisplayName(profile?.display_name || '');
    setPhone(profile?.phone || '');
  }, [profile?.display_name, profile?.phone]);

  useEffect(() => {
    void loadPayLater();
  }, [loadPayLater]);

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

  const handleSettlePayLater = async () => {
    if (!session?.access_token || !payLater || payLater.total_pending <= 0) return;
    const razorpay = getRazorpayModule();
    if (!razorpay) {
      setMessage('Razorpay native SDK is unavailable in Expo Go. Use a dev build to settle dues.');
      return;
    }
    setSettling(true);
    setMessage(null);
    try {
      const totalRupees = Number((payLater.total_pending / 100).toFixed(2));
      const initRes = await initiatePayLaterSettlement(session.access_token, totalRupees);
      if (!initRes.success || !initRes.data) {
        setMessage(initRes.error?.message || 'Could not initiate settlement.');
        return;
      }
      const keyId = initRes.data.razorpay_key_id || initRes.data.key_id || '';
      const result = await razorpay.open({
        description: 'Cafeteria CEV Pay Later Settlement',
        currency: initRes.data.currency || 'INR',
        key: keyId,
        amount: Number(initRes.data.amount || payLater.total_pending),
        name: 'Cafeteria CEV',
        order_id: initRes.data.razorpay_order_id,
        prefill: {
          email: profile?.email || session.user.email || undefined,
          name: profile?.display_name || undefined,
        },
        theme: { color: '#FF5200' },
      });
      const verifyRes = await verifyPayLaterSettlement(session.access_token, {
        razorpay_order_id: result.razorpay_order_id,
        razorpay_payment_id: result.razorpay_payment_id,
        razorpay_signature: result.razorpay_signature,
      });
      if (!verifyRes.success) {
        setMessage(verifyRes.error?.message || 'Settlement verification failed.');
        return;
      }
      setMessage('Pay Later dues settled.');
      await loadPayLater();
    } catch {
      setMessage('Settlement cancelled or failed.');
    } finally {
      setSettling(false);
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

  const openWebPage = async (path: string) => {
    await WebBrowser.openBrowserAsync(`${env.webUrl}${path}`).catch(() => {});
  };

  return (
    <SafeAreaView className="flex-1 bg-[#FF5200]" edges={['top']}>
      <View className="flex-1 bg-[#FAFAF9]">
        <View className="rounded-b-[2rem] bg-[#FF5200] px-5 pb-4 pt-2.5">
          <Text className="text-xl font-black text-white">Profile</Text>
        </View>

        <ScrollView contentContainerClassName="px-4 pb-36 pt-4 gap-4">
          <View className="rounded-3xl border border-stone-200/70 bg-white p-5">
            <Text className="text-base font-bold text-stone-900">
              {profile?.display_name || session?.user?.email}
            </Text>
            <Text className="mt-0.5 text-xs text-stone-500">
              {profile?.email || session?.user?.email}
            </Text>
            {profile?.account_type ? (
              <View className="mt-3 self-start rounded-full bg-orange-50 px-3 py-1">
                <Text className="text-[11px] font-bold uppercase text-[#FF5200]">
                  {profile.approved_account_type || profile.account_type}
                </Text>
              </View>
            ) : null}
          </View>

          <View className="flex-row gap-3">
            <Pressable
              onPress={() => router.push('/orders')}
              className="flex-1 flex-row items-center gap-3 rounded-3xl border border-stone-200/70 bg-white p-4"
            >
              <View className="h-9 w-9 items-center justify-center rounded-full bg-orange-50">
                <Receipt size={16} color="#FF5200" />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-bold text-stone-900">My Orders</Text>
                <Text className="text-[11px] text-stone-500">Pickup tokens</Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => router.push('/wallet')}
              className="flex-1 flex-row items-center gap-3 rounded-3xl border border-stone-200/70 bg-white p-4"
            >
              <View className="h-9 w-9 items-center justify-center rounded-full bg-orange-50">
                <Wallet size={16} color="#FF5200" />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-bold text-stone-900">Wallet</Text>
                <Text className="text-[11px] text-stone-500">
                  {'\u20B9'}
                  {formatWalletBalanceFromPaise(wallet?.wallet?.balance_paise)}
                </Text>
              </View>
            </Pressable>
          </View>

          {isFacultyOrStaff && payLater && payLater.total_pending > 0 ? (
            <View className="rounded-3xl border border-amber-200 bg-amber-50 p-5">
              <Text className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Pay Later Dues ({payLater.order_count} orders)
              </Text>
              <Text className="mt-1 text-2xl font-bold text-stone-900">
                {'\u20B9'}
                {formatRupeesFromPaise(payLater.total_pending, 2)}
              </Text>
              <Pressable
                onPress={handleSettlePayLater}
                disabled={settling}
                className="mt-4 items-center justify-center rounded-full bg-[#17181F] py-3"
              >
                {settling ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text className="text-xs font-bold text-white">Settle Dues Now</Text>
                )}
              </Pressable>
            </View>
          ) : null}

          <View className="rounded-3xl border border-stone-200/70 bg-white p-5 gap-4">
            <Text className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Account Details
            </Text>

            <View>
              <Text className="mb-1.5 text-xs font-semibold text-stone-700">Display Name</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-900"
              />
            </View>

            <View>
              <Text className="mb-1.5 text-xs font-semibold text-stone-700">Phone</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-900"
              />
            </View>

            <Pressable
              onPress={handleSave}
              disabled={saving}
              className="items-center justify-center rounded-full bg-[#FF5200] py-3.5"
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text className="text-sm font-bold text-white">Save Changes</Text>
              )}
            </Pressable>
          </View>

          <View className="overflow-hidden rounded-3xl border border-stone-200/70 bg-white">
            {[
              { label: 'Help & Support', path: '/support' },
              { label: 'Payment & Wallet FAQ', path: '/payment-faq' },
              { label: 'Terms & Conditions', path: '/terms' },
              { label: 'Privacy Policy', path: '/privacy' },
            ].map((link, idx) => (
              <Pressable
                key={link.path}
                onPress={() => void openWebPage(link.path)}
                className={`flex-row items-center justify-between px-5 py-3.5 ${
                  idx > 0 ? 'border-t border-stone-100' : ''
                }`}
              >
                <Text className="text-sm font-medium text-stone-800">{link.label}</Text>
                <ChevronRight size={16} color="#A8A29E" />
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={handleCheckUpdates}
            disabled={checkingUpdate}
            className="flex-row items-center justify-center gap-2 rounded-full border border-stone-200 bg-white py-3.5"
          >
            <RefreshCw size={16} color="#1C1917" />
            <Text className="text-sm font-semibold text-stone-900">
              {checkingUpdate ? 'Checking...' : `Check for App Updates (v${appVersion})`}
            </Text>
          </Pressable>

          {message ? (
            <View className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3">
              <Text className="text-xs font-medium text-orange-800">{message}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => void signOut()}
            className="flex-row items-center justify-center gap-2 rounded-full bg-[#17181F] py-4"
          >
            <LogOut size={16} color="#FFFFFF" />
            <Text className="text-sm font-bold text-white">Sign Out</Text>
          </Pressable>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
