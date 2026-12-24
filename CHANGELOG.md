# Changelog

Every change to the app is listed here under its version, newest first.

## 0.8.7 - 2026-12-24

### Changed
- PTO is now called Time off everywhere. Balances and past days stay the same

### Removed
- Unpaid time off. The choices are Time off, Sick leave and Travel

## 0.8.6 - 2026-12-24

### Changed
- Only the pay period on screen is loaded. An earlier one loads when it is opened
- A period that was just loaded is reused when going back to it or switching tabs, for 1 minute (this period) or 5 minutes (finished periods)
- After an admin edits a punch or time off, only that person is loaded again, not the whole team

## 0.8.5 - 2026-12-24

### Added
- The punch page shows two live clocks: the person's own time from their browser, and company time in Houston

## 0.8.4 - 2026-12-24

Compared with the old Google Script on the real data and thousands of made-up cases.

### Fixed
- A time off request that starts or ends on a weekend now skips the weekend like the old clock did, instead of being refused

## 0.8.3 - 2026-12-24

### Changed
- Clocked in and clocked out messages show the person's own time, with Houston time next to it when they are in another time zone
- The punch times table says that it shows Houston time

## 0.8.2 - 2026-12-24

### Added
- The clock now has its own address: https://remote.geometris.com

### Fixed
- Google sign-in on remote.geometris.com runs through that same address, which prevents the "missing initial state" error in some browsers. The backup address geo-remote-clock.web.app signs in the way it did before

## 0.8.1 - 2026-12-24

Tools for switch day. Nothing changes on the site.

### Added
- `npm run import:live -- --sync` brings in only what changed in the sheet since the last export: new punches, finished shifts, time off, balances and who is on the clock
- Changes made on the live site are kept. If something changed in both places, it stops and lists it

## 0.8.0 - 2026-12-24

Published to https://geo-remote-clock.web.app.

### Changed
- Normal admins can now make someone an admin. The site asks them to confirm first
- Only a super admin can take admin access away, switch an admin off, edit an admin, or make another super admin

## 0.7.0 - 2026-12-24

Published to https://geo-remote-clock.web.app together with 0.6.0.

### Added
- Punches on the same day are grouped, with the first in, last out, total break and total hours on top and every punch listed below
- The time between two punches shows as a break. A gap of 4 hours or more shows as "off", because it is time between two shifts

### Unchanged
- Hours worked are the same as before. Breaks are only shown, never paid or taken away

## 0.6.0 - 2026-12-24

### Added
- Super admin, a third choice in the Access dropdown. Only a super admin can make someone an admin, switch an admin off or on, or make another super admin
- The security rules enforce this, so a normal admin cannot get around it

### Changed
- Normal admins can no longer edit people who are admins. They still manage employees, punches and time off
- Nobody can change their own access

## 0.5.5 - 2026-12-24

The Google Sheet data is on Firebase. Every punch, total, time off day and balance was read back and matches the sheet.

### Added
- `npm run import:live` shows what would be imported. It saves only with `-- --go`, never overwrites anything, and compares everything afterwards
- `npm run import:live -- --compare` compares Firebase with the sheet export without saving

## 0.5.4 - 2026-12-24

First version published to https://geo-remote-clock.web.app, with the security rules. No staff data is in it yet.

### Changed
- Anyone who is not in the people list and has no punches or time off is left out of the import. The check names them so an admin can add them by hand

## 0.5.3 - 2026-12-24

### Changed
- Anyone in the sheet who is not in the people list is now imported as a new employee with a placeholder email, and named in the check

## 0.5.2 - 2026-12-24

### Added
- The sheet import reads a people list with email, job role, access, and who to leave out
- Anyone without an email gets a placeholder that starts with `todo.`. They cannot sign in until an admin sets the real one

## 0.5.1 - 2026-12-24

Getting ready to move the Google Sheet data. Nothing is imported to Firebase yet.

### Added
- `npm run import:check` loads the exported sheet into a test database on this computer and compares every punch, total, leave day and balance with the sheet
- Rows that cannot be converted are listed with their row number and never skipped quietly

## 0.5.0 - 2026-12-23

More kinds of time off, and a demo other devices can open. Tested on a local computer only, not online yet.

### Added
- Unpaid time off and Travel, next to PTO and Sick leave. They do not use the PTO or sick balance and add no paid hours
- Unpaid days and travel days in the admin reports and the Excel download
- The local demo can be opened from other devices on the same network

### Removed
- Add punch button on the admin page. Admins can still edit or delete a punch

## 0.4.0 - 2026-12-23

One registration form for admins. Tested on a local computer only, not online yet.

### Added
- Access dropdown on the employee form: Employee or Admin
- Job role dropdown on the employee form: Engineer, Sales, Support and more. It is only a label and does not change what someone can do
- Job role shows next to the person's name on their clock

### Changed
- Admins are now part of the employee list instead of a separate box
- Deactivating an admin also removes their admin access

## 0.3.0 - 2026-12-23

PINs are gone. Google sign-in alone decides who you are and what you see. Tested on a local computer only, not online yet.

### Added
- "You don't have access yet" page for company accounts an admin has not added. It opens by itself once they are added
- Removing or deactivating someone closes their page right away

### Changed
- Staff go straight from Google sign-in to their clock, with their name at the top
- Adding an employee only asks for name, company email, PTO days and sick days

### Removed
- PIN screen, PIN resets, the 5-try lock and the Lock button

## 0.2.0 - 2026-12-23

New look for the whole app. Tested on a local computer only, not online yet.

### Changed
- New sign-in page with the logo and a live Houston clock. The PIN screen uses the same layout
- New punch panel that shows your status by color: blue is off the clock, green is on the clock, amber means a shift was left open
- The punch panel counts your shift live and shows hours for today and this pay period
- Time off balances, tables, windows and the admin page all match the new look
- The PIN box is ready to type in again after a wrong try

## 0.1.0 - 2026-12-23

First version of the time clock on Firebase. Tested on a local computer only, not online yet.

### Added
- Google sign-in for @geometris.com accounts that are on the staff list
- PIN screen, with a one-hour lock after 5 wrong tries and an automatic lock after 30 minutes
- Punch in and out using Google's clock
- Forgotten clock-out screen with time zone conversion, saved as "Edited"
- Shifts that cross midnight: asks if you are leaving now or forgot to clock out
- PTO and sick leave booking and cancelling, with the same rules as the Google Sheets version
- Staff page with hours by pay period or week, leave balances and time off booked for later
- Admin reports, punch editing, employees, PIN resets, time off, admins and a change log
- Excel (CSV) report download and a full data backup
- Security rules for the database, with tests that try to break them

### Different from the Google Sheets version
- Staff sign in with Google first, then enter their PIN
- Punching and the employee dashboard are on one page
- Admins make corrections on the admin page instead of in the sheet
