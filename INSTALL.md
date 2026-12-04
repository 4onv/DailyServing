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

On your first run, choose Waterloo and your meal plan. On **What’s left?**, Chrome offers **Use my WatCard balance**. Open your WatCard account summary, click DailyServing in Chrome’s toolbar on that tab, and choose **Read meal-fund balance**. Check the amount and term, then select **See my daily serving** to save. On mobile, **Check my WatCard balance** opens the official portal so you can read the amount and enter it yourself.

1. Open the planner and choose **My plan → WatCard and Waterloo LEARN**. To test LEARN in Chrome, click **Connect to LEARN** and allow the requested permission. Complete any university sign-in and Duo prompt on Waterloo’s tab. Once the LEARN homepage loads, return to the side panel and click **Check LEARN session**. A verified session means the university’s Brightspace service recognized you. **Remove LEARN access** revokes DailyServing’s permission. The mobile app opens LEARN in the system browser.
2. For card activity, open **Open my WatCard** and sign in on Waterloo’s linked account portal. Show the meal-fund balance or transaction history you want to use. With that tab active, click DailyServing in Chrome’s toolbar or Extensions menu, go to **WatCard and Waterloo LEARN** and choose **Read WatCard tab**. This reads the displayed table or an explicitly labelled meal balance. If the portal layout is unsupported, copy the heading row and purchase rows, then use **Paste statement rows**. Pasting is available on mobile too. [University’s WatCard portal information](https://uwaterloo.ca/watcard/use-my-watcard)
3. Review the column labels, date order, and debit sign. If the statement omits the fund or transaction type, select only confirmed meal-fund purchases before continuing. Review individual rows before saving. Imported history goes into **Spending**. Confirm a current meal-fund balance separately to update the planner. A previously logged lunch should appear only once.

You can test the guest path offline using the $240 sample. The planner, menu suggestions and manual meal log are available before connecting an account. For a card-import test without personal data, paste the following fictional statement and select the purchases to keep.

```csv
Date,Merchant,Amount,Fund,Type
2026-12-02,Mudie's,4.00,Meal Plan,Purchase
2026-12-02,Campus shop,6.50,Flex,Purchase
```
