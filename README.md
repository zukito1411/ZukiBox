# ZukiBox

ZukiBox is a streaming app for Android TV, Google TV, Android phones, Windows, and desktop browsers. On TV, use the directional pad, OK, and Back to browse, search with an onscreen keyboard, and control playback. The mobile build opens in portrait and has its own My List and Continue Watching.

[Download ZukiBox for Android, Windows, or your browser](https://github.com/zukito1411/ZukiBox/releases/latest)

Home rotates through available popular movies and series with a crossfade between backdrops. Use the arrow buttons to change the featured title or pause the rotation. Rotation waits while the remote focus is on the featured title.

The built-in catalog combines public Nuvio/Stremio-compatible manifests and open media libraries. PlavioHD and Animee's public Original Audio preset are checked automatically, and AnimePahe is queried when you search. Nuvio Catalog supplies international movie and series metadata, and ZukiBox matches those listings to compatible streams and available player integrations. Stream links refresh when you start watching. The other sources include Internet Archive, Wikimedia Commons, NASA+, Blender Studio, and publisher feeds.

ZukiBox also reads MovieBox's public discovery feed. It matches those listings by title, format, and release year before checking available stream providers. On Android, the catalog also matches Cinemeta and Nuvio listings against VidSrc's movie and series indexes. Open a title to see its **Player sources**. ZukiBox checks compatible add-ons such as PlavioHD for streams while the details are open. On Android, valid IMDb movie and series listings also offer VidFast and BingeAPI. Those players check availability when opened and work independently of the VidSrc index.

Press OK on a search field to open the TV keyboard. Choose **Search** on the keyboard to move to the results, or press Back to return to the search field. Use **K-drama**, **horror movies**, or **romance anime** to search by country, genre, or media category. **Netflix shows** and **Netflix movies** use Nuvio's Netflix listings and look for available streams. Exact titles and alternate names rank first, and results show provider-supplied audio and subtitle labels when available.

Playback availability depends on the provider and region. ZukiBox prefers VidSrc when a matching title is available. On Android, select **Play** to start VidSrc. Use the directional pad and OK to select VidSrc’s gear or CC button, or tap those controls on a phone. **VidSrc controls** and the remote’s CC button move the pointer near the control bar. A direction or OK wakes the pointer after it hides. Press **Back** or **Menu** to show ZukiBox’s controls. Press Back again to leave the player. Connection drops and stalls retry the same VidSrc title from the last reported position. Playback status distinguishes an offline device from an episode or movie VidSrc reports unavailable. Choose **Other sources** to return to the source list for the same title or episode. Each source can have different title coverage and playback controls.

On Android, the Anime tab and title search use the public catalog at `gogoanimes.org`. The Anime tab retries temporary failures and offers **Retry Gogoanime**. Open **Episodes** to choose an episode inside ZukiBox. Long series have episode ranges, and **Subbed** or **Dubbed** is available when the provider lists both. The selected episode opens in a full-screen player view. Press **Back** to return to the selected episode in the episode picker.

**Continue watching** saves VidSrc and Gogoanime progress on the device and offers the next unwatched episode when it is listed. VidSrc opens at the saved timestamp. Gogoanime reopens the saved episode with its selected audio and displays the last reported time in the shelf.

When VidSrc or Gogoanime reports the end of an episode, **Next episode** appears if the catalog lists another episode. Press OK on the remote or tap the button to continue in the same player.

VidSrc manages resolution in its own gear menu. When ZukiBox plays a direct stream, selecting a resolution keeps it fixed during recovery. Choose **Auto** to let ZukiBox switch resolutions. Account prompts, premium links, and streams requiring custom request headers are filtered out of direct sources.

On Android, the supplied HdHub preset can also play verified public Matroska video links in the native player. ZukiBox checks the file format before offering it, prefers H.264 for those sources, and tries another file if playback fails. Native playback depends on the TV's supported codecs.

The in-app player starts with English captions enabled when available. It uses captions provided by streams, add-ons, and OpenSubtitles. Focus the timeline and press Left or Right to seek by ten seconds, or drag the timeline on touch screens. **Quality** offers the resolutions published by the stream. Auto uses the HLS player's adaptive quality selection when available. Intro and outro buttons appear when AniSkip or SkipDB supplies matching timings. All ZukiBox player controls, including **Back to ZukiBox**, hide after five seconds of playback without input. When playing a direct stream, press a direction, OK, or Menu to bring them back, or touch the screen.

**Series** groups videos by show when the source identifies the series. Open an episode list to watch or use **Next episode** in the player. Run `python3 scripts/refresh-official-catalog.py` to refresh the public feed metadata bundled with the browser and Android builds.

## Optional add-ons

Open **Remote & sources** and choose **Manage add-ons**. Paste a Stremio-compatible HTTPS `manifest.json` URL and select **Add**. Manifests for catalogs, streams, or subtitles are accepted. If the provider requires configuration, use its configured manifest URL. Catalogs are matched to playable streams from available providers. Subtitle sources are checked by title and episode. The TV keyboard is available for entering the URL with a remote.

Built-in discovery also checks Streaming Catalogs and Ultimate Smart Subs when their public manifests respond. Try **Disney+ shows**, **HBO Max series**, **Prime Video movies**, or **Apple TV+ shows**. Streaming add-ons that only return magnet links or torrent hashes need a separate playback service.

## TV by country

Open **TV** and choose **Live channels**, **Cable Channels**, or **TV shows**. The country defaults to the device’s time zone or region. The country menu also offers **All countries** and remembers your selection.

Live and cable channels use the IPTV-org channel, feed, and stream indexes along with bundled public streams. Cable Channels puts English feeds first, followed by mixed-language feeds that list English. **English only** shows feeds listed with English as their sole language. National Geographic links open the broadcaster’s site, where availability depends on the region or provider.

For live playback, ZukiBox selects an English audio rendition when the stream offers one. **Audio** switches among available languages. **Captions** uses the broadcaster’s timed subtitle or closed-caption tracks. Caption availability and timing come from the live stream.

ZukiBox draws supported subtitles at the bottom center with outlined white text. **Subtitle timing** moves cues earlier or later in half-second steps. On-demand videos also offer speed steps for subtitles that drift. **Reset** returns to the video clock at 0.0 s and 100%. Embedded provider players control their own subtitle appearance and timing.

## Browse by genre

Movies, Anime, Cartoons, and Series have genre filters under the search field and page controls above and below the catalog. **Trending** uses Cinemeta’s current Popular ordering when available. **Newest** and **A–Z** reorder the titles loaded so far. When you reach the end of the loaded list, **Next** checks the following catalog pages for compatible streams.

## Downloads

Each [release](https://github.com/zukito1411/ZukiBox/releases/latest) includes four downloads built from the same commit.

| Platform | File | How to use it |
| --- | --- | --- |
| Android TV and Google TV | `Zukibox-TV-{version}.apk` | Install the landscape TV app (`com.zukito.zukibox`). |
| Android phones | `ZukiBox-Mobile({version}).apk` | Install the mobile app (`com.zukito.zukibox.mobile`) for portrait browsing and landscape playback. |
| Windows x64 | `ZukiBox-Windows-x64-{version}.exe` | Run the EXE directly from a local drive. It bundles .NET and WebView2. The first launch unpacks the runtime, which needs about 1.2 GB of free space. |
| Desktop browser | `ZukiBox-Browser-{version}.html` | Download the file and open it in your browser. No server or installation is needed. |

Windows and browser builds use the web player. Streaming requires an internet connection. Some providers restrict browser requests or embedding. Android-only features such as the VidSrc integration, Gogoanime and native Matroska playback are unavailable in these builds. The Windows app stores its profile under `%LOCALAPPDATA%\ZukiBox`. Browser storage can vary by file path, so replacing an HTML file at the same location is best for keeping My List.

### Windows downloads

WebView2 is the Microsoft Edge component that displays the ZukiBox interface and plays web video. ZukiBox includes its own copy, so no separate installer or runtime download is required. Update ZukiBox to get newer bundled runtimes.

Each release uses a new self-signed Authenticode certificate. Windows can show an unknown-publisher warning. The app does not install the certificate into your trust store. To confirm the file came from the ZukiBox repository, use the [GitHub CLI](https://cli.github.com/) with the filename from your download.

```sh
gh attestation verify ZukiBox-Windows-x64-1.0.33.exe --repo zukito1411/ZukiBox
```

## Deploy the browser version to Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/zukito1411/ZukiBox)

1. Select **Deploy to Render**, sign in, and choose your workspace.
2. Review the static site from `render.yaml` and confirm the deployment.
3. Open the HTTPS address Render assigns after the build finishes.

The Blueprint publishes only `web/`. It needs no server process, secrets, or database. Automatic deploys are off by default. To follow new releases, connect your GitHub repository and enable **On Commit** for `main` in the site's **Settings**. If setting up a **Static Site** manually, leave the root directory blank, use `node --check web/app.js && node --test scripts/test-playback-sources.cjs` as the build command and `web` as the publish directory.

## Release workflow

Every push to `main` queues one release. The workflow signs the Windows app, checks that its bundled engine renders Home, records GitHub build provenance, signs both APKs with the existing certificate, and verifies all four downloads. Both APKs use the workflow run number as the version code. The five most recently published releases are retained. Older release pages and their downloads are deleted.

The workflow restores ZukiBox’s permanent signing key from a draft release visible to users with repository write access. Keep that draft private and retain it for future updates. The first workflow generates a ZukiBox-specific key unless all four optional Actions secrets are configured beforehand.

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded release keystore |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Release signing alias |
| `ANDROID_KEY_PASSWORD` | Signing key password |

## Build locally

Use Node.js 22 or newer to run `node scripts/build-browser.cjs`. Open `build/browser/ZukiBox.html` directly. To build the Windows EXE, first run the browser build. On Windows x64 with PowerShell 7 and the .NET 10 SDK, run the following commands.

```powershell
./scripts/prepare-webview2.ps1
dotnet publish windows/ZukiBox.csproj -c Release -o build/windows
./build/windows/ZukiBox.exe
```

The preparation script checks the download against the pinned SHA-256 digest and verifies the Microsoft signature. Maintainers should update the [Fixed Version x64 download](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) and digest together in `scripts/prepare-webview2.ps1` for security updates. Release builds use the Windows SDK's SignTool after publishing.

For Android, install JDK 21 and Android SDK Platform 35 with Build Tools 36.0.0, then set `ANDROID_HOME` to the SDK. Android 7.0 or newer is required.

- **TV** Run `bash scripts/build-android.sh` for `build/android/ZukiBox-unsigned.apk`.
- **Mobile** Run `bash scripts/build-android.sh mobile` for `build/android/ZukiBox-Mobile-unsigned.apk`.

To serve the unbundled web app during development, run `python3 -m http.server 8787 --directory web` and open `http://localhost:8787`.

The Zuki mark comes from [Space Impact Defenders 3D](https://github.com/zukito1411/Space-Impact-Defenders-3D-/blob/main/public/assets/brand/zuki-logo-v1.png).
