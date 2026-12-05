"""
Общие фикстуры pytest для проверки REST API Smart WareHouse.

Переменные окружения:
  SW_API_URL       базовый адрес API (по умолчанию http://localhost:8080)
  SW_USE_MOCK=1    поднять встроенный mock-сервер (tests/mock_server.py) вместо backend
  SW_DATASET_DIR   CSV набора организаторов для mock со строковыми ID
  SW_PRODUCT_CODE  код товара для сценария (по умолчанию — первый товар из /api/products)
  SW_CELL_A        адрес первой ячейки сценария (по умолчанию А-1-1)
  SW_CELL_B        адрес второй ячейки сценария (по умолчанию А-1-2)
  SW_SPARE_CELL    ячейка для негативных тестов (по умолчанию — последняя ячейка склада)

ВНИМАНИЕ: тесты создают и подтверждают задания, т.е. меняют остатки.
Запускайте их на отдельной тестовой базе (см. tests/README.md), не на демо-данных.
"""
from __future__ import annotations

import os
import re
import sys
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Union

import pytest
import requests

sys.path.insert(0, str(Path(__file__).parent))

TIMEOUT = 10
EntityId = Union[int, str]

CYR_TO_LAT = str.maketrans({"А": "A", "Б": "B", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H",
                            "О": "O", "Р": "P", "С": "C", "Т": "T", "Х": "X"})


def canon(address: str) -> str:
    """'А-1-1', 'a 1 1', 'A-01-1' → 'A-1-1' (кириллица/латиница, разделители, ведущие нули)."""
    s = address.strip().upper().translate(CYR_TO_LAT)
    m = re.match(r"^([A-Z]+)[\s\-–—_.]*(\d+(?:[\s\-–—_.]+\d+)*)$", s)
    if not m:
        return s
    nums = [str(int(n)) for n in re.split(r"[\s\-–—_.]+", m.group(2))]
    return "-".join([m.group(1), *nums])


def unwrap(body: Any) -> list:
    """Сервер может вернуть массив или {items|data: [...]}."""
    if isinstance(body, list):
        return body
    if isinstance(body, dict):
        for k in ("items", "data", "tasks", "operations", "stocks", "products", "cells"):
            if isinstance(body.get(k), list):
                return body[k]
    if body is None:
        return []
    pytest.fail(f"API вернул неверный формат списка: {body!r}")


def unknown_id(items: list[dict]) -> EntityId:
    values = {item["id"] for item in items}
    if all(isinstance(value, int) and not isinstance(value, bool) for value in values):
        return max(values, default=0) + 1000
    candidate = "__missing__"
    while candidate in values:
        candidate += "_"
    return candidate


