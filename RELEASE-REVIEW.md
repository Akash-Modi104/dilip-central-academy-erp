# Combined school ERP review, 13 December 2026

## Delivered changes

- Reset and restore require administrator password verification, an operation-specific confirmation lasting two minutes, and a single-use token. Existing pre-operation backups remain required. These operations share the payment write lock.
- Migration saves a digest for batches that imported records. An identical retry is rejected with the previous batch reference. A zero-success batch remains retryable after correction.
- Unknown named classes, invalid guardian phone numbers, unknown bus routes and explicitly invalid financial dates are rejected at the row level. Existing partial-import behaviour remains: accepted rows are saved and rejected rows are reported.
- OCR/pasted text preserves empty delimited columns and negative signs. It no longer invents a default class or original paper memo number. Historical fee memos require their original number.
- Import asks for confirmation and explains checking history after a connection interruption. All skipped-row explanations are available in the result.
- Fraud review decisions to dismiss or confirm an alert require a reason. Existing owner authorization and optimistic review checks remain.
- The previous releases simplify navigation and migration and improve form readability, small-screen dialogs and practical bilingual tour guidance. No new paid service was added.

## Verification coverage

The regression suites cover teacher class scope, parent/student relationships, blocked modules, protected endpoints, financial data visibility, permission checks on writes, fraud cash reconciliation, review conflicts, ledger consistency, TC dues and academic movements. The responsive checks cover Settings, Migration, Students and Fees at 360, 768 and 1366 pixels. Browser regression also visits the other school modules.

Individual suites and results are recorded in the release response. Destructive tests use disposable local databases. Deployment verification reads the real server without resetting its records.

## Limits

These checks establish the tested behaviours, not the absence of every possible defect. Exact-batch replay protection does not automatically identify differently written representations of the same paper register. Staff must reconcile source register references and previous imports. Legacy imports created before batch digests were added do not acquire a digest retrospectively.

The application currently uses a single-process write lock and in-memory confirmation tokens. A server restart invalidates pending confirmations and requires another review. Multiple application instances would need shared coordination before deployment.

The previously reported intermittent client availability problem did not reproduce during the live checks. HTTP login success alone does not establish that the user's original browser issue is resolved.
