# Cafeteria CEV Mobile (Expo)

Official student and faculty mobile app for Cafeteria CEV, College of Engineering Vadakara.

- **Package / Application ID**: `xyz.shibili.campus.cafeteria`
- **Current App Version**: `1.5.2`
- **Android Version Code**: `6` (must be strictly greater than the previous Play Console release)
- **License**: Proprietary — All Rights Reserved ([LICENSE](./LICENSE))

---

## 1. Environment Setup

1. Copy `.env.example` to `.env` inside `mobile/`:

```bash
cp .env.example .env
```

2. Fill in your live public environment variables (no backend secrets):
   - `EXPO_PUBLIC_API_URL`
   - `EXPO_PUBLIC_WEB_URL`
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`

3. Install dependencies:

```bash
npm install
```

---

## 2. Testing in Expo Go (Emulator / Device)

```bash
npx expo start
```

Press `a` to open on your Android Studio emulator (e.g., Pixel 10 Pro). Native-only SDKs (`react-native-razorpay` and `@react-native-google-signin/google-signin`) are lazily guarded so Expo Go boots cleanly without crashing.

---

## 3. Native Dev Build (Razorpay & Google Sign-In Enabled)

```bash
npm install react-native-razorpay @react-native-google-signin/google-signin
npx expo prebuild --clean
npx expo run:android
```

---

## 4. Production Signed Build & Google Play Console Release

### Option A: EAS Cloud Build (Recommended)
1. Install and log in to EAS CLI:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Configure Play Store signing with your existing `release.keystore` (`canteen-key` alias from `customer/src-tauri/gen/android/release.keystore`):
   ```bash
   eas credentials -p android
   ```
   Select **Production** -> **Keystore: Set up a new keystore** -> **Upload an existing keystore** and upload `release.keystore` with alias `canteen-key`.
3. Build the signed Android App Bundle (`.aab`):
   ```bash
   eas build --platform android --profile production
   ```

### Option B: Local Signed `.aab` via Gradle
1. Generate the native `android/` project:
   ```bash
   npx expo prebuild --platform android --clean
   ```
2. Copy `release.keystore` and `keystore.properties` (with `keyAlias=canteen-key`) into `mobile/android/app/`, configure `signingConfigs.release` in `mobile/android/app/build.gradle`, and build:
   ```bash
   cd android
   ./gradlew bundleRelease
   ```
   Output: `mobile/android/app/build/outputs/bundle/release/app-release.aab`.

### Play Console Checklist
1. Increment `expo.version` and `expo.android.versionCode` in `mobile/app.json` before every upload.
2. Verify `android.package` is `xyz.shibili.campus.cafeteria` (must match your Play Console listing).
3. Upload the `.aab` in **Google Play Console -> Testing / Production -> Create new release**.
4. Confirm Data Safety & Permissions declarations (`CAMERA` for QR scanning).

---

## 5. OTA Updates (JS/UI Hotfixes)

For JS/UI updates that do not change native dependencies:

```bash
eas update --branch production --message "Update description"
```
