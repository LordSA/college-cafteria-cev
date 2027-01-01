import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronRight, Receipt } from 'lucide-react-native';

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
    return { bg: '#ECFDF5', text: '#047857', label: 'Collected' };
  }
  if (stage === 'CANCELLED') {
    return { bg: '#FFF1F2', text: '#BE123C', label: 'Cancelled' };
  }
  return { bg: '#FFF7ED', text: '#FF5200', label: 'Order Placed' };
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
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FF5200' }} edges={['top']}>
      <View style={{ flex: 1, backgroundColor: '#FAFAF9' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, backgroundColor: '#FF5200', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}>
          <Pressable
            onPress={() => router.back()}
            style={{ width: 36, height: 36, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}
          >
            <ArrowLeft size={18} color="#FFFFFF" />
          </Pressable>
          <View>
            <Text style={{ fontSize: 19, fontWeight: '900', color: '#FFFFFF' }}>Orders</Text>
            <Text style={{ fontSize: 11, fontWeight: '600', color: '#FFEDD5' }}>
              Your pickup passes & history
            </Text>
          </View>
        </View>

        <FlatList
          data={orders}
          keyExtractor={(item) => item.id}
          refreshing={loading}
          onRefresh={() => void loadOrders()}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48, gap: 12 }}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', borderRadius: 24, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#D6D3D1', backgroundColor: '#FFFFFF', paddingHorizontal: 24, paddingVertical: 44 }}>
              <View style={{ width: 64, height: 64, borderRadius: 9999, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                <Receipt size={28} color="#FF5200" />
              </View>
              <Text style={{ marginTop: 16, fontSize: 17, fontWeight: '800', color: '#1C1917' }}>
                No orders placed yet
              </Text>
              <Text style={{ marginTop: 6, textAlign: 'center', fontSize: 12, lineHeight: 18, color: '#78716C' }}>
                When you order from the cafeteria, your counter token and history will appear here.
              </Text>
              <Pressable
                onPress={() => router.replace('/(tabs)/menu')}
                style={{ marginTop: 20, borderRadius: 9999, backgroundColor: '#FF5200', paddingHorizontal: 24, paddingVertical: 13 }}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#FFFFFF' }}>
                  Explore Today's Menu
                </Text>
              </Pressable>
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
                style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', padding: 16 }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#FF5200' }}>
                      {formatPickupCode(item.order_number)}
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: '500', color: '#A8A29E' }}>
                      {item.order_number}
                    </Text>
                  </View>
                  <View style={{ borderRadius: 9999, backgroundColor: pill.bg, paddingHorizontal: 12, paddingVertical: 4 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: pill.text }}>
                      {pill.label}
                    </Text>
                  </View>
                </View>

                <View style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#F5F5F4', paddingTop: 12 }}>
                  <Text style={{ fontSize: 12, fontWeight: '500', color: '#78716C' }}>
                    {formatShortOrderDate(item.created_at)}
                    {itemCount > 0 ? ` \u2022 ${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : ''}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#1C1917' }}>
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
