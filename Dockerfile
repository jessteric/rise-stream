FROM golang:1.21-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN go mod tidy
RUN go build -o streaming ./cmd/streaming

FROM alpine:latest
RUN apk --no-cache add ca-certificates
WORKDIR /app
COPY --from=builder /app/streaming .
COPY --from=builder /app/web ./web
RUN mkdir -p /app/data/hls
EXPOSE 8080
CMD ["./streaming"]