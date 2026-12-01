// APO (Audio Processing Object) effect chains and Equalizer APO status.

// slot -> [label, position in the chain]
export const SLOT_INFO = {
  LFX: ['Pre-mix (LFX)', 0],
  SFX: ['Per stream (SFX)', 0],
  MFX: ['Per mode (MFX)', 1],
  GFX: ['Post-mix (GFX)', 2],
  EFX: ['Per endpoint (EFX)', 2],
};

export function apoVendor(a) {
  const s = `${a.name || ''} ${a.dll || ''}`;
  if (/equalizerapo/i.test(s)) return { vendor: 'Equalizer APO', cls: 'eq' };
  if (/rtkapo|rltkapo|realtek/i.test(s)) return { vendor: 'Realtek', cls: 'rtk' };
  if (/dolby/i.test(s)) return { vendor: 'Dolby', cls: 'accent' };
  if (/nahimic|a-volute/i.test(s)) return { vendor: 'Nahimic', cls: 'accent' };
  if (/\bdts/i.test(s)) return { vendor: 'DTS', cls: 'accent' };
  if (/nvidia/i.test(s)) return { vendor: 'NVIDIA', cls: 'accent' };
  if (/voca|studio ?effects/i.test(s)) return { vendor: 'Windows Studio Effects', cls: 'win' };
  if (/WMALFXGFXDSP|^WM |\\windows\\system32\\[^\\]+$/i.test(s)) return { vendor: 'Windows', cls: 'win' };
  return { vendor: a.name || a.clsid, cls: '' };
}

// Is Equalizer APO really processing audio? true / false / null (not verified yet).
// Source 1: modules loaded in audiodg.exe (needs admin). Source 2: the tone test (no admin).
export function eqLoaded(state, eqTest) {
  const dg = state && state.audiodg;
  if (dg) return dg.some((m) => /equalizerapo/i.test(m));
  if (eqTest && eqTest.verdict === 'active') return true;
  if (eqTest && eqTest.verdict === 'inactive') return false;
  return null;
}

export function eqVerifiedBy(state, eqTest) {
  if (state && state.audiodg) return 'audiodg';
  if (eqTest && (eqTest.verdict === 'active' || eqTest.verdict === 'inactive')) return 'tone';
  return null;
}

// Ordered APO chain of a device. "ignored" marks effects known not to run: audio enhancements are
// off for the device, or Equalizer APO was verified as not loaded.
export function apoChain(device, eqIsLoaded) {
  return device.apos
    .map((a) => {
      const v = apoVendor(a);
      let ignored = device.sysFxDisabled === 1;
      if (v.cls === 'eq' && eqIsLoaded === false) ignored = true;
      return { ...a, ...v, ignored };
    })
    .sort((x, y) => (SLOT_INFO[x.slot] || ['', 9])[1] - (SLOT_INFO[y.slot] || ['', 9])[1] || (x.composite ? 1 : 0) - (y.composite ? 1 : 0));
}
