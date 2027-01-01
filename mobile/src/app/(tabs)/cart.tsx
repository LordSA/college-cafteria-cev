import React, { useMemo } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Clock, Minus, Plus, Receipt, ShoppingBag, Trash2, UtensilsCrossed } from 'lucide-react-native';

import { FloatingCartBar } from '@/components/FloatingCartBar';
import { useApp } from '@/context/AppContext';
import { formatRupeesFromPaise } from '@/lib/format';

export default function CartScreen() {
  const router = useRouter();
  const { cart, cartCount, cartSecondsLeft, addToCart, clearCart } = useApp();

  const formattedTimer = useMemo(() => {
    if (cartSecondsLeft === null) return '05:00';
    const mins = Math.floor(cartSecondsLeft / 60);
    const secs = cartSecondsLeft % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }, [cartSecondsLeft]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FF5200' }} edges={['top']}>
      <View style={{ flex: 1, backgroundColor: '#FAFAF9' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomLeftRadius: 28, borderBottomRightRadius: 28, backgroundColor: '#FF5200', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 }}>
          <View>
            <Text style={{ fontSize: 24, fontWeight: '900', color: '#FFFFFF' }}>Cart</Text>
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#FFEDD5' }}>
              {cartCount} {cartCount === 1 ? 'item' : 'items'}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {cart.length > 0 ? (
              <Pressable
                onPress={() => void clearCart()}
                style={{ width: 44, height: 44, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}
              >
                <Trash2 size={19} color="#FFFFFF" />
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => router.push('/orders')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 9999, backgroundColor: '#FFFFFF', paddingHorizontal: 18, paddingVertical: 10 }}
            >
              <Receipt size={17} color="#1C1917" />
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#1C1917' }}>Orders</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 190, gap: 16 }}>
          {cart.length === 0 ? (
            <View style={{ alignItems: 'center', borderRadius: 28, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#D6D3D1', backgroundColor: '#FFFFFF', paddingHorizontal: 24, paddingVertical: 52 }}>
              <View style={{ width: 76, height: 76, borderRadius: 9999, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                <ShoppingBag size={34} color="#FF5200" />
              </View>
              <Text style={{ marginTop: 18, fontSize: 21, fontWeight: '800', color: '#1C1917' }}>
                Your cart is empty
              </Text>
              <Text style={{ marginTop: 8, textAlign: 'center', fontSize: 15, lineHeight: 22, color: '#78716C' }}>
                Looks like you have no items in your cart. Check today's fresh canteen menu!
              </Text>
              <Pressable
                onPress={() => router.replace('/(tabs)/menu')}
                style={{ marginTop: 24, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9999, backgroundColor: '#FF5200', paddingHorizontal: 28, paddingVertical: 15 }}
              >
                <UtensilsCrossed size={18} color="#FFFFFF" />
                <Text style={{ fontSize: 16, fontWeight: '700', color: '#FFFFFF' }}>Browse Menu</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/orders')}
                style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', paddingHorizontal: 28, paddingVertical: 14 }}
              >
                <Receipt size={17} color="#44403C" />
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#44403C' }}>My Orders</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', overflow: 'hidden' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#F5F5F4' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Clock size={17} color="#78716C" />
                    <Text style={{ fontSize: 14, fontWeight: '600', color: '#57534E' }}>
                      Held for you, then released
                    </Text>
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: '#1C1917' }}>{formattedTimer}</Text>
                </View>

                {cart.map((c, idx) => (
                  <View
                    key={c.item.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 18,
                      paddingVertical: 16,
                      borderTopWidth: idx > 0 ? 1 : 0,
                      borderTopColor: '#F5F5F4',
                    }}
                  >
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingRight: 10 }}>
                      {c.item.image_url ? (
                        <Image
                          source={{ uri: c.item.image_url }}
                          style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: '#F5F5F4' }}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' }}>
                          <UtensilsCrossed size={24} color="#FF5200" />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '800', color: '#1C1917' }}>
                          {c.item.name}
                        </Text>
                        <Text style={{ marginTop: 3, fontSize: 15, fontWeight: '600', color: '#78716C' }}>
                          {'\u20B9'}
                          {formatRupeesFromPaise(c.item.price, 0)}
                        </Text>
                      </View>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 9999, backgroundColor: '#FFF7ED', borderWidth: 1, borderColor: '#FED7AA', paddingHorizontal: 7, paddingVertical: 5 }}>
                      <Pressable
                        onPress={() => void addToCart(c.item, -1)}
                        style={{ width: 34, height: 34, borderRadius: 9999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Minus size={16} color="#1C1917" />
                      </Pressable>
                      <Text style={{ minWidth: 18, textAlign: 'center', fontSize: 15, fontWeight: '800', color: '#1C1917' }}>
                        {c.quantity}
                      </Text>
                      <Pressable
                        onPress={() => void addToCart(c.item, 1)}
                        style={{ width: 34, height: 34, borderRadius: 9999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Plus size={16} color="#1C1917" />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>

              <Pressable
                onPress={() => router.replace('/(tabs)/menu')}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', paddingVertical: 16 }}
              >
                <Plus size={18} color="#1C1917" />
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#1C1917' }}>Add more dishes</Text>
              </Pressable>
            </>
          )}
        </ScrollView>

        <FloatingCartBar label="Checkout" href="/checkout" bottomOffset={96} />
      </View>
    </SafeAreaView>
  );
}
