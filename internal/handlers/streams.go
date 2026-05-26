package handlers

import (
	"github.com/gin-gonic/gin"
	"net/http"
	"streaming/internal/db"
	"time"
)

func ListStreams(c *gin.Context) {
	rows, err := db.DB.Query(`
		SELECT id, user_name, title, started_at
		FROM streams WHERE ended_at IS NULL ORDER BY started_at DESC
	`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	var streams []gin.H
	for rows.Next() {
		var id, userName, title string
		var startedAt time.Time
		rows.Scan(&id, &userName, &title, &startedAt)
		streams = append(streams, gin.H{
			"id":          id,
			"userName":    userName,
			"title":       title,
			"startedAt":   startedAt,
			"viewerCount": HubInstance.GetViewerCount(id),
		})
	}
	c.JSON(http.StatusOK, streams)
}
