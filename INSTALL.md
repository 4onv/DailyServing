# Install DailyServing 1.1.0

[Chrome ZIP](releases/DailyServing-Chrome.zip?raw=true) · [Android demo APK](releases/DailyServing-debug.apk?raw=true) · [iOS source](ios/) · [Guest walkthrough](DEMO.md#try-the-sample-day)

The Android app, iOS project and Chrome side panel share the planner in `www/`. Each installation stores the balance, meal history, preferences and optional nutrition values locally. Receipts you enter on one device stay on that device.

Choose **Explore a sample day** at startup or under **My plan**. Open **Weekly planner → Build my week** and enter a $25 week cap. Compare the $22 preview with the $28 option. Sample edits exist only in memory. Exiting or reloading restores the regular profile. The live planner uses Waterloo time. If **For you** has no suggestions, check the selected date, service hours and remaining allowance. The guest walkthrough works even when kitchens are closed.

## Android

Open `releases/DailyServing-debug.apk` on an Android 8 or newer device with a current Android System WebView. Android may ask for permission to install this local demo. If you already have a device connected for development, run `adb install -r releases/DailyServing-debug.apk`.

To rebuild on Windows, install JDK 17, Android SDK Platform 35 and Build Tools 35.0.0, set `JAVA_HOME` and `ANDROID_HOME`, and run `npm run android` from this folder. The script also accepts explicit SDK and JDK paths. It creates a local debug signing key in your user profile on first build. Keep that key if you want subsequent builds to update the same installed copy.

## Chrome desktop

Open `chrome://extensions`, switch on **Developer mode**, click **Load unpacked**, and choose the **releases/chrome** directory (the directory containing `manifest.json`). If using `releases/DailyServing-Chrome.zip`, extract it first and select the extracted directory. Click DailyServing in Chrome's Extensions menu to open the side panel. Chrome 116 or newer is required.

Run `npm run extension` after changing the shared app, then click **Reload** on the extension's card in Chrome. If updating a previously unpacked ZIP, replace the contents of the directory you originally loaded and click **Reload** there to keep the existing profile. The extension uses Waterloo’s public site for dining data. Optional account features request their permissions when you choose them.

On a Windows machine with the Android build tools, `npm run package` rebuilds both releases, creates the Chrome ZIP, and verifies that every packaged app file matches the shared source.

## iPhone and iPad

On a Mac with Xcode 16 or newer, open `ios/DailyServing.xcodeproj`, select the DailyServing scheme and an iOS 16+ simulator, and run. To install on a physical device, select your signing team in the target's Signing & Capabilities settings. The Xcode project includes the shared `www/` directory by reference.

## Offline and live data

All three packages open locally. They request public updates from Waterloo's daily menu, dining locations/hours and exam end-date pages. The native wrappers restrict their read-only requests to these specific pages and open source links in the device browser.

## Test with your Waterloo account

On your first run, choose Waterloo and your meal plan. On **What’s left?**, choose **Use my WatCard balance and history** to bring in your current meal funds and approved purchases. Finishing setup saves them to Spending. You can also type a balance or use the $240 demo.

1. **In Chrome**, open DailyServing on any tab and choose **My plan → WatCard account → Connect WatCard**. Grant the optional TouchNet site permission. If Waterloo asks you to sign in, use the small university sign-in window. When it closes, the sidebar shows the result. A valid WatCard session in the same browser profile can be used again. You can revoke site access under **WatCard account → Remove WatCard access**. [Official WatCard account access](https://uwaterloo.ca/watcard/use-my-watcard)
2. From **Spending**, use **Sync WatCard purchases → Connect WatCard** to refresh your history. You can turn off **Also update my meal-plan balance** before connecting. The extension requests the term’s date range from Waterloo and saves purchases locally. Choose **7 days**, **30 days** or **Entire term** to see your spending, restaurant frequency and highest-spend restaurant. Tap an entry to add a dish name or identify a restaurant. If Waterloo returns partial history, a note appears under the sync button.
3. **On a phone**, open **Spending → Sync WatCard purchases → Connect WatCard**, or connect while entering your starting balance. Finish Waterloo sign-in in the window that opens and leave it open while DailyServing reads your account. After the window closes, check Spending. If your sign-in method requires a system browser, choose **Open in browser**, then return and use **Enter meal balance** or **Paste statement rows**. For a pasted statement, include the column headings, check the date format and debit sign, then review the purchases before saving. The paste option also works in Chrome.

You can test the guest path offline using the $240 sample. The planner, menu suggestions and manual meal log are available before connecting an account. For a card-import test without personal data, paste the following fictional statement and select the purchases to keep.

```csv
Date,Merchant,Amount,Fund,Type
2026-12-02,Mudie's,4.00,Meal Plan,Purchase
2026-12-02,Campus shop,6.50,Flex,Purchase
```

## Release checks

Run **npm test** for the Node test suite. After **npm run extension**, run **node scripts/test-kitchen.cjs** in a development environment with Playwright, Chromium and WebKit installed. The smoke test uses a temporary profile, a fixed clock and offline data. It checks the two-meal flow, receipt reconciliation, saved dishes, service times, sample isolation and narrow layouts.

Run **node scripts/refresh-recipes.mjs** after refreshing the dated snapshot. The script extracts ingredient and Contains fields from official UW recipe links. Review the output before packaging. The sample and its tests depend on the December 11 menu, so retain that day when rotating the offline snapshot.

These files are for direct testing. The Android APK is debug-signed, Chrome loads unpacked, and an iOS device build needs a signing team. Store publication, physical-device sign-in and production signing remain separate release steps.
