import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { ArrowLeft, Camera, QrCode, RefreshCw, X } from 'lucide-react-native';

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
    if (!session?.access_token) {
      void refreshWallet();
      return;
    }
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
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FF5200' }} edges={['top']}>
      <View style={{ flex: 1, backgroundColor: '#FAFAF9' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomLeftRadius: 28, borderBottomRightRadius: 28, backgroundColor: '#FF5200', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable
              onPress={() => router.back()}
              style={{ width: 44, height: 44, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}
            >
              <ArrowLeft size={20} color="#FFFFFF" />
            </Pressable>
            <View>
              <Text style={{ fontSize: 24, fontWeight: '900', color: '#FFFFFF' }}>Wallet</Text>
              <Text style={{ fontSize: 14, fontWeight: '600', color: '#FFEDD5' }}>
                Pay for orders without cash
              </Text>
            </View>
          </View>

          <Pressable
            onPress={handleRefreshQr}
            disabled={refreshingQr}
            style={{ width: 44, height: 44, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}
          >
            <RefreshCw size={19} color="#FFFFFF" />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 56, gap: 18 }}
          refreshControl={
            <RefreshControl
              refreshing={walletLoading}
              onRefresh={() => void refreshWallet()}
              tintColor="#FF5200"
            />
          }
        >
          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 22 }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#78716C' }}>
              Available balance
            </Text>
            <Text style={{ marginTop: 6, fontSize: 38, fontWeight: '900', color: '#1C1917' }}>
              {'\u20B9'}
              {formatRupeesFromPaise(wallet?.wallet?.balance_paise, 2)}
            </Text>
            <Text style={{ marginTop: 8, fontSize: 13, lineHeight: 19, color: '#78716C' }}>
              Closed-loop prepaid credit redeemable inside Cafeteria CEV. Non-withdrawable.
            </Text>
          </View>

          <View style={{ alignItems: 'center', borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 22 }}>
            <Text style={{ alignSelf: 'flex-start', fontSize: 16, fontWeight: '700', color: '#1C1917', marginBottom: 16 }}>
              Show this to add money
            </Text>

            {qrPayload ? (
              <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 18 }}>
                <QRCode
                  value={qrPayload}
                  size={210}
                  quietZone={16}
                  backgroundColor="#FFFFFF"
                  color="#1C1917"
                />
              </View>
            ) : (
              <View style={{ width: 210, height: 210, borderRadius: 24, backgroundColor: '#FAFAF9', alignItems: 'center', justifyContent: 'center' }}>
                <QrCode size={44} color="#A8A29E" />
                <Text style={{ marginTop: 10, fontSize: 14, color: '#78716C' }}>
                  Pull to refresh QR
                </Text>
              </View>
            )}
            <Text style={{ marginTop: 14, textAlign: 'center', fontSize: 13, lineHeight: 19, color: '#78716C' }}>
              Pay cash at the counter, or let a friend scan it to top you up online.
            </Text>
          </View>

          <Pressable
            onPress={openFriendScanner}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', paddingVertical: 16 }}
          >
            <Camera size={20} color="#FF5200" />
            <Text style={{ fontSize: 16, fontWeight: '700', color: '#1C1917' }}>
              Recharge a friend
            </Text>
          </Pressable>

          {feedback ? (
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#FED7AA', backgroundColor: '#FFF7ED', paddingHorizontal: 16, paddingVertical: 14 }}>
              <Text style={{ fontSize: 14, fontWeight: '500', color: '#9A3412' }}>{feedback}</Text>
            </View>
          ) : null}
        </ScrollView>
      </View>

      <Modal visible={scannerOpen} animationType="slide" onRequestClose={() => setScannerOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#17181F' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16 }}>
            <Text style={{ fontSize: 19, fontWeight: '700', color: '#FFFFFF' }}>
              {friendTarget ? 'Confirm Friend Top-up' : 'Scan Friend Wallet QR'}
            </Text>
            <Pressable
              onPress={() => setScannerOpen(false)}
              style={{ width: 42, height: 42, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          {!friendTarget ? (
            <View style={{ flex: 1, overflow: 'hidden', borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: '#000000' }}>
              <CameraView
                style={{ flex: 1 }}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={(result) => void handleBarcodeScanned(result.data)}
              />
            </View>
          ) : (
            <View style={{ flex: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: '#FFFFFF', padding: 24 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', letterSpacing: 1, color: '#FF5200' }}>
                RECIPIENT
              </Text>
              <Text style={{ marginTop: 4, fontSize: 25, fontWeight: '800', color: '#1C1917' }}>
                {friendTarget.target_user.display_name || 'Student'}
              </Text>

              <Text style={{ marginTop: 24, fontSize: 14, fontWeight: '600', color: '#44403C' }}>
                Amount (INR)
              </Text>
              <TextInput
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="numeric"
                style={{ marginTop: 8, borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 18, paddingVertical: 15, fontSize: 20, fontWeight: '700', color: '#1C1917' }}
              />

              <View style={{ marginTop: 14, flexDirection: 'row', gap: 10 }}>
                {['50', '100', '200', '500'].map((preset) => (
                  <Pressable
                    key={preset}
                    onPress={() => setAmountText(preset)}
                    style={{ flex: 1, alignItems: 'center', borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', paddingVertical: 10 }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#292524' }}>
                      {'\u20B9'}
                      {preset}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Pressable
                onPress={handleFriendRecharge}
                disabled={processing}
                style={{ marginTop: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 9999, backgroundColor: '#FF5200', paddingVertical: 17 }}
              >
                {processing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ fontSize: 16, fontWeight: '700', color: '#FFFFFF' }}>
                    Pay with Razorpay
                  </Text>
                )}
              </Pressable>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
