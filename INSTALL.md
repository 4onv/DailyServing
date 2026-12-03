# DailyServing

The Android app, iOS project and Chrome side panel share the planner in `www/`. The school directory and Waterloo demo travel with the app. Each installation keeps its own settings and meal-plan balance on that device.

## Android

Open `releases/DailyServing-debug.apk` on an Android 8 or newer device with a current Android System WebView. Android may ask for permission to install this local demo. If you already have a device connected for development, run `adb install -r releases/DailyServing-debug.apk`.

To rebuild on Windows, install JDK 17, Android SDK Platform 35 and Build Tools 35.0.0, set `JAVA_HOME` and `ANDROID_HOME`, and run `npm run android` from this folder. The script also accepts explicit SDK and JDK paths. It creates a local debug signing key in your user profile on first build. Keep that key if you want subsequent builds to update the same installed copy.

## Chrome desktop

Open `chrome://extensions`, switch on **Developer mode**, click **Load unpacked**, and choose the **releases/chrome** directory (the directory containing `manifest.json`). If using `releases/DailyServing-Chrome.zip`, extract it first and select the extracted directory. Click DailyServing in Chrome's Extensions menu to open the side panel. Chrome 116 or newer is required.

Run `npm run extension` after changing the shared app, then click **Reload** on the extension's card in Chrome. No package installation is needed for either npm script. The extension requests the side-panel permission and access to Waterloo's site for public dining and academic calendar data.

On a Windows machine with the Android build tools, `npm run package` rebuilds both releases, creates the Chrome ZIP, and verifies that every packaged app file matches the shared source.

## iPhone and iPad

On a Mac with Xcode 16 or newer, open `ios/DailyServing.xcodeproj`, select the DailyServing scheme and an iOS 16+ simulator, and run. To install on a physical device, select your signing team in the target's Signing & Capabilities settings. The Xcode project includes the shared `www/` directory by reference.

## Offline and live data

All three packages open locally. They request public updates from Waterloo's daily menu, dining locations/hours and exam end-date pages. The native wrappers restrict their read-only requests to these specific pages and open source links in the device browser.
