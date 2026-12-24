# Crossup

Crossup puts five Windows input tools in one Tauri window. Only one tool drives the desktop at a time.

![Crossup Auto Clicker in dark mode](docs/crossup.png)

## Tools

| Tool | Function |
| --- | --- |
| **Remapper** | Remaps keys and applies four SOCD modes (`Opposite`, `No repress`, `Neutral`, `Remap`) per program or globally. |
| **Auto clicker** | Clicks a mouse button or key at a set rate with duty cycle, random rate, double clicks, click points, failsafes, and stop zones. |
| **Typer** | Types text into the front window at a human pace with typos, pauses, deadlines, and a focus guard. |
| **Macros** | Runs input sequences from a drag-and-drop block tree with waits, loops, conditions, and screen picture checks. |
| **Replayer** | Records mouse movement, clicks, wheel events, and key presses, then replays them once or in a loop. |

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

## Caveats

- Crossup hooks every keystroke, so antivirus software may object.
- Some competitive games ban SOCD cleaning, auto clickers, and macros. Use Crossup only where rules allow it.
- Games that read input at a higher privilege level may require administrator rights.

## Credits

- [hitboxer](https://github.com/valignatev/hitboxer) by valignatev (MIT) — inspiration and basis for the remapper.
- [Blur-AutoClicker](https://github.com/Blur009/Blur-AutoClicker) by Blur009 (GPL-3.0) — inspiration for the auto clicker behaviour.
- [AutoHotkey](https://www.autohotkey.com/) by its contributors (GPL-2.0) — inspiration for hotkey-triggered macros.
- [Interior.dev](https://github.com/ddoemonn/interior) and [shadcn/ui](https://ui.shadcn.com/) — interface components.

## macOS (branch `mac-port`, early)

One source tree builds both platforms. Code that differs lives beside its module,
for example `src-tauri/src/hook/windows.rs` and `hook/macos.rs`.

```bash
npm ci
npm run tauri build -- --bundles app --config '{"bundle":{"createUpdaterArtifacts":false}}'
```

Allow Crossup under System Settings, Privacy & Security: Accessibility (keys and
clicks), Input Monitoring (shortcuts) and Screen Recording (picture blocks and
window titles). An ad-hoc signed build may need them granted again after a rebuild.

`cargo test -- --ignored --test-threads=1` in `src-tauri` runs the checks that
post real input. It needs Accessibility for the terminal, and nothing it types or
clicks reaches another app.

Known gaps: the app is signed ad hoc and not notarised, so a downloaded copy has
to be opened from Privacy & Security the first time. Tagged releases add a
universal DMG after the Windows installer.
On Windows, if rustup defaults to `windows-gnu`, run
`rustup override set stable-x86_64-pc-windows-msvc` once.
