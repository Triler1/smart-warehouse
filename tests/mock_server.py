"""
Mock REST API по общему контракту ТЗ (только stdlib Python 3.9+).

Нужен, чтобы:
  * гонять pytest, пока backend на Go не готов;
  * desktop/mobile могли разрабатываться без Docker.

Запуск:  python tests/mock_server.py --port 8080
С данными организаторов: python tests/mock_server.py --dataset path/to/data --port 8080
Сброс к начальным данным:  POST /api/_reset  (только mock)

Логика подтверждения повторяет требования к backend:
  * создание задания не меняет остатки;
  * подтверждение атомарно (под блокировкой), повтор → 409, остатки не меняются;
  * отбор сверх остатка → 409; чужой/неизвестный код при pick → 422/404.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

LOCK = threading.Lock()
STATE: dict = {}


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def seed(dataset: str | Path | None = None) -> None:
    """Загрузить набор организаторов или исходный синтетический склад."""
    if dataset is not None:
        seed_dataset(Path(dataset))
        return
    cells = []
    cid = 1
    for zi, zone in enumerate(["А", "Б"]):
        for row in range(1, 4):
            for level in range(1, 5):
                cells.append({"id": cid, "address": f"{zone}-{row}-{level}", "zone": zone,
                              "x": zi * 5 + row, "y": level})
                cid += 1
    names = ["Перчатки нитриловые", "Скотч упаковочный", "Стрейч-плёнка", "Короб 40x30x30",
             "Маркер перманентный", "Этикетка 58x40", "Батарейка AA", "Лента сигнальная",
             "Пакет ZIP 20x30", "Нож канцелярский", "Пломба номерная", "Паллетная бирка"]
    products = [{"id": i + 1, "name": n, "code": f"46000000{i + 1:05d}"} for i, n in enumerate(names)]
    STATE.clear()
    STATE.update(cells=cells, products=products, stocks={}, tasks=[], operations=[],
                 next_task=1, next_op=1)
    # Немного начальных остатков в зоне Б, ячейки А-1-1 и А-1-2 пустые (для сценария)
    STATE["stocks"][(3, 15)] = 20
    STATE["stocks"][(5, 20)] = 7


def seed_dataset(directory: Path) -> None:
    """CSV организаторов с полями и строковыми ID из backend/models.go."""
    if not (directory / "products.csv").is_file() and (directory / "data").is_dir():
        directory = directory / "data"

    def rows(filename: str) -> list[dict]:
        with (directory / filename).open(encoding="utf-8-sig", newline="") as source:
            return list(csv.DictReader(source))

    products = [
        {"id": row["product_id"], "sku": row["sku"], "name": row["product_name"],
         "barcode": row["barcode"], "category": row["category"], "unit": row["unit"]}
        for row in rows("products.csv")
    ]
    cells = [
        {"id": row["location_id"], "zone": row["zone"], "aisle": int(row["aisle"]),
         "rack": int(row["rack"]), "level": int(row["level"]),
         "location_type": row["location_type"], "capacity": int(row["capacity_units"])}
        for row in rows("locations.csv")
    ]
    product_ids = {product["id"] for product in products}
    cell_ids = {cell["id"] for cell in cells}
    if len(product_ids) != len(products) or len({p["barcode"] for p in products}) != len(products):
        raise ValueError("В products.csv есть повторные идентификаторы или коды")
    if len(cell_ids) != len(cells):
        raise ValueError("В locations.csv есть повторные адреса")
    stocks = {}
    for row in rows("inventory_initial.csv"):
        product_id, cell_id, quantity = row["product_id"], row["location_id"], int(row["quantity"])
        if product_id not in product_ids or cell_id not in cell_ids or quantity < 0:
            raise ValueError("Некорректная запись в inventory_initial.csv")
        key = (product_id, cell_id)
        stocks[key] = stocks.get(key, 0) + quantity

    STATE.clear()
    STATE.update(cells=cells, products=products, stocks=stocks, tasks=[], operations=[],
                 next_task=1, next_op=1)


def barcode(product):
    return product.get("barcode") or product.get("code")


def address(cell):
    return (cell.get("address") or str(cell["id"])) if cell else None


def cell_by_id(cid):
    return next((c for c in STATE["cells"] if c["id"] == cid), None)


def product_by_id(pid):
    return next((p for p in STATE["products"] if p["id"] == pid), None)


def is_pos_int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and v > 0


class Handler(BaseHTTPRequestHandler):
    server_version = "SmartWarehouseMock/1.0"

    def log_message(self, fmt, *args):  # тише
        pass

    # --- helpers ---
    def send(self, code: int, body) -> None:
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def err(self, code: int, msg: str) -> None:
        self.send(code, {"error": msg})

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if not n:
            return {}
        try:
            return json.loads(self.rfile.read(n))
        except json.JSONDecodeError:
            return None

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    # --- GET ---
    def do_GET(self):
        path = self.path.split("?")[0].rstrip("/")
        with LOCK:
            if path == "/api/products":
                return self.send(200, STATE["products"])
            if path == "/api/cells":
                return self.send(200, STATE["cells"])
            if path == "/api/stocks":
                return self.send(200, [{"product_id": p, "cell_id": c, "quantity": q}
                                       for (p, c), q in STATE["stocks"].items()])
            if path == "/api/tasks":
                return self.send(200, STATE["tasks"])
            if path == "/api/operations":
                return self.send(200, STATE["operations"])
            m = re.fullmatch(r"/api/cells/([^/]+)/stocks", path)
            if m:
                requested_id = unquote(m.group(1))
                cell = next((c for c in STATE["cells"] if str(c["id"]) == requested_id), None)
                if not cell:
                    return self.err(404, "Ячейка не найдена")
                out = []
                for (p, c), q in STATE["stocks"].items():
                    if c == cell["id"] and q > 0:
                        pr = product_by_id(p)
                        line = {"product_id": p, "name": pr["name"], "quantity": q}
                        for field in ("code", "barcode", "sku"):
                            if field in pr:
                                line[field] = pr[field]
                        out.append(line)
                return self.send(200, out)
            m = re.fullmatch(r"/api/products/by-code/(.+)", path)
            if m:
                code = unquote(m.group(1))
                p = next((p for p in STATE["products"] if barcode(p) == code), None)
                return self.send(200, p) if p else self.err(404, "Товар с таким кодом не найден")
        self.err(404, "Маршрут не найден")

    # --- POST ---
    def do_POST(self):
        path = self.path.split("?")[0].rstrip("/")
        data = self.body()
        if data is None:
            return self.err(400, "Некорректный JSON")
        with LOCK:
            if path == "/api/_reset":
                seed(self.server.dataset)
                return self.send(200, {"ok": True})
            if path == "/api/tasks":
                return self.create_task(data)
            m = re.fullmatch(r"/api/tasks/(\d+)/complete", path)
            if m:
                return self.complete(int(m.group(1)), data)
        self.err(404, "Маршрут не найден")

    def create_task(self, d):
        t = d.get("type")
        if t not in ("putaway", "transfer", "pick"):
            return self.err(400, "type: ожидается putaway, transfer или pick")
        if not is_pos_int(d.get("planned_quantity")):
            return self.err(400, "planned_quantity: нужно положительное целое число")
        if not product_by_id(d.get("product_id")):
            return self.err(404, "Товар не найден")
        src, dst = d.get("from_cell_id"), d.get("to_cell_id")
        need_src, need_dst = t in ("transfer", "pick"), t in ("putaway", "transfer")
        if need_src and not cell_by_id(src):
            return self.err(404 if src is not None else 400, "Ячейка-источник не найдена")
        if need_dst and not cell_by_id(dst):
            return self.err(404 if dst is not None else 400, "Ячейка-назначение не найдена")
        if t == "transfer" and src == dst:
            return self.err(400, "Источник и назначение совпадают")
        task = {"id": STATE["next_task"], "type": t, "product_id": d["product_id"],
                "from_cell_id": src if need_src else None, "to_cell_id": dst if need_dst else None,
                "planned_quantity": d["planned_quantity"], "status": "pending",
                "created_at": now(), "completed_at": None}
        STATE["next_task"] += 1
        STATE["tasks"].append(task)
        self.send(201, task)

    def complete(self, tid, d):
        task = next((t for t in STATE["tasks"] if t["id"] == tid), None)
        if not task:
            return self.err(404, "Задание не найдено")
        if task["status"] == "completed":
            return self.err(409, "Задание уже выполнено")
        qty = d.get("actual_quantity")
        if not is_pos_int(qty):
            return self.err(400, "actual_quantity: нужно положительное целое число")
        pid = task["product_id"]
        if task["type"] == "pick":
            code = d.get("scanned_code")
            if not code:
                return self.err(400, "scanned_code обязателен для отбора")
            p = next((p for p in STATE["products"] if barcode(p) == code), None)
            if not p:
                return self.err(404, "Неизвестный код товара")
            if p["id"] != pid:
                return self.err(422, f"Код принадлежит другому товару: {p['name']}")
        src, dst = task["from_cell_id"], task["to_cell_id"]
        st = STATE["stocks"]
        if src is not None and st.get((pid, src), 0) < qty:
            return self.err(409, f"Недостаточно товара в ячейке: доступно {st.get((pid, src), 0)}")
        # проводка (атомарно под LOCK)
        if src is not None:
            st[(pid, src)] -= qty
        if dst is not None:
            st[(pid, dst)] = st.get((pid, dst), 0) + qty
        task["status"] = "completed"
        task["completed_at"] = now()
        op = {"id": STATE["next_op"], "task_id": tid, "type": task["type"], "product_id": pid,
              "from_cell_id": src, "to_cell_id": dst,
              "from_address": address(cell_by_id(src)),
              "to_address": address(cell_by_id(dst)),
              "actual_quantity": qty, "created_at": now()}
        STATE["next_op"] += 1
        STATE["operations"].append(op)
        self.send(200, {"task": task, "operation": op})


def make_server(host: str = "127.0.0.1", port: int = 8080, dataset: str | Path | None = None) -> ThreadingHTTPServer:
    seed(dataset)
    server = ThreadingHTTPServer((host, port), Handler)
    server.dataset = dataset
    return server


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--dataset", type=Path, help="Путь к папке data/ набора организаторов")
    a = ap.parse_args()
    srv = make_server(a.host, a.port, a.dataset)
    print(f"Mock API: http://{a.host}:{a.port}/api  (Ctrl+C — остановить)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
