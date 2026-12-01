# Zack Hub — Security Specification

## Data Invariants
1. Only the verified administrator (`kingscar509@gmail.com`, `email_verified == true`) can create, update, or delete `/profile/main` or `/sites/{siteId}`.
2. Public visitors can only read `/profile/main` and `/sites/{siteId}`.
3. Legacy `/links/{linkId}` is read/delete restricted strictly to the verified administrator for one-time migration to `/sites`.
4. `/sites/{siteId}` enforces strict key allowlists, string lengths, pricing enum (`gratuit`, `freemium`, `payant`), bounded `tags` array (`<= 15`), boolean flags (`pinned`, `is_mine`), numeric `order` (`0..1000`), and immutable server `createdAt`.
5. `/profile/main` caps `photo_url` to 120,000 characters to safely accommodate compressed avatar thumbnails while remaining well below Firestore's 1 MB limit.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated write to `/profile/main` -> PERMISSION_DENIED
2. Non-admin authenticated user update to `/sites/site_1` -> PERMISSION_DENIED
3. Unverified email spoofing (`email_verified: false`) -> PERMISSION_DENIED
4. Shadow field injection (`isAdmin: true`) on `/sites/site_1` -> PERMISSION_DENIED
5. Invalid pricing enum (`"enterprise"`) on `/sites/site_1` -> PERMISSION_DENIED
6. Unbounded `tags` array (> 15 elements) on `/sites/site_1` -> PERMISSION_DENIED
7. Oversized `photo_url` (> 120,000 chars) on `/profile/main` -> PERMISSION_DENIED
8. Forged client `createdAt` timestamp on `/sites/site_1` -> PERMISSION_DENIED
9. Mutating immutable `createdAt` during `/sites/site_1` update -> PERMISSION_DENIED
10. Invalid `siteId` path poisoning -> PERMISSION_DENIED
11. Unauthenticated read/list of legacy `/links` -> PERMISSION_DENIED
12. Unconstrained write to arbitrary collection `/secrets/doc1` -> PERMISSION_DENIED
