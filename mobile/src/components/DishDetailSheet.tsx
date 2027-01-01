import React from 'react';
import { Image, Modal, Pressable, Text, View } from 'react-native';
import { Minus, Plus, UtensilsCrossed, X } from 'lucide-react-native';

import { formatRupeesFromPaise } from '../lib/format';
import type { MenuItem } from '../types/api';

interface DishDetailSheetProps {
  item: MenuItem | null;
  quantity: number;
  visible: boolean;
  onClose: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
}

export function DishDetailSheet({
  item,
  quantity,
  visible,
  onClose,
  onIncrement,
  onDecrement,
}: DishDetailSheetProps) {
  if (!item) return null;

  const stock = Number(item.available_stock ?? item.stock_quantity ?? 0);
  const outOfStock = !item.is_available || (item.track_inventory && stock <= 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.48)' }}
        onPress={onClose}
      >
        <Pressable
          style={{ overflow: 'hidden', borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: '#FFFFFF' }}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={{ height: 240, width: '100%', backgroundColor: '#FFF7ED', position: 'relative' }}>
            {item.image_url ? (
              <Image
                source={{ uri: item.image_url }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
              />
            ) : (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <UtensilsCrossed size={48} color="#FF5200" />
              </View>
            )}

            <Pressable
              onPress={onClose}
              style={{
                position: 'absolute',
                top: 14,
                right: 14,
                width: 36,
                height: 36,
                borderRadius: 9999,
                backgroundColor: 'rgba(0,0,0,0.55)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={18} color="#FFFFFF" />
            </Pressable>

            {item.category_name ? (
              <View
                style={{
                  position: 'absolute',
                  bottom: 14,
                  left: 16,
                  borderRadius: 9999,
                  backgroundColor: 'rgba(0,0,0,0.6)',
                  paddingHorizontal: 12,
                  paddingVertical: 4,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase', color: '#FFFFFF' }}>
                  {item.category_name}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <Text style={{ flex: 1, fontSize: 22, fontWeight: '900', color: '#1C1917' }}>
                {item.name}
              </Text>
              {item.track_inventory ? (
                <View style={{ borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 12, paddingVertical: 4 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: outOfStock ? '#E11D48' : '#44403C' }}>
                    {outOfStock ? 'Out of stock' : `${stock} left`}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={{ marginTop: 4, fontSize: 20, fontWeight: '800', color: '#FF5200' }}>
              {'\u20B9'}
              {formatRupeesFromPaise(item.price, 0)}
            </Text>

            <Text style={{ marginTop: 10, fontSize: 13, lineHeight: 19, color: '#78716C' }}>
              {item.description || 'Prepared fresh daily at Cafeteria CEV kitchen counter.'}
            </Text>

            <View style={{ marginTop: 22 }}>
              {outOfStock ? (
                <View style={{ alignItems: 'center', borderRadius: 9999, backgroundColor: '#F5F5F4', paddingVertical: 15 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#A8A29E' }}>Unavailable</Text>
                </View>
              ) : quantity > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 9999, backgroundColor: '#17181F', paddingHorizontal: 14, paddingVertical: 10 }}>
                  <Pressable
                    onPress={onDecrement}
                    style={{ width: 38, height: 38, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Minus size={18} color="#FFFFFF" />
                  </Pressable>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#FFFFFF' }}>
                    {quantity} in cart {'\u2022'} {'\u20B9'}
                    {formatRupeesFromPaise(Number(item.price || 0) * quantity, 0)}
                  </Text>
                  <Pressable
                    onPress={onIncrement}
                    style={{ width: 38, height: 38, borderRadius: 9999, backgroundColor: '#FF5200', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Plus size={18} color="#FFFFFF" />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  onPress={onIncrement}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 9999, backgroundColor: '#FF5200', paddingVertical: 16 }}
                >
                  <Plus size={18} color="#FFFFFF" />
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#FFFFFF' }}>
                    Add to Cart {'\u2022'} {'\u20B9'}
                    {formatRupeesFromPaise(item.price, 0)}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
