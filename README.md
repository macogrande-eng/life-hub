# Life Hub app

A static web app (PWA) on GitHub Pages. **This repo is public: it holds code only, never data, tokens or keys.**

| Piece | Where | What |
|---|---|---|
| App | this repo (`macogrande-eng/life-hub`) | Screens, plus the backend logic (`backend.js`), run in the browser by `worker.js` |
| Your data | private repo `life-hub-data` | One JSON file per area, in `data/` |
| Brittany's view | private repo `brittany-share` | Only what Brittany may see. `health.html` reads only this |
| Calendar | Google Apps Script (`calendar-script/Calendar.gs`) | Only creates and deletes Google Calendar events |
| Bank feed | GitHub Actions in `life-hub-data` (`tools/bank.yml`, `tools/daily.js`) | SimpleFIN balances and transactions, about every 4 hours (5 AM to 9 PM Arizona time) and on demand |

How a save works: the app's queue (`core.js`) sends each action to `worker.js`. The worker loads the latest
`data/*.json` from `life-hub-data`, runs the action with the original backend code (`backend.js` on top of
`lh-engine.js`, which stands in for the Google Sheet), and saves all changed files as **one commit**. If another
device saved first, GitHub refuses the commit and the worker reloads and redoes the action (up to 4 tries). Each
action id is remembered (`data/meta.json`, last 150), so resending never saves twice. Offline actions wait on the
device and are sent later.

## Setup links (treat them like passwords)
- You: `https://macogrande-eng.github.io/life-hub/#t=<GitHub token>&e=<token expiry YYYY-MM-DD>&g=<Gemini key>&k=<calendar key>`
  (`g` and `k` are optional; they can also be typed in Settings > Keys on this device).
