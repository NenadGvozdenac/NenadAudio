// Collects battery levels of wireless peripherals and sends them as "bt" messages.
// Scans every 2 s on a background thread but only sends when something changed
// (or every 30 s as a heartbeat), so devices appear and disappear right away.
using System;
using System.Collections.Generic;
using System.Text;
using NenadHelper.Core;

namespace NenadHelper.Peripherals
{
    class BatteryMonitor
    {
        const long ScanIntervalMs = 2000, HeartbeatMs = 30000;

        readonly BackgroundJob job;
        long lastScan = -100000;
        string lastJson;
        long lastEmit = -100000;

        public BatteryMonitor()
        {
            job = new BackgroundJob("batteries", Scan);
        }

        public void Tick(long now)
        {
            if (now - lastScan < ScanIntervalMs || job.Running) return;
            lastScan = now;
            job.Run();
        }

        void Scan()
        {
            BluetoothScan bt = BluetoothBatteries.Scan();
            var all = new List<BatteryReading>(bt.Readings);
            try { all.AddRange(DualSense.Read(bt.DualSenseConnected != false)); }
            catch { }

            string json = ToJson(all, bt.KeychronLinkPresent);
            long now = Clock.Now;
            if (json == lastJson && now - lastEmit < HeartbeatMs) return;
            lastJson = json;
            lastEmit = now;
            Output.Emit(json);
        }

        static string ToJson(List<BatteryReading> readings, bool keychronLink)
        {
            var sb = new StringBuilder();
            sb.Append("{\"t\":\"bt\",\"devices\":[");
            for (int i = 0; i < readings.Count; i++)
            {
                var r = readings[i];
                if (i > 0) sb.Append(',');
                sb.Append("{\"name\":"); Json.Str(sb, r.Name);
                sb.Append(",\"battery\":").Append(r.Level);
                if (r.Via != null)
                {
                    sb.Append(",\"charging\":").Append(Json.Bool(r.Charging));
                    sb.Append(",\"full\":").Append(Json.Bool(r.Full));
                    sb.Append(",\"via\":\"").Append(r.Via).Append('"');
                }
                sb.Append(",\"id\":"); Json.Str(sb, r.Id);
                sb.Append('}');
            }
            sb.Append("],\"keychronLink\":").Append(Json.Bool(keychronLink)).Append('}');
            return sb.ToString();
        }
    }
}
