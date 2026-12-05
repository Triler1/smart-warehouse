"""
Обязательный сквозной сценарий жюри (ТЗ, раздел 10):

  Действие                              А-1-1   А-1-2
  Разместить 10 шт.                       10      0
  Переместить 4 шт. в А-1-2                6      4
  Отобрать 3 шт. после проверки кода       6      1
  Попытка отбора 2 шт. из А-1-2            6      1
  Повторное подтверждение задания          6      1

Остатки сравниваются относительно исходных значений (на чистой базе — абсолютные).
"""
from __future__ import annotations

import pytest

from conftest import World, unknown_code, unwrap


@pytest.fixture(scope="module")
def scenario(world: World) -> dict:
    api, p, a, b = world.api, world.product, world.cell_a, world.cell_b
    base_a, base_b = api.stock(p["id"], a["id"]), api.stock(p["id"], b["id"])
    existing_operations = {op["id"] for op in api.operations()}

    def pair() -> tuple[int, int]:
        return api.stock(p["id"], a["id"]) - base_a, api.stock(p["id"], b["id"]) - base_b

    res: dict = {"base": (base_a, base_b)}

    # 1. Размещение 10 шт. в А-1-1: создание задания остатки не меняет
    t1 = api.new_task("putaway", p["id"], 10, None, a["id"])
    res["after_create"] = pair()
    r = api.complete(t1, 10)
    assert r.status_code == 200, r.text
    res["putaway"] = pair()

    # 2. Перемещение 4 шт. А-1-1 → А-1-2
    t2 = api.run("transfer", p, 4, a["id"], b["id"])
    res["transfer"] = pair()

    # 3. Отбор 3 шт. из А-1-2: сначала чужой код, потом неизвестный, потом верный
    t3 = api.new_task("pick", p["id"], 3, b["id"], None)
    res["wrong_code"] = api.complete(t3, 3, world.other_product["code"])
    res["after_wrong_code"] = pair()
    res["unknown_code"] = api.complete(t3, 3, unknown_code(api))
    res["after_unknown_code"] = pair()
    res["task3_status_after_errors"] = api.task(t3)["status"]
    r = api.complete(t3, 3, p["code"])
    assert r.status_code == 200, r.text
    res["pick"] = pair()

    # 4. Попытка отбора сверх остатка (на чистой базе — 2 шт. при остатке 1)
    over_qty = api.stock(p["id"], b["id"]) + 1
    res["over_qty"] = over_qty
    cr = api.create_task("pick", p["id"], over_qty, b["id"], None)
    res["over_create"] = cr
    if cr.status_code in (200, 201):
        body = cr.json()
        tid = int(body.get("task", body)["id"])
        res["over_complete"] = api.complete(tid, over_qty, p["code"])
    res["after_overpick"] = pair()

    # 5. Повторное подтверждение уже выполненного задания отбора
    res["repeat"] = api.complete(t3, 3, p["code"])
    res["repeat_putaway"] = api.complete(t1, 10)
    res["after_repeat"] = pair()

    res["task_ids"] = (t1, t2, t3)
    res["ops"] = [op for op in api.operations() if op["id"] not in existing_operations]
    return res


def test_create_task_does_not_change_stock(scenario):
    assert scenario["after_create"] == (0, 0)


def test_putaway_10_to_a11(scenario):
    assert scenario["putaway"] == (10, 0)


def test_transfer_4_to_a12(scenario):
    assert scenario["transfer"] == (6, 4)


def test_pick_wrong_product_code_rejected(scenario):
    r = scenario["wrong_code"]
    assert r.status_code in (400, 409, 422), f"{r.status_code} {r.text}"
    assert "error" in r.json()
    assert scenario["after_wrong_code"] == (6, 4)


def test_pick_unknown_code_rejected(scenario):
    r = scenario["unknown_code"]
    assert r.status_code in (400, 404, 409, 422), f"{r.status_code} {r.text}"
    assert "error" in r.json()
    assert scenario["after_unknown_code"] == (6, 4)
    assert scenario["task3_status_after_errors"] != "completed"


def test_pick_3_with_correct_code(scenario):
    assert scenario["pick"] == (6, 1)


def test_overpick_rejected(scenario):
    cr = scenario["over_create"]
    if cr.status_code in (200, 201):
        r = scenario["over_complete"]
        assert r.status_code in (409, 422), f"отбор {scenario['over_qty']} шт. принят: {r.status_code} {r.text}"
        assert "error" in r.json()
    else:
        assert cr.status_code in (400, 409, 422), f"{cr.status_code} {cr.text}"
    assert scenario["after_overpick"] == (6, 1)


def test_repeat_confirmation_conflict(scenario):
    for key in ("repeat", "repeat_putaway"):
        r = scenario[key]
        assert r.status_code == 409, f"{key}: {r.status_code} {r.text}"
        assert "error" in r.json()
    assert scenario["after_repeat"] == (6, 1)


def test_journal_has_exactly_three_operations(scenario, world: World):
    ops = scenario["ops"]
    assert len(ops) == 3, f"Ожидалось 3 новые операции, получено {len(ops)}"
    t1, t2, t3 = scenario["task_ids"]
    by_task = {}
    for op in ops:
        by_task.setdefault(int(op["task_id"]), []).append(op)
    for tid in (t1, t2, t3):
        assert len(by_task.get(tid, [])) == 1, f"задание {tid}: операций {len(by_task.get(tid, []))}"
    a, b = world.cell_a["id"], world.cell_b["id"]
    expected = {t1: ("putaway", None, a, 10), t2: ("transfer", a, b, 4), t3: ("pick", b, None, 3)}
    for tid, (typ, src, dst, qty) in expected.items():
        op = by_task[tid][0]
        assert op["type"] == typ
        assert op.get("from_cell_id") == src
        assert op.get("to_cell_id") == dst
        assert int(op["actual_quantity"]) == qty
        assert op.get("created_at"), "в журнале нет времени операции"


def test_tasks_completed(scenario, world: World):
    for tid in scenario["task_ids"]:
        assert world.api.task(tid)["status"] == "completed"


def test_cell_stocks_endpoint_matches(scenario, world: World):
    """То, что покажут карта и голосовой ответ: GET /api/cells/{id}/stocks."""
    api, p = world.api, world.product
    base_a, base_b = scenario["base"]
    for cell, expected in ((world.cell_a, 6 + base_a), (world.cell_b, 1 + base_b)):
        r = api.get(f"/api/cells/{cell['id']}/stocks")
        assert r.status_code == 200, r.text
        rows = unwrap(r.json())
        qty = sum(int(x["quantity"]) for x in rows
                  if x.get("product_id", x.get("product", {}).get("id")) == p["id"])
        assert qty == expected, f"{cell['address']}: {qty} != {expected}"
