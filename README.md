# SIDEWAYS

A free racing game for Windows, built with Godot. Race solo or host a lobby and challenge your friends.

**[Download the Windows installer](https://github.com/AiwanSpartan/sideways-game/releases/latest/download/SIDEWAYS-Setup.exe)** · [Website](https://aiwanspartan.github.io/sideways-game/) · [Release history](https://github.com/AiwanSpartan/sideways-game/releases)

## Install or update

1. Close SIDEWAYS if it’s running.
2. Download `SIDEWAYS-Setup.exe` from the link above and run it on 64-bit Windows.
3. Launch SIDEWAYS from the Start menu or desktop shortcut.

The source ZIP on GitHub contains the website and packaging tools. Use the installer to play.

## Race with friends

Everyone should install the same release before joining.

1. One player hosts an online lobby and shares the lobby code with the group.
2. Friends join with the code, choose their cars and ready up.
3. The host chooses the track and starts the race. Keep the host connected until everyone finishes. If the host leaves, the race ends for everyone.

If you can’t join, check that everyone is on the same version and try a fresh lobby code. Online play across different networks is still being tested.

## Driving controls

| Action | Keyboard |
| --- | --- |
| Accelerate / brake | W / S or ↑ / ↓ |
| Steer | A / D or ← / → |
| Drift | Space |
| Use item | E |
| Reset car | R |
| Pause menu | Esc |

## Report a problem

[Open an issue](https://github.com/AiwanSpartan/sideways-game/issues/new) with your game version, mode, track and steps to reproduce the problem. For online issues, include whether you hosted or joined. Leave out lobby codes and account details.

## Website and releases

- [docs/](docs/) contains the GitHub Pages website.
- [installer/](installer/) contains the Windows installer configuration.
- [release.ps1](release.ps1) exports the private Godot project and packages the game with the Windows C# compiler.

The game source is kept separately. Never commit `project.godot` or private credentials. Before publishing, verify that the build uses only client credentials intended for distribution, test the installer and launch the game. Keep the release asset named `SIDEWAYS-Setup.exe` so the download link follows the latest release.
