// Read-only views of the system: installed programs, Equalizer APO registration, audiodg modules.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using Microsoft.Win32;
using NenadHelper.Audio;
using NenadHelper.Core;

namespace NenadHelper.SystemInfo
{
    // Installed programs (uninstall registry keys) and Store packages, sent as one "inv" message.
    static class Inventory
    {
        const string UninstallKey = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall";
        const string PackagesKey = @"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";

        public static string ToJson()
        {
            var sb = new StringBuilder(32768);
            sb.Append("{\"t\":\"inv\",\"programs\":[");
            AppendPrograms(sb);
            sb.Append("],\"appx\":[");
            AppendPackages(sb);
            sb.Append("]}");
            return sb.ToString();
        }

        static void AppendPrograms(StringBuilder sb)
        {
            bool first = true;
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            RegistryHive[] hives = { RegistryHive.LocalMachine, RegistryHive.LocalMachine, RegistryHive.CurrentUser };
            RegistryView[] views = { RegistryView.Registry64, RegistryView.Registry32, RegistryView.Registry64 };
            for (int h = 0; h < hives.Length; h++)
            {
                try
                {
                    using (var hk = RegistryKey.OpenBaseKey(hives[h], views[h]))
                    using (var un = hk.OpenSubKey(UninstallKey))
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
                                sb.Append("{\"n\":"); Json.Str(sb, name);
                                sb.Append(",\"p\":"); Json.Str(sb, k.GetValue("Publisher") as string);
                                sb.Append(",\"v\":"); Json.Str(sb, k.GetValue("DisplayVersion") as string);
                                sb.Append(",\"l\":"); Json.Str(sb, k.GetValue("InstallLocation") as string);
                                sb.Append('}');
                            }
                        }
                    }
                }
                catch { }
            }
        }

        static void AppendPackages(StringBuilder sb)
        {
            bool first = true;
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(PackagesKey))
                {
                    if (k == null) return;
                    foreach (string n in k.GetSubKeyNames())
                    {
                        // skip the many built-in Microsoft packages, keep the sound recorder
                        if (n.StartsWith("Microsoft.", StringComparison.OrdinalIgnoreCase) && n.IndexOf("Sound", StringComparison.OrdinalIgnoreCase) < 0) continue;
                        if (!first) sb.Append(',');
                        first = false;
                        Json.Str(sb, n);
                    }
                }
            }
            catch { }
        }
    }

    // Equalizer APO install and config paths, and the devices it is installed on ("Child APOs").
    static class EqApoRegistry
    {
        public static void AppendJson(StringBuilder sb)
        {
            using (var hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (var k = hk.OpenSubKey(@"SOFTWARE\EqualizerAPO"))
            {
                if (k == null) { sb.Append("null"); return; }
                sb.Append("{\"installPath\":"); Json.Str(sb, k.GetValue("InstallPath") as string);
                sb.Append(",\"configPath\":"); Json.Str(sb, k.GetValue("ConfigPath") as string);
                sb.Append(",\"devices\":[");
                using (var children = k.OpenSubKey("Child APOs"))
                {
                    if (children != null)
                    {
                        string[] names = children.GetSubKeyNames();
                        for (int i = 0; i < names.Length; i++) { if (i > 0) sb.Append(','); Json.Str(sb, names[i].ToLowerInvariant()); }
                    }
                }
                sb.Append("]}");
            }
        }
    }

    // Which APO DLLs are really loaded in the audio engine. Needs admin rights; otherwise unknown.
    class AudioEngineInspector
    {
        List<string> loaded;

        // null when the modules of audiodg.exe cannot be read (no admin rights)
        public List<string> LoadedApoModules { get { return loaded; } }

        public void Check(IEnumerable<AudioDevice> devices)
        {
            var dlls = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var d in devices)
                foreach (var a in d.Apos)
                    if (!string.IsNullOrEmpty(a.Dll)) dlls.Add(Path.GetFileName(a.Dll));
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
            loaded = access ? found : null;
        }

        public void AppendJson(StringBuilder sb)
        {
            if (loaded == null) { sb.Append("null"); return; }
            sb.Append('[');
            for (int i = 0; i < loaded.Count; i++) { if (i > 0) sb.Append(','); Json.Str(sb, loaded[i]); }
            sb.Append(']');
        }
    }
}
