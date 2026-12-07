# Legal practice features v1

This release keeps the existing XML application. `features/build_release.py` evaluates a local metadata plan and renders native ServiceNow XML records. New identities were generated on dev494121 using `gs.generateGUID()`; the stable mapping is committed in `features/record_ids.json`. The instance metadata field schema was also checked before rendering.

No Fix Script needs to run. The build does not contact the instance, delete or migrate business records, assign roles to users, alter another application scope, or convert the app to Fluent. `features/server/install.js` is the local metadata plan; do not execute it on the instance.

## Included workflows

| Area | Behaviour |
| --- | --- |
| Matter security | Existing table ACLs enforce assigned team, lead attorney or explicit Matter Member access. Highly confidential and privileged cases require the lead or explicit membership. Related case records follow the same matter. |
| Roles | `legal_finance` manages rate cards, invoices and payments. `legal_approver` approves work and records conflict reviews. Both include `legal_team_member`; neither is automatically assigned to any person. Legal administrators retain oversight. Self-approval is blocked even for administrators. |
| Time / expenses | Draft submission, independent approval or rejection, reasons and automatic decision stamps; approval history; approved and invoiced work locked. Time validation includes positive hours, non-negative rates, past/current dates, same-case tasks and a 24-hour daily cap. Expense submission checks currency and required receipt attachments. |
| Rates | Client-specific or general rates, team member or role matching, effective dates, and currency. More specific rates win. A selected rate is copied into the work record rather than retroactively changing old work. |
| Cost estimates | Automatic header calculation or detailed time, expense and fixed-fee lines with phases. Accepted/rejected estimates are immutable; Create Revised Estimate copies a new draft and its lines. Finance records the client's decision reference. Apply Accepted Estimate to Budget sets the case budget. |
| Case finance | Approved billable fees/expenses, issued invoice totals, payments, approved unbilled work and budget remaining. Task actual hours/cost are rolled up from approved/invoiced time. Budget and work figures exclude invoice tax; invoice totals include tax. |
| Invoicing | Generate Invoice Lines selects approved, billable, unbilled work in the invoice billing period and currency. Immutable lines snapshot descriptions/quantities/rates and have unique source keys. Sources are linked and locked. Header totals derive from lines and payments. Issue Invoice moves a validated draft into issued status. |
| Payments | Positive, uniquely referenced posted payments, invoice currency, date and balance checks. Payments refresh invoice balance and payment status. Payment records are immutable. This records payments already received; it does not move money or connect to a bank. |
| Hearings | Duration and overlap checks against other active hearings in this app; invited users accept/reject their own invitation; rescheduling checks conflicts and queues notifications; case pending-hearing status follows active hearings. |
| Attendance | One invitation/log per hearing and user for new records, accepted invitation required, check-in/out validation, actual duration and absence reasons. External participants still require a ServiceNow user record; no portal accounts are provisioned. |
| Deadlines | Assigned deadlines for filing, evidence, hearing preparation or client actions, completion stamps and due/overdue reminders. Existing case-linked Legal Tasks continue to handle work assignment. |
| Documents | Freeze Document Version copies attachments into an immutable version record. Independent reviewer approval requires a matching snapshot; final document records are locked. Increment the version before taking a new snapshot. Previous Document links replacement documents. |
| Onboarding | Repeatable checklist creation for client verification, conflict review, signed engagement document and billing arrangements. Client activation requires a recorded conflict clearance and completed checklist. Engagement item completion requires an attachment. This records a human conflict review; it does not make an automated legal conflict determination. |
| Audit / reminders | Table auditing enabled prospectively, immutable approval history, daily hearing and deadline reminders, hearing-change notifications, and invoice overdue refresh. |

## Deployment

1. Make sure Studio has no uncommitted changes. Pull the release from GitHub on `sn_instances/dev494121`.
2. Inspect source-control validation and upgrade logs for skipped/failed records. Check that the new Script Include, tables, fields, rules, forms, actions and ACLs are present. Do not ignore a partial import.
3. Assign `legal_finance` and `legal_approver` only to the intended users through normal user administration. The deployment assigns neither role to anyone.
4. Test the scenarios below with separate non-admin team, approver and finance accounts. An admin-only test is insufficient for ACLs.
5. Commit any platform-normalized metadata from Studio and pull it locally before further changes. Preserve generated record identities.

The metadata plan and service source live under `features/server/`. Rebuild native XML with `python3 features/build_release.py`. Do not change generated identities or the app's checksum manually.

## Existing records

- No currency conversion or automatic historical billing is performed. New case/rate/invoice currencies default to GBP. Verify each existing case's currency before using finance workflows; existing expense currencies are preserved.
- Existing unassigned cases remain visible to legal administrators but must receive a lead, team or explicit membership before ordinary staff can access them.
- Existing manually entered invoice amounts are not migrated to invoice lines. Reconcile these invoices before editing them under the new calculation rule, which derives totals from lines/payments.
- Existing duplicate attendance records are not deleted. Reconcile any duplicates if a unique-field/index creation reports a conflict.
- Existing approved/invoiced records become locked. Ensure legacy data is reconciled before rollout.

## Validation

Run from the repository root:

```bash
python3 features/build_release.py
python3 scripts/validate_metadata.py
node --test features/tests/practice.test.js
git diff --check
```

The Node tests use an in-memory platform adapter. They exercise service behaviour and repeatable metadata-plan execution; they do not prove platform schema compatibility, scoped metadata permissions, email delivery, inherited ACL behaviour, database transaction/concurrency behaviour or UI rendering.

Required instance checks:

1. Assigned and unassigned users access the same case through forms, lists, search, attachments and REST. Test privileged cases and explicit membership separately.
2. Submit work as one user and approve/reject as another. Try self-approval, edits after approval, invoice linking and direct API updates to workflow stamps/totals.
3. Check missing receipts, mixed currency, bad dates, wrong-case task references, negative rates/hours and daily totals.
4. Generate the same invoice twice and attempt concurrent generation. Each source must appear only once. If generation records an error, reconcile the draft before issuing.
5. Record a partial and final payment, duplicate payment references and attempted overpayment; test concurrent payment entry before operational use.
6. Create estimate lines, revise an accepted estimate, retain the acceptance reference, apply its budget, and compare case rollups with source records.
7. Invite a user to overlapping and adjacent hearings; accept/decline as the invited user; reschedule and cancel; check the email queue and case state.
8. Record attendance with/without an accepted invitation, reversed times and a missing absence reason.
9. Freeze a document, change its attachments, attempt approval, then freeze a new version and approve independently. Verify version attachment permissions.
10. Start onboarding twice; no checklist duplicates should appear. Verify conflict/engagement gates, deadlines, reminders and audit history.

## Boundaries

Availability covers hearings in this app, not Outlook/Google calendars. Email requires working instance outbound mail. Daily reminders are scheduled for 08:00 in the job's effective timezone; verify instance scheduling. No automated client emailing or payment processing is added. No invoice PDF/accounting integration, foreign-exchange engine, credit-note/refund ledger, or tamper-proof document vault is claimed. Issued invoices and posted payments are retained; agree a correction/credit-note workflow before using the app for live accounting.

Concurrent billing/payment entry must be tested on the real database. Unique source/payment keys provide duplicate protection, but local mocks do not establish transaction isolation. This release must remain on the dev instance until the deployment checks pass.
