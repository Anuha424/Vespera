export type GlassStyle = 'liquid' | 'frosted' | 'clear';

export type AppTheme = 'dark' | 'light';

export type AppLanguage = 'ru' | 'en';

export type PresenceStatus = 'online' | 'away' | 'offline';

export type PresenceMode = 'auto' | PresenceStatus;

export type ActiveTab = 'feed' | 'chats' | 'friends' | 'profile' | 'desktop';

export interface ChatFolder {
  id: string;
  name: string;
  chatIds: string[];
  createdAt: number;
}

export interface FriendSummary {
  uid: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  avatarUrl?: string;
  status?: PresenceStatus;
  lastSeen?: number;
}

export interface FriendRequestRecord {
  id: string;
  fromUid: string;
  fromHandle: string;
  fromName: string;
  fromColor: string;
  fromAvatarUrl?: string;
  toUid: string;
  toHandle: string;
  toName: string;
  createdAt: number;
}

export interface PublicUser {
  uid: string;
  handle: string;
  displayName: string;
  bio: string;
  glassStyle: GlassStyle;
  theme?: AppTheme;
  language?: AppLanguage;
  presenceMode?: PresenceMode;
  status?: PresenceStatus;
  lastSeen?: number;
  avatarColor: string;
  avatarUrl?: string;
  hasVideoBanner: boolean;
  pinnedChatIds: string[];
  favoriteChatIds: string[];
  friendIds: string[];
  folders: ChatFolder[];
  createdAt: number;
}

export interface PostRecord {
  id: string;
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatarColor?: string;
  authorAvatarUrl?: string;
  content: string;
  topic: string;
  likedBy: string[];
  createdAt: number;
}

export interface ChatRoom {
  id: string;
  title: string;
  visibility: 'public' | 'private';
  kind: 'dm' | 'group' | 'channel';
  creatorId?: string;
  memberIds: string[];
  memberProfiles?: FriendSummary[];
  lastMessageText?: string;
  lastMessageAuthor?: string;
  lastMessageAt?: number;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderHandle: string;
  senderName: string;
  senderAvatarColor?: string;
  senderAvatarUrl?: string;
  text: string;
  encrypted: boolean;
  replyToId?: string;
  replyToAuthor?: string;
  replyToText?: string;
  reactions?: Record<string, string[]>;
  createdAt: number;
}

export interface StorageStats {
  videoBytes: number;
  cacheBytes: number;
  totalBytes: number;
}

export interface ConnectionStatus {
  apiOk: boolean;
  wsConnected: boolean;
  firebaseConnected: boolean;
  firebaseEmail?: string | null;
}
