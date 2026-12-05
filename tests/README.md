# Автотесты API (`tests/`)

Python + pytest + requests. Проверяют контракт REST API и правила учёта из ТЗ.

| Файл | Что проверяет |
|---|---|
| `test_scenario.py` | Сквозной сценарий жюри: 10/0 → 6/4 → 6/1; чужой и неизвестный код при отборе; отбор сверх остатка; повторное подтверждение; журнал (ровно 3 операции, тип, адреса, количество, время); `GET /api/cells/{id}/stocks` (данные для карты и голоса) |
| `test_validation.py` | Отрицательное/нулевое/дробное количество, неизвестный товар/ячейка/задание, отбор без кода, перемещение сверх остатка, отсутствие отрицательных остатков и дублей в журнале. После каждой ошибки остатки и журнал не меняются |
| `test_concurrency.py` | 8 параллельных подтверждений одного задания: проходит ровно одно, остальные 409 |
| `test_readonly.py` | **Только чтение** — проверка демо-базы перед защитой: справочник совпадает с `seed.sql`, коды с этикеток находятся, остатки согласованы, карта/голос показывают то же, что `/api/stocks`; метка `fresh` — база в исходном состоянии |
| `run_report.py` | Прогон с отчётом в `tests/reports/`: `junit.xml`, `pytest.txt`, `summary.md` (таблица для слайда) |
| `tools/make_labels.py` | PDF этикеток для печати: товары (Code 128 + QR) и ячейки (QR с адресом) |
| `mock_server.py` | Mock API по контракту (только stdlib) — для тестов и для фронтенда без backend |

## Запуск

```bash
pip install -r tests/requirements.txt
```

**На mock (без backend и Docker):**

```bash
SW_USE_MOCK=1 python -m pytest tests          # Windows PowerShell: $env:SW_USE_MOCK=1; python -m pytest tests
```

Mock по умолчанию загружает данные организаторов из `backend/seed.sql` (100 товаров, 40 ячеек
`A-1-1 … B-1-20`) и отвечает так же, как Go-backend: целые ID, поля `code`, `address`, `x`, `y`, `sku`, `unit`,
те же коды и тексты ошибок, `{task, operation}` в ответе подтверждения. Если `backend/seed.sql` в ветке нет,
укажите путь явно: `SW_SEED_SQL=путь/к/seed.sql`. Без него mock берёт синтетический склад.
Товар сценария — `SKU-0001` «Вода питьевая» (код `2000000000013`); ячейки `A-1-1` и `A-1-2` в seed пустые,
поэтому сценарий даёт ровно 10/0 → 6/4 → 6/1.

**На исходных CSV организаторов (строковые ID):**

Если нужен формат с ID `P0001`/`A-1-1` из исходного архива — укажите папку с `products.csv`, `locations.csv` и `inventory_initial.csv`.

```bash
SW_USE_MOCK=1 SW_DATASET_DIR="/путь/к/data" python -m pytest tests
```

В этом режиме mock использует исходные строковые идентификаторы CSV (не текущий формат Go API)
(`P0001`, `A-1-1`), поля `barcode`, `sku`, `aisle`, `rack`, `level`.
Состояние склада и штрихкоды читаются из оригинальных CSV.

**На реальном backend — только на отдельной тестовой базе** (тесты меняют остатки, демо-данные трогать нельзя):

```bash
# Укажите URL выделенного тестового backend с отдельной БД.
SW_API_URL=http://localhost:8080 python -m pytest tests
```

Не запускайте второй Compose-проект параллельно с демонстрационным без изменения фиксированных имён контейнеров и портов в compose. Убедитесь, что URL действительно ведёт к тестовому серверу.

Отчёт для презентации:

```bash
python -m pytest tests -v --junitxml=tests/reports/junit.xml | tee tests/reports/pytest.txt
```

## Перед защитой: проверка демо-базы (только чтение)

Эти тесты не делают ни одного POST-запроса — их можно запускать на базе, подготовленной для защиты:

```bash
SW_API_URL=http://localhost:8080 python -m pytest tests -m readonly -v
```

Если упали тесты `fresh` (есть задания, A-1-1/A-1-2 не пусты, остатки отличаются от `seed.sql`) —
база уже использовалась на репетиции. Пересоздать: `cd backend && docker compose down -v && docker compose up -d --build`.
Проверить всё, кроме исходного состояния: `SW_SKIP_FRESH=1`.

