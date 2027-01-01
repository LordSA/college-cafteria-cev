import React, { useEffect, useRef } from 'react';
import { BackHandler, Platform, Pressable, Text, ToastAndroid, View } from 'react-native';
import { Tabs, useSegments } from 'expo-router';
import { Home, ShoppingBag, User, UtensilsCrossed } from 'lucide-react-native';

import { useApp } from '@/context/AppContext';

interface CustomTabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string }>;
  };
  descriptors: Record<string, { options: { title?: string; tabBarLabel?: unknown } }>;
  navigation?: {
    emit: (e: { type: 'tabPress'; target: string; canPreventDefault: boolean }) => {
      defaultPrevented: boolean;
    };
    navigate: (name: string) => void;
  };
  navigateToTab?: (routeKey: string) => void;
}

function CustomTabBar({ state, descriptors, navigation, navigateToTab }: CustomTabBarProps) {
  const { session, storeStatus, cartCount } = useApp();

  if (!session || !storeStatus.is_open) {
    return null;
  }

  return (
    <View
      style={{
        position: 'absolute',
        bottom: 12,
        left: 14,
        right: 14,
        borderRadius: 9999,
        backgroundColor: 'rgba(255,255,255,0.97)',
        borderWidth: 1,
        borderColor: 'rgba(0,0,0,0.08)',
        padding: 6,
        flexDirection: 'row',
        alignItems: 'center',
        elevation: 10,
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.14,
        shadowRadius: 20,
      }}
    >
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const isFocused = state.index === index;
        const label =
          typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title ?? route.name;

        const onPress = () => {
          const event = navigation?.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event?.defaultPrevented) {
            if (navigation?.navigate) {
              navigation.navigate(route.name);
            } else if (navigateToTab) {
              navigateToTab(route.key);
            }
          }
        };

        const color = isFocused ? '#FF5200' : '#78716C';
        const iconSize = 24;

        const renderIcon = () => {
          if (route.name === 'index') return <Home size={iconSize} color={color} />;
          if (route.name === 'menu') return <UtensilsCrossed size={iconSize} color={color} />;
          if (route.name === 'cart') return <ShoppingBag size={iconSize} color={color} />;
          return <User size={iconSize} color={color} />;
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 9,
              borderRadius: 9999,
              backgroundColor: isFocused ? 'rgba(255, 82, 0, 0.14)' : 'transparent',
              borderWidth: isFocused ? 1 : 0,
              borderColor: isFocused ? 'rgba(255, 82, 0, 0.25)' : 'transparent',
            }}
          >
            <View style={{ position: 'relative' }}>
              {renderIcon()}
              {route.name === 'cart' && cartCount > 0 ? (
                <View
                  style={{
                    position: 'absolute',
                    top: -6,
                    right: -11,
                    minWidth: 20,
                    height: 20,
                    borderRadius: 9999,
                    backgroundColor: '#FF5200',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 5,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>
                    {cartCount}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={{
                fontSize: 12,
                marginTop: 4,
                fontWeight: isFocused ? '700' : '500',
                color,
              }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const segments = useSegments();
  const lastBackRef = useRef<number>(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const inTabs = segments[0] === '(tabs)';
      if (!inTabs) return false;
      const now = Date.now();
      if (now - lastBackRef.current < 2000) {
        BackHandler.exitApp();
        return true;
      }
      lastBackRef.current = now;
      ToastAndroid.show('Press back once more to close', ToastAndroid.SHORT);
      return true;
    });
    return () => sub.remove();
  }, [segments]);

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <CustomTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="menu" options={{ title: 'Menu' }} />
      <Tabs.Screen name="cart" options={{ title: 'Cart' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
