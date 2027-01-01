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
import { FloatingCartBar } from '@/components/FloatingCartBar';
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
    return <Apple size={24} color={color} />;
  }
  if (lower.includes('snack') || lower.includes('bites') || lower.includes('cookie') || lower.includes('chips')) {
    return <Cookie size={24} color={color} />;
  }
  if (lower.includes('test') || lower.includes('hot') || lower.includes('special')) {
    return <Flame size={24} color={color} />;
  }
  return <UtensilsCrossed size={24} color={color} />;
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
        <View className="rounded-b-[2rem] bg-[#FF5200] px-5 pb-6 pt-3">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-2">
              <Text numberOfLines={1} className="text-2xl font-black text-white">
                Hi {displayName}
              </Text>
              <Text className="mt-0.5 text-sm font-bold text-orange-100">
                What are you having today?
              </Text>
            </View>

            <View className="flex-row items-center gap-2.5">
              <Pressable
                onPress={() => router.push('/wallet')}
                className="flex-row items-center gap-2 rounded-full bg-white px-4 py-2"
              >
                <Wallet size={17} color="#1C1917" />
                <Text className="text-sm font-bold text-stone-900">
                  {'\u20B9'}
                  {formatWalletBalanceFromPaise(wallet?.wallet?.balance_paise)}
                </Text>
              </Pressable>

              <NotificationBellButton onPress={() => setNotifOpen(true)} />
            </View>
          </View>

          <View className="mt-4 flex-row items-center rounded-full bg-white px-4 py-3 gap-2.5">
            <Search size={19} color="#FF5200" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search meals, snacks, drinks..."
              placeholderTextColor="#A8A29E"
              className="flex-1 text-base font-medium text-stone-900"
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => setSearchQuery('')} className="p-1">
                <X size={17} color="#A8A29E" />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setSelectedCategory('all')}
              style={{
                width: 36,
                height: 36,
                borderRadius: 9999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selectedCategory !== 'all' ? '#FF5200' : '#F5F5F4',
              }}
            >
              <SlidersHorizontal size={17} color={selectedCategory !== 'all' ? '#FFFFFF' : '#57534E'} />
            </Pressable>
          </View>
        </View>

        {searchQuery.trim().length === 0 ? (
          <View className="border-b border-stone-200/70 bg-[#FAFAF9]">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-4 px-4 py-3"
            >
              <Pressable
                onPress={() => setSelectedCategory('all')}
                className="items-center gap-1.5"
              >
                <View
                  className={`h-14 w-14 items-center justify-center rounded-full border ${
                    selectedCategory === 'all'
                      ? 'border-[#FF5200] bg-[#FF5200]'
                      : 'border-stone-200/80 bg-white'
                  }`}
                >
                  <Grid size={24} color={selectedCategory === 'all' ? '#FFFFFF' : '#44403C'} />
                </View>
                <Text
                  className={`text-xs ${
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
                    className="items-center gap-1.5"
                  >
                    <View
                      className={`h-14 w-14 items-center justify-center rounded-full border ${
                        isSelected
                          ? 'border-[#FF5200] bg-[#FF5200]'
                          : 'border-stone-200/80 bg-white'
                      }`}
                    >
                      <CategoryIcon name={cat.name} color={isSelected ? '#FFFFFF' : '#44403C'} />
                    </View>
                    <Text
                      className={`text-xs ${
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

        <View className="px-4 pt-5">
          <View className="mb-3.5 flex-row items-center justify-between">
            <Text className="text-xl font-extrabold text-stone-900">Popular</Text>
            <Pressable onPress={() => router.push('/(tabs)/menu')}>
              <Text className="text-sm font-bold text-[#FF5200]">View All &gt;</Text>
            </Pressable>
          </View>

          <View className="flex-row flex-wrap justify-between gap-y-3.5">
            {popularItems.map((item) => {
              const qty = qtyOf(item.id);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setSelectedItem(item)}
                  className="w-[48.5%] overflow-hidden rounded-2xl bg-stone-900"
                >
                  <View style={{ height: 188, width: '100%', position: 'relative' }}>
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
                          <View className="rounded-full bg-black/55 px-3 py-1">
                            <Text className="text-xs font-semibold text-white">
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
                              paddingHorizontal: 10,
                              paddingVertical: 3,
                              backgroundColor:
                                Number(item.available_stock ?? item.stock_quantity ?? 0) <= 5
                                  ? 'rgba(245, 158, 11, 0.92)'
                                  : 'rgba(0, 0, 0, 0.55)',
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFFFFF' }}>
                              {Number(item.available_stock ?? item.stock_quantity ?? 0)} left
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <View className="flex-row items-end justify-between">
                        <View className="flex-1 pr-2">
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 16, fontWeight: '800', color: item.image_url ? '#FFFFFF' : '#1C1917', marginBottom: 4 }}
                          >
                            {item.name}
                          </Text>
                          <Text
                            style={{ fontSize: 16, fontWeight: '800', color: item.image_url ? '#FFFFFF' : '#57534E' }}
                          >
                            {'\u20B9'}
                            {formatRupeesFromPaise(item.price, 0)}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => void addToCart(item, 1)}
                          style={{ width: 42, height: 42, borderRadius: 9999, backgroundColor: '#FF5200', alignItems: 'center', justifyContent: 'center' }}
                        >
                          {qty > 0 ? (
                            <Text className="text-sm font-bold text-white">{qty}</Text>
                          ) : (
                            <Plus size={21} color="#FFFFFF" />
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
                  <Text className="mb-3 text-lg font-extrabold text-stone-900">{cat.name}</Text>
                  <View className="overflow-hidden rounded-3xl border border-stone-200/70 bg-white">
                    {catItems.map((item, idx) => {
                      const qty = qtyOf(item.id);
                      return (
                        <Pressable
                          key={item.id}
                          onPress={() => setSelectedItem(item)}
                          className={`flex-row items-center justify-between px-4 py-3.5 ${
                            idx > 0 ? 'border-t border-stone-100' : ''
                          }`}
                        >
                          <View className="flex-1 flex-row items-center gap-3.5 pr-3">
                            {item.image_url ? (
                              <Image
                                source={{ uri: item.image_url }}
                                style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: '#F5F5F4' }}
                                resizeMode="cover"
                              />
                            ) : (
                              <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                                <UtensilsCrossed size={24} color="#FF5200" />
                              </View>
                            )}
                            <View className="flex-1">
                              <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '800', color: '#1C1917' }}>
                                {item.name}
                              </Text>
                              <View className="mt-1 flex-row items-center gap-1.5">
                                <Text style={{ fontSize: 15, fontWeight: '700', color: '#44403C' }}>
                                  {'\u20B9'}
                                  {formatRupeesFromPaise(item.price, 0)}
                                </Text>
                                {item.track_inventory ? (
                                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#FF5200' }}>
                                    {'\u2022'} {Number(item.available_stock ?? item.stock_quantity ?? 0)} left
                                  </Text>
                                ) : null}
                              </View>
                            </View>
                          </View>
                          <Pressable
                            onPress={() => void addToCart(item, 1)}
                            style={{ width: 46, height: 46, borderRadius: 9999, backgroundColor: '#FF5200', alignItems: 'center', justifyContent: 'center' }}
                          >
                            {qty > 0 ? (
                              <Text className="text-sm font-bold text-white">{qty}</Text>
                            ) : (
                              <Plus size={22} color="#FFFFFF" />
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

      <FloatingCartBar label="View Cart" href="/(tabs)/cart" bottomOffset={96} />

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
