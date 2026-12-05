package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"
)

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

// nullInt — *int в NULL для записи в БД
func nullInt(v *int) sql.NullInt64 {
	if v == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: int64(*v), Valid: true}
}

// intPtr — NULL из БД в *int
func intPtr(n sql.NullInt64) *int {
	if !n.Valid {
		return nil
	}
	v := int(n.Int64)
	return &v
}

var errInsufficient = errors.New("недостаточно товара")

func upsertStock(tx *sql.Tx, productID int, cellID int, qty int) error {
	_, err := tx.Exec("INSERT INTO stocks (product_id, cell_id, quantity) VALUES ($1,$2,$3) ON CONFLICT (product_id, cell_id) DO UPDATE SET quantity = stocks.quantity + EXCLUDED.quantity", productID, cellID, qty)
	return err
}

func decrementStock(tx *sql.Tx, productID int, cellID int, qty int) error {
	res, err := tx.Exec("UPDATE stocks SET quantity = quantity - $1 WHERE product_id = $2 AND cell_id = $3 AND quantity >= $1", qty, productID, cellID)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return errInsufficient
	}
	return nil
}

func handleProducts(w http.ResponseWriter, r *http.Request) {
	rows, err := db.Query("SELECT id, name, code, sku, COALESCE(category,''), COALESCE(unit,'') FROM products ORDER BY id")
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	defer rows.Close()

	list := []Product{}
	for rows.Next() {
		var p Product
		if err := rows.Scan(&p.ID, &p.Name, &p.Code, &p.SKU, &p.Category, &p.Unit); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		list = append(list, p)
	}
	if err := rows.Err(); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	writeJSON(w, 200, list)
}


func handleProductByCode(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	var p Product
	err := db.QueryRow("SELECT id, name, code, sku, COALESCE(category,''), COALESCE(unit,'') FROM products WHERE code = $1", code).Scan(&p.ID, &p.Name, &p.Code, &p.SKU, &p.Category, &p.Unit)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, 404, "код не найден")
		return
	}
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	writeJSON(w, 200, p)
}

func handleCells(w http.ResponseWriter, r *http.Request) {
	rows, err := db.Query("SELECT id, address, zone, x, y, COALESCE(capacity,0), COALESCE(location_type,'') FROM cells ORDER BY id")
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	defer rows.Close()

	list := []Cell{}
	for rows.Next() {
		var c Cell
		if err := rows.Scan(&c.ID, &c.Address, &c.Zone, &c.X, &c.Y, &c.Capacity, &c.LocationType); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		list = append(list, c)
	}
	if err := rows.Err(); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	writeJSON(w, 200, list)
}

func handleCellStocks(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		writeError(w, 400, "неверный id ячейки")
		return
	}

	var exists bool
	if err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM cells WHERE id = $1)", id).Scan(&exists); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	if !exists {
		writeError(w, 404, "ячейка не найдена")
		return
	}

	rows, err := db.Query("SELECT s.product_id, p.name, s.quantity FROM stocks s JOIN products p ON p.id = s.product_id WHERE s.cell_id = $1 ORDER BY s.product_id", id)
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	defer rows.Close()

	list := []CellStock{}
	for rows.Next() {
		var cs CellStock
		if err := rows.Scan(&cs.ProductID, &cs.Name, &cs.Quantity); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		list = append(list, cs)
	}
	if err := rows.Err(); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	writeJSON(w, 200, list)
}

func handleStocks(w http.ResponseWriter, r *http.Request) {
	rows, err := db.Query("SELECT product_id, cell_id, quantity FROM stocks ORDER BY product_id, cell_id")
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	defer rows.Close()

	list := []Stock{}
	for rows.Next() {
		var s Stock
		if err := rows.Scan(&s.ProductID, &s.CellID, &s.Quantity); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		list = append(list, s)
	}
	if err := rows.Err(); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	writeJSON(w, 200, list)
}

