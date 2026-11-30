// Battery levels Windows stores for Bluetooth devices (DEVPKEY_Bluetooth_Battery), connected ones only.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using NenadHelper.Interop;

namespace NenadHelper.Peripherals
{
    class BatteryReading
    {
        public string Id;
        public string Name;
        public int Level;
        public bool Charging;
        public bool Full;
        public string Via; // "bt" | "usb", only set for readers that know it
    }

    class BluetoothScan
    {
        public List<BatteryReading> Readings = new List<BatteryReading>();
        public bool KeychronLinkPresent;
        // null = no DualSense paired over Bluetooth, otherwise whether one is connected
        public bool? DualSenseConnected;
    }

    static class BluetoothBatteries
    {
        static DEVPROPKEY DK_Battery = new DEVPROPKEY("104EA319-6EE2-4701-BD47-8DDBF425BBE5", 2);
        static DEVPROPKEY DK_FriendlyName = new DEVPROPKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 14);
        static DEVPROPKEY DK_DeviceDesc = new DEVPROPKEY("a45c254e-df1c-4efd-8020-67d146a850e0", 2);
        // connection state lives on the device's main node (BTHENUM\DEV_<mac> or BTHLE\DEV_<mac>)
        static DEVPROPKEY DK_Connected = new DEVPROPKEY("83DA6326-97A6-4088-9453-A1923F573B29", 15);

        const string KeychronLinkId = "VID_3434&PID_D030";
        static readonly Regex MacRe = new Regex(@"(?:DEV_|&)([0-9A-F]{12})(?:_|\\|$)", RegexOptions.IgnoreCase);

        public static BluetoothScan Scan()
        {
            var scan = new BluetoothScan();
            var connected = new Dictionary<string, bool>();
            var mainName = new Dictionary<string, string>();
            var raw = new List<string[]>(); // instance id, name, level

            IntPtr set = NativeMethods.SetupDiGetClassDevsW(IntPtr.Zero, null, IntPtr.Zero, NativeMethods.DIGCF_PRESENT | NativeMethods.DIGCF_ALLCLASSES);
            if (!NativeMethods.IsValidSet(set)) return scan;
            try
            {
                var idBuf = new StringBuilder(512);
                for (int i = 0; ; i++)
                {
                    var d = new SP_DEVINFO_DATA();
                    d.cbSize = Marshal.SizeOf(typeof(SP_DEVINFO_DATA));
                    if (!NativeMethods.SetupDiEnumDeviceInfo(set, i, ref d)) break;
                    int req;
                    idBuf.Length = 0;
                    string inst = NativeMethods.SetupDiGetDeviceInstanceIdW(set, ref d, idBuf, idBuf.Capacity, out req) ? idBuf.ToString() : "";
                    if (inst.IndexOf(KeychronLinkId, StringComparison.OrdinalIgnoreCase) >= 0) scan.KeychronLinkPresent = true;

                    if (IsMainBluetoothNode(inst))
                    {
                        string mac = MacOf(inst);
                        bool isConnected = ReadBool(set, ref d, DK_Connected);
                        string nm = ReadName(set, ref d);
                        if (mac != null) { connected[mac] = isConnected; if (nm != null) mainName[mac] = nm; }
                        if (nm != null && nm.IndexOf("DualSense", StringComparison.OrdinalIgnoreCase) >= 0)
                            scan.DualSenseConnected = (scan.DualSenseConnected ?? false) || isConnected;
                    }

                    int level;
                    if (!ReadByte(set, ref d, DK_Battery, out level)) continue;
                    raw.Add(new[] { inst, ReadName(set, ref d) ?? inst, level.ToString() });
                }
            }
            finally { NativeMethods.SetupDiDestroyDeviceInfoList(set); }

            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var b in raw)
            {
                string mac = MacOf(b[0]);
                bool isConnected;
                // Windows keeps paired devices (and their last battery level) after they disconnect
                if (mac != null && connected.TryGetValue(mac, out isConnected) && !isConnected) continue;
                // the battery may sit on a profile node ("... Hands-Free HF"); prefer the main node's name
                string name = mac != null && mainName.ContainsKey(mac) ? mainName[mac] : b[1];
                if (!seen.Add(name)) continue;
                var r = new BatteryReading();
                r.Id = mac != null ? "BT_" + mac : b[0];
                r.Name = name;
                r.Level = int.Parse(b[2]);
                scan.Readings.Add(r);
            }
            return scan;
        }

        static bool IsMainBluetoothNode(string inst)
        {
            return inst.StartsWith("BTHENUM\\DEV_", StringComparison.OrdinalIgnoreCase)
                || inst.StartsWith("BTHLE\\DEV_", StringComparison.OrdinalIgnoreCase);
        }

        static string MacOf(string inst)
        {
            var m = MacRe.Match(inst);
            return m.Success ? m.Groups[1].Value.ToUpperInvariant() : null;
        }

        static string ReadName(IntPtr set, ref SP_DEVINFO_DATA d)
        {
            return ReadString(set, ref d, DK_FriendlyName) ?? ReadString(set, ref d, DK_DeviceDesc);
        }

        static string ReadString(IntPtr set, ref SP_DEVINFO_DATA d, DEVPROPKEY key)
        {
            var buf = new byte[1024];
            int type, req;
            if (!NativeMethods.SetupDiGetDevicePropertyW(set, ref d, ref key, out type, buf, buf.Length, out req, 0) || type != NativeMethods.DEVPROP_TYPE_STRING) return null;
            return Encoding.Unicode.GetString(buf, 0, Math.Max(0, req)).TrimEnd('\0');
        }

        static bool ReadBool(IntPtr set, ref SP_DEVINFO_DATA d, DEVPROPKEY key)
        {
            var buf = new byte[4];
            int type, req;
            return NativeMethods.SetupDiGetDevicePropertyW(set, ref d, ref key, out type, buf, buf.Length, out req, 0)
                && type == NativeMethods.DEVPROP_TYPE_BOOLEAN && buf[0] != 0;
        }

        static bool ReadByte(IntPtr set, ref SP_DEVINFO_DATA d, DEVPROPKEY key, out int value)
        {
            var buf = new byte[8];
            int type, req;
            value = 0;
            if (!NativeMethods.SetupDiGetDevicePropertyW(set, ref d, ref key, out type, buf, buf.Length, out req, 0) || type != NativeMethods.DEVPROP_TYPE_BYTE) return false;
            value = buf[0];
            return true;
        }
    }
}
