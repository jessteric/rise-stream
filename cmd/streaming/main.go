package main

import (
	"log"
	"os"
	"streaming/internal/db"
	"streaming/internal/handlers"
	ws "streaming/internal/websocket"

	"github.com/gin-gonic/gin"
)

func main() {
	dataPath := "./data"
	if err := os.MkdirAll(dataPath+"/hls", 0755); err != nil {
		log.Fatal(err)
	}

	db.InitDB()
	handlers.HubInstance = ws.NewHub()

	r := gin.Default()

	r.Static("/static", "./web/static")

	r.StaticFile("/", "./web/index.html")
	r.NoRoute(func(c *gin.Context) {
		c.File("./web/index.html")
	})

	r.GET("/api/streams", handlers.ListStreams)
	r.GET("/api/chat/ws", handlers.HandleChat)
	r.POST("/rtmp/on_publish", handlers.OnPublish)
	r.POST("/rtmp/on_done", handlers.OnDone)
	r.Static("/hls", dataPath+"/hls")

	log.Fatal(r.Run(":8080"))
}
