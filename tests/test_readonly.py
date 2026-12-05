"""
Проверка демо-базы ТОЛЬКО НА ЧТЕНИЕ — безопасно запускать на базе для защиты:

    SW_API_URL=http://localhost:8080 python -m pytest tests -m readonly -v

Никаких POST-запросов: справочники, остатки, коды товаров, контрольные ячейки.
Тесты с меткой fresh проверяют, что база в исходном состоянии seed.sql
(нет заданий и операций, A-1-1 и A-1-2 пусты). После репетиции они упадут —
это сигнал пересоздать базу: docker compose down -v && docker compose up -d --build.
Пропустить их: SW_SKIP_FRESH=1.
"""
from __future__ import annotations

import os
from pathlib import Path

import pytest

from conftest import World, canon

pytestmark = pytest.mark.readonly

SCENARIO_CODE = os.getenv("SW_PRODUCT_CODE", "2000000000013")  # SKU-0001 «Вода питьевая»
OTHER_CODE = os.getenv("SW_OTHER_CODE", "2000000000022")  # SKU-0002 «Рис длиннозёрный» — «чужой» код для демо
SEED_SQL = Path(os.getenv("SW_SEED_SQL") or Path(__file__).resolve().parents[1] / "backend" / "seed.sql")


@pytest.fixture(scope="module")
def seed() -> dict | None:
    """Ожидаемые данные из backend/seed.sql (без изменения состояния mock)."""
    if not SEED_SQL.is_file():
        return None
    from mock_server import parse_seed_sql

    return parse_seed_sql(SEED_SQL)


def need_seed(seed):
    if seed is None:
        pytest.skip(f"нет {SEED_SQL} — сравнивать не с чем")
    return seed


fresh = pytest.mark.skipif(os.getenv("SW_SKIP_FRESH") == "1", reason="SW_SKIP_FRESH=1")


# ------------------------------ справочники ---------------------------------

def test_catalog_matches_seed(world: World, seed):
    s = need_seed(seed)
    products, cells = world.api.products(), world.api.cells()
    assert len(products) == len(s["products"]), "число товаров не совпадает с seed.sql"
    assert len(cells) == len(s["cells"]), "число ячеек не совпадает с seed.sql"
    assert {p["code"] for p in products} == {p["code"] for p in s["products"]}, "коды товаров отличаются от seed.sql"
    assert {canon(c["address"]) for c in cells} == {canon(c["address"]) for c in s["cells"]}


def test_two_zones_and_unique_addresses(world: World):
    cells = world.api.cells()
    assert len({c["zone"] for c in cells}) >= 2, "по ТЗ нужны две зоны"
    assert len({canon(c["address"]) for c in cells}) == len(cells), "адреса ячеек повторяются"
    assert all(isinstance(c.get("x"), int) and isinstance(c.get("y"), int) for c in cells), "нет координат для карты"


def test_product_codes_unique(world: World):
    codes = [p["code"] for p in world.api.products()]
    assert len(codes) == len(set(codes)), "коды товаров не уникальны — сканер не отличит товары"


def test_scenario_cells_exist(world: World):
    assert canon(world.cell_a["address"]) == canon(os.getenv("SW_CELL_A", "А-1-1"))
    assert canon(world.cell_b["address"]) == canon(os.getenv("SW_CELL_B", "А-1-2"))


# --------------------------- коды для сканирования ---------------------------

@pytest.mark.parametrize("code", [SCENARIO_CODE, OTHER_CODE])
def test_demo_codes_resolve(world: World, code):
    r = world.api.get(f"/api/products/by-code/{code}")
    assert r.status_code == 200, f"код {code} с этикетки не находится: {r.status_code} {r.text}"
    assert r.json()["code"] == code


def test_demo_codes_are_different_products(world: World):
    a = world.api.get(f"/api/products/by-code/{SCENARIO_CODE}").json()
    b = world.api.get(f"/api/products/by-code/{OTHER_CODE}").json()
    assert a["id"] != b["id"], "для проверки «чужого кода» нужны разные товары"


# --------------------------------- остатки ----------------------------------

def test_stocks_consistent(world: World):
    api = world.api
    pids = {p["id"] for p in api.products()}
    cids = {c["id"] for c in api.cells()}
    stocks = api.all_stocks()
    assert all(q >= 0 for q in stocks.values()), "есть отрицательные остатки"
    assert all(p in pids and c in cids for p, c in stocks), "остатки ссылаются на несуществующие товары/ячейки"


def test_cell_view_matches_stocks(world: World):
    """То, что показывают карта и голос (GET /api/cells/{id}/stocks), совпадает с /api/stocks."""
    api = world.api
    stocks = api.all_stocks()
    busy_cells = sorted({c for (_, c) in stocks})[:5] or [world.cell_a["id"]]
    for cid in busy_cells:
        rows = api.get(f"/api/cells/{cid}/stocks").json()
        got = {int(r["product_id"]): int(r["quantity"]) for r in rows if int(r["quantity"]) > 0}
        want = {p: q for (p, c), q in stocks.items() if c == cid}
        assert got == want, f"ячейка {cid}: карта/голос {got} ≠ остатки {want}"


# ------------------------- база в исходном состоянии -------------------------

@fresh
@pytest.mark.fresh
def test_fresh_no_tasks_or_operations(world: World):
    assert world.api.tasks() == [], "в базе уже есть задания — пересоздайте демо-базу"
    assert world.api.operations() == [], "в журнале уже есть операции — пересоздайте демо-базу"


@fresh
@pytest.mark.fresh
def test_fresh_scenario_cells_empty(world: World):
    api, p = world.api, world.product
    for cell in (world.cell_a, world.cell_b):
        assert api.stock(p["id"], cell["id"]) == 0, f"{cell['address']} не пуста — сценарий не даст 10/0 → 6/4 → 6/1"


@fresh
@pytest.mark.fresh
def test_fresh_stocks_match_seed(world: World, seed):
    s = need_seed(seed)
    assert world.api.all_stocks() == {k: v for k, v in s["stocks"].items() if v}, "остатки отличаются от seed.sql"
