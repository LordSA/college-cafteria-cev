import React from 'react';
import { Linking, Modal, Pressable, Text, View } from 'react-native';
import { Download, X } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';

export function AppUpdateModal() {
  const { appVersion, updateConfig, updatePromptVisible, dismissUpdatePrompt } = useApp();

  if (!updatePromptVisible || !updateConfig) {
    return null;
  }

  const targetUrl = String(
    updateConfig.google_play_url || updateConfig.latest_apk_url || ''
  ).trim();

  const handleUpdate = async () => {
    if (targetUrl) {
      await Linking.openURL(targetUrl).catch(() => {});
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismissUpdatePrompt}>
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-sm rounded-3xl bg-white p-6">
          <View className="flex-row items-center justify-between">
            <View className="h-11 w-11 items-center justify-center rounded-full bg-orange-50">
              <Download size={20} color="#FF5200" />
            </View>
            <Pressable
              onPress={dismissUpdatePrompt}
              className="h-8 w-8 items-center justify-center rounded-full bg-slate-100"
            >
              <X size={16} color="#0F172A" />
            </Pressable>
          </View>

          <Text className="mt-4 text-xl font-bold text-slate-900">
            Update Available (v{updateConfig.latest_version})
          </Text>
          <Text className="mt-1 text-xs text-slate-500">
            Installed: v{appVersion}
            {updateConfig.latest_size ? ` \u2022 ${updateConfig.latest_size}` : ''}
          </Text>

          {updateConfig.latest_notes ? (
            <View className="mt-4 rounded-2xl bg-slate-50 p-3.5">
              <Text className="text-xs leading-5 text-slate-700">{updateConfig.latest_notes}</Text>
            </View>
          ) : null}

          <View className="mt-6 flex-row gap-3">
            <Pressable
              onPress={dismissUpdatePrompt}
              className="flex-1 items-center justify-center rounded-full border border-slate-200 py-3.5"
            >
              <Text className="text-xs font-bold text-slate-700">Later</Text>
            </Pressable>
            <Pressable
              onPress={handleUpdate}
              className="flex-1 items-center justify-center rounded-full bg-[#FF5200] py-3.5"
            >
              <Text className="text-xs font-bold text-white">Update Now</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
