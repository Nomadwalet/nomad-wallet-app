# Nomad Wallet Security Specification (Firestore Rules TDD)

## 1. Data Invariants
1. Every document in `/scans/{scanId}` belongs strictly to one authenticated, email-verified user (`ownerId == request.auth.uid`). No cross-user read, list, update, or delete is permitted.
2. Every document ID (`scanId`, `spotId`) must match `^[a-zA-Z0-9_\-]+$` with max length 128 characters.
3. All `createdAt` timestamps must match server `request.time` on creation and remain immutable on update.
4. No shadow fields or arbitrary nested blobs: strict `keys().hasAll(...) && keys().hasOnly(...)` on create, and `affectedKeys().hasOnly(...)` on update.
5. `community_spots` contains zero PII (no email, phone, or user address) and only verified users can create entries authored with their own `request.auth.uid`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read on `/scans/scan-1` -> `PERMISSION_DENIED`
2. Cross-user `get` on `/scans/other-user-scan` -> `PERMISSION_DENIED`
3. Unscoped `list` on `/scans` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`
4. Identity spoofing on create: `/scans/scan-2` with `ownerId: "victim-uid"` -> `PERMISSION_DENIED`
5. Shadow field injection: `/scans/scan-3` with extra field `isAdmin: true` -> `PERMISSION_DENIED`
6. Oversized string DoS: `/scans/scan-4` with `venue` of 2000 chars -> `PERMISSION_DENIED`
7. Oversized array DoS: `/scans/scan-5` with 25 `items` (>8 limit) -> `PERMISSION_DENIED`
8. Malicious ID poisoning: `/scans/invalid..id$$$` -> `PERMISSION_DENIED`
9. Client-forged timestamp: `createdAt` set to past/future string instead of `request.time` -> `PERMISSION_DENIED`
10. Mutable `ownerId` hijack on update: changing `ownerId` -> `PERMISSION_DENIED`
11. Unverified email write attempt (`email_verified == false`) -> `PERMISSION_DENIED`
12. Cross-author delete on `/community_spots/spot-1` -> `PERMISSION_DENIED`
