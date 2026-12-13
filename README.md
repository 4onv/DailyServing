# DailyServing

**[Dev Winter of Creativity 2026](https://devpost.com/software/dailyserving) · Software Development & Technology · v1.1.0**

**I have $240 left and 20 days until finals end. Can I get the grilled cheese at Mudie’s and still afford dinner?**

At Waterloo, a [meal plan](https://uwaterloo.ca/food-services/traditional-residence-meal-plans) lets students prepay for campus food. They pay with their student ID, the **WatCard**. DailyServing turns the remaining meal funds into a daily allowance, checks which kitchens are serving and estimates the charge for each dish. In this example, lunch uses $4 of a $12 day, leaving **$8 for dinner**.

[Watch the narrated demo on YouTube](https://youtu.be/3LGmKmXdMeI) · [Download the Waterloo pilot](https://github.com/4onv/DailyServing/releases/tag/v1.1.0-rc.1) · [Try the walkthrough](DEMO.md)

## How far can $25 go?

Choose **Explore a sample day → Weekly planner → Build my week**. Leave the times and $3 daily cushion as they are. Enter **25** under **Week cap** and preview the week. The December 11 sample finds **six meals across three days for $22**. Tap **Compare options**. A $28 cap fits **eight meals on four days** by changing the mix of dishes. Try that option, pin a pair or skip a day. Save the batch and use **Undo this batch** to remove just those plans.

| Preview | Compare caps | Adjust dining days |
| --- | --- | --- |
| ![A $22 preview with lunch and dinner](releases/weekly-preview.png) | ![Additional days under different spending caps](releases/weekly-compare.png) | ![A long Friday and two days away with $24 held back](releases/weekly-calendar.png) |

These tools arrived after the narrated demo. Try them in the Chrome side panel or the Android build.

- **Dining calendar** splits funds into one share for a half day, two for a full day and three for a long day. Mark a whole range away or repeat the same weekday. A dated reserve stays out of estimates until its release morning. This setting never locks actual WatCard funds.
- **Build my week** checks lunch and dinner times, food preferences, priced listings and daily limits. It leaves days with existing plans alone. The cap covers new pairs only. Compare price, variety and saved dishes across the suggested pairs. The estimates cover listed items, which can include small sides.
- **Plan check** flags changes in prices, listings, preferences, timing and budget. Review an updated estimate before applying it. When logging today’s meal, review possible matches from Spending to finish the plan using a receipt you already recorded. Confirming an unnamed import adds the dish name. You can undo the match.
- **My price book** separates payment methods and shows receipts, counter medians, price ranges and matching listings. **Spending trends** compares the last 7 or 30 days with the preceding period. Averages use days with recorded purchases. Unnamed receipts count toward dining totals when classified as dining, never toward dish rankings.

The [week builder](www/weekly-builder.js) and [cap comparison](www/week-comparison.js) use integer cents. [Calendar changes](www/dining-calendar.js), [receipt matches](www/receipt-match.js) and [purchase comparisons](www/receipt-book.js) run locally.

![Between Classes shows a $3.50 lunch and an estimated arrival 13 minutes before class.](releases/DailyServing-Between-Classes.png)

## Can I eat between classes?

Open **Explore a sample day → Between classes**. Leave Mathematics & Computer (MC) at 12:30 pm. Your next class starts at the Davis Centre (DC) at 1:05 pm. Set aside $4 and tap **Find food on the way**.

The sample finds a **$3.50 falafel salad at Shawarma Hub** in the Student Life Centre. It estimates two minutes to the counter, five to order, ten to eat and five to reach DC. You arrive at 12:52 pm with $8.50 of the day's allowance unplanned.

- Change your walking pace, queue, eating time and early arrival target. Sort by walking time, price or saved dishes. When your budget is too tight, the planner shows the gap before offering to lower your reserve.
- Save the break on this device, compare the next seven days or add a meal to **My day**. **Replan** lets you review a replacement before changing your schedule. A plan never charges your WatCard.
- The [planner](www/break-planner.js) checks published outlet hours through the queue and uses eligible dishes with listed prices. Walks use 1.3 times the straight-line distance between building centres and a pace of 60, 75 or 90 metres per minute. These estimates omit entrances, construction, stairs and live line lengths. [Map credits](MAP-DATA.md)

![DailyServing’s campus menu, Lemon Pepper Tofu ingredients and two scheduled meals](releases/DailyServing-menu.png)

## Try the two-meal planner

Choose **Explore a sample day** at launch or in **My plan**. It opens a saved December 11, 2026 lunch service, even if campus is closed when you try it. The sample starts with $144 for 12 days. Your real profile stays separate and **Exit sample** discards your practice entries.

- **Pick two meals automatically.** Tap **Plan my day → Find two meals**, set lunch and dinner times, and keep $3 aside. Compare combinations under $9, including an option to stay in the same building. Saved favourites rank first. Review the pair before adding both to your day.
- **Build your own day.** Open **Menu** and search for **rev tofu**. Check the Hot Dish station at REVelation and enter $9.50 as an example posted price. Plan Lemon Pepper Tofu at 12:30 and Tomato Grilled Cheese at Mudie’s at 6 pm. Two estimated debits of $4.75 and $4 leave **$3.25** of the $12 allowance.
- **Check the receipt.** Open **My day → Log receipt** and enter the amount you paid. Only a confirmed meal-fund deduction reduces the balance. The rest of the day stays planned.

## Try a change of plans

Start with **Explore a sample day**. In **Plan my day**, find two meals at 12:30 and 18:00 with $3 kept aside. Add the $7 breakfast bagel and falafel salad pair.

1. **Swap lunch.** Choose Dill Slaw Fries instead of the bagel. The extra 50¢ leaves $4.50 after both meals. **Undo plan change** restores the last edit while the day is open.
2. **Repeat this day.** Monday can take the same meals. Saturday has different listings. Use **See other pairs** to compare alternatives at the same times. Confirm a pair to save it. Plans never overwrite a populated day.
3. **Week ahead** shows the next seven calendar days or the rest of the term, whichever is shorter. Check each allowance and tap a day to edit. Use **Find one meal** to fill a gap without repeating a planned dish.
4. **Term forecast** previews a spending pace without changing your balance. With $144 left, $7.50 planned today and $10 in reserve, spending $13 on each of the next 11 dining days leaves a $16.50 shortfall. Try $11.50 a day to keep the full $10 reserve through December 22.

Forecasts use the remaining balance and dining days. The daily scenario includes all later meals. Listings can change, and the kitchen can confirm availability.

The film uses Quinn’s voice recordings over animated app captures and an original instrumental score. Codex helped assemble the motion graphics, mix and captions. [Local film](releases/DailyServing-Showcase.mp4?raw=true) · [English captions](releases/DailyServing-Showcase.srt)

## Install

| Platform | Open the demo |
| --- | --- |
| Chrome 116+ on desktop | [Download the extension ZIP](releases/DailyServing-Chrome.zip?raw=true), extract it, then open `chrome://extensions`. Enable **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`. Open DailyServing from the Extensions menu. |
| Android 8+ | [Download the demo APK](releases/DailyServing-debug.apk?raw=true) and install it on a device with a current Android System WebView. |
| iPhone or iPad | Open the [iOS project](ios/) in Xcode 16+ on a Mac and run it on an iOS 16+ simulator. |

Use DailyServing without signing in. Choose the **Waterloo demo**, select a residence plan, and enter your remaining meal funds or use the **$240 sample balance**. An MKV or off-campus student can choose **Advantage E**. A Village 1 student can choose **Traditional C**. The daily allowance, meal suggestions, manual log and spending charts all work in this mode. Each installation saves the balance and purchases on that device. [Build and installation instructions](INSTALL.md)

**Try the spending breakdown in a fresh demo.** Open **Spending → Log a meal**. Record two separate $4 Tomato Grilled Cheese purchases at Mudie’s and one $12 lunch at Subway, all dated within the past week. Select **7 days**. You’ll see $20 spent across three purchases. Mudie’s is your most frequent stop, Subway accounts for the most dollars, and Tomato Grilled Cheese appears twice under **Most-ordered dishes**.

## One lunch, in dollars

On December 3, 2026, a student eating on campus every day through December 22 has **$12 in meal funds per day**. Excluding weekends leaves 14 dining days and raises the first day’s allowance to **$17.15**. The example uses Waterloo’s local date and its published final exam end date. [Academic calendar](https://uwaterloo.ca/important-dates/undergraduate/2026-2027/final-examinations-end)

Waterloo lists a **Tomato Grilled Cheese at Mudie’s** for **$7.99** in its fall Value Picks. On an active traditional plan, eligible purchases receive a 50% reduction, so the estimated WatCard debit is **$4.00**. In the $12 example that leaves **$8 for the day** and **$236 in the account**. When a kitchen publishes a dish without a price, the student can enter the counter price to make the same comparison. [Waterloo Value Picks](https://uwaterloo.ca/food-services/blog/affordable-meal-deals-value-picks) · [Traditional residence plan terms](https://uwaterloo.ca/food-services/traditional-residence-meal-plans)

## Waterloo plans

Students in traditional residences can choose Traditional A–C. Students living in Mackenzie King Village (MKV), other suite residences, or off campus can choose an optional Advantage plan. The table gives the Food Services rates for a four-month term in 2026–27. Each total includes $100 in Flex Dollars, a $120 fee and an overhead deduction equal to the spendable meal funds. [Suite-style plans](https://uwaterloo.ca/food-services/suite-style-residence-meal-plans) · [Off-campus plans](https://uwaterloo.ca/food-services/campus-meal-plans)

| Plan | Term cost | Spendable meal funds |
| --- | ---: | ---: |
| Traditional A or Advantage A | $4,600 | $2,190 |
| Traditional B or Advantage B | $4,020 | $1,900 |
| Traditional C or Advantage C | $3,440 | $1,610 |
| Advantage D | $2,750 | $1,265 |
| Advantage E | $2,220 | $1,000 |

## Find lunch on campus

**For you** uses the last 30 days of dining history on this device. It ranks matching dish names first, then familiar restaurants, then lower estimated charges. Only priced dishes that fit the current allowance per purchase, food preferences and service schedule qualify. **Lowest price** sorts by estimated debit alone. A register name can suggest a familiar location, but only a dish name counts as a previous order.

The **Menu** tab groups dishes by outlet and station. Search by ingredient, tap the heart to save a dish at a particular outlet, and open **Saved → Manage saved dishes** to see future listings on this device. Tap a building code for seven days of outlet hours. **All hours** lets you check a specific time in Waterloo. If a price is missing, the dish stays out of price-limited results. Individual stations can operate shorter hours than the outlet.

The pilot includes 107 ingredient or allergen records from [Waterloo’s dish pages](https://uwaterloo.ca/food-services/daily-menu). These records are a snapshot. Some outlets only publish hours, and some daily specials have no recipe. Always confirm allergens and substitutions with staff. The app stores up to 14 recently fetched dated menus for offline use alongside its bundled data.

On **Menu**, type `v1 tomato` to find the Tomato Grilled Cheese at Mudie’s when it’s offered. Search accepts dishes, stations, outlets and building names or codes. You can narrow the results by date and outlet, or use **Open now** to check what’s serving at this hour. Your saved food preferences still apply.

On **Map**, search for **V1**, **Mudie’s** or a landmark such as **Ring Road**. Enlarge the map to see nearby buildings and paths. Select a dining building to see its outlets and hours, then open the menu. Choose a starting building such as **MKV** to see nearby meals. Suggestions use Waterloo’s current service hours, your food preferences and the amount available per purchase. Published-price dishes within budget appear first. Specials with unlisted prices show **Counter price**. Distances are straight-line estimates to buildings.

On mobile, **Use my location** asks for a single foreground location reading. DailyServing calculates distances on the device and clears the reading when you leave the map. You can also choose a building on mobile or in the Chrome sidebar. The map ships with the app and works offline alongside the saved campus menu. Its 60 searchable buildings include the 15 buildings that house Waterloo’s 28 listed dining outlets. [Map data and attribution](MAP-DATA.md)

![Waterloo campus food map and a nearby lunch at Village 1](releases/DailyServing-campus-map.webp)

## Try your Waterloo account

In desktop Chrome, open **My plan → WatCard account → Connect WatCard**. The first time, Chrome asks for access to the site that hosts WatCard. If Waterloo needs you to sign in, a small window opens beside the browser for your WatIAM login and Duo. Once signed in, stay on your original tab. Your available meal-plan balance and recent approved debits appear in the DailyServing sidebar. [Waterloo’s WatCard account guide](https://uwaterloo.ca/watcard/use-my-watcard)

**Spending → Sync WatCard purchases** brings approved debits into the local journal. WatCard provides each purchase’s terminal, date, time and amount. Connect can also update your planner with the current meal balance. Since a debit may come from Flex or meal funds, importing history leaves the balance calculation to that separate balance update. [Account walkthrough and sample statement](INSTALL.md#test-with-your-waterloo-account)

On a phone, open **Spending → Sync WatCard purchases → Connect WatCard**. Complete Waterloo sign-in in the window that opens. DailyServing returns to Spending after reading the available meal funds and approved purchases. **Open in browser** and **Paste statement rows** are available if your sign-in method needs an external browser. The guest planner and manual meal log work on every platform. **Waterloo LEARN (courses)** opens the separate course sign-in.

## Spending

Buy the same lunch twice? Open the first named receipt and choose **Log this meal again**. DailyServing fills in today’s date, the dish, location and previous price. Check what you paid and save the new receipt. Expand **How I paid** to see meal funds, out-of-pocket purchases and WatCard charges with an unspecified fund for the selected period.

Open **Spending → Log a meal** to record what you ate, the date, the receipt amount and an optional location. Choose how you paid. An earlier WatCard receipt can be marked as already included in your balance. Meals paid another way appear in spending history while your WatCard allowance stays available for campus food.

Choose **7 days**, **30 days** or **Entire term** to filter the chart, restaurant rankings and searchable purchase history together. Compare which restaurant you bought from most often with where you spent the most. Recognizable campus terminal names are grouped by outlet, including branches when Waterloo supplies a building code. Food Services terminals and logged meals count toward dining. Other purchases remain visible in total spending. Tap a purchase to correct the restaurant or its dining classification.

The WatCard history screen lists the register and charge amount. You can add a dish from your receipt to see it in **Most-ordered dishes**. A term covers the four calendar months of your selected Waterloo term, including move-in meals, through today or term end. [Waterloo’s academic terms](https://ucalendar.uwaterloo.ca/2223/PDFS/uw.pdf#page=6) · [Campus dining locations](https://uwaterloo.ca/food-services/locations-and-hours)

![Serving suggestions, spending and nutrition coverage for three example purchases](releases/DailyServing-09.png)

## Nutrition

Open **Nutrition** to review today, the last 7 days or the last 30 days. Tap a meal to enter energy, protein, carbohydrates and fat from a label. You can also choose one of 13 reference portions. The tab shows the number of meals with values, so a missing label stays visible. The bars compare each recorded meal’s energy with the highest recorded value in the selected period.

In a fresh demo, log a plain bagel with the **Plain bagel · 71 g** reference portion. Its estimate adds 195 kcal, 7 g protein, 38 g carbohydrates and 1 g fat. These are generic averages. Waterloo recipes and portions vary. DailyServing leaves nutrition blank on imported transactions until you add it. [Health Canada reference tables](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/nutrient-data/nutrient-value-some-common-foods-2008.html) · [Nutrition at Waterloo](https://uwaterloo.ca/food-services/about-us/nutrition)

## How it works

- The planner splits the remaining balance in integer cents across the student’s dining days. The student can skip weekends and university holidays, set their usual number of campus purchases, and filter for vegan, vegetarian, or milder dishes. Under **My plan → Food preferences**, **Vegan picks** shows only dishes Waterloo labels vegan, including when both dietary filters are on. [Budget calculations](www/planner.js)
- The campus menu opens on today’s date in Waterloo, even after you preview a different budget day. **Open now** checks scheduled service in Eastern time, including exam closures, reduced hours and published breaks. Future dates show a preview. Meal suggestions combine venue hours, menu listings and estimated debit. Public Waterloo pages supply the schedules, dated specials and end-of-term dates. A bundled snapshot supports offline use. Stock and the final price at the counter can change. [Dining hours](https://uwaterloo.ca/food-services/locations-and-hours) · [Daily menus](https://uwaterloo.ca/food-services/daily-menu)
- HTML, CSS and JavaScript power the [shared interface](www/). A Java Android WebView, a Swift iOS WKWebView, and a Chrome Manifest V3 side panel run the same planner. All three use the same WatCard reader and duplicate checks. Every platform supports manual entry.
- The interface uses photos of Waterloo’s campus, residences and ceremonial seal. The six Value Picks have AI-generated dish illustrations. Photographer credits, licenses and original images are linked in the app and the [asset credits](ASSETS.md).

## What we built and what comes next

Manish Shrestha’s **BudgetSmart**, the winner of KOI’s Web Micro-Apps hackathon, inspired the student-budgeting idea. It grouped spending and showed scores. Our contribution is the step before a purchase, when a student needs to choose a dish at a particular counter. We built the campus planner, Waterloo data integration, item-by-item debit preview and device interfaces. Codex assisted with research, implementation, testing and visual design. [BudgetSmart winner announcement](https://engage.koi.edu.au/t126-no-code-hackathon-web-micro-apps-with-ai-recap/) · [Artwork, fonts and asset credits](ASSETS.md)

Waterloo’s Traditional and Advantage plans are the working pilot. Other Canadian schools appear in the campus directory. Next we’d test estimates against volunteer students’ receipts and add another campus once we can verify its plan rules, hours and prices. DailyServing is an independent student project. [Canadian school directory](https://www.cicic.ca/869/do_an_advanced_search_in_the_directory_of_educational_institutions_in_canada.canada?t=1,2,3,4) · [Event submission guidelines](https://devwoc.devpost.com/)
