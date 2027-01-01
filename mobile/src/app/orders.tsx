import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronRight } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { fetchMyOrders } from '@/lib/api';
import {
  formatPickupCode,
  formatRupeesFromPaise,
  formatShortOrderDate,
  resolveOrderStage,
} from '@/lib/format';
import type { Order } from '@/types/api';

function stageStyle(stage: 'ORDER_PLACED' | 'COLLECTED' | 'CANCELLED'): {
  bg: string;
  text: string;
  label: string;
} {
  if (stage === 'COLLECTED') {
    return { bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Collected' };
  }
  if (stage === 'CANCELLED') {
    return { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Cancelled' };
  }
  return { bg: 'bg-orange-50', text: 'text-[#FF5200]', label: 'Order Placed' };
}

export default function OrdersScreen() {
  const router = useRouter();
  const { session } = useApp();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!session?.access_token) {
      setOrders([]);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchMyOrders(session.access_token);
      setOrders(list);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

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
          <Text className="text-lg font-black text-white">My Orders</Text>
        </View>

        <FlatList
          data={orders}
          keyExtractor={(item) => item.id}
          refreshing={loading}
          onRefresh={() => void loadOrders()}
          contentContainerClassName="px-4 pb-12 pt-3 gap-3"
          ListEmptyComponent={
            <View className="items-center rounded-3xl border border-stone-200/70 bg-white px-6 py-14">
              <Text className="text-base font-bold text-stone-900">No orders yet</Text>
              <Text className="mt-1 text-center text-xs text-stone-500">
                Your canteen pickup tokens will appear here.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const stage = resolveOrderStage(item);
            const pill = stageStyle(stage);
            const totalPaise = Number(item.total ?? item.total_amount ?? 0);
            const itemCount = Array.isArray(item.items)
              ? item.items.reduce((sum, x) => sum + Number(x.quantity || 1), 0)
              : 0;
            return (
              <Pressable
                onPress={() => router.push(`/order/${item.id}`)}
                className="rounded-3xl border border-stone-200/70 bg-white p-4"
              >
                <View className="flex-row items-center justify-between">
                  <View>
                    <Text className="text-base font-extrabold text-[#FF5200]">
                      {formatPickupCode(item.order_number)}
                    </Text>
                    <Text className="text-[11px] font-medium text-stone-400">
                      {item.order_number}
                    </Text>
                  </View>
                  <View className={`rounded-full px-3 py-1 ${pill.bg}`}>
                    <Text className={`text-[11px] font-bold uppercase ${pill.text}`}>
                      {pill.label}
                    </Text>
                  </View>
                </View>

                <View className="mt-3 flex-row items-center justify-between border-t border-stone-100 pt-3">
                  <Text className="text-xs font-medium text-stone-500">
                    {formatShortOrderDate(item.created_at)}
                    {itemCount > 0 ? ` \u2022 ${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : ''}
                  </Text>
                  <View className="flex-row items-center gap-1">
                    <Text className="text-base font-extrabold text-stone-900">
                      {'\u20B9'}
                      {formatRupeesFromPaise(totalPaise, 0)}
                    </Text>
                    <ChevronRight size={16} color="#A8A29E" />
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      </View>
    </SafeAreaView>
  );
}