- Brittany: `https://macogrande-eng.github.io/life-hub/health.html#t=<her read-only token>&e=<expiry>` (made in Settings > Brittany's health link).
- Reminders show on Home 14 days before either token expires.

When app files change, bump the cache name in `sw.js`.

Merging to `main` releases the app and also changes the code the bank job runs. `tools/check.js` tests both with made-up data
on every pull request: don't merge if it fails. Run it yourself with `node tools/check.js`.

---

## `life-hub-data` file format (version 1)

All files are UTF-8 JSON in `data/`. Dates are text in Arizona local time: `"YYYY-MM-DD"` for a day,
`"YYYY-MM-DDTHH:mm:ss"` for a moment. Money is a plain number in dollars. Missing key = empty.

### Table files
Each table file looks like this:
```json
{ "tab": "Spending", "columns": ["date", "amount", "store", "category", "why", "paidWith", "receipt", "notes"],
  "rows": [ { "date": "2026-12-11", "amount": 23.5, "store": "Fry's", "category": "Groceries", "paidWith": "Bank" } ] }
```
`columns` lists the stored keys in order. Calculated columns (marked *calc* below) are not stored; the app works them out
exactly as the old Sheet formulas did.

| File | Old tab | Keys |
|---|---|---|
| `moves.json` | Moves | id, date, amount, from, to, note, category, fromChange, toChange, loggedAt. `from`/`to` look like `acct:Checking`, `debt:Concora`, `bill:Power`, `in:Paycheck`, `buy`. Ids starting `bk-` came from the bank list |
| `spending.json` | Spending | date, amount, store, category, why, paidWith (`Bank`, `Credit card`, `Cash`), receipt, notes |
| `payments.json` | Payments | date, type (`Direct bill`, `Bills card`, `Extra debt`, `Savings`, `Coming cost`, `Set aside`), name, amount, forCheck (pay date), notes |
| `money-in.json` | Money In | date, amount, from, for, forCheck, notes |
| `accounts.json` | Accounts | account (`Checking`, `Savings`, `Cash App`), balance, checkedAt, unused, loggedOutBaseline, notes |
| `bills.json` | Bills | bill, category, amount (monthly), dueDay, paidWith (`Direct`, `Bills card`, ...), autopay, calendarReminder, notes, calendarId. *calc:* half15, halfLast, nextDue, daysUntilDue |
| `debts.json` | Debts | debt, balance, minimum, dueDay, apr, notes, checkedAt, cardBaseline, paymentAmount, every (`once`, `weekly`, `2 weeks`, `monthly`), nextPayment, calendarId |
| `coming-costs.json` | Coming Costs | name, dueDate, amount. *calc:* savedSoFar, stillNeeded, checksLeft, perCheck |
| `check-planner.json` | Check Planner | payDate, actual, notes, oneTimeBillChange, landedEarlyOn. *calc:* check, expected, incomeUsed, billsSetAside, extraDebt, savings, leftToSpend, spent, toSavings, actuallyLeft, moneyInNotPay |
| `needs.json` | Needs | added, item, for, estCost, kind, status, notes |
| `habits.json` | Habits | date, habit, done |
| `appointments.json` | Appointments | date, time (text like `10:20 AM`), item, category (`Medical`, ...), status (`Scheduled`, `To do`, `Done`, `Cancelled`), addToCalendar, notes, calendarId |
| `health-profile.json` | Health Profile | field, value, notes |
| `health-log.json` | Health Log | date, type (`Medication`, `Symptom`, `Reading`, `Note`), item, value, notes |

### Other files
| File | What |
|---|---|
| `settings.json` | takeHomePerCheck, savingsPerCheck, payDays, firstPayDate, billReminderLeadDays, categories, reasons, habits (comma-separated text), emergencyGoal, leftoverSweep, homeTiles, savingsLeaveBank, spendingTargets |
| `state.json` | What the old script kept in its settings, minus every secret: `MONEY_V2`, `FEED_MAP` (bank account matches), `FEED_ACCOUNTS`, `FEED_LAST`, dismissed prompts (`dismiss|...`), `BRITTANY_LINK_EXP` |
| `calendar-queue.json` | `{ "ops": [...] }` calendar changes waiting to be sent to the calendar script. Each op: `opId`, `type` (`create`, `createAllDay`, `createAllDaySeries`, `delete`, `deleteSeries`), `id` (`lh:<uuid>` or an old real Google event id), `title`, `start`/`end` or `date`, `recurrence`, `reminders` (minutes before), `description` |
| `meta.json` | `version`, `recentOps` (last 150 saved action ids, for safe resends), migration notes |
| `../docs/` | Originals kept from **Upload doc or screenshot** when "Keep a copy" is ticked (`YYYY-MM-DD-title.jpg/pdf`). The app never reads them back |
| `feed-cache.json` | Written only by the bank job: `at`, `balances`, `transactions` (raw SimpleFIN replies, no access link) |

Never put tokens, keys or the SimpleFIN access link in any file. Those live on devices or in repo secrets.

---

## `brittany-share` file format (version 1)

Private repo with **one JSON file per writer** in the repo root. `health.html` reads every file it knows
(`life-hub.json`, `health-assistant.json`), re-checks each with `share-filter.js`, merges them and shows the result.
A writer only ever replaces its own file.

```json
{
 "format": "brittany-share/1",
 "source": "life-hub",
 "asOf": "2026-12-11T15:40",
 "profile": [ { "field": "Medications", "value": "medicine A 10 mg, medicine B 5 mg", "notes": "" } ],
 "appointments": [ { "date": "2026-12-18", "time": "10:20 AM", "item": "Clinic follow-up", "notes": "" } ],
 "log": [ { "date": "2026-12-10", "type": "Reading", "item": "BP", "value": "128/80", "notes": "" } ]
}
```
- `source`: `life-hub` (written by the app) or `health-assistant` (written by the Health Assistant repo).
- `appointments`: medical appointments that are not done; `date` may be empty for to-dos.
- `log`: the last 30 days only (older entries are dropped by the writer and hidden by the page).
- When two files have the same profile `field`, the `health-assistant` one wins. Duplicate appointments/log entries are shown once.
- All values are text. Dates are `YYYY-MM-DD` (Arizona local).

**Privacy rule (hard):** never write mental health, substance use or sexual health information. The writer must
filter before writing; `share-filter.js` filters again on display as a safety net (it drops any entry mentioning
those topics or tagged `#private`, and removes single items from profile lists).

Tokens: the app's token can write `brittany-share`; Brittany's token is **read-only on `brittany-share` only**.
