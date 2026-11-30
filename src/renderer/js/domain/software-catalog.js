// Known audio-related software. Each entry is detected by its uninstall entry (program),
// Store package (appx), running process (procs) or an audio session owned by one of its processes.

export const CATALOG = [
  { id: 'realtek', name: 'Realtek Audio Console', icon: 'SlidersHorizontal', kind: 'Driver and effects',
    appx: /^RealtekSemiconductorCorp\.RealtekAudioControl/i, procs: ['RtkAudUService64'], apo: /rtkapo|rltkapo|realtek/i, open: 'realtek',
    desc: 'Control app for the Realtek driver. Its APO effects (SFX/MFX/EFX) process the sound on outputs of the Realtek chip.' },
  { id: 'realtek-drv', name: 'Realtek Audio Driver', icon: 'Cpu', kind: 'Driver',
    program: /^Realtek (High Definition )?Audio Driver/i,
    desc: 'Driver for the onboard sound card on the motherboard (speakers, headphones, line in).' },
  { id: 'nv-hda', name: 'NVIDIA HD Audio', icon: 'Monitor', kind: 'Driver',
    program: /^NVIDIA HD Audio Driver/i,
    desc: 'Audio over HDMI / DisplayPort to monitors and TVs.' },
  { id: 'nv-virtual', name: 'NVIDIA Virtual Audio', icon: 'AudioLines', kind: 'Virtual device',
    program: /^NVIDIA Virtual Audio/i,
    desc: 'Virtual audio device that the NVIDIA App uses for recording and streaming.' },
  { id: 'nv-app', name: 'NVIDIA App / ShadowPlay', icon: 'Radio', kind: 'Recording',
    program: /^NVIDIA (App|ShadowPlay)/i, procs: ['nvcontainer', 'NVIDIA App', 'NVIDIA Overlay'], sessionProcs: ['nvcontainer', 'NVIDIA Overlay'],
    desc: 'Instant Replay and recording: keeps audio sessions open on the output (game audio) and on the microphone.' },
  { id: 'nv-broadcast', name: 'NVIDIA Broadcast', icon: 'Waves', kind: 'Noise removal',
    program: /^NVIDIA Broadcast/i, procs: ['NVIDIA Broadcast'],
    desc: 'AI noise removal for the microphone and speakers through virtual devices.' },
  { id: 'ghub', name: 'Logitech G HUB', icon: 'Headphones', kind: 'Peripherals',
    program: /^Logitech G HUB/i, procs: ['lghub_agent', 'lghub', 'lghub_system_tray'],
    desc: 'Settings for Logitech headsets and microphones (EQ, Blue VO!CE, surround) when they are connected.' },
  { id: 'corsair', name: 'Corsair iCUE / Device Control', icon: 'Headset', kind: 'Peripherals',
    program: /^(Corsair|iCUE)/i, procs: ['iCUE', 'CorsairDeviceControlService'],
    desc: 'Service for Corsair devices; for Corsair headsets it manages EQ and surround sound.' },
  { id: 'ps', name: 'PlayStation Accessories', icon: 'Gamepad2', kind: 'Peripherals',
    program: /^PlayStation.*Accessories/i,
    desc: 'DualSense controller settings, including its speaker and headphone jack.' },
  { id: 'discord', name: 'Discord', icon: 'MessageCircle', kind: 'Voice chat',
    program: /^Discord$/i, procs: ['Discord'],
    desc: 'Voice chat: plays voices on the output and records from the microphone.' },
  { id: 'viber', name: 'Viber', icon: 'Phone', kind: 'Calls',
    program: /^Viber$/i, procs: ['Viber'],
    desc: 'Voice and video calls.' },
  { id: 'spotify', name: 'Spotify', icon: 'Music', kind: 'Music',
    appx: /^SpotifyAB\.SpotifyMusic/i, program: /^Spotify$/i, procs: ['Spotify'],
    desc: 'Music streaming.' },
  { id: 'vlc', name: 'VLC media player', icon: 'Disc3', kind: 'Player',
    program: /^VLC media player/i, procs: ['vlc'],
    desc: 'Video and audio player.' },
  { id: 'steam', name: 'Steam', icon: 'Gamepad2', kind: 'Games',
    program: /^Steam$/i, procs: ['steam', 'steamwebhelper'],
    desc: 'Game client; Steam Voice and game audio.' },
  { id: 'wallpaper', name: 'Wallpaper Engine', icon: 'Sparkles', kind: 'Wallpapers',
    program: /^Wallpaper Engine/i, procs: ['wallpaper64', 'wallpaper32'],
    desc: 'Animated wallpapers; some play sound or react to system audio.' },
  { id: 'obs', name: 'OBS Studio', icon: 'Radio', kind: 'Recording',
    program: /^OBS Studio/i, procs: ['obs64'],
    desc: 'Recording and streaming.' },
  { id: 'peace', name: 'Peace Equalizer', icon: 'SlidersHorizontal', kind: 'Equalizer',
    program: /^Peace/i, procs: ['Peace'],
    desc: 'Graphical interface for Equalizer APO.' },
  { id: 'voicemeeter', name: 'Voicemeeter', icon: 'Combine', kind: 'Virtual mixer',
    program: /VoiceMeeter/i, procs: ['voicemeeter', 'voicemeeterpro', 'voicemeeter8', 'voicemeeter8x64'],
    desc: 'Virtual mixer with virtual inputs and outputs.' },
  { id: 'vbcable', name: 'VB-Audio Virtual Cable', icon: 'Cable', kind: 'Virtual device',
    program: /VB-Audio|VB-Cable/i,
    desc: 'Virtual cable that routes audio from one application to another.' },
  { id: 'steelseries', name: 'SteelSeries GG / Sonar', icon: 'Headphones', kind: 'Peripherals',
    program: /^SteelSeries GG/i, procs: ['SteelSeriesGG', 'SteelSeriesSonar'],
    desc: 'SteelSeries software; Sonar creates virtual channels (game, chat, media).' },
  { id: 'dolby', name: 'Dolby Access / Atmos', icon: 'AudioWaveform', kind: 'Spatial audio',
    appx: /^DolbyLaboratories\./i, apo: /dolby/i,
    desc: 'Dolby Atmos for headphones and Dolby effects.' },
  { id: 'dts', name: 'DTS Sound Unbound', icon: 'AudioWaveform', kind: 'Spatial audio',
    appx: /^DTSInc\./i, apo: /\bdts/i,
    desc: 'DTS spatial audio.' },
  { id: 'nahimic', name: 'Nahimic', icon: 'AudioWaveform', kind: 'Effects',
    program: /Nahimic/i, appx: /Nahimic/i, apo: /nahimic|a-volute/i, procs: ['NahimicSvc64'],
    desc: 'Audio effects that motherboard and laptop makers often preinstall.' },
  { id: 'fxsound', name: 'FxSound', icon: 'AudioWaveform', kind: 'Effects',
    program: /^FxSound/i, procs: ['FxSound'],
    desc: 'Equalizer and audio enhancer.' },
  { id: 'razer', name: 'Razer Synapse / THX', icon: 'Headphones', kind: 'Peripherals',
    program: /^Razer (Synapse|THX)/i, procs: ['RazerAppEngine', 'Razer Synapse 3'],
    desc: 'Razer headsets and THX Spatial Audio.' },
];

