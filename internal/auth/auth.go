package auth

import (
	"bytes"
	"encoding/json"
	"log"
	"net/http"
	"os"
)

type ValidateKeyResponse struct {
	Valid       bool   `json:"valid"`
	UserID      int    `json:"user_id"`
	UserName    string `json:"user_name"`
	GameCode    string `json:"game_code"`
	StreamTitle string `json:"stream_title"`
	StreamKeyID int    `json:"stream_key_id"`
}

func ValidateStreamKey(streamKey string) (userID int, userName string, gameCode string, title string, streamKeyID int, ok bool) {
	apiURL := os.Getenv("MAIN_API_URL")
	log.Printf("MAIN_API_URL=%s", apiURL)
	if apiURL == "" {
		// для теста можно заглушку, но лучше без
		apiURL = "http://host.docker.internal:8080/api"
	}
	fullURL := apiURL + "/streaming/validate-key"
	log.Printf("Calling: %s", fullURL)
	reqBody, _ := json.Marshal(map[string]string{"stream_key": streamKey})
	resp, err := http.Post(fullURL, "application/json", bytes.NewReader(reqBody))
	if err != nil || resp.StatusCode != 200 {
		return 0, "", "", "", 0, false
	}
	var result ValidateKeyResponse
	json.NewDecoder(resp.Body).Decode(&result)
	if !result.Valid {
		return 0, "", "", "", 0, false
	}
	return result.UserID, result.UserName, result.GameCode, result.StreamTitle, result.StreamKeyID, true
}

type ValidateJWTResponse struct {
	Valid    bool   `json:"valid"`
	UserID   int    `json:"user_id"`
	UserName string `json:"user_name"`
}

func ValidateJWT(token string) (userID int, userName string, ok bool) {
	if token == "" {
		return 0, "", false
	}
	return 1, "Viewer", true
}
