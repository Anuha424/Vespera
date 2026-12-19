import express from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

dotenv.config();

type GlassStyle = 'liquid' | 'frosted' | 'clear';
type AppTheme = 'dark' | 'light';
type AppLanguage = 'ru' | 'en';
type PresenceStatus = 'online' | 'away' | 'offline';
type PresenceMode = 'auto' | PresenceStatus;

interface ChatFolder {
  id: string;
  name: string;
  chatIds: string[];
  createdAt: number;
}

interface FriendSummary {
  uid: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  avatarUrl?: string;
  status?: PresenceStatus;
  lastSeen?: number;
}

interface FriendRequestRecord {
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

interface UserRecord {
  uid: string;
  handle: string;
  displayName: string;
  bio: string;
  glassStyle: GlassStyle;
  theme?: AppTheme;
  language?: AppLanguage;
  presenceMode?: PresenceMode;
  lastSeen?: number;
  avatarColor: string;
  avatarUrl?: string;
  hasVideoBanner: boolean;
  pinnedChatIds: string[];
  favoriteChatIds: string[];
  friendIds: string[];
  folders: ChatFolder[];
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
}

interface PublicUser {
  uid: string;
  handle: string;
  displayName: string;
  bio: string;
  glassStyle: GlassStyle;
  theme: AppTheme;
  language: AppLanguage;
  presenceMode: PresenceMode;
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

interface PostRecord {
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

interface ChatRoom {
  id: string;
  title: string;
  visibility: 'public' | 'private';
  kind: 'dm' | 'group' | 'channel';
  creatorId?: string;
  memberIds: string[];
  createdAt: number;
}

interface ChatMessage {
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

interface StoreData {
  users: Record<string, UserRecord>;
  friendRequests: FriendRequestRecord[];
  posts: PostRecord[];
  chats: Record<string, ChatRoom>;
  messages: Record<string, ChatMessage[]>;
}

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.VESPERA_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'vespera-store.json');
const HANDLE_REGEX = /^[a-zA-Z0-9_]{3,24}$/;
const AVATAR_DATA_URL_REGEX = /^data:image\/(webp|jpeg|png|gif);base64,[A-Za-z0-9+/=]+$/;
const AVATAR_COLORS = ['#22D3EE', '#2DD4BF', '#38BDF8', '#818CF8', '#34D399', '#A78BFA'];
const ALLOWED_EMOJIS = ['👍', '❤️', '🔥', '👀', '✅'];

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function normalizeUser(u: UserRecord): UserRecord {
  const theme: AppTheme = u.theme === 'light' ? 'light' : 'dark';
  const language: AppLanguage = u.language === 'en' ? 'en' : 'ru';
  const presenceMode: PresenceMode =
    u.presenceMode === 'online' || u.presenceMode === 'away' || u.presenceMode === 'offline'
      ? u.presenceMode
      : 'auto';
  return {
    ...u,
    theme,
    language,
    presenceMode,
    pinnedChatIds: Array.isArray(u.pinnedChatIds) ? u.pinnedChatIds : [],
    favoriteChatIds: Array.isArray(u.favoriteChatIds) ? u.favoriteChatIds : [],
    friendIds: Array.isArray(u.friendIds) ? u.friendIds : [],
    folders: Array.isArray(u.folders) ? u.folders : [],
  };
}

function normalizeChatRoom(c: ChatRoom): ChatRoom {
  const kind: 'dm' | 'group' | 'channel' =
    c.kind === 'dm' || c.kind === 'group' || c.kind === 'channel'
      ? c.kind
      : c.visibility === 'private'
      ? c.id.startsWith('grp_') || (Array.isArray(c.memberIds) && c.memberIds.length > 2)
        ? 'group'
        : 'dm'
      : 'channel';
  return {
    ...c,
    kind,
    memberIds: Array.isArray(c.memberIds) ? c.memberIds : [],
  };
}

function loadStore(): StoreData {
  ensureDataDir();
  const empty: StoreData = {
    users: {},
    friendRequests: [],
    posts: [],
    chats: {
      general: {
        id: 'general',
        title: 'Общий канал Vespera',
        visibility: 'public',
        kind: 'channel',
        memberIds: [],
        createdAt: Date.now(),
      },
      'golang-dev': {
        id: 'golang-dev',
        title: 'Go и сборка .exe',
        visibility: 'public',
        kind: 'channel',
        memberIds: [],
        createdAt: Date.now(),
      },
    },
    messages: {
      general: [],
      'golang-dev': [],
    },
  };

  if (!fs.existsSync(STORE_PATH)) {
    saveStore(empty);
    return empty;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const normalizedUsers: Record<string, UserRecord> = {};
    for (const [k, v] of Object.entries(parsed.users || {})) {
      normalizedUsers[k] = normalizeUser(v);
    }
    const mergedChats = { ...empty.chats, ...(parsed.chats || {}) };
    const normalizedChats: Record<string, ChatRoom> = {};
    for (const [k, v] of Object.entries(mergedChats)) {
      normalizedChats[k] = normalizeChatRoom(v);
    }
    return {
      users: normalizedUsers,
      friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : [],
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
      chats: normalizedChats,
      messages: { ...empty.messages, ...(parsed.messages || {}) },
    };
  } catch {
    return empty;
  }
}

function saveStore(store: StoreData) {
  ensureDataDir();
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signToken(uid: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid, exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || Date.now() / 1000 > parsed.exp) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function toFriendSummary(
  u: UserRecord,
  getPresence?: (uid: string) => { status: PresenceStatus; lastSeen: number }
): FriendSummary {
  const p = getPresence ? getPresence(u.uid) : { status: 'offline' as PresenceStatus, lastSeen: u.lastSeen || u.createdAt };
  return {
    uid: u.uid,
    handle: u.handle,
    displayName: u.displayName,
    bio: u.bio,
    avatarColor: u.avatarColor,
    avatarUrl: u.avatarUrl,
    status: p.status,
    lastSeen: p.lastSeen,
  };
}

function toPublicUser(
  u: UserRecord,
  getPresence?: (uid: string) => { status: PresenceStatus; lastSeen: number }
): PublicUser {
  const norm = normalizeUser(u);
  const p = getPresence ? getPresence(norm.uid) : { status: 'offline' as PresenceStatus, lastSeen: norm.lastSeen || norm.createdAt };
  return {
    uid: norm.uid,
    handle: norm.handle,
    displayName: norm.displayName,
    bio: norm.bio,
    glassStyle: norm.glassStyle,
    theme: norm.theme || 'dark',
    language: norm.language || 'ru',
    presenceMode: norm.presenceMode || 'auto',
    status: p.status,
    lastSeen: p.lastSeen,
    avatarColor: norm.avatarColor,
    avatarUrl: norm.avatarUrl,
    hasVideoBanner: norm.hasVideoBanner,
    pinnedChatIds: norm.pinnedChatIds,
    favoriteChatIds: norm.favoriteChatIds,
    friendIds: norm.friendIds,
    folders: norm.folders,
    createdAt: norm.createdAt,
  };
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

async function bootstrap() {
  const store = loadStore();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '128kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const wsClients = new Map<WebSocket, string>();
  const clientActivity = new Map<string, 'online' | 'away'>();

  function getUserPresence(uid: string): { status: PresenceStatus; lastSeen: number } {
    const user = store.users[uid];
    const lastSeen = user?.lastSeen || user?.createdAt || Date.now();
    if (!user) return { status: 'offline', lastSeen };
    const mode = normalizeUser(user).presenceMode || 'auto';
    let connected = false;
    for (const mappedUid of wsClients.values()) {
      if (mappedUid === uid) {
        connected = true;
        break;
      }
    }
    if (!connected) return { status: 'offline', lastSeen };
    if (mode === 'offline') return { status: 'offline', lastSeen };
    if (mode === 'away') return { status: 'away', lastSeen };
    if (mode === 'online') return { status: 'online', lastSeen };
    return { status: clientActivity.get(uid) || 'online', lastSeen };
  }

  function countVisibleOnline(): number {
    const seen = new Set<string>();
    for (const uid of wsClients.values()) {
      const st = getUserPresence(uid).status;
      if (st === 'online' || st === 'away') seen.add(uid);
    }
    return seen.size;
  }

  function broadcastPresenceSnapshot() {
    const statuses: Record<string, { status: PresenceStatus; lastSeen: number }> = {};
    for (const uid of Object.keys(store.users)) {
      statuses[uid] = getUserPresence(uid);
    }
    broadcast('presence:update', { online: countVisibleOnline(), statuses });
  }

  function broadcastUserPresence(uid: string) {
    const p = getUserPresence(uid);
    broadcast('presence:status', { uid, status: p.status, lastSeen: p.lastSeen });
    broadcast('presence:update', { online: countVisibleOnline() });
  }

  function broadcast(event: string, payload: unknown, targetUserIds?: string[]) {
    const frame = JSON.stringify({ event, payload });
    for (const [client, uid] of wsClients.entries()) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (targetUserIds && !targetUserIds.includes(uid)) continue;
      client.send(frame);
    }
  }

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const token = url.searchParams.get('token') || '';
    const uid = verifyToken(token);
    if (!uid || !store.users[uid]) {
      ws.close(1008, 'Unauthorized');
      return;
    }
    wsClients.set(ws, uid);
    clientActivity.set(uid, 'online');
    if (store.users[uid]) {
      store.users[uid].lastSeen = Date.now();
    }
    broadcastPresenceSnapshot();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { event?: string; payload?: { state?: string } };
        if (msg.event === 'presence:state') {
          const st = msg.payload?.state;
          if (st === 'online' || st === 'away') {
            clientActivity.set(uid, st);
            if (store.users[uid]) {
              store.users[uid].lastSeen = Date.now();
            }
            broadcastUserPresence(uid);
          }
        }
      } catch {
        // ignore invalid client frames
      }
    });

