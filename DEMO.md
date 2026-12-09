# DailyServing demo walkthrough

Can a Waterloo student buy a grilled cheese for lunch and still have enough for dinner? Follow the same lunch decision on Android and in the Chrome side panel. [Watch the narrated demo (2:43)](releases/DailyServing-demo.mp4?raw=true)

## Elevator pitch

You’ve got $240 left on your meal plan and 20 days until finals end. That’s $12 a day. So what’s for lunch? DailyServing shows what’s open at Waterloo and estimates what each dish will cost on your student card. In our demo, the $7.99 grilled cheese at Mudie’s comes to $4 on your plan. That leaves $8 for dinner.

**Devpost tagline**

DailyServing turns your Waterloo meal plan balance into a daily budget and finds dishes you can afford at campus kitchens that are open now.

[Download the Devpost project thumbnail (PNG)](releases/DailyServing-thumbnail.png?raw=true)

## Walkthrough

The latest build adds **Nutrition** and moves **My plan** into the header. To try Nutrition without an account, log a plain bagel, choose the 71 g plain bagel reference portion and save. Open the meal, edit the values and check that the meal balance stays the same. On **Serving**, compare **For you** with **Lowest price** when priced dishes are available. The app only promotes prior orders that fit the current menu and budget.

**Try the newer Spending tools after the video.** In a fresh Waterloo demo, log a $4 grilled cheese at Mudie’s paid with meal funds. Open that receipt, tap **Log this meal again**, change the payment to **Other / out of pocket**, and save. Under **7 days → How I paid**, you’ll see $4 in each category and $8 spent overall. Only the first $4 comes out of the starting meal balance.

| Time | What to look for |
| --- | --- |
| 0:00 | The student has $240 in meal funds and 20 days left in the term. |
| 0:07 | Search the campus directory and open the Waterloo demo. At 0:15, compare the Traditional residence plans with Advantage E for Mackenzie King Village and off-campus students. |
| 0:30 | Enter the remaining meal balance and get a $12 daily allowance. At 0:38, skip weekends to see how the allowance changes, then try the dietary preferences. |
| 0:54 | On Android, share a campus location and find a breakfast bagel at ML’s Diner, 110 metres away in a straight line. |
| 1:09 | Open the installed Chrome side panel next to Waterloo Food Services. Search the map for Mudie’s in Village 1 and use it as the starting point for nearby food. |
| 1:30 | Search the menu for “V1 tomato.” The grilled cheese lists for $7.99. At 1:38, record the $4 WatCard charge and watch the term balance fall to $236. |
| 1:46 | Enter an example counter price for Chicken Parmesan. At 1:53, check Masala’s exam-period hours for December 17. At 2:03, open the saved menu offline. |
| 2:07 | Log yesterday’s coffee by hand. Selecting debit keeps it in the spending history without deducting it from the WatCard. |
| 2:19 | Open the optional account tools, paste sample statement rows and review the $4 meal purchase before import. The review leaves out the Flex purchase. |
| 2:25 | Switch between seven and thirty days of spending, search for the coffee, correct an amount and remove a duplicate. |
| 2:35 | Check the university sources and return to today’s balance. Lunch leaves $8 for dinner. |

The demo uses December 3, 2026 at 12:15 p.m. Waterloo time. The Android 14 emulator uses a simulated campus location, and Chrome uses a separate sample profile. The coffee receipts, pasted statement and $9.50 counter price are examples. You can try the full budgeting and manual logging flow without signing in. [Install DailyServing](INSTALL.md)
