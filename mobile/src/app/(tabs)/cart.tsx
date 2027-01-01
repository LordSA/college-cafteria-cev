import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Clock, Minus, Plus, Receipt, ShoppingBag, Trash2, UtensilsCrossed } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { createOrder, verifyOrderPayment } from '@/lib/api';
import { formatRupeesFromPaise } from '@/lib/format';
import { getRazorpayModule } from '@/lib/nativeBridges';
import type { PaymentMethod } from '@/types/api';

export default function CartScreen() {
  const router = useRouter();
  const {
    session,
    profile,
    cart,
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

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wallet');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const walletBalancePaise = Number(wallet?.wallet?.balance_paise ?? 0);
  const isStaffTeaching = ['faculty', 'staff', 'staff_t'].includes(
    profile?.approved_account_type || profile?.account_type || ''
  );

  const formattedTimer = useMemo(() => {
    if (cartSecondsLeft === null) return null;
    const mins = Math.floor(cartSecondsLeft / 60);
    const secs = cartSecondsLeft % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }, [cartSecondsLeft]);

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
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomLeftRadius: 28, borderBottomRightRadius: 28, backgroundColor: '#FF5200', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}>
          <View>
            <Text style={{ fontSize: 20, fontWeight: '900', color: '#FFFFFF' }}>Cart</Text>
            <Text style={{ fontSize: 11, fontWeight: '600', color: '#FFEDD5' }}>
              {cart.reduce((a, b) => a + b.quantity, 0)} items
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => router.push('/orders')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9999, backgroundColor: '#FFFFFF', paddingHorizontal: 14, paddingVertical: 8 }}
            >
              <Receipt size={14} color="#1C1917" />
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#1C1917' }}>Orders</Text>
            </Pressable>

            {cart.length > 0 ? (
              <Pressable
                onPress={() => void clearCart()}
                style={{ width: 36, height: 36, borderRadius: 9999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
              >
                <Trash2 size={16} color="#DC2626" />
              </Pressable>
            ) : null}
          </View>
        </View>

        {formattedTimer ? (
          <View style={{ marginHorizontal: 16, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', borderRadius: 9999, backgroundColor: '#FFF7ED', paddingHorizontal: 16, paddingVertical: 8 }}>
            <Clock size={14} color="#FF5200" />
            <Text style={{ fontSize: 12, fontWeight: '600', color: '#C2410C' }}>
              Items reserved for {formattedTimer}
            </Text>
          </View>
        ) : null}

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 160, gap: 16 }}>
          {cart.length === 0 ? (
            <View style={{ alignItems: 'center', borderRadius: 24, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#D6D3D1', backgroundColor: '#FFFFFF', paddingHorizontal: 24, paddingVertical: 44 }}>
              <View style={{ width: 64, height: 64, borderRadius: 9999, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                <ShoppingBag size={28} color="#FF5200" />
              </View>
              <Text style={{ marginTop: 16, fontSize: 17, fontWeight: '800', color: '#1C1917' }}>
                Your cart is empty
              </Text>
              <Text style={{ marginTop: 6, textAlign: 'center', fontSize: 12, lineHeight: 18, color: '#78716C' }}>
                Looks like you have no items in your cart. Check today's fresh canteen menu!
              </Text>
              <Pressable
                onPress={() => router.replace('/(tabs)/menu')}
                style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9999, backgroundColor: '#FF5200', paddingHorizontal: 24, paddingVertical: 13 }}
              >
                <UtensilsCrossed size={15} color="#FFFFFF" />
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#FFFFFF' }}>Browse Menu</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/orders')}
                style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', paddingHorizontal: 24, paddingVertical: 12 }}
              >
                <Receipt size={15} color="#44403C" />
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#44403C' }}>My Orders</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={{ overflow: 'hidden', borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF' }}>
                {cart.map((c, idx) => (
                  <View
                    key={c.item.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 16,
                      paddingVertical: 14,
                      borderTopWidth: idx > 0 ? 1 : 0,
                      borderTopColor: '#F5F5F4',
                    }}
                  >
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#1C1917' }}>
                        {c.item.name}
                      </Text>
                      <Text style={{ marginTop: 2, fontSize: 12, fontWeight: '600', color: '#78716C' }}>
                        {'\u20B9'}
                        {formatRupeesFromPaise(c.item.price, 0)} each {'\u2022'} {'\u20B9'}
                        {formatRupeesFromPaise(Number(c.item.price || 0) * c.quantity, 0)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9999, backgroundColor: '#17181F', paddingHorizontal: 8, paddingVertical: 4 }}>
                      <Pressable
                        onPress={() => void addToCart(c.item, -1)}
                        style={{ width: 28, height: 28, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Minus size={14} color="#FFFFFF" />
                      </Pressable>
                      <Text style={{ minWidth: 16, textAlign: 'center', fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>
                        {c.quantity}
                      </Text>
                      <Pressable
                        onPress={() => void addToCart(c.item, 1)}
                        style={{ width: 28, height: 28, borderRadius: 9999, backgroundColor: '#FF5200', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Plus size={14} color="#FFFFFF" />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>

              <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 20, gap: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#1C1917' }}>Payment Method</Text>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#78716C' }}>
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
                    borderWidth: 1,
                    borderColor: paymentMethod === 'razorpay' ? '#FF5200' : '#E7E5E4',
                    backgroundColor: paymentMethod === 'razorpay' ? '#FFF7ED' : '#FFFFFF',
                    paddingHorizontal: 16,
                    paddingVertical: 14,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#1C1917' }}>Online Payment</Text>
                  <View style={{ borderRadius: 9999, backgroundColor: '#FFEDD5', paddingHorizontal: 10, paddingVertical: 2 }}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#FF5200' }}>UPI / Cards</Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => setPaymentMethod('wallet')}
                  style={{
                    borderRadius: 24,
                    borderWidth: 1,
                    borderColor: paymentMethod === 'wallet' ? '#FF5200' : '#E7E5E4',
                    backgroundColor: paymentMethod === 'wallet' ? '#FFF7ED' : '#FFFFFF',
                    paddingHorizontal: 16,
                    paddingVertical: 14,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#1C1917' }}>Cafeteria Wallet</Text>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#292524' }}>
                      {'\u20B9'}
                      {formatRupeesFromPaise(walletBalancePaise, 2)}
                    </Text>
                  </View>
                  {walletBalancePaise < cartTotal ? (
                    <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 11, color: '#E11D48' }}>
                        Insufficient balance for {'\u20B9'}
                        {formatRupeesFromPaise(cartTotal, 2)}.
                      </Text>
                      <Pressable onPress={() => router.push('/wallet')}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#FF5200' }}>
                          Recharge Wallet
                        </Text>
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
                      borderWidth: 1,
                      borderColor: paymentMethod === 'pay_later' ? '#FF5200' : '#E7E5E4',
                      backgroundColor: paymentMethod === 'pay_later' ? '#FFF7ED' : '#FFFFFF',
                      paddingHorizontal: 16,
                      paddingVertical: 14,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#1C1917' }}>Faculty Pay Later</Text>
                    <Text style={{ fontSize: 11, color: '#78716C' }}>Settle dues from Profile</Text>
                  </Pressable>
                ) : null}
              </View>

              {error ? (
                <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', paddingHorizontal: 16, paddingVertical: 12 }}>
                  <Text style={{ fontSize: 12, fontWeight: '500', color: '#BE123C' }}>{error}</Text>
                </View>
              ) : null}

              <Pressable
                onPress={handleCheckout}
                disabled={submitting}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 9999, backgroundColor: '#FF5200', paddingHorizontal: 24, paddingVertical: 16 }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#FFFFFF' }}>
                  {submitting ? 'Placing Order...' : 'Place Order'}
                </Text>
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#FFFFFF' }}>
                    {'\u20B9'}
                    {formatRupeesFromPaise(cartTotal, 0)}
                  </Text>
                )}
              </Pressable>
            </>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