export function findCatalogByProc(proc) {
  if (!proc) return null;
  const p = proc.toLowerCase();
  return CATALOG.find((c) => (c.sessionProcs || c.procs || []).some((x) => x.toLowerCase() === p)) || null;
}

const apoText = (a) => `${a.name || ''} ${a.dll || ''}`;

// Catalog entries found on this computer, with where each one is active.
export function detectSoftware({ inventory, runningProcs, sessions, activeDevices }) {
  const programs = (inventory && inventory.programs) || [];
  const packages = (inventory && inventory.appx) || [];
  const procs = new Set((runningProcs || []).map((p) => p.toLowerCase()));
  return CATALOG.map((c) => {
    const prog = c.program ? programs.find((p) => c.program.test(p.n)) : null;
    const pkg = c.appx ? packages.find((a) => c.appx.test(a)) : null;
    const running = (c.procs || []).some((p) => procs.has(p.toLowerCase()));
    const sessionProcs = (c.sessionProcs || c.procs || []).map((x) => x.toLowerCase());
    const sess = sessions.filter((s) => s.proc && sessionProcs.includes(s.proc.toLowerCase()));
    const apoDevs = c.apo ? activeDevices.filter((d) => d.apos.some((a) => c.apo.test(apoText(a)))) : [];
    const version = (prog && prog.v) || (pkg ? pkg.split('_')[1] : null);
    return { c, installed: !!(prog || pkg), running, sess, apoDevs, version };
  }).filter((x) => x.installed || x.running || x.sess.length || x.apoDevs.length);
}
