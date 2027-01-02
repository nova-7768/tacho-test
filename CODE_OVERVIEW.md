# Code overview (V0.20 BETA)

A static web app: no server, no build step, no third-party libraries.

## Files
| File | What it does |
| --- | --- |
| `index.html` | Page layout and the screen code: summary, list, calendar, week pop-up, day menus, settings, clear cache |
| `reader.js` | Reads a raw `.DDD` card download: card number and daily activities. Does not check digital signatures |
| `history.js` | Stores activity by day and merges new downloads minute by minute |
| `pay.js` | All pay rules. No screen or storage code, so it can be tested on its own |
| `project.js` | Guesses the rest of the month: finds the repeating cycle, typical start time, and adds shifts of the recent average length |
| `calendar.js` | Calendar days: hold or hover for that day's pay, tap for the mark menu |
| `extras.js` | Backup and restore, payslip log, reminder, version number, startup |
| `report.js` | Query report: one weekly layout, shown in the app or written as a PDF |
| `photos.js` | Timesheet photos: crop, greyscale, compress, 90 day cleanup, match flag. Uses IndexedDB |
| `notices.js` | Warnings that can be silenced |
| `week.js` | Normal week, day queries, tax year pay |
| `months.js` | Month arrows, swipe, picker, copy buttons, headline total |
| `changelog.js` | "What's new" entries and the last version seen (`tachopay.version`). Add an entry every release |
| `sw.js` | Opens from the saved copy, fetches new releases and shared rates in the background |
| `defaults.json` | Shared pay rates (by start date) and rules |
| `theme.css` | Colours, blur, corners, shadows and sizes. Edit this to restyle |
| `style.css` | Layout |

## How data flows
`.DDD file` → `readCard` → `History_.add` → stored days → `History_.periods` → `Pay.calculate` →
`Pay.month` and `Pay.weeks` → screen.

`Project.build` adds guessed periods before `Pay.calculate`. A second calculation without them gives the card-only figures and the query report.

Shifts and pay are never stored. They are recalculated from activity each time, so a changed rate or rule applies straight away.

## Pay steps (`pay.js`)
1. `buildShifts`: joins driving, work and availability; a rest of 9 h or more ends a shift.
2. `slotShift`: rounds the start (nearest) and finish (up), cuts into 15 minute slots, labels day or night, removes the break.
3. `leaveBlocks`, `newWeek` and `attach`: group shifts into pay weeks and attach leave. A long run of leave is its own week.
4. `weekTarget`: weekly hours less leave days (only for the after-weekly-hours method).
5. `calculate`: prices basic, overtime, top-up and overtime shifts.

## Stored on the phone (browser local storage, prefix `tachopay.`)
`history`, `leave`, `otDays`, `plans`, `payslips`, `mine2` (own rates and rules), `view`, `matches`, `silenced`. Photos are in IndexedDB (`tachopay`).

## Things to know before changing code
- Internal times are UTC. UK time is used to decide dates and day or night.
- After changing a script or style file, raise the `?v=` number in `index.html`.
- Add any new file to the list in `sw.js`, and change its `CACHE` version with every release or phones keep the old one.
- Update this file and `APP_VERSION` in `extras.js` with every version.
- Rules in `pay.js` were written to the user's description and rate sheet; confirm against payslips.
- The desktop command-line program built earlier is separate and does not have these rules.

## Version history
| Version | Changes |
| --- | --- |
| 1 | Card reader, pay rules, settings page |
| 2 | Rate sheet figures, weekly overtime, calendar |
| 3 | Day menus, overtime shifts, week summaries, new look |
| 4 | Stored history, leave lowers weekly hours, clear cache |
| 5 | Backup and restore, payslip log, reminder, offline use, guides |
| 6 | Finish times round up, rest-of-month projection, day and night split on every screen and the report |
| 7 | Simpler calendar: day and night split moved out of the day boxes (still in week details) |
| 8 | Press and hold (or hover) a calendar day to see its pay; tap opens a mark menu |
| 9 | Full weeks of leave stand alone; projection uses your average shift length |
| 10 | Query report is a colour-coded PDF with weekly breakdowns |
| 11 | Files are saved through the offline worker, to avoid Firefox's blank page |
| 12 | Query report opens inside the app, with print and PDF download |
| 13 | Timesheet photos and match flag, silenceable warnings, next month view |
| 0.14 BETA | Overtime counted per day, short time taken from the end of the week; calendar is the default; faster startup |
| 0.15 BETA | 3rd Friday pay periods, weekly salary, overtime at the week's night rate, payslip salary and overtime comparison, adjustments |
| 0.16 BETA | Normal week and swaps, Sunday to Saturday weeks, tax year pay, Calendar button on the left |
| 0.17 BETA | Front page shows the gross total, summary moved to a popup, one overtime line, view buttons under the calendar |
| 0.18 BETA | Break depends on shift length, full day from 6h, full-year figure with tax and take-home popup |
| 0.18.1 BETA | One break rule: 45 minutes on shifts over 6h, none otherwise |
| 0.19 BETA | Calendar in the top box with swipe and month picker, list view removed, tax figures expand with Copy, animations |
| 0.19.1 BETA | Red for money under, tax breakdown opens under its own row, report uses Print instead of Save PDF |
| 0.20 BETA | Accessibility: next step line, folded notes, six calendar rows, spoken day labels, symbols and key, plain amounts, Saved message, text size. Tap total for summary, after tax in summary |
| 0.21 BETA | What's new pop-up, backup tickboxes, one Data section, delete pay and photo data, ▴ on days over a full shift, overtime shifts not marked |
| 0.21.1 BETA | Smaller matching arrows, calendar hours no longer cut off, payslip log fits its card |
| 0.21.2 BETA | Calendar day: date, hours and drawn symbol on separate centred lines; circle for a full shift; pop-ups fit the screen |
