// Tracks audio endpoints (outputs and inputs): properties, format, volume, peak meters, defaults.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using NenadHelper.Core;
using NenadHelper.Interop;

namespace NenadHelper.Audio
{
    class DeviceMonitor
    {
        static readonly PROPERTYKEY PK_FriendlyName = new PROPERTYKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 14);
        static readonly PROPERTYKEY PK_DeviceDesc = new PROPERTYKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 2);
        static readonly PROPERTYKEY PK_EnumeratorName = new PROPERTYKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 24);
        static readonly PROPERTYKEY PK_IfaceName = new PROPERTYKEY("026e516e-b814-414b-83cd-856d6fef4822", 2);
        static readonly PROPERTYKEY PK_FormFactor = new PROPERTYKEY("1da5d803-d492-4edd-8c23-e0c0ffee7f0e", 0);
        static readonly PROPERTYKEY PK_DeviceFormat = new PROPERTYKEY("f19f064d-082c-4e27-bc73-6882a1bb8e4c", 0);
        // icon chosen in the Sound control panel, e.g. "%windir%\system32\mmres.dll,14" (headphones)
        static readonly PROPERTYKEY PK_IconPath = new PROPERTYKEY("259abffc-50a7-47ce-af08-68c9a7d73366", 12);

        static readonly string[] Flows = { "render", "capture" };
        static readonly string[] Roles = { "console", "multimedia", "comm" };

        readonly IMMDeviceEnumerator enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo();
        readonly Dictionary<string, AudioDevice> devices = new Dictionary<string, AudioDevice>();
        readonly Dictionary<string, string> defaults = new Dictionary<string, string>();
        bool inputMonitor;

        public DeviceMonitor(bool inputMonitor)
        {
            this.inputMonitor = inputMonitor;
        }

        public IMMDeviceEnumerator Enumerator { get { return enumerator; } }
        public IEnumerable<AudioDevice> Devices { get { return devices.Values; } }
        public bool InputMonitor { get { return inputMonitor; } }

        public AudioDevice Find(int key)
        {
            foreach (var d in devices.Values) if (d.Key == key) return d;
            return null;
        }

        // ------------------------------------------------------------ refresh

        public void Refresh(long now)
        {
            foreach (var d in devices.Values) d.Seen = false;
            Enumerate(CoreAudio.FLOW_RENDER, now);
            Enumerate(CoreAudio.FLOW_CAPTURE, now);
            var gone = new List<string>();
            foreach (var kv in devices) if (!kv.Value.Seen) gone.Add(kv.Key);
            foreach (var id in gone) { StopMonitor(devices[id]); devices.Remove(id); }
            ReadDefaults();
        }

        void ReadDefaults()
        {
            defaults.Clear();
            for (int f = 0; f < 2; f++)
                for (int r = 0; r < 3; r++)
                {
                    IMMDevice dev;
                    if (enumerator.GetDefaultAudioEndpoint(f, r, out dev) != 0 || dev == null) continue;
                    string id;
                    if (dev.GetId(out id) == 0) defaults[Flows[f] + "." + Roles[r]] = id;
                }
        }

        void Enumerate(int flow, long now)
        {
            IMMDeviceCollection col;
            int mask = CoreAudio.STATE_ACTIVE | CoreAudio.STATE_DISABLED | CoreAudio.STATE_UNPLUGGED;
            if (enumerator.EnumAudioEndpoints(flow, mask, out col) != 0 || col == null) return;
            int count;
            col.GetCount(out count);
            for (int i = 0; i < count; i++)
            {
                IMMDevice dev;
                if (col.Item(i, out dev) != 0 || dev == null) continue;
                string id;
                if (dev.GetId(out id) != 0 || id == null) continue;
                int state;
                dev.GetState(out state);
                Track(dev, id, state, flow == CoreAudio.FLOW_CAPTURE, now);
            }
        }

        void Track(IMMDevice dev, string id, int state, bool capture, long now)
        {
            AudioDevice e;
            if (!devices.TryGetValue(id, out e))
            {
                e = new AudioDevice();
                e.Id = id;
                e.Key = Keys.For(id);
                e.IsCapture = capture;
                int dot = id.LastIndexOf('.');
                e.Guid = (dot >= 0 ? id.Substring(dot + 1) : id).ToLowerInvariant();
                devices[id] = e;
            }
            e.Seen = true;
            e.Dev = dev;
            if (e.State != state)
            {
                // state change: drop activated interfaces so they get rebuilt
                StopMonitor(e);
                e.Meter = null;
                e.Vol = null;
                e.SessionManager = null;
                e.InfoAt = -1;
            }
            e.State = state;

            if (e.InfoAt < 0 || now - e.InfoAt > 5000) { ReadInfo(e); e.InfoAt = now; }

            if (state != CoreAudio.STATE_ACTIVE) return;
            if (e.Meter == null) e.Meter = CoreAudio.Activate(dev, CoreAudio.IID_Meter) as IAudioMeterInformation;
            if (e.Vol == null) e.Vol = CoreAudio.Activate(dev, CoreAudio.IID_EndpointVolume) as IAudioEndpointVolume;
            if (e.SessionManager == null) e.SessionManager = CoreAudio.Activate(dev, CoreAudio.IID_SessionManager2) as IAudioSessionManager2;
            if (e.IsCapture && inputMonitor && e.MonitorClient == null && now >= e.MonitorRetryAt) StartMonitor(e, now);
        }

        static void ReadInfo(AudioDevice e)
        {
            IPropertyStore ps;
            if (e.Dev.OpenPropertyStore(0, out ps) == 0 && ps != null)
            {
                e.Name = PropertyStore.GetString(ps, PK_FriendlyName);
                e.Desc = PropertyStore.GetString(ps, PK_DeviceDesc);
                e.Iface = PropertyStore.GetString(ps, PK_IfaceName);
                e.Bus = PropertyStore.GetString(ps, PK_EnumeratorName);
                e.FormFactor = PropertyStore.GetUInt(ps, PK_FormFactor);
                e.IconPath = PropertyStore.GetString(ps, PK_IconPath);
                ReadFormat(e, PropertyStore.GetBlob(ps, PK_DeviceFormat));
            }
            ApoReader.ReadInto(e);
        }

        // WAVEFORMATEX / WAVEFORMATEXTENSIBLE
        static void ReadFormat(AudioDevice e, byte[] wf)
        {
            if (wf == null || wf.Length < 16) return;
            int tag = BitConverter.ToUInt16(wf, 0);
            e.Channels = BitConverter.ToUInt16(wf, 2);
            e.Rate = BitConverter.ToInt32(wf, 4);
            e.Bits = BitConverter.ToUInt16(wf, 14);
            e.IsFloat = tag == 3;
            if (tag == 0xFFFE && wf.Length >= 40)
            {
                int valid = BitConverter.ToUInt16(wf, 18);
                if (valid > 0) e.Bits = valid;
                e.IsFloat = BitConverter.ToUInt32(wf, 24) == 3;
            }
        }

        // ------------------------------------------------------------ input metering
        // Endpoint peak meters for inputs only report while some stream is open on the device,
        // so a shared-mode capture stream is kept open (same trick the Windows Sound panel uses).

        public void SetInputMonitor(bool on)
        {
            inputMonitor = on;
            if (!on) foreach (var d in devices.Values) StopMonitor(d);
        }

        static void StartMonitor(AudioDevice e, long now)
        {
            e.MonitorRetryAt = now + 10000;
            var client = CoreAudio.Activate(e.Dev, CoreAudio.IID_AudioClient) as IAudioClient;
            if (client == null) return;
            IntPtr fmt;
            if (client.GetMixFormat(out fmt) != 0 || fmt == IntPtr.Zero) return;
            try
            {
                if (client.Initialize(0, 0, 2000000, 0, fmt, IntPtr.Zero) != 0) return;
                if (client.Start() != 0) return;
                e.MonitorClient = client;
            }
            finally { Marshal.FreeCoTaskMem(fmt); }
        }

        static void StopMonitor(AudioDevice e)
        {
            if (e.MonitorClient == null) return;
            try { e.MonitorClient.Stop(); } catch { }
            try { Marshal.ReleaseComObject(e.MonitorClient); } catch { }
            e.MonitorClient = null;
            e.MonitorRetryAt = 0;
        }

        // ------------------------------------------------------------ commands

        // role: "all" | "console" (console + multimedia) | "comm"
        public void SetDefault(string role, string id)
        {
            var pc = (IPolicyConfig)new PolicyConfigCo();
            if (role == "all" || role == "console") { pc.SetDefaultEndpoint(id, 0); pc.SetDefaultEndpoint(id, 1); }
            if (role == "all" || role == "comm") pc.SetDefaultEndpoint(id, 2);
        }

        public void SetVolume(int key, float level)
        {
            var d = Find(key);
            if (d == null || d.Vol == null) return;
            Guid ctx = Guid.Empty;
            d.Vol.SetMasterVolumeLevelScalar(Parse.Clamp01(level), ref ctx);
        }

        public void SetMute(int key, bool mute)
        {
            var d = Find(key);
            if (d == null || d.Vol == null) return;
            Guid ctx = Guid.Empty;
            d.Vol.SetMute(mute, ref ctx);
        }

        // ------------------------------------------------------------ JSON

        public void AppendDefaults(StringBuilder sb)
        {
            sb.Append('{');
            bool first = true;
            foreach (var kv in defaults)
            {
                if (!first) sb.Append(',');
                first = false;
                Json.Str(sb, kv.Key);
                sb.Append(':');
                Json.Str(sb, kv.Value);
            }
            sb.Append('}');
        }

        public void AppendDevices(StringBuilder sb)
        {
            sb.Append('[');
            bool first = true;
            foreach (var d in devices.Values)
            {
                if (!first) sb.Append(',');
                first = false;
                AppendDevice(sb, d);
            }
            sb.Append(']');
        }

        static void AppendDevice(StringBuilder sb, AudioDevice d)
        {
            sb.Append("{\"key\":").Append(d.Key);
            sb.Append(",\"id\":"); Json.Str(sb, d.Id);
            sb.Append(",\"guid\":"); Json.Str(sb, d.Guid);
            sb.Append(",\"flow\":\"").Append(d.IsCapture ? "capture" : "render").Append('"');
            sb.Append(",\"state\":").Append(d.State);
            sb.Append(",\"name\":"); Json.Str(sb, d.Name);
            sb.Append(",\"desc\":"); Json.Str(sb, d.Desc);
            sb.Append(",\"iface\":"); Json.Str(sb, d.Iface);
            sb.Append(",\"bus\":"); Json.Str(sb, d.Bus);
            sb.Append(",\"formFactor\":").Append(d.FormFactor);
            sb.Append(",\"iconPath\":"); Json.Str(sb, d.IconPath);
            sb.Append(",\"channels\":").Append(d.Channels);
            sb.Append(",\"rate\":").Append(d.Rate);
            sb.Append(",\"bits\":").Append(d.Bits);
            sb.Append(",\"float\":").Append(Json.Bool(d.IsFloat));
            sb.Append(",\"sysFxDisabled\":").Append(d.SysFxDisabled);
            sb.Append(",\"monitoring\":").Append(Json.Bool(d.MonitorClient != null));
            if (d.Vol != null)
            {
                float v = 0, db = 0;
                bool m = false;
                d.Vol.GetMasterVolumeLevelScalar(out v);
                d.Vol.GetMasterVolumeLevel(out db);
                d.Vol.GetMute(out m);
                sb.Append(",\"volume\":").Append(Json.Num(v));
                sb.Append(",\"volumeDb\":").Append(Json.Num(db));
                sb.Append(",\"mute\":").Append(Json.Bool(m));
            }
            sb.Append(",\"apos\":[");
            for (int i = 0; i < d.Apos.Count; i++)
            {
                var a = d.Apos[i];
                if (i > 0) sb.Append(',');
                sb.Append("{\"slot\":\"").Append(a.Slot).Append('"');
                sb.Append(",\"composite\":").Append(Json.Bool(a.Composite));
                sb.Append(",\"clsid\":"); Json.Str(sb, a.Clsid);
                sb.Append(",\"name\":"); Json.Str(sb, a.Name);
                sb.Append(",\"dll\":"); Json.Str(sb, a.Dll);
                sb.Append('}');
            }
            sb.Append("]}");
        }

        // "key": [peak per channel]
        public void AppendMeters(StringBuilder sb)
        {
            sb.Append('{');
            bool first = true;
            foreach (var d in devices.Values)
            {
                if (d.Meter == null) continue;
                int n;
                if (d.Meter.GetMeteringChannelCount(out n) != 0) continue;
                n = Math.Max(1, Math.Min(n, 16));
                var peaks = new float[n];
                if (d.Meter.GetChannelsPeakValues(n, peaks) != 0) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append('"').Append(d.Key).Append("\":[");
                for (int i = 0; i < n; i++) { if (i > 0) sb.Append(','); sb.Append(Json.Num(peaks[i])); }
                sb.Append(']');
            }
            sb.Append('}');
        }
    }
}
