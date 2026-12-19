# REVI AI Security Specification (Zero-Trust Firestore TDD)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `users`, `user_preferences`, `conversations`, `writing_history`, and `search_history` belongs exclusively to a single verified Firebase Auth user (`uid == request.auth.uid` or `data.userId == request.auth.uid`).
2. **No Blanket Reads / PII Isolation**: `users/{uid}` contains `email` and `photoURL` and is readable/writable strictly by the owning verified user. No collection permits unauthenticated or cross-user `get` or `list`.
3. **Strict Shape & Size Limits**: Every document validates exact required and allowed keys (`hasAll` + `hasOnly`), type safety (`is string`, `is bool`, `is timestamp`), enum allowlists, regex-guarded IDs (`^[a-zA-Z0-9_\\-]+$`), and bounded string lengths.
4. **Immutable Ownership & Temporal Integrity**: `userId`/`uid` and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must strictly equal `request.time`.
5. **Action-Scoped Updates**: Every `allow update` rule begins with `isValid[Entity](incoming())` and restricts mutated keys with `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-User Profile Read**: User B attempts `get(/users/userA)`.
2. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempts `create` in `/writing_history/doc1`.
3. **Identity Spoofing on Create**: User A attempts to create `/conversations/c1` with `userId: "userB"`.
4. **Shadow / Ghost Field Injection**: User A creates `/writing_history/doc1` with an extra `{ isAdmin: true }` field.
5. **ID Poisoning Attack**: User A attempts `create` at `/conversations/` with a 300-character or `$bad/id` document ID.
6. **Denial-of-Wallet Oversized String**: User A creates `/writing_history/doc2` with `content` length > 40,000 chars.
7. **Timestamp Spoofing**: User A creates `/search_history/s1` with a backdated `createdAt` instead of `serverTimestamp()`.
8. **Ownership Hijack Update**: User A updates `/writing_history/doc1` attempting to change `userId` to `"userB"`.
9. **Immutable `createdAt` Mutation**: User A updates `/conversations/c1` attempting to modify `createdAt`.
10. **Invalid Enum Injection**: User A creates `/user_preferences/userA` with `voice: "HackerVoice"`.
11. **Unscoped List Scraping**: User B queries `collection('writing_history')` without `.where('userId', '==', 'userB')`.
12. **Type Poisoning on Update**: User A updates `/user_preferences/userA` passing `storeAudioConsent: "yes"` (string instead of bool).
