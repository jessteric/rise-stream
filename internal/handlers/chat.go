package handlers

import (
	"log"
	"net/http"
	"strconv"
	"streaming/internal/auth"
	"streaming/internal/db"
	ws "streaming/internal/websocket"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

func HandleChat(c *gin.Context) {
	streamIDStr := c.Query("streamId")
	token := c.Query("token")
	if streamIDStr == "" || token == "" {
		c.String(http.StatusBadRequest, "missing streamId or token")
		return
	}
	streamID, err := strconv.Atoi(streamIDStr)
	if err != nil {
		c.String(http.StatusBadRequest, "invalid streamId")
		return
	}

	userID, userName, ok := auth.ValidateJWT(token)
	if !ok {
		c.String(http.StatusUnauthorized, "invalid token")
		return
	}

	// Проверяем, существует ли стрим с таким ID и активен ли он
	var exists bool
	db.DB.QueryRow("SELECT EXISTS(SELECT 1 FROM streams WHERE id = $1 AND ended_at IS NULL)", streamID).Scan(&exists)
	if !exists {
		c.String(http.StatusNotFound, "stream not found")
		return
	}

	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Print(err)
		return
	}

	client := &ws.Client{
		Conn:     conn,
		StreamID: strconv.Itoa(streamID),
		UserID:   userID,
		UserName: userName,
	}
	HubInstance.Join(client)
	defer HubInstance.Leave(client)

	// Отправка последних 50 сообщений
	rows, err := db.DB.Query(`
        SELECT user_name, text, sent_at FROM chat_messages
        WHERE stream_id = $1 ORDER BY sent_at DESC LIMIT 50
    `, streamID)
	if err == nil {
		var msgs []gin.H
		for rows.Next() {
			var un, text string
			var sentAt time.Time
			rows.Scan(&un, &text, &sentAt)
			msgs = append(msgs, gin.H{"userName": un, "text": text, "sentAt": sentAt})
		}
		rows.Close()
		for i := len(msgs) - 1; i >= 0; i-- {
			conn.WriteJSON(msgs[i])
		}
	}

	for {
		var msg struct {
			Text string `json:"text"`
		}
		if err := conn.ReadJSON(&msg); err != nil {
			break
		}
		if msg.Text == "" {
			continue
		}
		_, err = db.DB.Exec(`
            INSERT INTO chat_messages (stream_id, user_id, user_name, text, sent_at)
            VALUES ($1, $2, $3, $4, $5)
        `, streamID, userID, userName, msg.Text, time.Now())
		if err != nil {
			log.Printf("save msg error: %v", err)
			continue
		}
		broadcastMsg := gin.H{
			"userName": userName,
			"text":     msg.Text,
			"sentAt":   time.Now(),
		}
		HubInstance.Broadcast(strconv.Itoa(streamID), broadcastMsg)
	}
}
