// Nenad Utility helper: reads Windows Core Audio state and streams it as JSON lines on stdout.
// Written for the C# 5 compiler that ships with .NET Framework (csc.exe), so no newer syntax.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using Microsoft.Win32;

namespace NenadUtility
{
    [StructLayout(LayoutKind.Sequential)]
    struct PROPERTYKEY
    {
        public Guid fmtid;
        public int pid;
        public PROPERTYKEY(string g, int p) { fmtid = new Guid(g); pid = p; }
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PROPVARIANT
    {
        public ushort vt;
        public ushort r1;
        public ushort r2;
        public ushort r3;
        public IntPtr p1;
        public IntPtr p2;
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCo { }

    [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")]
    class PolicyConfigCo { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int Item(int index, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out int state);
    }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetAt(int index, out PROPERTYKEY key);
        [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int GetChannelCount(out int count);
        [PreserveSig] int SetMasterVolumeLevel(float db, ref Guid ctx);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        [PreserveSig] int GetMasterVolumeLevel(out float db);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(int channel, float db, ref Guid ctx);
        [PreserveSig] int SetChannelVolumeLevelScalar(int channel, float level, ref Guid ctx);
        [PreserveSig] int GetChannelVolumeLevel(int channel, out float db);
        [PreserveSig] int GetChannelVolumeLevelScalar(int channel, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation
    {
        [PreserveSig] int GetPeakValue(out float peak);
        [PreserveSig] int GetMeteringChannelCount(out int count);
        [PreserveSig] int GetChannelsPeakValues(int count, [In, Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 0)] float[] peaks);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionManager2
    {
        [PreserveSig] int GetAudioSessionControl(IntPtr sessionGuid, int flags, out IntPtr control);
        [PreserveSig] int GetSimpleAudioVolume(IntPtr sessionGuid, int flags, out IntPtr volume);
        [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator sessionEnum);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionEnumerator
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session);
    }

    [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl2
    {
        [PreserveSig] int GetState(out int state);
        [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, ref Guid ctx);
        [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
        [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, ref Guid ctx);
        [PreserveSig] int GetGroupingParam(out Guid param);
        [PreserveSig] int SetGroupingParam(ref Guid param, ref Guid ctx);
        [PreserveSig] int RegisterAudioSessionNotification(IntPtr notify);
        [PreserveSig] int UnregisterAudioSessionNotification(IntPtr notify);
        [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetProcessId(out int pid);
        [PreserveSig] int IsSystemSoundsSession();
    }

    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISimpleAudioVolume
    {
        [PreserveSig] int SetMasterVolume(float level, ref Guid ctx);
        [PreserveSig] int GetMasterVolume(out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        [PreserveSig] int Initialize(int shareMode, int streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
        [PreserveSig] int GetBufferSize(out int frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out int padding);
        [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long defaultPeriod, out long minPeriod);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioRenderClient
    {
        [PreserveSig] int GetBuffer(int frames, out IntPtr data);
        [PreserveSig] int ReleaseBuffer(int frames, int flags);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out int frames, out int flags, out long devicePosition, out long qpcPosition);
        [PreserveSig] int ReleaseBuffer(int frames);
        [PreserveSig] int GetNextPacketSize(out int frames);
    }

    // Undocumented but long-stable interface used by the Windows sound panel to change the default device.
    [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig
    {
        [PreserveSig] int GetMixFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr format);
        [PreserveSig] int GetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, int def, IntPtr format);
        [PreserveSig] int ResetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id);
        [PreserveSig] int SetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr endpointFormat, IntPtr mixFormat);
        [PreserveSig] int GetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, int def, IntPtr defaultPeriod, IntPtr minPeriod);
        [PreserveSig] int SetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr period);
        [PreserveSig] int GetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr mode);
        [PreserveSig] int SetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr mode);
        [PreserveSig] int GetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, int fxStore, IntPtr key, IntPtr value);
        [PreserveSig] int SetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, int fxStore, IntPtr key, IntPtr value);
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
        [PreserveSig] int SetEndpointVisibility([MarshalAs(UnmanagedType.LPWStr)] string id, int visible);
    }

    class ApoInfo
    {
        public string Slot;
        public bool Composite;
        public string Clsid;
        public string Name;
        public string Dll;
    }

    class DevEntry
    {
        public int Key;
        public string Id;
        public string Guid;
        public bool IsCapture;
        public int State;
        public IMMDevice Dev;
        public IAudioMeterInformation Meter;
        public IAudioEndpointVolume Vol;
        public IAudioSessionManager2 SessMgr;
        public IAudioClient CaptureClient;
        public long CaptureRetryAt;
        public bool Seen;
        public long InfoAt = -1;
        public string Name, Desc, Iface, Bus;
        public int FormFactor = -1;
        public int Channels, Rate, Bits;
        public bool IsFloat;
        public int SysFxDisabled = -1;
        public List<ApoInfo> Apos = new List<ApoInfo>();
    }

    class SessEntry
    {
        public int Key;
        public string InstanceId;
        public int DevKey;
        public IAudioSessionControl2 Ctl;
        public IAudioMeterInformation Meter;
        public ISimpleAudioVolume Vol;
        public bool Seen;
    }

    class ProcInfo
    {
        public string Name, Path, Desc;
    }

    static class Program
    {
        const int CLSCTX_ALL = 23;
        const int STATE_ACTIVE = 1, STATE_DISABLED = 2, STATE_UNPLUGGED = 8;

