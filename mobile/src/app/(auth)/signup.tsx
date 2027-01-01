import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { CheckSquare, Eye, EyeOff, Square } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';
import { getGoogleSigninModule } from '@/lib/nativeBridges';
import { getSupabaseClient } from '@/lib/supabase';

export default function SignupScreen() {
  const router = useRouter();
  const { env } = useApp();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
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
    if (!displayName.trim() || !email.trim() || !password || !confirmPassword) {
      setError('Please complete all required fields.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters in length.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setError('You must accept the Canteen Usage Terms to proceed.');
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
            account_type: 'student',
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

  const handleGoogleSignUp = async () => {
    setError(null);
    setNotice(null);
    const google = getGoogleSigninModule();
    const supabase = getSupabaseClient();
    if (!google) {
      setError('Google Sign-In requires a native dev build. Use email signup in Expo Go.');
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
      setError(err instanceof Error ? err.message : 'Google Sign-Up failed.');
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
          <View className="mb-6">
            <Text className="text-3xl font-bold text-stone-900">Get started</Text>
            <Text className="mt-1 text-xs font-medium text-stone-500">Create a new account</Text>
          </View>

          {error ? (
            <View className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3">
              <Text className="text-xs font-medium text-rose-700">{error}</Text>
            </View>
          ) : null}

          {notice ? (
            <View className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <Text className="text-xs font-medium text-emerald-700">{notice}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={handleGoogleSignUp}
            disabled={loading}
            className="mb-5 items-center justify-center rounded-2xl border border-stone-200 bg-stone-50 py-3"
          >
            <Text className="text-xs font-bold text-stone-800">Continue with Google</Text>
          </Pressable>

          <View className="gap-3.5">
            <View>
              <Text className="mb-1.5 text-xs font-semibold text-stone-700">Full Name</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                placeholderTextColor="#A8A29E"
                className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3.5 text-sm text-stone-900"
              />
            </View>

            <View>
              <Text className="mb-1.5 text-xs font-semibold text-stone-700">Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="student@cev.ac.in"
                placeholderTextColor="#A8A29E"
                className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3.5 text-sm text-stone-900"
              />
            </View>

            <View>
              <Text className="mb-1.5 text-xs font-semibold text-stone-700">Password</Text>
              <View className="flex-row items-center rounded-2xl border border-stone-200 bg-stone-50 px-4">
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  placeholder="Minimum 6 characters"
                  placeholderTextColor="#A8A29E"
                  className="flex-1 py-3.5 text-sm text-stone-900"
                />
                <Pressable onPress={() => setShowPassword((prev) => !prev)} className="p-1">
                  {showPassword ? (
                    <EyeOff size={18} color="#78716C" />
                  ) : (
                    <Eye size={18} color="#78716C" />
                  )}
                </Pressable>
              </View>
            </View>

            <View>
              <Text className="mb-1.5 text-xs font-semibold text-stone-700">Confirm Password</Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showPassword}
                placeholder="Re-enter password"
                placeholderTextColor="#A8A29E"
                className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3.5 text-sm text-stone-900"
              />
            </View>

            <Pressable
              onPress={() => setAcceptedTerms((prev) => !prev)}
              className="mt-1 flex-row items-center gap-2.5"
            >
              {acceptedTerms ? (
                <CheckSquare size={18} color="#FF5200" />
              ) : (
                <Square size={18} color="#A8A29E" />
              )}
              <Text className="flex-1 text-xs text-stone-600">
                I accept the Canteen Usage Terms & Closed-Loop Wallet Policy
              </Text>
            </Pressable>

            <Pressable
              onPress={handleSignup}
              disabled={loading}
              className="mt-2 items-center justify-center rounded-full bg-[#FF5200] py-4"
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text className="text-sm font-bold text-white">Create Account</Text>
              )}
            </Pressable>
          </View>

          <View className="mt-8 flex-row items-center justify-center gap-1.5">
            <Text className="text-sm text-stone-500">Already have an account?</Text>
            <Pressable onPress={() => router.replace('/(auth)/login')}>
              <Text className="text-sm font-bold text-[#FF5200]">Sign in</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
