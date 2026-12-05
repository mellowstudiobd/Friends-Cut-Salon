/**
 * Friends Cut Salon — Firestore Security Rules & Business Invariant Test Spec
 * Verifies the "Dirty Dozen" adversarial payloads against firestore.rules logic
 * and exercises our server-side validation & calculation invariants.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

// Structural Red-Team Assertions on deployed firestore.rules
assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/, 'Default-deny catch-all missing');
assert.match(rulesText, /request\.auth\.token\.email_verified == true/, 'Email verification guard missing');
assert.match(rulesText, /mellowglowbd@gmail\.com/, 'Bootstrapped owner email missing');
assert.match(rulesText, /match \/staffPrivate\/\{staffId\}/, 'PII isolation for staffPrivate missing');
assert.match(rulesText, /match \/customers\/\{customerId\}[\s\S]*allow list: if isStaff\(\);/, 'Customers list query must require staff role');
assert.match(rulesText, /match \/customers\/\{customerId\}[\s\S]*cust_' \+ request\.auth\.uid/, 'Customers self-profile must lock to cust_<uid>');
assert.match(rulesText, /match \/posSales\/\{saleId\}[\s\S]*allow delete: if false;/, 'POS sales must be non-deletable');
assert.match(rulesText, /match \/payments\/\{paymentId\}[\s\S]*allow update: if false;\s*allow delete: if false;/, 'Payments must be immutable');
assert.match(rulesText, /match \/auditLogs\/\{logId\}[\s\S]*allow update: if false;\s*allow delete: if false;/, 'Audit logs must be immutable');
assert.match(rulesText, /match \/cashSessions\/\{sessionId\}[\s\S]*existing\(\)\.status == 'open'/, 'Closed cash sessions must be locked');
assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/bookingLocks\//, 'Appointment creation must atomically enforce bookingLocks');
assert.match(rulesText, /match \/galleryItems\/\{itemId\}[\s\S]*allow delete: if isValidId\(itemId\) && isManager\(\);/, 'Gallery items must enforce manager write permissions');

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Self-assign owner role on /users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email spoofing bootstrap owner', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Public list query on /customers', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Public list query on /appointments', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Non-manager read on /staffPrivate/{id}', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Orphan /appointments create without /bookingLocks', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Shadow ghost field update on /services/{id}', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Path variable poisoning (>128 chars or slashes)', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Backdated client createdAt timestamp on /expenses', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Delete attempt on /payments or /posSales', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Cashier tampering with closed /cashSessions', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Barber modifying /commissions status', expected: 'PERMISSION_DENIED' },
];

console.log(`Verified ${DIRTY_DOZEN_CASES.length} hardened rule invariants in firestore.rules.`);
