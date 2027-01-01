import React, { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Minus, Plus, Search, SlidersHorizontal, UtensilsCrossed, X } from 'lucide-react-native';

import { DishDetailSheet } from '@/components/DishDetailSheet';
import { useApp } from '@/context/AppContext';
import { formatRupeesFromPaise } from '@/lib/format';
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
  const [showFilters, setShowFilters] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = menuItems.filter((item) => {
      if (selectedCategory && item.category_id !== selectedCategory) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      const aAvail =
        a.is_available && (!a.track_inventory || Number(a.available_stock ?? a.stock_quantity ?? 0) > 0);
      const bAvail =
        b.is_available && (!b.track_inventory || Number(b.available_stock ?? b.stock_quantity ?? 0) > 0);
      if (aAvail !== bAvail) return aAvail ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [menuItems, search, selectedCategory]);

  const qtyOf = (id: string) => cart.find((c) => c.item.id === id)?.quantity ?? 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FF5200' }} edges={['top']}>
      <View style={{ flex: 1, backgroundColor: '#FAFAF9' }}>
        <View style={{ borderBottomLeftRadius: 28, borderBottomRightRadius: 28, backgroundColor: '#FF5200', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16 }}>
          <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 1.4, color: '#FFEDD5' }}>
            CAFETERIA CEV
          </Text>
          <Text style={{ marginTop: 2, fontSize: 22, fontWeight: '900', color: '#FFFFFF' }}>
            Today's Menu
          </Text>

          <View style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', borderRadius: 9999, backgroundColor: '#FFFFFF', paddingHorizontal: 14, paddingVertical: 8, gap: 8 }}>
            <Search size={16} color="#FF5200" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search meals, snacks, drinks..."
              placeholderTextColor="#A8A29E"
              style={{ flex: 1, fontSize: 13, fontWeight: '500', color: '#1C1917' }}
            />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch('')} style={{ padding: 4 }}>
                <X size={15} color="#A8A29E" />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setShowFilters((p) => !p)}
              style={{
                width: 30,
                height: 30,
                borderRadius: 9999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selectedCategory !== null ? '#FF5200' : '#F5F5F4',
              }}
            >
              <SlidersHorizontal size={14} color={selectedCategory !== null ? '#FFFFFF' : '#57534E'} />
            </Pressable>
          </View>
        </View>

        {showFilters ? (
          <View style={{ borderBottomWidth: 1, borderBottomColor: '#E7E5E4', backgroundColor: '#FFFFFF' }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}
            >
              <Pressable
                onPress={() => setSelectedCategory(null)}
                style={{
                  borderRadius: 9999,
                  paddingHorizontal: 16,
                  paddingVertical: 6,
                  backgroundColor: selectedCategory === null ? '#FF5200' : '#FFFFFF',
                  borderWidth: 1,
                  borderColor: selectedCategory === null ? '#FF5200' : '#E7E5E4',
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: selectedCategory === null ? '#FFFFFF' : '#44403C' }}>
                  All
                </Text>
              </Pressable>
              {categories.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setSelectedCategory(cat.id)}
                    style={{
                      borderRadius: 9999,
                      paddingHorizontal: 16,
                      paddingVertical: 6,
                      backgroundColor: active ? '#FF5200' : '#FFFFFF',
                      borderWidth: 1,
                      borderColor: active ? '#FF5200' : '#E7E5E4',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFFFFF' : '#44403C' }}>
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id}
          refreshing={menuLoading}
          onRefresh={() => void refreshMenu()}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 140 }}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', paddingVertical: 64 }}>
              <Text style={{ fontSize: 13, fontWeight: '500', color: '#78716C' }}>
                No items match your search.
              </Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const qty = qtyOf(item.id);
            const unavailable =
              !item.is_available ||
              (item.track_inventory && Number(item.available_stock ?? item.stock_quantity ?? 0) <= 0);
            const isFirst = index === 0;
            const isLast = index === filteredItems.length - 1;
            return (
              <Pressable
                onPress={() => setSelectedItem(item)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: '#FFFFFF',
                  padding: 12,
                  borderColor: '#E7E5E4',
                  borderLeftWidth: 1,
                  borderRightWidth: 1,
                  borderTopWidth: isFirst ? 1 : 0,
                  borderBottomWidth: 1,
                  borderTopLeftRadius: isFirst ? 20 : 0,
                  borderTopRightRadius: isFirst ? 20 : 0,
                  borderBottomLeftRadius: isLast ? 20 : 0,
                  borderBottomRightRadius: isLast ? 20 : 0,
                }}
              >
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 12 }}>
                  {item.image_url ? (
                    <Image
                      source={{ uri: item.image_url }}
                      style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: '#F5F5F4' }}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                      <UtensilsCrossed size={22} color="#FF5200" />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: '#1C1917' }}>
                      {item.name}
                    </Text>
                    <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#292524' }}>
                        {'\u20B9'}
                        {formatRupeesFromPaise(item.price, 0)}
                      </Text>
                      {item.track_inventory && !unavailable ? (
                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#FF5200' }}>
                          {'\u2022'} {Number(item.available_stock ?? item.stock_quantity ?? 0)} left
                        </Text>
                      ) : null}
                      {unavailable ? (
                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#A8A29E' }}>
                          {'\u2022'} Out of stock
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>

                {unavailable ? null : qty > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9999, backgroundColor: '#17181F', paddingHorizontal: 8, paddingVertical: 4 }}>
                    <Pressable
                      onPress={() => void addToCart(item, -1)}
                      style={{ width: 28, height: 28, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Minus size={14} color="#FFFFFF" />
                    </Pressable>
                    <Text style={{ minWidth: 16, textAlign: 'center', fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>
                      {qty}
                    </Text>
                    <Pressable
                      onPress={() => void addToCart(item, 1)}
                      style={{ width: 28, height: 28, borderRadius: 9999, backgroundColor: '#FF5200', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Plus size={14} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => void addToCart(item, 1)}
                    style={{ width: 40, height: 40, borderRadius: 9999, backgroundColor: '#FF5200', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Plus size={18} color="#FFFFFF" />
                  </Pressable>
                )}
              </Pressable>
            );
          }}
        />

        {cartCount > 0 ? (
          <View style={{ position: 'absolute', bottom: 92, left: 16, right: 16 }}>
            <Pressable
              onPress={() => router.push('/(tabs)/cart')}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 9999, backgroundColor: '#17181F', paddingHorizontal: 20, paddingVertical: 14 }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: '#FFFFFF' }}>
                {cartCount} {cartCount === 1 ? 'item' : 'items'}
              </Text>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#FF5200' }}>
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
      </View>
    </SafeAreaView>
  );
}
