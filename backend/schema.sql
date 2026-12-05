CREATE TABLE products (
    id       serial PRIMARY KEY,
    name     text NOT NULL,
    code     text NOT NULL UNIQUE,
    sku      text NOT NULL UNIQUE,
    category text,
    unit     text
);

CREATE TABLE cells (
    id            serial PRIMARY KEY,
    address       text NOT NULL UNIQUE,
    zone          text NOT NULL,
    x             int  NOT NULL,
    y             int  NOT NULL,
    capacity      int,
    location_type text
);

CREATE TABLE stocks (
    product_id int NOT NULL REFERENCES products(id),
    cell_id    int NOT NULL REFERENCES cells(id),
    quantity   int NOT NULL CHECK (quantity >= 0),
    PRIMARY KEY (product_id, cell_id)
);

CREATE TABLE tasks (
    id               serial PRIMARY KEY,
    type             text NOT NULL CHECK (type IN ('putaway','transfer','pick')),
    product_id       int  NOT NULL REFERENCES products(id),
    from_cell_id     int  REFERENCES cells(id),
    to_cell_id       int  REFERENCES cells(id),
    planned_quantity int  NOT NULL CHECK (planned_quantity > 0),
    status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
    created_at       timestamptz NOT NULL DEFAULT now(),
    completed_at     timestamptz
);

CREATE TABLE operations (
    id              serial PRIMARY KEY,
    task_id         int  NOT NULL UNIQUE REFERENCES tasks(id),
    type            text NOT NULL CHECK (type IN ('putaway','transfer','pick')),
    product_id      int  NOT NULL REFERENCES products(id),
    from_cell_id    int  REFERENCES cells(id),
    to_cell_id      int  REFERENCES cells(id),
    actual_quantity int  NOT NULL CHECK (actual_quantity > 0),
    created_at      timestamptz NOT NULL DEFAULT now()
);