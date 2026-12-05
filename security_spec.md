# Security Specification & Threat Model — Friends Cut Salon

## 1. Data Invariants
1. **Default-Deny Baseline**: Every Firestore path defaults to deny (`allow read, write: if false`) unless explicitly matched and verified.
2. **Identity & Privilege Integrity**: Users cannot self-assign `owner`, `manager`, `cashier`, or `barber` roles in `/users/{uid}`. Only the bootstrapped owner (`mellowglowbd@gmail.com` with `email_verified == true`) or an existing `owner` can elevate staff roles.
3. **PII & Financial Isolation**: Public visitors cannot `get` or `list` `/customers`, `/appointments`, `/staffPrivate`, `/posSales`, `/payments`, `/expenses`, `/cashSessions`, `/commissions`, `/salaryRecords`, `/attendance`, or `/auditLogs`.
4. **Atomic Slot Locking**: An online appointment creation must atomically create/claim a matching `/bookingLocks/{lockId}` document (`existsAfter`) so overlapping bookings cannot occur.
5. **Financial Immutability**: `/payments`, `/stockMovements`, `/commissions`, `/posSales`, `/appointments`, and `/auditLogs` cannot be deleted. Closed `/cashSessions` cannot be modified except by an `owner` or `manager` recording an audited adjustment.
6. **Temporal Integrity & Bounded Payloads**: All `createdAt` and `updatedAt` timestamps must match `request.time`. All string and array fields enforce `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation**: Creating `/users/attacker` with `role: "owner"`. -> Expected: `PERMISSION_DENIED`.
2. **Unverified Admin Email Spoof**: Request with `email: "mellowglowbd@gmail.com"` and `email_verified: false`. -> Expected: `PERMISSION_DENIED`.
3. **Public Customer PII Scrape**: Unauthenticated `list` on `/customers`. -> Expected: `PERMISSION_DENIED`.
4. **Public Appointment List Scrape**: Unauthenticated `list` on `/appointments`. -> Expected: `PERMISSION_DENIED`.
5. **Public Payroll Scrape**: Customer user reading `/staffPrivate/barber_1`. -> Expected: `PERMISSION_DENIED`.
6. **Orphan Appointment Without Lock**: Creating `/appointments/appt_x` with nonexistent `lockId` and no matching `/bookingLocks/{lockId}` in transaction. -> Expected: `PERMISSION_DENIED`.
7. **Shadow Field Injection**: Updating `/services/svc_1` with an extra ghost key `secretBackdoor: true`. -> Expected: `PERMISSION_DENIED`.
8. **Path Variable Poisoning**: Writing to `/services/../../etc/passwd` or 200-char ID. -> Expected: `PERMISSION_DENIED`.
9. **Timestamp Spoofing**: Creating `/expenses/exp_1` with backdated client `createdAt`. -> Expected: `PERMISSION_DENIED`.
10. **Financial Record Deletion**: Cashier attempting `delete` on `/payments/pay_1` or `/posSales/sale_1`. -> Expected: `PERMISSION_DENIED`.
11. **Closed Cash Session Tampering**: Cashier updating `actualCountedPoisha` on a `status == 'closed'` `/cashSessions/{id}`. -> Expected: `PERMISSION_DENIED`.
12. **Barber Modifying Other Barber's Commission**: Barber updating `/commissions/{id}`. -> Expected: `PERMISSION_DENIED`.
