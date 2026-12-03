# DailyServing

**Dev Winter of Creativity 2026 · Software Development & Technology**

A Waterloo residence student has $240 left on their WatCard and twenty days until the end of exams. They’re standing in Village 1. Can they afford lunch at Mudie’s today and still have enough for dinner next week?

DailyServing helps them decide. Enter the remaining meal funds, choose the days you eat on campus, and see what a specific dish would leave in your balance. The Android app and Chrome side panel share the same planner.

![Campus selection, daily allowance, Waterloo dining hours and the estimated debit for a Tomato Grilled Cheese](releases/DailyServing-preview.webp)

## Try it

| Platform | Open the demo |
| --- | --- |
| Chrome 116+ on desktop | [Download the extension ZIP](releases/DailyServing-Chrome.zip?raw=true), extract it, then open `chrome://extensions`. Enable **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`. Open DailyServing from the Extensions menu. |
| Android 8+ | [Download the demo APK](releases/DailyServing-debug.apk?raw=true) and install it on a device with a current Android System WebView. |
| iPhone or iPad | Open the [iOS project](ios/) in Xcode 16+ on a Mac and run it on an iOS 16+ simulator. |

Choose the **Waterloo demo**, select **Traditional C**, and use the **$240 sample balance**. Each installation saves the balance and purchases on that device. [2½-minute walkthrough](DEMO.md) · [Build and installation instructions](INSTALL.md)

## One lunch, in dollars

On December 3, 2026, a student eating on campus every day through December 22 has **$12 in meal funds per day**. Excluding weekends leaves 14 dining days and raises the first day’s allowance to **$17.15**. The example uses Waterloo’s local date and its published final exam end date. [Academic calendar](https://uwaterloo.ca/important-dates/undergraduate/2026-2027/final-examinations-end)

Waterloo lists a **Tomato Grilled Cheese at Mudie’s** for **$7.99** in its fall Value Picks. On an active traditional plan, eligible purchases receive a 50% reduction, so the estimated WatCard debit is **$4.00**. In the $12 example that leaves **$8 for the day** and **$236 in the account**. When a kitchen publishes a dish without a price, the student can enter the counter price to make the same comparison. [Waterloo Value Picks](https://uwaterloo.ca/food-services/blog/affordable-meal-deals-value-picks) · [Traditional residence plan terms](https://uwaterloo.ca/food-services/traditional-residence-meal-plans)

## How it works

- The planner splits the remaining balance in integer cents across the student’s dining days. The student can skip weekends and university holidays, set their usual number of campus purchases, and filter for vegetarian or milder dishes. [Budget calculations](www/planner.js)
- The campus menu opens on today’s date in Waterloo, even after you preview a different budget day. **Open now** checks scheduled service in Eastern time, including exam closures, reduced hours and published breaks. Future dates show a preview. Meal suggestions combine venue hours, menu listings and estimated debit. Public Waterloo pages supply the schedules, dated specials and end-of-term dates. A bundled snapshot supports offline use. Stock and the final price at the counter can change. [Dining hours](https://uwaterloo.ca/food-services/locations-and-hours) · [Daily menus](https://uwaterloo.ca/food-services/daily-menu)
- HTML, CSS and JavaScript power the [shared interface](www/). A Java Android WebView, a Swift iOS WKWebView, and a Chrome Manifest V3 side panel run the same code. The user enters their balance and records purchases manually.
- The interface uses photos of Waterloo’s campus, residences and ceremonial seal. The six Value Picks have AI-generated dish illustrations. Photographer credits, licenses and original images are linked in the app and the [asset credits](ASSETS.md).

## What we built and what comes next

Manish Shrestha’s **BudgetSmart**, the winner of KOI’s Web Micro-Apps hackathon, inspired the student-budgeting idea. It grouped spending and showed scores. Our contribution is the step before a purchase, when a student needs to choose a dish at a particular counter. We built the campus planner, Waterloo data integration, item-by-item debit preview and device interfaces. Codex assisted with research, implementation, testing and visual design. [BudgetSmart winner announcement](https://engage.koi.edu.au/t126-no-code-hackathon-web-micro-apps-with-ai-recap/) · [Artwork, fonts and asset credits](ASSETS.md)

Waterloo’s traditional residence plans A, B and C are the working pilot. Other Canadian schools appear in the campus directory. Next we’d test estimates against volunteer students’ receipts and add another campus once we can verify its plan rules, hours and prices. DailyServing is an independent student project. [Canadian school directory](https://www.cicic.ca/869/do_an_advanced_search_in_the_directory_of_educational_institutions_in_canada.canada?t=1,2,3,4) · [Event submission guidelines](https://devwoc.devpost.com/)
