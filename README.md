# ZukiBox

ZukiBox is a remote-friendly streaming app for Android TV and Google TV. Use the directional pad, OK, and Back to browse movies, anime, and cartoons, search with an onscreen keyboard, and control playback. My List and Continue Watching are stored on the device.

[Download the latest Android TV APK](https://github.com/zukito1411/ZukiBox/releases/latest/download/ZukiBox.apk)

The app searches Internet Archive and Wikimedia Commons and includes official free uploads. Some providers open in their own app or a browser. Availability depends on the provider and region.

## Android releases

Every push to `main` queues a signed APK release. The Android package is `com.zukito.zukibox`, and the workflow run number increases the APK version code. The workflow verifies the APK certificate and checks it against previous public releases before publishing.

The workflow restores ZukiBox’s permanent signing key from a draft release visible to users with repository write access. Keep that draft private and retain it for future updates. The first workflow generates a ZukiBox-specific key unless all four optional Actions secrets are configured beforehand.

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded release keystore |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Release signing alias |
| `ANDROID_KEY_PASSWORD` | Signing key password |

## Build locally

Install JDK 21 and Android SDK Platform 35 with Build Tools 36.0.0, then set `ANDROID_HOME` to the SDK. Run `bash scripts/build-android.sh` to produce `build/android/ZukiBox-unsigned.apk`. Android 7.0 or newer is required.

To try the browser version, run `python3 -m http.server 8787 --directory web` and open `http://localhost:8787`.

The Zuki mark comes from [Space Impact Defenders 3D](https://github.com/zukito1411/Space-Impact-Defenders-3D-/blob/main/public/assets/brand/zuki-logo-v1.png).
