package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/bcrypt"
)

//go:embed all:dist
var embeddedDist embed.FS

var handleRegex = regexp.MustCompile(`^[a-zA-Z0-9_]{3,24}$`)

type GlassStyle string

const (
	GlassLiquid  GlassStyle = "liquid"
	GlassFrosted GlassStyle = "frosted"
	GlassClear   GlassStyle = "clear"
)

type ChatFolder struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	ChatIDs   []string `json:"chatIds"`
	CreatedAt int64    `json:"createdAt"`
}

type FriendSummary struct {
	UID         string `json:"uid"`
	Handle      string `json:"handle"`
	DisplayName string `json:"displayName"`
	Bio         string `json:"bio"`
	AvatarColor string `json:"avatarColor"`
	AvatarURL   string `json:"avatarUrl,omitempty"`
	Status      string `json:"status,omitempty"`
	LastSeen    int64  `json:"lastSeen,omitempty"`
}

type FriendRequest struct {
	ID            string `json:"id"`
	FromUID       string `json:"fromUid"`
	FromHandle    string `json:"fromHandle"`
	FromName      string `json:"fromName"`
	FromColor     string `json:"fromColor"`
	FromAvatarURL string `json:"fromAvatarUrl,omitempty"`
	ToUID         string `json:"toUid"`
	ToHandle      string `json:"toHandle"`
	ToName        string `json:"toName"`
	CreatedAt     int64  `json:"createdAt"`
}

type UserRecord struct {
	UID             string       `json:"uid"`
	Handle          string       `json:"handle"`
	DisplayName     string       `json:"displayName"`
	Bio             string       `json:"bio"`
	GlassStyle      GlassStyle   `json:"glassStyle"`
	Theme           string       `json:"theme,omitempty"`
	Language        string       `json:"language,omitempty"`
	PresenceMode    string       `json:"presenceMode,omitempty"`
	LastSeen        int64        `json:"lastSeen,omitempty"`
	AvatarColor     string       `json:"avatarColor"`
	AvatarURL       string       `json:"avatarUrl,omitempty"`
	HasVideoBanner  bool         `json:"hasVideoBanner"`
	PinnedChatIDs   []string     `json:"pinnedChatIds"`
	FavoriteChatIDs []string     `json:"favoriteChatIds"`
	FriendIDs       []string     `json:"friendIds"`
	Folders         []ChatFolder `json:"folders"`
	PasswordHash    string       `json:"passwordHash"`
	CreatedAt       int64        `json:"createdAt"`
}

type PublicUser struct {
	UID             string       `json:"uid"`
	Handle          string       `json:"handle"`
	DisplayName     string       `json:"displayName"`
	Bio             string       `json:"bio"`
	GlassStyle      GlassStyle   `json:"glassStyle"`
	Theme           string       `json:"theme"`
	Language        string       `json:"language"`
	PresenceMode    string       `json:"presenceMode"`
	Status          string       `json:"status,omitempty"`
	LastSeen        int64        `json:"lastSeen,omitempty"`
	AvatarColor     string       `json:"avatarColor"`
	AvatarURL       string       `json:"avatarUrl,omitempty"`
	HasVideoBanner  bool         `json:"hasVideoBanner"`
	PinnedChatIDs   []string     `json:"pinnedChatIds"`
	FavoriteChatIDs []string     `json:"favoriteChatIds"`
	FriendIDs       []string     `json:"friendIds"`
	Folders         []ChatFolder `json:"folders"`
	CreatedAt       int64        `json:"createdAt"`
}

type Post struct {
	ID                string   `json:"id"`
	AuthorID          string   `json:"authorId"`
	AuthorHandle      string   `json:"authorHandle"`
	AuthorName        string   `json:"authorName"`
	AuthorAvatarColor string   `json:"authorAvatarColor,omitempty"`
	AuthorAvatarURL   string   `json:"authorAvatarUrl,omitempty"`
	Content           string   `json:"content"`
	Topic             string   `json:"topic"`
	LikedBy           []string `json:"likedBy"`
	CreatedAt         int64    `json:"createdAt"`
}

type ChatRoom struct {
	ID                string          `json:"id"`
	Title             string          `json:"title"`
	Visibility        string          `json:"visibility"`
	Kind              string          `json:"kind"`
	CreatorID         string          `json:"creatorId,omitempty"`
	MemberIDs         []string        `json:"memberIds"`
	MemberProfiles    []FriendSummary `json:"memberProfiles,omitempty"`
	LastMessageText   string          `json:"lastMessageText,omitempty"`
	LastMessageAuthor string          `json:"lastMessageAuthor,omitempty"`
	LastMessageAt     int64           `json:"lastMessageAt,omitempty"`
	CreatedAt         int64           `json:"createdAt"`
}

type ChatMessage struct {
	ID                string              `json:"id"`
	ChatID            string              `json:"chatId"`
	SenderID          string              `json:"senderId"`
	SenderHandle      string              `json:"senderHandle"`
	SenderName        string              `json:"senderName"`
	SenderAvatarColor string              `json:"senderAvatarColor,omitempty"`
	SenderAvatarURL   string              `json:"senderAvatarUrl,omitempty"`
	Text              string              `json:"text"`
	Encrypted         bool                `json:"encrypted"`
	ReplyToID         string              `json:"replyToId,omitempty"`
	ReplyToAuthor     string              `json:"replyToAuthor,omitempty"`
	ReplyToText   string              `json:"replyToText,omitempty"`
	Reactions     map[string][]string `json:"reactions,omitempty"`
	CreatedAt     int64               `json:"createdAt"`
}

type StoreData struct {
	Users          map[string]UserRecord    `json:"users"`
	FriendRequests []FriendRequest          `json:"friendRequests"`
	Posts          []Post                   `json:"posts"`
	Chats          map[string]ChatRoom      `json:"chats"`
	Messages       map[string][]ChatMessage `json:"messages"`
}

type Server struct {
	mu             sync.RWMutex
	storePath      string
	data           StoreData
	hmacSecret     []byte
	clients        map[*websocket.Conn]string
	clientActivity map[string]string
	clientsMu      sync.Mutex
	upgrader       websocket.Upgrader
}

func newID(prefix string) string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return prefix + "_" + hex.EncodeToString(b)
}

