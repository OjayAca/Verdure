# Verdure Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership & Verified Identity**: All documents under `/users/{userId}` and its subcollections (`plants`, `careLogs`, `photos`) are readable and writable solely by the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Master Gate**: Subcollection writes (`plants`, `careLogs`, `photos`) require the parent `/users/{userId}` document to exist (`exists()`).
3. **Referential Integrity**: Creating a `careLogs/{logId}` document requires the referenced `plantId` to exist under `/users/{userId}/plants/{plantId}` (checked via `exists()` or `existsAfter()` for atomic batch creation).
4. **Immutable Ownership & Timestamps**: `ownerId` / `uid` and `createdAt` can never be mutated after creation; `createdAt` and `updatedAt` must strictly equal `request.time`.
5. **Bounded Payloads & Strict Schemas**: Every string and array enforces explicit `.size()` ceilings; no ghost/shadow keys are permitted (`keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update).
6. **Zero PII Leakage**: `/users/{userId}` stores no unencrypted cross-user PII and forbids `list` operations entirely.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Anonymous user attempts `get` on `/users/alice/plants/plant-1`.
2. **Cross-User Read**: Authenticated user `bob` attempts `get` on `/users/alice/plants/plant-1`.
3. **Cross-User List Scraping**: Authenticated user `bob` attempts `list` on `/users/alice/plants`.
4. **Unverified Email Write**: Authenticated user `alice` with `email_verified: false` attempts to create `/users/alice`.
5. **Identity Spoofing on Create**: `alice` attempts to create `/users/alice/plants/p1` with `ownerId: "bob"`.
6. **Shadow / Ghost Field Injection**: `alice` creates a plant with extra field `isAdmin: true`.
7. **ID Poisoning**: `alice` attempts to create `/users/alice/plants/bad..id$with/chars` or >128-char ID.
8. **Client Timestamp Forgery**: `alice` creates a plant with client-forged `createdAt` instead of `request.time`.
9. **Orphaned Care Log**: `alice` creates `/users/alice/careLogs/log-1` pointing to a non-existent `plantId: "ghost-plant"`.
10. **Immutable Field Mutation**: `alice` updates `/users/alice/plants/p1` attempting to modify `createdAt` or `ownerId`.
11. **Value Poisoning on Update**: `alice` updates `wateringIntervalDays` to `999` (out of 2..30 bounds) or a string.
12. **Unbounded Array / Oversized Blob**: `alice` creates a plant with 20 items in `observedSigns` or a photo exceeding 140,000 chars.
