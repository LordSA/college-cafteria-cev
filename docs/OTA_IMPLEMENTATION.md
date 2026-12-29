# Over-The-Air (OTA) Web Bundle & Play Store Update Architecture

This guide documents how **Cafeteria CEV** delivers frontend UI and small feature updates directly to installed Tauri Android APKs (`customer/`) without requiring a full APK rebuild or Play Store submission every time, alongside native APK and Google Play Store updates when Kotlin/Rust binaries change.

---

## 1. Decision Matrix: Web OTA vs. Play Store / Direct APK

| Change Type | Delivery Mechanism | Requires Play Store / APK Reinstall? | Compatible Native Gate |
|---|---|---|---|
| React / Next.js UI styling, copy, layout fixes, component updates, non-breaking API field additions | **OTA Web Bundle** (`customer/out/` zipped -> Cloudflare R2) | **No** — downloaded in background & applied seamlessly | `native_version >= min_native_version` |
| New Android Kotlin bridge (`MainActivity.kt`), Rust plugins (`Cargo.toml`), Android permissions, SDK/icon changes | **Google Play Store** (`google_play_url`) or **Direct APK** (`latest_apk_url`) | **Yes** — triggers `AppUpdatePrompt` in-app modal | Bump `min_native_version` on future OTA bundles so older APKs don't fetch incompatible JS |

---

## 2. How Crash-Proof OTA Works End to End

```
1. Developer runs `node customer/scripts/publish-ota.mjs` (or uploads `.zip` in Admin -> Developer -> OTA Updates)
      │
      ├─► Exports static Next.js build (`customer/out/`)
      ├─► Packages PKZIP archive + computes SHA-256 hex digest
      ├─► Stores `.zip` in Cloudflare R2 (`ota/customer/<version>-<hash>.zip`)
      └─► Saves `ota_update_config` in Postgres `store_settings`

2. Installed Tauri Android App (`MainActivity.kt`) opens on device
      │
      ├─► `prepareActiveOtaBundleForBoot()` runs BEFORE WebView loads:
      │     ├─ Checks `nativeVersion`: if APK was upgraded via Play Store / APK, clears old OTA cache automatically
      │     ├─ Promotes verified `stagedVersion` -> `activeVersion` & arms a 15-second boot watchdog
      │     └─ If `bootFailures >= 2`, blacklists broken version, deletes it & reverts to APK-baked `out/` assets
      │
      ├─► `WebViewClient.shouldInterceptRequest` intercepts `https://tauri.localhost/*`:
      │     ├─ Serves matching static files (with canonical Zip Slip guard) from `filesDir/ota/bundles/<ver>/`
      │     └─ Any missing file or I/O error transparently delegates to APK built-in `baseWebViewClient`
      │
      └─► React mounts `OtaUpdateBridge.tsx`:
            ├─ Calls `window.AndroidOtaUpdater.confirmBoot()` (clears watchdog -> marks bundle healthy)
            └─ Calls `window.AndroidOtaUpdater.syncOta(API_BASE_URL)` on background coroutine:
                  ├─ Fetches `GET /api/v1/store-status/ota-manifest?native_version=<versionName>`
                  ├─ Verifies `enabled`, `compatible`, not already active/failed
                  ├─ Downloads `.zip` -> checks SHA-256 -> unzips safely -> verifies `index.html`
                  └─ Stages cleanly for next launch (or shows a tap-to-refresh pill if `apply_mode = "prompt_reload"`)
```

---

## 3. Security & Crash-Prevention Guarantees

1. **Zero Boot-Loop Watchdog:** Every newly activated OTA bundle starts with `pendingBootVersion = otaVersion` and `bootFailures = 1`.
   - When React mounts successfully, [OtaUpdateBridge.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/OtaUpdateBridge.tsx) calls `AndroidOtaUpdater.confirmBoot()`, cancelling the 15-second watchdog and clearing `pendingBootVersion`.
   - If JavaScript crashes or hangs before `confirmBoot()` runs (15s watchdog or 2 failed opens), Kotlin deletes that bundle, records it in `failedVersions`, and automatically boots the APK's original baked `out/` bundle.
2. **Cryptographic Integrity:** Downloads are verified byte-for-byte against the manifest's 64-character `SHA-256` checksum before unpacking. Corrupt or truncated downloads are discarded in `staging/`.
3. **Zip Slip & Path Traversal Defense:** Both zip extraction (`unzipSafely`) and HTTP interception (`resolveOtaWebResource`) validate canonical file paths against the bundle root directory (`startsWith(bundleRootCanonical + File.separator)`).
4. **Native APK Upgrade Cleanup:** Whenever Android `PackageInfo.versionName` changes (e.g., user updates from `1.4.3` to `1.5.0` via Google Play Store), stale OTA bundles from `1.4.3` are wiped automatically on first boot so the fresh Play Store assets take effect immediately.
5. **Origin & Bridge Preservation:** Because `WebView` remains on `https://tauri.localhost/`, all `@JavascriptInterface` native bridges (`AndroidGoogleAuth`, `AndroidRazorpay`, `AndroidNotifications`, `AndroidSystemBars`, `AndroidAppUpdater`, `AndroidOtaUpdater`) and `cafeteria://` deep links keep working identically.

