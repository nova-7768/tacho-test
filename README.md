# Tachograph Pay Estimator

Estimates your monthly gross pay from your driver card download, so you can check your payslip.
It is an **unofficial personal tool**, not made or endorsed by any employer. Treat results as estimates.

Your card file and everything you enter stay on your phone. Nothing is uploaded.

## Getting started
1. Open the app's web address in your browser.
2. In your card reader app, download your card and save the `.DDD` file.
3. Tap **Open card file** and choose it.
4. Check two or three days you remember well.
5. In **Settings**, check the pay rates and rules, and enter your daily holiday and sick pay.

Add new downloads any time. Days already stored are not duplicated.

## Pay tab
- **Shift rules:** no break up to 6 hours, 45 minutes above. A shift of 6 hours or more is paid as 9; time short comes off that week's overtime.
- **Tax year:** tap a blue total for a rough before and after tax view, with a Copy button.
- **Months:** swipe the calendar, use the arrows, or tap the month name to pick one. Tap a day for its figures.
- **Front page:** the pay total (tap it for the monthly summary), the next thing to answer, and the calendar.
- **Reading:** Settings has a **Text size** choice. Warnings fold into one **notes** line.
- **Pay:** basic pay for that month, plus overtime from the month before, plus leave. All before tax.
- **Payslip gross:** type your payslip figure to see the difference. It is saved in the **payslip log**.
- **Query report:** shows a report for payroll, broken down by week, with the rates and rules used. Hours over
  the target are green, under are red, and exactly on it are black. Tap **Print**, then choose **Save as PDF**
  and **Landscape**. Use a browser tab for this: printing may not work from a home screen icon.
- **Calendar:** green days with ▲ are over a full shift, plain green are a full shift, and yellow with ▼ are under. Overtime shifts aren't marked over or under. A night shift shows on the day it started.
- **Week buttons:** green if the week met its hours, yellow if under. Tap for hours and earnings.
- **Marking days:** choose Holiday, Sick, Bank holiday or Overtime shift. In the calendar, tap the day.
- **A day's pay:** in the calendar, press and hold a day (or hover with a mouse). Let go to close it.

## Timesheets
Tap a calendar day to add a photo. Drag a box round the sheet and save. Zoom in to
check it's readable. Then mark it **Matches** or **Doesn't match** against the card times. The calendar shows 📷,
✓, ✗, or ? if the card times changed after you checked.
Photos are removed 90 days after their day, except days marked **Doesn't match**.

## Warnings
**Silence** hides a warning for the days or month it is about. A new one still appears. Settings can show them all again.
You can also choose next month, to mark leave ahead.

## Projection
Days of this month that aren't on your card yet are guessed from the pattern of the last 8 weeks. Each guessed shift uses your
average paid hours so far this month (with last month added if there are fewer than 4 shifts), never less than 9.
You can switch this to a flat 9 hours in Settings.
They are shaded purple and the total reads **Projected gross**. To correct a guess, set the day to **Day off** or **Work day**.
The query report never includes guesses. Projection can be turned off in Settings.

## How pay is worked out (default rules)
- Every screen and the query report show day rate and night rate hours separately, for basic and overtime.
- Unpaid break depends on shift length (see Shift rules above). Start times are rounded to the nearest 15 minutes, finish times up to the next 15.
- Pay weeks run Sunday to Saturday. Tick your **normal week** at first launch (change it in Settings). A shift outside it
  shows **?**: choose swap (counts in the replaced day's week), extra shift or overtime shift.
- **Tax year** shows gross pay since 23 August and a projection to 5 April.
- Pay periods end on the 3rd Friday (you can change a month's **Cut-off date**). Basic is a weekly salary that includes
  holiday. Overtime is paid the following period at 1.5 × the night rate: weekend if you worked that Saturday.
  Use **Adjustments** for payslip corrections. This is a best guess from three payslips.
- Overtime is earned on the day: paid time over 9 hours in that shift. An extra shift raises the week to 6 × 9 hours.
- A shift under 9 hours is paid as 9. The short time cancels overtime from the end of the week, working backwards.
- The other method, overtime after 45 hours in a week, can be chosen in **Settings** (Overtime counted).
- A week ends after a rest of 24 hours or more.
- 5 or more marked leave days in a row make their own week. The next week starts with your next shift.
  Mark each day of the leave, without gaps. You can change the number in Settings.
- A shift uses the day type (weekday or weekend) of the day it **started**.
- Day rate 06:00 to 18:00, night rate otherwise.
- Overtime shifts are all paid at overtime rates and don't count towards the week.
- Overtime is paid the month after it is worked.

All of these can be changed in **Settings**. Your changes apply only to your phone.

## Keeping your data
- **Download a backup** (Settings) now and then. Your card only holds a limited period.
- Clearing browser data, or setting your browser to delete data when it closes, removes your history.
- A backup holds your work history and pay figures. Don't share it.
- **Delete card data** removes history and marked days. It keeps rates and the payslip log.
- **Delete pay and photo data** removes rates, rules, normal week, payslip log and timesheet photos.
- A backup has a tickbox for each part. Restoring replaces only the parts in the file.
- **What's new** appears after an update. You can open it again in Settings.
- A yellow warning appears when your newest record is more than 28 days old.

## Offline use
Open the app once with a signal. After that it opens straight from the saved copy. When a newer version or new shared
rates arrive, **Update ready** appears with a **Reload** button.

## Problems
| Problem | Try |
| --- | --- |
| "Couldn't read this file" | Check it is the `.DDD` file from a driver card, and download again |
| A shift shows "no rate" | It is older than the earliest rates in Settings |
| Total differs from payslip | Check rates, leave amounts, marked days and the query report. Allowances aren't included |
| An update hasn't appeared | Wait 10 minutes, open the app, then tap **Reload** when offered |
