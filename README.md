# Snowfall Shift

A cozy 3D isometric snow-plowing game built with React, Three.js, React Three Fiber, Zustand, and a procedural Web Audio synthesizer. Drive a plow truck through snow-covered neighborhoods, carve clean lanes, build combo multipliers, and spend earned coins on truck upgrades.

## Features

- **3D Isometric Snow-Globe Diorama**: True orthographic isometric camera with day-to-dusk lighting transitions, warm cottage windows, lampposts, overhead string lights, falling snow particles, and a custom lofi color-grade/tilt-shift post-processing pass.
- **Grid-Based Snow Clearing and Side Berms**: Real-time snow height grid (`0.72 m` cells) that clears beneath the angled plow blade while pushing snow mounds into adjacent side berms and spawning snow spray particles.
- **Combo Multiplier System**: Chain continuous snow clearing to climb from `x1` up to `x5` (at `0`, `14`, `38`, `75`, and `130` chained cells) within a decaying grace window. Bumping obstacles triggers a soft bounce and drops the combo by one tier rather than ending the run.
- **Three Unlockable Neighborhoods**: Progress through three distinct maps by earning at least 1 star on the previous neighborhood.
- **Five-Track Upgrade Shop**: Spend coins earned from plowing and star bonuses across five upgradeable truck systems (levels 0 to 5).
- **Procedural Web Audio Synthesizer**: Zero external audio files. Generates engine hum, snow-scraping noise, pentatonic combo chimes, coin ticks, bump thuds, shift-end jingles, and an optional lofi ambient pad with vinyl crackle.
- **Responsive Controls and Persistence**: Supports keyboard driving, an on-screen touch joystick and boost button, and automatic `localStorage` save persistence.

## Tech Stack

- **Framework**: React 19, TypeScript, Vite 8
- **3D Rendering**: Three.js, `@react-three/fiber`, `@react-three/drei` (with `RoomEnvironment` and `EffectComposer` post-processing)
- **State Management**: Zustand
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`)
- **UI & Motion**: `lucide-react`, `motion`, `gsap`
- **Audio**: Native Web Audio API (`src/audio/synthEngine.ts`)

## Neighborhoods

Each shift awards 1, 2, or 3 stars at `35%`, `62%`, and `85%` cleared snow, granting bonus coins (`35`, `85`, and `160` coins respectively).

| Map ID | Name | Shift Duration | Unlock Requirement |
| --- | --- | --- | --- |
| `cul-de-sac` | Maple Cul-de-sac | 90s | Unlocked at start |
| `main-street` | Lantern Main Street | 100s | 1+ star on Maple Cul-de-sac |
| `town-square` | Bellflower Town Square | 115s | 1+ star on Lantern Main Street |

## Controls

| Action | Keyboard | Touch / UI |
| --- | --- | --- |
| Drive / Reverse | `W` / `S` or `ArrowUp` / `ArrowDown` | On-screen virtual joystick |
| Steer | `A` / `D` or `ArrowLeft` / `ArrowRight` | On-screen virtual joystick |
| Boost | `Shift` or `Space` | On-screen boost button |
| Pause / Resume | `Escape` or `P` | HUD pause button |
| Mute / Unmute Audio | `M` | HUD / Modal audio controls |
| Toggle Debug Overlay | `` ` `` (Backquote) | - |

### URL Query Flags

- `?autostart=1` — Immediately starts a shift on load.
- `?debug=1` — Opens the developer combo/FPS telemetry overlay on load.

## Truck Upgrades

| Track | Effect | Level 0 -> Level 5 Values | Upgrade Costs |
| --- | --- | --- | --- |
| **Blade Width** | Increases plow sweep width | `2.15m` -> `4.3m` | `30, 80, 160, 275, 420` |
| **Engine Power** | Increases torque and top speed multiplier | `1.0x` -> `1.62x` | `35, 90, 175, 295, 445` |
| **Coin Value** | Increases base coins per cleared cell | `1.0c` -> `3.4c` | `45, 110, 205, 340, 520` |
| **Combo Grace** | Extends combo timer before chain breaks | `2.6s` -> `5.5s` | `30, 75, 145, 240, 370` |
| **Boost Tank** | Increases thermal boost fuel capacity | `100` -> `300` | `35, 80, 155, 255, 385` |

