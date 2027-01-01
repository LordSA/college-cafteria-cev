import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { GoogleIcon } from '@/components/GoogleIcon';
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
      setError('Google Sign-In requires a native dev build. Use Start with email or Sign In.');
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
    <View style={{ flex: 1, backgroundColor: '#FAFAF9' }}>
      <View style={{ height: '50%', width: '100%', overflow: 'hidden', backgroundColor: '#1C1917', position: 'relative' }}>
        <Image
          source={require('../../assets/images/welcome-hero.jpg')}
          style={{ width: '100%', height: '100%' }}
          resizeMode="cover"
        />
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.32)' }} />
        <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 8, left: 24, right: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Image
              source={require('../../assets/images/splash-icon.png')}
              style={{ width: 36, height: 36, borderRadius: 10 }}
              resizeMode="contain"
            />
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#FFFFFF' }}>
              Cafeteria <Text style={{ color: '#FF5200' }}>CEV</Text>
            </Text>
          </View>
        </SafeAreaView>
      </View>

      <SafeAreaView edges={['bottom']} style={{ flex: 1, justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 20, paddingBottom: 28 }}>
        <View>
          <Text style={{ fontSize: 34, fontWeight: '900', lineHeight: 40, color: '#1C1917' }}>
            Welcome to{'\n'}
            Cafeteria <Text style={{ color: '#FF5200' }}>CEV</Text>
          </Text>
          <Text style={{ marginTop: 10, fontSize: 16, fontWeight: '500', lineHeight: 23, color: '#57534E' }}>
            Order ahead, skip the queue, pick up fresh hot meals
          </Text>
        </View>

        {error ? (
          <View style={{ borderRadius: 16, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: '500', color: '#BE123C' }}>{error}</Text>
          </View>
        ) : null}

        <View style={{ gap: 14 }}>
          <Pressable
            onPress={() => router.push('/(auth)/signup')}
            style={{ alignItems: 'center', justifyContent: 'center', borderRadius: 9999, backgroundColor: '#17181F', paddingVertical: 17 }}
          >
            <Text style={{ fontSize: 16, fontWeight: '700', color: '#FFFFFF' }}>Start with email</Text>
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ height: 1, flex: 1, backgroundColor: '#E7E5E4' }} />
            <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 1.5, color: '#A8A29E' }}>
              SIGN IN WITH
            </Text>
            <View style={{ height: 1, flex: 1, backgroundColor: '#E7E5E4' }} />
          </View>

          <Pressable
            onPress={handleGoogleSignIn}
            disabled={googleLoading}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 9999, borderWidth: 1, borderColor: '#E7E5E4', backgroundColor: '#FFFFFF', paddingVertical: 14 }}
          >
            {googleLoading ? (
              <ActivityIndicator color="#17181F" />
            ) : (
              <>
                <GoogleIcon size={18} />
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#1C1917' }}>
                  Continue with Google
                </Text>
              </>
            )}
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: '500', color: '#78716C' }}>
              Already have an account?
            </Text>
            <Pressable onPress={() => router.push('/(auth)/login')}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#FF5200' }}>Sign In</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