func NewServer(dataDir string) *Server {
	_ = os.MkdirAll(dataDir, 0o700)
	secret := os.Getenv("VESPERA_SESSION_SECRET")
	var secretBytes []byte
	if secret != "" {
		secretBytes = []byte(secret)
	} else {
		secretBytes = make([]byte, 32)
		_, _ = rand.Read(secretBytes)
	}

	s := &Server{
		storePath:      filepath.Join(dataDir, "vespera-data.json"),
		hmacSecret:     secretBytes,
		clients:        make(map[*websocket.Conn]string),
		clientActivity: make(map[string]string),
		upgrader: websocket.Upgrader{
			CheckOrigin: func(r *http.Request) bool {
				origin := r.Header.Get("Origin")
				if origin == "" {
					return true
				}
				return strings.Contains(origin, r.Host)
			},
		},
		data: StoreData{
			Users:          make(map[string]UserRecord),
			FriendRequests: []FriendRequest{},
			Posts:          []Post{},
			Chats:          make(map[string]ChatRoom),
			Messages:       make(map[string][]ChatMessage),
		},
	}
	s.load()
	s.ensureDefaultRooms()
	return s
}

func normalizeRoomKind(c ChatRoom) ChatRoom {
	if c.Kind == "" {
		if c.Visibility == "private" {
			if strings.HasPrefix(c.ID, "grp_") || len(c.MemberIDs) > 2 {
				c.Kind = "group"
			} else {
				c.Kind = "dm"
			}
		} else {
			c.Kind = "channel"
		}
	}
	if c.MemberIDs == nil {
		c.MemberIDs = []string{}
	}
	return c
}

func (s *Server) ensureDefaultRooms() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.data.Chats["general"]; !ok {
		s.data.Chats["general"] = ChatRoom{
			ID:         "general",
			Title:      "Общий канал Vespera",
			Visibility: "public",
			Kind:       "channel",
			MemberIDs:  []string{},
			CreatedAt:  time.Now().UnixMilli(),
		}
	}
	if _, ok := s.data.Chats["golang-dev"]; !ok {
		s.data.Chats["golang-dev"] = ChatRoom{
			ID:         "golang-dev",
			Title:      "Go и сборка .exe",
			Visibility: "public",
			Kind:       "channel",
			MemberIDs:  []string{},
			CreatedAt:  time.Now().UnixMilli(),
		}
	}
	s.saveLocked()
}

func (s *Server) load() {
	raw, err := os.ReadFile(s.storePath)
	if err != nil {
		return
	}
	var parsed StoreData
	if err := json.Unmarshal(raw, &parsed); err == nil {
		if parsed.Users == nil {
			parsed.Users = make(map[string]UserRecord)
		}
		if parsed.FriendRequests == nil {
			parsed.FriendRequests = []FriendRequest{}
		}
		if parsed.Chats == nil {
			parsed.Chats = make(map[string]ChatRoom)
		}
		for k, v := range parsed.Chats {
			parsed.Chats[k] = normalizeRoomKind(v)
		}
		if parsed.Messages == nil {
			parsed.Messages = make(map[string][]ChatMessage)
		}
		s.data = parsed
	}
}

func (s *Server) saveLocked() {
	raw, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return
	}
	tmp := s.storePath + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err == nil {
		_ = os.Rename(tmp, s.storePath)
	}
}

func (s *Server) signToken(uid string) string {
	exp := time.Now().Add(7 * 24 * time.Hour).Unix()
	payload, _ := json.Marshal(map[string]any{"uid": uid, "exp": exp})
	enc := base64.RawURLEncoding.EncodeToString(payload)
	mac := hmac.New(sha256.New, s.hmacSecret)
	mac.Write([]byte(enc))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return enc + "." + sig
}

func (s *Server) verifyToken(token string) (string, bool) {
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return "", false
	}
	mac := hmac.New(sha256.New, s.hmacSecret)
	mac.Write([]byte(parts[0]))
	expectedSig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(parts[1]), []byte(expectedSig)) {
		return "", false
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", false
	}
	var claims struct {
		UID string `json:"uid"`
		Exp int64  `json:"exp"`
	}
	if err := json.Unmarshal(raw, &claims); err != nil {
		return "", false
	}
	if time.Now().Unix() > claims.Exp || claims.UID == "" {
		return "", false
	}
	return claims.UID, true
}

