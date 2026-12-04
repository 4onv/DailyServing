# DailyServing

The Android app, iOS project and Chrome side panel share the planner in `www/`. The school directory and Waterloo demo travel with the app. Each installation keeps its own settings and meal-plan balance on that device.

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

On your first run, choose Waterloo and your meal plan. On **What’s left?**, tap **Sign in to WatCard** on mobile. In Chrome, select **Use my WatCard balance → Sign in to WatCard**. The official WatCard portal opens in your browser. After signing in, use your current meal funds, excluding Flex Dollars, to set up the planner.

1. To test an existing plan, open **My plan → WatCard account → Sign in to WatCard**. Waterloo lists this TouchNet portal under **Manage your WatCard**. Complete any university authentication in the browser, then open your card balance or transaction history. [Official WatCard account access](https://uwaterloo.ca/watcard/use-my-watcard)
2. **On a phone**, return to DailyServing. Choose **Enter meal balance** to update the allowance, or **Paste statement rows** to review purchases. Copy the column headings along with the purchases. **In Chrome**, click DailyServing in the toolbar on the signed-in WatCard tab, open **WatCard account**, then choose **Read WatCard tab**. During first-time setup the corresponding action is **Read meal-fund balance**. Pasting also works if the reader cannot recognize the layout.
3. Review the column labels, date order, and debit sign. If the statement omits the fund or transaction type, select only confirmed meal-fund purchases before continuing. Review individual rows before saving. Imported history goes into **Spending**. Confirm a current meal-fund balance separately to update the planner. A previously logged lunch should appear only once.

You can test the guest path offline using the $240 sample. The planner, menu suggestions and manual meal log are available before connecting an account. For a card-import test without personal data, paste the following fictional statement and select the purchases to keep.

```csv
Date,Merchant,Amount,Fund,Type
2026-12-02,Mudie's,4.00,Meal Plan,Purchase
2026-12-02,Campus shop,6.50,Flex,Purchase
```
