import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  Apple,
  Cake,
  Coffee,
  Cookie,
  Flame,
  Grid,
  Pizza,
  Plus,
  Search,
  SlidersHorizontal,
  UtensilsCrossed,
  Wallet,
  Wine,
  X,
} from 'lucide-react-native';

import { CanteenClosedView } from '@/components/CanteenClosedView';
import { DishDetailSheet } from '@/components/DishDetailSheet';
import { NotificationBellButton, NotificationSheetModal } from '@/components/NotificationModal';
import { WelcomeLanding } from '@/components/WelcomeLanding';
import { useApp } from '@/context/AppContext';
import { formatRupeesFromPaise, formatWalletBalanceFromPaise } from '@/lib/format';
import type { MenuItem } from '@/types/api';

function CategoryIcon({ name, color }: { name: string; color: string }) {
  const lower = name.toLowerCase();
  if (lower.includes('coffee') || lower.includes('tea') || lower.includes('chai')) {
    return <Coffee size={20} color={color} />;
  }
  if (lower.includes('juice') || lower.includes('drink') || lower.includes('beverage') || lower.includes('shake')) {
    return <Wine size={20} color={color} />;
  }
  if (lower.includes('cake') || lower.includes('bakery') || lower.includes('dessert') || lower.includes('sweet')) {
    return <Cake size={20} color={color} />;
  }
  if (lower.includes('pizza') || lower.includes('burger') || lower.includes('fast')) {
    return <Pizza size={20} color={color} />;
  }
  if (lower.includes('fruit') || lower.includes('salad') || lower.includes('apple')) {
    return <Apple size={20} color={color} />;
  }
  if (lower.includes('snack') || lower.includes('bites') || lower.includes('cookie') || lower.includes('chips')) {
    return <Cookie size={20} color={color} />;
  }
  if (lower.includes('test') || lower.includes('hot') || lower.includes('special')) {
    return <Flame size={20} color={color} />;
  }
  return <UtensilsCrossed size={20} color={color} />;
}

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
    refreshWallet,
    addToCart,
  } = useApp();

  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [refreshing, setRefreshing] = useState(false);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((m) => {
      if (selectedCategory !== 'all' && m.category_id !== selectedCategory) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menuItems, searchQuery, selectedCategory]);

  const popularItems = useMemo(() => {
    const inStock = visibleItems.filter(
      (m) =>
        m.is_available &&
        (!m.track_inventory || Number(m.available_stock ?? m.stock_quantity ?? 0) > 0)
    );
    return [...inStock]
      .sort((a, b) => Number(Boolean(b.image_url)) - Number(Boolean(a.image_url)))
      .slice(0, 4);
  }, [visibleItems]);

  const displayName = useMemo(() => {
    return profile?.display_name || session?.user?.email?.split('@')[0] || 'Guest';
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
    await Promise.all([refreshStoreStatus(), refreshMenu(), refreshWallet(), refreshNotifications()]);
    setRefreshing(false);
  };

  return (
    <SafeAreaView className="flex-1 bg-[#FF5200]" edges={['top']}>
      <ScrollView
        className="flex-1 bg-[#FAFAF9]"
        contentContainerClassName="pb-36"
        refreshControl={
          <RefreshControl
            refreshing={refreshing || menuLoading}
            onRefresh={onRefresh}
            tintColor="#FF5200"
          />
        }
      >
        <View className="rounded-b-[2rem] bg-[#FF5200] px-4 pb-5 pt-2.5">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-2">
              <Text numberOfLines={1} className="text-xl font-black text-white">
                Hi {displayName}
              </Text>
              <Text className="mt-0.5 text-[11px] font-bold text-orange-100">
                What are you having today?
              </Text>
            </View>

            <View className="flex-row items-center gap-2">
              <Pressable
                onPress={() => router.push('/wallet')}
                className="flex-row items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5"
              >
                <Wallet size={14} color="#1C1917" />
                <Text className="text-xs font-bold text-stone-900">
                  {'\u20B9'}
                  {formatWalletBalanceFromPaise(wallet?.wallet?.balance_paise)}
                </Text>
              </Pressable>

              <NotificationBellButton onPress={() => setNotifOpen(true)} />
            </View>
          </View>

          <View className="mt-3.5 flex-row items-center rounded-full bg-white px-4 py-2.5 gap-2">
            <Search size={16} color="#FF5200" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search meals, snacks, drinks..."
              placeholderTextColor="#A8A29E"
              className="flex-1 text-sm font-medium text-stone-900"
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => setSearchQuery('')} className="p-1">
                <X size={15} color="#A8A29E" />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setSelectedCategory('all')}
              style={{
                width: 30,
                height: 30,
                borderRadius: 9999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selectedCategory !== 'all' ? '#FF5200' : '#F5F5F4',
              }}
            >
              <SlidersHorizontal size={14} color={selectedCategory !== 'all' ? '#FFFFFF' : '#57534E'} />
            </Pressable>
          </View>
        </View>

        {searchQuery.trim().length === 0 ? (
          <View className="border-b border-stone-200/70 bg-[#FAFAF9]">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-3.5 px-4 py-2.5"
            >
              <Pressable
                onPress={() => setSelectedCategory('all')}
                className="items-center gap-1"
              >
                <View
                  className={`h-12 w-12 items-center justify-center rounded-full border ${
                    selectedCategory === 'all'
                      ? 'border-[#FF5200] bg-[#FF5200]'
                      : 'border-stone-200/80 bg-white'
                  }`}
                >
                  <Grid size={20} color={selectedCategory === 'all' ? '#FFFFFF' : '#44403C'} />
                </View>
                <Text
                  className={`text-[11px] ${
                    selectedCategory === 'all'
                      ? 'font-bold text-[#FF5200]'
                      : 'font-semibold text-stone-600'
                  }`}
                >
                  All
                </Text>
              </Pressable>

              {categories.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setSelectedCategory(isSelected ? 'all' : cat.id)}
                    className="items-center gap-1"
                  >
                    <View
                      className={`h-12 w-12 items-center justify-center rounded-full border ${
                        isSelected
                          ? 'border-[#FF5200] bg-[#FF5200]'
                          : 'border-stone-200/80 bg-white'
                      }`}
                    >
                      <CategoryIcon name={cat.name} color={isSelected ? '#FFFFFF' : '#44403C'} />
                    </View>
                    <Text
                      className={`text-[11px] ${
                        isSelected ? 'font-bold text-[#FF5200]' : 'font-semibold text-stone-600'
                      }`}
                    >
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <View className="px-4 pt-4">
          <View className="mb-3 flex-row items-center justify-between">
            <Text className="text-lg font-extrabold text-stone-900">Popular</Text>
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
                  className="w-[48.5%] overflow-hidden rounded-2xl bg-stone-900"
                >
                  <View style={{ height: 164, width: '100%', position: 'relative' }}>
                    {item.image_url ? (
                      <>
                        <Image
                          source={{ uri: item.image_url }}
                          style={{ width: '100%', height: '100%' }}
                          resizeMode="cover"
                        />
                        <View style={{ position: 'absolute', inset: 0 }}>
                          <Svg width="100%" height="100%">
                            <Defs>
                              <LinearGradient id={`grad-${item.id}`} x1="0" y1="0" x2="0" y2="1">
                                <Stop offset="0" stopColor="#000000" stopOpacity="0.15" />
                                <Stop offset="0.45" stopColor="#000000" stopOpacity="0.08" />
                                <Stop offset="1" stopColor="#000000" stopOpacity="0.82" />
                              </LinearGradient>
                            </Defs>
                            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#grad-${item.id})`} />
                          </Svg>
                        </View>
                      </>
                    ) : (
                      <View style={{ width: '100%', height: '100%', backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                        <UtensilsCrossed size={30} color="#FF5200" />
                      </View>
                    )}
                    <View className="absolute inset-0 justify-between p-2.5">
                      <View className="flex-row items-center justify-between gap-1">
                        {item.category_name ? (
                          <View className="rounded-full bg-black/55 px-2.5 py-0.5">
                            <Text className="text-[10px] font-semibold text-white">
                              {item.category_name}
                            </Text>
                          </View>
                        ) : (
                          <View />
                        )}
                        {item.track_inventory ? (
                          <View
                            style={{
                              borderRadius: 9999,
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              backgroundColor:
                                Number(item.available_stock ?? item.stock_quantity ?? 0) <= 5
                                  ? 'rgba(245, 158, 11, 0.92)'
                                  : 'rgba(0, 0, 0, 0.55)',
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: '700', color: '#FFFFFF' }}>
                              {Number(item.available_stock ?? item.stock_quantity ?? 0)} left
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <View className="flex-row items-end justify-between">
                        <View className="flex-1 pr-2">
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 14, fontWeight: '800', color: item.image_url ? '#FFFFFF' : '#1C1917', marginBottom: 4 }}
                          >
                            {item.name}
                          </Text>
                          <Text
                            style={{ fontSize: 14, fontWeight: '800', color: item.image_url ? '#FFFFFF' : '#57534E' }}
                          >
                            {'\u20B9'}
                            {formatRupeesFromPaise(item.price, 0)}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => void addToCart(item, 1)}
                          style={{ width: 36, height: 36, borderRadius: 9999, backgroundColor: '#FF5200', alignItems: 'center', justifyContent: 'center' }}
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

          {categories
            .filter((c) => selectedCategory === 'all' || c.id === selectedCategory)
            .map((cat) => {
              const catItems = visibleItems
                .filter((m) => m.category_id === cat.id && m.is_available)
                .slice(0, 6);
              if (catItems.length === 0) return null;
              return (
                <View key={cat.id} className="mt-6">
                  <Text className="mb-2.5 text-base font-extrabold text-stone-900">{cat.name}</Text>
                  <View className="overflow-hidden rounded-2xl border border-stone-200/70 bg-white">
                    {catItems.map((item, idx) => {
                      const qty = qtyOf(item.id);
                      return (
                        <Pressable
                          key={item.id}
                          onPress={() => setSelectedItem(item)}
                          className={`flex-row items-center justify-between px-4 py-3 ${
                            idx > 0 ? 'border-t border-stone-100' : ''
                          }`}
                        >
                          <View className="flex-1 flex-row items-center gap-3 pr-3">
                            {item.image_url ? (
                              <Image
                                source={{ uri: item.image_url }}
                                style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: '#F5F5F4' }}
                                resizeMode="cover"
                              />
                            ) : (
                              <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                                <UtensilsCrossed size={18} color="#FF5200" />
                              </View>
                            )}
                            <View className="flex-1">
                              <Text numberOfLines={1} className="text-sm font-semibold text-stone-900">
                                {item.name}
                              </Text>
                              <View className="mt-0.5 flex-row items-center gap-1.5">
                                <Text className="text-xs font-bold text-stone-700">
                                  {'\u20B9'}
                                  {formatRupeesFromPaise(item.price, 0)}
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
            className="flex-row items-center justify-between rounded-full bg-[#17181F] px-5 py-3.5 shadow-lg"
          >
            <Text className="text-xs font-semibold text-white">
              {cartCount} {cartCount === 1 ? 'item' : 'items'} in cart
            </Text>
            <Text className="text-sm font-bold text-[#FF5200]">
              View Cart {'\u2022'} {'\u20B9'}
              {formatRupeesFromPaise(cartTotal, 0)}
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
