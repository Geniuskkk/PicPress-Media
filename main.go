package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/picpress/picpress/internal/handler"
	"github.com/picpress/picpress/internal/video"
)

func main() {
	port := "8080"
	if p := os.Getenv("PORT"); p != "" {
		port = p
	}

	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if !strings.Contains(req.URL.Path, "/api/video/media/") {
				log.Printf("%s %s", req.Method, req.URL.Path)
			}
			next.ServeHTTP(w, req)
		})
	})
	r.Use(middleware.Recoverer)
	r.Use(middleware.Compress(5))

	// CORS — Electron renderer calls via http://127.0.0.1:{port}
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			origin := req.Header.Get("Origin")
			if strings.HasPrefix(req.URL.Path, "/api/video") {
				allowed := origin == "http://127.0.0.1:5173" || origin == "http://localhost:5173"
				for _, v := range strings.Split(os.Getenv("PIC_PRESS_UI_ORIGINS"), ",") {
					allowed = allowed || v == origin
				}
				if allowed {
					w.Header().Set("Access-Control-Allow-Origin", origin)
					w.Header().Set("Vary", "Origin")
				}
			} else {
				w.Header().Set("Access-Control-Allow-Origin", "*")
			}
			w.Header().Set("Access-Control-Allow-Methods", "POST, GET, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-PicPress-Control")
			if req.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, req)
		})
	})

	// API routes only — frontend is served by Electron
	r.Get("/api/health", handler.Health)
	r.Post("/api/process", handler.Process)
	r.Post("/api/batch", handler.Batch)
	videos, err := video.NewManager(os.Getenv("PIC_PRESS_VIDEO_DIR"))
	if err != nil {
		log.Fatalf("video workspace: %v", err)
	}
	api := &video.API{Manager: videos, Token: os.Getenv("PIC_PRESS_API_TOKEN"), ControlToken: os.Getenv("PIC_PRESS_CONTROL_TOKEN"), Origins: strings.Split(os.Getenv("PIC_PRESS_UI_ORIGINS"), ",")}
	r.Mount("/api/video", api.Router())

	addr := "127.0.0.1:" + port
	log.Printf("PicPress Media sidecar listening on %s", addr)

	server := &http.Server{
		Addr:              addr,
		Handler:           r,
		ReadHeaderTimeout: 15 * time.Second, // Body uploads and encoding do not have a fixed duration.
		WriteTimeout:      0,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	shutdownDone := make(chan struct{})
	go func() { <-ctx.Done(); server.Close(); videos.Close(); close(shutdownDone) }()
	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("server error: %v", err)
	}
	if ctx.Err() != nil {
		<-shutdownDone
	} else {
		videos.Close()
	}
}
