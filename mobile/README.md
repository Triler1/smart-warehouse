# Мобильное приложение Smart Warehouse

React, TypeScript, Vite и Capacitor 8.

```sh
npm ci
npm run dev
```

Для подключения к API скопируйте `.env.example` в `.env` и укажите
LAN-адрес сервера в `VITE_API_BASE_URL`.

На компьютере с Android Studio:

```sh
npm run android:init  # только если папка android отсутствует
npm run android:sync
npm run android:open
```

Навигация и голосовой экран находятся в `src/App.tsx` и
`src/features/voice/VoiceView.tsx`. Установка нативных плагинов,
настройка разрешений и инструкции для демонстрации голосового запроса
описаны в [README голосового модуля](src/features/voice/README.md).
