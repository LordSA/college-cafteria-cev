import React, { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { CheckSquare, Eye, EyeOff, Square } from 'lucide-react-native';

import { GoogleIcon } from '@/components/GoogleIcon';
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
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 20 }}>
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 28, fontWeight: '800', color: '#1C1917' }}>Get started</Text>
            <Text style={{ marginTop: 4, fontSize: 13, fontWeight: '500', color: '#78716C' }}>
              Create a new account
            </Text>
          </View>

          {error ? (
            <View style={{ marginBottom: 14, borderRadius: 12, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', paddingHorizontal: 14, paddingVertical: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: '500', color: '#BE123C' }}>{error}</Text>
            </View>
          ) : null}

          {notice ? (
            <View style={{ marginBottom: 14, borderRadius: 12, borderWidth: 1, borderColor: '#A7F3D0', backgroundColor: '#ECFDF5', paddingHorizontal: 14, paddingVertical: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: '500', color: '#047857' }}>{notice}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={handleGoogleSignUp}
            disabled={loading}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingVertical: 14 }}
          >
            <GoogleIcon size={18} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#292524' }}>
              Continue with Google
            </Text>
          </Pressable>

          <View style={{ marginVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ height: 1, flex: 1, backgroundColor: '#E7E5E4' }} />
            <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 1.5, color: '#A8A29E' }}>
              OR
            </Text>
            <View style={{ height: 1, flex: 1, backgroundColor: '#E7E5E4' }} />
          </View>

          <View style={{ gap: 12 }}>
            <View>
              <Text style={{ marginBottom: 4, fontSize: 12, fontWeight: '600', color: '#44403C' }}>
                Full Name
              </Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your full name"
                placeholderTextColor="#A8A29E"
                style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, color: '#1C1917' }}
              />
            </View>

            <View>
              <Text style={{ marginBottom: 4, fontSize: 12, fontWeight: '600', color: '#44403C' }}>
                Email
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="student@college.edu"
                placeholderTextColor="#A8A29E"
                style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, color: '#1C1917' }}
              />
            </View>

            <View>
              <Text style={{ marginBottom: 4, fontSize: 12, fontWeight: '600', color: '#44403C' }}>
                Password
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16 }}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  placeholder="Min 6 chars"
                  placeholderTextColor="#A8A29E"
                  style={{ flex: 1, paddingVertical: 12, fontSize: 14, color: '#1C1917' }}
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

            <View>
              <Text style={{ marginBottom: 4, fontSize: 12, fontWeight: '600', color: '#44403C' }}>
                Confirm Password
              </Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showPassword}
                placeholder="Re-enter password"
                placeholderTextColor="#A8A29E"
                style={{ borderRadius: 16, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FAFAF9', paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, color: '#1C1917' }}
              />
            </View>

            <Pressable
              onPress={() => setAcceptedTerms((prev) => !prev)}
              style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              {acceptedTerms ? (
                <CheckSquare size={18} color="#FF5200" />
              ) : (
                <Square size={18} color="#A8A29E" />
              )}
              <Text style={{ flex: 1, fontSize: 12, color: '#57534E' }}>
                I agree to the <Text style={{ fontWeight: '700', color: '#FF5200' }}>Terms</Text> and{' '}
                <Text style={{ fontWeight: '700', color: '#FF5200' }}>Privacy Policy</Text>
              </Text>
            </Pressable>

            <Pressable
              onPress={handleSignup}
              disabled={loading}
              style={{ marginTop: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 9999, backgroundColor: '#FF5200', paddingVertical: 16 }}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ fontSize: 13, fontWeight: '800', letterSpacing: 1, color: '#FFFFFF' }}>
                  CREATE ACCOUNT
                </Text>
              )}
            </Pressable>
          </View>

          <View style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: '500', color: '#78716C' }}>
              Already have an account?
            </Text>
            <Pressable onPress={() => router.replace('/(auth)/login')}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#FF5200' }}>Sign In</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
