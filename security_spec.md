# Pathoz Security Specification (4-Role RBAC & Dispatch Isolation)

## 1. Data & Access Invariants
1. **Four Staff Roles**: `technician`, `junior_resident`, `senior_resident`, `consultant`.
2. **Full Access Tier** (`junior_resident`, `senior_resident`, `consultant`, plus bootstrapped email `sdthegamer17@gmail.com`): Full read/write across patients, lab orders, results, verification sign-off, report dispatch, audit logs, and individual staff profile management.
3. **Restricted Technician Tier** (`technician`):
   - **Sample Collection Path**: May register/create orders in `registered`/`collected` state, register walk-in patients, and update `labOrders` ONLY for collection/receipt/rejection (`status` in `['collected', 'received', 'rejected']` with affectedKeys restricted to `['status', 'collectedAt', 'receivedAt', 'rejectionReason', 'updatedAt']`).
   - **Report Dispatch Path**: May update verified `labOrders` ONLY for dispatch logging (`resource.data.status == 'verified' && request.resource.data.status == 'verified'` with affectedKeys restricted to `['dispatchedAt', 'dispatchedByName', 'dispatchedTo', 'updatedAt']`).
   - **Strictly Blocked for Technicians**: Cannot edit/delete patients, cannot enter/modify `results`, cannot transition orders to `in_analysis`, `pending_verification`, or `verified`, cannot delete orders, and cannot alter any staff profile's `role` or `active` status.
4. **PII Isolation**: Staff email addresses and phone numbers are isolated under `/staffProfiles/{staffId}/private/info` readable/writable only by `staffId` or bootstrapped admin.
5. **Verified Identity Gate**: Every rule requires either a verified email (`request.auth.token.email_verified == true`) or a verified SMS phone number (`request.auth.token.phone_number != null`). The bootstrapped admin email check strictly requires `request.auth.token.email_verified == true && request.auth.token.email == 'sdthegamer17@gmail.com'`.
6. **Immutable Audit Logs**: `auditLogs` is append-only (`allow update, delete: if false` via default deny).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read on `/labOrders/{id}` -> DENIED (default deny).
2. Unverified email spoofing `sdthegamer17@gmail.com` -> DENIED (`email_verified == true`).
3. Unverified email attempting to create a staff profile -> DENIED (`email_verified == true`).
4. Existing Technician updating own `staffProfiles/{uid}` to escalate `role` to `'senior_resident'` -> DENIED (`role == resource.data.role`).
5. Technician creating a managed staff profile for another UID -> DENIED (full-access role check).
6. Technician attempting to update `results` on a `labOrders/{id}` doc -> DENIED (`affectedKeys().hasOnly(...)`).
7. Technician attempting to set `status: 'verified'` on `labOrders/{id}` -> DENIED.
8. Technician attempting to set `status: 'in_analysis'` on `labOrders/{id}` -> DENIED.
9. Technician attempting to tamper with `results` while dispatching a verified order -> DENIED (`affectedKeys().hasOnly(['dispatchedAt', 'dispatchedByName', 'dispatchedTo', 'updatedAt'])`).
10. Technician attempting to delete a patient or lab order -> DENIED.
11. Cross-user read of `/staffProfiles/{otherUid}/private/info` -> DENIED.
12. Cross-department list query without `departmentId == 'PGICH_PATH_HEM'` -> DENIED.
