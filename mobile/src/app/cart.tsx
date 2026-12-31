import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Clock, Minus, Plus, Trash2 } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { createOrder, verifyOrderPayment } from '@/lib/api';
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

  const walletBalanceInr = Number(wallet?.wallet?.balance_inr ?? 0);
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

    if (paymentMethod === 'wallet' && walletBalanceInr < cartTotal) {
      setError('Insufficient wallet balance. Recharge your wallet or pay with Razorpay.');
      return;
    }

    if (paymentMethod === 'razorpay') {
      const razorpay = getRazorpayModule();
      if (!razorpay) {
        setError('Razorpay native SDK is unavailable in Expo Go. Use Wallet or a dev build.');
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
          amount: Number(res.data.amount || Math.round(cartTotal * 100)),
          name: 'Cafeteria CEV',
          order_id: rzpOrderId,
          prefill: {
            email: profile?.email || session.user.email || undefined,
            contact: profile?.phone || undefined,
            name: profile?.display_name || undefined,
          },
          theme: { color: '#F97316' },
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
    <SafeAreaView className="flex-1 bg-slate-50" edges={['top']}>
      <View className="flex-row items-center justify-between border-b border-slate-100 bg-white px-5 py-3.5">
        <View className="flex-row items-center gap-3">
          <Pressable
            onPress={() => router.back()}
            className="h-9 w-9 items-center justify-center rounded-full bg-slate-100"
          >
            <ArrowLeft size={18} color="#0F172A" />
          </Pressable>
          <Text className="text-lg font-bold text-slate-900">Your Cart</Text>
        </View>

        {cart.length > 0 ? (
          <Pressable
            onPress={() => void clearCart()}
            className="h-9 w-9 items-center justify-center rounded-full bg-red-50"
          >
            <Trash2 size={16} color="#DC2626" />
          </Pressable>
        ) : null}
      </View>

      {formattedTimer ? (
        <View className="mx-5 mt-3 flex-row items-center gap-2 rounded-full bg-orange-50 px-4 py-2 self-start">
          <Clock size={14} color="#EA580C" />
          <Text className="text-xs font-semibold text-orange-700">
            Items reserved for {formattedTimer}
          </Text>
        </View>
      ) : null}

      <ScrollView contentContainerClassName="px-5 pb-32 pt-3 gap-4">
        {cart.length === 0 ? (
          <View className="items-center rounded-3xl border border-slate-100 bg-white px-6 py-14">
            <Text className="text-base font-bold text-slate-900">Your cart is empty</Text>
            <Text className="mt-1 text-center text-xs text-slate-500">
              Add dishes from the menu to place an order.
            </Text>
            <Pressable
              onPress={() => router.replace('/(tabs)/menu')}
              className="mt-5 rounded-full bg-orange-500 px-6 py-3"
            >
              <Text className="text-xs font-bold text-white">Browse Menu</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
              {cart.map((c, idx) => (
                <View
                  key={c.item.id}
                  className={`flex-row items-center justify-between px-4 py-3.5 ${
                    idx > 0 ? 'border-t border-slate-100' : ''
                  }`}
                >
                  <View className="flex-1 pr-3">
                    <Text className="text-sm font-bold text-slate-900">{c.item.name}</Text>
                    <Text className="mt-0.5 text-xs text-slate-500">
                      {'\u20B9'}
                      {Number(c.item.price || 0).toFixed(0)} each
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2 rounded-full bg-slate-900 px-2 py-1">
                    <Pressable
                      onPress={() => void addToCart(c.item, -1)}
                      className="h-7 w-7 items-center justify-center rounded-full bg-white/15"
                    >
                      <Minus size={14} color="#FFFFFF" />
                    </Pressable>
                    <Text className="min-w-[16px] text-center text-xs font-bold text-white">
                      {c.quantity}
                    </Text>
                    <Pressable
                      onPress={() => void addToCart(c.item, 1)}
                      className="h-7 w-7 items-center justify-center rounded-full bg-orange-500"
                    >
                      <Plus size={14} color="#FFFFFF" />
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>

            <View className="rounded-2xl border border-slate-100 bg-white p-4 gap-2.5">
              <Text className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Payment Method
              </Text>

              <Pressable
                onPress={() => setPaymentMethod('wallet')}
                className={`flex-row items-center justify-between rounded-2xl border px-4 py-3.5 ${
                  paymentMethod === 'wallet'
                    ? 'border-orange-500 bg-orange-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <View>
                  <Text className="text-sm font-bold text-slate-900">Cafeteria Wallet</Text>
                  <Text className="text-xs text-slate-500">
                    Balance: {'\u20B9'}
                    {walletBalanceInr.toFixed(0)}
                  </Text>
                </View>
                <Text className="text-xs font-bold text-orange-600">No fees</Text>
              </Pressable>

              <Pressable
                onPress={() => setPaymentMethod('razorpay')}
                className={`flex-row items-center justify-between rounded-2xl border px-4 py-3.5 ${
                  paymentMethod === 'razorpay'
                    ? 'border-orange-500 bg-orange-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <View>
                  <Text className="text-sm font-bold text-slate-900">UPI / Razorpay</Text>
                  <Text className="text-xs text-slate-500">Requires native dev build</Text>
                </View>
              </Pressable>

              {isStaffTeaching ? (
                <Pressable
                  onPress={() => setPaymentMethod('pay_later')}
                  className={`flex-row items-center justify-between rounded-2xl border px-4 py-3.5 ${
                    paymentMethod === 'pay_later'
                      ? 'border-orange-500 bg-orange-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <View>
                    <Text className="text-sm font-bold text-slate-900">Faculty Pay Later</Text>
                    <Text className="text-xs text-slate-500">Settle dues from Profile</Text>
                  </View>
                </Pressable>
              ) : null}
            </View>

            {error ? (
              <View className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
                <Text className="text-xs font-medium text-red-700">{error}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {cart.length > 0 ? (
        <View className="absolute bottom-0 left-0 right-0 border-t border-slate-100 bg-white px-5 pb-6 pt-3">
          <View className="mb-3 flex-row items-center justify-between">
            <Text className="text-sm font-medium text-slate-500">Total Payable</Text>
            <Text className="text-xl font-bold text-slate-900">
              {'\u20B9'}
              {cartTotal.toFixed(0)}
            </Text>
          </View>
          <Pressable
            onPress={handleCheckout}
            disabled={submitting}
            className="items-center justify-center rounded-full bg-orange-500 py-4"
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text className="text-sm font-bold text-white">
                {session ? 'Place Order' : 'Sign In to Checkout'}
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
