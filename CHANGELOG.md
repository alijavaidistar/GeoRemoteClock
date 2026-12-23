# Changelog

Every change to the app is listed here under its version, newest first.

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