class Api:
    def __init__(self, base: str):
        self.base = base.rstrip("/")
        self.s = requests.Session()
        self.s.headers["Accept"] = "application/json"

    def get(self, path: str) -> requests.Response:
        return self.s.get(self.base + path, timeout=TIMEOUT)

    def post(self, path: str, json: Any = None) -> requests.Response:
        return self.s.post(self.base + path, json=json, timeout=TIMEOUT)

    # --- чтение ---
    def products(self) -> list[dict]:
        r = self.get("/api/products")
        assert r.status_code == 200, r.text
        return [{**p, "code": p.get("barcode") or p.get("code")} for p in unwrap(r.json())]

    def cells(self) -> list[dict]:
        r = self.get("/api/cells")
        assert r.status_code == 200, r.text
        return [{**c, "address": c.get("address") or (c["id"] if isinstance(c["id"], str) else None)}
                for c in unwrap(r.json())]

    def tasks(self) -> list[dict]:
        r = self.get("/api/tasks")
        assert r.status_code == 200, r.text
        return unwrap(r.json())

    def operations(self) -> list[dict]:
        r = self.get("/api/operations")
        assert r.status_code == 200, r.text
        return unwrap(r.json())

    def stock(self, product_id: EntityId, cell_id: EntityId) -> int:
        r = self.get("/api/stocks")
        assert r.status_code == 200, r.text
        return sum(int(s.get("quantity", 0)) for s in unwrap(r.json())
                   if s["product_id"] == product_id and s["cell_id"] == cell_id)

    def all_stocks(self) -> dict[tuple[EntityId, EntityId], int]:
        r = self.get("/api/stocks")
        assert r.status_code == 200, r.text
        out: dict[tuple[EntityId, EntityId], int] = {}
        for s in unwrap(r.json()):
            key = (s["product_id"], s["cell_id"])
            out[key] = out.get(key, 0) + int(s.get("quantity", 0))
        return {k: v for k, v in out.items() if v}

    def task(self, task_id: int) -> dict:
        return next(t for t in self.tasks() if int(t["id"]) == int(task_id))

    # --- запись ---
    def create_task(self, type_: str, product_id: EntityId, qty: Any,
                    from_cell: EntityId | None = None, to_cell: EntityId | None = None) -> requests.Response:
        return self.post("/api/tasks", {
            "type": type_, "product_id": product_id, "from_cell_id": from_cell,
            "to_cell_id": to_cell, "planned_quantity": qty,
        })

    def new_task(self, *args, **kwargs) -> int:
        r = self.create_task(*args, **kwargs)
        assert r.status_code in (200, 201), f"создание задания: {r.status_code} {r.text}"
        body = r.json()
        task = body.get("task", body) if isinstance(body, dict) else body
        assert task.get("status") in ("pending", "new", None), body
        return int(task["id"])

    def complete(self, task_id: int, qty: Any, code: str | None = None) -> requests.Response:
        payload: dict[str, Any] = {"actual_quantity": qty}
        if code is not None:
            payload["scanned_code"] = code
        return self.post(f"/api/tasks/{task_id}/complete", payload)

    def run(self, type_: str, product: dict, qty: int, from_cell=None, to_cell=None) -> int:
        """Создать и сразу подтвердить задание; вернуть id."""
        tid = self.new_task(type_, product["id"], qty, from_cell, to_cell)
        r = self.complete(tid, qty, product["code"] if type_ == "pick" else None)
        assert r.status_code == 200, f"подтверждение {type_}: {r.status_code} {r.text}"
        return tid


@dataclass
class World:
    api: Api
    product: dict
    other_product: dict
    cell_a: dict
    cell_b: dict
    spare_cell: dict


def _start_mock() -> str:
    from mock_server import make_server

    srv = make_server("127.0.0.1", 0, os.getenv("SW_DATASET_DIR"))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_address[1]}"


@pytest.fixture(scope="session")
def api() -> Api:
    if os.getenv("SW_USE_MOCK") == "1":
        base = _start_mock()
    else:
        base = os.getenv("SW_API_URL", "http://localhost:8080")
    a = Api(base)
    try:
        a.get("/api/cells")
    except requests.ConnectionError:
        pytest.exit(f"API недоступен по адресу {base}. Запустите backend или SW_USE_MOCK=1.", returncode=2)
    return a


def _find_cell(cells: list[dict], address: str) -> dict:
    want = canon(address)
    for c in cells:
        if c["address"] and canon(c["address"]) == want:
            return c
    pytest.fail(f"Ячейка {address} не найдена в /api/cells")


@pytest.fixture(scope="session")
def world(api: Api) -> World:
    products = api.products()
    cells = api.cells()
    assert len(products) >= 2, "нужно минимум 2 товара"
    assert len(cells) >= 3, "нужно минимум 3 ячейки"
    code = os.getenv("SW_PRODUCT_CODE")
    product = (next((p for p in products if p["code"] == code), None) if code
               else next((p for p in products if p.get("sku") == "SKU-0001"), products[0]))
    assert product, f"товар с кодом {code} не найден"
    other = next(p for p in products if p["id"] != product["id"])
    cell_a = _find_cell(cells, os.getenv("SW_CELL_A", "А-1-1"))
    cell_b = _find_cell(cells, os.getenv("SW_CELL_B", "А-1-2"))
    spare_addr = os.getenv("SW_SPARE_CELL")
    spare = _find_cell(cells, spare_addr) if spare_addr else cells[-1]
    assert spare["id"] not in (cell_a["id"], cell_b["id"]), "SW_SPARE_CELL совпадает с ячейками сценария"
    return World(api, product, other, cell_a, cell_b, spare)


def unknown_code(api: Api) -> str:
    codes = {p["code"] for p in api.products()}
    code = "0000000000000"
    while code in codes:
        code = str(int(code) + 1).zfill(13)
    return code


def pytest_collection_modifyitems(config, items):
    """Проверки только на чтение — первыми: до тестов, которые меняют остатки."""
    items.sort(key=lambda item: 0 if item.get_closest_marker("readonly") else 1)
