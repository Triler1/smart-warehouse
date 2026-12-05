# Автотесты API (`tests/`)

Python + pytest + requests. Проверяют контракт REST API и правила учёта из ТЗ.

| Файл | Что проверяет |
|---|---|
| `test_scenario.py` | Сквозной сценарий жюри: 10/0 → 6/4 → 6/1; чужой и неизвестный код при отборе; отбор сверх остатка; повторное подтверждение; журнал (ровно 3 операции, тип, адреса, количество, время); `GET /api/cells/{id}/stocks` (данные для карты и голоса) |
| `test_validation.py` | Отрицательное/нулевое/дробное количество, неизвестный товар/ячейка/задание, отбор без кода, перемещение сверх остатка, отсутствие отрицательных остатков и дублей в журнале. После каждой ошибки остатки и журнал не меняются |
| `test_concurrency.py` | 8 параллельных подтверждений одного задания: проходит ровно одно, остальные 409 |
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

**На исходном наборе организаторов (100 товаров и 40 ячеек):**

Распакуйте архив и укажите папку с файлами `products.csv`, `locations.csv` и `inventory_initial.csv`.

```bash
SW_USE_MOCK=1 SW_DATASET_DIR="/путь/к/data" python -m pytest tests
```

В этом режиме mock использует строковые идентификаторы из Go-моделей
(`P0001`, `A-1-1`), поля `barcode`, `sku`, `aisle`, `rack`, `level`.
Состояние склада и штрихкоды читаются из оригинальных CSV.

**На реальном backend — только на отдельной тестовой базе** (тесты меняют остатки, демо-данные трогать нельзя):

```bash
# отдельный проект compose = отдельный volume с БД; порт задать в compose или через override
docker compose -p sw-test up -d --build
SW_API_URL=http://localhost:8080 python -m pytest tests
docker compose -p sw-test down -v             # удалить тестовую базу
```

Отчёт для презентации:

```bash
python -m pytest tests -v --junitxml=tests/reports/junit.xml | tee tests/reports/pytest.txt
```

## Настройки (переменные окружения)

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `SW_API_URL` | `http://localhost:8080` | Базовый адрес API |
| `SW_USE_MOCK` | — | `1` — поднять встроенный mock |
| `SW_DATASET_DIR` | — | Папка CSV организаторов для mock |
| `SW_PRODUCT_CODE` | SKU-0001, иначе первый товар | Товар для сценария |
| `SW_CELL_A` / `SW_CELL_B` | `А-1-1` / `А-1-2` | Ячейки сценария (кириллица/латиница не важна) |
| `SW_SPARE_CELL` | последняя ячейка | Ячейка для негативных тестов |

Остатки сценария считаются относительно исходных, поэтому на чистой базе это ровно 10/0, 6/4, 6/1.

## Какие коды ответов ожидаются

По [docs/api.md](../docs/api.md): успех `200`/`201`; некорректный ввод `400`; неизвестный объект `404`;
нехватка остатка и повторное подтверждение `409`; код не того товара `422`; тело ошибки `{"error": "..."}`.
Для чужого кода при отборе допускается `400/409/422`, для неизвестного — ещё и `404`.

## Mock для фронтенда

```bash
python tests/mock_server.py --port 8080   # доступен в локальной сети: http://<IP>:8080/api
curl -X POST http://localhost:8080/api/_reset   # вернуть начальные данные
```

Склад mock: зоны А и Б, 24 ячейки (`А-1-1` … `Б-3-4`), 12 товаров с кодами `4600000000001…`.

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
python tests/tools/make_labels.py --csv data/products.csv --no-cells              # из CSV организаторов (name,code)
python tests/tools/make_labels.py --mock -o labels-sample.pdf                      # пробная печать
```

На этикетке товара — Code 128 и QR со значением поля `barcode` или `code` (ровно то, что ждёт `GET /api/products/by-code/{code}`),
на этикетке ячейки — крупный адрес и QR с адресом. Печатать в масштабе 100%, без «подогнать под страницу».
Для демо распечатать этикетку товара сценария и этикетку **другого** товара (для проверки ошибки).
