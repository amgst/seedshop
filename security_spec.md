# DemoData Firestore Security Specification

## 1. Data Invariants
1. A `userProfiles/{userId}` document belongs strictly to `userId == request.auth.uid` and can only be read/written by its owner or an admin (`amgst99@gmail.com` or `/admins/{uid}`).
2. A `stores/{storeId}` document MUST have `ownerId == request.auth.uid`, valid `shopDomain` matching `^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$`, and NEVER stores Shopify OAuth access tokens.
3. An `importJobs/{jobId}` document MUST have `ownerId == request.auth.uid`; once `status` reaches `'completed'`, `'completed_with_errors'`, or `'failed'`, non-admin users cannot overwrite terminal state.
4. An `importedResources/{resourceId}` document MUST have `ownerId == request.auth.uid` and `status` in `['imported', 'failed', 'removed']`; only `'imported'` -> `'removed'` status transition is allowed on update by the owner.
5. A `customCatalogProducts/{productId}` document MUST have `ownerId == request.auth.uid`, bounded `tags` array (`<= 10`), and valid `category` and `price`.
6. Every `create` validates `createdAt == request.time` and `updatedAt == request.time`; every `update` preserves immutable `ownerId` and `createdAt` and validates `updatedAt == request.time`.
7. All `allow list` rules explicitly enforce `resource.data.ownerId == request.auth.uid` (no blanket signed-in list reads).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/userProfiles/user1`.
2. Reading another user's `/userProfiles/user2` (PII email isolation violation).
3. Creating `/stores/bad_id` with `ownerId: "victim_uid"` (identity spoofing).
4. Creating `/stores/bad_domain` with `shopDomain: "evil.com"` (invalid myshopify.com regex).
5. Creating `/stores/shadow` with extra ghost key `accessToken: "shpat_123"` (shadow field attack).
6. Creating `/stores/oversized_id_...` with document ID > 128 chars or invalid chars (ID poisoning).
7. Unverified email user attempting to create `/stores/store1` (`email_verified == false`).
8. Updating `/importJobs/job1` to change `ownerId` (immutable field tampering).
9. Updating a terminal `/importJobs/job1` (`status: 'completed'`) back to `'running'` (state shortcutting).
10. Listing `/importedResources` without `where('ownerId', '==', uid)` filter (blanket list scraping).
11. Creating `/customCatalogProducts/p1` with `tags` list containing 25 items or non-string item `[123]` (array poisoning).
12. Creating `/admins/attacker_uid` as a non-admin user (privilege escalation).
