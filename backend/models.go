package main

import "time"

type Product struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Code     string `json:"code"`
	SKU      string `json:"sku"`
	Category string `json:"category"`
	Unit     string `json:"unit"`
}

type Cell struct {
	ID           int    `json:"id"`
	Address      string `json:"address"`
	Zone         string `json:"zone"`
	X            int    `json:"x"`
	Y            int    `json:"y"`
	Capacity     int    `json:"capacity"`
	LocationType string `json:"location_type"`
}

type Stock struct {
	ProductID int `json:"product_id"`
	CellID    int `json:"cell_id"`
	Quantity  int `json:"quantity"`
}

type CellStock struct {
	ProductID int    `json:"product_id"`
	Name      string `json:"name"`
	Quantity  int    `json:"quantity"`
}

type Task struct {
	ID              int        `json:"id"`
	Type            string     `json:"type"`
	ProductID       int        `json:"product_id"`
	FromCellID      *int       `json:"from_cell_id"`
	ToCellID        *int       `json:"to_cell_id"`
	PlannedQuantity int        `json:"planned_quantity"`
	Status          string     `json:"status"`
	CreatedAt       time.Time  `json:"created_at"`
	CompletedAt     *time.Time `json:"completed_at"`
}

type Operation struct {
	ID             int       `json:"id"`
	TaskID         int       `json:"task_id"`
	Type           string    `json:"type"`
	ProductID      int       `json:"product_id"`
	FromCellID     *int      `json:"from_cell_id"`
	ToCellID       *int      `json:"to_cell_id"`
	ActualQuantity int       `json:"actual_quantity"`
	CreatedAt      time.Time `json:"created_at"`
}

type CreateTaskRequest struct {
	Type            string `json:"type"`
	ProductID       int    `json:"product_id"`
	FromCellID      *int   `json:"from_cell_id"`
	ToCellID        *int   `json:"to_cell_id"`
	PlannedQuantity int    `json:"planned_quantity"`
}

type CompleteTaskRequest struct {
	ActualQuantity int     `json:"actual_quantity"`
	ScannedCode    *string `json:"scanned_code"`
}
