package handlers

import (
	"log"
	"net/http"
	"streaming/internal/auth"
	"streaming/internal/db"
	"time"

	"github.com/gin-gonic/gin"
)

func OnPublish(c *gin.Context) {
	streamKey := c.PostForm("name")
	if streamKey == "" {
		c.String(http.StatusForbidden, "missing stream key")
		return
	}
	userID, userName, gameCode, title, _, ok := auth.ValidateStreamKey(streamKey)
	if !ok {
		c.String(http.StatusForbidden, "invalid stream key")
		return
	}

	var exists bool
	err := db.DB.QueryRow("SELECT EXISTS(SELECT 1 FROM streams WHERE id = $1)", streamKey).Scan(&exists)
	if err != nil {
		c.String(http.StatusInternalServerError, "db error")
		return
	}
	if exists {
		_, err = db.DB.Exec("UPDATE streams SET ended_at = NULL, started_at = $1 WHERE id = $2", time.Now(), streamKey)
	} else {
		_, err = db.DB.Exec(`
            INSERT INTO streams (id, user_id, user_name, title, game_code, started_at)
            VALUES ($1, $2, $3, $4, $5, $6)
        `, streamKey, userID, userName, title, gameCode, time.Now())
	}
	if err != nil {
		c.String(http.StatusInternalServerError, "db operation error")
		return
	}
	log.Printf("Stream started (or resumed): %s", streamKey)
	c.String(http.StatusOK, "OK")
}

func OnDone(c *gin.Context) {
	streamKey := c.PostForm("name")
	if streamKey == "" {
		c.String(http.StatusBadRequest, "missing stream key")
		return
	}
	_, err := db.DB.Exec("UPDATE streams SET ended_at = $1 WHERE id = $2 AND ended_at IS NULL", time.Now(), streamKey)
	if err != nil {
		log.Printf("OnDone error: %v", err)
		c.String(http.StatusInternalServerError, "update error")
		return
	}
	log.Printf("Stream ended: %s", streamKey)
	c.String(http.StatusOK, "OK")
}
