package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"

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
	proxy := newAPIProxy(target)
	static := application.AssetFileServerFS(assets)
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			// The backend remains a separate shared service for both applications.
			proxy.ServeHTTP(w, r)
			return
		}
		static.ServeHTTP(w, r)
	})
	app := application.New(application.Options{
		Name:   "4Stack",
		Assets: application.AssetOptions{Handler: handler},
	})
	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title: "4Stack — Smart Warehouse", Width: 1200, Height: 800, URL: "/",
	})
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
