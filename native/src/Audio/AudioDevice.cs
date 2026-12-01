// Audio endpoint model and the registry reader for its APO effect chain.
using System;
using System.Collections.Generic;
using Microsoft.Win32;
using NenadHelper.Interop;

namespace NenadHelper.Audio
{
    class ApoInfo
    {
        public string Slot;
        public bool Composite;
        public string Clsid;
        public string Name;
        public string Dll;
    }

    class AudioDevice
    {
        public int Key;
        public string Id;
        public string Guid;
        public bool IsCapture;
        public int State;
        public IMMDevice Dev;
        public IAudioMeterInformation Meter;
        public IAudioEndpointVolume Vol;
        public IAudioSessionManager2 SessionManager;
        public IAudioClient MonitorClient; // capture stream kept open for input metering
        public long MonitorRetryAt;
        public bool Seen;
        public long InfoAt = -1;
        public string Name, Desc, Iface, Bus, IconPath;
        public int FormFactor = -1;
        public int Channels, Rate, Bits;
        public bool IsFloat;
        public int SysFxDisabled = -1;
        public List<ApoInfo> Apos = new List<ApoInfo>();
    }

    // Reads the APO (Audio Processing Object) chain of an endpoint from its FxProperties key.
    static class ApoReader
    {
        const string MmDevicesKey = @"SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\";
        const string FxGuid = "{d04e05a6-594b-4fb6-a80d-01af5eed7d1d}";
        const string DisableSysFxValue = "{1da5d803-d492-4edd-8c23-e0c0ffee7f0e},5";

        // property ids of the FX slots; 13-15 are the composite (multi-APO) variants
        static readonly int[] SlotPids = { 1, 2, 5, 6, 7, 13, 14, 15 };
        static readonly string[] SlotNames = { "LFX", "GFX", "SFX", "MFX", "EFX", "SFX", "MFX", "EFX" };

        static readonly Dictionary<string, string[]> ClsidCache = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);

        public static void ReadInto(AudioDevice d)
        {
            d.Apos.Clear();
            d.SysFxDisabled = -1;
            string path = MmDevicesKey + (d.IsCapture ? "Capture\\" : "Render\\") + d.Guid + "\\FxProperties";
            using (var hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (var fx = hk.OpenSubKey(path))
            {
                if (fx == null) return;
                object disabled = fx.GetValue(DisableSysFxValue);
                if (disabled is int) d.SysFxDisabled = (int)disabled;
                for (int i = 0; i < SlotPids.Length; i++)
                {
                    object v = fx.GetValue(FxGuid + "," + SlotPids[i]);
                    var list = new List<string>();
                    if (v is string) list.Add((string)v);
                    else if (v is string[]) list.AddRange((string[])v);
                    foreach (string raw in list)
                    {
                        string clsid = raw.Trim();
                        if (clsid.Length == 0 || clsid.StartsWith("{00000000-0000-0000-0000-000000000000}")) continue;
                        string[] info = Resolve(clsid);
                        var a = new ApoInfo();
                        a.Slot = SlotNames[i];
                        a.Composite = SlotPids[i] >= 13;
                        a.Clsid = clsid;
                        a.Name = info[0];
                        a.Dll = info[1];
                        d.Apos.Add(a);
                    }
                }
            }
        }

        // CLSID -> [class name, DLL path]
        static string[] Resolve(string clsid)
        {
            string[] r;
            if (ClsidCache.TryGetValue(clsid, out r)) return r;
            r = new string[2];
            try
            {
                using (var hk = RegistryKey.OpenBaseKey(RegistryHive.ClassesRoot, RegistryView.Registry64))
                using (var k = hk.OpenSubKey("CLSID\\" + clsid))
                {
                    if (k != null)
                    {
                        r[0] = k.GetValue("") as string;
                        using (var ip = k.OpenSubKey("InprocServer32"))
                            if (ip != null) r[1] = Environment.ExpandEnvironmentVariables((ip.GetValue("") as string) ?? "");
                    }
                }
            }
            catch { }
            ClsidCache[clsid] = r;
            return r;
        }
    }
}
