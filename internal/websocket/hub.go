package websocket

import (
	"sync"

	"github.com/gorilla/websocket"
)

type Client struct {
	Conn     *websocket.Conn
	StreamID string // строка (raw key)
	UserID   int
	UserName string
}

type Hub struct {
	streams map[string]map[*Client]bool
	mu      sync.RWMutex
}

func NewHub() *Hub {
	return &Hub{
		streams: make(map[string]map[*Client]bool),
	}
}

func (h *Hub) Join(client *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.streams[client.StreamID] == nil {
		h.streams[client.StreamID] = make(map[*Client]bool)
	}
	h.streams[client.StreamID][client] = true
}

func (h *Hub) Leave(client *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if clients, ok := h.streams[client.StreamID]; ok {
		delete(clients, client)
		if len(clients) == 0 {
			delete(h.streams, client.StreamID)
		}
	}
}

func (h *Hub) Broadcast(streamID string, message interface{}) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for client := range h.streams[streamID] {
		client.Conn.WriteJSON(message)
	}
}

func (h *Hub) GetViewerCount(streamID string) int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.streams[streamID])
}