        static readonly PROPERTYKEY PK_FriendlyName = new PROPERTYKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 14);
        static readonly PROPERTYKEY PK_DeviceDesc = new PROPERTYKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 2);
        static readonly PROPERTYKEY PK_EnumeratorName = new PROPERTYKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 24);
        static readonly PROPERTYKEY PK_IfaceName = new PROPERTYKEY("026e516e-b814-414b-83cd-856d6fef4822", 2);
        static readonly PROPERTYKEY PK_FormFactor = new PROPERTYKEY("1da5d803-d492-4edd-8c23-e0c0ffee7f0e", 0);
        static readonly PROPERTYKEY PK_DeviceFormat = new PROPERTYKEY("f19f064d-082c-4e27-bc73-6882a1bb8e4c", 0);

        static Guid IID_Meter = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
        static Guid IID_EndpointVolume = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        static Guid IID_SessionManager2 = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
        static Guid IID_AudioClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");

        const string MMDEV_KEY = @"SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\";
        const string FX_GUID = "{d04e05a6-594b-4fb6-a80d-01af5eed7d1d}";

        [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT pv);
        [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder sb, ref int size);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

        static StreamWriter Out;
        static readonly ConcurrentQueue<string> Cmds = new ConcurrentQueue<string>();
        static IMMDeviceEnumerator Enumr;
        static readonly Dictionary<string, DevEntry> Devs = new Dictionary<string, DevEntry>();
        static readonly Dictionary<string, SessEntry> Sess = new Dictionary<string, SessEntry>();
        static readonly Dictionary<string, int> KeyMap = new Dictionary<string, int>();
        static int NextKey = 1;
        static bool InputMonitor = true;
        static readonly HashSet<string> IconsSent = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        static readonly Dictionary<int, ProcInfo> ProcCache = new Dictionary<int, ProcInfo>();
        static readonly Dictionary<string, string[]> ClsidCache = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        static readonly Dictionary<string, string> Defaults = new Dictionary<string, string>();
        static string[] ProcNames = new string[0];
        static List<string> DgModules;
        static bool DgAccess;
        static readonly int MyPid = Process.GetCurrentProcess().Id;
        static readonly Stopwatch Clock = Stopwatch.StartNew();
        static bool IsAdmin;

        [MTAThread]
        static void Main(string[] args)
        {
            Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
            Out.AutoFlush = false;
            try { IsAdmin = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator); } catch { }
            foreach (string a in args) if (a == "--no-input-monitor") InputMonitor = false;

            Enumr = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo();

            Thread reader = new Thread(ReadStdin);
            reader.IsBackground = true;
            reader.Start();

            long lastBt = -100000;
            long lastState = -100000, lastInv = -100000, lastProcs = -100000, lastDg = -100000, lastProcCacheClear = 0;
            while (true)
            {
                bool dirty = false;
                string cmd;
                while (Cmds.TryDequeue(out cmd))
                {
                    try { if (HandleCommand(cmd)) dirty = true; }
                    catch (Exception ex) { EmitError("cmd: " + ex.Message); }
                }
                long now = Clock.ElapsedMilliseconds;
                if (now - lastProcs >= 3000) { RefreshProcNames(); lastProcs = now; }
                if (now - lastProcCacheClear >= 60000) { ProcCache.Clear(); lastProcCacheClear = now; }
                if (dirty || now - lastState >= 1000)
                {
                    try { Refresh(now); } catch (Exception ex) { EmitError("refresh: " + ex.Message); }
                    if (now - lastDg >= 10000) { CheckAudiodg(); lastDg = now; }
                    try { EmitState(); } catch (Exception ex) { EmitError("state: " + ex.Message); }
                    lastState = now;
                }
                if (now - lastInv >= 20000)
                {
                    try { EmitInventory(); } catch (Exception ex) { EmitError("inv: " + ex.Message); }
                    lastInv = now;
                }
                if (now - lastBt >= 2000 && !BatteryScanRunning)
                {
                    // runs on its own thread: reading game controllers can take a second
                    BatteryScanRunning = true;
                    var bt = new Thread(() =>
                    {
                        try { EmitBatteries(); } catch (Exception ex) { EmitError("bt: " + ex.Message); }
                        finally { BatteryScanRunning = false; }
                    });
                    bt.IsBackground = true;
                    bt.Start();
                    lastBt = now;
                }
                try { EmitMeters(); } catch (Exception ex) { EmitError("meters: " + ex.Message); }
                Thread.Sleep(33);
            }
        }

        static void ReadStdin()
        {
            var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            while (true)
            {
                string line = input.ReadLine();
                if (line == null) { Environment.Exit(0); }
                line = line.Trim();
                if (line.Length > 0) Cmds.Enqueue(line);
            }
        }

        // ---------------------------------------------------------------- commands

        static bool HandleCommand(string line)
        {
            string[] p = line.Split(new[] { ' ' }, 3);
            string c = p[0];
            Guid ctx = Guid.Empty;
            if (c == "refresh") return true;
            if (c == "inputmon" && p.Length > 1)
            {
                InputMonitor = p[1] == "1";
                if (!InputMonitor) foreach (var d in Devs.Values) StopCapture(d);
                return true;
            }
            if (c == "default" && p.Length > 2)
            {
                var pc = (IPolicyConfig)new PolicyConfigCo();
                string id = p[2];
                if (p[1] == "all" || p[1] == "console") { pc.SetDefaultEndpoint(id, 0); pc.SetDefaultEndpoint(id, 1); }
                if (p[1] == "all" || p[1] == "comm") pc.SetDefaultEndpoint(id, 2);
                return true;
            }
            if ((c == "vol" || c == "mute") && p.Length > 2)
            {
                DevEntry d = FindDev(ParseInt(p[1]));
                if (d == null || d.Vol == null) return false;
                if (c == "vol") d.Vol.SetMasterVolumeLevelScalar(Clamp01(ParseFloat(p[2])), ref ctx);
                else d.Vol.SetMute(p[2] == "1", ref ctx);
                return false;
            }
            if (c == "eqtest" && p.Length > 2)
            {
                string[] fs = p[2].Split(' ');
                DevEntry d = FindDev(ParseInt(p[1]));
                if (d == null || d.IsCapture || fs.Length < 2) return false;
                StartEqTest(d.Id, d.Key, ParseFloat(fs[0]), ParseFloat(fs[1]));
                return false;
            }
            if ((c == "svol" || c == "smute") && p.Length > 2)
            {
                SessEntry s = FindSess(ParseInt(p[1]));
                if (s == null || s.Vol == null) return false;
                if (c == "svol") s.Vol.SetMasterVolume(Clamp01(ParseFloat(p[2])), ref ctx);
                else s.Vol.SetMute(p[2] == "1", ref ctx);
                return false;
            }
            return false;
        }

        static DevEntry FindDev(int key) { foreach (var d in Devs.Values) if (d.Key == key) return d; return null; }
        static SessEntry FindSess(int key) { foreach (var s in Sess.Values) if (s.Key == key) return s; return null; }
        static int ParseInt(string s) { int v; int.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out v); return v; }
        static float ParseFloat(string s) { float v; float.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out v); return v; }
        static float Clamp01(float v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

        static int KeyFor(string id)
        {
            int k;
            if (!KeyMap.TryGetValue(id, out k)) { k = NextKey++; KeyMap[id] = k; }
            return k;
        }

        // ---------------------------------------------------------------- refresh

        static void Refresh(long now)
        {
            foreach (var d in Devs.Values) d.Seen = false;
            EnumerateFlow(0, now);
            EnumerateFlow(1, now);
            var gone = new List<string>();
            foreach (var kv in Devs) if (!kv.Value.Seen) gone.Add(kv.Key);
            foreach (var id in gone) { StopCapture(Devs[id]); Devs.Remove(id); }

            Defaults.Clear();
            string[] flows = { "render", "capture" };
            string[] roles = { "console", "multimedia", "comm" };
            for (int f = 0; f < 2; f++)
                for (int r = 0; r < 3; r++)
                {
                    IMMDevice dev;
                    if (Enumr.GetDefaultAudioEndpoint(f, r, out dev) == 0 && dev != null)
                    {
                        string id;
                        if (dev.GetId(out id) == 0) Defaults[flows[f] + "." + roles[r]] = id;
                    }
                }

            RefreshSessions();
        }

        static void EnumerateFlow(int flow, long now)
        {
            IMMDeviceCollection col;
            if (Enumr.EnumAudioEndpoints(flow, STATE_ACTIVE | STATE_DISABLED | STATE_UNPLUGGED, out col) != 0 || col == null) return;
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

                DevEntry e;
                if (!Devs.TryGetValue(id, out e))
                {
                    e = new DevEntry();
                    e.Id = id;
                    e.Key = KeyFor(id);
                    e.IsCapture = flow == 1;
                    int dot = id.LastIndexOf('.');
                    e.Guid = dot >= 0 ? id.Substring(dot + 1).ToLowerInvariant() : id.ToLowerInvariant();
                    Devs[id] = e;
                }
                e.Seen = true;
                e.Dev = dev;
                if (e.State != state)
                {
                    // state change: drop activated interfaces so they get rebuilt
                    StopCapture(e);
                    e.Meter = null; e.Vol = null; e.SessMgr = null;
                    e.InfoAt = -1;
                }
                e.State = state;

                if (e.InfoAt < 0 || now - e.InfoAt > 5000) { ReadInfo(e); e.InfoAt = now; }

                if (state == STATE_ACTIVE)
                {
                    if (e.Meter == null) e.Meter = Activate(dev, IID_Meter) as IAudioMeterInformation;
                    if (e.Vol == null) e.Vol = Activate(dev, IID_EndpointVolume) as IAudioEndpointVolume;
                    if (e.SessMgr == null) e.SessMgr = Activate(dev, IID_SessionManager2) as IAudioSessionManager2;
                    if (e.IsCapture && InputMonitor && e.CaptureClient == null && now >= e.CaptureRetryAt) StartCapture(e, now);
                }
            }
        }

        static object Activate(IMMDevice dev, Guid iid)
        {
            object o;
            try { if (dev.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o) == 0) return o; }
            catch { }
            return null;
        }

        // Endpoint peak meters for inputs only report while some stream is open on the device,
        // so open a shared-mode capture stream (same trick the Windows Sound panel uses).
        static void StartCapture(DevEntry e, long now)
        {
            e.CaptureRetryAt = now + 10000;
            var client = Activate(e.Dev, IID_AudioClient) as IAudioClient;
            if (client == null) return;
            IntPtr fmt;
            if (client.GetMixFormat(out fmt) != 0 || fmt == IntPtr.Zero) return;
            try
            {
                if (client.Initialize(0, 0, 2000000, 0, fmt, IntPtr.Zero) != 0) return;
                if (client.Start() != 0) return;
                e.CaptureClient = client;
            }
            finally { Marshal.FreeCoTaskMem(fmt); }
        }

        static void StopCapture(DevEntry e)
        {
            if (e.CaptureClient == null) return;
            try { e.CaptureClient.Stop(); } catch { }
            try { Marshal.ReleaseComObject(e.CaptureClient); } catch { }
            e.CaptureClient = null;
            e.CaptureRetryAt = 0;
        }

        static void ReadInfo(DevEntry e)
        {
            IPropertyStore ps;
            if (e.Dev.OpenPropertyStore(0, out ps) == 0 && ps != null)
            {
                e.Name = GetString(ps, PK_FriendlyName);
                e.Desc = GetString(ps, PK_DeviceDesc);
                e.Iface = GetString(ps, PK_IfaceName);
                e.Bus = GetString(ps, PK_EnumeratorName);
                e.FormFactor = GetUInt(ps, PK_FormFactor);
                byte[] wf = GetBlob(ps, PK_DeviceFormat);
                if (wf != null && wf.Length >= 16)
                {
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
            }
            ReadApos(e);
        }

        static string GetString(IPropertyStore ps, PROPERTYKEY key)
        {
            PROPVARIANT pv;
            if (ps.GetValue(ref key, out pv) != 0) return null;
            string s = null;
            if (pv.vt == 31 && pv.p1 != IntPtr.Zero) s = Marshal.PtrToStringUni(pv.p1);
            PropVariantClear(ref pv);
            return s;
        }

        static int GetUInt(IPropertyStore ps, PROPERTYKEY key)
        {
            PROPVARIANT pv;
            if (ps.GetValue(ref key, out pv) != 0) return -1;
            int v = -1;
            if (pv.vt == 19 || pv.vt == 3) v = (int)(pv.p1.ToInt64() & 0xFFFFFFFF);
            PropVariantClear(ref pv);
            return v;
        }

        static byte[] GetBlob(IPropertyStore ps, PROPERTYKEY key)
        {
            PROPVARIANT pv;
            if (ps.GetValue(ref key, out pv) != 0) return null;
            byte[] data = null;
            if (pv.vt == 65)
            {
                int cb = (int)(pv.p1.ToInt64() & 0xFFFFFFFF);
                if (cb > 0 && cb < 4096 && pv.p2 != IntPtr.Zero)
                {
                    data = new byte[cb];
                    Marshal.Copy(pv.p2, data, 0, cb);
                }
            }
            PropVariantClear(ref pv);
            return data;
        }

        static void ReadApos(DevEntry e)
        {
            e.Apos.Clear();
            e.SysFxDisabled = -1;
            string path = MMDEV_KEY + (e.IsCapture ? "Capture\\" : "Render\\") + e.Guid + "\\FxProperties";
            using (var hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (var fx = hk.OpenSubKey(path))
            {
                if (fx == null) return;
                object dis = fx.GetValue("{1da5d803-d492-4edd-8c23-e0c0ffee7f0e},5");
                if (dis is int) e.SysFxDisabled = (int)dis;
                int[] pids = { 1, 2, 5, 6, 7, 13, 14, 15 };
                string[] slots = { "LFX", "GFX", "SFX", "MFX", "EFX", "SFX", "MFX", "EFX" };
                for (int i = 0; i < pids.Length; i++)
                {
                    object v = fx.GetValue(FX_GUID + "," + pids[i]);
                    var list = new List<string>();
                    if (v is string) list.Add((string)v);
                    else if (v is string[]) list.AddRange((string[])v);
                    foreach (string raw in list)
                    {
                        string clsid = raw.Trim();
                        if (clsid.Length == 0 || clsid.StartsWith("{00000000-0000-0000-0000-000000000000}")) continue;
                        string[] info = ResolveClsid(clsid);
                        var a = new ApoInfo();
                        a.Slot = slots[i];
                        a.Composite = pids[i] >= 13;
                        a.Clsid = clsid;
                        a.Name = info[0];
                        a.Dll = info[1];
                        e.Apos.Add(a);
                    }
                }
            }
        }

        static string[] ResolveClsid(string clsid)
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

        static void RefreshSessions()
        {
            foreach (var s in Sess.Values) s.Seen = false;
            foreach (var d in Devs.Values)
            {
                if (d.State != STATE_ACTIVE || d.SessMgr == null) continue;
                IAudioSessionEnumerator en;
                try { if (d.SessMgr.GetSessionEnumerator(out en) != 0 || en == null) continue; }
                catch { continue; }
                int count;
                en.GetCount(out count);
                for (int i = 0; i < count; i++)
                {
                    object o;
                    if (en.GetSession(i, out o) != 0 || o == null) continue;
                    var ctl = o as IAudioSessionControl2;
                    if (ctl == null) continue;
                    int st;
                    ctl.GetState(out st);
                    if (st == 2) continue; // expired
                    int pid;
                    ctl.GetProcessId(out pid);
                    if (pid == MyPid) continue;
                    string inst;
                    if (ctl.GetSessionInstanceIdentifier(out inst) != 0 || inst == null) continue;
                    string key = d.Id + "|" + inst;
                    SessEntry s;
                    if (!Sess.TryGetValue(key, out s))
                    {
                        s = new SessEntry();
                        s.InstanceId = key;
                        s.Key = KeyFor("s:" + key);
                        s.Ctl = ctl;
                        s.Meter = o as IAudioMeterInformation;
                        s.Vol = o as ISimpleAudioVolume;
                        Sess[key] = s;
                    }
                    s.DevKey = d.Key;
                    s.Seen = true;
                }
            }
            var gone = new List<string>();
            foreach (var kv in Sess) if (!kv.Value.Seen) gone.Add(kv.Key);
            foreach (var k in gone) Sess.Remove(k);
        }

        static ProcInfo GetProc(int pid)
        {
            ProcInfo pi;
            if (ProcCache.TryGetValue(pid, out pi)) return pi;
            pi = new ProcInfo();
            if (pid > 0)
            {
                IntPtr h = OpenProcess(0x1000, false, pid);
                if (h != IntPtr.Zero)
                {
                    var sb = new StringBuilder(1024);
                    int size = sb.Capacity;
                    if (QueryFullProcessImageName(h, 0, sb, ref size)) pi.Path = sb.ToString();
                    CloseHandle(h);
                }
                if (pi.Path != null)
                {
                    pi.Name = Path.GetFileNameWithoutExtension(pi.Path);
                    try
                    {
                        var fvi = FileVersionInfo.GetVersionInfo(pi.Path);
                        pi.Desc = fvi.FileDescription;
                        if (string.IsNullOrWhiteSpace(pi.Desc)) pi.Desc = fvi.ProductName;
                    }
                    catch { }
                    EmitIcon(pi.Path);
                }
                else
                {
                    try { pi.Name = Process.GetProcessById(pid).ProcessName; } catch { }
                }
            }
            ProcCache[pid] = pi;
            return pi;
        }

        static void RefreshProcNames()
        {
            var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var p in Process.GetProcesses())
            {
                try { set.Add(p.ProcessName); } catch { }
                p.Dispose();
            }
            var arr = new string[set.Count];
            set.CopyTo(arr);
            ProcNames = arr;
        }

        // Which APO DLLs are really loaded in the audio engine. Needs admin rights; otherwise null.
        static void CheckAudiodg()
        {
            var dlls = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var d in Devs.Values) foreach (var a in d.Apos) if (!string.IsNullOrEmpty(a.Dll)) dlls.Add(Path.GetFileName(a.Dll));
            var found = new List<string>();
            bool access = false;
            try
            {
                foreach (var p in Process.GetProcessesByName("audiodg"))
                {
                    try
                    {
                        foreach (ProcessModule m in p.Modules)
                        {
                            access = true;
                            string fn = Path.GetFileName(m.FileName);
                            if (dlls.Contains(fn) && !found.Contains(fn)) found.Add(fn);
                        }
                    }
                    catch { }
                    p.Dispose();
                }
            }
            catch { }
            DgAccess = access;
            DgModules = found;
        }

        // ---------------------------------------------------------------- output

        static void EmitState()
        {
            var sb = new StringBuilder(8192);
            sb.Append("{\"t\":\"state\",\"admin\":").Append(IsAdmin ? "true" : "false");
            sb.Append(",\"inputMonitor\":").Append(InputMonitor ? "true" : "false");
            sb.Append(",\"defaults\":{");
            bool first = true;
            foreach (var kv in Defaults)
            {
                if (!first) sb.Append(',');
                first = false;
                JStr(sb, kv.Key); sb.Append(':'); JStr(sb, kv.Value);
            }
            sb.Append("},\"devices\":[");
            first = true;
            foreach (var d in Devs.Values)
            {
                if (!first) sb.Append(',');
                first = false;
                sb.Append("{\"key\":").Append(d.Key);
                sb.Append(",\"id\":"); JStr(sb, d.Id);
                sb.Append(",\"guid\":"); JStr(sb, d.Guid);
                sb.Append(",\"flow\":\"").Append(d.IsCapture ? "capture" : "render").Append('"');
                sb.Append(",\"state\":").Append(d.State);
                sb.Append(",\"name\":"); JStr(sb, d.Name);
                sb.Append(",\"desc\":"); JStr(sb, d.Desc);
                sb.Append(",\"iface\":"); JStr(sb, d.Iface);
                sb.Append(",\"bus\":"); JStr(sb, d.Bus);
                sb.Append(",\"formFactor\":").Append(d.FormFactor);
                sb.Append(",\"channels\":").Append(d.Channels);
                sb.Append(",\"rate\":").Append(d.Rate);
                sb.Append(",\"bits\":").Append(d.Bits);
                sb.Append(",\"float\":").Append(d.IsFloat ? "true" : "false");
                sb.Append(",\"sysFxDisabled\":").Append(d.SysFxDisabled);
                sb.Append(",\"monitoring\":").Append(d.CaptureClient != null ? "true" : "false");
                if (d.Vol != null)
                {
                    float v = 0; bool m = false; float db = 0;
                    d.Vol.GetMasterVolumeLevelScalar(out v);
                    d.Vol.GetMasterVolumeLevel(out db);
                    d.Vol.GetMute(out m);
                    sb.Append(",\"volume\":").Append(F(v));
                    sb.Append(",\"volumeDb\":").Append(F(db));
                    sb.Append(",\"mute\":").Append(m ? "true" : "false");
                }
                sb.Append(",\"apos\":[");
                for (int i = 0; i < d.Apos.Count; i++)
                {
                    var a = d.Apos[i];
                    if (i > 0) sb.Append(',');
                    sb.Append("{\"slot\":\"").Append(a.Slot).Append('"');
                    sb.Append(",\"composite\":").Append(a.Composite ? "true" : "false");
                    sb.Append(",\"clsid\":"); JStr(sb, a.Clsid);
                    sb.Append(",\"name\":"); JStr(sb, a.Name);
                    sb.Append(",\"dll\":"); JStr(sb, a.Dll);
                    sb.Append('}');
                }
                sb.Append("]}");
            }
            sb.Append("],\"sessions\":[");
            first = true;
            foreach (var s in Sess.Values)
            {
                try
                {
                    int st, pid;
                    s.Ctl.GetState(out st);
                    s.Ctl.GetProcessId(out pid);
                    bool sys = s.Ctl.IsSystemSoundsSession() == 0;
                    string disp;
                    s.Ctl.GetDisplayName(out disp);
                    ProcInfo pi = GetProc(pid);
                    float v = 1; bool m = false;
                    if (s.Vol != null) { s.Vol.GetMasterVolume(out v); s.Vol.GetMute(out m); }
                    var one = new StringBuilder();
                    one.Append("{\"key\":").Append(s.Key);
                    one.Append(",\"devKey\":").Append(s.DevKey);
                    one.Append(",\"pid\":").Append(pid);
                    one.Append(",\"state\":").Append(st);
                    one.Append(",\"system\":").Append(sys ? "true" : "false");
                    one.Append(",\"display\":"); JStr(one, disp);
                    one.Append(",\"proc\":"); JStr(one, pi.Name);
                    one.Append(",\"path\":"); JStr(one, pi.Path);
                    one.Append(",\"desc\":"); JStr(one, pi.Desc);
                    one.Append(",\"volume\":").Append(F(v));
                    one.Append(",\"mute\":").Append(m ? "true" : "false");
                    one.Append('}');
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append(one);
                }
                catch { }
            }
            sb.Append("],\"eqapo\":");
            AppendEqApo(sb);
            sb.Append(",\"audiodg\":");
            if (!DgAccess || DgModules == null) sb.Append("null");
            else
            {
                sb.Append('[');
                for (int i = 0; i < DgModules.Count; i++) { if (i > 0) sb.Append(','); JStr(sb, DgModules[i]); }
                sb.Append(']');
            }
            sb.Append(",\"procs\":[");
            for (int i = 0; i < ProcNames.Length; i++) { if (i > 0) sb.Append(','); JStr(sb, ProcNames[i]); }
            sb.Append("]}");
            WriteLine(sb.ToString());
        }

        static void AppendEqApo(StringBuilder sb)
        {
            using (var hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (var k = hk.OpenSubKey(@"SOFTWARE\EqualizerAPO"))
            {
                if (k == null) { sb.Append("null"); return; }
                sb.Append("{\"installPath\":"); JStr(sb, k.GetValue("InstallPath") as string);
                sb.Append(",\"configPath\":"); JStr(sb, k.GetValue("ConfigPath") as string);
                sb.Append(",\"devices\":[");
                using (var ch = k.OpenSubKey("Child APOs"))
                {
                    if (ch != null)
                    {
                        string[] names = ch.GetSubKeyNames();
                        for (int i = 0; i < names.Length; i++) { if (i > 0) sb.Append(','); JStr(sb, names[i].ToLowerInvariant()); }
                    }
                }
                sb.Append("]}");
            }
        }

        static void EmitInventory()
        {
            var sb = new StringBuilder(32768);
            sb.Append("{\"t\":\"inv\",\"programs\":[");
            bool first = true;
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            RegistryHive[] hives = { RegistryHive.LocalMachine, RegistryHive.LocalMachine, RegistryHive.CurrentUser };
            RegistryView[] views = { RegistryView.Registry64, RegistryView.Registry32, RegistryView.Registry64 };
            for (int h = 0; h < hives.Length; h++)
            {
                try
                {
                    using (var hk = RegistryKey.OpenBaseKey(hives[h], views[h]))
                    using (var un = hk.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"))
                    {
                        if (un == null) continue;
                        foreach (string sub in un.GetSubKeyNames())
                        {
                            using (var k = un.OpenSubKey(sub))
                            {
                                if (k == null) continue;
                                string name = k.GetValue("DisplayName") as string;
                                if (string.IsNullOrWhiteSpace(name) || !seen.Add(name)) continue;
                                if (!first) sb.Append(',');
                                first = false;
                                sb.Append("{\"n\":"); JStr(sb, name);
                                sb.Append(",\"p\":"); JStr(sb, k.GetValue("Publisher") as string);
                                sb.Append(",\"v\":"); JStr(sb, k.GetValue("DisplayVersion") as string);
                                sb.Append(",\"l\":"); JStr(sb, k.GetValue("InstallLocation") as string);
                                sb.Append('}');
                            }
                        }
                    }
                }
                catch { }
            }
            sb.Append("],\"appx\":[");
            first = true;
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages"))
                {
                    if (k != null)
                        foreach (string n in k.GetSubKeyNames())
                        {
                            if (n.StartsWith("Microsoft.", StringComparison.OrdinalIgnoreCase) && n.IndexOf("Sound", StringComparison.OrdinalIgnoreCase) < 0) continue;
                            if (!first) sb.Append(',');
                            first = false;
                            JStr(sb, n);
                        }
                }
            }
            catch { }
            sb.Append("]}");
            WriteLine(sb.ToString());
        }

        static readonly float[] PeakBuf = new float[16];

        static void EmitMeters()
        {
            var sb = new StringBuilder(1024);
            sb.Append("{\"t\":\"m\",\"d\":{");
            bool first = true;
            foreach (var d in Devs.Values)
            {
                if (d.Meter == null) continue;
                int n;
                if (d.Meter.GetMeteringChannelCount(out n) != 0) continue;
                if (n < 1) n = 1;
                if (n > PeakBuf.Length) n = PeakBuf.Length;
                var arr = new float[n];
                if (d.Meter.GetChannelsPeakValues(n, arr) != 0) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append('"').Append(d.Key).Append("\":[");
                for (int i = 0; i < n; i++) { if (i > 0) sb.Append(','); sb.Append(F(arr[i])); }
                sb.Append(']');
            }
            sb.Append("},\"s\":{");
            first = true;
            foreach (var s in Sess.Values)
            {
                if (s.Meter == null) continue;
                float p;
                try { if (s.Meter.GetPeakValue(out p) != 0) continue; } catch { continue; }
                if (!first) sb.Append(',');
                first = false;
                sb.Append('"').Append(s.Key).Append("\":").Append(F(p));
            }
            sb.Append("}}");
            WriteLine(sb.ToString());
        }

        static void EmitIcon(string path)
        {
            if (!IconsSent.Add(path)) return;
            try
            {
                using (Icon ic = Icon.ExtractAssociatedIcon(path))
                {
                    if (ic == null) return;
                    using (Bitmap bmp = ic.ToBitmap())
                    using (var ms = new MemoryStream())
                    {
                        bmp.Save(ms, ImageFormat.Png);
                        var sb = new StringBuilder();
                        sb.Append("{\"t\":\"icon\",\"path\":"); JStr(sb, path);
                        sb.Append(",\"png\":\"").Append(Convert.ToBase64String(ms.ToArray())).Append("\"}");
                        WriteLine(sb.ToString());
                    }
                }
            }
            catch { }
        }

        static void EmitError(string msg)
        {
            var sb = new StringBuilder();
            sb.Append("{\"t\":\"error\",\"msg\":"); JStr(sb, msg); sb.Append('}');
            WriteLine(sb.ToString());
        }

        // ------------------------------------------------------------ peripheral batteries
        // Windows stores the battery level of Bluetooth devices in DEVPKEY_Bluetooth_Battery.
        // Also reports whether a Keychron Link 2.4 GHz receiver is plugged in.

        [StructLayout(LayoutKind.Sequential)]
        struct SP_DEVINFO_DATA { public int cbSize; public Guid ClassGuid; public int DevInst; public IntPtr Reserved; }

        [StructLayout(LayoutKind.Sequential)]
        struct DEVPROPKEY
        {
            public Guid fmtid; public int pid;
            public DEVPROPKEY(string g, int p) { fmtid = new Guid(g); pid = p; }
        }

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr SetupDiGetClassDevsW(IntPtr classGuid, string enumerator, IntPtr hwnd, int flags);
        [DllImport("setupapi.dll", SetLastError = true)]
        static extern bool SetupDiEnumDeviceInfo(IntPtr set, int index, ref SP_DEVINFO_DATA data);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool SetupDiGetDevicePropertyW(IntPtr set, ref SP_DEVINFO_DATA data, ref DEVPROPKEY key, out int type, byte[] buffer, int size, out int required, int flags);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool SetupDiGetDeviceInstanceIdW(IntPtr set, ref SP_DEVINFO_DATA data, StringBuilder id, int size, out int required);
        [DllImport("setupapi.dll")]
        static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);

        static DEVPROPKEY DK_Battery = new DEVPROPKEY("104EA319-6EE2-4701-BD47-8DDBF425BBE5", 2);
        static DEVPROPKEY DK_FriendlyName = new DEVPROPKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 14);
        static DEVPROPKEY DK_DeviceDesc = new DEVPROPKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 2);

        static string DevString(IntPtr set, ref SP_DEVINFO_DATA d, ref DEVPROPKEY key)
        {
            var buf = new byte[1024];
            int type, req;
            if (!SetupDiGetDevicePropertyW(set, ref d, ref key, out type, buf, buf.Length, out req, 0) || type != 0x12) return null;
            return Encoding.Unicode.GetString(buf, 0, Math.Max(0, req)).TrimEnd('\0');
        }

        // Connection state of a Bluetooth device lives on its main node (BTHENUM\DEV_<mac> or
        // BTHLE\DEV_<mac>); the battery may sit on a profile child node with the same MAC.
        static DEVPROPKEY DK_BtConnected = new DEVPROPKEY("83DA6326-97A6-4088-9453-A1923F573B29", 15);
        static readonly System.Text.RegularExpressions.Regex MacRe =
            new System.Text.RegularExpressions.Regex(@"(?:DEV_|&)([0-9A-F]{12})(?:_|\\|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        static string MacOf(string inst)
        {
            var m = MacRe.Match(inst);
            return m.Success ? m.Groups[1].Value.ToUpperInvariant() : null;
        }

        static string LastBatteryJson;
        static long LastBatteryEmit = -100000;

        static void EmitBatteries()
        {
            var sb = new StringBuilder();
            sb.Append("{\"t\":\"bt\",\"devices\":[");
            bool first = true, keychronLink = false;
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var connected = new Dictionary<string, bool>();
            var mainName = new Dictionary<string, string>();
            var batteries = new List<string[]>(); // inst, name, level
            bool? dualSenseBt = null;
            IntPtr set = SetupDiGetClassDevsW(IntPtr.Zero, null, IntPtr.Zero, 6); // PRESENT | ALLCLASSES
            if (set == IntPtr.Zero || set == new IntPtr(-1)) return;
            try
            {
                var idBuf = new StringBuilder(512);
                for (int i = 0; ; i++)
                {
                    var d = new SP_DEVINFO_DATA();
                    d.cbSize = Marshal.SizeOf(typeof(SP_DEVINFO_DATA));
                    if (!SetupDiEnumDeviceInfo(set, i, ref d)) break;
                    int req, type;
                    idBuf.Length = 0;
                    string inst = SetupDiGetDeviceInstanceIdW(set, ref d, idBuf, idBuf.Capacity, out req) ? idBuf.ToString() : "";
                    if (inst.IndexOf("VID_3434&PID_D030", StringComparison.OrdinalIgnoreCase) >= 0) keychronLink = true;

                    if (inst.StartsWith("BTHENUM\\DEV_", StringComparison.OrdinalIgnoreCase) || inst.StartsWith("BTHLE\\DEV_", StringComparison.OrdinalIgnoreCase))
                    {
                        string mac = MacOf(inst);
                        var cb = new byte[4];
                        bool isConn = SetupDiGetDevicePropertyW(set, ref d, ref DK_BtConnected, out type, cb, cb.Length, out req, 0) && type == 0x11 && cb[0] != 0;
                        string nm = DevString(set, ref d, ref DK_FriendlyName) ?? DevString(set, ref d, ref DK_DeviceDesc);
                        if (mac != null) { connected[mac] = isConn; if (nm != null) mainName[mac] = nm; }
                        if (nm != null && nm.IndexOf("DualSense", StringComparison.OrdinalIgnoreCase) >= 0)
                            dualSenseBt = (dualSenseBt ?? false) || isConn;
                    }

                    var buf = new byte[8];
                    if (!SetupDiGetDevicePropertyW(set, ref d, ref DK_Battery, out type, buf, buf.Length, out req, 0) || type != 3) continue;
                    string name = DevString(set, ref d, ref DK_FriendlyName) ?? DevString(set, ref d, ref DK_DeviceDesc) ?? inst;
                    batteries.Add(new[] { inst, name, buf[0].ToString() });
                }
            }
            finally { SetupDiDestroyDeviceInfoList(set); }

            foreach (var b in batteries)
            {
                string mac = MacOf(b[0]);
                bool isConn;
                // Windows keeps paired devices (and their last battery level) after they disconnect
                if (mac != null && connected.TryGetValue(mac, out isConn) && !isConn) continue;
                string name = mac != null && mainName.ContainsKey(mac) ? mainName[mac] : b[1];
                if (!seen.Add(name)) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append("{\"name\":"); JStr(sb, name);
                sb.Append(",\"battery\":").Append(b[2]);
                sb.Append(",\"id\":"); JStr(sb, mac != null ? "BT_" + mac : b[0]);
                sb.Append('}');
            }
            try
            {
                foreach (var ds in ReadDualSense(dualSenseBt != false))
                {
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append("{\"name\":"); JStr(sb, ds[0]);
                    sb.Append(",\"battery\":").Append(ds[1]);
                    sb.Append(",\"charging\":").Append(ds[2] == "1" ? "true" : "false");
                    sb.Append(",\"full\":").Append(ds[3] == "1" ? "true" : "false");
                    sb.Append(",\"via\":\"").Append(ds[4]).Append('"');
                    sb.Append(",\"id\":\"dualsense-").Append(ds[4]).Append('"');
                    sb.Append('}');
                }
            }
            catch { }
            sb.Append("],\"keychronLink\":").Append(keychronLink ? "true" : "false").Append('}');
            // scanned every 2 s; only send when something changed (or every 30 s as a heartbeat)
            string json = sb.ToString();
            long now = Clock.ElapsedMilliseconds;
            if (json == LastBatteryJson && now - LastBatteryEmit < 30000) return;
            LastBatteryJson = json;
            LastBatteryEmit = now;
            WriteLine(json);
        }

        // ------------------------------------------------------------ DualSense (PS5) controllers
        // Windows does not store their battery level; the controller reports it in its HID input
        // report (status byte: low nibble = level 0..10, high nibble = 0 discharging / 1 charging / 2 full).

        [StructLayout(LayoutKind.Sequential)]
        struct SP_DEVICE_INTERFACE_DATA { public int cbSize; public Guid InterfaceClassGuid; public int Flags; public IntPtr Reserved; }

        [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid guid);
        [DllImport("hid.dll", SetLastError = true)] static extern bool HidD_GetFeature(Microsoft.Win32.SafeHandles.SafeFileHandle h, byte[] buf, int len);
        [DllImport("hid.dll", CharSet = CharSet.Unicode)] static extern bool HidD_GetProductString(Microsoft.Win32.SafeHandles.SafeFileHandle h, StringBuilder sb, int len);
        [DllImport("setupapi.dll", SetLastError = true)]
        static extern IntPtr SetupDiGetClassDevs(ref Guid classGuid, IntPtr enumerator, IntPtr hwnd, int flags);
        [DllImport("setupapi.dll", SetLastError = true)]
        static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr info, ref Guid guid, int index, ref SP_DEVICE_INTERFACE_DATA data);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref SP_DEVICE_INTERFACE_DATA data, IntPtr detail, int size, out int required, IntPtr info);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr sec, uint disposition, uint flags, IntPtr template);

        static List<string> HidPaths(Func<string, bool> filter)
        {
            var list = new List<string>();
            Guid g;
            HidD_GetHidGuid(out g);
            IntPtr set = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12); // PRESENT | DEVICEINTERFACE
            if (set == IntPtr.Zero || set == new IntPtr(-1)) return list;
            try
            {
                for (int i = 0; ; i++)
                {
                    var d = new SP_DEVICE_INTERFACE_DATA();
                    d.cbSize = Marshal.SizeOf(typeof(SP_DEVICE_INTERFACE_DATA));
                    if (!SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref g, i, ref d)) break;
                    int req;
                    SetupDiGetDeviceInterfaceDetail(set, ref d, IntPtr.Zero, 0, out req, IntPtr.Zero);
                    if (req <= 0) continue;
                    IntPtr buf = Marshal.AllocHGlobal(req);
                    try
                    {
                        Marshal.WriteInt32(buf, 8); // cbSize of SP_DEVICE_INTERFACE_DETAIL_DATA_W on x64
                        if (SetupDiGetDeviceInterfaceDetail(set, ref d, buf, req, out req, IntPtr.Zero))
                        {
                            string path = Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + 4));
                            if (filter(path.ToLowerInvariant())) list.Add(path);
                        }
                    }
                    finally { Marshal.FreeHGlobal(buf); }
                }
            }
            finally { SetupDiDestroyDeviceInfoList(set); }
            return list;
        }

        static bool IsDualSense(string p)
        {
            bool sony = p.Contains("vid_054c") || p.Contains("vid&0002054c");
            return sony && (p.Contains("pid_0ce6") || p.Contains("pid&0ce6") || p.Contains("pid_0df2") || p.Contains("pid&0df2"));
        }

        static byte[] ReadReport(FileStream fs, int len, int timeoutMs)
        {
            var buf = new byte[len];
            try
            {
                var task = fs.ReadAsync(buf, 0, len);
                if (!task.Wait(timeoutMs)) return null;
                return task.Result > 0 ? buf : null;
            }
            catch { return null; }
        }

        // Returns "name|percent|charging|full" entries for connected DualSense controllers.
        static List<string[]> ReadDualSense(bool tryBluetooth)
        {
            var result = new List<string[]>();
            foreach (string path in HidPaths(IsDualSense))
            {
                bool bt = path.ToLowerInvariant().Contains("00001124");
                if (bt && !tryBluetooth) continue; // paired but asleep / disconnected
                using (var h = CreateFile(path, 0xC0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero))
                {
                    if (h.IsInvalid) continue;
                    var sb = new StringBuilder(128);
                    HidD_GetProductString(h, sb, 256);
                    string name = sb.Length > 0 ? sb.ToString() : "DualSense Wireless Controller";
                    using (var fs = new FileStream(h, FileAccess.Read, 78, true))
                    {
                        byte[] r = ReadReport(fs, bt ? 78 : 64, 1500);
                        if (r != null && bt && r[0] == 0x01)
                        {
                            // simple Bluetooth mode: reading calibration switches it to full reports
                            var f = new byte[41];
                            f[0] = 0x05;
                            HidD_GetFeature(h, f, f.Length);
                            for (int i = 0; i < 5 && r != null && r[0] != 0x31; i++) r = ReadReport(fs, 78, 1000);
                        }
                        if (r == null) continue;
                        int idx = r[0] == 0x31 ? 54 : (r[0] == 0x01 && !bt ? 53 : -1);
                        if (idx < 0 || idx >= r.Length) continue;
                        int level = r[idx] & 0x0F, state = (r[idx] >> 4) & 0x0F;
                        int pct = state == 2 ? 100 : Math.Min(100, level * 10 + 5);
                        result.Add(new[] { name, pct.ToString(), state == 1 ? "1" : "0", state == 2 ? "1" : "0", bt ? "bt" : "usb" });
                    }
                }
            }
            return result;
        }

        static volatile bool BatteryScanRunning;
        static readonly object OutLock = new object();

        static void WriteLine(string s)
        {
            lock (OutLock)
            {
                try { Out.Write(s); Out.Write('\n'); Out.Flush(); }
                catch { Environment.Exit(0); }
            }
        }

        // ------------------------------------------------------------ effect test (no admin needed)
        // Plays two quiet sine tones on a render device while recording the same device in loopback
        // mode. The loopback stream is the engine output after the APO effects, so comparing the two
        // measured levels shows whether an EQ curve is being applied.

        static Guid IID_RenderClient = new Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2");
        static Guid IID_CaptureClient = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
        static volatile bool TestRunning;

        static void StartEqTest(string devId, int devKey, double f1, double f2)
        {
            if (TestRunning) return;
            TestRunning = true;
            var t = new Thread(() =>
            {
                try { RunEqTest(devId, devKey, f1, f2); }
                catch (Exception ex) { EmitTestError(devKey, ex.Message); }
                finally { TestRunning = false; }
            });
            t.IsBackground = true;
            t.Start();
        }

        static void EmitTestError(int devKey, string msg)
        {
            var sb = new StringBuilder();
            sb.Append("{\"t\":\"eqtest\",\"key\":").Append(devKey).Append(",\"error\":"); JStr(sb, msg); sb.Append('}');
            WriteLine(sb.ToString());
        }

        static void RunEqTest(string devId, int devKey, double f1, double f2)
        {
            const float AMP = 0.06f; // about -24 dBFS
            IMMDevice dev;
            if (Enumr.GetDevice(devId, out dev) != 0 || dev == null) throw new Exception("device not found");
            var rc = Activate(dev, IID_AudioClient) as IAudioClient;
            var lc = Activate(dev, IID_AudioClient) as IAudioClient;
            if (rc == null || lc == null) throw new Exception("cannot open the device");

            IntPtr fmt;
            if (rc.GetMixFormat(out fmt) != 0) throw new Exception("cannot read mix format");
            int ch, rate, bits;
            bool isFloat;
            try
            {
                int tag = (ushort)Marshal.ReadInt16(fmt, 0);
                ch = Marshal.ReadInt16(fmt, 2);
                rate = Marshal.ReadInt32(fmt, 4);
                bits = Marshal.ReadInt16(fmt, 14);
                isFloat = tag == 3 || (tag == 0xFFFE && Marshal.ReadInt32(fmt, 24) == 3);
                if (!isFloat || bits != 32) throw new Exception("mix format is not 32-bit float");
                int hr = rc.Initialize(0, 0, 3000000, 0, fmt, IntPtr.Zero);
                if (hr != 0) throw new Exception("render init failed 0x" + hr.ToString("X8"));
                hr = lc.Initialize(0, 0x00020000, 3000000, 0, fmt, IntPtr.Zero);
                if (hr != 0) throw new Exception("loopback init failed 0x" + hr.ToString("X8"));
            }
            finally { Marshal.FreeCoTaskMem(fmt); }

            object o;
            rc.GetService(ref IID_RenderClient, out o);
            var render = o as IAudioRenderClient;
            lc.GetService(ref IID_CaptureClient, out o);
            var capture = o as IAudioCaptureClient;
            if (render == null || capture == null) throw new Exception("cannot get stream services");

            // signal: 250 ms silence, 500 ms f1, 150 ms silence, 500 ms f2, 250 ms silence
            int sil = rate / 4, tone = rate / 2, gap = rate * 15 / 100, fade = rate / 100;
            var sig = new float[sil + tone + gap + tone + sil];
            FillTone(sig, sil, tone, f1, rate, AMP, fade);
            FillTone(sig, sil + tone + gap, tone, f2, rate, AMP, fade);

            int bufFrames;
            rc.GetBufferSize(out bufFrames);
            var cap = new List<float>(sig.Length + rate);
            lc.Start();
            rc.Start();
            int pos = 0;
            var sw = Stopwatch.StartNew();
            long totalMs = (long)sig.Length * 1000 / rate;
            while (sw.ElapsedMilliseconds < totalMs + 500 && sw.ElapsedMilliseconds < 10000)
            {
                if (pos < sig.Length)
                {
                    int pad;
                    rc.GetCurrentPadding(out pad);
                    int n = Math.Min(bufFrames - pad, sig.Length - pos);
                    IntPtr p;
                    if (n > 0 && render.GetBuffer(n, out p) == 0)
                    {
                        var tmp = new float[n * ch];
                        for (int i = 0; i < n; i++) for (int c = 0; c < ch; c++) tmp[i * ch + c] = sig[pos + i];
                        Marshal.Copy(tmp, 0, p, tmp.Length);
                        render.ReleaseBuffer(n, 0);
                        pos += n;
                    }
                }
                int packet;
                while (capture.GetNextPacketSize(out packet) == 0 && packet > 0)
                {
                    IntPtr d; int frames, flags; long a, b;
                    if (capture.GetBuffer(out d, out frames, out flags, out a, out b) != 0) break;
                    var tmp = new float[frames * ch];
                    if ((flags & 2) == 0 && d != IntPtr.Zero) Marshal.Copy(d, tmp, 0, tmp.Length);
                    for (int i = 0; i < frames; i++)
                    {
                        float s = 0;
                        for (int c = 0; c < ch; c++) s += tmp[i * ch + c];
                        cap.Add(s / ch);
                    }
                    capture.ReleaseBuffer(frames);
                }
                Thread.Sleep(5);
            }
            rc.Stop();
            lc.Stop();

            var arr = cap.ToArray();
            int bgEnd = Math.Min(arr.Length, rate / 5);
            var sb = new StringBuilder();
            sb.Append("{\"t\":\"eqtest\",\"key\":").Append(devKey);
            sb.Append(",\"f1\":").Append(F(f1)).Append(",\"f2\":").Append(F(f2));
            sb.Append(",\"amp\":").Append(F(20 * Math.Log10(AMP)));
            sb.Append(",\"l1\":").Append(F(MaxToneDb(arr, 0, arr.Length, rate, f1)));
            sb.Append(",\"l2\":").Append(F(MaxToneDb(arr, 0, arr.Length, rate, f2)));
            sb.Append(",\"b1\":").Append(F(MaxToneDb(arr, 0, bgEnd, rate, f1)));
            sb.Append(",\"b2\":").Append(F(MaxToneDb(arr, 0, bgEnd, rate, f2)));
            sb.Append(",\"samples\":").Append(arr.Length).Append(",\"rate\":").Append(rate).Append('}');
            WriteLine(sb.ToString());
        }

        static void FillTone(float[] sig, int start, int len, double f, int rate, float amp, int fade)
        {
            for (int i = 0; i < len; i++)
            {
                double env = 1;
                if (i < fade) env = (double)i / fade;
                else if (i > len - fade) env = (double)(len - i) / fade;
                sig[start + i] = (float)(amp * env * Math.Sin(2 * Math.PI * f * i / rate));
            }
        }

        // Highest sine amplitude (dBFS) at frequency f over Hann-windowed Goertzel blocks.
        static double MaxToneDb(float[] x, int from, int to, int rate, double f)
        {
            const int N = 4096, HOP = 1024;
            double best = 1e-9;
            double w = 2 * Math.PI * f / rate, coeff = 2 * Math.Cos(w);
            for (int s = from; s + N <= to; s += HOP)
            {
                double q1 = 0, q2 = 0;
                for (int i = 0; i < N; i++)
                {
                    double win = 0.5 - 0.5 * Math.Cos(2 * Math.PI * i / (N - 1));
                    double q0 = coeff * q1 - q2 + x[s + i] * win;
                    q2 = q1; q1 = q0;
                }
                double re = q1 - q2 * Math.Cos(w), im = q2 * Math.Sin(w);
                double amp = 4 * Math.Sqrt(re * re + im * im) / N;
                if (amp > best) best = amp;
            }
            return 20 * Math.Log10(best);
        }

        static string F(double v)
        {
            if (double.IsNaN(v) || double.IsInfinity(v)) return "0";
            return v.ToString("0.####", CultureInfo.InvariantCulture);
        }

        static void JStr(StringBuilder sb, string s)
        {
            if (s == null) { sb.Append("null"); return; }
            sb.Append('"');
            foreach (char c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
        }
    }
}
