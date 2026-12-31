# Developing Crossup

Crossup uses React for the interface and Rust for Windows input hooks, input simulation, and tool engines.

## Build and test

`src-tauri/rust-toolchain.toml` pins the MSVC toolchain because `windows-gnu` fails to build.

Install dependencies, then run or build the desktop app:

```bash
npm install
npm run tauri dev
npm run tauri build
```

Run the Rust tests and TypeScript check:

```bash
cd src-tauri && cargo test
npx tsc --noEmit
```

## Settings and updates

- Crossup saves all profiles, macros, recordings, and tool settings to `%APPDATA%\dev.crossup.app\settings.json`.
- A second launch raises the open window and exits so two hooks never fight over the same keys.
- Crossup checks GitHub releases for updates at launch and every six hours. You must click **Update now** to install an update.
