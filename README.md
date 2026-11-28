# ZukiBox

ZukiBox is a remote-friendly streaming app for Android TV and Google TV. Use the directional pad, OK, and Back to browse movies, anime, and cartoons, search with an onscreen keyboard, and control playback. My List and Continue Watching are stored on the device.

[Download the latest Android TV APK](https://github.com/zukito1411/ZukiBox/releases/latest/download/ZukiBox.apk)

The built-in catalog combines public Nuvio/Stremio-compatible manifests and open media libraries. PlavioHD and Animee's public Original Audio preset are checked automatically, and AnimePahe is queried when you search. Nuvio Catalog supplies international movie and series metadata, and ZukiBox only lists those results if a stream provider returns a compatible video. Stream links refresh when you start watching. The other sources include Internet Archive, Wikimedia Commons, NASA+, Blender Studio, and publisher feeds.

ZukiBox also reads MovieBox's public discovery feed. It matches those listings by title, format, and release year before checking available stream providers. On Android, the catalog also matches Cinemeta and Nuvio listings against VidSrc's movie and series indexes. Playable sources for the same title appear together on its detail page.

Use **K-drama**, **horror movies**, or **romance anime** to search by country, genre, or media category. Search matches titles and alternate names and excludes trailers and promotional material.

Playback availability depends on the provider and region. Direct streams use the in-app MP4 and HLS player. On Android, VidSrc opens in its own player view inside ZukiBox. Choose an episode and then select Play in the player. Press Back to return to the catalog. Account prompts, premium links, and streams requiring custom request headers are filtered out of direct sources.

**Series** groups videos by show when the source identifies the series. Open an episode list to watch or use **Next episode** in the player. Run `python3 scripts/refresh-official-catalog.py` to refresh the public feed metadata bundled with the browser and Android builds.

## Optional add-ons

Open **Remote & sources** and choose **Manage add-ons**. Paste a Stremio-compatible HTTPS `manifest.json` URL and select **Add**. If the provider requires configuration, use its configured manifest URL. The add-on needs to allow cross-origin JSON requests and return direct HTTPS video streams that Android WebView can play. The TV keyboard is available for entering the URL with a remote.

ZukiBox checks add-on catalogs and stream responses before showing a title. Stream-only add-ons can use Cinemeta title IDs to find matches.

## TV by country

Open **TV** and choose **Live channels** or **TV shows**. The country defaults to the device’s time zone or region. The country menu also offers **All countries** and remembers your selection.

Live channels use public broadcaster feeds. The country filter organizes channels and shows by source country. Providers still control playback access in your region.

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
