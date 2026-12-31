# Starting ENGRAM locally

Use Node.js 24 with npm and Python 3.12 with the venv module. The commands below start in the ENGRAM checkout. Use a separate checkout or fresh dependency directories on each operating system. Python virtual environments and native npm modules are platform specific.

## macOS and Linux

Use an Apple silicon Mac or x86-64 Linux for the pinned CPU engine. Make sure `python3.12` is on PATH when creating the environment. On Linux, OpenCV may also require the distribution’s OpenGL and GLib runtime libraries.

```sh
bash Start.sh
```

Both services bind to loopback. The launcher checks ports 8765 and 8766, waits for the engine through Vite and opens [ENGRAM](http://127.0.0.1:8765/). Keep the terminal open and use Ctrl+C to stop both processes. For a terminal without a browser, use `ENGRAM_NO_OPEN=1 bash Start.sh`.

## Windows

Run `Start.bat`. An existing Python 3.12 environment in `backend\.venv` takes precedence over the system Python. On first setup, the launcher tries `py.exe -3.12` and then `python`. Press Enter in the launcher window to stop the services it started.

## Setup and local storage

The first launch needs network access. The launchers install Python packages into `backend/.venv` and run `npm ci --include=dev` to rebuild `node_modules`. Changes to the requirements or lockfile trigger the corresponding installation again. If startup fails, inspect `engine.log` and `vite.log` in the data directory.

The default data directory is `~/.local/share/ENGRAM` on macOS and Linux and `%LOCALAPPDATA%\ENGRAM` on Windows. To override it, set `ENGRAM_DATA` to the same absolute directory for the launcher and the CLI. Keep this directory outside the checkout, since it includes a local engine token and private records.

## CLI from a checkout

No global installation is needed. Set the CLI path in the ENGRAM directory. Change to your project before running its tests.

```sh
cli="$PWD/bin/engram.mjs"
cd /path/to/project
node "$cli" run npm test
```

In PowerShell use the equivalent commands.

```powershell
$cli = (Resolve-Path .\bin\engram.mjs).Path
Set-Location C:\path\to\project
node $cli run npm test
```

Run the same command again in the same directory after making changes. A pass after a failure records a candidate for review. The wrapper forwards output and returns the command’s exit code. It retains recognized error signatures and Git metadata locally. Review file names and other private details before sharing.

To place an exported, reviewed JSON capsule into the project’s `.engram/capsules/` directory, run `node "$cli" share reviewed.json`. Review the new file before committing it. The CLI does not commit changes.
