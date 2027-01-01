import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ChevronRight, Phone, Receipt, Save, Settings, Sparkles, User, Wallet } from 'lucide-react-native';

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
  const { env, session, profile, wallet, refreshProfile } = useApp();

  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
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

  const openWebPage = async (path: string) => {
    await WebBrowser.openBrowserAsync(`${env.webUrl}${path}`).catch(() => {});
  };

  const nameLabel = profile?.display_name || session?.user?.email?.split('@')[0] || 'Campus Diner';
  const avatarInitial = nameLabel.trim().charAt(0).toUpperCase() || 'D';
  const roleLabel =
    profile?.app_role === 'admin' || profile?.app_role === 'developer'
      ? 'Administrator'
      : profile?.account_type === 'staff_t'
        ? 'Teacher (Faculty)'
        : 'Student';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FF5200' }} edges={['top']}>
      <ScrollView
        style={{ flex: 1, backgroundColor: '#FAFAF9' }}
        contentContainerStyle={{ paddingBottom: 120 }}
      >
        <View style={{ borderBottomLeftRadius: 32, borderBottomRightRadius: 32, backgroundColor: '#FF5200', paddingHorizontal: 18, paddingTop: 14, paddingBottom: 26 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <View style={{ width: 82, height: 82, borderRadius: 9999, backgroundColor: '#FFEDD5', borderWidth: 2.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 30, fontWeight: '900', color: '#FF5200' }}>{avatarInitial}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: 22, fontWeight: '900', color: '#FFFFFF' }}>
                  {nameLabel}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '500', color: '#FFEDD5' }}>
                  {profile?.email || session?.user?.email || 'Not signed in'}
                </Text>
                <View style={{ marginTop: 6, alignSelf: 'flex-start', borderRadius: 9999, backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 3 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#FF5200' }}>
                    {roleLabel}
                  </Text>
                </View>
              </View>
            </View>

            <Pressable
              onPress={() => router.push('/settings')}
              style={{ width: 44, height: 44, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}
            >
              <Settings size={21} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, paddingTop: 18, gap: 16 }}>
          {isFacultyOrStaff && payLater && payLater.total_pending > 0 ? (
            <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#FDE68A', backgroundColor: '#FFFBEB', padding: 20 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 1, color: '#92400E' }}>
                FACULTY PAY LATER ({payLater.order_count} ORDERS)
              </Text>
              <Text style={{ marginTop: 4, fontSize: 24, fontWeight: '800', color: '#1C1917' }}>
                {'\u20B9'}
                {formatRupeesFromPaise(payLater.total_pending, 2)}
              </Text>
              <Pressable
                onPress={handleSettlePayLater}
                disabled={settling}
                style={{ marginTop: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 9999, backgroundColor: '#17181F', paddingVertical: 12 }}
              >
                {settling ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>Clear Dues</Text>
                )}
              </Pressable>
            </View>
          ) : null}

          <View style={{ overflow: 'hidden', borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF' }}>
            <Pressable
              onPress={() => router.push('/wallet')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 16 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ width: 44, height: 44, borderRadius: 9999, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                  <Wallet size={20} color="#FF5200" />
                </View>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#1C1917' }}>Wallet</Text>
                  <Text style={{ fontSize: 12, color: '#78716C' }}>
                    Pay &amp; recharge balance ({'\u20B9'}
                    {formatWalletBalanceFromPaise(wallet?.wallet?.balance_paise)})
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color="#A8A29E" />
            </Pressable>

            <Pressable
              onPress={() => router.push('/orders')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#F5F5F4', paddingHorizontal: 18, paddingVertical: 16 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ width: 44, height: 44, borderRadius: 9999, backgroundColor: '#F5F5F4', alignItems: 'center', justifyContent: 'center' }}>
                  <Receipt size={20} color="#44403C" />
                </View>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#1C1917' }}>My Orders</Text>
                  <Text style={{ fontSize: 12, color: '#78716C' }}>Pickup passes &amp; history</Text>
                </View>
              </View>
              <ChevronRight size={18} color="#A8A29E" />
            </Pressable>

            <Pressable
              onPress={() => void openWebPage('/support')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#F5F5F4', paddingHorizontal: 18, paddingVertical: 16 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ width: 44, height: 44, borderRadius: 9999, backgroundColor: '#F5F5F4', alignItems: 'center', justifyContent: 'center' }}>
                  <Sparkles size={20} color="#44403C" />
                </View>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#1C1917' }}>Support Desk</Text>
                  <Text style={{ fontSize: 12, color: '#78716C' }}>Order or payment help</Text>
                </View>
              </View>
              <ChevronRight size={18} color="#A8A29E" />
            </Pressable>
          </View>

          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 20, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <User size={16} color="#FF5200" />
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#1C1917' }}>
                Personal Details
              </Text>
            </View>

            <View>
              <Text style={{ marginBottom: 6, fontSize: 12, fontWeight: '700', color: '#44403C' }}>
                Display Name
              </Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                style={{ borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 18, paddingVertical: 13, fontSize: 14, fontWeight: '600', color: '#1C1917' }}
              />
            </View>

            <View>
              <Text style={{ marginBottom: 6, fontSize: 12, fontWeight: '700', color: '#44403C' }}>
                Phone Number
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, gap: 10 }}>
                <Phone size={16} color="#A8A29E" />
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  placeholder="10-digit mobile number"
                  placeholderTextColor="#A8A29E"
                  style={{ flex: 1, paddingVertical: 13, fontSize: 14, fontWeight: '600', color: '#1C1917' }}
                />
              </View>
            </View>

            <Pressable
              onPress={handleSave}
              disabled={saving}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 9999, backgroundColor: '#FF5200', paddingVertical: 15 }}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Save size={16} color="#FFFFFF" />
                  <Text style={{ fontSize: 14, fontWeight: '800', color: '#FFFFFF' }}>Save Changes</Text>
                </>
              )}
            </Pressable>
          </View>

          {message ? (
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#FED7AA', backgroundColor: '#FFF7ED', paddingHorizontal: 16, paddingVertical: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: '#9A3412' }}>{message}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
