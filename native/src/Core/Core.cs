// Infrastructure shared by all helper modules: protocol output, JSON writing, clock, keys, commands.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;

namespace NenadHelper.Core
{
    // The helper talks to the Electron app with one JSON object per line on stdout.
    static class Output
    {
        static StreamWriter writer;
        static readonly object Gate = new object();

        public static void Init()
        {
            writer = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
            writer.AutoFlush = false;
        }

        public static void Emit(string line)
        {
            lock (Gate)
            {
                try { writer.Write(line); writer.Write('\n'); writer.Flush(); }
                catch { Environment.Exit(0); } // the app is gone
            }
        }

        public static void Error(string where, Exception ex)
        {
            var sb = new StringBuilder();
            sb.Append("{\"t\":\"error\",\"msg\":");
            Json.Str(sb, where + ": " + ex.Message);
            sb.Append('}');
            Emit(sb.ToString());
        }
    }

    static class Json
    {
        public static void Str(StringBuilder sb, string s)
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

        public static string Num(double v)
        {
            if (double.IsNaN(v) || double.IsInfinity(v)) return "0";
            return v.ToString("0.####", CultureInfo.InvariantCulture);
        }

        public static string Bool(bool v)
        {
            return v ? "true" : "false";
        }
    }

    static class Clock
    {
        static readonly Stopwatch Watch = Stopwatch.StartNew();
        public static long Now { get { return Watch.ElapsedMilliseconds; } }
    }

    // Short, stable numeric keys for devices and sessions, so commands do not carry long ids.
    static class Keys
    {
        static readonly Dictionary<string, int> Map = new Dictionary<string, int>();
        static int next = 1;

        public static int For(string id)
        {
            lock (Map)
            {
                int k;
                if (!Map.TryGetValue(id, out k)) { k = next++; Map[id] = k; }
                return k;
            }
        }
    }

    static class Parse
    {
        public static int Int(string s) { int v; int.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out v); return v; }
        public static float Float(string s) { float v; float.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out v); return v; }
        public static float Clamp01(float v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
    }

    // Reads commands from stdin on a background thread. Exits the helper when stdin closes.
    class CommandReader
    {
        readonly ConcurrentQueue<string> queue = new ConcurrentQueue<string>();

        public void Start()
        {
            var t = new Thread(() =>
            {
                var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
                while (true)
                {
                    string line = input.ReadLine();
                    if (line == null) Environment.Exit(0);
                    line = line.Trim();
                    if (line.Length > 0) queue.Enqueue(line);
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        public bool TryNext(out string command)
        {
            return queue.TryDequeue(out command);
        }
    }

    // Runs an action on a background thread unless the previous run is still busy.
    class BackgroundJob
    {
        readonly string name;
        readonly Action work;
        volatile bool running;

        public BackgroundJob(string name, Action work)
        {
            this.name = name;
            this.work = work;
        }

        public bool Running { get { return running; } }

        public void Run()
        {
            if (running) return;
            running = true;
            var t = new Thread(() =>
            {
                try { work(); }
                catch (Exception ex) { Output.Error(name, ex); }
                finally { running = false; }
            });
            t.IsBackground = true;
            t.Start();
        }
    }
}
