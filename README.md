# Nenad Utility

A Windows desktop utility (Electron) that shows, live, what is happening with audio on the computer and the battery level of wireless devices.

## Features

- **Overview**: the active output and input, each drawn as an animated speaker and microphone that react to the live signal level, with per-channel meters, volume, mute, and a one-click switcher to make any other device the active one.
- **Outputs / Inputs**: every audio device with its format (kHz, bit depth, channels), connection (HD Audio, USB, Bluetooth), type, APO effect chain and the apps using it. Set the default and communications device, change volume, mute.
- **Apps**: every audio session (Spotify, Discord, games, system sounds...), which device it is on, whether it is playing right now, its level and volume.
- **Software & effects**:
  - The signal path from apps through the Windows audio engine and APO effects to the hardware.
  - Equalizer APO: which devices it is installed on, whether it is actually loaded in `audiodg.exe` (needs administrator rights), preamp, filter table and a frequency response chart computed from `config.txt`. The chart updates as soon as the configuration changes.
  - APO effects per device (Realtek, Windows, Dolby, Nahimic...).
  - A tone test that checks, without administrator rights, whether the EQ curve is really applied: it plays two quiet tones and measures the output through WASAPI loopback.
  - Detected audio software (Realtek Audio Console, NVIDIA, Logitech G HUB, Discord, Corsair, Voicemeeter...): installed or running, and which output or input it currently has audio on.

- **Batteries**: battery level of wireless devices. Logitech devices through the local G HUB service (level, charging, time left), Bluetooth devices (keyboards, phones, headsets) through Windows, and PlayStation DualSense controllers (Bluetooth or USB) read directly from their HID reports, since Windows does not record their battery. Keychron keyboards on the Keychron Link 2.4 GHz receiver do not report their battery with stock firmware; pair them over Bluetooth instead.

The product photos in `src/renderer/assets/devices` are official images from Logitech, Keychron, Samsung and Sony, used here for personal use only. They belong to their makers; do not redistribute them if this repository is ever made public.

## How it works

Electron cannot read Windows Core Audio or device properties by itself, so the app ships a small C# program, `NenadHelper.exe` (`native/src`). It uses the MMDevice / WASAPI / audio session APIs, SetupAPI, HID and the registry, and streams state to the app as JSON lines over stdout; commands go back over stdin. It is compiled with the `csc.exe` that ships with Windows (.NET Framework 4), so no .NET SDK is needed.

To get a microphone level from Windows, the helper keeps a shared-mode stream open on the input, so Windows shows the microphone as in use. Nothing is recorded. Input metering is off by default and can be turned on in Settings or on the Inputs page.

## Architecture

```
native/src/                 C# helper (NenadHelper.exe)
  Program.cs                main loop, scheduling, command dispatch, state message
  Core/                     protocol output, JSON, keys, stdin commands, background jobs
  Interop/                  Core Audio COM interfaces, Win32 P/Invoke
  Audio/                    endpoints, APO chains, sessions, Equalizer APO tone test
  SystemInfo/               processes and icons, installed programs, Equalizer APO registry, audiodg
  Peripherals/              Bluetooth batteries, DualSense, battery monitor

src/
  shared/channels.js        IPC channel names
  main/                     Electron main process
    index.js                entry: profile, single instance, lifecycle
    application.js          composition root: creates services and wires their events
    ipc.js                  IPC channel -> service method
    config.js               paths and environment flags
    controllers/            use cases spanning several services (settings)
    services/               one responsibility each: native helper, G HUB, battery history,
                            Equalizer APO config, launcher, startup, tray, window, settings
    domain/                 pure logic (tray battery summary)
    eqapo/parser.js         Equalizer APO config parser
    dev/                    live reload / DevTools, screenshot runner
  preload/index.js          window.api bridge for the sandboxed renderer
  renderer/
    index.html, styles/     page and themed stylesheets
    js/
      core/                 store, DOM helpers, API wrapper
      domain/               pure logic: audio labels, APO, EQ math and tone test, peripherals, software catalog
      state/selectors.js    store + domain, the only way views read data
      components/           meters, volume, illustrations, battery card, small audio pieces
      views/                one module per page (software/ split in three)
      shell/                router, sidebar, live pill, user actions, sync with the main process
```

Data flows one way: the helper and G HUB feed services in the main process, `application.js` forwards their events to the window, `shell/sync.js` puts them in the store, and the router re-renders the page whose data changed. User actions go back through `window.api` to the services.

## Running

Requires Windows 10/11 x64 and Node.js 20 or newer.

```bash
npm install
npm run dev        # development mode, see below
npm start          # compiles the helper, copies icons and starts the app
npm run dist           # builds the installer dist/NenadUtility-Setup-<version>.exe
npm run dist:portable  # builds a single portable exe instead
```

With GNU Make installed (`winget install ezwinports.make`) the same tasks are available as `make install`, `make dev`, `make start`, `make exe` (installer, old builds in `dist/` are removed first), `make portable`, `make clean` and `make clean-all`; `make` alone lists them.

### Releases and automatic updates

`.github/workflows/release.yml` runs on every push to `main`. When the version in `package.json` has no GitHub Release yet, it builds the installer on a Windows runner and publishes it as release `v<version>` (installer, blockmap and `latest.yml`). To ship a new version: `make release V=2.4.0`, which sets the version, commits and pushes.

The installed app checks the latest release at startup and every 6 hours (`src/main/services/updater.js`, electron-updater) and downloads a newer version in the background. When it is ready, the app restarts into it after a 10 second countdown, or right away while the window is hidden in the tray; "Later" installs it on the next quit. The portable exe and the development build do not update themselves.

The installer lets you choose the install folder, creates Start menu and desktop shortcuts, and registers an uninstaller in Windows Settings > Apps.

### Development mode

`npm run dev` starts the app and keeps watching the source:

- `src/renderer` (UI, styles): the window reloads in place
- `src/main`, `src/preload`, `src/shared`: the app restarts
- `native/src`: the helper is recompiled and the app restarts

`F12` opens DevTools and `Ctrl+R` reloads the window. The dev build uses its own profile, so it runs next to the installed app. Close the window or press `Ctrl+C` to stop.

The app is not run in Docker: it needs the Windows audio engine, the registry, a desktop session and local services such as G HUB, none of which a container can reach.

Shortcuts: `Ctrl+1` to `Ctrl+7` switch pages.
