"""
Негативные проверки и чтение справочников.
Используется отдельная ячейка (SW_SPARE_CELL), чтобы не задеть сценарий А-1-1 / А-1-2.
Главное правило: любая ошибка не меняет остатки и не пишет операцию в журнал.
"""
from __future__ import annotations

import pytest

from conftest import World, unknown_code, unknown_id

BAD = (400, 404, 409, 422)


@pytest.fixture
def guard(world: World):
    """Снимок остатков и журнала до теста; после — проверка, что ничего не изменилось."""
    api = world.api
    before_stocks, before_ops = api.all_stocks(), len(api.operations())
    yield
    assert api.all_stocks() == before_stocks, "ошибочный запрос изменил остатки"
    assert len(api.operations()) == before_ops, "ошибочный запрос записал операцию"


# ----------------------------- справочники ---------------------------------

def test_products_have_fields(world: World):
    for p in world.api.products():
        assert {"id", "name", "code"} <= p.keys()
        assert isinstance(p["code"], str) and p["code"], "у товара отсутствует code/barcode"
    codes = [p["code"] for p in world.api.products()]
    assert len(codes) == len(set(codes)), "коды товаров не уникальны"


def test_cells_have_fields_and_unique_addresses(world: World):
    cells = world.api.cells()
    for c in cells:
        assert {"id", "address", "zone"} <= c.keys()
        assert isinstance(c["address"], str) and c["address"], "у ячейки отсутствует адрес"
    assert len({c["address"] for c in cells}) == len(cells)


def test_product_by_code(world: World):
    p = world.product
    r = world.api.get(f"/api/products/by-code/{p['code']}")
    assert r.status_code == 200, r.text
    assert r.json()["id"] == p["id"]


def test_product_by_unknown_code_404(world: World):
    r = world.api.get(f"/api/products/by-code/{unknown_code(world.api)}")
    assert r.status_code == 404
    assert "error" in r.json()


def test_unknown_cell_stocks_404(world: World):
    r = world.api.get(f"/api/cells/{unknown_id(world.api.cells())}/stocks")
    assert r.status_code == 404


# --------------------------- создание задания -------------------------------

@pytest.mark.parametrize("qty", [0, -5, 2.5, "3", None])
def test_create_task_bad_quantity(world: World, guard, qty):
    r = world.api.create_task("putaway", world.product["id"], qty, None, world.spare_cell["id"])
    assert r.status_code in (400, 422), f"qty={qty!r}: {r.status_code} {r.text}"
    assert "error" in r.json()


def test_create_task_bad_type(world: World, guard):
    r = world.api.create_task("steal", world.product["id"], 1, None, world.spare_cell["id"])
    assert r.status_code in (400, 422)


def test_create_task_unknown_product(world: World, guard):
    r = world.api.create_task("putaway", unknown_id(world.api.products()), 1, None, world.spare_cell["id"])
    assert r.status_code in BAD


def test_create_task_unknown_cell(world: World, guard):
    r = world.api.create_task("putaway", world.product["id"], 1, None, unknown_id(world.api.cells()))
    assert r.status_code in BAD


def test_create_putaway_without_destination(world: World, guard):
    r = world.api.create_task("putaway", world.product["id"], 1, None, None)
    assert r.status_code in (400, 404, 422)


def test_create_pick_without_source(world: World, guard):
    r = world.api.create_task("pick", world.product["id"], 1, None, None)
    assert r.status_code in (400, 404, 422)


# -------------------------- подтверждение задания ---------------------------

def test_complete_unknown_task_404(world: World, guard):
    max_id = max([int(t["id"]) for t in world.api.tasks()] or [0])
    r = world.api.complete(max_id + 1000, 1)
    assert r.status_code == 404


@pytest.mark.parametrize("qty", [0, -1])
def test_complete_bad_quantity(world: World, qty):
    api = world.api
    tid = api.new_task("putaway", world.product["id"], 1, None, world.spare_cell["id"])
    before = api.all_stocks()
    r = api.complete(tid, qty)
    assert r.status_code in (400, 422), f"{r.status_code} {r.text}"
    assert api.all_stocks() == before
    assert api.task(tid)["status"] != "completed"


def test_pick_requires_scanned_code(world: World):
    api, p, cell = world.api, world.product, world.spare_cell
    api.run("putaway", p, 2, None, cell["id"])
    tid = api.new_task("pick", p["id"], 1, cell["id"], None)
    before = api.all_stocks()
    r = api.complete(tid, 1)  # без scanned_code
    assert r.status_code in (400, 422), f"{r.status_code} {r.text}"
    assert api.all_stocks() == before
    # корректный код — отбор проходит, остаток −1
    r = api.complete(tid, 1, p["code"])
    assert r.status_code == 200, r.text
    assert api.stock(p["id"], cell["id"]) == before.get((p["id"], cell["id"]), 0) - 1


def test_transfer_more_than_stock_rejected(world: World):
    api, p, cell = world.api, world.product, world.spare_cell
    other_cell = next(c for c in api.cells()
                      if c["id"] not in (cell["id"], world.cell_a["id"], world.cell_b["id"]))
    have = api.stock(p["id"], cell["id"])
    before, ops = api.all_stocks(), len(api.operations())
    cr = api.create_task("transfer", p["id"], have + 5, cell["id"], other_cell["id"])
    if cr.status_code in (200, 201):
        body = cr.json()
        r = api.complete(int(body.get("task", body)["id"]), have + 5)
        assert r.status_code in (409, 422), f"{r.status_code} {r.text}"
    else:
        assert cr.status_code in (400, 409, 422)
    assert api.all_stocks() == before
    assert len(api.operations()) == ops


def test_no_negative_stocks(world: World):
    assert all(q >= 0 for q in world.api.all_stocks().values())


def test_operations_unique_per_task(world: World):
    ids = [int(o["task_id"]) for o in world.api.operations() if o.get("task_id") is not None]
    assert len(ids) == len(set(ids)), "в журнале есть дубли операций по одному заданию"


def test_operation_fields(world: World):
    ops = world.api.operations()
    if not ops:
        pytest.skip("журнал пуст")
    for op in ops:
        assert {"type", "actual_quantity", "created_at"} <= op.keys()
        assert op["type"] in ("putaway", "transfer", "pick")
