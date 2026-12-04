package main

import(
	"database/sql"
	"log"
	"net/http"
	"os"

	_"github.com/jackc/pgx/v5/stdlib"
)
var db *sql.DB

func main(){
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://wms:wms@localhost:5433/wms?sslmode=disable"
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil{
		log.Fatal(err)
	}
	defer db.Close()

	if err := db.Ping(); err != nil{
		log.Fatal("нет соединения с базой: ", err)
	}
	log.Println("подключился к базе")

	mux := http.NewServeMux()

	log.Println("сервер слушает :8080")
	log.Fatal(http.ListenAndServe(":8080", mux))

}