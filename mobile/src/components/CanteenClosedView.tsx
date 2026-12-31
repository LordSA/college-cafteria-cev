import React, { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Clock, RefreshCw } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';

export function CanteenClosedView() {
  const { storeStatus, refreshStoreStatus } = useApp();
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    await refreshStoreStatus();
    setTimeout(() => setChecking(false), 500);
  };

  return (
    <SafeAreaView className="flex-1 justify-center bg-[#FAFAF9] px-6">
      <View className="flex-row items-center gap-2.5">
        <Image
          source={require('../../assets/images/splash-icon.png')}
          className="h-9 w-9 rounded-xl"
          resizeMode="contain"
        />
        <Text className="text-xs font-bold uppercase tracking-wider text-slate-800">
          Cafeteria CEV
        </Text>
      </View>

      <Text className="mt-6 text-4xl font-bold text-slate-900">We Are Closed</Text>
      <Text className="mt-2 text-sm font-medium text-[#FF5200]">
        {storeStatus.message || "Sorry, our kitchen counter isn't accepting orders right now..."}
      </Text>

      <View className="mt-6 rounded-2xl border border-orange-200 bg-white p-5 gap-2.5">
        <View className="flex-row items-center gap-2">
          <Clock size={16} color="#FF5200" />
          <Text className="text-xs font-bold text-slate-900">Operating Hours</Text>
        </View>
        <View className="pl-6 gap-1.5">
          <View className="flex-row justify-between">
            <Text className="text-xs text-slate-500">Monday - Friday:</Text>
            <Text className="text-xs font-semibold text-slate-800">9:00 AM - 4:00 PM</Text>
          </View>
          <View className="flex-row justify-between">
            <Text className="text-xs text-slate-500">Break Time (Closed):</Text>
            <Text className="text-xs font-semibold text-slate-800">2:00 PM - 2:30 PM</Text>
          </View>
          <View className="flex-row justify-between">
            <Text className="text-xs text-slate-500">Saturday (Special Class):</Text>
            <Text className="text-xs font-semibold text-slate-800">9:00 AM - 4:00 PM</Text>
          </View>
        </View>
      </View>

      <Pressable
        onPress={handleCheck}
        disabled={checking}
        className="mt-6 flex-row items-center justify-center gap-2 rounded-full bg-[#FF5200] py-3.5"
      >
        <RefreshCw size={15} color="#FFFFFF" />
        <Text className="text-xs font-bold text-white">
          {checking ? 'Checking Status...' : 'Check If Open'}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}
