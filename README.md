# Geometris Clock

Time clock for Geometris staff. React pages, Firebase sign-in, and a Firestore database protected by security rules.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs everything the app needs |
| `npm run local` | Runs a demo at http://localhost:5180 with made-up people. Other devices on the same network can open it too |
| `npm test` | Tests the dates, hours and leave rules |
| `npm run test:rules` | Tests the database security rules |
| `npm run import:check` | Checks the sheet export in `import-data` against a test database. That folder is never saved to GitHub |
| `npm run import:live` | Shows what would be imported to Firebase. Add `-- --go` to import, `-- --compare` to only compare, or `-- --sync` to see what changed since the last export (`-- --sync --go` saves it) |
| `npm run build` | Builds the site into `dist` |

`npm run local` and `npm run test:rules` need Java 25 or newer. They look in `C:/geo/tools/jre25` first, or in the folder set in `GEO_JAVA_DIR`.

## Where things are

| Path | What it holds |
|---|---|
| `firestore.rules` | The security rules that protect all data |
| `src/pages` | Sign-in, staff and admin pages |
| `src/components` | Parts of the pages |
| `src/data` | Everything that reads or saves data |
| `src/lib` | Dates, hours, leave and report math |
| `src/config.js` | Pay period, shift and leave settings |
| `tests` | Tests for the math and the security rules |

This repository is public. Never add staff names, exported data or service account keys.