func handleTasks(w http.ResponseWriter, r *http.Request) {
	rows, err := db.Query("SELECT id, type, product_id, from_cell_id, to_cell_id, planned_quantity, status, created_at, completed_at FROM tasks ORDER BY id")
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	defer rows.Close()

	list := []Task{}
	for rows.Next() {
		var t Task
		var fromCell, toCell sql.NullInt64
		if err := rows.Scan(&t.ID, &t.Type, &t.ProductID, &fromCell, &toCell, &t.PlannedQuantity, &t.Status, &t.CreatedAt, &t.CompletedAt); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		t.FromCellID = intPtr(fromCell)
		t.ToCellID = intPtr(toCell)
		list = append(list, t)
	}
	if err := rows.Err(); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	writeJSON(w, 200, list)
}

func handleOperations(w http.ResponseWriter, r *http.Request) {
	rows, err := db.Query("SELECT id, task_id, type, product_id, from_cell_id, to_cell_id, actual_quantity, created_at FROM operations ORDER BY id")
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	defer rows.Close()

	list := []Operation{}
	for rows.Next() {
		var o Operation
		var fromCell, toCell sql.NullInt64
		if err := rows.Scan(&o.ID, &o.TaskID, &o.Type, &o.ProductID, &fromCell, &toCell, &o.ActualQuantity, &o.CreatedAt); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		o.FromCellID = intPtr(fromCell)
		o.ToCellID = intPtr(toCell)
		list = append(list, o)
	}
	if err := rows.Err(); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	writeJSON(w, 200, list)
}

func handleCreateTask(w http.ResponseWriter, r *http.Request) {
	var req CreateTaskRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "некорректный JSON")
		return
	}

	if req.Type != "putaway" && req.Type != "transfer" && req.Type != "pick" {
		writeError(w, 400, "неверный тип задания")
		return
	}
	if req.ProductID <= 0 {
		writeError(w, 400, "product_id обязателен")
		return
	}
	if req.PlannedQuantity <= 0 {
		writeError(w, 400, "planned_quantity должен быть положительным")
		return
	}

	if req.Type == "putaway" && req.ToCellID == nil {
		writeError(w, 400, "для размещения нужна целевая ячейка")
		return
	}
	if req.Type == "pick" && req.FromCellID == nil {
		writeError(w, 400, "для отбора нужна исходная ячейка")
		return
	}
	if req.Type == "transfer" && (req.FromCellID == nil || req.ToCellID == nil) {
		writeError(w, 400, "для перемещения нужны обе ячейки")
		return
	}
	if req.Type == "transfer" && *req.FromCellID == *req.ToCellID {
		writeError(w, 400, "ячейки источника и назначения должны различаться")
		return
	}

	var productExists bool
	if err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM products WHERE id = $1)", req.ProductID).Scan(&productExists); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	if !productExists {
		writeError(w, 404, "товар не найден")
		return
	}
	if req.FromCellID != nil {
		var cellExists bool
		if err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM cells WHERE id = $1)", *req.FromCellID).Scan(&cellExists); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		if !cellExists {
			writeError(w, 404, "ячейка не найдена")
			return
		}
	}
	if req.ToCellID != nil {
		var cellExists bool
		if err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM cells WHERE id = $1)", *req.ToCellID).Scan(&cellExists); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		if !cellExists {
			writeError(w, 404, "ячейка не найдена")
			return
		}
	}

	var t Task
	var fromCell, toCell sql.NullInt64
	err := db.QueryRow("INSERT INTO tasks (type, product_id, from_cell_id, to_cell_id, planned_quantity) VALUES ($1, $2, $3, $4, $5) RETURNING id, type, product_id, from_cell_id, to_cell_id, planned_quantity, status, created_at, completed_at",
		req.Type, req.ProductID, nullInt(req.FromCellID), nullInt(req.ToCellID), req.PlannedQuantity).
		Scan(&t.ID, &t.Type, &t.ProductID, &fromCell, &toCell, &t.PlannedQuantity, &t.Status, &t.CreatedAt, &t.CompletedAt)
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	t.FromCellID = intPtr(fromCell)
	t.ToCellID = intPtr(toCell)
	writeJSON(w, 201, t)
}