func (s *Server) authUser(r *http.Request) (UserRecord, bool) {
	authHeader := r.Header.Get("Authorization")
	if !strings.HasPrefix(authHeader, "Bearer ") {
		return UserRecord{}, false
	}
	uid, ok := s.verifyToken(strings.TrimPrefix(authHeader, "Bearer "))
	if !ok {
		return UserRecord{}, false
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	u, exists := s.data.Users[uid]
	return u, exists
}

func normalizeTheme(t string) string {
	if t == "light" {
		return "light"
	}
	return "dark"
}

func normalizeLanguage(l string) string {
	if l == "en" {
		return "en"
	}
	return "ru"
}

func normalizePresenceMode(m string) string {
	if m == "online" || m == "away" || m == "offline" {
		return m
	}
	return "auto"
}

func (s *Server) getUserPresence(uid string) (string, int64) {
	s.mu.RLock()
	u, exists := s.data.Users[uid]
	s.mu.RUnlock()
	if !exists {
		return "offline", time.Now().UnixMilli()
	}
	lastSeen := u.LastSeen
	if lastSeen == 0 {
		lastSeen = u.CreatedAt
	}
	mode := normalizePresenceMode(u.PresenceMode)
	s.clientsMu.Lock()
	connected := false
	for _, muid := range s.clients {
		if muid == uid {
			connected = true
			break
		}
	}
	act := s.clientActivity[uid]
	s.clientsMu.Unlock()
	if !connected {
		return "offline", lastSeen
	}
	if mode == "offline" || mode == "away" || mode == "online" {
		return mode, lastSeen
	}
	if act == "away" {
		return "away", lastSeen
	}
	return "online", lastSeen
}

func (s *Server) countVisibleOnline() int {
	s.clientsMu.Lock()
	uids := make(map[string]bool)
	for _, uid := range s.clients {
		uids[uid] = true
	}
	s.clientsMu.Unlock()
	count := 0
	for uid := range uids {
		st, _ := s.getUserPresence(uid)
		if st == "online" || st == "away" {
			count++
		}
	}
	return count
}

func (s *Server) broadcastUserPresence(uid string) {
	st, lastSeen := s.getUserPresence(uid)
	s.broadcast("presence:status", map[string]any{"uid": uid, "status": st, "lastSeen": lastSeen})
	s.broadcast("presence:update", map[string]int{"online": s.countVisibleOnline()})
}

func (s *Server) broadcastPresenceSnapshot() {
	s.mu.RLock()
	allUIDs := make([]string, 0, len(s.data.Users))
	for uid := range s.data.Users {
		allUIDs = append(allUIDs, uid)
	}
	s.mu.RUnlock()
	statuses := make(map[string]map[string]any, len(allUIDs))
	for _, uid := range allUIDs {
		st, lastSeen := s.getUserPresence(uid)
		statuses[uid] = map[string]any{"status": st, "lastSeen": lastSeen}
	}
	s.broadcast("presence:update", map[string]any{"online": s.countVisibleOnline(), "statuses": statuses})
}

func toFriendSummary(u UserRecord) FriendSummary {
	return FriendSummary{
		UID:         u.UID,
		Handle:      u.Handle,
		DisplayName: u.DisplayName,
		Bio:         u.Bio,
		AvatarColor: u.AvatarColor,
		AvatarURL:   u.AvatarURL,
		Status:      "offline",
		LastSeen:    u.LastSeen,
	}
}

func (s *Server) toFriendSummaryWithPresence(u UserRecord) FriendSummary {
	st, ls := s.getUserPresence(u.UID)
	return FriendSummary{
		UID:         u.UID,
		Handle:      u.Handle,
		DisplayName: u.DisplayName,
		Bio:         u.Bio,
		AvatarColor: u.AvatarColor,
		AvatarURL:   u.AvatarURL,
		Status:      st,
		LastSeen:    ls,
	}
}

func toPublicUser(u UserRecord) PublicUser {
	pins := u.PinnedChatIDs
	if pins == nil {
		pins = []string{}
	}
	favs := u.FavoriteChatIDs
	if favs == nil {
		favs = []string{}
	}
	friends := u.FriendIDs
	if friends == nil {
		friends = []string{}
	}
	flds := u.Folders
	if flds == nil {
		flds = []ChatFolder{}
	}
	return PublicUser{
		UID:             u.UID,
		Handle:          u.Handle,
		DisplayName:     u.DisplayName,
		Bio:             u.Bio,
		GlassStyle:      u.GlassStyle,
		Theme:           normalizeTheme(u.Theme),
		Language:        normalizeLanguage(u.Language),
		PresenceMode:    normalizePresenceMode(u.PresenceMode),
		Status:          "offline",
		LastSeen:        u.LastSeen,
		AvatarColor:     u.AvatarColor,
		AvatarURL:       u.AvatarURL,
		HasVideoBanner:  u.HasVideoBanner,
		PinnedChatIDs:   pins,
		FavoriteChatIDs: favs,
		FriendIDs:       friends,
		Folders:         flds,
		CreatedAt:       u.CreatedAt,
	}
}

func (s *Server) enrichChatRoomLocked(c ChatRoom) ChatRoom {
	c = normalizeRoomKind(c)
	msgs := s.data.Messages[c.ID]
	if len(msgs) > 0 {
		last := msgs[len(msgs)-1]
		c.LastMessageText = last.Text
		c.LastMessageAuthor = last.SenderName
		c.LastMessageAt = last.CreatedAt
	}
	if c.Kind == "group" || c.Visibility == "private" {
		profiles := make([]FriendSummary, 0, len(c.MemberIDs))
		for _, mid := range c.MemberIDs {
			if member, ok := s.data.Users[mid]; ok {
				profiles = append(profiles, toFriendSummary(member))
			}
		}
		c.MemberProfiles = profiles
	}
	return c
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func (s *Server) broadcast(event string, payload any) {
	s.broadcastTo(event, payload, nil)
}

func (s *Server) broadcastTo(event string, payload any, targetUIDs []string) {
	msg, err := json.Marshal(map[string]any{"event": event, "payload": payload})
	if err != nil {
		return
	}
	var allowed map[string]bool
	if len(targetUIDs) > 0 {
		allowed = make(map[string]bool, len(targetUIDs))
		for _, id := range targetUIDs {
			allowed[id] = true
		}
	}
	s.clientsMu.Lock()
	defer s.clientsMu.Unlock()
	for conn, uid := range s.clients {
		if allowed != nil && !allowed[uid] {
			continue
		}
		if err := conn.WriteMessage(websocket.TextMessage, msg); err != nil {
			_ = conn.Close()
			delete(s.clients, conn)
		}
	}
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
		return
	}
	var body struct {
		Handle      string     `json:"handle"`
		DisplayName string     `json:"displayName"`
		Password    string     `json:"password"`
		GlassStyle  GlassStyle `json:"glassStyle"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
		return
	}
	handle := strings.TrimPrefix(strings.TrimSpace(body.Handle), "@")
	if !handleRegex.MatchString(handle) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Логин должен содержать 3-24 латинских символа, цифр или _"})
		return
	}
	if len(body.Password) < 6 || len(body.Password) > 128 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Пароль должен быть от 6 до 128 символов"})
		return
	}
	displayName := strings.TrimSpace(body.DisplayName)
	if displayName == "" {
		displayName = handle
	}
	if body.GlassStyle != GlassLiquid && body.GlassStyle != GlassFrosted && body.GlassStyle != GlassClear {
		body.GlassStyle = GlassLiquid
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(body.Password), 12)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Ошибка шифрования"})
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.data.Users {
		if strings.EqualFold(existing.Handle, handle) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "Этот логин уже занят"})
			return
		}
	}

	uid := newID("usr")
	user := UserRecord{
		UID:             uid,
		Handle:          handle,
		DisplayName:     displayName,
		Bio:             "",
		GlassStyle:      body.GlassStyle,
		AvatarColor:     "#22D3EE",
		PinnedChatIDs:   []string{"general"},
		FavoriteChatIDs: []string{},
		FriendIDs:       []string{},
		Folders:         []ChatFolder{},
		PasswordHash:    string(hash),
		CreatedAt:       time.Now().UnixMilli(),
	}
	s.data.Users[uid] = user
	s.saveLocked()

	writeJSON(w, http.StatusCreated, map[string]any{
		"token": s.signToken(uid),
		"user":  toPublicUser(user),
	})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
		return
	}
	var body struct {
		Handle   string `json:"handle"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
		return
	}
	handle := strings.TrimPrefix(strings.TrimSpace(body.Handle), "@")
	s.mu.RLock()
	var found *UserRecord
	for _, u := range s.data.Users {
		if strings.EqualFold(u.Handle, handle) {
			cp := u
			found = &cp
			break
		}
	}
	s.mu.RUnlock()

	if found == nil || bcrypt.CompareHashAndPassword([]byte(found.PasswordHash), []byte(body.Password)) != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Неверный логин или пароль"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"token": s.signToken(found.UID),
		"user":  toPublicUser(*found),
	})
}

