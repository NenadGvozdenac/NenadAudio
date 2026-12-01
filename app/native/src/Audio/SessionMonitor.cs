// Tracks per-application audio sessions on every active endpoint.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text;
using NenadHelper.Core;
using NenadHelper.Interop;
using NenadHelper.SystemInfo;

namespace NenadHelper.Audio
{
    class AudioSession
    {
        public int Key;
        public int DeviceKey;
        public IAudioSessionControl2 Control;
        public IAudioMeterInformation Meter;
        public ISimpleAudioVolume Volume;
        public bool Seen;
    }

    class SessionMonitor
    {
        const int SessionExpired = 2;

        readonly Dictionary<string, AudioSession> sessions = new Dictionary<string, AudioSession>();
        readonly ProcessCatalog processes;
        readonly int ownPid = Process.GetCurrentProcess().Id;

        public SessionMonitor(ProcessCatalog processes)
        {
            this.processes = processes;
        }

        public AudioSession Find(int key)
        {
            foreach (var s in sessions.Values) if (s.Key == key) return s;
            return null;
        }

        public void Refresh(IEnumerable<AudioDevice> devices)
        {
            foreach (var s in sessions.Values) s.Seen = false;
            foreach (var d in devices)
            {
                if (d.State != CoreAudio.STATE_ACTIVE || d.SessionManager == null) continue;
                IAudioSessionEnumerator en;
                try { if (d.SessionManager.GetSessionEnumerator(out en) != 0 || en == null) continue; }
                catch { continue; }
                int count;
                en.GetCount(out count);
                for (int i = 0; i < count; i++) Track(d, en, i);
            }
            var gone = new List<string>();
            foreach (var kv in sessions) if (!kv.Value.Seen) gone.Add(kv.Key);
            foreach (var k in gone) sessions.Remove(k);
        }

        void Track(AudioDevice d, IAudioSessionEnumerator en, int index)
        {
            object o;
            if (en.GetSession(index, out o) != 0 || o == null) return;
            var ctl = o as IAudioSessionControl2;
            if (ctl == null) return;
            int state, pid;
            ctl.GetState(out state);
            if (state == SessionExpired) return;
            ctl.GetProcessId(out pid);
            if (pid == ownPid) return;
            string inst;
            if (ctl.GetSessionInstanceIdentifier(out inst) != 0 || inst == null) return;
            string key = d.Id + "|" + inst;
            AudioSession s;
            if (!sessions.TryGetValue(key, out s))
            {
                s = new AudioSession();
                s.Key = Keys.For("s:" + key);
                s.Control = ctl;
                s.Meter = o as IAudioMeterInformation;
                s.Volume = o as ISimpleAudioVolume;
                sessions[key] = s;
            }
            s.DeviceKey = d.Key;
            s.Seen = true;
        }

        // ------------------------------------------------------------ commands

        public void SetVolume(int key, float level)
        {
            var s = Find(key);
            if (s == null || s.Volume == null) return;
            Guid ctx = Guid.Empty;
            s.Volume.SetMasterVolume(Parse.Clamp01(level), ref ctx);
        }

        public void SetMute(int key, bool mute)
        {
            var s = Find(key);
            if (s == null || s.Volume == null) return;
            Guid ctx = Guid.Empty;
            s.Volume.SetMute(mute, ref ctx);
        }

        // ------------------------------------------------------------ JSON

        public void AppendSessions(StringBuilder sb)
        {
            sb.Append('[');
            bool first = true;
            foreach (var s in sessions.Values)
            {
                string one;
                try { one = Describe(s); } catch { continue; } // session went away meanwhile
                if (!first) sb.Append(',');
                first = false;
                sb.Append(one);
            }
            sb.Append(']');
        }

        string Describe(AudioSession s)
        {
            int state, pid;
            s.Control.GetState(out state);
            s.Control.GetProcessId(out pid);
            bool system = s.Control.IsSystemSoundsSession() == 0;
            string display;
            s.Control.GetDisplayName(out display);
            ProcessInfo proc = processes.Get(pid);
            float volume = 1;
            bool mute = false;
            if (s.Volume != null) { s.Volume.GetMasterVolume(out volume); s.Volume.GetMute(out mute); }

            var sb = new StringBuilder();
            sb.Append("{\"key\":").Append(s.Key);
            sb.Append(",\"devKey\":").Append(s.DeviceKey);
            sb.Append(",\"pid\":").Append(pid);
            sb.Append(",\"state\":").Append(state);
            sb.Append(",\"system\":").Append(Json.Bool(system));
            sb.Append(",\"display\":"); Json.Str(sb, display);
            sb.Append(",\"proc\":"); Json.Str(sb, proc.Name);
            sb.Append(",\"path\":"); Json.Str(sb, proc.Path);
            sb.Append(",\"desc\":"); Json.Str(sb, proc.Description);
            sb.Append(",\"volume\":").Append(Json.Num(volume));
            sb.Append(",\"mute\":").Append(Json.Bool(mute));
            sb.Append('}');
            return sb.ToString();
        }

        // "key": peak
        public void AppendMeters(StringBuilder sb)
        {
            sb.Append('{');
            bool first = true;
            foreach (var s in sessions.Values)
            {
                if (s.Meter == null) continue;
                float peak;
                try { if (s.Meter.GetPeakValue(out peak) != 0) continue; } catch { continue; }
                if (!first) sb.Append(',');
                first = false;
                sb.Append('"').Append(s.Key).Append("\":").Append(Json.Num(peak));
            }
            sb.Append('}');
        }
    }
}
