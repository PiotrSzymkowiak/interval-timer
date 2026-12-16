# Interval Timer

A workout interval timer web application built with TypeScript, Node.js, Express, and `esbuild`. Configure work/rest intervals, pre-workout countdown, repetitions, audio cues, and multiple saved workout presets.

## Features

- Save, switch, rename, and delete named workout presets (`config.json`)
- Configure pre-workout, work, rest durations, repetitions, and sound cues
- Ends immediately after the final work repetition (no trailing rest) and holds on `"Workout Complete!"`
- Wall-clock deadline timing (drift-free across background tabs)
- Web Audio countdown beeps, phase-start gong, staggered completion double-beep, and mid-workout Sound toggle
- Keyboard shortcuts: `Space` (Start/Pause/Resume), `R` (Reset), `M` (Mute toggle)
- Screen Wake Lock during active workouts and responsive mobile layout

## Requirements

- Node.js 22.6+ (Node 24 recommended — runs server TypeScript files natively)

## Installation

```bash
npm install
```

## Scripts

- `npm start` — builds the single client bundle (`public/app.js`) and starts the Express server on `http://localhost:3000`
- `npm run build` — runs `tsc --noEmit` typecheck and bundles `src/client/main.ts` → `public/app.js`
- `npm run typecheck` — strict TypeScript check (`tsc --noEmit`)
- `npm run dev` — runs the server with `nodemon` watching `src/server` and `src/shared`
- `npm run dev:client` — watches and rebuilds `public/app.js` with `esbuild --watch`
- `npm test` — runs unit and API tests via `node --test test/*.test.ts`

## File Structure

- `src/shared/` — shared TypeScript types (`types.ts`) and pure timer math (`timer-logic.ts`)
- `src/server/` — Express app (`app.ts`), entrypoint (`index.ts`), config routes (`routes/config.ts`), and JSON preset store (`store/config-store.ts`)
- `src/client/` — browser modules (`main.ts`, `timer-engine.ts`, `audio.ts`, `wake-lock.ts`, `api.ts`, `ui.ts`) bundled into a single `public/app.js`
- `public/` — `index.html`, `styles.css`, and generated `app.js` (gitignored)
- `test/` — `timer-logic.test.ts` and `config-store.test.ts`

## License

ISC
