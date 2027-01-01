import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { useApp } from '@/context/AppContext';
import { formatRupeesFromPaise } from '@/lib/format';

export function FloatingCartBar({
  label = 'View Cart',
  href = '/(tabs)/cart',
  bottomOffset = 84,
}: {
  label?: string;
  href?: '/(tabs)/cart' | '/checkout';
  bottomOffset?: number;
}) {
  const router = useRouter();
  const { cartCount, cartTotal, cartSecondsLeft } = useApp();

  if (cartCount <= 0) return null;

  const mins = cartSecondsLeft !== null ? Math.floor(cartSecondsLeft / 60) : 5;
  const secs = cartSecondsLeft !== null ? cartSecondsLeft % 60 : 0;
  const timer = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

  return (
    <View
      style={{
        position: 'absolute',
        bottom: bottomOffset,
        left: 12,
        right: 12,
        borderRadius: 9999,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E7E5E4',
        paddingLeft: 20,
        paddingRight: 8,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        elevation: 10,
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 16,
      }}
    >
      <View>
        <Text style={{ fontSize: 11, fontWeight: '600', color: '#78716C' }}>
          {cartCount} {cartCount === 1 ? 'item' : 'items'} {'\u2022'} {timer}
        </Text>
        <Text style={{ fontSize: 18, fontWeight: '900', color: '#1C1917' }}>
          {'\u20B9'}
          {formatRupeesFromPaise(cartTotal, 0)}
        </Text>
      </View>

      <Pressable
        onPress={() => router.push(href)}
        style={{
          borderRadius: 9999,
          backgroundColor: '#FF5200',
          paddingHorizontal: 22,
          paddingVertical: 12,
        }}
      >
        <Text style={{ fontSize: 14, fontWeight: '800', color: '#FFFFFF' }}>
          {label} {'\u2192'}
        </Text>
      </Pressable>
    </View>
  );
}
