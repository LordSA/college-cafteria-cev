import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { ArrowLeft } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { fetchOrderReceipt } from '@/lib/api';
import {
  formatPickupCode,
  formatRupeesFromPaise,
  getPaymentLabel,
  resolveOrderStage,
} from '@/lib/format';
import type { Order } from '@/types/api';

export default function OrderDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useApp();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReceipt = useCallback(async () => {
    if (!session?.access_token || !id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchOrderReceipt(session.access_token, id);
      if (!res.success || !res.data) {
        setError(res.error?.message || 'Could not load order details.');
        return;
      }
      setOrder(res.data);
    } finally {
      setLoading(false);
    }
  }, [id, session?.access_token]);

  useEffect(() => {
    void loadReceipt();
  }, [loadReceipt]);

  const items = order?.items ?? order?.order_items ?? [];
  const qrValue = order?.qr_verification_token || order?.order_number || '';
  const stage = order ? resolveOrderStage(order) : 'ORDER_PLACED';
  const isCollected = stage === 'COLLECTED';
  const isCancelled = stage === 'CANCELLED';
  const totalPaise = Number(order?.total ?? order?.total_amount ?? 0);

  return (
    <SafeAreaView className="flex-1 bg-[#FF5200]" edges={['top']}>
      <View className="flex-1 bg-[#FAFAF9]">
        <View className="flex-row items-center gap-3.5 rounded-b-[2rem] bg-[#FF5200] px-5 pb-5 pt-3">
          <Pressable
            onPress={() => router.back()}
            className="h-11 w-11 items-center justify-center rounded-full bg-white/20"
          >
            <ArrowLeft size={20} color="#FFFFFF" />
          </Pressable>
          <View>
            <Text className="text-2xl font-black text-white">Pickup Token</Text>
            {order ? (
              <Text className="text-sm font-medium text-orange-100">{order.order_number}</Text>
            ) : null}
          </View>
        </View>

        {loading && !order ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color="#FF5200" />
          </View>
        ) : error && !order ? (
          <View className="flex-1 items-center justify-center px-6">
            <Text className="text-sm font-medium text-rose-600">{error}</Text>
          </View>
        ) : order ? (
          <ScrollView
            contentContainerClassName="px-4 pb-12 pt-4 gap-4"
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={() => void loadReceipt()}
                tintColor="#FF5200"
              />
            }
          >
            <View className="items-center rounded-3xl border border-stone-200/70 bg-white p-6">
              <View
                className={`rounded-full px-4 py-1.5 ${
                  isCollected
                    ? 'bg-emerald-50'
                    : isCancelled
                      ? 'bg-rose-50'
                      : 'bg-orange-50'
                }`}
              >
                <Text
                  className={`text-sm font-bold uppercase tracking-wider ${
                    isCollected
                      ? 'text-emerald-700'
                      : isCancelled
                        ? 'text-rose-700'
                        : 'text-[#FF5200]'
                  }`}
                >
                  {stage.replace('_', ' ')}
                </Text>
              </View>

              <Text className="mt-3 text-4xl font-black text-stone-900">
                {formatPickupCode(order.order_number)}
              </Text>
              <Text className="mt-1.5 text-sm font-medium text-stone-500">
                {order.order_number} {'\u2022'} {getPaymentLabel(order.payment_method)}
              </Text>

              {qrValue && !isCollected && !isCancelled && !order.is_expired ? (
                <View className="mt-5 rounded-3xl border border-stone-200 bg-white p-5">
                  <QRCode
                    value={qrValue}
                    size={204}
                    quietZone={16}
                    backgroundColor="#FFFFFF"
                    color="#1C1917"
                  />
                </View>
              ) : (
                <View className="mt-4 rounded-2xl bg-stone-100 px-5 py-3.5">
                  <Text className="text-sm font-semibold text-stone-600">
                    {isCollected
                      ? 'Order collected at counter. QR pass is no longer active.'
                      : isCancelled
                        ? 'Order cancelled.'
                        : 'QR pass is no longer active.'}
                  </Text>
                </View>
              )}
            </View>

            <View className="rounded-3xl border border-stone-200/70 bg-white p-5">
              <Text className="mb-3 text-sm font-bold uppercase tracking-wider text-stone-400">
                Receipt Items
              </Text>
              {items.map((item, idx) => {
                const linePaise = Number(
                  item.line_total ?? item.total_price ?? Number(item.unit_price || 0) * item.quantity
                );
                return (
                  <View
                    key={`${item.menu_item_id}-${idx}`}
                    className={`flex-row items-center justify-between py-3.5 ${
                      idx > 0 ? 'border-t border-stone-100' : ''
                    }`}
                  >
                    <Text className="flex-1 text-sm font-semibold text-stone-900">
                      <Text className="font-bold text-[#FF5200]">{item.quantity} {'\u00D7'} </Text>
                      {item.item_name || item.name || 'Item'}{' '}
                      <Text className="text-stone-400">
                        ({'\u20B9'}
                        {formatRupeesFromPaise(item.unit_price, 0)})
                      </Text>
                    </Text>
                    <Text className="text-sm font-bold text-stone-900">
                      {'\u20B9'}
                      {formatRupeesFromPaise(linePaise, 0)}
                    </Text>
                  </View>
                );
              })}

              <View className="mt-2 flex-row items-center justify-between border-t border-stone-200 pt-3.5">
                <Text className="text-base font-black text-stone-900">Total Paid</Text>
                <Text className="text-2xl font-extrabold text-[#FF5200]">
                  {'\u20B9'}
                  {formatRupeesFromPaise(totalPaise, 0)}
                </Text>
              </View>
            </View>
          </ScrollView>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