func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("token")
	uid, ok := s.verifyToken(token)
	if !ok {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	conn, err := s.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	s.clientsMu.Lock()
	s.clients[conn] = uid
	s.clientActivity[uid] = "online"
	s.clientsMu.Unlock()
	s.mu.Lock()
	if rec, exists := s.data.Users[uid]; exists {
		rec.LastSeen = time.Now().UnixMilli()
		s.data.Users[uid] = rec
	}
	s.mu.Unlock()
	s.broadcastPresenceSnapshot()

	defer func() {
		s.clientsMu.Lock()
		delete(s.clients, conn)
		still := false
		for _, muid := range s.clients {
			if muid == uid {
				still = true
				break
			}
		}
		if !still {
			delete(s.clientActivity, uid)
		}
		s.clientsMu.Unlock()
		if !still {
			s.mu.Lock()
			if rec, exists := s.data.Users[uid]; exists {
				rec.LastSeen = time.Now().UnixMilli()
				s.data.Users[uid] = rec
				s.saveLocked()
			}
			s.mu.Unlock()
		}
		_ = conn.Close()
		s.broadcastUserPresence(uid)
	}()

	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			break
		}
		var frame struct {
			Event   string `json:"event"`
			Payload struct {
				State string `json:"state"`
			} `json:"payload"`
		}
		if json.Unmarshal(data, &frame) == nil && frame.Event == "presence:state" {
			if frame.Payload.State == "online" || frame.Payload.State == "away" {
				s.clientsMu.Lock()
				s.clientActivity[uid] = frame.Payload.State
				s.clientsMu.Unlock()
				s.mu.Lock()
				if rec, exists := s.data.Users[uid]; exists {
					rec.LastSeen = time.Now().UnixMilli()
					s.data.Users[uid] = rec
				}
				s.mu.Unlock()
				s.broadcastUserPresence(uid)
			}
		}
	}
}

func toggleString(list []string, target string) []string {
	for i, item := range list {
		if item == target {
			return append(list[:i], list[i+1:]...)
		}
	}
	return append([]string{target}, list...)
}

func containsString(list []string, target string) bool {
	for _, item := range list {
		if item == target {
			return true
		}
	}
	return false
}

func appendUniqueString(list []string, target string) []string {
	if containsString(list, target) {
		return list
	}
	return append(list, target)
}

