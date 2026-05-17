# Grama-Urja Security Specification

## Data Invariants
1. No Zone can have a status other than 'ON' or 'OFF'.
2. `lastUpdated` must always be the server time of the request.
3. `updatedBy` must match the `request.auth.uid`.
4. Users cannot delete Zones or Logs.

## The Dirty Dozen Payloads (Rejection Targets)
1. **Status Spoofing:** Attempting to set status to 'PENDING'.
2. **Identity Spoofing:** Setting `updatedBy` to a different UID.
3. **Future Tense:** Setting `lastUpdated` to a manual timestamp in the future.
4. **Ghost Fields:** Adding `isVerified: true` to a Zone update.
5. **Path Poisoning:** Using a 1KB string as a Zone ID.
6. **Self-Promotion:** Attempting to update `role: 'admin'` on the user doc.
7. **Cross-User Leak:** User A attempting to read User B's private settings (if any).
8. **Malicious ID:** Using `__proto__` as a Zone ID.
9. **Log Tempering:** Updating an existing status log (Immutable).
10. **Bulk Deletion:** Attempting to delete the entire zones collection.
11. **Orphan Log:** Creating a status log without a corresponding parent Zone.
12. **Null Identity:** Writing as an unauthenticated user.

## Test Strategy
I will verify these invariants in `firestore.rules`.
