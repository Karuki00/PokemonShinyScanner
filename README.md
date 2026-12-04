# Pokémon Shiny Scanner

An offline Windows companion app for inspecting Generation III Pokémon data and tracking shiny hunts in VisualBoyAdvance. The project began as a Python/PySide6 application and is migrating to a Tauri + Rust desktop app.

**Current release:** `0.4.0` — Unova Support and Pokémon UI Refresh

**Repository:** [Karuki00/PokemonShinyScanner](https://github.com/Karuki00/PokemonShinyScanner)

## Supported games

| Region | Game | Generation | Status |
|---|---|---:|---|
| Hoenn | Pokémon Emerald | III | Supported |
| Hoenn | Pokémon Ruby | III | Supported and live validated |
| Hoenn | Pokémon Sapphire | III | Supported and live validated |
| Kanto | Pokémon FireRed | III | Supported and live validated |
| Kanto | Pokémon LeafGreen | III | Implemented with the shared US Kanto profile; validate against your ROM revision |
| Unova | Pokemon Black 2 | V | Supported for live party scanning and automatic reset-counted starter shiny hunting in melonDS |
| Johto | Pokémon Gold / Silver / Crystal | II | Planned |

The first launch presents a region picker for Hoenn, Kanto, or Unova. The active region can be changed later in **Settings**. The scanner remembers the selected game locally, but all Pokémon data, sprites, and sound effects are bundled into the application so the Tauri build works offline.

Compatibility depends on the ROM language/revision and emulator memory layout. The current Gen III profiles target US VisualBoyAdvance layouts, while the Gen V Black 2 profile targets the US melonDS layout. Non-US or modified ROMs may require a separate profile.

## Features

- Live party monitoring with species, nature, ability, shiny status, PID/OTID, checksum, and IVs.
- A redesigned Dashboard feature menu, Pokémon Party formation, and sprite-persistent tabbed summaries.
- Hunt pages show the lowest non-shiny shiny value seen so far; it resets after a shiny is found or the hunt counter is reset.
- Wild Hunt tracks the highest valid IV total for the current session, keeps it through pause/resume, and freezes it when a shiny or perfect-IV Pokémon is detected.
- Wild and Starter Hunt summaries keep the selected information tab when new Pokémon data arrives.
- EV training recommendations include route choices for supported Gen III games and Pokémon Black 2 (Gen V).
- EV Training lets you select one of six stats to see focused Pokémon and route recommendations, and asks before carrying a saved goal across an evolution.
- Pokémon Black 2 live party scanning through melonDS, including bundled Gen V species data and Black/White sprites.
- Automatic Black 2 shiny starter hunting count: detect the party-clear reset transition and monitor party slot 1 for the newly generated starter. No keyboard/controller shortcut is required, and automatic emulator input/reset is not sent.
- Wild encounter detection and encounter counters.
- Automatic wild hunting stops when a shiny is detected and leaves the encounter for the player; automatic capture and in-game saving after a successful catch are planned, but are not currently active.
- Wild Battle UI diagnostics and sample export are available only in development builds. Production builds show a single automatic wild hunt control and do not register the diagnostic capture/export commands.
- Automatic wild hunting is enabled for the US Emerald memory profile. It starts the scanner if needed, moves only while `gMain.inBattle` is clear, acknowledges wild intro text once, waits for the action menu to remain ready for two scans, and selects Run for non-shiny encounters. It acknowledges the detected `Got away safely!` text once, then waits for the overworld before moving again; shiny encounters stop the hunt.
- Starter soft-reset tracking with `Ctrl + R` while VisualBoyAdvance is focused.
- Hoenn and Kanto region/game selection.
- Theme-aware Pokémon summary panels with bundled sprites and sound effects.
- Offline-first Tauri + Rust desktop runtime; no runtime download is required.
- Legacy Python/PySide6 implementation retained for reference during migration.

## Recommended release installation

Download the Windows installer from the GitHub Release assets. The installer contains the frontend, Pokémon sprites, shiny sprites, PC box backgrounds, and sound effects. No Python, Node.js, or internet connection is required for the released Tauri application.

Use a ROM legally obtained for your own use and start it in VisualBoyAdvance before starting the scanner.

## Development setup

### Tauri + Rust application

Requirements:

- Windows 10 or Windows 11
- Rust toolchain compatible with the `rust-version` in `tauri-app/src-tauri/Cargo.toml`
- Node.js and pnpm
- VisualBoyAdvance 1.8 Beta 3 or a compatible VBA build
- melonDS for the supported US Pokémon Black 2 profile

```powershell
cd tauri-app
pnpm install
pnpm tauri dev
```

Checks used before release:

```powershell
pnpm build
cargo test --manifest-path src-tauri/Cargo.toml
```

The Tauri frontend imports assets from `tauri-app/src/assets`, so those files must remain tracked in Git. Do not commit `node_modules`, `dist`, `target`, or local logs.

### Legacy Python application

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python main.py
```

The Python sprite/data generation scripts are retained for migration support. Normal Tauri users do not need to run them.

## Project structure

The Tauri frontend is organized by responsibility: reusable UI components live in
`tauri-app/src/components/`, shared frontend helpers live in
`tauri-app/src/utils/`, and component-specific CSS stays beside its `.tsx` file.
`src/app/AppController.tsx` coordinates scanner state and navigation, while
`App.tsx` is the application entry point.

Current frontend layout:

```text
tauri-app/src/
├── app/
│   └── AppController.tsx
├── components/
│   ├── FirstLaunchPicker.tsx
│   ├── FirstLaunchPicker.css
│   ├── PokemonDisplay.tsx
│   └── PokemonDisplay.css
├── styles/
│   ├── layout.css
│   ├── party.css
│   ├── details.css
│   ├── summary.css
│   ├── hunting.css
│   ├── themes.css
│   ├── dashboard.css
│   ├── pokemon.css
│   ├── settings.css
│   └── responsive.css
├── features/
│   ├── ScannerPages.tsx
│   ├── scannerPageConstants.ts
│   └── party/
│       └── PartyPage.tsx
├── utils/
│   └── pokemon.ts
├── App.tsx
└── App.css
```

```text
PokemonShinyScanner/
├── tauri-app/
│   ├── src/                 React UI and bundled assets
│   └── src-tauri/           Rust scanner, decoders, and game profiles
├── core/                    Legacy Python memory/decoder modules
├── gui/                     Legacy PySide6 UI
├── assets/                  Legacy Python UI assets
├── tools/                   Migration/data-generation tools
├── LICENSE
└── README.md
```

## Roadmap

- [x] Gen III Pokémon decoding, IVs, natures, abilities, and shiny detection.
- [x] Tauri + Rust migration foundation.
- [x] Hoenn region picker and Emerald/Ruby/Sapphire profiles.
- [x] Kanto region picker and FireRed profile.
- [x] LeafGreen profile using the shared US Kanto layout.
- [x] US Pokémon Black 2 melonDS party scanner with bundled Gen V data and sprites.
- [x] Automatic Black 2 starter reset counting from the party-state transition and party slot 1.
- [x] Profile-based feature gating for unsupported PC, EV, wild, and automatic hunt tools.
- [x] Validate LeafGreen with a live party and wild encounter.
- [ ] Add optional automatic shiny capture followed by a verified in-game save after confirming the catch.
- [ ] Add ROM revision/language profile detection.
- [ ] Add Generation I/II Game Boy Color scanner support.
- [ ] Add automated Windows release builds and checksums.

## Assets and attribution

Sprites are bundled for offline use and were sourced through the project’s sprite download tooling from the [PokeAPI sprites repository](https://github.com/PokeAPI/sprites). Pokémon names, characters, game data, and related assets remain the property of their respective owners. This is an unofficial fan-made tool and is not affiliated with Nintendo, The Pokémon Company, or Game Freak.

The application source code is distributed under the MIT License. See [LICENSE](LICENSE).
