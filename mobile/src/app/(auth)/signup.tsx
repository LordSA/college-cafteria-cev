import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { getSupabaseClient } from '@/lib/supabase';

export default function SignupScreen() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSignup = async () => {
    setError(null);
    setNotice(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Authentication is not configured.');
      return;
    }
    if (!displayName.trim() || !email.trim() || password.length < 6) {
      setError('Enter your name, email, and a password of at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName.trim(),
            phone: phone.trim() || null,
          },
        },
      });
      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }
      if (data.session) {
        router.replace('/(tabs)');
      } else {
        setNotice('Account created. Check your email to verify, then sign in.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-white">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScrollView contentContainerClassName="flex-grow justify-center px-6 py-8">
          <View className="mb-8">
            <Text className="text-3xl font-bold text-slate-900">Create account</Text>
            <Text className="mt-2 text-sm text-slate-500">
              Join Cafeteria CEV for fast wallet checkout and digital pickup tokens.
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
              <Text className="mb-1.5 text-xs font-semibold text-slate-700">Full Name</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                placeholderTextColor="#94A3B8"
                className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm text-slate-900"
              />
            </View>

            <View>
              <Text className="mb-1.5 text-xs font-semibold text-slate-700">Phone (optional)</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="10-digit mobile number"
                placeholderTextColor="#94A3B8"
                className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm text-slate-900"
              />
            </View>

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
              <Text className="mb-1.5 text-xs font-semibold text-slate-700">Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="Minimum 6 characters"
                placeholderTextColor="#94A3B8"
                className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm text-slate-900"
              />
            </View>

            <Pressable
              onPress={handleSignup}
              disabled={loading}
              className="mt-2 items-center justify-center rounded-full bg-orange-500 py-4"
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text className="text-sm font-bold text-white">Sign Up</Text>
              )}
            </Pressable>
          </View>

          <View className="mt-8 flex-row items-center justify-center gap-1.5">
            <Text className="text-sm text-slate-500">Already have an account?</Text>
            <Pressable onPress={() => router.replace('/(auth)/login')}>
              <Text className="text-sm font-bold text-orange-600">Sign in</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
