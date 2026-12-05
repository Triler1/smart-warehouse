"""
Этикетки для демонстрации: товары и ячейки (Code 128 + QR), PDF A4 для печати.

Источник данных (по приоритету):
  --json FILE   JSON {"products": [...], "cells": [...]} или файл со списком товаров
  --csv FILE    CSV товаров с колонками name,code (разделитель , или ;)
  иначе         живой API: --api http://localhost:8080 (GET /api/products, /api/cells)
  --seed-sql F  backend/seed.sql с данными организаторов (без запуска сервера)
  --mock        встроенный mock (tests/mock_server.py; seed.sql, если он есть в репозитории)

Примеры:
  pip install reportlab requests
  python tests/tools/make_labels.py --api http://localhost:8080 -o docs/labels.pdf
  python tests/tools/make_labels.py --csv data/products.csv --no-cells
  python tests/tools/make_labels.py --seed-sql backend/seed.sql -o docs/labels.pdf
  python tests/tools/make_labels.py --seed-sql backend/seed.sql --cells-only --cell A-1-1 --cell A-1-2
  python tests/tools/make_labels.py --mock -o labels-sample.pdf

Код на этикетке — ровно поле barcode/code товара, поэтому сканер
вернёт строку, которую принимает GET /api/products/by-code/{code}.
Code 128 кодирует любую строку; QR продублирован на случай, если сканер настроен только на QR.
Для ячеек в QR и Code 128 записан адрес из справочника (например, A-1-1).
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from pathlib import Path

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode import code128, qr
from reportlab.graphics.shapes import Drawing
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "C:/Windows/Fonts/segoeui.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
]


def register_font() -> str:
    """Шрифт с кириллицей; без него reportlab печатает квадратики."""
    for path in [os.getenv("LABEL_FONT", "")] + FONT_CANDIDATES:
        if path and Path(path).exists():
            pdfmetrics.registerFont(TTFont("LabelFont", path))
            return "LabelFont"
    print("ВНИМАНИЕ: не найден шрифт с кириллицей, задайте LABEL_FONT=путь/к/шрифту.ttf", file=sys.stderr)
    return "Helvetica"


# ------------------------------ источники данных ------------------------------

def unwrap(body):
    if isinstance(body, list):
        return body
    if isinstance(body, dict):
        for k in ("items", "data", "products", "cells"):
            if isinstance(body.get(k), list):
                return body[k]
    return []


def load_api(base: str) -> tuple[list[dict], list[dict]]:
    import requests

    base = base.rstrip("/")
    products = unwrap(requests.get(f"{base}/api/products", timeout=10).json())
    cells = unwrap(requests.get(f"{base}/api/cells", timeout=10).json())
    return products, cells


def load_mock() -> tuple[list[dict], list[dict]]:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import mock_server

    mock_server.seed(seed_sql=mock_server.default_seed_sql())
    return mock_server.STATE["products"], mock_server.STATE["cells"]


def load_seed_sql(path: str) -> tuple[list[dict], list[dict]]:
    """Товары и ячейки прямо из backend/seed.sql — без запуска сервера."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import mock_server

    mock_server.seed_from_sql(Path(path))
    return mock_server.STATE["products"], mock_server.STATE["cells"]


def load_json(path: str) -> tuple[list[dict], list[dict]]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, list):
        return data, []
    return unwrap(data.get("products", [])), unwrap(data.get("cells", []))


def load_csv(path: str) -> list[dict]:
    text = Path(path).read_text(encoding="utf-8-sig")
    dialect = csv.Sniffer().sniff(text.splitlines()[0], delimiters=",;\t")
    rows = list(csv.DictReader(text.splitlines(), dialect=dialect))
    out = []
    for r in rows:
        low = {k.strip().lower(): (v or "").strip() for k, v in r.items() if k}
        name = low.get("product_name") or low.get("name") or low.get("наименование") or low.get("товар")
        code = low.get("code") or low.get("код") or low.get("barcode") or low.get("штрихкод")
        if name and code:
            out.append({"name": name, "code": code})
    return out


# ---------------------------------- рисование ---------------------------------

def draw_qr(c: canvas.Canvas, value: str, x: float, y: float, size: float) -> None:
    w = qr.QrCodeWidget(value, barLevel="M")
    b = w.getBounds()
    d = Drawing(size, size, transform=[size / (b[2] - b[0]), 0, 0, size / (b[3] - b[1]), 0, 0])
    d.add(w)
    renderPDF.draw(d, c, x, y)


def fit_text(c: canvas.Canvas, text: str, font: str, size: float, max_w: float) -> tuple[str, float]:
    while size > 6 and c.stringWidth(text, font, size) > max_w:
        size -= 0.5
    while c.stringWidth(text, font, size) > max_w and len(text) > 4:
        text = text[:-2] + "…"
    return text, size


