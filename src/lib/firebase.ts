import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  addDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  increment,
  getDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AppLanguage,
  AppTheme,
  ChatFolder,
  ChatMessage,
  GlassStyle,
  PostRecord,
  PresenceMode,
} from '../types/vespera';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function connectFirebaseGoogle(): Promise<FirebaseUser> {
  const provider = new GoogleAuthProvider();
  const res = await signInWithPopup(auth, provider);
  return res.user;
}

export async function disconnectFirebase(): Promise<void> {
  await firebaseSignOut(auth);
}

export function subscribeFirebaseAuth(
  callback: (user: FirebaseUser | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function syncProfileToFirestore(profile: {
  handle: string;
  displayName: string;
  bio: string;
  glassStyle: GlassStyle;
  theme?: AppTheme;
  language?: AppLanguage;
  presenceMode?: PresenceMode;
  avatarColor: string;
  avatarUrl?: string;
  hasVideoBanner: boolean;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const userRef = doc(db, 'users', fbUser.uid);
  try {
    const existing = await getDoc(userRef);
    const safeHandle = profile.handle.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 32) || 'user_vespera';
    const safeAvatarUrl =
      typeof profile.avatarUrl === 'string' && profile.avatarUrl.length <= 45000
        ? profile.avatarUrl
        : '';
    const payload = {
      handle: safeHandle,
      displayName: profile.displayName.slice(0, 64),
      bio: profile.bio.slice(0, 280),
      glassStyle: profile.glassStyle,
      theme: profile.theme === 'light' ? 'light' : 'dark',
      language: profile.language === 'en' ? 'en' : 'ru',
      presenceMode:
        profile.presenceMode === 'online' ||
        profile.presenceMode === 'away' ||
        profile.presenceMode === 'offline'
          ? profile.presenceMode
          : 'auto',
      avatarColor: profile.avatarColor,
      avatarUrl: safeAvatarUrl,
      hasVideoBanner: profile.hasVideoBanner,
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(userRef, {
        uid: fbUser.uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, payload, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${fbUser.uid}`);
  }
}

export async function syncFoldersToFirestore(folders: ChatFolder[]): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  try {
    const batch = writeBatch(db);
    for (const folder of folders.slice(0, 20)) {
      const ref = doc(db, 'users', fbUser.uid, 'folders', folder.id);
      batch.set(ref, {
        id: folder.id,
        name: folder.name.slice(0, 24),
        chatIds: folder.chatIds.slice(0, 100),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${fbUser.uid}/folders`);
  }
}

export async function publishPostToFirestore(post: {
  authorHandle: string;
  authorName: string;
  content: string;
  topic: string;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const postsPath = 'posts';
  try {
    await addDoc(collection(db, postsPath), {
      authorId: fbUser.uid,
      authorHandle: post.authorHandle.slice(0, 32),
      authorName: post.authorName.slice(0, 64),
      content: post.content.slice(0, 2000),
      topic: post.topic.slice(0, 40),
      visibility: 'public',
      likesCount: 0,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, postsPath);
  }
}

export async function togglePostLikeInFirestore(postId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const postRef = doc(db, 'posts', postId);
  const likeRef = doc(db, 'posts', postId, 'likes', fbUser.uid);
  try {
    const snap = await getDoc(likeRef);
    const batch = writeBatch(db);
    if (snap.exists()) {
      batch.delete(likeRef);
      batch.update(postRef, { likesCount: increment(-1) });
    } else {
      batch.set(likeRef, { userId: fbUser.uid, createdAt: serverTimestamp() });
      batch.update(postRef, { likesCount: increment(1) });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `posts/${postId}`);
  }
}

export function subscribePublicPostsFirestore(
  onUpdate: (posts: PostRecord[]) => void
): () => void {
  const fbUser = auth.currentUser;
  if (!fbUser) return () => {};
  const q = query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(40));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PostRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const ts = data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now();
          return {
            id: d.id,
            authorId: String(data.authorId || ''),
            authorHandle: String(data.authorHandle || 'user'),
            authorName: String(data.authorName || 'User'),
            content: String(data.content || ''),
            topic: String(data.topic || ''),
            likedBy: Array.from({ length: Number(data.likesCount || 0) }, (_, i) => `fb_${i}`),
            createdAt: ts,
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'posts');
    }
  );
}

export async function ensurePublicChatFirestore(chatId: string, title: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const chatRef = doc(db, 'chats', chatId);
  try {
    const snap = await getDoc(chatRef);
    if (!snap.exists()) {
      await setDoc(chatRef, {
        title: title.slice(0, 80),
        visibility: 'public',
        kind: 'channel',
        creatorId: fbUser.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}`);
  }
}

export async function syncGroupChatFirestore(
  chatId: string,
  title: string,
  memberIds: string[]
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const chatRef = doc(db, 'chats', chatId);
  try {
    await setDoc(
      chatRef,
      {
        title: title.slice(0, 80),
        visibility: 'private',
        kind: 'group',
        creatorId: fbUser.uid,
        memberIds: Array.from(new Set([fbUser.uid, ...memberIds])).slice(0, 100),
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Cloud mirror best-effort when Firebase user IDs differ from local handles
  }
}

export async function syncFriendRecordFirestore(
  friendUid: string,
  friendHandle: string,
  friendName: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  try {
    await setDoc(doc(db, 'users', fbUser.uid, 'friends', friendUid), {
      friendUid: friendUid.slice(0, 64),
      friendHandle: friendHandle.slice(0, 32),
      friendName: friendName.slice(0, 64),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Cloud mirror best-effort
  }
}

export async function sendChatMessageFirestore(
  chatId: string,
  msg: {
    senderHandle: string;
    senderName: string;
    text: string;
    encrypted: boolean;
    replyToId?: string;
    replyToAuthor?: string;
    replyToText?: string;
  }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const msgPath = `chats/${chatId}/messages`;
  try {
    const payload: Record<string, unknown> = {
      senderId: fbUser.uid,
      senderHandle: msg.senderHandle.slice(0, 32),
      senderName: msg.senderName.slice(0, 64),
      text: msg.text.slice(0, 2000),
      encrypted: msg.encrypted,
      createdAt: serverTimestamp(),
    };
    if (msg.replyToId) {
      payload.replyToId = msg.replyToId.slice(0, 128);
      if (msg.replyToAuthor) payload.replyToAuthor = msg.replyToAuthor.slice(0, 64);
      if (msg.replyToText) payload.replyToText = msg.replyToText.slice(0, 160);
    }
    await addDoc(collection(db, msgPath), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }
}

export async function toggleMessageReactionFirestore(
  chatId: string,
  messageId: string,
  reactions: Record<string, string[]>
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const msgRef = doc(db, 'chats', chatId, 'messages', messageId);
  try {
    await updateDoc(msgRef, { reactions });
  } catch {
    // Ignore if message exists only in local/Express store
  }
}

export function subscribeChatMessagesFirestore(
  chatId: string,
  onUpdate: (messages: ChatMessage[]) => void
): () => void {
  const fbUser = auth.currentUser;
  if (!fbUser || !chatId) return () => {};
  const msgPath = `chats/${chatId}/messages`;
  const q = query(collection(db, msgPath), orderBy('createdAt', 'asc'), limit(60));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatMessage[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          chatId,
          senderId: String(data.senderId || ''),
          senderHandle: String(data.senderHandle || ''),
          senderName: String(data.senderName || ''),
          text: String(data.text || ''),
          encrypted: Boolean(data.encrypted),
          replyToId: data.replyToId ? String(data.replyToId) : undefined,
          replyToAuthor: data.replyToAuthor ? String(data.replyToAuthor) : undefined,
          replyToText: data.replyToText ? String(data.replyToText) : undefined,
          reactions:
            data.reactions && typeof data.reactions === 'object'
              ? (data.reactions as Record<string, string[]>)
              : undefined,
          createdAt: data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now(),
        };
      });
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, msgPath);
    }
  );
}