---

## 4. Backend Contracts

### 4.1 `store_settings` Keys
- **`ota_update_config`** (managed in [otaConfig.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/utils/otaConfig.ts)):
  ```json
  {
    "enabled": true,
    "ota_version": "1.4.3+1",
    "bundle_url": "/api/v1/store-status/ota-bundle/ota/customer/1.4.3_1-a1b2c3d4e5f6.zip",
    "sha256": "64-hex-sha256-digest",
    "size_bytes": 2450120,
    "min_native_version": "1.4.3",
    "apply_mode": "next_launch",
    "notes": "Checkout UI polish",
    "previous_bundles": []
  }
  ```

### 4.2 REST Endpoints
- **Public Manifest:** `GET /api/v1/store-status/ota-manifest?native_version=<ver>` (`Cache-Control: no-store`)
- **Public Bundle Stream:** `GET /api/v1/store-status/ota-bundle/ota/<key>.zip` (`Content-Type: application/zip`, `Cache-Control: public, max-age=31536000, immutable`)
- **Developer Config (`developer` role):** `GET / PATCH /api/v1/admin/system/ota-config`
- **Developer Bundle Upload (`developer` role):** `POST /api/v1/admin/system/ota-upload` (`multipart/form-data` with `file` `.zip` and `ota_version`)

---

## 5. How to Publish Updates

### Option A: One-Command CLI Publish (`customer/scripts/publish-ota.mjs`)
1. Generate a zipped build locally (or build + upload directly with your Developer JWT):
   ```powershell
   Push-Location customer
   node scripts/publish-ota.mjs --api "https://your-worker.workers.dev" --token "<DEVELOPER_JWT>" --notes "Menu card spacing fix"
   Pop-Location
   ```
   - Optional flags:
     - `--version "1.4.3+2"` (defaults to `<tauri.conf.json version>+ota.<timestamp>`)
     - `--min-native "1.4.3"` (defaults to `customer/src-tauri/tauri.conf.json` `version`)
     - `--apply-mode "next_launch"` or `"prompt_reload"`
     - `--skip-build` (zips existing `customer/out/` without running `npm run build` again)

### Option B: Build Zipped Archive Manually + Admin Developer Console
1. Run `node scripts/publish-ota.mjs` inside `customer/` (without `--api`/`--token`) to create `ota-bundle-<version>.zip` and print its size and SHA-256.
2. Open **Admin -> Developer Options -> OTA Updates** ([DeveloperOtaTab.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/DeveloperOtaTab.tsx)).
3. Click **Upload Bundle .zip**, fill in **OTA Version Tag**, **Min Compatible APK Version**, toggle **OTA Active**, and click **Save & Publish OTA**.
4. To roll back any issue immediately, click **Pause OTA** or click **Rollback** on any entry under **Previous OTA Bundles**.

---

## 6. Play Store Native App Updates (APK / Rust / Kotlin Releases)

Whenever you publish a new binary release on Google Play:
1. Open **Admin -> Developer Options -> APK Configure** and set **Google Play Store** (`google_play_url`, e.g., `https://play.google.com/store/apps/details?id=xyz.shibili.campus.cafeteria`).
2. Bump **Latest Version** (e.g. `1.5.0`) to match your Play Store release.
3. Installed Tauri Android apps with `versionName < 1.5.0` will automatically show an **Update on Play Store** modal ([AppUpdatePrompt.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/AppUpdatePrompt.tsx)), opening the Play Store app cleanly via `AndroidAppUpdater.openPlayStore(...)` until the user updates to `1.5.0`.
4. Leave `google_play_url` blank if distributing sideloaded APKs directly via `latest_apk_url`.
