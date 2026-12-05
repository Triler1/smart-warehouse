"""
Mock REST API по общему контракту ТЗ (только stdlib Python 3.9+).

Нужен, чтобы:
  * гонять pytest, пока backend на Go не готов;
  * desktop/mobile могли разрабатываться без Docker.

Запуск:  python tests/mock_server.py --port 8080
  По умолчанию берутся данные организаторов из backend/seed.sql (как в Go-backend:
  целые ID, поля code/address/x/y/sku/unit, те же коды ошибок). Если файла нет —
  синтетический склад. Явно: --seed-sql backend/seed.sql или --synthetic.
CSV организаторов (строковые ID): python tests/mock_server.py --dataset path/to/data --port 8080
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


REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SEED_SQL = REPO_ROOT / "backend" / "seed.sql"


def default_seed_sql() -> Path | None:
    """SW_SEED_SQL или backend/seed.sql из репозитория (если есть)."""
    import os

    env = os.getenv("SW_SEED_SQL")
    if env:
        return Path(env)
    return DEFAULT_SEED_SQL if DEFAULT_SEED_SQL.is_file() else None


def seed(dataset: str | Path | None = None, seed_sql: str | Path | None = None) -> None:
    """Загрузить seed.sql backend, CSV организаторов или синтетический склад."""
    if seed_sql is not None:
        seed_from_sql(Path(seed_sql))
        return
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


def _sql_values(text: str) -> list[list]:
    """Разобрать VALUES (...), (...) из INSERT: строки в '...', целые, NULL."""
    rows: list[list] = []
    i, n = 0, len(text)
    while i < n:
        if text[i] != "(":
            i += 1
            continue
        i += 1
        row: list = []
        while i < n and text[i] != ")":
            ch = text[i]
            if ch == "'":
                j, buf = i + 1, []
                while j < n:
                    if text[j] == "'" and j + 1 < n and text[j + 1] == "'":
                        buf.append("'")
                        j += 2
                    elif text[j] == "'":
                        break
                    else:
                        buf.append(text[j])
                        j += 1
                row.append("".join(buf))
                i = j + 1
            elif ch in ", \t\n\r":
                i += 1
            else:
                m = re.match(r"-?\d+|NULL|null|TRUE|FALSE|true|false", text[i:])
                if not m:
                    raise ValueError(f"seed.sql: не разобрано значение около: {text[i:i + 30]!r}")
                tok = m.group(0)
                row.append(None if tok.lower() == "null" else
                           (tok.lower() == "true") if tok.lower() in ("true", "false") else int(tok))
                i += len(tok)
        rows.append(row)
        i += 1
    return rows


def parse_seed_sql(path: Path) -> dict:
    """Разобрать backend/seed.sql: ID = порядковый номер строки (serial), как в PostgreSQL.
    Возвращает {products, cells, stocks}; глобальное состояние mock не трогает."""
    tables: dict[str, list[dict]] = {"products": [], "cells": [], "stocks": []}
    insert = re.compile(r"INSERT\s+INTO\s+(\w+)\s*\(([^)]*)\)\s*VALUES\s*(.*?);\s*$",
                        re.IGNORECASE | re.DOTALL | re.MULTILINE)
    text = path.read_text(encoding="utf-8")
    for m in insert.finditer(text):
        table = m.group(1).lower()
        if table not in tables:
            continue
        cols = [c.strip() for c in m.group(2).split(",")]
        for values in _sql_values(m.group(3)):
            tables[table].append(dict(zip(cols, values)))
    products = []
    for i, r in enumerate(tables["products"], start=1):
        products.append({"id": r.get("id", i), "name": r["name"], "code": r["code"],
                         "sku": r.get("sku") or "", "category": r.get("category") or "",
                         "unit": r.get("unit") or ""})
    cells = []
    for i, r in enumerate(tables["cells"], start=1):
        cells.append({"id": r.get("id", i), "address": r["address"], "zone": r["zone"],
                      "x": r.get("x", 0), "y": r.get("y", 0), "capacity": r.get("capacity") or 0,
                      "location_type": r.get("location_type") or ""})
    pids, cids = {p["id"] for p in products}, {c["id"] for c in cells}
    stocks = {}
    for r in tables["stocks"]:
        key = (r["product_id"], r["cell_id"])
        if key[0] not in pids or key[1] not in cids or r["quantity"] < 0:
            raise ValueError(f"seed.sql: некорректный остаток {r}")
        stocks[key] = stocks.get(key, 0) + r["quantity"]
    if not products or not cells:
        raise ValueError(f"seed.sql: не найдены товары или ячейки в {path}")
    return {"products": products, "cells": cells, "stocks": stocks}


def seed_from_sql(path: Path) -> None:
    """Загрузить склад mock из backend/seed.sql."""
    data = parse_seed_sql(path)
    products, cells, stocks = data["products"], data["cells"], data["stocks"]
    STATE.clear()
    STATE.update(cells=cells, products=products, stocks=stocks, tasks=[], operations=[],
                 next_task=1, next_op=1, mode="backend", source=str(path))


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
                if STATE.get("mode") == "backend":
                    for (p, c), q in sorted(STATE["stocks"].items()):
                        if c == cell["id"]:
                            out.append({"product_id": p, "name": product_by_id(p)["name"], "quantity": q})
                    return self.send(200, out)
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
                seed(self.server.dataset, self.server.seed_sql)
                return self.send(200, {"ok": True})
            if path == "/api/tasks":
                return self.create_task(data)
            m = re.fullmatch(r"/api/tasks/(\d+)/complete", path)
            if m:
                return self.complete(int(m.group(1)), data)
        self.err(404, "Маршрут не найден")

    def create_task(self, d):
        # порядок проверок как в backend/handlers.go
        t = d.get("type")
        if t not in ("putaway", "transfer", "pick"):
            return self.err(400, "неверный тип задания")
        pid = d.get("product_id")
        if pid is None or pid == "" or (isinstance(pid, int) and pid <= 0) or isinstance(pid, (bool, float)):
            return self.err(400, "product_id обязателен")
        if not is_pos_int(d.get("planned_quantity")):
            return self.err(400, "planned_quantity должен быть положительным")
        src, dst = d.get("from_cell_id"), d.get("to_cell_id")
        need_src, need_dst = t in ("transfer", "pick"), t in ("putaway", "transfer")
        if t == "putaway" and dst is None:
            return self.err(400, "для размещения нужна целевая ячейка")
        if t == "pick" and src is None:
            return self.err(400, "для отбора нужна исходная ячейка")
        if t == "transfer" and (src is None or dst is None):
            return self.err(400, "для перемещения нужны обе ячейки")
        if t == "transfer" and src == dst:
            return self.err(400, "ячейки источника и назначения должны различаться")
        if not product_by_id(pid):
            return self.err(404, "товар не найден")
        if need_src and not cell_by_id(src):
            return self.err(404, "ячейка не найдена")
        if need_dst and not cell_by_id(dst):
            return self.err(404, "ячейка не найдена")
        task = {"id": STATE["next_task"], "type": t, "product_id": d["product_id"],
                "from_cell_id": src if need_src else None, "to_cell_id": dst if need_dst else None,
                "planned_quantity": d["planned_quantity"], "status": "pending",
                "created_at": now(), "completed_at": None}
        STATE["next_task"] += 1
        STATE["tasks"].append(task)
        self.send(201, task)

    def complete(self, tid, d):
        # порядок проверок как в backend/handlers.go
        qty = d.get("actual_quantity")
        if not is_pos_int(qty):
            return self.err(400, "actual_quantity должен быть положительным")
        task = next((t for t in STATE["tasks"] if t["id"] == tid), None)
        if not task:
            return self.err(404, "задание не найдено")
        if task["status"] == "completed":
            return self.err(409, "задание уже выполнено")
        pid = task["product_id"]
        if task["type"] == "pick":
            code = d.get("scanned_code")
            if not code:
                return self.err(400, "для отбора нужен scanned_code")
            p = next((p for p in STATE["products"] if barcode(p) == code), None)
            if not p:
                return self.err(404, "код не найден")
            if p["id"] != pid:
                return self.err(422, "код не соответствует товару задания")
        src, dst = task["from_cell_id"], task["to_cell_id"]
        st = STATE["stocks"]
        if src is not None and st.get((pid, src), 0) < qty:
            return self.err(409, "недостаточно товара в ячейке")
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
        if STATE.get("mode") == "backend":
            op.pop("from_address", None)
            op.pop("to_address", None)
        STATE["next_op"] += 1
        STATE["operations"].append(op)
        self.send(200, {"task": task, "operation": op})


_AUTO = object()


def make_server(host: str = "127.0.0.1", port: int = 8080, dataset: str | Path | None = None,
                seed_sql=_AUTO) -> ThreadingHTTPServer:
    """seed_sql: путь к seed.sql; по умолчанию — SW_SEED_SQL или backend/seed.sql; None — без него."""
    if seed_sql is _AUTO:
        seed_sql = None if dataset is not None else default_seed_sql()
    seed(dataset, seed_sql)
    server = ThreadingHTTPServer((host, port), Handler)
    server.dataset = dataset
    server.seed_sql = seed_sql
    return server


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--dataset", type=Path, help="Путь к папке data/ набора организаторов (CSV)")
    ap.add_argument("--seed-sql", type=Path, help="seed.sql backend (по умолчанию backend/seed.sql)")
    ap.add_argument("--synthetic", action="store_true", help="синтетический склад вместо seed.sql")
    a = ap.parse_args()
    sql = None if a.synthetic else (a.seed_sql if a.seed_sql else _AUTO)
    srv = make_server(a.host, a.port, a.dataset, sql)
    src = STATE.get("source") or ("CSV " + str(a.dataset) if a.dataset else "синтетические данные")
    print(f"Mock API: http://{a.host}:{a.port}/api  — {src}: товаров {len(STATE['products'])}, "
          f"ячеек {len(STATE['cells'])}  (Ctrl+C — остановить)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
