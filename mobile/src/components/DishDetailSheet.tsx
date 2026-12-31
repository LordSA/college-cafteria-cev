import React from 'react';
import { Image, Modal, Pressable, Text, View } from 'react-native';
import { Minus, Plus, X } from 'lucide-react-native';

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

  const outOfStock =
    !item.is_available ||
    (item.track_inventory && Number(item.available_stock ?? item.stock_quantity ?? 0) <= 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 justify-end bg-black/45" onPress={onClose}>
        <Pressable
          className="rounded-t-3xl bg-white px-5 pb-8 pt-4"
          onPress={(e) => e.stopPropagation()}
        >
          <View className="mb-4 items-center">
            <View className="h-1 w-12 rounded-full bg-slate-200" />
          </View>

          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-1">
              {item.category_name ? (
                <Text className="text-xs font-semibold uppercase tracking-wider text-orange-600">
                  {item.category_name}
                </Text>
              ) : null}
              <Text className="mt-1 text-xl font-bold text-slate-900">{item.name}</Text>
            </View>
            <Pressable
              onPress={onClose}
              className="h-9 w-9 items-center justify-center rounded-full bg-slate-100"
            >
              <X size={18} color="#0F172A" />
            </Pressable>
          </View>

          {item.image_url ? (
            <Image
              source={{ uri: item.image_url }}
              className="mt-4 h-48 w-full rounded-2xl bg-slate-100"
              resizeMode="cover"
            />
          ) : null}

          {item.description ? (
            <Text className="mt-4 text-sm leading-5 text-slate-600">{item.description}</Text>
          ) : null}

          <View className="mt-5 flex-row items-center justify-between border-t border-slate-100 pt-4">
            <View>
              <Text className="text-xs text-slate-500">Price</Text>
              <Text className="text-2xl font-bold text-slate-900">
                {'\u20B9'}
                {Number(item.price || 0).toFixed(0)}
              </Text>
              {item.track_inventory ? (
                <Text className="mt-0.5 text-xs text-slate-500">
                  {outOfStock
                    ? 'Out of stock'
                    : `${Number(item.available_stock ?? item.stock_quantity ?? 0)} left`}
                </Text>
              ) : null}
            </View>

            {outOfStock ? (
              <View className="rounded-full bg-slate-100 px-5 py-3">
                <Text className="text-sm font-semibold text-slate-400">Unavailable</Text>
              </View>
            ) : quantity > 0 ? (
              <View className="flex-row items-center gap-3 rounded-full bg-slate-900 px-3 py-2">
                <Pressable
                  onPress={onDecrement}
                  className="h-8 w-8 items-center justify-center rounded-full bg-white/15"
                >
                  <Minus size={16} color="#FFFFFF" />
                </Pressable>
                <Text className="min-w-[20px] text-center text-base font-bold text-white">
                  {quantity}
                </Text>
                <Pressable
                  onPress={onIncrement}
                  className="h-8 w-8 items-center justify-center rounded-full bg-orange-500"
                >
                  <Plus size={16} color="#FFFFFF" />
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={onIncrement}
                className="flex-row items-center gap-2 rounded-full bg-orange-500 px-6 py-3"
              >
                <Plus size={18} color="#FFFFFF" />
                <Text className="text-sm font-bold text-white">Add to Cart</Text>
              </Pressable>
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
