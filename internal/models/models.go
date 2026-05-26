package models

import "time"

type Stream struct {
	ID        int        `json:"id"`
	UserID    int        `json:"userId"`
	UserName  string     `json:"userName"`
	GameCode  string     `json:"gameCode"`
	Title     string     `json:"title"`
	StartedAt time.Time  `json:"startedAt"`
	EndedAt   *time.Time `json:"endedAt,omitempty"`
}

type ChatMessage struct {
	ID       int       `json:"id"`
	StreamID int       `json:"streamId"`
	UserID   int       `json:"userId"`
	UserName string    `json:"userName"`
	Text     string    `json:"text"`
	SentAt   time.Time `json:"sentAt"`
}
