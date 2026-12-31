import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { ArrowLeft } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { fetchOrderReceipt } from '@/lib/api';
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
  const isCollected = order?.status === 'collected';

  return (
    <SafeAreaView className="flex-1 bg-slate-50" edges={['top']}>
      <View className="flex-row items-center gap-3 border-b border-slate-100 bg-white px-5 py-3.5">
        <Pressable
          onPress={() => router.back()}
          className="h-9 w-9 items-center justify-center rounded-full bg-slate-100"
        >
          <ArrowLeft size={18} color="#0F172A" />
        </Pressable>
        <Text className="text-lg font-bold text-slate-900">Pickup Token</Text>
      </View>

      {loading && !order ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#F97316" />
        </View>
      ) : error && !order ? (
        <View className="flex-1 items-center justify-center px-6">
          <Text className="text-sm font-medium text-red-600">{error}</Text>
        </View>
      ) : order ? (
        <ScrollView
          contentContainerClassName="px-5 pb-12 pt-4 gap-4"
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={() => void loadReceipt()} tintColor="#F97316" />
          }
        >
          <View className="items-center rounded-3xl border border-slate-100 bg-white p-6">
            <Text className="text-xs font-bold uppercase tracking-wider text-orange-600">
              {order.status}
            </Text>
            <Text className="mt-1 text-2xl font-bold text-slate-900">{order.order_number}</Text>

            {qrValue && !isCollected && !order.is_expired ? (
              <View className="mt-5 rounded-3xl border border-slate-200 bg-white p-4">
                <QRCode value={qrValue} size={184} quietZone={16} backgroundColor="#FFFFFF" color="#0F172A" />
              </View>
            ) : (
              <View className="mt-4 rounded-2xl bg-slate-100 px-4 py-3">
                <Text className="text-xs font-semibold text-slate-600">
                  {isCollected ? 'Order collected at counter.' : 'QR token is inactive.'}
                </Text>
              </View>
            )}
          </View>

          <View className="rounded-2xl border border-slate-100 bg-white p-4">
            <Text className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
              Receipt Items
            </Text>
            {items.map((item, idx) => (
              <View
                key={`${item.menu_item_id}-${idx}`}
                className={`flex-row items-center justify-between py-2.5 ${
                  idx > 0 ? 'border-t border-slate-100' : ''
                }`}
              >
                <Text className="flex-1 text-sm font-medium text-slate-900">
                  {item.quantity}x {item.item_name || item.name || 'Item'}
                </Text>
                <Text className="text-sm font-bold text-slate-900">
                  {'\u20B9'}
                  {Number(item.total_price ?? Number(item.unit_price || 0) * item.quantity).toFixed(0)}
                </Text>
              </View>
            ))}

            <View className="mt-3 flex-row items-center justify-between border-t border-slate-200 pt-3">
              <Text className="text-sm font-bold text-slate-900">Total</Text>
              <Text className="text-lg font-bold text-orange-600">
                {'\u20B9'}
                {Number(order.total_amount || 0).toFixed(0)}
              </Text>
            </View>
          </View>
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}
