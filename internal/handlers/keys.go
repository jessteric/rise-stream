package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"

	"github.com/gin-gonic/gin"
)

func GenerateStreamKey(c *gin.Context) {
	bytes := make([]byte, 16)
	if _, err := rand.Read(bytes); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate key"})
		return
	}
	key := hex.EncodeToString(bytes)
	c.JSON(http.StatusOK, gin.H{
		"streamKey": key,
		"rtmpUrl":   "rtmp://localhost:1935/live",
		"message":   "Используйте этот ключ в OBS как 'Ключ потока'",
	})
}
