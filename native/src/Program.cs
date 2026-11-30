// Nenad Utility helper: reads Windows audio and device state and streams it to the Electron app
// as JSON lines on stdout; takes commands on stdin.
// Written for the C# 5 compiler that ships with .NET Framework (csc.exe), so no newer syntax.
//
// Messages out:  state (every 1 s), m (meters, ~30/s), icon, inv (every 20 s), bt (on change), eqtest, error
// Commands in:   refresh | inputmon 0|1 | default all|console|comm <id> | vol|mute <deviceKey> <v>
//                svol|smute <sessionKey> <v> | eqtest <deviceKey> <f1> <f2>
using System;
using System.Security.Principal;
using System.Text;
using System.Threading;
using NenadHelper.Audio;
using NenadHelper.Core;
using NenadHelper.Peripherals;
using NenadHelper.SystemInfo;

namespace NenadHelper
{
    static class Program
    {
        const int FrameMs = 33;

        static DeviceMonitor devices;
        static SessionMonitor sessions;
        static ProcessCatalog processes;
        static AudioEngineInspector engine;
        static BatteryMonitor batteries;
        static EqToneTest toneTest;
        static bool isAdmin;

        [MTAThread]
        static void Main(string[] args)
        {
            Output.Init();
            try { isAdmin = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator); } catch { }
            bool inputMonitor = Array.IndexOf(args, "--no-input-monitor") < 0;

            processes = new ProcessCatalog();
            devices = new DeviceMonitor(inputMonitor);
            sessions = new SessionMonitor(processes);
            engine = new AudioEngineInspector();
            batteries = new BatteryMonitor();
            toneTest = new EqToneTest(devices.Enumerator);

            var commands = new CommandReader();
            commands.Start();
            Run(commands);
        }

        static void Run(CommandReader commands)
        {
            long lastState = -100000, lastInventory = -100000, lastProcesses = -100000, lastEngine = -100000, lastCacheClear = 0;
            while (true)
            {
                bool dirty = false;
                string cmd;
                while (commands.TryNext(out cmd))
                {
                    try { if (Handle(cmd)) dirty = true; }
                    catch (Exception ex) { Output.Error("cmd", ex); }
                }

                long now = Clock.Now;
                if (now - lastProcesses >= 3000) { processes.RefreshRunning(); lastProcesses = now; }
                if (now - lastCacheClear >= 60000) { processes.ClearCache(); lastCacheClear = now; }
                if (dirty || now - lastState >= 1000)
                {
                    Safe("refresh", () => { devices.Refresh(now); sessions.Refresh(devices.Devices); });
                    if (now - lastEngine >= 10000) { engine.Check(devices.Devices); lastEngine = now; }
                    Safe("state", () => Output.Emit(StateJson()));
                    lastState = now;
                }
                if (now - lastInventory >= 20000)
                {
                    Safe("inv", () => Output.Emit(Inventory.ToJson()));
                    lastInventory = now;
                }
                batteries.Tick(now);
                Safe("meters", () => Output.Emit(MetersJson()));
                Thread.Sleep(FrameMs);
            }
        }

        static void Safe(string where, Action action)
        {
            try { action(); }
            catch (Exception ex) { Output.Error(where, ex); }
        }

        // Returns true when the state should be sent right away.
        static bool Handle(string line)
        {
            string[] p = line.Split(new[] { ' ' }, 3);
            string c = p[0];
            if (c == "refresh") return true;
            if (c == "inputmon" && p.Length > 1) { devices.SetInputMonitor(p[1] == "1"); return true; }
            if (p.Length < 3) return false;
            switch (c)
            {
                case "default": devices.SetDefault(p[1], p[2]); return true;
                case "vol": devices.SetVolume(Parse.Int(p[1]), Parse.Float(p[2])); return false;
                case "mute": devices.SetMute(Parse.Int(p[1]), p[2] == "1"); return false;
                case "svol": sessions.SetVolume(Parse.Int(p[1]), Parse.Float(p[2])); return false;
                case "smute": sessions.SetMute(Parse.Int(p[1]), p[2] == "1"); return false;
                case "eqtest":
                    string[] f = p[2].Split(' ');
                    if (f.Length >= 2) toneTest.Start(devices.Find(Parse.Int(p[1])), Parse.Float(f[0]), Parse.Float(f[1]));
                    return false;
            }
            return false;
        }

        static string StateJson()
        {
            var sb = new StringBuilder(8192);
            sb.Append("{\"t\":\"state\",\"admin\":").Append(Json.Bool(isAdmin));
            sb.Append(",\"inputMonitor\":").Append(Json.Bool(devices.InputMonitor));
            sb.Append(",\"defaults\":"); devices.AppendDefaults(sb);
            sb.Append(",\"devices\":"); devices.AppendDevices(sb);
            sb.Append(",\"sessions\":"); sessions.AppendSessions(sb);
            sb.Append(",\"eqapo\":"); EqApoRegistry.AppendJson(sb);
            sb.Append(",\"audiodg\":"); engine.AppendJson(sb);
            sb.Append(",\"procs\":[");
            string[] names = processes.RunningNames;
            for (int i = 0; i < names.Length; i++) { if (i > 0) sb.Append(','); Json.Str(sb, names[i]); }
            sb.Append("]}");
            return sb.ToString();
        }

        static string MetersJson()
        {
            var sb = new StringBuilder(1024);
            sb.Append("{\"t\":\"m\",\"d\":"); devices.AppendMeters(sb);
            sb.Append(",\"s\":"); sessions.AppendMeters(sb);
            sb.Append('}');
            return sb.ToString();
        }
    }
}
