"""
Прогон тестов с отчётом для презентации и сдачи.

    python tests/run_report.py                       # на mock с seed.sql
    python tests/run_report.py --api http://localhost:8080   # на настоящем backend (тестовая база!)
    python tests/run_report.py --readonly --api http://localhost:8080   # только чтение — можно на демо-базе

В tests/reports/ появятся:
    junit.xml   — машиночитаемый отчёт (JUnit)
    pytest.txt  — полный вывод pytest -v
    summary.md  — таблица для слайда: группы проверок, пройдено/всего, упавшие тесты
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path

TESTS = Path(__file__).resolve().parent
REPORTS = TESTS / "reports"

GROUPS = {
    "test_readonly": "Демо-база и справочники (только чтение)",
    "test_scenario": "Сквозной сценарий жюри 10/0 → 6/4 → 6/1",
    "test_validation": "Валидация и защита остатков",
    "test_concurrency": "Параллельное подтверждение",
}


def run(args: argparse.Namespace) -> int:
    REPORTS.mkdir(exist_ok=True)
    env = dict(os.environ)
    if args.api:
        env.pop("SW_USE_MOCK", None)
        env["SW_API_URL"] = args.api
    else:
        env["SW_USE_MOCK"] = "1"
    cmd = [sys.executable, "-m", "pytest", str(TESTS), "-v", "-p", "no:cacheprovider",
           f"--junitxml={REPORTS / 'junit.xml'}", "-o", "junit_family=xunit2"]
    if args.readonly:
        cmd += ["-m", "readonly"]
    proc = subprocess.run(cmd, env=env, capture_output=True, text=True, encoding="utf-8")
    (REPORTS / "pytest.txt").write_text(proc.stdout + proc.stderr, encoding="utf-8")
    return proc.returncode


def summarize(args: argparse.Namespace, code: int) -> str:
    junit = REPORTS / "junit.xml"
    if not junit.is_file():
        return f"pytest завершился с кодом {code} без отчёта — см. {REPORTS / 'pytest.txt'}"
    root = ET.parse(junit).getroot()
    stats: dict[str, list[int]] = {}
    failed: list[str] = []
    for case in root.iter("testcase"):
        module = case.get("classname", "").split(".")[-1]
        group = stats.setdefault(module, [0, 0, 0])  # пройдено, всего, пропущено
        bad = case.find("failure") is not None or case.find("error") is not None
        skipped = case.find("skipped") is not None
        group[1] += 1
        if skipped:
            group[2] += 1
        elif not bad:
            group[0] += 1
        else:
            failed.append(f"{module}::{case.get('name')}")
    target = args.api or "mock (backend/seed.sql)"
    total_ok = sum(v[0] for v in stats.values())
    total = sum(v[1] - v[2] for v in stats.values())
    lines = [
        "# Результаты автотестов Smart Warehouse",
        "",
        f"Дата: {datetime.now():%d.%m.%Y %H:%M} · Сервер: {target}" + (" · только чтение" if args.readonly else ""),
        "",
        "| Группа проверок | Пройдено |",
        "|---|---:|",
    ]
    order = [m for m in GROUPS if m in stats] + sorted(m for m in stats if m not in GROUPS)
    for module in order:
        ok, all_, skipped = stats[module]
        lines.append(f"| {GROUPS.get(module, module)} | {ok} / {all_ - skipped}" + (f" (пропущено {skipped})" if skipped else "") + " |")
    lines += [f"| **Итого** | **{total_ok} / {total}** |", ""]
    if failed:
        lines += ["## Упавшие тесты", ""] + [f"- `{f}`" for f in failed] + [""]
    else:
        lines += ["Все проверки пройдены: ошибки сканирования, отбор сверх остатка и повторное "
                  "подтверждение не меняют остатки и журнал.", ""]
    text = "\n".join(lines)
    (REPORTS / "summary.md").write_text(text, encoding="utf-8")
    return text


def main() -> int:
    ap = argparse.ArgumentParser(description="pytest + отчёт в tests/reports/")
    ap.add_argument("--api", help="адрес backend (без него — встроенный mock с seed.sql)")
    ap.add_argument("--readonly", action="store_true", help="только проверки на чтение (pytest -m readonly)")
    args = ap.parse_args()
    code = run(args)
    print(summarize(args, code))
    print(f"\nОтчёты: {REPORTS}")
    return code


if __name__ == "__main__":
    sys.exit(main())
