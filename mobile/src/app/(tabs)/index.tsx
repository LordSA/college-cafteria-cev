import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Plus, Receipt, Search, Wallet } from 'lucide-react-native';

import { CanteenClosedView } from '@/components/CanteenClosedView';
import { DishDetailSheet } from '@/components/DishDetailSheet';
import { NotificationBellButton, NotificationSheetModal } from '@/components/NotificationModal';
import { WelcomeLanding } from '@/components/WelcomeLanding';
import { useApp } from '@/context/AppContext';
import type { MenuItem } from '@/types/api';

export default function HomeScreen() {
  const router = useRouter();
  const {
    authLoading,
    profile,
    session,
    storeStatus,
    menuItems,
    menuLoading,
    categories,
    cart,
    cartCount,
    cartTotal,
    wallet,
    refreshMenu,
    refreshStoreStatus,
    refreshNotifications,
    addToCart,
  } = useApp();

  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return menuItems;
    return menuItems.filter((m) => m.name.toLowerCase().includes(q));
  }, [menuItems, searchQuery]);

  const popularItems = useMemo(
    () => visibleItems.filter((m) => m.is_available).slice(0, 4),
    [visibleItems]
  );

  const firstName = useMemo(() => {
    const raw = profile?.display_name || session?.user?.email?.split('@')[0] || 'Student';
    return raw.split(' ')[0];
  }, [profile?.display_name, session?.user?.email]);

  const qtyOf = (id: string) => cart.find((c) => c.item.id === id)?.quantity ?? 0;

  if (authLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-[#FAFAF9]">
        <ActivityIndicator size="large" color="#FF5200" />
      </View>
    );
  }

  if (!session) {
    return <WelcomeLanding />;
  }

  if (!storeStatus.is_open) {
    return <CanteenClosedView />;
  }

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshStoreStatus(), refreshMenu(), refreshNotifications()]);
    setRefreshing(false);
  };

  return (
    <SafeAreaView className="flex-1 bg-[#FF5200]" edges={['top']}>
      <ScrollView
        className="flex-1 bg-slate-50"
        contentContainerClassName="pb-32"
        refreshControl={
          <RefreshControl
            refreshing={refreshing || menuLoading}
            onRefresh={onRefresh}
            tintColor="#FF5200"
          />
        }
      >
        <View className="rounded-b-3xl bg-[#FF5200] px-5 pb-5 pt-3">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-2">
              <Text numberOfLines={1} className="text-2xl font-bold text-white">
                Hi {firstName}
              </Text>
              <Text className="mt-0.5 text-xs font-medium text-orange-100">
                What are you having today?
              </Text>
            </View>

            <View className="flex-row items-center gap-2">
              <Pressable
                onPress={() => router.push('/orders')}
                className="h-9 w-9 items-center justify-center rounded-full bg-white"
              >
                <Receipt size={16} color="#0F172A" />
              </Pressable>

              <Pressable
                onPress={() => router.push('/wallet')}
                className="flex-row items-center gap-1.5 rounded-full bg-white px-3 py-2"
              >
                <Wallet size={14} color="#0F172A" />
                <Text className="text-xs font-bold text-slate-900">
                  {'\u20B9'}
                  {Number(wallet?.wallet?.balance_inr ?? 0).toFixed(0)}
                </Text>
              </Pressable>

              <NotificationBellButton onPress={() => setNotifOpen(true)} />
            </View>
          </View>

          <View className="mt-4 flex-row items-center rounded-full bg-white px-4 py-2.5">
            <Search size={16} color="#FF5200" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search meals, snacks, drinks..."
              placeholderTextColor="#94A3B8"
              className="ml-2.5 flex-1 text-sm text-slate-900"
            />
          </View>
        </View>

        <View className="px-5 pt-5">
          <View className="mb-3 flex-row items-center justify-between">
            <Text className="text-lg font-bold text-slate-900">Popular</Text>
            <Pressable onPress={() => router.push('/(tabs)/menu')}>
              <Text className="text-xs font-bold text-[#FF5200]">View All &gt;</Text>
            </Pressable>
          </View>

          <View className="flex-row flex-wrap justify-between gap-y-3">
            {popularItems.map((item) => {
              const qty = qtyOf(item.id);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setSelectedItem(item)}
                  className="w-[48.5%] overflow-hidden rounded-2xl bg-white"
                >
                  <View className="h-36 w-full bg-slate-900">
                    {item.image_url ? (
                      <Image
                        source={{ uri: item.image_url }}
                        className="h-full w-full opacity-80"
                        resizeMode="cover"
                      />
                    ) : null}
                    <View className="absolute inset-0 justify-between p-2.5">
                      {item.category_name ? (
                        <View className="self-start rounded-full bg-black/55 px-2.5 py-0.5">
                          <Text className="text-[10px] font-semibold text-white">
                            {item.category_name}
                          </Text>
                        </View>
                      ) : (
                        <View />
                      )}
                      <View className="flex-row items-end justify-between">
                        <View className="flex-1 pr-2">
                          <Text numberOfLines={1} className="text-sm font-bold text-white">
                            {item.name}
                          </Text>
                          <Text className="text-xs font-bold text-white">
                            {'\u20B9'}
                            {Number(item.price || 0).toFixed(0)}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => void addToCart(item, 1)}
                          className="h-9 w-9 items-center justify-center rounded-full bg-[#FF5200]"
                        >
                          {qty > 0 ? (
                            <Text className="text-xs font-bold text-white">{qty}</Text>
                          ) : (
                            <Plus size={18} color="#FFFFFF" />
                          )}
                        </Pressable>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {categories.map((cat) => {
            const catItems = visibleItems
              .filter((m) => m.category_id === cat.id && m.is_available)
              .slice(0, 6);
            if (catItems.length === 0) return null;
            return (
              <View key={cat.id} className="mt-6">
                <Text className="mb-2.5 text-base font-bold text-slate-900">{cat.name}</Text>
                <View className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
                  {catItems.map((item, idx) => {
                    const qty = qtyOf(item.id);
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => setSelectedItem(item)}
                        className={`flex-row items-center justify-between px-4 py-3 ${
                          idx > 0 ? 'border-t border-slate-100' : ''
                        }`}
                      >
                        <View className="flex-1 flex-row items-center gap-3 pr-3">
                          {item.image_url ? (
                            <Image
                              source={{ uri: item.image_url }}
                              className="h-12 w-12 rounded-xl bg-slate-100"
                              resizeMode="cover"
                            />
                          ) : (
                            <View className="h-12 w-12 items-center justify-center rounded-xl bg-orange-50">
                              <Text className="text-xs font-bold text-[#FF5200]">CEV</Text>
                            </View>
                          )}
                          <View className="flex-1">
                            <Text numberOfLines={1} className="text-sm font-semibold text-slate-900">
                              {item.name}
                            </Text>
                            <View className="mt-0.5 flex-row items-center gap-1.5">
                              <Text className="text-xs font-bold text-slate-700">
                                {'\u20B9'}
                                {Number(item.price || 0).toFixed(0)}
                              </Text>
                              {item.track_inventory ? (
                                <Text className="text-[11px] font-medium text-[#FF5200]">
                                  {'\u2022'} {Number(item.available_stock ?? item.stock_quantity ?? 0)} left
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        </View>
                        <Pressable
                          onPress={() => void addToCart(item, 1)}
                          className="h-9 w-9 items-center justify-center rounded-full bg-[#FF5200]"
                        >
                          {qty > 0 ? (
                            <Text className="text-xs font-bold text-white">{qty}</Text>
                          ) : (
                            <Plus size={18} color="#FFFFFF" />
                          )}
                        </Pressable>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {cartCount > 0 ? (
        <View className="absolute bottom-24 left-4 right-4">
          <Pressable
            onPress={() => router.push('/(tabs)/cart')}
            className="flex-row items-center justify-between rounded-full bg-slate-900 px-5 py-3.5 shadow-lg"
          >
            <Text className="text-xs font-semibold text-white">
              {cartCount} {cartCount === 1 ? 'item' : 'items'} in cart
            </Text>
            <Text className="text-sm font-bold text-[#FF5200]">
              View Cart {'\u2022'} {'\u20B9'}
              {cartTotal.toFixed(0)}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <DishDetailSheet
        item={selectedItem}
        quantity={selectedItem ? qtyOf(selectedItem.id) : 0}
        visible={selectedItem !== null}
        onClose={() => setSelectedItem(null)}
        onIncrement={() => selectedItem && void addToCart(selectedItem, 1)}
        onDecrement={() => selectedItem && void addToCart(selectedItem, -1)}
      />

      <NotificationSheetModal visible={notifOpen} onClose={() => setNotifOpen(false)} />
    </SafeAreaView>
  );
}
