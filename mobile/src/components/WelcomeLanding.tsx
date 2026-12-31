import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { useApp } from '@/context/AppContext';
import { getGoogleSigninModule } from '@/lib/nativeBridges';
import { getSupabaseClient } from '@/lib/supabase';

export function WelcomeLanding() {
  const router = useRouter();
  const { env } = useApp();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    const google = getGoogleSigninModule();
    const supabase = getSupabaseClient();
    if (!google) {
      setError('Google Sign-In requires a native dev build. Use Sign In with email.');
      return;
    }
    if (!supabase) {
      setError('Authentication is not configured.');
      return;
    }
    setGoogleLoading(true);
    try {
      google.configure({
        webClientId: env.googleWebClientId || undefined,
      });
      await google.hasPlayServices();
      const result = await google.signIn();
      const idToken = result?.data?.idToken ?? result?.idToken ?? null;
      if (!idToken) {
        setError('Google Sign-In did not return an ID token.');
        return;
      }
      const { error: authErr } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });
      if (authErr) {
        setError(authErr.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <View className="flex-1 bg-[#FAFAF9]">
      <View className="h-[50%] w-full overflow-hidden bg-slate-900">
        <Image
          source={require('../../assets/images/welcome-hero.jpg')}
          className="h-full w-full opacity-90"
          resizeMode="cover"
        />
        <View className="absolute inset-0 bg-black/30" />
        <SafeAreaView edges={['top']} className="absolute left-5 right-5 top-2">
          <View className="flex-row items-center gap-2.5">
            <Image
              source={require('../../assets/images/splash-icon.png')}
              className="h-9 w-9 rounded-xl"
              resizeMode="contain"
            />
            <Text className="text-base font-bold tracking-tight text-white">Cafeteria CEV</Text>
          </View>
        </SafeAreaView>
      </View>

      <SafeAreaView edges={['bottom']} className="flex-1 justify-between px-6 pb-8 pt-6">
        <View>
          <Text className="text-3xl font-bold leading-tight text-slate-900">
            Welcome to{'\n'}
            <Text className="text-[#FF5200]">Cafeteria CEV</Text>
          </Text>
          <Text className="mt-2 text-sm font-medium text-slate-600">
            Order ahead, skip the queue, pick up fresh hot meals
          </Text>
        </View>

        {error ? (
          <View className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3">
            <Text className="text-xs font-medium text-rose-700">{error}</Text>
          </View>
        ) : null}

        <View className="gap-3">
          <Pressable
            onPress={() => router.push('/(auth)/signup')}
            className="items-center justify-center rounded-full bg-[#17181F] py-4"
          >
            <Text className="text-sm font-bold text-white">Create Account</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(auth)/login')}
            className="items-center justify-center rounded-full bg-[#FF5200] py-4"
          >
            <Text className="text-sm font-bold text-white">Sign In</Text>
          </Pressable>

          <Pressable
            onPress={handleGoogleSignIn}
            disabled={googleLoading}
            className="items-center justify-center rounded-full border border-slate-200 bg-white py-3.5"
          >
            {googleLoading ? (
              <ActivityIndicator color="#0F172A" />
            ) : (
              <Text className="text-sm font-semibold text-slate-900">Continue with Google</Text>
            )}
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}
