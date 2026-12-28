# Phase 10 — Practice Management

## Decision

Close the loop attended → recorded → paid → receipted for the solo professional.

## New entities

| Collection | Purpose | Lifecycle |
|---|---|---|
| `charges` | Money owed for a service, in integer cents | open → paid → open; open → canceled → open |
| `consents` | Contract/consent text and its acceptance | pending → accepted → revoked; pending → canceled |

- `charges/appt_{appointmentId}` makes the charge unique per appointment; Rules enforce the ID and require the appointment to be `done`.
- A payment with an issued receipt cannot be undone before the receipt record is.
- `consents.body` is immutable. `acceptedAt` must equal server time; `acceptedOn` is the date informed for paper or external signatures.
- Neither collection can be deleted by the browser.

## Changed entities

- `users`: `taxRegime`, `defaultFeeCents`, `pixKey`.
- `patients`: `guardian`, `feeCents` (`null` = professional default, `0` = exempt).
- `appointments`: `reminderOpenedAt`, writable only while the appointment is open.

## Privacy

- WhatsApp messages use a `wa.me` link opened by the professional. They contain first name, date, time, amount and Pix key, and never mention the kind of care.
- `reminderOpenedAt` records that the message was opened, not that it was sent or read.
- Activity events carry only the status, never amounts or names.
- CPF is not copied into `charges`.

## Fixed along the way

- Finalizing a session opened from the dashboard failed when its appointment was still scheduled.
- Session and document dates were one day ahead at night in Brazilian time zones.
- Refreshing or opening an internal address on GitHub Pages always landed on the dashboard.
- Dark theme mixed two palettes; mobile search button was too small to use.

## Remaining limits

- On-screen acceptance is a record made in the professional's account, not a qualified electronic signature.
- No fiscal document is issued. The professional issues it in the official system.
- Remote acceptance, automatic reminders and online payment need a trusted backend.
- A failed charge after completion is not retried automatically; it appears under Financeiro > Sem cobrança.
