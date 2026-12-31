import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { QrCode, ScanLine, X } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { createFriendTopupOrder, verifyFriendQr } from '@/lib/api';
import { getRazorpayModule } from '@/lib/nativeBridges';
import type { FriendQrVerifyResponse } from '@/types/api';

type QrMode = 'store' | 'friend';

export default function WalletScreen() {
  const router = useRouter();
  const { session, profile, wallet, walletLoading, refreshWallet } = useApp();

  const [qrMode, setQrMode] = useState<QrMode>('store');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [friendTarget, setFriendTarget] = useState<FriendQrVerifyResponse | null>(null);
  const [amountText, setAmountText] = useState('50');
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const rawQrToken = wallet?.qr_token || '';
  const qrPayload = rawQrToken ? `${qrMode === 'store' ? 'STORE' : 'FRIEND'}:${rawQrToken}` : '';

  const openFriendScanner = async () => {
    setFeedback(null);
    if (!session?.access_token) {
      router.push('/(auth)/login');
      return;
    }
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setFeedback('Camera permission is required to scan a friend QR code.');
        return;
      }
    }
    setScanned(false);
    setFriendTarget(null);
    setScannerOpen(true);
  };

  const handleBarcodeScanned = async (data: string) => {
    if (scanned || !session?.access_token) return;
    setScanned(true);
    const cleaned = data.replace(/^(STORE|FRIEND):/i, '').trim();
    const res = await verifyFriendQr(session.access_token, cleaned);
    if (!res.success || !res.data) {
      setFeedback(res.error?.message || 'Invalid or unreadable friend QR.');
      setScannerOpen(false);
      return;
    }
    setFriendTarget(res.data);
  };

  const handleFriendRecharge = async () => {
    if (!session?.access_token || !friendTarget) return;
    const amountInr = Number(amountText);
    if (!Number.isFinite(amountInr) || amountInr < 10) {
      setFeedback('Enter at least \u20B910 to recharge a friend.');
      return;
    }

    const razorpay = getRazorpayModule();
    if (!razorpay) {
      setFeedback('Razorpay native SDK is unavailable in Expo Go. Use a dev build.');
      return;
    }

    setProcessing(true);
    setFeedback(null);
    try {
      const orderRes = await createFriendTopupOrder(
        session.access_token,
        friendTarget.qr_token,
        Math.round(amountInr * 100)
      );
      if (!orderRes.success || !orderRes.data) {
        setFeedback(orderRes.error?.message || 'Could not create top-up order.');
        return;
      }

      const keyId = orderRes.data.razorpay_key_id || orderRes.data.key_id || '';
      await razorpay.open({
        description: `Wallet Top-up for ${friendTarget.target_user.display_name || 'Friend'}`,
        currency: orderRes.data.currency || 'INR',
        key: keyId,
        amount: Number(orderRes.data.amount || Math.round(amountInr * 100)),
        name: 'Cafeteria CEV',
        order_id: orderRes.data.razorpay_order_id,
        prefill: {
          email: profile?.email || session.user.email || undefined,
          name: profile?.display_name || undefined,
        },
        theme: { color: '#F97316' },
      });

      setScannerOpen(false);
      setFriendTarget(null);
      setFeedback('Payment submitted. Wallet balance updates once confirmed.');
      await refreshWallet();
    } catch {
      setFeedback('Friend recharge cancelled or failed.');
    } finally {
      setProcessing(false);
    }
  };

  if (!session) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-white px-6">
        <Text className="text-xl font-bold text-slate-900">Cafeteria Wallet</Text>
        <Text className="mt-2 text-center text-sm text-slate-500">
          Sign in to view your closed-loop meal balance and wallet QR code.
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
      <ScrollView
        contentContainerClassName="px-5 pb-12 pt-4 gap-4"
        refreshControl={
          <RefreshControl refreshing={walletLoading} onRefresh={() => void refreshWallet()} tintColor="#F97316" />
        }
      >
        <View className="rounded-3xl bg-slate-900 p-6">
          <Text className="text-xs font-semibold uppercase tracking-wider text-orange-400">
            Prepaid Meal Balance
          </Text>
          <Text className="mt-2 text-4xl font-bold text-white">
            {'\u20B9'}
            {Number(wallet?.wallet?.balance_inr ?? 0).toFixed(2)}
          </Text>
          <Text className="mt-2 text-xs text-slate-400">
            Closed-loop credit redeemable inside Cafeteria CEV.
          </Text>
        </View>

        <View className="rounded-3xl border border-slate-100 bg-white p-5 items-center">
          <View className="mb-4 flex-row rounded-full bg-slate-100 p-1 w-full">
            <Pressable
              onPress={() => setQrMode('store')}
              className={`flex-1 items-center rounded-full py-2 ${
                qrMode === 'store' ? 'bg-orange-500' : ''
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  qrMode === 'store' ? 'text-white' : 'text-slate-600'
                }`}
              >
                Store Top-up QR
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setQrMode('friend')}
              className={`flex-1 items-center rounded-full py-2 ${
                qrMode === 'friend' ? 'bg-orange-500' : ''
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  qrMode === 'friend' ? 'text-white' : 'text-slate-600'
                }`}
              >
                Friend QR
              </Text>
            </Pressable>
          </View>

          {qrPayload ? (
            <View className="rounded-3xl border border-slate-200 bg-white p-4">
              <QRCode value={qrPayload} size={184} quietZone={16} backgroundColor="#FFFFFF" color="#0F172A" />
            </View>
          ) : (
            <View className="h-52 w-52 items-center justify-center rounded-3xl bg-slate-50">
              <QrCode size={40} color="#94A3B8" />
              <Text className="mt-2 text-xs text-slate-500">Pull to refresh QR</Text>
            </View>
          )}

          <Text className="mt-3 text-center text-xs text-slate-500">
            {qrMode === 'store'
              ? 'Show at the canteen counter to add cash.'
              : 'Let a friend scan this QR to top up your wallet.'}
          </Text>
        </View>

        <Pressable
          onPress={openFriendScanner}
          className="flex-row items-center justify-center gap-2 rounded-full bg-orange-500 py-4"
        >
          <ScanLine size={18} color="#FFFFFF" />
          <Text className="text-sm font-bold text-white">Recharge a Friend</Text>
        </Pressable>

        {feedback ? (
          <View className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3">
            <Text className="text-xs font-medium text-orange-800">{feedback}</Text>
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={scannerOpen} animationType="slide" onRequestClose={() => setScannerOpen(false)}>
        <SafeAreaView className="flex-1 bg-slate-900">
          <View className="flex-row items-center justify-between px-5 py-4">
            <Text className="text-base font-bold text-white">
              {friendTarget ? 'Confirm Friend Top-up' : 'Scan Friend QR'}
            </Text>
            <Pressable
              onPress={() => setScannerOpen(false)}
              className="h-9 w-9 items-center justify-center rounded-full bg-white/15"
            >
              <X size={18} color="#FFFFFF" />
            </Pressable>
          </View>

          {!friendTarget ? (
            <View className="flex-1 overflow-hidden rounded-t-3xl bg-black">
              <CameraView
                style={{ flex: 1 }}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={(result) => void handleBarcodeScanned(result.data)}
              />
            </View>
          ) : (
            <View className="flex-1 rounded-t-3xl bg-white p-6">
              <Text className="text-xs font-bold uppercase tracking-wider text-orange-600">
                Recipient
              </Text>
              <Text className="mt-1 text-2xl font-bold text-slate-900">
                {friendTarget.target_user.display_name || 'Student'}
              </Text>

              <Text className="mt-6 text-xs font-semibold text-slate-700">Amount (INR)</Text>
              <TextInput
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="numeric"
                className="mt-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-lg font-bold text-slate-900"
              />

              <View className="mt-3 flex-row gap-2">
                {['20', '50', '100', '200'].map((preset) => (
                  <Pressable
                    key={preset}
                    onPress={() => setAmountText(preset)}
                    className="flex-1 items-center rounded-full border border-slate-200 py-2"
                  >
                    <Text className="text-xs font-bold text-slate-800">
                      {'\u20B9'}
                      {preset}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Pressable
                onPress={handleFriendRecharge}
                disabled={processing}
                className="mt-8 items-center justify-center rounded-full bg-orange-500 py-4"
              >
                {processing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text className="text-sm font-bold text-white">Pay with Razorpay</Text>
                )}
              </Pressable>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
