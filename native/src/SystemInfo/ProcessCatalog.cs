// Process names, paths, descriptions and icons for audio sessions, plus the list of running processes.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Text;
using NenadHelper.Core;
using NenadHelper.Interop;

namespace NenadHelper.SystemInfo
{
    class ProcessInfo
    {
        public string Name, Path, Description;
    }

    class ProcessCatalog
    {
        readonly Dictionary<int, ProcessInfo> cache = new Dictionary<int, ProcessInfo>();
        readonly HashSet<string> iconsSent = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        string[] runningNames = new string[0];

        public string[] RunningNames { get { return runningNames; } }

        // pid -> name / path / description; sends the executable icon the first time a path is seen
        public ProcessInfo Get(int pid)
        {
            ProcessInfo pi;
            if (cache.TryGetValue(pid, out pi)) return pi;
            pi = new ProcessInfo();
            if (pid > 0)
            {
                pi.Path = ImagePath(pid);
                if (pi.Path != null)
                {
                    pi.Name = System.IO.Path.GetFileNameWithoutExtension(pi.Path);
                    pi.Description = Describe(pi.Path);
                    SendIcon(pi.Path);
                }
                else
                {
                    try { pi.Name = Process.GetProcessById(pid).ProcessName; } catch { }
                }
            }
            cache[pid] = pi;
            return pi;
        }

        public void ClearCache()
        {
            cache.Clear();
        }

        public void RefreshRunning()
        {
            var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var p in Process.GetProcesses())
            {
                try { set.Add(p.ProcessName); } catch { }
                p.Dispose();
            }
            var arr = new string[set.Count];
            set.CopyTo(arr);
            runningNames = arr;
        }

        static string ImagePath(int pid)
        {
            IntPtr h = NativeMethods.OpenProcess(NativeMethods.PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (h == IntPtr.Zero) return null;
            try
            {
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                return NativeMethods.QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString() : null;
            }
            finally { NativeMethods.CloseHandle(h); }
        }

        static string Describe(string path)
        {
            try
            {
                var fvi = FileVersionInfo.GetVersionInfo(path);
                return string.IsNullOrWhiteSpace(fvi.FileDescription) ? fvi.ProductName : fvi.FileDescription;
            }
            catch { return null; }
        }

        void SendIcon(string path)
        {
            if (!iconsSent.Add(path)) return;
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
                        sb.Append("{\"t\":\"icon\",\"path\":");
                        Json.Str(sb, path);
                        sb.Append(",\"png\":\"").Append(Convert.ToBase64String(ms.ToArray())).Append("\"}");
                        Output.Emit(sb.ToString());
                    }
                }
            }
            catch { }
        }
    }
}
