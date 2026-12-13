# DailyServing demo walkthrough

Can a Waterloo student buy a grilled cheese for lunch and still have enough for dinner? Follow the same lunch decision on Android and in the Chrome side panel. [Watch the narrated demo](https://youtu.be/3LGmKmXdMeI) · [Captions for the local film](releases/DailyServing-Showcase.srt)

## Try the weekly planner added after filming

1. Open **Explore a sample day**. The sample uses Friday, December 11 at 12:15 pm Waterloo time, $144 in meal funds and a $12 daily allowance.
2. Open **Weekly planner → Build my week**. Enter a $25 week cap. Keep 12:30 pm, 6 pm, $3 saved daily and fewer repeats. Choose **Preview week**. Six meals fit for $22.
3. Tap **Compare options**. Select the $28 cap for four days. Eight meals fit because some weekday pairs cost $7. Pin a pair, skip a day or try a different pair. Save the week and verify that the balance stays at $144.
4. Open **Plan check** to review planned meals. In **Dining calendar**, mark a planned day away. The preview flags the conflict. Restore the usual schedule or open that day to change the meals.
5. Log a receipt in Spending. Look up the dish in **My price book**. **Spending trends** shows how many days have receipts in each period. With only one period recorded the change remains unknown.

Exit the sample and open a fresh one before following the scenes below.

## Elevator pitch

You’ve got $240 left on your meal plan and 20 days until finals end. That’s $12 a day. So what’s for lunch? DailyServing shows what’s open at Waterloo and estimates what each dish will cost on your student card. In our demo, the $7.99 grilled cheese at Mudie’s comes to $4 on your plan. That leaves $8 for dinner.

**Devpost tagline**

DailyServing turns your Waterloo meal plan balance into a daily budget and finds dishes you can afford at campus kitchens that are open now.

[Download the Devpost project thumbnail (PNG)](releases/DailyServing-thumbnail.png?raw=true)

## Try the sample day

The film starts with a December 3 example. At 1:31 it switches to the December 11 sample so you can reproduce the meal planner even when campus is closed. The Between Classes example at 2:21 starts with a fresh sample.

### Test a 35-minute break

1. Choose **Explore a sample day → Between classes**. Keep MC and DC as the buildings and leave the default 12:30–1:05 pm window.
2. Enter $10 under **Keep aside** and tap **Find food on the way**. The $2 available is $1.50 short. Try keeping $8.50 aside to reveal the $3.50 option.
3. Choose **Edit break**, set aside $4 and compare again. The two SLC choices leave an estimated 13 minutes before class. **Compare days** shows why the same settings fail on the weekend.
4. Select Friday and the falafel salad. Check both walks and the queue before adding the meal. Your $144 balance stays untouched. Use **View class timeline** to reopen the plan or **Replan** to change it.
5. Exit the sample and start it again before testing the menu below. The planner discards practice purchases and saved breaks on exit.

### Try a specific menu item

1. Choose **Explore a sample day** at startup or in **My plan**. It opens at 12:15 pm Waterloo time with a $12 allowance.
2. Open **Menu**, search **rev tofu**, save Lemon Pepper Tofu with the heart and open it. Waterloo lists soy and sulphites. Ask staff about allergies and current recipes.
3. Tap **Plan this meal**, choose 12:30 pm, and enter $9.50 as an example price. Save to **My day**. The estimated debit is $4.75.
4. Browse the day’s menu, search **V1 tomato**, and plan Tomato Grilled Cheese at 6 pm. Check that the two meals total $8.75 and leave $3.25.
5. Log the tofu receipt at $4.50. The balance drops from $144 to $139.50, and dinner stays planned. Check **Spending** for the recorded amount.
6. Exit the sample and start it again. In **Plan my day → Find two meals**, keep $3 aside and compare pairs at 12:30 and 6 pm. Add a pair. Both meals are editable and your balance is unchanged.

![Three screens from the two-meal example](releases/DailyServing-menu.png)

## Try version 0.9.0

![Serving, Spending and Nutrition in Chrome using three sample receipts](releases/DailyServing-09.png)

[Install the current build](INSTALL.md) and start a fresh **Waterloo demo** with **Traditional C** and the **$240 sample balance**. Skip sign-in. The screenshots use December 3, 2026 at lunchtime in Waterloo. On your device, the daily allowance and available meals change with the date and time.

1. Open **Spending → Log a meal**. Enter **Tomato Grilled Cheese**, **Mudie’s** and **$4**. Keep today’s date, pay with **WatCard meal funds** and save. The balance drops to **$236**.
2. Open that receipt, tap **Log this meal again**, change the payment to **Other / out of pocket** and save. Leave nutrition blank on both sandwiches. Under **7 days → How I paid**, check that each payment method shows $4.
3. Open **Serving → For you**. When the sandwich is on offer and fits your allowance, its card shows two orders in 30 days. Switch to **Lowest price** to compare. Outside service hours, continue with the journal. **My plan** in the header shows your balance.
4. In **Nutrition → Log a meal**, enter **Plain bagel**, **$2** and **Other / out of pocket**. Expand **Nutrition (optional)**, select **Plain bagel · 71 g** and save. The $2 price is a sample receipt. The portion uses a Health Canada average.
5. Check **Nutrition → Today** for **1 of 3 meals**, **195 kcal**, **7 g protein**, **38 g carbs** and **1 g fat**. Tap either sandwich to add its label later. **Spending** now shows **$10**, with **$4** from meal funds and **$6** out of pocket. The WatCard balance stays at **$236**.

## Original video walkthrough

The video shows the earlier interface. Its timestamps follow the recorded example, which uses a separate set of receipts.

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