    ws.on('close', () => {
      wsClients.delete(ws);
      let stillConnected = false;
      for (const mappedUid of wsClients.values()) {
        if (mappedUid === uid) {
          stillConnected = true;
          break;
        }
      }
      if (!stillConnected) {
        clientActivity.delete(uid);
        if (store.users[uid]) {
          store.users[uid].lastSeen = Date.now();
          saveStore(store);
        }
      }
      broadcastUserPresence(uid);
    });
  });

  function requireAuth(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Требуется авторизация' });
      return;
    }
    const uid = verifyToken(header.slice(7));
    if (!uid || !store.users[uid]) {
      res.status(401).json({ error: 'Сессия недействительна' });
      return;
    }
    (req as express.Request & { currentUser: UserRecord }).currentUser = normalizeUser(
      store.users[uid]
    );
    next();
  }

  function enrichChatRoom(room: ChatRoom) {
    const norm = normalizeChatRoom(room);
    const msgs = store.messages[norm.id] || [];
    const last = msgs.length > 0 ? msgs[msgs.length - 1] : undefined;
    const memberProfiles =
      norm.kind === 'group' || norm.visibility === 'private'
        ? norm.memberIds
            .map((id) => store.users[id])
            .filter((u): u is UserRecord => Boolean(u))
            .map((u) => toFriendSummary(u, getUserPresence))
        : undefined;
    return {
      ...norm,
      memberProfiles,
      lastMessageText: last?.text,
      lastMessageAuthor: last?.senderName,
      lastMessageAt: last?.createdAt,
    };
  }

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', engine: 'node-express' });
  });

  app.post('/api/auth/register', (req, res) => {
    const body = req.body as {
      handle?: string;
      displayName?: string;
      password?: string;
      glassStyle?: string;
      theme?: string;
      language?: string;
    };
    const rawHandle = typeof body.handle === 'string' ? body.handle.trim().replace(/^@/, '') : '';
    if (!HANDLE_REGEX.test(rawHandle)) {
      res.status(400).json({ error: 'Логин должен содержать 3–24 латинских символа, цифр или _' });
      return;
    }
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Пароль должен содержать от 6 до 128 символов' });
      return;
    }
    const exists = Object.values(store.users).some(
      (u) => u.handle.toLowerCase() === rawHandle.toLowerCase()
    );
    if (exists) {
      res.status(409).json({ error: 'Этот логин уже занят' });
      return;
    }
    const glassStyle: GlassStyle =
      body.glassStyle === 'frosted' || body.glassStyle === 'clear' ? body.glassStyle : 'liquid';
    const theme: AppTheme = body.theme === 'light' ? 'light' : 'dark';
    const language: AppLanguage = body.language === 'en' ? 'en' : 'ru';
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim().length > 0
        ? body.displayName.trim().slice(0, 64)
        : rawHandle;
    const { salt, hash } = hashPassword(password);
    const uid = makeId('usr');
    const now = Date.now();
    const user: UserRecord = {
      uid,
      handle: rawHandle,
      displayName,
      bio: '',
      glassStyle,
      theme,
      language,
      presenceMode: 'auto',
      lastSeen: now,
      avatarColor: AVATAR_COLORS[Object.keys(store.users).length % AVATAR_COLORS.length],
      hasVideoBanner: false,
      pinnedChatIds: ['general'],
      favoriteChatIds: [],
      friendIds: [],
      folders: [],
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: now,
    };
    store.users[uid] = user;
    saveStore(store);

    res.status(201).json({
      token: signToken(uid),
      user: toPublicUser(user, getUserPresence),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const body = req.body as { handle?: string; password?: string };
    const handle = typeof body.handle === 'string' ? body.handle.trim().replace(/^@/, '') : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const found = Object.values(store.users).find(
      (u) => u.handle.toLowerCase() === handle.toLowerCase()
    );
    if (!found || !verifyPassword(password, found.passwordSalt, found.passwordHash)) {
      res.status(401).json({ error: 'Неверный логин или пароль' });
      return;
    }
    res.json({
      token: signToken(found.uid),
      user: toPublicUser(found, getUserPresence),
    });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    res.json({ user: toPublicUser(currentUser, getUserPresence) });
  });

  app.patch('/api/profile', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const body = req.body as {
      displayName?: string;
      bio?: string;
      glassStyle?: GlassStyle;
      theme?: AppTheme;
      language?: AppLanguage;
      presenceMode?: PresenceMode;
      avatarColor?: string;
      avatarUrl?: string;
      hasVideoBanner?: boolean;
    };
    const next = { ...currentUser };
    let presenceChanged = false;
    if (typeof body.displayName === 'string' && body.displayName.trim()) {
      next.displayName = body.displayName.trim().slice(0, 64);
    }
    if (typeof body.bio === 'string') {
      next.bio = body.bio.slice(0, 280);
    }
    if (body.glassStyle === 'liquid' || body.glassStyle === 'frosted' || body.glassStyle === 'clear') {
      next.glassStyle = body.glassStyle;
    }
    if (body.theme === 'dark' || body.theme === 'light') {
      next.theme = body.theme;
    }
    if (body.language === 'ru' || body.language === 'en') {
      next.language = body.language;
    }
    if (
      body.presenceMode === 'auto' ||
      body.presenceMode === 'online' ||
      body.presenceMode === 'away' ||
      body.presenceMode === 'offline'
    ) {
      next.presenceMode = body.presenceMode;
      presenceChanged = true;
    }
    if (typeof body.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.avatarColor)) {
      next.avatarColor = body.avatarColor;
    }
    if (typeof body.avatarUrl === 'string') {
      if (body.avatarUrl === '') {
        next.avatarUrl = undefined;
      } else if (
        body.avatarUrl.length <= 45000 &&
        AVATAR_DATA_URL_REGEX.test(body.avatarUrl)
      ) {
        next.avatarUrl = body.avatarUrl;
      } else {
        res.status(400).json({ error: 'Аватарка должна быть изображением до 40 КБ' });
        return;
      }
    }
    if (typeof body.hasVideoBanner === 'boolean') {
      next.hasVideoBanner = body.hasVideoBanner;
    }
    store.users[currentUser.uid] = next;
    saveStore(store);
    if (presenceChanged) {
      broadcastUserPresence(currentUser.uid);
    }
    res.json({ user: toPublicUser(next, getUserPresence) });
  });

  app.delete('/api/profile', requireAuth, (req, res) => {
    const currentUid = (req as express.Request & { currentUser: UserRecord }).currentUser.uid;
    delete store.users[currentUid];
    for (const [uid, u] of Object.entries(store.users)) {
      if (Array.isArray(u.friendIds) && u.friendIds.includes(currentUid)) {
        u.friendIds = u.friendIds.filter((id) => id !== currentUid);
        store.users[uid] = u;
      }
    }
    store.friendRequests = store.friendRequests.filter(
      (r) => r.fromUid !== currentUid && r.toUid !== currentUid
    );
    store.posts = store.posts.filter((p) => p.authorId !== currentUid);
    for (const [cid, chat] of Object.entries(store.chats)) {
      if (chat.visibility === 'private') {
        chat.memberIds = chat.memberIds.filter((id) => id !== currentUid);
        if (chat.memberIds.length === 0) {
          delete store.chats[cid];
          delete store.messages[cid];
        } else {
          store.chats[cid] = chat;
        }
      }
    }
    saveStore(store);
    res.json({ ok: true });
  });

  // Folders, Pins & Favorites management
  app.post('/api/folders', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const body = req.body as { name?: string };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 24) : '';
    if (!name) {
      res.status(400).json({ error: 'Укажите название папки (1–24 символа)' });
      return;
    }
    if (currentUser.folders.length >= 20) {
      res.status(400).json({ error: 'Максимум 20 пользовательских папок' });
      return;
    }
    const folder: ChatFolder = {
      id: makeId('fld'),
      name,
      chatIds: [],
      createdAt: Date.now(),
    };
    currentUser.folders = [...currentUser.folders, folder];
    store.users[currentUser.uid] = currentUser;
    saveStore(store);
    res.status(201).json({ user: toPublicUser(currentUser), folder });
  });

  app.patch('/api/folders/:folderId', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const folderId = String(req.params.folderId);
    const body = req.body as { name?: string; toggleChatId?: string };
    const idx = currentUser.folders.findIndex((f) => f.id === folderId);
    if (idx < 0) {
      res.status(404).json({ error: 'Папка не найдена' });
      return;
    }
    const folder = { ...currentUser.folders[idx], chatIds: [...currentUser.folders[idx].chatIds] };
    if (typeof body.name === 'string' && body.name.trim()) {
      folder.name = body.name.trim().slice(0, 24);
    }
    if (typeof body.toggleChatId === 'string' && body.toggleChatId) {
      const chatIdx = folder.chatIds.indexOf(body.toggleChatId);
      if (chatIdx >= 0) {
        folder.chatIds.splice(chatIdx, 1);
      } else if (folder.chatIds.length < 100) {
        folder.chatIds.push(body.toggleChatId);
      }
    }
    currentUser.folders[idx] = folder;
    store.users[currentUser.uid] = currentUser;
    saveStore(store);
    res.json({ user: toPublicUser(currentUser), folder });
  });

  app.delete('/api/folders/:folderId', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const folderId = String(req.params.folderId);
    currentUser.folders = currentUser.folders.filter((f) => f.id !== folderId);
    store.users[currentUser.uid] = currentUser;
    saveStore(store);
    res.json({ user: toPublicUser(currentUser) });
  });

  app.post('/api/chats/:chatId/pin', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const chatId = String(req.params.chatId);
    if (!store.chats[chatId]) {
      res.status(404).json({ error: 'Чат не найден' });
      return;
    }
    const pins = [...currentUser.pinnedChatIds];
    const idx = pins.indexOf(chatId);
    if (idx >= 0) pins.splice(idx, 1);
    else if (pins.length < 50) pins.unshift(chatId);
    currentUser.pinnedChatIds = pins;
    store.users[currentUser.uid] = currentUser;
    saveStore(store);
    res.json({ user: toPublicUser(currentUser) });
  });

  app.post('/api/chats/:chatId/favorite', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const chatId = String(req.params.chatId);
    if (!store.chats[chatId]) {
      res.status(404).json({ error: 'Чат не найден' });
      return;
    }
    const favs = [...currentUser.favoriteChatIds];
    const idx = favs.indexOf(chatId);
    if (idx >= 0) favs.splice(idx, 1);
    else if (favs.length < 50) favs.unshift(chatId);
    currentUser.favoriteChatIds = favs;
    store.users[currentUser.uid] = currentUser;
    saveStore(store);
    res.json({ user: toPublicUser(currentUser) });
  });

  app.get('/api/users/search', requireAuth, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().replace(/^@/, '').toLowerCase() : '';
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const matches = Object.values(store.users)
      .filter(
        (u) =>
          u.uid !== currentUser.uid &&
          (q === '' ||
            u.handle.toLowerCase().includes(q) ||
            u.displayName.toLowerCase().includes(q))
      )
      .slice(0, 24)
      .map((u) => toFriendSummary(u, getUserPresence));
    res.json({ users: matches });
  });

  // Friends & Friend Requests
  app.get('/api/friends', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const friends = currentUser.friendIds
      .map((id) => store.users[id])
      .filter((u): u is UserRecord => Boolean(u))
      .map((u) => toFriendSummary(u, getUserPresence));
    const incoming = store.friendRequests
      .filter((r) => r.toUid === currentUser.uid)
      .map((r) => ({
        ...r,
        fromAvatarUrl: store.users[r.fromUid]?.avatarUrl || r.fromAvatarUrl,
      }));
    const outgoing = store.friendRequests.filter((r) => r.fromUid === currentUser.uid);
    res.json({ friends, incoming, outgoing });
  });

  app.post('/api/friends/request', requireAuth, (req, res) => {
    const currentUser = normalizeUser(
      store.users[(req as express.Request & { currentUser: UserRecord }).currentUser.uid]
    );
    const body = req.body as { handle?: string; uid?: string };
    const cleanHandle =
      typeof body.handle === 'string' ? body.handle.trim().replace(/^@/, '').toLowerCase() : '';
    const targetUid = typeof body.uid === 'string' ? body.uid.trim() : '';

    const target = targetUid
      ? store.users[targetUid]
      : Object.values(store.users).find((u) => u.handle.toLowerCase() === cleanHandle);

    if (!target) {
      res.status(404).json({ error: 'Пользователь с таким логином не найден' });
      return;
    }
    if (target.uid === currentUser.uid) {
      res.status(400).json({ error: 'Нельзя добавить в друзья самого себя' });
      return;
    }
    if (currentUser.friendIds.includes(target.uid)) {
      res.status(409).json({ error: 'Этот пользователь уже у вас в друзьях' });
      return;
    }

    // If the target already sent us an incoming request, accept it automatically
    const mutualIdx = store.friendRequests.findIndex(
      (r) => r.fromUid === target.uid && r.toUid === currentUser.uid
    );
    if (mutualIdx >= 0) {
      store.friendRequests.splice(mutualIdx, 1);
      const targetRec = normalizeUser(target);
      if (!currentUser.friendIds.includes(targetRec.uid)) {
        currentUser.friendIds = [...currentUser.friendIds, targetRec.uid];
      }
      if (!targetRec.friendIds.includes(currentUser.uid)) {
        targetRec.friendIds = [...targetRec.friendIds, currentUser.uid];
      }
      store.users[currentUser.uid] = currentUser;
      store.users[targetRec.uid] = targetRec;
      saveStore(store);
      broadcast(
        'friend:accepted',
        { byUid: currentUser.uid, friendUid: targetRec.uid },
        [currentUser.uid, targetRec.uid]
      );
      res.json({
        autoAccepted: true,
        user: toPublicUser(currentUser),
        friend: toFriendSummary(targetRec),
      });
      return;
    }

    const existingOut = store.friendRequests.find(
      (r) => r.fromUid === currentUser.uid && r.toUid === target.uid
    );
    if (existingOut) {
      res.status(200).json({ request: existingOut });
      return;
    }

    const requestRecord: FriendRequestRecord = {
      id: makeId('frq'),
      fromUid: currentUser.uid,
      fromHandle: currentUser.handle,
      fromName: currentUser.displayName,
      fromColor: currentUser.avatarColor,
      fromAvatarUrl: currentUser.avatarUrl,
      toUid: target.uid,
      toHandle: target.handle,
      toName: target.displayName,
      createdAt: Date.now(),
    };
    store.friendRequests.unshift(requestRecord);
    saveStore(store);
    broadcast('friend:request', requestRecord, [target.uid, currentUser.uid]);
    res.status(201).json({ request: requestRecord });
  });

  app.post('/api/friends/respond', requireAuth, (req, res) => {
    const currentUid = (req as express.Request & { currentUser: UserRecord }).currentUser.uid;
    const body = req.body as { requestId?: string; action?: string };
    const requestId = typeof body.requestId === 'string' ? body.requestId : '';
    const action = body.action === 'accept' ? 'accept' : body.action === 'decline' ? 'decline' : '';
    if (!requestId || !action) {
      res.status(400).json({ error: 'Укажите заявку и действие' });
      return;
    }
    const idx = store.friendRequests.findIndex((r) => r.id === requestId);
    if (idx < 0) {
      res.status(404).json({ error: 'Заявка не найдена' });
      return;
    }
    const reqRecord = store.friendRequests[idx];
    if (reqRecord.toUid !== currentUid) {
      res.status(403).json({ error: 'Нет прав на обработку этой заявки' });
      return;
    }
    store.friendRequests.splice(idx, 1);

    const currentRec = normalizeUser(store.users[currentUid]);
    const fromRec = store.users[reqRecord.fromUid]
      ? normalizeUser(store.users[reqRecord.fromUid])
      : null;

    if (action === 'accept' && fromRec) {
      if (!currentRec.friendIds.includes(fromRec.uid)) {
        currentRec.friendIds = [...currentRec.friendIds, fromRec.uid];
      }
      if (!fromRec.friendIds.includes(currentRec.uid)) {
        fromRec.friendIds = [...fromRec.friendIds, currentRec.uid];
      }
      store.users[currentRec.uid] = currentRec;
      store.users[fromRec.uid] = fromRec;
      saveStore(store);
      broadcast(
        'friend:accepted',
        { requestId, byUid: currentRec.uid, friendUid: fromRec.uid },
        [currentRec.uid, fromRec.uid]
      );
    } else {
      saveStore(store);
      broadcast(
        'friend:declined',
        { requestId, byUid: currentRec.uid, fromUid: reqRecord.fromUid },
        [currentRec.uid, reqRecord.fromUid]
      );
    }
    res.json({ ok: true, user: toPublicUser(currentRec) });
  });

  app.delete('/api/friends/:friendUid', requireAuth, (req, res) => {
    const currentUid = (req as express.Request & { currentUser: UserRecord }).currentUser.uid;
    const friendUid = String(req.params.friendUid);
    const currentRec = normalizeUser(store.users[currentUid]);
    currentRec.friendIds = currentRec.friendIds.filter((id) => id !== friendUid);
    store.users[currentUid] = currentRec;

    if (store.users[friendUid]) {
      const friendRec = normalizeUser(store.users[friendUid]);
      friendRec.friendIds = friendRec.friendIds.filter((id) => id !== currentUid);
      store.users[friendUid] = friendRec;
    }
    saveStore(store);
    broadcast('friend:removed', { byUid: currentUid, friendUid }, [currentUid, friendUid]);
    res.json({ ok: true, user: toPublicUser(currentRec) });
  });

  app.get('/api/posts', requireAuth, (_req, res) => {
    const posts = store.posts.slice(0, 100).map((p) => {
      const author = store.users[p.authorId];
      return {
        ...p,
        authorAvatarColor: author?.avatarColor || p.authorAvatarColor,
        authorAvatarUrl: author?.avatarUrl || p.authorAvatarUrl,
      };
    });
    res.json({ posts });
  });

  app.post('/api/posts', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const body = req.body as { content?: string; topic?: string };
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!content || content.length > 2000) {
      res.status(400).json({ error: 'Текст поста должен быть от 1 до 2000 символов' });
      return;
    }
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 40) : '';
    const post: PostRecord = {
      id: makeId('post'),
      authorId: currentUser.uid,
      authorHandle: currentUser.handle,
      authorName: currentUser.displayName,
      authorAvatarColor: currentUser.avatarColor,
      authorAvatarUrl: currentUser.avatarUrl,
      content,
      topic,
      likedBy: [],
      createdAt: Date.now(),
    };
    store.posts.unshift(post);
    saveStore(store);
    broadcast('post:created', post);
    res.status(201).json({ post });
  });

  app.post('/api/posts/:id/like', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Пост не найден' });
      return;
    }
    const idx = post.likedBy.indexOf(currentUser.uid);
    if (idx >= 0) {
      post.likedBy.splice(idx, 1);
    } else {
      post.likedBy.push(currentUser.uid);
    }
    saveStore(store);
    broadcast('post:updated', post);
    res.json({ post });
  });

  app.delete('/api/posts/:id', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const idx = store.posts.findIndex((p) => p.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Пост не найден' });
      return;
    }
    if (store.posts[idx].authorId !== currentUser.uid) {
      res.status(403).json({ error: 'Можно удалить только свой пост' });
      return;
    }
    const [removed] = store.posts.splice(idx, 1);
    saveStore(store);
    broadcast('post:deleted', { id: removed.id });
    res.json({ ok: true });
  });

  app.get('/api/chats', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const rooms = Object.values(store.chats)
      .filter((c) => c.visibility === 'public' || c.memberIds.includes(currentUser.uid))
      .map(enrichChatRoom);
    res.json({ chats: rooms });
  });

  app.post('/api/chats', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const body = req.body as {
      kind?: 'dm' | 'group' | 'channel';
      peerHandle?: string;
      peerUid?: string;
      title?: string;
      memberUids?: string[];
      memberHandles?: string[];
    };

    if (body.kind === 'group') {
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
      if (!title) {
        res.status(400).json({ error: 'Укажите название группы' });
        return;
      }
      const memberSet = new Set<string>([currentUser.uid]);
      if (Array.isArray(body.memberUids)) {
        for (const id of body.memberUids.slice(0, 80)) {
          if (typeof id === 'string' && store.users[id]) {
            memberSet.add(id);
          }
        }
      }
      if (Array.isArray(body.memberHandles)) {
        for (const rawH of body.memberHandles.slice(0, 80)) {
          if (typeof rawH !== 'string') continue;
          const clean = rawH.trim().replace(/^@/, '').toLowerCase();
          if (!clean) continue;
          const matched = Object.values(store.users).find(
            (u) => u.handle.toLowerCase() === clean
          );
          if (matched) memberSet.add(matched.uid);
        }
      }
      if (memberSet.size < 2) {
        res.status(400).json({ error: 'Выберите хотя бы одного участника или укажите его @логин' });
        return;
      }
      const room: ChatRoom = {
        id: makeId('grp'),
        title,
        visibility: 'private',
        kind: 'group',
        creatorId: currentUser.uid,
        memberIds: Array.from(memberSet),
        createdAt: Date.now(),
      };
      store.chats[room.id] = room;
      store.messages[room.id] = [];
      saveStore(store);
      const enriched = enrichChatRoom(room);
      broadcast('chat:created', enriched, room.memberIds);
      res.status(201).json({ chat: enriched });
      return;
    }

    const peerHandle =
      typeof body.peerHandle === 'string' ? body.peerHandle.trim().replace(/^@/, '') : '';
    const peerUid = typeof body.peerUid === 'string' ? body.peerUid.trim() : '';

    if (peerHandle || peerUid) {
      const peer = peerUid
        ? store.users[peerUid]
        : Object.values(store.users).find(
            (u) => u.handle.toLowerCase() === peerHandle.toLowerCase()
          );
      if (!peer) {
        res.status(404).json({ error: 'Пользователь с таким логином не найден' });
        return;
      }
      if (peer.uid === currentUser.uid) {
        res.status(400).json({ error: 'Нельзя создать личный чат с самим собой' });
        return;
      }
      const existing = Object.values(store.chats).find((c) => {
        const norm = normalizeChatRoom(c);
        return (
          norm.kind === 'dm' &&
          norm.memberIds.length === 2 &&
          norm.memberIds.includes(currentUser.uid) &&
          norm.memberIds.includes(peer.uid)
        );
      });
      if (existing) {
        res.json({ chat: enrichChatRoom(existing) });
        return;
      }
      const room: ChatRoom = {
        id: makeId('dm'),
        title: `${peer.displayName} · @${peer.handle}`,
        visibility: 'private',
        kind: 'dm',
        creatorId: currentUser.uid,
        memberIds: [currentUser.uid, peer.uid],
        createdAt: Date.now(),
      };
      store.chats[room.id] = room;
      store.messages[room.id] = [];
      saveStore(store);
      const enriched = enrichChatRoom(room);
      broadcast('chat:created', enriched, [currentUser.uid, peer.uid]);
      res.status(201).json({ chat: enriched });
      return;
    }

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
    if (!title) {
      res.status(400).json({ error: 'Укажите название канала или @логин собеседника' });
      return;
    }
    const room: ChatRoom = {
      id: makeId('room'),
      title,
      visibility: 'public',
      kind: 'channel',
      creatorId: currentUser.uid,
      memberIds: [currentUser.uid],
      createdAt: Date.now(),
    };
    store.chats[room.id] = room;
    store.messages[room.id] = [];
    saveStore(store);
    const enriched = enrichChatRoom(room);
    broadcast('chat:created', enriched);
    res.status(201).json({ chat: enriched });
  });

  app.post('/api/chats/:chatId/members', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const chatId = String(req.params.chatId);
    const existingRoom = store.chats[chatId];
    if (!existingRoom) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    const room = normalizeChatRoom(existingRoom);
    if (room.kind !== 'group') {
      res.status(400).json({ error: 'Добавлять участников можно только в групповые чаты' });
      return;
    }
    if (!room.memberIds.includes(currentUser.uid)) {
      res.status(403).json({ error: 'Только участники группы могут приглашать людей' });
      return;
    }
    const body = req.body as { uid?: string; handle?: string };
    const cleanHandle =
      typeof body.handle === 'string' ? body.handle.trim().replace(/^@/, '').toLowerCase() : '';
    const targetUid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const targetUser = targetUid
      ? store.users[targetUid]
      : Object.values(store.users).find((u) => u.handle.toLowerCase() === cleanHandle);
    if (!targetUser) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    if (!room.memberIds.includes(targetUser.uid)) {
      if (room.memberIds.length >= 100) {
        res.status(400).json({ error: 'Достигнут лимит участников группы (100)' });
        return;
      }
      room.memberIds = [...room.memberIds, targetUser.uid];
      store.chats[chatId] = room;
      saveStore(store);
    }
    const enriched = enrichChatRoom(room);
    broadcast('chat:updated', enriched, room.memberIds);
    res.json({ chat: enriched });
  });

  app.get('/api/chats/:chatId/messages', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const chatId = String(req.params.chatId);
    const room = store.chats[chatId];
    if (!room) {
      res.status(404).json({ error: 'Чат не найден' });
      return;
    }
    if (room.visibility === 'private' && !room.memberIds.includes(currentUser.uid)) {
      res.status(403).json({ error: 'Нет доступа к приватному чату' });
      return;
    }
    const msgs = (store.messages[chatId] || []).slice(-150).map((m) => {
      const sender = store.users[m.senderId];
      return {
        ...m,
        senderAvatarColor: sender?.avatarColor || m.senderAvatarColor,
        senderAvatarUrl: sender?.avatarUrl || m.senderAvatarUrl,
      };
    });
    res.json({ messages: msgs });
  });

  app.post('/api/chats/:chatId/messages', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const chatId = String(req.params.chatId);
    const room = store.chats[chatId];
    if (!room) {
      res.status(404).json({ error: 'Чат не найден' });
      return;
    }
    if (room.visibility === 'private' && !room.memberIds.includes(currentUser.uid)) {
      res.status(403).json({ error: 'Нет доступа к приватному чату' });
      return;
    }
    const body = req.body as {
      text?: string;
      encrypted?: boolean;
      replyToId?: string;
    };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text || text.length > 2000) {
      res.status(400).json({ error: 'Сообщение должно быть от 1 до 2000 символов' });
      return;
    }

    let replyToId: string | undefined;
    let replyToAuthor: string | undefined;
    let replyToText: string | undefined;
    if (typeof body.replyToId === 'string' && body.replyToId) {
      const target = (store.messages[chatId] || []).find((m) => m.id === body.replyToId);
      if (target) {
        replyToId = target.id;
        replyToAuthor = target.senderName;
        replyToText = target.text.slice(0, 140);
      }
    }

    const msg: ChatMessage = {
      id: makeId('msg'),
      chatId,
      senderId: currentUser.uid,
      senderHandle: currentUser.handle,
      senderName: currentUser.displayName,
      senderAvatarColor: currentUser.avatarColor,
      senderAvatarUrl: currentUser.avatarUrl,
      text,
      encrypted: Boolean(body.encrypted),
      replyToId,
      replyToAuthor,
      replyToText,
      reactions: {},
      createdAt: Date.now(),
    };
    if (!store.messages[chatId]) store.messages[chatId] = [];
    store.messages[chatId].push(msg);
    saveStore(store);
    broadcast(
      'message:created',
      msg,
      room.visibility === 'private' ? room.memberIds : undefined
    );
    res.status(201).json({ message: msg });
  });

  app.post('/api/chats/:chatId/messages/:msgId/react', requireAuth, (req, res) => {
    const currentUser = (req as express.Request & { currentUser: UserRecord }).currentUser;
    const chatId = String(req.params.chatId);
    const msgId = String(req.params.msgId);
    const room = store.chats[chatId];
    if (!room) {
      res.status(404).json({ error: 'Чат не найден' });
      return;
    }
    if (room.visibility === 'private' && !room.memberIds.includes(currentUser.uid)) {
      res.status(403).json({ error: 'Нет доступа к приватному чату' });
      return;
    }
    const body = req.body as { emoji?: string };
    const emoji = typeof body.emoji === 'string' ? body.emoji : '';
    if (!ALLOWED_EMOJIS.includes(emoji)) {
      res.status(400).json({ error: 'Неподдерживаемая реакция' });
      return;
    }
    const list = store.messages[chatId] || [];
    const target = list.find((m) => m.id === msgId);
    if (!target) {
      res.status(404).json({ error: 'Сообщение не найдено' });
      return;
    }
    const reactions = { ...(target.reactions || {}) };
    const current = [...(reactions[emoji] || [])];
    const idx = current.indexOf(currentUser.uid);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(currentUser.uid);
    }
    if (current.length === 0) {
      delete reactions[emoji];
    } else {
      reactions[emoji] = current;
    }
    target.reactions = reactions;
    saveStore(store);
    broadcast(
      'message:updated',
      target,
      room.visibility === 'private' ? room.memberIds : undefined
    );
    res.json({ message: target });
  });

  const GO_KIT_FILES = [
    'main.go',
    'go.mod',
    'Dockerfile',
    'koyeb.yaml',
    'build-exe.bat',
    'build-exe.sh',
  ] as const;

  app.get('/api/go-kit', (_req, res) => {
    const goDir = path.resolve(process.cwd(), 'go-server');
    const files: Record<string, string> = {};
    for (const file of GO_KIT_FILES) {
      const target = path.resolve(goDir, file);
      if (target.startsWith(goDir + path.sep) && fs.existsSync(target)) {
        files[file] = fs.readFileSync(target, 'utf8');
      }
    }
    res.json({ files });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Vespera server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Vespera server:', err);
  process.exit(1);
});
