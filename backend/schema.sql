CREATE TABLE products (
    id text PRIMARY KEY,
    sku text NOT NULL UNIQUE,
    name text NOT NULL,
    barcode text NOT NULL UNIQUE,
    category text,
    unit text
);

CREATE TABLE cells (
    id text PRIMARY KEY,
    zone text NOT NULL,
    aisle int NOT NULL,
    rack int NOT NULL,
    level int NOT NULL,
    location_type text,
    capacity int
);

CREATE TABLE stocks (
    product_id text NOT NULL REFERENCES products(id),
    cell_id text NOT NULL REFERENCES cells(id),
    quantity int NOT NULL CHECK (quantity >= 0),
    PRIMARY KEY (product_id, cell_id)
);

CREATE TABLE tasks (
    id serial PRIMARY KEY,
    type text NOT NULL CHECK (type IN ('putaway','transfer','pick')),
    product_id text NOT NULL REFERENCES products(id),
    from_cell_id text REFERENCES cells(id),
    to_cell_id text REFERENCES cells(id),
    planned_quantity int NOT NULL CHECK (planned_quantity > 0),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz
);

CREATE TABLE operations (
    id serial PRIMARY KEY,
    task_id int NOT NULL UNIQUE REFERENCES tasks(id),
    type text NOT NULL CHECK (type IN ('putaway','transfer','pick')),
    product_id text NOT NULL REFERENCES products(id),
    from_cell_id text REFERENCES cells(id),
    to_cell_id text REFERENCES cells(id),
    actual_quantity int NOT NULL CHECK (actual_quantity > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);