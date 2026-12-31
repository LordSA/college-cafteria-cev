# Cafeteria CEV Mobile (Expo)

Standalone Expo Router + TypeScript mobile app for students and faculty at College of Engineering Vadakara.

## Setup

1. Copy `.env.example` to `.env` and fill in your public backend and Supabase values:

```bash
cp .env.example .env
```

2. Install dependencies inside `mobile/`:

```bash
npm install
```

## Running in Expo Go

Start the Metro bundler and open in Expo Go (or an Android Studio emulator such as Pixel 10 Pro):

```bash
npx expo start
```

Native-only SDKs (`react-native-razorpay` and `@react-native-google-signin/google-signin`) are lazily guarded so the app boots and runs safely in Expo Go without crashing.

## Native Dev Build (with Razorpay & Google Sign-In)

```bash
npx expo prebuild --clean && npx expo run:android
```

## OTA Updates

Publish JS/UI updates to compatible app binaries using EAS Update:

```bash
eas update
```
