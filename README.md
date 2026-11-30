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

The product photos in `renderer/assets/devices` are official images from Logitech, Keychron, Samsung and Sony, used here for personal use only. They belong to their makers; do not redistribute them if this repository is ever made public.

## How it works

Electron cannot read Windows Core Audio by itself, so the app ships a small C# program (`native/AudioHelper.cs`). It uses `IMMDeviceEnumerator`, `IAudioMeterInformation`, `IAudioSessionManager2` and the registry (MMDevices FxProperties, Equalizer APO), and streams state as JSON lines over stdout. It is compiled with the `csc.exe` that ships with Windows (.NET Framework 4), so no .NET SDK is needed.

To get a microphone level from Windows, the helper keeps a shared-mode stream open on the input, so Windows shows the microphone as in use. Nothing is recorded. Input metering can be turned off with the switch on the Inputs page.

## Running

Requires Windows 10/11 x64 and Node.js 20 or newer.

```bash
npm install
npm run dev        # development mode, see below
npm start          # compiles the helper, copies icons and starts the app
npm run dist           # builds the installer dist/NenadUtility-Setup-<version>.exe
npm run dist:portable  # builds a single portable exe instead
```

The installer lets you choose the install folder, creates Start menu and desktop shortcuts, and registers an uninstaller in Windows Settings > Apps.

### Development mode

`npm run dev` starts the app and keeps watching the source:

- `renderer/*` (UI, styles): the window reloads in place
- `main.js`, `preload.js`, `lib/*`: the app restarts
- `native/AudioHelper.cs`: the helper is recompiled and the app restarts

`F12` opens DevTools and `Ctrl+R` reloads the window. The dev build uses its own profile, so it runs next to the installed app. Close the window or press `Ctrl+C` to stop.

The app is not run in Docker: it needs the Windows audio engine, the registry, a desktop session and local services such as G HUB, none of which a container can reach.

Shortcuts: `Ctrl+1` to `Ctrl+6` switch pages.
