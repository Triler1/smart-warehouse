package main

import (
	"context"
	"database/sql"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

var db *sql.DB

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func main() {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://wms:wms@localhost:5433/wms?sslmode=disable"
	}
	var err error
	db, err = sql.Open("pgx", dsn)
	if err != nil {
		log.Fatal(err)
	}

	if err := db.Ping(); err != nil {
		log.Fatal("нет соединения с базой: ", err)
	}
	log.Println("подключился к базе")

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/products", handleProducts)
	mux.HandleFunc("GET /api/products/by-code/{code}", handleProductByCode)
	mux.HandleFunc("GET /api/cells", handleCells)
	mux.HandleFunc("GET /api/cells/{id}/stocks", handleCellStocks)
	mux.HandleFunc("GET /api/stocks", handleStocks)
	mux.HandleFunc("GET /api/tasks", handleTasks)
	mux.HandleFunc("GET /api/operations", handleOperations)
	mux.HandleFunc("POST /api/tasks", handleCreateTask)
	mux.HandleFunc("POST /api/tasks/{id}/complete", handleCompleteTask)

	srv := &http.Server{Addr: ":8080", Handler: cors(mux)}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		log.Println("сервер слушает :8080")
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("ошибка сервера: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("получен сигнал, останавливаюсь...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("ошибка остановки: %v", err)
	}
	if err := db.Close(); err != nil {
		log.Printf("ошибка закрытия базы: %v", err)
	}
	log.Println("остановлен")
}
