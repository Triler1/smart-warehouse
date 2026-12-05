# smart-warehouse

Smart Warehouse Management System (WMS) for Hack iN Home 2026 — inventory tracking, address-based storage and mobile warehouse operations.

## Структура проекта

| Папка | Назначение |
|---|---|
| backend/ | Go REST API, PostgreSQL, Docker Compose |
| desktop/ | React + TypeScript + Vite + Wails 3, интерфейс оператора и карта |
| mobile/ | React + TypeScript + Vite + Capacitor, приложение кладовщика |
| tests/ | Python + pytest, проверка контрольных сценариев |
| data/ | Синтетические тестовые данные и этикетки |
| docs/ | Контракт API, архитектура, материалы защиты |

## Начало работы

Клонируйте репозиторий и перейдите на свою ветку. Требуются Node.js 22.12+ (рекомендуется 24 LTS) для клиентских приложений; Android Studio для Android.

```sh
git clone https://github.com/Triler1/smart-warehouse.git
cd smart-warehouse
```

### Десктоп (на macOS, Windows или Linux)

Для нативной сборки нужны Go 1.26+ и системные зависимости Wails 3
([инструкция](https://v3.wails.io/quick-start/installation/)).
На macOS достаточно Xcode Command Line Tools, на Windows требуется WebView2.

```sh
cd desktop
npm ci
# Запуск в отдельном окне:
npm start
# Разработка в браузере:
npm run dev
# Нативный исполняемый файл в desktop/bin:
npm run build:native
```

### Android

```sh
cd mobile
npm ci
npm run dev
# Первый раз, когда папки android/ ещё нет:
npm run android:init
npm run android:open
# После изменений:
npm run android:sync
```

В Android Studio запустить приложение на подключённом устройстве. Участник мобильной разработки добавляет созданный проект android/ и lock-файл npm в Git.

### Подключение к API

По умолчанию десктоп подключается к `http://localhost:8080`. Для другого адреса передайте
`VITE_API_BASE_URL` как переменную окружения перед `npm start` или
`npm run dev`. Wails перенаправляет запросы `/api/` на внешний сервер Go.
В мобильной папке создайте .env на основе .env.example. Укажите реальный LAN IP компьютера с сервером, например http://192.168.1.10:8080. Телефон и сервер должны быть в одной сети. HTTP допустим только в локальном демонстрационном окружении; для реального развёртывания используйте HTTPS.

Контракт: [docs/api.md](docs/api.md).

## Ветки

- feature/backend — API и БД
- feature/desktop — десктоп и карта
- feature/mobile — мобильные задания и сканирование
- feature/voice-tests — голосовой модуль и тесты

Не редактируйте чужой компонент без согласования. Интеграция через pull request в master.

## Дедлайн

6 декабря 2026, 11:00 МСК. Сдать рабочий MVP, исходники, README, презентацию и скринкаст 1–2 минуты.