## Отчёт для презентации

```bash
python tests/run_report.py                                  # mock + seed.sql
python tests/run_report.py --api http://localhost:8080      # настоящий backend (тестовая база!)
python tests/run_report.py --readonly --api http://localhost:8080   # только чтение — можно на демо-базе
```

`tests/reports/summary.md` — готовая таблица «группа проверок → пройдено/всего» для слайда.
Папка `tests/reports/` в git не попадает.

## Автопроверка на GitHub

`.github/workflows/ci.yml` при каждом push и pull request запускает: эти тесты на mock с `seed.sql`
(сводка — во вкладке Actions, отчёт — артефакт `api-test-reports`), `go test` backend,
сборку и `npm run test:voice` в mobile, сборку интерфейса desktop.

## Настройки (переменные окружения)

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `SW_API_URL` | `http://localhost:8080` | Базовый адрес API |
| `SW_USE_MOCK` | — | `1` — поднять встроенный mock |
| `SW_SEED_SQL` | `backend/seed.sql`, если есть | seed.sql для mock (формат Go-backend) |
| `SW_DATASET_DIR` | — | Папка CSV организаторов для mock (строковые ID) |
| `SW_PRODUCT_CODE` | SKU-0001, иначе первый товар | Товар для сценария |
| `SW_CELL_A` / `SW_CELL_B` | `А-1-1` / `А-1-2` | Ячейки сценария (кириллица/латиница не важна) |
| `SW_SPARE_CELL` | последняя ячейка | Ячейка для негативных тестов |
| `SW_OTHER_CODE` | `2000000000022` | «Чужой» код для демо (проверяется в `test_readonly.py`) |
| `SW_SKIP_FRESH` | — | `1` — не проверять исходное состояние базы |

Остатки сценария считаются относительно исходных, поэтому на чистой базе это ровно 10/0, 6/4, 6/1.

## Какие коды ответов ожидаются

По [docs/api.md](../docs/api.md): успех `200`/`201`; некорректный ввод `400`; неизвестный объект `404`;
нехватка остатка и повторное подтверждение `409`; код не того товара `422`; тело ошибки `{"error": "..."}`.
Для чужого кода при отборе допускается `400/409/422`, для неизвестного — ещё и `404`.

## Mock для фронтенда

```bash
python tests/mock_server.py --port 8080                            # seed.sql организаторов, http://<IP>:8080/api
python tests/mock_server.py --seed-sql путь/к/seed.sql --port 8080   # явный путь к seed.sql
python tests/mock_server.py --synthetic --port 8080                # синтетика: 24 ячейки А-1-1…Б-3-4, 12 товаров
curl -X POST http://localhost:8080/api/_reset                      # вернуть начальные данные
```

При запуске mock пишет, какие данные загружены и сколько товаров/ячеек.

Для демонстрации с данными организаторов:

```bash
python tests/mock_server.py --dataset "/путь/к/data" --port 8080
```

Desktop и mobile должны подключаться к этому же серверу. На телефоне укажите
LAN-IP компьютера в `mobile/.env` (`VITE_API_BASE_URL=http://<IP>:8080`).

## Этикетки для сканирования

```bash
pip install reportlab requests
python tests/tools/make_labels.py --api http://localhost:8080 -o docs/labels.pdf   # из живого API
python tests/tools/make_labels.py --seed-sql backend/seed.sql -o labels.pdf       # из seed.sql без сервера
python tests/tools/make_labels.py --csv data/products.csv --no-cells              # из CSV организаторов (name,code)
python tests/tools/make_labels.py --mock -o labels-sample.pdf                      # пробная печать
```

На этикетке товара — Code 128 и QR со значением поля `barcode` или `code` (ровно то, что ждёт `GET /api/products/by-code/{code}`),
на этикетке ячейки — крупный адрес и QR с адресом. Печатать в масштабе 100%, без «подогнать под страницу».
Под кодом напечатан артикул (SKU): в данных организаторов есть товары с одинаковыми названиями.
Для демо распечатать этикетку товара сценария (`SKU-0001` «Вода питьевая», `2000000000013`) и этикетку
**другого** товара, например `SKU-0002` «Рис длиннозёрный», `2000000000022` (для проверки ошибки).