def product_pages(c: canvas.Canvas, products: list[dict], font: str) -> None:
    """3 × 7 этикеток 70 × 42 мм на листе A4."""
    cols, rows = 3, 7
    lw, lh = 70 * mm, 42 * mm
    x0 = (A4[0] - cols * lw) / 2
    y0 = A4[1] - (A4[1] - rows * lh) / 2
    for i, p in enumerate(products):
        if i and i % (cols * rows) == 0:
            c.showPage()
        k = i % (cols * rows)
        x = x0 + (k % cols) * lw
        y = y0 - (k // cols + 1) * lh
        c.setLineWidth(0.3)
        c.setDash(2, 2)
        c.rect(x, y, lw, lh)
        c.setDash()
        pad = 3 * mm
        name, fs = fit_text(c, str(p["name"]), font, 9, lw - 2 * pad)
        c.setFont(font, fs)
        c.drawString(x + pad, y + lh - pad - fs, name)
        code = str(p.get("barcode") or p["code"])
        # Code 128
        bc = code128.Code128(code, barHeight=14 * mm, barWidth=0.33 * mm, humanReadable=False, quiet=False)
        bw = min(bc.width, lw - 2 * pad - 20 * mm)
        if bc.width > bw:
            bc = code128.Code128(code, barHeight=14 * mm, barWidth=0.33 * mm * bw / bc.width,
                                 humanReadable=False, quiet=False)
        bc.drawOn(c, x + pad, y + 9 * mm)
        c.setFont(font, 8)
        sku = str(p.get("sku") or "")
        # артикул различает товары с одинаковым названием («Вода питьевая» ×3)
        c.drawString(x + pad, y + 4 * mm, f"{code}   {sku}" if sku else code)
        # QR справа
        draw_qr(c, code, x + lw - pad - 19 * mm, y + 4 * mm, 19 * mm)
    c.showPage()


def cell_pages(c: canvas.Canvas, cells: list[dict], font: str) -> None:
    """2 × 5 этикеток ячеек 95 × 52 мм: крупный адрес + два сканируемых кода."""
    cols, rows = 2, 5
    lw, lh = 95 * mm, 52 * mm
    x0 = (A4[0] - cols * lw) / 2
    y0 = A4[1] - (A4[1] - rows * lh) / 2
    for i, cell in enumerate(cells):
        if i and i % (cols * rows) == 0:
            c.showPage()
        k = i % (cols * rows)
        x = x0 + (k % cols) * lw
        y = y0 - (k // cols + 1) * lh
        c.setLineWidth(0.3)
        c.setDash(2, 2)
        c.rect(x, y, lw, lh)
        c.setDash()
        addr = str(cell.get("address") or cell["id"])
        label, fs = fit_text(c, addr, font, 23, lw - 8 * mm)
        c.setFont(font, fs)
        c.drawCentredString(x + lw / 2, y + lh - 11 * mm, label)
        # Code 128 поддерживает ASCII-адреса. Для других адресов сохраняем QR без потерь.
        if addr.isascii():
            pad = 4 * mm
            qr_size = 29 * mm
            qr_x = x + lw - pad - qr_size
            draw_qr(c, addr, qr_x, y + 5 * mm, qr_size)
            max_width = qr_x - x - 2 * pad
            bc = code128.Code128(addr, barHeight=18 * mm, barWidth=0.33 * mm, humanReadable=False)
            if bc.width > max_width:
                bc = code128.Code128(addr, barHeight=18 * mm, barWidth=0.33 * mm * max_width / bc.width, humanReadable=False)
            bc.drawOn(c, x + pad + max(0, (max_width - bc.width) / 2), y + 9 * mm)
            c.setFont(font, 8)
            c.drawCentredString(x + pad + max_width / 2, y + 5 * mm, "Code 128")
        else:
            draw_qr(c, addr, x + (lw - 29 * mm) / 2, y + 5 * mm, 29 * mm)
    c.showPage()


def main() -> None:
    ap = argparse.ArgumentParser(description="PDF с этикетками товаров и ячеек")
    src = ap.add_mutually_exclusive_group()
    src.add_argument("--api", default=os.getenv("SW_API_URL", "http://localhost:8080"))
    src.add_argument("--mock", action="store_true")
    src.add_argument("--json")
    src.add_argument("--csv")
    src.add_argument("--seed-sql", help="backend/seed.sql с данными организаторов")
    ap.add_argument("-o", "--out", default="labels.pdf")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--no-cells", action="store_true", help="не печатать этикетки ячеек")
    mode.add_argument("--cells-only", action="store_true", help="печать только этикеток ячеек")
    ap.add_argument("--cell", action="append", default=[], help="адрес ячейки для печати (можно повторять)")
    a = ap.parse_args()

    if a.seed_sql:
        products, cells = load_seed_sql(a.seed_sql)
    elif a.mock:
        products, cells = load_mock()
    elif a.json:
        products, cells = load_json(a.json)
    elif a.csv:
        products, cells = load_csv(a.csv), []
    else:
        products, cells = load_api(a.api)
    if a.cell:
        if a.no_cells:
            ap.error("--cell нельзя использовать с --no-cells")
        addresses = {addr.strip().upper() for addr in a.cell}
        cells = [cell for cell in cells if str(cell.get("address") or cell["id"]).upper() in addresses]
        missing = addresses - {str(cell.get("address") or cell["id"]).upper() for cell in cells}
        if missing:
            sys.exit("Не найдены ячейки: " + ", ".join(sorted(missing)))
    if not products and not a.cells_only:
        sys.exit("Нет товаров: проверьте источник данных")
    if a.cells_only and not cells:
        sys.exit("Нет ячеек: проверьте источник данных")

    font = register_font()
    c = canvas.Canvas(a.out, pagesize=A4)
    c.setTitle("Smart WareHouse — этикетки")
    if not a.cells_only:
        product_pages(c, products, font)
    if cells and not a.no_cells:
        cell_pages(c, cells, font)
    c.save()
    print(f"Готово: {a.out} — товаров {0 if a.cells_only else len(products)}, ячеек {0 if a.no_cells else len(cells)}")


if __name__ == "__main__":
    main()
