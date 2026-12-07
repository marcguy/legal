# Employment matters and barrister roster

This release is designed for a firm of approximately 30 staff and an external roster of 25 barristers. It creates no fictitious staff, barristers, chambers, qualifications or fee agreements. Populate these with your actual roster after import.

## Records and relationships

| Record | Purpose / links |
| --- | --- |
| Chambers | Clerk and professional booking contact details; has many barristers. |
| Barrister Roster | External professional profile, chambers, languages, experience and optional linked ServiceNow user. A linked user does not grant matter access or a portal account. |
| Employment Specialism | Configurable catalogue, such as dismissal, discrimination, whistleblowing, collective consultation or appeals. Used for skills, matter requirements and claim types. |
| Barrister Skill | Barrister ↔ specialism, experience level and notes; one active record per pair. |
| Jurisdiction and Forum | Explicit country code, named jurisdiction/forum, venue time zone and usual currency. EMEA is not treated as one jurisdiction. |
| Barrister Qualification | Barrister ↔ jurisdiction, human verification reference, status and optional expiry. This records a firm's verification; the app does not verify practising rights against a regulator. |
| Counsel Fee Agreement | Barrister plus optional matter, client, jurisdiction and specialism restrictions; effective dates, currency, fee unit, minimum units and travel/cancellation terms. |
| Matter Skill Requirement | Matter ↔ specialism, required experience and whether it is mandatory for shortlisting. |
| Counsel Instruction | Matter, proposed barrister, optional hearing, specialism/language, dates, instruction pack, conflict clearance and acceptance evidence. Replacement instructions retain a link to the original. |
| Counsel Booking | Instruction, derived matter/barrister/hearing, start/end, venue time zone, status and cancellation notes. |
| Instruction Fee | Snapshots a counsel cost rate, quantity and terms separately from the client charge rate. Agreed fees are immutable. |
| Counsel Unavailability | External barrister absence/busy intervals without requiring calendar or login access. Use professional availability notes, not medical or other sensitive personal details. |
| Counsel Attendance | Booking ↔ actual attendance, arrival/departure and absence reason; independent of the existing staff `sys_user` attendance table. |

Matters gain claimant/respondent, employment and conciliation dates, claim types, remedy sought, jurisdiction/forum/time zone and finance-only counsel cost summaries. Deadlines gain a source and human verification record; changing a verified date/source resets verification. Dates are not calculated from legal rules.

Related lists bring counsel instructions, requirements, bookings, fees, attendance, hearings and deadlines onto the matter form. Roster forms expose skills, qualifications, rates, absences and bookings; instruction forms expose bookings and fees. Existing table/field ACLs still govern each list.

## Setup order

1. Assign `x_2326424_legal_0.counsel_manager` to the intended roster administrator(s). It includes team membership, but is not assigned to anyone automatically. Finance retains responsibility for cost and client-charge agreements.
2. Add the actual countries/jurisdictions/forums used by the firm. For UK work, distinguish the applicable jurisdiction and forum rather than using a single generic UK row. Add the employment specialisms used by the firm.
3. Add chambers and barristers, languages as comma-separated codes (`en,fr,de,ar`), skills and current qualification verifications. No login is required for a barrister profile.
4. Add effective-dated counsel rates. Fee types are hourly, daily, brief, refresher, fixed fee, travel and cancellation. The quantity is hours, days or items as appropriate; units are never automatically converted.
5. Set the matter jurisdiction, forum, currency, required skills and relevant employment details before instructing counsel.

## Workflow

1. Create a draft Counsel Instruction with a matter, time window (or hearing), specialism and optional required language.
2. **Find Suitable Barristers** opens the eligible roster: current jurisdiction qualification, required skills/experience/language, and no overlapping recorded booking or absence. It returns candidates for a human to select; it does not select or hire counsel.
3. Select the barrister and **Request Instruction**. Sending the actual instruction pack and receiving acceptance are handled by your existing communication process. Record the response reference and counsel's conflict-clearance reference before **Record Acceptance**. If an instruction-pack document is linked, it must belong to the matter and have completed its review.
4. Finance creates Instruction Fee rows. Matter-specific agreements take precedence over client agreements, then general rates. Jurisdiction and specialism further refine the match; equal-specificity agreements with the same effective start require resolution. Negotiated cost overrides require a reason. The cost and client charge are separate, and accepting a fee retains its rate/terms snapshot.
5. Create a provisional booking to reserve a slot. Confirmation requires an accepted instruction and at least one agreed fee, including a zero fee where appropriate. Overlapping recorded bookings/absences are rejected.
6. Record counsel attendance against the confirmed booking. No `sys_user` attendee record is required.
7. Where client billing is appropriate, finance uses **Create Client Charge** on an agreed fee. This creates one draft expense using the **client charge**, not the barrister cost. Attach supporting evidence and use the existing independent expense-approval and invoicing workflow. Repeating the action returns the existing expense.

Cancellation keeps history. Cancelling an instruction or hearing cancels its active bookings. Moving a hearing with active counsel reservations is blocked: cancel the reservations, move the hearing, then create replacement instructions/bookings so acceptance and fee terms can be reviewed. Cancellation fees are recorded explicitly; the app does not infer a charge from terms text.

## Currency, time and financial boundaries

The selectable currencies now include GBP, EUR, USD, CHF, AED, SAR, QAR, ZAR, SEK, NOK, DKK, PLN, CZK, HUF, RON, TRY, ILS, AUD and CAD. A matter and its billable work retain one currency. No FX, tax-treatment or legal-jurisdiction rules are inferred. Fees and client-charge records must match their matter currency.

ServiceNow date/time values are stored in UTC and entered/displayed using the current user's platform time zone. The venue's IANA time-zone field is explicit reference context; selecting it does not reinterpret an already-entered datetime. Check a cross-zone and daylight-saving example during acceptance testing.

Counsel cost summaries are finance-only. Existing case budget figures represent billable work/client charges; counsel committed cost is a separate internal-cost measure and is not added again to those totals.

## Validation and rollout

Run `python3 features/build_release.py`, `python3 scripts/validate_metadata.py`, `node --test features/tests/practice.test.js`, and `git diff --check`.

After the Studio pull:

- Confirm all new tables, forms, related lists, actions and both Script Includes are present. Review any sanitization warnings and the generated sanitized tag.
- Test an ordinary staff member, a roster manager and an assigned finance user separately. An optional barrister login must not acquire matter access automatically.
- With test records, exercise expired qualifications, missing skills/languages, overlapping/adjacent bookings, unavailability, rate precedence, conflicting rates, fee snapshots and duplicate client-charge attempts.
- Test cancellation and replacement across a hearing reschedule, and verify that cancelled bookings release the slot.
- Verify that private counsel cost/rate data does not appear to non-finance users in forms, lists, reports or REST.
- Stress-test simultaneous booking saves and client-charge creation on the dev instance before relying on them operationally. Application-level overlap checks alone do not prove transaction isolation.

Calendar integrations, external acceptance portals, regulatory verification, automatic legal deadlines, supplier payments and automatic external emailing are not included in this release.
