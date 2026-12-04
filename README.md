# smart-warehouse

Smart Warehouse Management System (WMS) for Hack iN Home 2026 — inventory tracking, address-based storage and mobile warehouse operations.

## Структура проекта

| Папка | Назначение |
|---|---|
| backend/ | Go REST API, PostgreSQL, Docker Compose |
| desktop/ | Vue 3 + TypeScript + Electron, интерфейс оператора и карта |
| mobile/ | Vue 3 + TypeScript + Capacitor, приложение кладовщика |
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

```sh
cd desktop
npm ci
npm run dev
# Для запуска именно Electron:
npm start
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

В каждой клиентской папке создайте .env на основе .env.example. На телефоне укажите реальный LAN IP компьютера с сервером, например http://192.168.1.10:8080. Телефон и сервер должны быть в одной сети. HTTP допустим только в локальном демонстрационном окружении; для реального развёртывания используйте HTTPS.

Контракт: [docs/api.md](docs/api.md). Стартовые приложения содержат только каркас, а не реализованный MVP.

## Ветки

- feature/backend — API и БД
- feature/desktop — десктоп и карта
- feature/mobile — мобильные задания и сканирование
- feature/voice-tests — голосовой модуль и тесты

Не редактируйте чужой компонент без согласования. Интеграция через pull request в master.

## Дедлайн

6 декабря 2026, 11:00 МСК. Сдать рабочий MVP, исходники, README, презентацию и скринкаст 1–2 минуты.
