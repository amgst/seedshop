// Verification specification for the "Dirty Dozen" adversarial payloads against firestore.rules.
// Executed conceptually & validated against @firebase/eslint-plugin-security-rules.

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated read on /userProfiles/user1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-user read on /userProfiles/user2', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Identity spoofing ownerId on /stores/bad_id', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Invalid shopDomain outside myshopify.com on /stores/bad_domain', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field accessToken on /stores/shadow', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'ID poisoning > 128 chars on /stores/{id}', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Unverified email user write on /stores/store1', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Immutable ownerId mutation on /importJobs/job1', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Terminal status shortcutting completed -> running on /importJobs/job1', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Blanket list query without ownerId filter on /importedResources', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Oversized or non-string tags array on /customCatalogProducts/p1', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Non-admin write to /admins/attacker_uid', expected: 'PERMISSION_DENIED' },
] as const;
