import React from 'react';
import { Text, View } from 'react-native';

export function EnvErrorBanner({ missingVars }: { missingVars: string[] }) {
  return (
    <View className="flex-1 items-center justify-center bg-white px-6">
      <View className="w-full max-w-md rounded-3xl border border-orange-200 bg-orange-50 p-6">
        <Text className="text-lg font-bold text-slate-900">Configuration Required</Text>
        <Text className="mt-2 text-sm leading-5 text-slate-600">
          Add the missing environment variables to mobile/.env before starting the app:
        </Text>
        <View className="mt-4 rounded-2xl bg-white p-3">
          {missingVars.map((name) => (
            <Text key={name} className="py-1 font-mono text-xs text-orange-700">
              {name}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}
