<p align="center"><img src="docs/banner.png" alt="Crossup: input tools for Windows" width="100%"></p>

# Crossup

Remap keys, auto click, type, run macros and replay your input, all from one Windows app.

![Crossup's auto clicker](docs/crossup.png)

## Download

Get the file ending in `x64-setup.exe` from the [latest release](https://github.com/emrisca/crossup/releases/latest) and run it. Windows may warn you the first time. Crossup tells you when an update is ready and installs it only if you click **Update now**.

## The tools

| Tool | What it does |
| --- | --- |
| **Remapper** | Changes what keys do, per program or everywhere, with SOCD modes for opposite directions |
| **Auto clicker** | Clicks a mouse button or key at the rate you set, with stop zones and failsafes |
| **Typer** | Types your text at a human pace, typos and pauses included |
| **Macros** | Builds input sequences by dragging blocks, with waits, loops and conditions |
| **Replayer** | Records your mouse and keyboard, then plays it back |
| **Anti-AFK** | Makes small random mouse, camera and WASD movements while you are away |

Press **Esc** three times to stop the auto clicker or Anti-AFK.

## Good to know

- Many games ban auto clickers, macros, SOCD cleaning and anti-AFK tools. Use Crossup only where the rules allow it.
- Crossup watches your keystrokes to do its job, so antivirus software may object.
- Some games run with higher privileges, and Crossup then needs to run as administrator.
- Your settings stay on your PC, in `%APPDATA%\dev.crossup.app\settings.json`.

## More

[Building it yourself](docs/development.md)

## Credits

- [hitboxer](https://github.com/valignatev/hitboxer) by valignatev (MIT) — inspiration and basis for the remapper.
- [Blur-AutoClicker](https://github.com/Blur009/Blur-AutoClicker) by Blur009 (GPL-3.0) — inspiration for the auto clicker behaviour.
- [AutoHotkey](https://www.autohotkey.com/) by its contributors (GPL-2.0) — inspiration for hotkey-triggered macros.
- [Interior.dev](https://github.com/ddoemonn/interior) and [shadcn/ui](https://ui.shadcn.com/) — interface components.
