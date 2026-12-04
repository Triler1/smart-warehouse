package main

import "time"

type Product struct{
	ID string `json:"id"`
	SKU string `json:"sku"`
	Name string `json:"name"`
	Barcode string `json:"barcode"`
	Category string `json:"category"`
	Unit string `json:"unit"`
}

type Cell struct{
	ID string `json:"id"`
	Zone string `json:"zone"`
	Aisle int `json:"aisle"`
	Rack int `json:"rack"`
	Level int `json:"level"`
	LocationType string `json:"location_type"`
	Capacity int `json:"capacity"`
}

type Stock struct{
	ProductID string `json:"product_id"`
	CellID string `json:"cell_id"`
	Quantity int `json:"quantity"`
}

type CellStock struct{
	ProductID string `json:"product_id"`
	SKU string `json:"sku"`
	Name string `json:"name"`
	Barcode string `json:"barcode"`
	Quantity int `json:"quantity"`
}

type Task struct{
	ID int `json:"id"`
	Type string `json:"type"`
	ProductID string `json:"product_id"`
	FromCellID *string `json:"from_cell_id"`
	ToCellID *string `json:"to_cell_id"`
	PlannedQuantity int `json:"planned_quantity"`
	Status string `json:"status"`
	CreatedAt time.Time `json:"created_at"`
	CompletedAt *time.Time `json:"completed_at"`
}

type Operation struct{
	ID int `json:"id"`
	TaskID int `json:"task_id"`
	Type string `json:"type"`
	ProductID string `json:"product_id"`
	FromCellID *string `json:"from_cell_id"`
	ToCellID *string `json:"to_cell_id"`
	ActualQuantity int `json:"actual_quantity"`
	CreatedAt time.Time `json:"created_at"`
}

type CreateTaskRequest struct{
	Type string `json:"type"`
	ProductID string `json:"product_id"`
	FromCellID *string `json:"from_cell_id"`
	ToCellID *string `json:"to_cell_id"`
	PlannedQuantity int `json:"planned_quantity"`
}

type CompleteTaskRequest struct{
	ActualQuantity int `json:"actual_quantity"`
	ScannedCode *string `json:"scanned_code"`
}