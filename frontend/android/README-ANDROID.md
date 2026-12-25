# Android build

This folder is a Capacitor Android project generated from `frontend/dist`.

## App identity

- Application ID: `com.citytraffic.app`
- App name: `City Traffic Updates`
- Android scheme: `https`
- Minimum SDK: 26

## Required local tools

The Android SDK and a JDK are not installed in this workspace yet. Install Android Studio with its bundled JDK and Android SDK, then accept all SDK licenses before building.

## Build

Set the production API URL before building so it is embedded in the Android bundle:

```powershell
cd frontend
Copy-Item .env.example .env.android
# Edit .env.android:
# VITE_API_URL=https://your-api-domain
# VITE_WS_URL=wss://your-api-domain
npm run android:aab
```

Debug APK:

```powershell
npm run android:apk
```

The AAB is written to `frontend/android/app/build/outputs/bundle/release/app-release.aab` after a successful Gradle build.

For a signed release AAB, set these environment variables before the command and keep the keystore outside the repository:

```powershell
$env:ANDROID_KEYSTORE_FILE="C:\secure\city-traffic-upload.jks"
$env:ANDROID_KEYSTORE_PASSWORD="<store-password>"
$env:ANDROID_KEY_ALIAS="city-traffic"
$env:ANDROID_KEY_PASSWORD="<key-password>"
```

Without those variables Gradle produces an unsigned release AAB.

## Native behavior

- Status bar uses light icons over the dark app background.
- Launch splash uses the generated traffic-light artwork.
- Android back navigates browser history, then exits at the app root.
- `localhost`, `127.0.0.1`, and emulator host `10.0.2.2` allow cleartext for local development; production API URLs should use HTTPS.
- Backend `CORS_ORIGINS` must include `https://localhost` for Capacitor WebView requests and WebSocket upgrades.
- PWA service worker caching remains available in the Capacitor WebView.
