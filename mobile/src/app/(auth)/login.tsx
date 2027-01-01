import React, { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';

import { GoogleIcon } from '@/components/GoogleIcon';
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
      setError('Please enter both your email and password.');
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
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <View style={{ paddingHorizontal: 24, paddingTop: 12 }}>
        <Pressable
          onPress={() => router.replace('/(tabs)')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start' }}
        >
          <Image
            source={require('../../../assets/images/splash-icon.png')}
            style={{ width: 36, height: 36, borderRadius: 10 }}
            resizeMode="contain"
          />
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#1C1917' }}>
            Cafeteria <Text style={{ color: '#FF5200' }}>CEV</Text>
          </Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24 }}
      >
        <View style={{ marginBottom: 24 }}>
          <Text style={{ fontSize: 28, fontWeight: '800', color: '#1C1917' }}>Welcome back</Text>
          <Text style={{ marginTop: 4, fontSize: 13, fontWeight: '500', color: '#78716C' }}>
            Sign in to your account
          </Text>
        </View>

        {error ? (
          <View style={{ marginBottom: 16, borderRadius: 12, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', paddingHorizontal: 14, paddingVertical: 10 }}>
            <Text style={{ fontSize: 12, fontWeight: '500', color: '#BE123C' }}>{error}</Text>
          </View>
        ) : null}

        {notice ? (
          <View style={{ marginBottom: 16, borderRadius: 12, borderWidth: 1, borderColor: '#A7F3D0', backgroundColor: '#ECFDF5', paddingHorizontal: 14, paddingVertical: 10 }}>
            <Text style={{ fontSize: 12, fontWeight: '500', color: '#047857' }}>{notice}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={handleGoogleLogin}
          disabled={loading}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingVertical: 14 }}
        >
          <GoogleIcon size={18} />
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#292524' }}>
            Continue with Google
          </Text>
        </Pressable>

        <View style={{ marginVertical: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ height: 1, flex: 1, backgroundColor: '#E7E5E4' }} />
          <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 1.5, color: '#A8A29E' }}>
            OR
          </Text>
          <View style={{ height: 1, flex: 1, backgroundColor: '#E7E5E4' }} />
        </View>

        <View style={{ gap: 14 }}>
          <View>
            <Text style={{ marginBottom: 6, fontSize: 12, fontWeight: '600', color: '#44403C' }}>
              Email
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Your email"
              placeholderTextColor="#A8A29E"
              style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 13, fontSize: 14, color: '#1C1917' }}
            />
          </View>

          <View>
            <View style={{ marginBottom: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: '#44403C' }}>Password</Text>
              <Pressable onPress={handleForgotPassword}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: '#FF5200' }}>
                  Forgot password?
                </Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16 }}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholder="Password"
                placeholderTextColor="#A8A29E"
                onSubmitEditing={handleEmailLogin}
                returnKeyType="done"
                style={{ flex: 1, paddingVertical: 13, fontSize: 14, color: '#1C1917' }}
              />
              <Pressable onPress={() => setShowPassword((prev) => !prev)} style={{ padding: 4 }}>
                {showPassword ? (
                  <EyeOff size={18} color="#78716C" />
                ) : (
                  <Eye size={18} color="#78716C" />
                )}
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={handleEmailLogin}
            disabled={loading}
            style={{ marginTop: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 9999, backgroundColor: '#FF5200', paddingVertical: 16 }}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={{ fontSize: 13, fontWeight: '800', letterSpacing: 1, color: '#FFFFFF' }}>
                SIGN IN
              </Text>
            )}
          </Pressable>
        </View>

        <View style={{ marginTop: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: '500', color: '#78716C' }}>
            Don't have an account?
          </Text>
          <Pressable onPress={() => router.replace('/(auth)/signup')}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#FF5200' }}>Sign Up</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
