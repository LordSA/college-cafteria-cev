import React, { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Minus, Plus, Search } from 'lucide-react-native';

import { DishDetailSheet } from '@/components/DishDetailSheet';
import { useApp } from '@/context/AppContext';
import type { MenuItem } from '@/types/api';

export default function MenuScreen() {
  const router = useRouter();
  const {
    categories,
    menuItems,
    menuLoading,
    cart,
    cartCount,
    cartTotal,
    refreshMenu,
    addToCart,
  } = useApp();

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategory && item.category_id !== selectedCategory) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menuItems, search, selectedCategory]);

  const qtyOf = (id: string) => cart.find((c) => c.item.id === id)?.quantity ?? 0;

  return (
    <SafeAreaView className="flex-1 bg-[#FF5200]" edges={['top']}>
      <View className="flex-1 bg-slate-50">
        <View className="rounded-b-3xl bg-[#FF5200] px-5 pb-4 pt-3">
          <Text className="text-xl font-bold text-white">Menu</Text>

          <View className="mt-3 flex-row items-center rounded-full bg-white px-4 py-2.5">
            <Search size={16} color="#FF5200" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search meals, snacks, drinks..."
              placeholderTextColor="#94A3B8"
              className="ml-2.5 flex-1 text-sm text-slate-900"
            />
          </View>
        </View>

        <View className="bg-white border-b border-slate-100">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 px-5 py-3"
          >
            <Pressable
              onPress={() => setSelectedCategory(null)}
              className={`rounded-full px-4 py-1.5 ${
                selectedCategory === null ? 'bg-[#FF5200]' : 'border border-slate-200 bg-white'
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  selectedCategory === null ? 'text-white' : 'text-slate-700'
                }`}
              >
                All
              </Text>
            </Pressable>
            {categories.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setSelectedCategory(cat.id)}
                  className={`rounded-full px-4 py-1.5 ${
                    active ? 'bg-[#FF5200]' : 'border border-slate-200 bg-white'
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}
                  >
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id}
          refreshing={menuLoading}
          onRefresh={() => void refreshMenu()}
          contentContainerClassName="px-5 pb-32 pt-3 gap-2.5"
          ListEmptyComponent={
            <View className="items-center py-16">
              <Text className="text-sm font-medium text-slate-500">No items match your search.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const qty = qtyOf(item.id);
            const unavailable =
              !item.is_available ||
              (item.track_inventory && Number(item.available_stock ?? item.stock_quantity ?? 0) <= 0);
            return (
              <Pressable
                onPress={() => setSelectedItem(item)}
                className="flex-row items-center justify-between rounded-2xl border border-slate-100 bg-white p-3"
              >
                <View className="flex-1 flex-row items-center gap-3 pr-3">
                  {item.image_url ? (
                    <Image
                      source={{ uri: item.image_url }}
                      className="h-14 w-14 rounded-xl bg-slate-100"
                      resizeMode="cover"
                    />
                  ) : (
                    <View className="h-14 w-14 items-center justify-center rounded-xl bg-orange-50">
                      <Text className="text-xs font-bold text-[#FF5200]">CEV</Text>
                    </View>
                  )}
                  <View className="flex-1">
                    <Text numberOfLines={1} className="text-sm font-bold text-slate-900">
                      {item.name}
                    </Text>
                    <View className="mt-1 flex-row items-center gap-2">
                      <Text className="text-xs font-bold text-slate-800">
                        {'\u20B9'}
                        {Number(item.price || 0).toFixed(0)}
                      </Text>
                      {item.track_inventory && !unavailable ? (
                        <Text className="text-[11px] font-medium text-[#FF5200]">
                          {Number(item.available_stock ?? item.stock_quantity ?? 0)} left
                        </Text>
                      ) : null}
                      {unavailable ? (
                        <Text className="text-[11px] font-medium text-slate-400">Out of stock</Text>
                      ) : null}
                    </View>
                  </View>
                </View>

                {unavailable ? null : qty > 0 ? (
                  <View className="flex-row items-center gap-2 rounded-full bg-slate-900 px-2 py-1">
                    <Pressable
                      onPress={() => void addToCart(item, -1)}
                      className="h-7 w-7 items-center justify-center rounded-full bg-white/15"
                    >
                      <Minus size={14} color="#FFFFFF" />
                    </Pressable>
                    <Text className="min-w-[16px] text-center text-xs font-bold text-white">
                      {qty}
                    </Text>
                    <Pressable
                      onPress={() => void addToCart(item, 1)}
                      className="h-7 w-7 items-center justify-center rounded-full bg-[#FF5200]"
                    >
                      <Plus size={14} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => void addToCart(item, 1)}
                    className="h-10 w-10 items-center justify-center rounded-full bg-[#FF5200]"
                  >
                    <Plus size={18} color="#FFFFFF" />
                  </Pressable>
                )}
              </Pressable>
            );
          }}
        />

        {cartCount > 0 ? (
          <View className="absolute bottom-24 left-4 right-4">
            <Pressable
              onPress={() => router.push('/(tabs)/cart')}
              className="flex-row items-center justify-between rounded-full bg-slate-900 px-5 py-3.5 shadow-lg"
            >
              <Text className="text-xs font-semibold text-white">
                {cartCount} {cartCount === 1 ? 'item' : 'items'}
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
      </View>
    </SafeAreaView>
  );
}
