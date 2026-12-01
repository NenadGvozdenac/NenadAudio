# Nenad Utility

A Windows 11 desktop app that shows, live, what is happening with sound on your PC and how much battery your wireless devices have left: which output and input are active, how loud everything is, which app plays where, which effects shape the sound (Equalizer APO, Realtek...) and the battery of your mouse, keyboard, phone and controller, all in one window.

![Overview](app/docs/screenshots/overview.png)

## What it is for

- **Switch your output or input in one click**, for example from headphones to the monitor speakers, and see the level, volume and format of each.
- **Find out which app is playing where**, and set the volume of each app.
- **Shape your sound with an equalizer curve**: drag points on the Equalizer APO curve and hear the change right away.
- **Check that your equalizer really works.** Equalizer APO can be installed and still be ignored by Windows; the app shows the effect chain of every device and can test it with a short tone.
- **Keep an eye on batteries** of the mouse, keyboard, phone and game controller, with an estimate of the time left.
- **Live in the tray**: start with Windows and show battery levels when you hover the tray icon.

## Install

1. Download `NenadUtility-Setup-<version>.exe` from the [latest release](https://github.com/NenadGvozdenac/NenadUtility/releases/latest).
2. Run it. The installer is not code-signed, so Windows SmartScreen may warn you: choose **More info** and then **Run anyway**.
3. Pick the install folder; the installer adds Start menu and desktop shortcuts and an uninstaller in Windows Settings > Apps.

The app updates itself: at startup it checks GitHub for a newer release, downloads it in the background and restarts into it.

## How to use it

The sidebar lists the pages (`Ctrl+1` to `Ctrl+8`), the battery levels of your connected devices and, at the bottom, Settings. The **Live** pill in the top right counts every connected device; hover it to see all of them with their battery level.

![Connected devices](app/docs/screenshots/live-popover.png)

### Overview

The active output and input. The picture follows the device: headphones, speakers or a microphone, and it moves with the sound. Under each card you get the format, the effects in use, a level meter, the volume slider and mute button, and **Switch output / Switch input**: click **Use** next to another device to make it the active one for all apps and calls.

If the microphone meter stays empty, click **Input metering off · turn on**. To show the level, the app keeps the microphone open, so Windows shows it as in use; nothing is recorded.

### Batteries

![Batteries](app/docs/screenshots/batteries.png)

One card per wireless device, with its level, whether it is charging and the time left. Where the level comes from:

| Device | Source |
|---|---|
| Logitech mouse or headset | Logitech G HUB (must be running); level, charging and time left |
| Bluetooth keyboard, headset, earbuds | Windows |
| Phone | Microsoft Phone Link for the exact level (Bluetooth alone only knows it in 20 % steps). Phone Link updates it only while it is open: the card shows when it was read, and **Open Phone Link to refresh** updates it |
| PlayStation DualSense controller | read directly from the controller, over Bluetooth or USB |
| Keychron keyboard on the Keychron Link 2.4 GHz receiver | not available with stock firmware; pair the keyboard over Bluetooth instead |

For devices that only report a percentage, the app learns how fast the battery drops and shows **about X h left** after roughly 30 minutes of use.

### Outputs and Inputs

![Outputs](app/docs/screenshots/outputs.png)

Every playback and recording device with its format (kHz, bit depth, channels), connection, type, audio enhancements, effect chain (APO) and the apps using it. **Set default** makes a device the default one, the phone button makes it the communications device (calls, Discord). Disabled and unplugged devices are listed under **Inactive devices**.

The device type follows the icon you pick in the Windows Sound control panel (Properties > Change Icon), so a jack that the driver calls "Speakers" shows as headphones once you give it the headphones icon.

### Apps

![Apps](app/docs/screenshots/apps.png)

Every app that has sound open, grouped by device, with its live level and its own volume and mute. **Show silent sessions** also lists apps that have the device open without playing.

### Software & effects

![Software and effects](app/docs/screenshots/software.png)

- **How audio reaches the active output**: apps, the Windows audio engine, the effects (APO) in order, and the hardware. Struck-through effects are not applied.
- **Equalizer**: if Equalizer APO is installed, the devices it is installed on, the preamp, every filter and the resulting frequency curve, updated as soon as you change `config.txt`. **Test with a tone** plays a quiet 1.5 second tone and records it back to check that the curve is really applied; **Check as administrator** checks the modules loaded in the Windows audio engine instead. **Edit curve** opens the Equalizer page; **APO Editor** and **Devices** open Equalizer APO's own tools.
- **Effects (APO) per device** and **Audio software found**: which audio programs are installed or running (Realtek Audio Console, NVIDIA, G HUB, Discord, Voicemeeter, Dolby...) and on which device each one is active.

### Equalizer

![Equalizer](app/docs/screenshots/equalizer.png)

A curve editor for Equalizer APO. Every change is written to `config.txt` at once, and Equalizer APO applies it to the sound by itself, so you hear it while you drag.

- **Drag a point** to change its frequency and gain; hold **Shift** for fine steps. **Scroll over a point** to make it narrower or wider (Q).
- **Double-click** the chart to add a peak filter there, or use **Add filter**. Select a point and press **Delete** to remove it; the arrow keys nudge it.
- The table below the chart lists every filter with its type (peak, shelves, low- and high-pass, notch...), frequency, gain and width; type values directly or use the arrow keys in a field.
- **Preamp** lowers the whole curve. When boosts push it above 0 dB the page warns that it can clip, and **Auto preamp** sets the preamp so the curve peaks at 0 dB.
- **Bypass** plays the sound without the curve to compare. **Undo** / **Redo** (`Ctrl+Z` / `Ctrl+Y`) and **Revert** (back to the curve you had when you opened the page) are always available.
- Before its first change in a session, the app copies `config.txt` to its **Backups** folder (the last 20 copies are kept).

Only the `Preamp` and `Filter` lines of `config.txt` are replaced; comments, `Include` files, graphic EQ and other commands stay as they are, and what included files add is drawn as a grey curve. A `config.txt` that uses `Device`, `Channel` or `Stage` sections is shown read-only; edit it with the Equalizer APO Editor.

### Settings

![Settings](app/docs/screenshots/settings.png)

- **Start with Windows**, optionally **hidden in the tray**.
- **Keep running in the tray**: closing the window hides it next to the clock; click the icon to open it, right-click it to quit. Hovering it shows the battery levels.
- **Input level metering** for microphones.
- **Updates**: the update status and **Check for updates**.

## How it works

Electron cannot read Windows Core Audio or device properties by itself, so the app ships a small C# program, `NenadHelper.exe` (`app/native/src`). It uses the MMDevice / WASAPI / audio session APIs, SetupAPI, HID and the registry, and streams state to the app as JSON lines over stdout; commands go back over stdin. It is compiled with the `csc.exe` that ships with Windows (.NET Framework 4), so no .NET SDK is needed.

To get a microphone level from Windows, the helper keeps a shared-mode stream open on the input, so Windows shows the microphone as in use. Nothing is recorded. Input metering is off by default and can be turned on in Settings or on the Inputs page.

## Architecture

The repository has two parts: the desktop app in `app/` and its showcase website in `website/`. Inside `app/`:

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
    eqapo/                  Equalizer APO config parser and writer (curve editor)
    dev/                    live reload / DevTools, screenshot runner
  preload/index.js          window.api bridge for the sandboxed renderer
  renderer/
    index.html, styles/     page and themed stylesheets
    js/
      core/                 store, DOM helpers, API wrapper
      domain/               pure logic: audio labels, APO, EQ math and tone test, peripherals, software catalog
      state/selectors.js    store + domain, the only way views read data
      components/           meters, volume, illustrations, battery card, small audio pieces
      views/                one module per page (software/ and equalizer/ split into parts)
      shell/                router, sidebar, live pill, user actions, sync with the main process
```

Data flows one way: the helper and G HUB feed services in the main process, `application.js` forwards their events to the window, `shell/sync.js` puts them in the store, and the router re-renders the page whose data changed. User actions go back through `window.api` to the services.

## Building from source

Requires Windows 10/11 x64 and Node.js 20 or newer. The npm commands run in `app/`:

```bash
cd app
npm install
npm run dev        # development mode, see below
npm start          # compiles the helper, copies icons and starts the app
npm run dist           # builds the installer dist/NenadUtility-Setup-<version>.exe
npm run dist:portable  # builds a single portable exe instead
```

With GNU Make installed (`winget install ezwinports.make`) the same tasks are available, from the repository root or from `app/`, as `make install`, `make dev`, `make start`, `make exe` (installer, old builds in `dist/` are removed first), `make portable`, `make clean` and `make clean-all`; `make` alone lists them.

### Releases and automatic updates

`.github/workflows/release.yml` runs on every push to `main` that changes `app/` (not `app/docs/` or Markdown files). It builds the installer on a Windows runner and publishes it as a new GitHub Release (installer, blockmap and `latest.yml`), so every push ships a version without a manual step. The version is the latest release with its patch number raised by one (2.4.0, then 2.4.1). To start a new minor or major version, set it in `app/package.json` and push, or run `make release V=2.5.0`: a version there that is higher than the latest release is used as is.

The installed app checks the latest release at startup and every 6 hours (`app/src/main/services/updater.js`, electron-updater) and downloads a newer version in the background. When it is ready, the app restarts into it after a 10 second countdown, or right away while the window is hidden in the tray; "Later" installs it on the next quit. The portable exe and the development build do not update themselves.

The installer lets you choose the install folder, creates Start menu and desktop shortcuts, and registers an uninstaller in Windows Settings > Apps.

### Development mode

`npm run dev` (in `app/`, or `make dev`) starts the app and keeps watching the source:

- `src/renderer` (UI, styles): the window reloads in place
- `src/main`, `src/preload`, `src/shared`: the app restarts
- `native/src`: the helper is recompiled and the app restarts

`F12` opens DevTools and `Ctrl+R` reloads the window. The dev build uses its own profile, so it runs next to the installed app. Close the window or press `Ctrl+C` to stop.

The app is not run in Docker: it needs the Windows audio engine, the registry, a desktop session and local services such as G HUB, none of which a container can reach.

## Website

`website/` is a static page (HTML, CSS and a little JavaScript, no build step) that presents the app. Its download buttons link to the installer of the latest GitHub Release. Preview it with `make website` (http://localhost:3000).

To publish it on Vercel, import this repository and set **Root Directory** to `website` (framework preset **Other**, no build command). Every push to `main` then redeploys it. The screenshots in `website/assets/screens` are copies of `app/docs/screenshots`.

## Credits

The product photos in `app/src/renderer/assets/devices` are official images from Logitech, Keychron, Samsung and Sony, used only to illustrate the author's own devices. They belong to their makers.
