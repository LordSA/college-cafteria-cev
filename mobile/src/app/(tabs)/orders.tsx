import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { fetchMyOrders } from '@/lib/api';
import type { Order } from '@/types/api';

function statusPillStyle(status: string): { bg: string; text: string } {
  const s = status.toLowerCase();
  if (s === 'ready' || s === 'paid' || s === 'preparing') {
    return { bg: 'bg-orange-50', text: 'text-orange-700' };
  }
  if (s === 'collected') {
    return { bg: 'bg-emerald-50', text: 'text-emerald-700' };
  }
  return { bg: 'bg-slate-100', text: 'text-slate-600' };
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

  if (!session) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-white px-6">
        <Text className="text-xl font-bold text-slate-900">Your Orders</Text>
        <Text className="mt-2 text-center text-sm text-slate-500">
          Sign in to track active pickup tokens and past orders.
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
      <View className="border-b border-slate-100 bg-white px-5 py-3.5">
        <Text className="text-xl font-bold text-slate-900">Orders</Text>
      </View>

      <FlatList
        data={orders}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={() => void loadOrders()}
        contentContainerClassName="px-5 pb-12 pt-3 gap-3"
        ListEmptyComponent={
          <View className="items-center rounded-3xl border border-slate-100 bg-white px-6 py-14">
            <Text className="text-base font-bold text-slate-900">No orders yet</Text>
            <Text className="mt-1 text-center text-xs text-slate-500">
              Your canteen pickup tokens will appear here.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const pill = statusPillStyle(item.status || '');
          return (
            <Pressable
              onPress={() => router.push(`/order/${item.id}`)}
              className="rounded-2xl border border-slate-100 bg-white p-4"
            >
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-bold text-orange-600">{item.order_number}</Text>
                <View className={`rounded-full px-3 py-1 ${pill.bg}`}>
                  <Text className={`text-[11px] font-bold uppercase ${pill.text}`}>
                    {item.status}
                  </Text>
                </View>
              </View>

              <View className="mt-3 flex-row items-center justify-between">
                <Text className="text-xs text-slate-500">
                  {new Date(item.created_at).toLocaleString()}
                </Text>
                <View className="flex-row items-center gap-1">
                  <Text className="text-base font-bold text-slate-900">
                    {'\u20B9'}
                    {Number(item.total_amount || 0).toFixed(0)}
                  </Text>
                  <ChevronRight size={16} color="#94A3B8" />
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}