func removeString(list []string, target string) []string {
	out := make([]string, 0, len(list))
	for _, item := range list {
		if item != target {
			out = append(out, item)
		}
	}
	return out
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}
	dataDir := os.Getenv("VESPERA_DATA_DIR")
	if dataDir == "" {
		dataDir = "./vespera-data"
	}

	srv := NewServer(dataDir)
	mux := http.NewServeMux()

	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "engine": "golang"})
	})
	mux.HandleFunc("/api/auth/register", srv.handleRegister)
	mux.HandleFunc("/api/auth/login", srv.handleLogin)
	mux.HandleFunc("/api/auth/me", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"user": toPublicUser(u)})
	})
	mux.HandleFunc("/api/profile", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		if r.Method == http.MethodDelete {
			srv.mu.Lock()
			delete(srv.data.Users, u.UID)
			for uid, cand := range srv.data.Users {
				cand.FriendIDs = removeString(cand.FriendIDs, u.UID)
				srv.data.Users[uid] = cand
			}
			nextReqs := make([]FriendRequest, 0, len(srv.data.FriendRequests))
			for _, fr := range srv.data.FriendRequests {
				if fr.FromUID != u.UID && fr.ToUID != u.UID {
					nextReqs = append(nextReqs, fr)
				}
			}
			srv.data.FriendRequests = nextReqs
			nextPosts := make([]Post, 0, len(srv.data.Posts))
			for _, p := range srv.data.Posts {
				if p.AuthorID != u.UID {
					nextPosts = append(nextPosts, p)
				}
			}
			srv.data.Posts = nextPosts
			for cid, ch := range srv.data.Chats {
				if ch.Visibility == "private" {
					ch.MemberIDs = removeString(ch.MemberIDs, u.UID)
					if len(ch.MemberIDs) == 0 {
						delete(srv.data.Chats, cid)
						delete(srv.data.Messages, cid)
					} else {
						srv.data.Chats[cid] = ch
					}
				}
			}
			srv.saveLocked()
			srv.mu.Unlock()
			writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
			return
		}
		if r.Method != http.MethodPatch {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
			return
		}
		var patch struct {
			DisplayName    *string     `json:"displayName"`
			Bio            *string     `json:"bio"`
			GlassStyle     *GlassStyle `json:"glassStyle"`
			Theme          *string     `json:"theme"`
			Language       *string     `json:"language"`
			PresenceMode   *string     `json:"presenceMode"`
			AvatarColor    *string     `json:"avatarColor"`
			AvatarURL      *string     `json:"avatarUrl"`
			HasVideoBanner *bool       `json:"hasVideoBanner"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 131072)).Decode(&patch); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректные данные"})
			return
		}
		if patch.AvatarURL != nil && *patch.AvatarURL != "" {
			validPrefix := strings.HasPrefix(*patch.AvatarURL, "data:image/webp;base64,") ||
				strings.HasPrefix(*patch.AvatarURL, "data:image/jpeg;base64,") ||
				strings.HasPrefix(*patch.AvatarURL, "data:image/png;base64,") ||
				strings.HasPrefix(*patch.AvatarURL, "data:image/gif;base64,")
			if !validPrefix || len(*patch.AvatarURL) > 45000 {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Аватарка должна быть изображением до 40 КБ"})
				return
			}
		}
		presenceChanged := false
		srv.mu.Lock()
		rec := srv.data.Users[u.UID]
		if patch.DisplayName != nil && strings.TrimSpace(*patch.DisplayName) != "" {
			rec.DisplayName = strings.TrimSpace(*patch.DisplayName)
		}
		if patch.Bio != nil {
			rec.Bio = *patch.Bio
		}
		if patch.GlassStyle != nil && (*patch.GlassStyle == GlassLiquid || *patch.GlassStyle == GlassFrosted || *patch.GlassStyle == GlassClear) {
			rec.GlassStyle = *patch.GlassStyle
		}
		if patch.Theme != nil && (*patch.Theme == "dark" || *patch.Theme == "light") {
			rec.Theme = *patch.Theme
		}
		if patch.Language != nil && (*patch.Language == "ru" || *patch.Language == "en") {
			rec.Language = *patch.Language
		}
		if patch.PresenceMode != nil && (*patch.PresenceMode == "auto" || *patch.PresenceMode == "online" || *patch.PresenceMode == "away" || *patch.PresenceMode == "offline") {
			rec.PresenceMode = *patch.PresenceMode
			presenceChanged = true
		}
		if patch.AvatarColor != nil {
			rec.AvatarColor = *patch.AvatarColor
		}
		if patch.AvatarURL != nil {
			rec.AvatarURL = *patch.AvatarURL
		}
		if patch.HasVideoBanner != nil {
			rec.HasVideoBanner = *patch.HasVideoBanner
		}
		srv.data.Users[u.UID] = rec
		srv.saveLocked()
		srv.mu.Unlock()
		if presenceChanged {
			srv.broadcastUserPresence(u.UID)
		}
		pub := toPublicUser(rec)
		pub.Status, pub.LastSeen = srv.getUserPresence(u.UID)
		writeJSON(w, http.StatusOK, map[string]any{"user": pub})
	})

	mux.HandleFunc("/api/folders", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
			return
		}
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		var body struct {
			Name string `json:"name"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
			return
		}
		name := strings.TrimSpace(body.Name)
		if name == "" || len(name) > 24 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Название папки от 1 до 24 символов"})
			return
		}
		srv.mu.Lock()
		rec := srv.data.Users[u.UID]
		folder := ChatFolder{ID: newID("fld"), Name: name, ChatIDs: []string{}, CreatedAt: time.Now().UnixMilli()}
		rec.Folders = append(rec.Folders, folder)
		srv.data.Users[u.UID] = rec
		srv.saveLocked()
		srv.mu.Unlock()
		writeJSON(w, http.StatusCreated, map[string]any{"user": toPublicUser(rec), "folder": folder})
	})

	mux.HandleFunc("/api/folders/", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		folderID := strings.TrimPrefix(r.URL.Path, "/api/folders/")
		srv.mu.Lock()
		defer srv.mu.Unlock()
		rec := srv.data.Users[u.UID]
		if r.Method == http.MethodDelete {
			next := make([]ChatFolder, 0, len(rec.Folders))
			for _, f := range rec.Folders {
				if f.ID != folderID {
					next = append(next, f)
				}
			}
			rec.Folders = next
			srv.data.Users[u.UID] = rec
			srv.saveLocked()
			writeJSON(w, http.StatusOK, map[string]any{"user": toPublicUser(rec)})
			return
		}
		if r.Method == http.MethodPatch {
			var body struct {
				Name         string `json:"name"`
				ToggleChatID string `json:"toggleChatId"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&body); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
				return
			}
			for i := range rec.Folders {
				if rec.Folders[i].ID == folderID {
					if strings.TrimSpace(body.Name) != "" {
						rec.Folders[i].Name = strings.TrimSpace(body.Name)
					}
					if body.ToggleChatID != "" {
						rec.Folders[i].ChatIDs = toggleString(rec.Folders[i].ChatIDs, body.ToggleChatID)
					}
					srv.data.Users[u.UID] = rec
					srv.saveLocked()
					writeJSON(w, http.StatusOK, map[string]any{"user": toPublicUser(rec), "folder": rec.Folders[i]})
					return
				}
			}
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Папка не найдена"})
			return
		}
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
	})

	mux.HandleFunc("/api/users/search", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		q := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(r.URL.Query().Get("q")), "@"))
		srv.mu.RLock()
		matches := make([]FriendSummary, 0)
		for _, cand := range srv.data.Users {
			if cand.UID == u.UID {
				continue
			}
			if q == "" || strings.Contains(strings.ToLower(cand.Handle), q) || strings.Contains(strings.ToLower(cand.DisplayName), q) {
				matches = append(matches, toFriendSummary(cand))
				if len(matches) >= 24 {
					break
				}
			}
		}
		srv.mu.RUnlock()
		for i := range matches {
			matches[i].Status, matches[i].LastSeen = srv.getUserPresence(matches[i].UID)
		}
		writeJSON(w, http.StatusOK, map[string]any{"users": matches})
	})

	mux.HandleFunc("/api/friends", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		srv.mu.RLock()
		friends := make([]FriendSummary, 0, len(u.FriendIDs))
		for _, fid := range u.FriendIDs {
			if fu, exists := srv.data.Users[fid]; exists {
				friends = append(friends, toFriendSummary(fu))
			}
		}
		incoming := make([]FriendRequest, 0)
		outgoing := make([]FriendRequest, 0)
		for _, fr := range srv.data.FriendRequests {
			if fr.ToUID == u.UID {
				incoming = append(incoming, fr)
			} else if fr.FromUID == u.UID {
				outgoing = append(outgoing, fr)
			}
		}
		srv.mu.RUnlock()
		for i := range friends {
			friends[i].Status, friends[i].LastSeen = srv.getUserPresence(friends[i].UID)
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"friends":  friends,
			"incoming": incoming,
			"outgoing": outgoing,
		})
	})

	mux.HandleFunc("/api/friends/request", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
			return
		}
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		var body struct {
			Handle string `json:"handle"`
			UID    string `json:"uid"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
			return
		}
		cleanHandle := strings.TrimPrefix(strings.TrimSpace(body.Handle), "@")
		targetUID := strings.TrimSpace(body.UID)

		srv.mu.Lock()
		defer srv.mu.Unlock()
		currentRec := srv.data.Users[u.UID]
		var target UserRecord
		found := false
		if targetUID != "" {
			target, found = srv.data.Users[targetUID]
		} else {
			for _, cand := range srv.data.Users {
				if strings.EqualFold(cand.Handle, cleanHandle) {
					target = cand
					found = true
					break
				}
			}
		}
		if !found {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Пользователь не найден"})
			return
		}
		if target.UID == currentRec.UID {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Нельзя добавить в друзья самого себя"})
			return
		}
		if containsString(currentRec.FriendIDs, target.UID) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "Этот пользователь уже в друзьях"})
			return
		}

		// Auto-accept mutual pending request
		for i, fr := range srv.data.FriendRequests {
			if fr.FromUID == target.UID && fr.ToUID == currentRec.UID {
				srv.data.FriendRequests = append(srv.data.FriendRequests[:i], srv.data.FriendRequests[i+1:]...)
				currentRec.FriendIDs = appendUniqueString(currentRec.FriendIDs, target.UID)
				target.FriendIDs = appendUniqueString(target.FriendIDs, currentRec.UID)
				srv.data.Users[currentRec.UID] = currentRec
				srv.data.Users[target.UID] = target
				srv.saveLocked()
				srv.broadcastTo("friend:accepted", map[string]string{"byUid": currentRec.UID, "friendUid": target.UID}, []string{currentRec.UID, target.UID})
				writeJSON(w, http.StatusOK, map[string]any{
					"autoAccepted": true,
					"user":         toPublicUser(currentRec),
					"friend":       toFriendSummary(target),
				})
				return
			}
		}

		for _, fr := range srv.data.FriendRequests {
			if fr.FromUID == currentRec.UID && fr.ToUID == target.UID {
				writeJSON(w, http.StatusOK, map[string]any{"request": fr})
				return
			}
		}

		fr := FriendRequest{
			ID:         newID("frq"),
			FromUID:    currentRec.UID,
			FromHandle: currentRec.Handle,
			FromName:   currentRec.DisplayName,
			FromColor:  currentRec.AvatarColor,
			ToUID:      target.UID,
			ToHandle:   target.Handle,
			ToName:     target.DisplayName,
			CreatedAt:  time.Now().UnixMilli(),
		}
		srv.data.FriendRequests = append([]FriendRequest{fr}, srv.data.FriendRequests...)
		srv.saveLocked()
		srv.broadcastTo("friend:request", fr, []string{target.UID, currentRec.UID})
		writeJSON(w, http.StatusCreated, map[string]any{"request": fr})
	})

	mux.HandleFunc("/api/friends/respond", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
			return
		}
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		var body struct {
			RequestID string `json:"requestId"`
			Action    string `json:"action"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
			return
		}
		srv.mu.Lock()
		defer srv.mu.Unlock()
		idx := -1
		for i, fr := range srv.data.FriendRequests {
			if fr.ID == body.RequestID {
				idx = i
				break
			}
		}
		if idx < 0 {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Заявка не найдена"})
			return
		}
		fr := srv.data.FriendRequests[idx]
		if fr.ToUID != u.UID {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Нет прав на обработку заявки"})
			return
		}
		srv.data.FriendRequests = append(srv.data.FriendRequests[:idx], srv.data.FriendRequests[idx+1:]...)
		currentRec := srv.data.Users[u.UID]
		if body.Action == "accept" {
			if fromRec, exists := srv.data.Users[fr.FromUID]; exists {
				currentRec.FriendIDs = appendUniqueString(currentRec.FriendIDs, fromRec.UID)
				fromRec.FriendIDs = appendUniqueString(fromRec.FriendIDs, currentRec.UID)
				srv.data.Users[currentRec.UID] = currentRec
				srv.data.Users[fromRec.UID] = fromRec
			}
			srv.saveLocked()
			srv.broadcastTo("friend:accepted", map[string]string{"requestId": fr.ID, "byUid": currentRec.UID, "friendUid": fr.FromUID}, []string{currentRec.UID, fr.FromUID})
		} else {
			srv.saveLocked()
			srv.broadcastTo("friend:declined", map[string]string{"requestId": fr.ID, "byUid": currentRec.UID, "fromUid": fr.FromUID}, []string{currentRec.UID, fr.FromUID})
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "user": toPublicUser(currentRec)})
	})

	mux.HandleFunc("/api/friends/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodDelete {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
			return
		}
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		friendUID := strings.TrimPrefix(r.URL.Path, "/api/friends/")
		srv.mu.Lock()
		currentRec := srv.data.Users[u.UID]
		currentRec.FriendIDs = removeString(currentRec.FriendIDs, friendUID)
		srv.data.Users[u.UID] = currentRec
		if friendRec, exists := srv.data.Users[friendUID]; exists {
			friendRec.FriendIDs = removeString(friendRec.FriendIDs, u.UID)
			srv.data.Users[friendUID] = friendRec
		}
		srv.saveLocked()
		srv.mu.Unlock()
		srv.broadcastTo("friend:removed", map[string]string{"byUid": u.UID, "friendUid": friendUID}, []string{u.UID, friendUID})
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "user": toPublicUser(currentRec)})
	})

	mux.HandleFunc("/api/posts", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		if r.Method == http.MethodGet {
			srv.mu.RLock()
			posts := make([]Post, len(srv.data.Posts))
			for i, p := range srv.data.Posts {
				if author, exists := srv.data.Users[p.AuthorID]; exists {
					p.AuthorAvatarColor = author.AvatarColor
					p.AuthorAvatarURL = author.AvatarURL
				}
				posts[i] = p
			}
			srv.mu.RUnlock()
			writeJSON(w, http.StatusOK, map[string]any{"posts": posts})
			return
		}
		if r.Method == http.MethodPost {
			var body struct {
				Content string `json:"content"`
				Topic   string `json:"topic"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&body); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
				return
			}
			content := strings.TrimSpace(body.Content)
			if content == "" || len(content) > 2000 {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Текст поста должен быть от 1 до 2000 символов"})
				return
			}
			post := Post{
				ID:                newID("post"),
				AuthorID:          u.UID,
				AuthorHandle:      u.Handle,
				AuthorName:        u.DisplayName,
				AuthorAvatarColor: u.AvatarColor,
				AuthorAvatarURL:   u.AvatarURL,
				Content:           content,
				Topic:             strings.TrimSpace(body.Topic),
				LikedBy:           []string{},
				CreatedAt:         time.Now().UnixMilli(),
			}
			srv.mu.Lock()
			srv.data.Posts = append([]Post{post}, srv.data.Posts...)
			srv.saveLocked()
			srv.mu.Unlock()
			srv.broadcast("post:created", post)
			writeJSON(w, http.StatusCreated, map[string]any{"post": post})
			return
		}
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
	})

	mux.HandleFunc("/api/posts/", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		trimmed := strings.TrimPrefix(r.URL.Path, "/api/posts/")
		if strings.HasSuffix(trimmed, "/like") && r.Method == http.MethodPost {
			postID := strings.TrimSuffix(trimmed, "/like")
			srv.mu.Lock()
			var updated *Post
			for i := range srv.data.Posts {
				if srv.data.Posts[i].ID == postID {
					srv.data.Posts[i].LikedBy = toggleString(srv.data.Posts[i].LikedBy, u.UID)
					cp := srv.data.Posts[i]
					updated = &cp
					break
				}
			}
			if updated != nil {
				srv.saveLocked()
			}
			srv.mu.Unlock()
			if updated == nil {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "Пост не найден"})
				return
			}
			srv.broadcast("post:updated", updated)
			writeJSON(w, http.StatusOK, map[string]any{"post": updated})
			return
		}
		if r.Method == http.MethodDelete {
			srv.mu.Lock()
			deleted := false
			next := make([]Post, 0, len(srv.data.Posts))
			for _, p := range srv.data.Posts {
				if p.ID == trimmed {
					if p.AuthorID != u.UID {
						srv.mu.Unlock()
						writeJSON(w, http.StatusForbidden, map[string]string{"error": "Можно удалить только свой пост"})
						return
					}
					deleted = true
					continue
				}
				next = append(next, p)
			}
			if deleted {
				srv.data.Posts = next
				srv.saveLocked()
			}
			srv.mu.Unlock()
			if !deleted {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "Пост не найден"})
				return
			}
			srv.broadcast("post:deleted", map[string]string{"id": trimmed})
			writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
			return
		}
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Не найдено"})
	})

	mux.HandleFunc("/api/chats", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		if r.Method == http.MethodGet {
			srv.mu.RLock()
			rooms := []ChatRoom{}
			for _, c := range srv.data.Chats {
				allowed := c.Visibility == "public" || containsString(c.MemberIDs, u.UID)
				if allowed {
					rooms = append(rooms, srv.enrichChatRoomLocked(c))
				}
			}
			srv.mu.RUnlock()
			writeJSON(w, http.StatusOK, map[string]any{"chats": rooms})
			return
		}
		if r.Method == http.MethodPost {
			var body struct {
				Kind          string   `json:"kind"`
				PeerHandle    string   `json:"peerHandle"`
				PeerUID       string   `json:"peerUid"`
				Title         string   `json:"title"`
				MemberUIDs    []string `json:"memberUids"`
				MemberHandles []string `json:"memberHandles"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&body); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
				return
			}

			srv.mu.Lock()
			defer srv.mu.Unlock()

			if body.Kind == "group" {
				title := strings.TrimSpace(body.Title)
				if title == "" {
					writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Укажите название группы"})
					return
				}
				members := []string{u.UID}
				for _, mid := range body.MemberUIDs {
					if _, exists := srv.data.Users[mid]; exists {
						members = appendUniqueString(members, mid)
					}
				}
				for _, rawH := range body.MemberHandles {
					clean := strings.TrimPrefix(strings.TrimSpace(rawH), "@")
					if clean == "" {
						continue
					}
					for _, cand := range srv.data.Users {
						if strings.EqualFold(cand.Handle, clean) {
							members = appendUniqueString(members, cand.UID)
							break
						}
					}
				}
				if len(members) < 2 {
					writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Выберите хотя бы одного участника для группы"})
					return
				}
				room := ChatRoom{
					ID:         newID("grp"),
					Title:      title,
					Visibility: "private",
					Kind:       "group",
					CreatorID:  u.UID,
					MemberIDs:  members,
					CreatedAt:  time.Now().UnixMilli(),
				}
				srv.data.Chats[room.ID] = room
				srv.saveLocked()
				enriched := srv.enrichChatRoomLocked(room)
				srv.broadcastTo("chat:created", enriched, room.MemberIDs)
				writeJSON(w, http.StatusCreated, map[string]any{"chat": enriched})
				return
			}

			peer := strings.TrimPrefix(strings.TrimSpace(body.PeerHandle), "@")
			peerUID := strings.TrimSpace(body.PeerUID)
			if peer != "" || peerUID != "" {
				var peerUser *UserRecord
				if peerUID != "" {
					if cand, ok := srv.data.Users[peerUID]; ok {
						cp := cand
						peerUser = &cp
					}
				} else {
					for _, candidate := range srv.data.Users {
						if strings.EqualFold(candidate.Handle, peer) {
							cp := candidate
							peerUser = &cp
							break
						}
					}
				}
				if peerUser == nil {
					writeJSON(w, http.StatusNotFound, map[string]string{"error": "Пользователь не найден"})
					return
				}
				if peerUser.UID == u.UID {
					writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Нельзя создать личный чат с самим собой"})
					return
				}
				for _, existing := range srv.data.Chats {
					norm := normalizeRoomKind(existing)
					if norm.Kind == "dm" && len(norm.MemberIDs) == 2 && containsString(norm.MemberIDs, u.UID) && containsString(norm.MemberIDs, peerUser.UID) {
						writeJSON(w, http.StatusOK, map[string]any{"chat": srv.enrichChatRoomLocked(norm)})
						return
					}
				}
				room := ChatRoom{
					ID:         newID("dm"),
					Title:      peerUser.DisplayName + " · @" + peerUser.Handle,
					Visibility: "private",
					Kind:       "dm",
					CreatorID:  u.UID,
					MemberIDs:  []string{u.UID, peerUser.UID},
					CreatedAt:  time.Now().UnixMilli(),
				}
				srv.data.Chats[room.ID] = room
				srv.saveLocked()
				enriched := srv.enrichChatRoomLocked(room)
				srv.broadcastTo("chat:created", enriched, room.MemberIDs)
				writeJSON(w, http.StatusCreated, map[string]any{"chat": enriched})
				return
			}

			title := strings.TrimSpace(body.Title)
			if title == "" {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Укажите название комнаты"})
				return
			}
			room := ChatRoom{
				ID:         newID("room"),
				Title:      title,
				Visibility: "public",
				Kind:       "channel",
				CreatorID:  u.UID,
				MemberIDs:  []string{u.UID},
				CreatedAt:  time.Now().UnixMilli(),
			}
			srv.data.Chats[room.ID] = room
			srv.saveLocked()
			enriched := srv.enrichChatRoomLocked(room)
			srv.broadcast("chat:created", enriched)
			writeJSON(w, http.StatusCreated, map[string]any{"chat": enriched})
			return
		}
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
	})

	mux.HandleFunc("/api/chats/", func(w http.ResponseWriter, r *http.Request) {
		u, ok := srv.authUser(r)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Не авторизован"})
			return
		}
		trimmed := strings.TrimPrefix(r.URL.Path, "/api/chats/")
		if strings.HasSuffix(trimmed, "/members") && r.Method == http.MethodPost {
			chatID := strings.TrimSuffix(trimmed, "/members")
			var body struct {
				UID    string `json:"uid"`
				Handle string `json:"handle"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&body); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
				return
			}
			srv.mu.Lock()
			defer srv.mu.Unlock()
			rawRoom, exists := srv.data.Chats[chatID]
			if !exists {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "Группа не найдена"})
				return
			}
			room := normalizeRoomKind(rawRoom)
			if room.Kind != "group" {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Добавлять участников можно только в группы"})
				return
			}
			if !containsString(room.MemberIDs, u.UID) {
				writeJSON(w, http.StatusForbidden, map[string]string{"error": "Нет доступа к группе"})
				return
			}
			var target UserRecord
			found := false
			if strings.TrimSpace(body.UID) != "" {
				target, found = srv.data.Users[strings.TrimSpace(body.UID)]
			} else {
				clean := strings.TrimPrefix(strings.TrimSpace(body.Handle), "@")
				for _, cand := range srv.data.Users {
					if strings.EqualFold(cand.Handle, clean) {
						target = cand
						found = true
						break
					}
				}
			}
			if !found {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "Пользователь не найден"})
				return
			}
			room.MemberIDs = appendUniqueString(room.MemberIDs, target.UID)
			srv.data.Chats[chatID] = room
			srv.saveLocked()
			enriched := srv.enrichChatRoomLocked(room)
			srv.broadcastTo("chat:updated", enriched, room.MemberIDs)
			writeJSON(w, http.StatusOK, map[string]any{"chat": enriched})
			return
		}
		if strings.HasSuffix(trimmed, "/pin") && r.Method == http.MethodPost {
			chatID := strings.TrimSuffix(trimmed, "/pin")
			srv.mu.Lock()
			rec := srv.data.Users[u.UID]
			rec.PinnedChatIDs = toggleString(rec.PinnedChatIDs, chatID)
			srv.data.Users[u.UID] = rec
			srv.saveLocked()
			srv.mu.Unlock()
			writeJSON(w, http.StatusOK, map[string]any{"user": toPublicUser(rec)})
			return
		}
		if strings.HasSuffix(trimmed, "/favorite") && r.Method == http.MethodPost {
			chatID := strings.TrimSuffix(trimmed, "/favorite")
			srv.mu.Lock()
			rec := srv.data.Users[u.UID]
			rec.FavoriteChatIDs = toggleString(rec.FavoriteChatIDs, chatID)
			srv.data.Users[u.UID] = rec
			srv.saveLocked()
			srv.mu.Unlock()
			writeJSON(w, http.StatusOK, map[string]any{"user": toPublicUser(rec)})
			return
		}

		if strings.Contains(trimmed, "/messages/") && strings.HasSuffix(trimmed, "/react") && r.Method == http.MethodPost {
			parts := strings.Split(trimmed, "/")
			if len(parts) != 4 {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "Не найдено"})
				return
			}
			chatID, msgID := parts[0], parts[2]
			var body struct {
				Emoji string `json:"emoji"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
				return
			}
			srv.mu.Lock()
			defer srv.mu.Unlock()
			msgs := srv.data.Messages[chatID]
			for i := range msgs {
				if msgs[i].ID == msgID {
					if msgs[i].Reactions == nil {
						msgs[i].Reactions = make(map[string][]string)
					}
					msgs[i].Reactions[body.Emoji] = toggleString(msgs[i].Reactions[body.Emoji], u.UID)
					if len(msgs[i].Reactions[body.Emoji]) == 0 {
						delete(msgs[i].Reactions, body.Emoji)
					}
					srv.data.Messages[chatID] = msgs
					srv.saveLocked()
					srv.broadcast("message:updated", msgs[i])
					writeJSON(w, http.StatusOK, map[string]any{"message": msgs[i]})
					return
				}
			}
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Сообщение не найдено"})
			return
		}

		if !strings.HasSuffix(trimmed, "/messages") {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Не найдено"})
			return
		}
		chatID := strings.TrimSuffix(trimmed, "/messages")
		srv.mu.RLock()
		room, exists := srv.data.Chats[chatID]
		srv.mu.RUnlock()
		if !exists {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Чат не найден"})
			return
		}
		allowed := room.Visibility == "public"
		if !allowed {
			for _, m := range room.MemberIDs {
				if m == u.UID {
					allowed = true
					break
				}
			}
		}
		if !allowed {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Нет доступа к чату"})
			return
		}

		if r.Method == http.MethodGet {
			srv.mu.RLock()
			rawMsgs := srv.data.Messages[chatID]
			msgs := make([]ChatMessage, len(rawMsgs))
			for i, m := range rawMsgs {
				if sender, exists := srv.data.Users[m.SenderID]; exists {
					m.SenderAvatarColor = sender.AvatarColor
					m.SenderAvatarURL = sender.AvatarURL
				}
				msgs[i] = m
			}
			srv.mu.RUnlock()
			writeJSON(w, http.StatusOK, map[string]any{"messages": msgs})
			return
		}
		if r.Method == http.MethodPost {
			var body struct {
				Text      string `json:"text"`
				Encrypted bool   `json:"encrypted"`
				ReplyToID string `json:"replyToId"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&body); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Некорректный JSON"})
				return
			}
			text := strings.TrimSpace(body.Text)
			if text == "" || len(text) > 2000 {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Сообщение должно быть от 1 до 2000 символов"})
				return
			}
			msg := ChatMessage{
				ID:                newID("msg"),
				ChatID:            chatID,
				SenderID:          u.UID,
				SenderHandle:      u.Handle,
				SenderName:        u.DisplayName,
				SenderAvatarColor: u.AvatarColor,
				SenderAvatarURL:   u.AvatarURL,
				Text:         text,
				Encrypted:    body.Encrypted,
				Reactions:    map[string][]string{},
				CreatedAt:    time.Now().UnixMilli(),
			}
			srv.mu.Lock()
			if body.ReplyToID != "" {
				for _, prev := range srv.data.Messages[chatID] {
					if prev.ID == body.ReplyToID {
						msg.ReplyToID = prev.ID
						msg.ReplyToAuthor = prev.SenderName
						msg.ReplyToText = prev.Text
						break
					}
				}
			}
			srv.data.Messages[chatID] = append(srv.data.Messages[chatID], msg)
			srv.saveLocked()
			srv.mu.Unlock()
			srv.broadcast("message:created", msg)
			writeJSON(w, http.StatusCreated, map[string]any{"message": msg})
			return
		}
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Метод не поддерживается"})
	})

	mux.HandleFunc("/ws", srv.handleWS)

	distSub, err := fs.Sub(embeddedDist, "dist")
	if err == nil {
		fileServer := http.FileServer(http.FS(distSub))
		mux.Handle("/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.URL.Path, "/api/") {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "Не найдено"})
				return
			}
			clean := strings.TrimPrefix(filepath.Clean(r.URL.Path), "/")
			if clean == "" || clean == "." {
				clean = "index.html"
			}
			if _, statErr := fs.Stat(distSub, clean); statErr != nil {
				r.URL.Path = "/"
			}
			fileServer.ServeHTTP(w, r)
		}))
	}

	log.Printf("Vespera Go server running on http://0.0.0.0:%s", port)
	log.Fatal(http.ListenAndServe(":"+port, mux))
}
