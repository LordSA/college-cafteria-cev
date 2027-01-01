import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Clock, CreditCard, Minus, Plus, UtensilsCrossed, Wallet } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { createOrder, verifyOrderPayment } from '@/lib/api';
import { formatRupeesFromPaise } from '@/lib/format';
import { getRazorpayModule } from '@/lib/nativeBridges';
import type { PaymentMethod } from '@/types/api';

export default function CheckoutScreen() {
  const router = useRouter();
  const {
    session,
    profile,
    cart,
    cartCount,
    cartTotal,
    cartSecondsLeft,
    sessionId,
    wallet,
    storeStatus,
    addToCart,
    clearCart,
    pauseReservation,
    resumeReservation,
    refreshWallet,
  } = useApp();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('razorpay');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const walletBalancePaise = Number(wallet?.wallet?.balance_paise ?? 0);
  const isStaffTeaching = ['faculty', 'staff', 'staff_t'].includes(
    profile?.approved_account_type || profile?.account_type || ''
  );

  const formattedTimer = useMemo(() => {
    if (cartSecondsLeft === null) return '05:00';
    const mins = Math.floor(cartSecondsLeft / 60);
    const secs = cartSecondsLeft % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }, [cartSecondsLeft]);

  const firstName = (profile?.display_name || session?.user?.email?.split('@')[0] || 'Student').split(' ')[0];

  const handleCheckout = async () => {
    setError(null);
    if (!session?.access_token) {
      router.push('/(auth)/login');
      return;
    }
    if (!storeStatus.is_open) {
      setError(storeStatus.message || 'Canteen is currently closed.');
      return;
    }
    if (cart.length === 0) return;

    if (paymentMethod === 'wallet' && walletBalancePaise < cartTotal) {
      setError(
        `Insufficient wallet balance for \u20B9${formatRupeesFromPaise(cartTotal, 2)}. Recharge your wallet or use Online Payment.`
      );
      return;
    }

    if (paymentMethod === 'razorpay') {
      const razorpay = getRazorpayModule();
      if (!razorpay) {
        setError('Razorpay native SDK is unavailable in Expo Go. Use Cafeteria Wallet or a dev build.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `mob_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const res = await createOrder(session.access_token, {
        items: cart.map((c) => ({ menu_item_id: c.item.id, quantity: c.quantity })),
        payment_method: paymentMethod,
        idempotency_key: idempotencyKey,
        session_id: sessionId,
      });

      if (!res.success || !res.data) {
        setError(res.error?.message || 'Could not place order.');
        return;
      }

      if (paymentMethod === 'wallet' || paymentMethod === 'pay_later') {
        const createdId = res.data.id;
        await clearCart();
        await refreshWallet();
        router.replace(`/order/${createdId}`);
        return;
      }

      const razorpay = getRazorpayModule();
      if (!razorpay) {
        setError('Razorpay native SDK is unavailable in Expo Go.');
        return;
      }

      const keyId = res.data.razorpay_key_id || res.data.key_id || '';
      const rzpOrderId = res.data.razorpay_order_id || '';
      if (!keyId || !rzpOrderId) {
        setError('Missing Razorpay order details from server.');
        return;
      }

      await pauseReservation();
      try {
        const paymentResult = await razorpay.open({
          description: 'Cafeteria CEV Order',
          currency: res.data.currency || 'INR',
          key: keyId,
          amount: Number(res.data.amount || cartTotal),
          name: 'Cafeteria CEV',
          order_id: rzpOrderId,
          prefill: {
            email: profile?.email || session.user.email || undefined,
            contact: profile?.phone || undefined,
            name: profile?.display_name || undefined,
          },
          theme: { color: '#FF5200' },
        });

        const verifyRes = await verifyOrderPayment(session.access_token, {
          order_id: res.data.order_id || res.data.id,
          razorpay_order_id: paymentResult.razorpay_order_id,
          razorpay_payment_id: paymentResult.razorpay_payment_id,
          razorpay_signature: paymentResult.razorpay_signature,
        });

        if (!verifyRes.success || !verifyRes.data) {
          setError(verifyRes.error?.message || 'Payment verification failed.');
          await resumeReservation();
          return;
        }

        const verifiedId = verifyRes.data.id || res.data.order_id || res.data.id;
        await clearCart();
        router.replace(`/order/${verifiedId}`);
      } catch {
        await resumeReservation();
        setError('Payment was cancelled or failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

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
            <Text style={{ fontSize: 24, fontWeight: '900', color: '#FFFFFF' }}>Checkout</Text>
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#FFEDD5' }}>
              {firstName} {'\u2022'} {cartCount} {cartCount === 1 ? 'item' : 'items'}
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 150, gap: 16 }}>
          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F5F5F4' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Clock size={17} color="#78716C" />
                <Text style={{ fontSize: 14, fontWeight: '600', color: '#57534E' }}>
                  Held for you, then released
                </Text>
              </View>
              <Text style={{ fontSize: 14, fontWeight: '800', color: '#1C1917' }}>{formattedTimer}</Text>
            </View>

            {cart.map((c, idx) => (
              <View
                key={c.item.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 18,
                  paddingVertical: 16,
                  borderTopWidth: idx > 0 ? 1 : 0,
                  borderTopColor: '#F5F5F4',
                }}
              >
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingRight: 10 }}>
                  {c.item.image_url ? (
                    <Image
                      source={{ uri: c.item.image_url }}
                      style={{ width: 60, height: 60, borderRadius: 14, backgroundColor: '#F5F5F4' }}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={{ width: 60, height: 60, borderRadius: 14, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                      <UtensilsCrossed size={22} color="#FF5200" />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '800', color: '#1C1917' }}>
                      {c.item.name}
                    </Text>
                    <Text style={{ marginTop: 3, fontSize: 15, fontWeight: '600', color: '#78716C' }}>
                      {'\u20B9'}
                      {formatRupeesFromPaise(c.item.price, 0)}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 9999, backgroundColor: '#FFF7ED', borderWidth: 1, borderColor: '#FED7AA', paddingHorizontal: 7, paddingVertical: 5 }}>
                  <Pressable
                    onPress={() => void addToCart(c.item, -1)}
                    style={{ width: 34, height: 34, borderRadius: 9999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Minus size={16} color="#1C1917" />
                  </Pressable>
                  <Text style={{ minWidth: 18, textAlign: 'center', fontSize: 15, fontWeight: '800', color: '#1C1917' }}>
                    {c.quantity}
                  </Text>
                  <Pressable
                    onPress={() => void addToCart(c.item, 1)}
                    style={{ width: 34, height: 34, borderRadius: 9999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Plus size={16} color="#1C1917" />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>

          <Pressable
            onPress={() => router.replace('/(tabs)/menu')}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', paddingVertical: 16 }}
          >
            <Plus size={18} color="#1C1917" />
            <Text style={{ fontSize: 15, fontWeight: '700', color: '#1C1917' }}>Add more dishes</Text>
          </Pressable>

          <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 20, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#1C1917' }}>Payment Method</Text>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#78716C' }}>
                Service Fee: {'\u20B9'}0
              </Text>
            </View>

            <Pressable
              onPress={() => setPaymentMethod('razorpay')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderRadius: 9999,
                borderWidth: 1.5,
                borderColor: paymentMethod === 'razorpay' ? '#FF5200' : '#E7E5E4',
                backgroundColor: paymentMethod === 'razorpay' ? '#FFF7ED' : '#FFFFFF',
                paddingHorizontal: 18,
                paddingVertical: 16,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 20, height: 20, borderRadius: 9999, borderWidth: 2, borderColor: paymentMethod === 'razorpay' ? '#2563EB' : '#A8A29E', alignItems: 'center', justifyContent: 'center' }}>
                  {paymentMethod === 'razorpay' ? <View style={{ width: 10, height: 10, borderRadius: 9999, backgroundColor: '#2563EB' }} /> : null}
                </View>
                <CreditCard size={18} color="#FF5200" />
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#1C1917' }}>Online Payment</Text>
              </View>
              <View style={{ borderRadius: 9999, backgroundColor: '#FFEDD5', paddingHorizontal: 12, paddingVertical: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#FF5200' }}>UPI / Cards</Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => setPaymentMethod('wallet')}
              style={{
                borderRadius: 24,
                borderWidth: 1.5,
                borderColor: paymentMethod === 'wallet' ? '#FF5200' : '#E7E5E4',
                backgroundColor: paymentMethod === 'wallet' ? '#FFF7ED' : '#FFFFFF',
                paddingHorizontal: 18,
                paddingVertical: 16,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 20, height: 20, borderRadius: 9999, borderWidth: 2, borderColor: paymentMethod === 'wallet' ? '#2563EB' : '#A8A29E', alignItems: 'center', justifyContent: 'center' }}>
                    {paymentMethod === 'wallet' ? <View style={{ width: 10, height: 10, borderRadius: 9999, backgroundColor: '#2563EB' }} /> : null}
                  </View>
                  <Wallet size={18} color="#FF5200" />
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#1C1917' }}>Cafeteria Wallet</Text>
                </View>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#1C1917' }}>
                  {'\u20B9'}
                  {formatRupeesFromPaise(walletBalancePaise, 2)}
                </Text>
              </View>
              {walletBalancePaise < cartTotal ? (
                <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 32 }}>
                  <Text style={{ fontSize: 13, color: '#E11D48' }}>
                    Insufficient balance for {'\u20B9'}
                    {formatRupeesFromPaise(cartTotal, 2)}.
                  </Text>
                  <Pressable onPress={() => router.push('/wallet')}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: '#FF5200' }}>Recharge Wallet</Text>
                  </Pressable>
                </View>
              ) : null}
            </Pressable>

            {isStaffTeaching ? (
              <Pressable
                onPress={() => setPaymentMethod('pay_later')}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderRadius: 9999,
                  borderWidth: 1.5,
                  borderColor: paymentMethod === 'pay_later' ? '#FF5200' : '#E7E5E4',
                  backgroundColor: paymentMethod === 'pay_later' ? '#FFF7ED' : '#FFFFFF',
                  paddingHorizontal: 18,
                  paddingVertical: 16,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#1C1917' }}>Faculty Pay Later</Text>
                <Text style={{ fontSize: 13, color: '#78716C' }}>Settle dues from Profile</Text>
              </Pressable>
            ) : null}
          </View>

          {error ? (
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', paddingHorizontal: 16, paddingVertical: 14 }}>
              <Text style={{ fontSize: 14, fontWeight: '500', color: '#BE123C' }}>{error}</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={{ position: 'absolute', bottom: 14, left: 14, right: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 9999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E7E5E4', paddingHorizontal: 22, paddingVertical: 13, elevation: 10 }}>
          <View>
            <Text style={{ fontSize: 13, fontWeight: '600', color: '#78716C' }}>Total</Text>
            <Text style={{ fontSize: 23, fontWeight: '900', color: '#1C1917' }}>
              {'\u20B9'}
              {formatRupeesFromPaise(cartTotal, 0)}
            </Text>
          </View>
          <Pressable
            onPress={handleCheckout}
            disabled={submitting}
            style={{ borderRadius: 9999, backgroundColor: '#FF5200', paddingHorizontal: 32, paddingVertical: 15 }}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={{ fontSize: 16, fontWeight: '800', color: '#FFFFFF' }}>
                Pay {'\u20B9'}
                {formatRupeesFromPaise(cartTotal, 0)}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
