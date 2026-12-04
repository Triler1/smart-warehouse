package main

import (
	"embed"
	"encoding/json"
	"io/fs"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:dist
var frontend embed.FS

func main() {
	assets, err := fs.Sub(frontend, "dist")
	if err != nil {
		log.Fatal(err)
	}
	backend := os.Getenv("VITE_API_BASE_URL")
	if backend == "" {
		backend = "http://localhost:8080"
	}
	target, err := url.Parse(backend)
	if err != nil || target.Host == "" || (target.Scheme != "http" && target.Scheme != "https") {
		log.Fatal("VITE_API_BASE_URL must be an HTTP(S) URL")
	}
	proxy := httputil.NewSingleHostReverseProxy(target)
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.ResponseHeaderTimeout = 8 * time.Second
	proxy.Transport = transport
	proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadGateway)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Нет соединения с сервером"})
	}
	static := application.AssetFileServerFS(assets)
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			// The backend remains a separate shared service for both applications.
			r.Host = target.Host
			proxy.ServeHTTP(w, r)
			return
		}
		static.ServeHTTP(w, r)
	})
	app := application.New(application.Options{
		Name:   "Smart Warehouse",
		Assets: application.AssetOptions{Handler: handler},
	})
	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title: "Smart Warehouse", Width: 1200, Height: 800, URL: "/",
	})
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
