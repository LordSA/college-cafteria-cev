import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { ArrowLeft, QrCode, RefreshCw, ScanLine, X } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { createFriendTopupOrder, refreshWalletQr, verifyFriendQr } from '@/lib/api';
import { formatRupeesFromPaise } from '@/lib/format';
import { getRazorpayModule } from '@/lib/nativeBridges';
import type { FriendQrVerifyResponse } from '@/types/api';

export default function WalletScreen() {
  const router = useRouter();
  const { session, profile, wallet, walletLoading, refreshWallet } = useApp();

  const [refreshingQr, setRefreshingQr] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [friendTarget, setFriendTarget] = useState<FriendQrVerifyResponse | null>(null);
  const [amountText, setAmountText] = useState('100');
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const qrPayload = wallet?.qr_token || '';

  const handleRefreshQr = async () => {
    if (!session?.access_token) return;
    setRefreshingQr(true);
    try {
      await refreshWalletQr(session.access_token);
      await refreshWallet();
    } finally {
      setRefreshingQr(false);
    }
  };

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
    const cleaned = data.trim();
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
        theme: { color: '#FF5200' },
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

  return (
    <SafeAreaView className="flex-1 bg-[#FF5200]" edges={['top']}>
      <View className="flex-1 bg-[#FAFAF9]">
        <View className="flex-row items-center gap-3 rounded-b-[2rem] bg-[#FF5200] px-5 pb-4 pt-2.5">
          <Pressable
            onPress={() => router.back()}
            className="h-9 w-9 items-center justify-center rounded-full bg-white/20"
          >
            <ArrowLeft size={18} color="#FFFFFF" />
          </Pressable>
          <Text className="text-lg font-black text-white">Cafeteria Wallet</Text>
        </View>

        <ScrollView
          contentContainerClassName="px-4 pb-12 pt-4 gap-4"
          refreshControl={
            <RefreshControl
              refreshing={walletLoading}
              onRefresh={() => void refreshWallet()}
              tintColor="#FF5200"
            />
          }
        >
          <View className="rounded-3xl bg-[#17181F] p-6">
            <Text className="text-xs font-semibold uppercase tracking-wider text-orange-400">
              Cafeteria Balance
            </Text>
            <Text className="mt-2 text-4xl font-bold text-white">
              {'\u20B9'}
              {formatRupeesFromPaise(wallet?.wallet?.balance_paise, 2)}
            </Text>
            <Text className="mt-2 text-xs text-stone-400">
              Closed-loop prepaid meal credit redeemable only at Cafeteria CEV. Non-withdrawable.
            </Text>
          </View>

          <View className="items-center rounded-3xl border border-stone-200/70 bg-white p-5">
            <View className="mb-4 w-full flex-row items-center justify-between">
              <View>
                <Text className="text-base font-bold text-stone-900">Your Wallet QR</Text>
                <Text className="text-xs text-stone-500">
                  Scan at the counter or by a friend to top up
                </Text>
              </View>
              <Pressable
                onPress={handleRefreshQr}
                disabled={refreshingQr}
                className="h-9 w-9 items-center justify-center rounded-full bg-stone-100"
              >
                <RefreshCw size={15} color="#1C1917" />
              </Pressable>
            </View>

            {qrPayload ? (
              <View className="rounded-3xl border border-stone-200 bg-white p-4">
                <QRCode
                  value={qrPayload}
                  size={192}
                  quietZone={16}
                  backgroundColor="#FFFFFF"
                  color="#1C1917"
                />
              </View>
            ) : (
              <View className="h-52 w-52 items-center justify-center rounded-3xl bg-stone-50">
                <QrCode size={40} color="#A8A29E" />
                <Text className="mt-2 text-xs text-stone-500">Pull to refresh QR</Text>
              </View>
            )}
          </View>

          <Pressable
            onPress={openFriendScanner}
            className="flex-row items-center justify-center gap-2 rounded-full bg-[#FF5200] py-4"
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
      </View>

      <Modal visible={scannerOpen} animationType="slide" onRequestClose={() => setScannerOpen(false)}>
        <SafeAreaView className="flex-1 bg-[#17181F]">
          <View className="flex-row items-center justify-between px-5 py-4">
            <Text className="text-base font-bold text-white">
              {friendTarget ? 'Confirm Friend Top-up' : 'Scan Friend Wallet QR'}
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
              <Text className="text-xs font-bold uppercase tracking-wider text-[#FF5200]">
                Recipient
              </Text>
              <Text className="mt-1 text-2xl font-bold text-stone-900">
                {friendTarget.target_user.display_name || 'Student'}
              </Text>

              <Text className="mt-6 text-xs font-semibold text-stone-700">Amount (INR)</Text>
              <TextInput
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="numeric"
                className="mt-2 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3.5 text-lg font-bold text-stone-900"
              />

              <View className="mt-3 flex-row gap-2">
                {['50', '100', '200', '500'].map((preset) => (
                  <Pressable
                    key={preset}
                    onPress={() => setAmountText(preset)}
                    className="flex-1 items-center rounded-full border border-stone-200 py-2"
                  >
                    <Text className="text-xs font-bold text-stone-800">
                      {'\u20B9'}
                      {preset}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Pressable
                onPress={handleFriendRecharge}
                disabled={processing}
                className="mt-8 items-center justify-center rounded-full bg-[#FF5200] py-4"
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
