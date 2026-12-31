import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell, CheckCheck, CreditCard, Download, Package, Sparkles, Store, X } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import type { NotificationCategory, NotificationFeedItem } from '@/types/api';

function CategoryIcon({ category }: { category: NotificationCategory }) {
  switch (category) {
    case 'order_updates':
      return <Package size={16} color="#FF5200" />;
    case 'canteen_status':
      return <Store size={16} color="#FF5200" />;
    case 'app_updates':
      return <Download size={16} color="#FF5200" />;
    case 'pay_later_dues':
      return <CreditCard size={16} color="#FF5200" />;
    default:
      return <Sparkles size={16} color="#FF5200" />;
  }
}

function mapRoute(route: string): '/(tabs)' | '/(tabs)/menu' | '/(tabs)/wallet' | '/(tabs)/orders' | '/(tabs)/profile' | '/cart' {
  const clean = route.toLowerCase();
  if (clean.includes('wallet')) return '/(tabs)/wallet';
  if (clean.includes('order')) return '/(tabs)/orders';
  if (clean.includes('profile')) return '/(tabs)/profile';
  if (clean.includes('menu')) return '/(tabs)/menu';
  if (clean.includes('cart') || clean.includes('checkout')) return '/cart';
  return '/(tabs)';
}

export function NotificationBellButton({ onPress }: { onPress: () => void }) {
  const { session, notificationConfig, unreadCount } = useApp();

  if (!session?.access_token || !notificationConfig.enabled) {
    return null;
  }

  return (
    <Pressable
      onPress={onPress}
      className="relative h-9 w-9 items-center justify-center rounded-full bg-white"
    >
      <Bell size={16} color="#0F172A" />
      {unreadCount > 0 ? (
        <View className="absolute -right-1 -top-1 min-w-[18px] items-center justify-center rounded-full bg-slate-900 px-1 py-0.5">
          <Text className="text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function NotificationToastBanner() {
  const router = useRouter();
  const { activeToast, dismissToast, markNotificationRead } = useApp();

  if (!activeToast) return null;

  const handleTap = () => {
    markNotificationRead(activeToast.id);
    if (activeToast.route) {
      router.push(mapRoute(activeToast.route));
    }
  };

  return (
    <View className="absolute left-4 right-4 top-12 z-50 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-lg flex-row items-start gap-3">
      <View className="h-8 w-8 items-center justify-center rounded-full bg-orange-50">
        <Bell size={15} color="#FF5200" />
      </View>
      <Pressable onPress={handleTap} className="flex-1">
        <Text numberOfLines={1} className="text-xs font-bold text-slate-900">
          {activeToast.title}
        </Text>
        <Text numberOfLines={2} className="mt-0.5 text-[11px] text-slate-500">
          {activeToast.message}
        </Text>
      </Pressable>
      <Pressable onPress={dismissToast} className="p-1">
        <X size={15} color="#94A3B8" />
      </Pressable>
    </View>
  );
}

export function NotificationSheetModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { notifications, markNotificationRead, markAllNotificationsRead } = useApp();

  const handleOpenItem = (item: NotificationFeedItem) => {
    markNotificationRead(item.id);
    onClose();
    if (item.route) {
      router.push(mapRoute(item.route));
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 justify-end bg-black/45" onPress={onClose}>
        <Pressable
          className="max-h-[78%] rounded-t-3xl bg-white px-5 pb-8 pt-4"
          onPress={(e) => e.stopPropagation()}
        >
          <View className="mb-3 items-center">
            <View className="h-1 w-12 rounded-full bg-slate-200" />
          </View>

          <View className="mb-4 flex-row items-center justify-between">
            <Text className="text-lg font-bold text-slate-900">Notifications</Text>
            <View className="flex-row items-center gap-2">
              {notifications.length > 0 ? (
                <Pressable
                  onPress={markAllNotificationsRead}
                  className="flex-row items-center gap-1 rounded-full bg-slate-100 px-3 py-1.5"
                >
                  <CheckCheck size={14} color="#0F172A" />
                  <Text className="text-xs font-semibold text-slate-700">Clear all</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={onClose}
                className="h-8 w-8 items-center justify-center rounded-full bg-slate-100"
              >
                <X size={16} color="#0F172A" />
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerClassName="gap-2.5 pb-4">
            {notifications.length === 0 ? (
              <View className="items-center py-12">
                <Bell size={28} color="#CBD5E1" />
                <Text className="mt-3 text-sm font-bold text-slate-900">All caught up</Text>
                <Text className="mt-1 text-center text-xs text-slate-500">
                  Order status alerts, canteen notices, and updates appear here.
                </Text>
              </View>
            ) : (
              notifications.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => handleOpenItem(item)}
                  className="flex-row items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <View className="h-9 w-9 items-center justify-center rounded-full bg-orange-50">
                    <CategoryIcon category={item.category} />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-bold text-slate-900">{item.title}</Text>
                    <Text className="mt-0.5 text-xs leading-4 text-slate-600">{item.message}</Text>
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
