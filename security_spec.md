# Vespera Security Specification

## Data Invariants
1. Public user profiles (`users/{userId}`) never contain emails, passwords, or private vault keys; `uid` must match `request.auth.uid`.
2. Private vault (`users/{userId}/private/vault`) is strictly owner-only (`request.auth.uid == userId`).
3. Posts (`posts/{postId}`) enforce immutable `authorId` and `createdAt`; `likesCount` changes atomically alongside `posts/{postId}/likes/{userId}`.
4. Chat messages (`chats/{chatId}/messages/{messageId}`) require room access (`visibility == 'public'` or membership in `chats/{chatId}/members/{uid}`).
5. Private chat membership creation is restricted to the room creator (`creatorId == request.auth.uid`).

## Audited Attack Vectors (Dirty Dozen)
- Shadow field injection (`isAdmin: true`, `verified: true`) -> Blocked by `keys().hasOnly(...)`.
- UID spoofing (`authorId` / `senderId` != `request.auth.uid`) -> Blocked by validation helpers.
- Timestamp forgery -> Blocked by `== request.time` enforcement.
- Double-like inflation -> Blocked by `!exists(...) && existsAfter(...)` check.
- Unauthorized private room join -> Blocked by `creatorId` gate on `members/{memberId}`.
- Oversized string DoS -> Blocked by `.size()` bounds on every string field and `isValidId()`.
