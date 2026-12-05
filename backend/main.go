package main

import (
	"database/sql"
	"log"
	"net/http"
	"os"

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
	defer db.Close()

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

	log.Println("сервер слушает :8080")
	log.Fatal(http.ListenAndServe(":8080", cors(mux)))
}
