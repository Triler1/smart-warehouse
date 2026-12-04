"""
Двойное нажатие «Подтвердить» (или два телефона одновременно):
из N параллельных подтверждений проходит ровно одно, остаток меняется один раз.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import requests

from conftest import World


def test_parallel_confirmation_applies_once(world: World):
    api, p, cell = world.api, world.product, world.spare_cell
    before = api.stock(p["id"], cell["id"])
    ops_before = len(api.operations())
    tid = api.new_task("putaway", p["id"], 5, None, cell["id"])

    url = f"{api.base}/api/tasks/{tid}/complete"

    def hit(_):
        return requests.post(url, json={"actual_quantity": 5}, timeout=10).status_code

    with ThreadPoolExecutor(max_workers=8) as ex:
        codes = list(ex.map(hit, range(8)))

    assert codes.count(200) == 1, f"коды ответов: {codes}"
    assert all(c == 409 for c in codes if c != 200), f"коды ответов: {codes}"
    assert api.stock(p["id"], cell["id"]) == before + 5
    assert len(api.operations()) == ops_before + 1