## Getting Started

### Prerequisites

- Node.js (v20+ recommended) or Bun

### Installation

If using `bun`:

```bash
bun install
```

If using `npm` (use `--legacy-peer-deps` to resolve the optional `esbuild` peer dependency range with `vite@8.4.0`):

```bash
npm install --legacy-peer-deps
```

### Environment Variables

Copy `.env.example` to `.env.local` if you need to configure runtime variables:

```bash
cp .env.example .env.local
```

- `GEMINI_API_KEY`: Optional/template Gemini API key placeholder from `.env.example`.
- `APP_URL`: Optional hosted application URL.
- `DISABLE_HMR`: Set to `true` to disable Vite HMR and file watching.

### Running Locally

Start the development server on port `3000`:

```bash
npm run dev
```

Then open `http://localhost:3000/` in your browser.

### Available Scripts

| Script | Command | Description |
| --- | --- | --- |
| `dev` | `vite --port=3000 --host=0.0.0.0` | Starts the Vite dev server on port 3000 |
| `build` | `vite build` | Builds the production bundle into `dist/` |
| `preview` | `vite preview` | Previews the production build locally |
| `lint` | `tsc --noEmit` | Runs TypeScript type checking |
| `clean` | `rm -rf dist server.js` | Removes build artifacts |

### Running Tests

Pure gameplay rules in `src/game/rules.ts` are decoupled from Three.js and the DOM and tested with `node:test` in `src/game/rules.test.ts`:

```bash
npx tsx --test src/game/rules.test.ts
```

## Project Structure

```text
snowfall-shift/
├── index.html                  # Entry HTML, fonts, and metadata
├── package.json                # Dependencies and npm scripts
├── tsconfig.json               # TypeScript configuration
├── vite.config.ts              # Vite + React + Tailwind CSS configuration
├── .env.example                # Environment variable template
└── src/
    ├── App.tsx                 # Root app shell, phase routing, and simulation lifecycle
    ├── main.tsx                # React DOM mount
    ├── index.css               # Global styles and Tailwind import
    ├── audio/
    │   └── synthEngine.ts      # Procedural Web Audio synthesizer and lofi soundscape
    ├── config/
    │   ├── art.ts              # Palette, lighting, particles, and post-processing constants
    │   ├── maps.ts             # Neighborhood blueprints, roads, obstacles, and string lights
    │   └── tuning.ts           # Single source of truth for gameplay, combo, and upgrade tuning
    ├── game/
    │   ├── input.ts            # Unified keyboard and touch joystick input manager
    │   ├── proceduralTextures.ts # Canvas-generated procedural textures
    │   ├── rules.ts            # Pure game rules, collision math, snow sweep, save parsing
    │   ├── rules.test.ts       # Unit tests for rules using node:test
    │   ├── simulation.ts       # Fixed-timestep (60 Hz) vehicle, snow, and combo simulation
    │   ├── types.ts            # Shared TypeScript interfaces
    │   └── scene/
    │       ├── DioramaProps.tsx # Neighborhood buildings, props, and plow truck meshes
    │       ├── GameScene.tsx   # R3F Canvas, orthographic camera, lighting, and post-processing
    │       ├── SnowField.tsx   # Dynamic snow grid mesh and spray particle rendering
    │       └── isSoftwareGl.ts # Software WebGL detection and reduced-motion helpers
    ├── state/
    │   └── gameStore.ts        # Zustand store with localStorage persistence
    └── ui/
        ├── DevDebugOverlay.tsx # Telemetry overlay toggled with Backquote or ?debug=1
        ├── GameHUD.tsx         # Shift timer, clear %, combo meter, boost bar, touch controls
        ├── PauseModal.tsx      # Pause menu with restart and finish-early options
        ├── ResultsModal.tsx    # End-of-shift star rating and coin breakdown
        ├── ShopModal.tsx       # Five-track truck upgrade shop and map selector
        └── TitleScreen.tsx     # Title screen with neighborhood selection
```

## Persistence

Player progress—including coins, total cells cleared, selected map, upgrade levels, per-map best scores/stars, and audio preferences—is stored in `localStorage` under the key `snowfall_shift_save_v1`.
