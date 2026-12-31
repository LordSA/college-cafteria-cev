import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { getGoogleSigninModule } from '@/lib/nativeBridges';
import { getSupabaseClient } from '@/lib/supabase';

export default function LoginScreen() {
  const router = useRouter();
  const { env } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleEmailLogin = async () => {
    setError(null);
    setNotice(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Authentication is not configured.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authErr) {
        setError(authErr.message);
        return;
      }
      router.replace('/(tabs)');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setNotice(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Authentication is not configured.');
      return;
    }
    if (!email.trim()) {
      setError('Enter your email above to receive a password reset link.');
      return;
    }
    setLoading(true);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${env.webUrl}/reset-password`,
      });
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setNotice('Password reset link sent to your email.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setNotice(null);
    const google = getGoogleSigninModule();
    const supabase = getSupabaseClient();
    if (!google) {
      setError('Google Sign-In requires a native dev build. Use email login in Expo Go.');
      return;
    }
    if (!supabase) {
      setError('Authentication is not configured.');
      return;
    }
    setLoading(true);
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
        return;
      }
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-white">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1 justify-center px-6"
      >
        <View className="mb-8">
          <View className="mb-3 self-start rounded-full bg-orange-50 px-3 py-1">
            <Text className="text-xs font-bold uppercase tracking-wider text-[#FF5200]">
              Cafeteria CEV
            </Text>
          </View>
          <Text className="text-3xl font-bold text-slate-900">Welcome back</Text>
          <Text className="mt-2 text-sm text-slate-500">
            Sign in to order food, pay with wallet, and track pickup tokens.
          </Text>
        </View>

        {error ? (
          <View className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
            <Text className="text-xs font-medium text-red-700">{error}</Text>
          </View>
        ) : null}

        {notice ? (
          <View className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <Text className="text-xs font-medium text-emerald-700">{notice}</Text>
          </View>
        ) : null}

        <View className="gap-4">
          <View>
            <Text className="mb-1.5 text-xs font-semibold text-slate-700">Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="student@cev.ac.in"
              placeholderTextColor="#94A3B8"
              className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm text-slate-900"
            />
          </View>

          <View>
            <View className="mb-1.5 flex-row items-center justify-between">
              <Text className="text-xs font-semibold text-slate-700">Password</Text>
              <Pressable onPress={handleForgotPassword}>
                <Text className="text-xs font-semibold text-[#FF5200]">Forgot password?</Text>
              </Pressable>
            </View>
            <View className="flex-row items-center rounded-2xl border border-slate-200 bg-slate-50 px-4">
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholder="Enter your password"
                placeholderTextColor="#94A3B8"
                className="flex-1 py-3.5 text-sm text-slate-900"
              />
              <Pressable onPress={() => setShowPassword((prev) => !prev)} className="p-1">
                {showPassword ? (
                  <EyeOff size={18} color="#64748B" />
                ) : (
                  <Eye size={18} color="#64748B" />
                )}
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={handleEmailLogin}
            disabled={loading}
            className="mt-2 items-center justify-center rounded-full bg-[#FF5200] py-4"
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text className="text-sm font-bold text-white">Sign In</Text>
            )}
          </Pressable>

          <Pressable
            onPress={handleGoogleLogin}
            disabled={loading}
            className="items-center justify-center rounded-full border border-slate-200 bg-white py-3.5"
          >
            <Text className="text-sm font-semibold text-slate-900">Continue with Google</Text>
          </Pressable>
        </View>

        <View className="mt-8 flex-row items-center justify-center gap-1.5">
          <Text className="text-sm text-slate-500">New here?</Text>
          <Pressable onPress={() => router.push('/(auth)/signup')}>
            <Text className="text-sm font-bold text-[#FF5200]">Create account</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
