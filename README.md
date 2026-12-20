# TRMonkey

PWA gratuita de seguimiento de tendencias (prototipo Hello World).

## Inicio

- `npm ci`
- `npm run dev`
- `npm run build`
- `npm test`

## Stack

React · TypeScript · Vite · Tailwind CSS · vite-plugin-pwa · Lightweight Charts · IndexedDB (Dexie) · Vitest.

## Estrategia prevista

Medias móviles simples de 10, 50 y 200 sesiones. Cinco niveles: fuertemente alcista, alcista, neutral, bajista y fuertemente bajista. Pendiente de implementación.

## Git

- `develop`: trunk, integración frecuente y ramas de trabajo de corta duración.
- `main`: releases estables, promovidas desde `develop` y publicadas en GitHub Pages.

## CI/CD

- CI en cada push a `develop` y PR a `develop` o `main`.
- CD desde `main`: tests, build y despliegue en GitHub Pages.
- Releases etiquetadas como `vX.Y.Z` en `main`.