func handleCompleteTask(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		writeError(w, 400, "неверный id задания")
		return
	}

	var req CompleteTaskRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, 400, "некорректный JSON")
		return
	}
	if req.ActualQuantity <= 0 {
		writeError(w, 400, "actual_quantity должен быть положительным")
		return
	}

	tx, err := db.Begin()
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	defer tx.Rollback()

	var t Task
	var fromCell, toCell sql.NullInt64
	err = tx.QueryRow("SELECT id, type, product_id, from_cell_id, to_cell_id, planned_quantity, status, created_at, completed_at FROM tasks WHERE id = $1 FOR UPDATE", id).
		Scan(&t.ID, &t.Type, &t.ProductID, &fromCell, &toCell, &t.PlannedQuantity, &t.Status, &t.CreatedAt, &t.CompletedAt)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, 404, "задание не найдено")
		return
	}
	if err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}
	t.FromCellID = intPtr(fromCell)
	t.ToCellID = intPtr(toCell)

	if t.Status == "completed" {
		writeError(w, 409, "задание уже выполнено")
		return
	}

	if t.Type == "pick" {
		if req.ScannedCode == nil || *req.ScannedCode == "" {
			writeError(w, 400, "для отбора нужен scanned_code")
			return
		}
		var codeProductID int
		err := tx.QueryRow("SELECT id FROM products WHERE code = $1", *req.ScannedCode).Scan(&codeProductID)
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, 404, "код не найден")
			return
		}
		if err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		if codeProductID != t.ProductID {
			writeError(w, 422, "код не соответствует товару задания")
			return
		}
	}

	switch t.Type {
	case "putaway":
		if err := upsertStock(tx, t.ProductID, *t.ToCellID, req.ActualQuantity); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
	case "transfer":
		if err := decrementStock(tx, t.ProductID, *t.FromCellID, req.ActualQuantity); err != nil {
			if errors.Is(err, errInsufficient) {
				writeError(w, 409, "недостаточно товара в ячейке")
				return
			}
			writeError(w, 500, "внутренняя ошибка")
			return
		}
		if err := upsertStock(tx, t.ProductID, *t.ToCellID, req.ActualQuantity); err != nil {
			writeError(w, 500, "внутренняя ошибка")
			return
		}
	case "pick":
		if err := decrementStock(tx, t.ProductID, *t.FromCellID, req.ActualQuantity); err != nil {
			if errors.Is(err, errInsufficient) {
				writeError(w, 409, "недостаточно товара в ячейке")
				return
			}
			writeError(w, 500, "внутренняя ошибка")
			return
		}
	}

	var op Operation
	var opFrom, opTo sql.NullInt64
	err = tx.QueryRow("INSERT INTO operations (task_id, type, product_id, from_cell_id, to_cell_id, actual_quantity) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, task_id, type, product_id, from_cell_id, to_cell_id, actual_quantity, created_at",
		t.ID, t.Type, t.ProductID, nullInt(t.FromCellID), nullInt(t.ToCellID), req.ActualQuantity).
		Scan(&op.ID, &op.TaskID, &op.Type, &op.ProductID, &opFrom, &opTo, &op.ActualQuantity, &op.CreatedAt)
	if err != nil {
		writeError(w, 409, "задание уже выполнено")
		return
	}
	op.FromCellID = intPtr(opFrom)
	op.ToCellID = intPtr(opTo)

	var completedAt time.Time
	if err := tx.QueryRow("UPDATE tasks SET status = 'completed', completed_at = now() WHERE id = $1 RETURNING completed_at", t.ID).Scan(&completedAt); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}

	if err := tx.Commit(); err != nil {
		writeError(w, 500, "внутренняя ошибка")
		return
	}

	t.Status = "completed"
	t.CompletedAt = &completedAt
	writeJSON(w, 200, map[string]any{"task": t, "operation": op})
}
