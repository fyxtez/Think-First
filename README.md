# Tauri Android Video App — Troubleshooting & Lessons Learned

## What We Built
A Tauri v2 Android app that plays an intro video (with sound) on launch and exits when the video ends.

---

## Issue 1: Video Not Loading (Big Play Button)

**Problem:** Video element showed a giant play button icon — the video file wasn't being found by the Android WebView.

**What didn't work:**
- `<source src="/think_first.mp4" />` from the `public/` folder
- `convertFileSrc()` from `@tauri-apps/api/core`

**Fix:** Import the video through Vite instead of relying on the public folder.

```tsx
import thinkFirstVideo from "../assets/think_first.mp4";
```

Also add to `vite.config.ts`:

```ts
assetsInclude: ['**/*.mp4'],
```

**Lesson:** On Tauri mobile, Vite bundling is more reliable than the `public/` folder for assets. Vite gives the WebView a URL it can actually resolve.

---

## Issue 2: Video Codec Error

**Error:** `PIPELINE ERROR DECODE: FAILED TO SEND AUDIO PACKET FOR DECODING`

**Problem:** The original MP4 used a codec Android WebView doesn't support (likely the audio track).

**Fix:** Re-encode with ffmpeg using Android-compatible codecs:

```bash
ffmpeg -i think_first.mp4 \
  -c:v libx264 -profile:v baseline -level 3.1 \
  -c:a aac -b:a 128k \
  -movflags +faststart \
  think_first_android.mp4
```

**Lesson:** Android WebView needs H.264 (baseline profile) video + AAC audio. The `-movflags +faststart` flag enables playback before full download.

---

## Issue 3: Autoplay Not Working

**Problem:** Android WebView blocks autoplay by default, even with the `autoPlay` attribute.

**Fix (two parts):**

**Kotlin side** — Edit `src-tauri/gen/android/app/src/main/java/com/<app_name>/app/MainActivity.kt`:

```kotlin
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.decorView.post {
        val webView = findWebView(window.decorView)
        webView?.settings?.mediaPlaybackRequiresUserGesture = false
    }
}

private fun findWebView(view: android.view.View): WebView? {
    if (view is WebView) return view
    if (view is android.view.ViewGroup) {
        for (i in 0 until view.childCount) {
            val result = findWebView(view.getChildAt(i))
            if (result != null) return result
        }
    }
    return null
}
```

**React side** — Force play programmatically:

```tsx
useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    video.play().then(() => {
        setTimeout(() => { video.muted = false; }, 300);
    });
}, []);
```

**Important:** Android WebView won't let you call `.play()` on a video with sound without a user gesture (tap). Starting muted tricks it into allowing autoplay. Then once it's already playing, we unmute it — at that point the WebView doesn't block it.
So the flow is:

`muted = true` → WebView allows .play()
.play() succeeds → video is now playing
`muted = false` → sound kicks in

If you tried muted = false from the start, .play() would be rejected and you'd get no video at all.

**Lesson:** `mediaPlaybackRequiresUserGesture = false` is the key Android WebView setting. Start muted to bypass autoplay restrictions, then unmute after playback begins. The 300ms delay gives the audio pipeline time to initialize.

---

## Issue 4: White Border Lines Around Video

**Problem:** Thin white lines appeared at edges of the screen.

**Fix:** Reset all default margins and use `position: fixed`:

```css
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html, body, #root {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
  margin: 0;
  padding: 0;
}
```

```tsx
<div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "#000" }}>
```

---

## How App Icons Work

`pnpm tauri icon /path/to/icon.png` generates `ic_launcher.png` and `ic_launcher_round.png` in all the `mipmap-*/` folders (mdpi, hdpi, xhdpi, etc.) with the correct sizes. Android's `AndroidManifest.xml` already references `android:icon="@mipmap/ic_launcher"` and `android:roundIcon="@mipmap/ic_launcher_round"` — so as long as the files have those exact names, Android picks them up automatically. No config changes needed.


---

## Issue 5: Flash of Play Button Before Video Starts

**Problem:** The default video play button icon flashed for ~0.2 seconds before playback began.

**Fix:** Black overlay that hides the video until it's playing (using refs to avoid re-renders that break audio):

```tsx
const overlayRef = useRef<HTMLDivElement>(null);

// In play().then():
if (overlayRef.current) {
    overlayRef.current.style.display = "none";
}

// In JSX:
<div ref={overlayRef} style={{
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    background: "#000", zIndex: 10,
}} />
```

**Lesson:** Don't use `useState` to toggle visibility — the re-render kills the audio stream. Manipulate the DOM directly via refs.

---

## Issue 6: Intermittent Sound Loss

**Problem:** Sound randomly didn't play on some app launches.

**Cause:** Race condition — WebView audio pipeline not ready when unmute happens.

**Fix:** 300ms-600ms delay before unmuting:

```tsx
video.play().then(() => {
    setTimeout(() => { video.muted = false; }, 300);
});
```

---

## Issue 7: App Exit After Video

**Problem:** `exit(0)` from `@tauri-apps/plugin-process` didn't work initially.

**Fix:** Install the plugin manually:

```bash
pnpm add @tauri-apps/plugin-process
```

Add to `src-tauri/Cargo.toml`:

```toml
tauri-plugin-process = "2"
```

Register in `src-tauri/src/lib.rs`:

```rust
tauri::Builder::default()
    .plugin(tauri_plugin_process::init())
    // ...
```

Add permission in `src-tauri/capabilities/default.json`:

```json
{
  "permissions": [
    "core:default",
    "process:default",
    "process:allow-exit"
  ]
}
```

---

## Useful Config Locations

| What | Where |
|------|-------|
| **App name (Tauri)** | `src-tauri/tauri.conf.json` → `"productName"` |
| **App name (Android)** | `src-tauri/gen/android/app/src/main/res/values/strings.xml` |
| **App icon** | Run `pnpm tauri icon /path/to/icon.png` (generates all sizes) |
| **Android icons (manual)** | `src-tauri/gen/android/app/src/main/res/mipmap-*/` |
| **Android WebView settings** | `src-tauri/gen/android/.../MainActivity.kt` |
| **Permissions** | `src-tauri/capabilities/default.json` |
| **Tauri plugins (Rust)** | `src-tauri/Cargo.toml` under `[dependencies]` |
| **Tauri plugins (JS)** | `pnpm add @tauri-apps/plugin-<name>` |

---

## Build & Install Commands

```bash
# Run on emulator (emulator must already be running with a selected phone before this) - Use Android Studio
pnpm tauri android dev

# After installing android studio, it was moved to /opt/ and to run it, execute this command in terminal:

/opt/android-studio/bin/studio

# Debug build (auto-signed, for testing)
pnpm tauri android build --debug

# Find the APK
find src-tauri/gen/android -name "*.apk"

# Install on phone via USB
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk

# Generate app icons from an image
pnpm tauri icon /path/to/icon.png

# My own phone Motorola Edge 60 Pro used this build command for app to work
pnpm tauri android build --debug --target aarch64

```