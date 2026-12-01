// PlayStation DualSense controllers. Windows does not store their battery level; the controller
// reports it in its HID input report. Status byte: low nibble = level 0..10, high nibble =
// 0 discharging / 1 charging / 2 full.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using NenadHelper.Interop;

namespace NenadHelper.Peripherals
{
    static class DualSense
    {
        const int BluetoothReportLength = 78, UsbReportLength = 64;
        const byte FullReportBt = 0x31, SimpleReport = 0x01, CalibrationFeature = 0x05;
        const int StatusOffsetBt = 54, StatusOffsetUsb = 53;

        public static List<BatteryReading> Read(bool tryBluetooth)
        {
            var result = new List<BatteryReading>();
            foreach (string path in HidPaths())
            {
                bool bt = path.ToLowerInvariant().Contains("00001124"); // HID over Bluetooth profile
                if (bt && !tryBluetooth) continue; // paired but asleep / disconnected
                var r = ReadOne(path, bt);
                if (r != null) result.Add(r);
            }
            return result;
        }

        static BatteryReading ReadOne(string path, bool bt)
        {
            using (var h = NativeMethods.CreateFile(path, NativeMethods.GENERIC_READ | NativeMethods.GENERIC_WRITE, NativeMethods.FILE_SHARE_READ_WRITE,
                                                    IntPtr.Zero, NativeMethods.OPEN_EXISTING, NativeMethods.FILE_FLAG_OVERLAPPED, IntPtr.Zero))
            {
                if (h.IsInvalid) return null;
                var sb = new StringBuilder(128);
                NativeMethods.HidD_GetProductString(h, sb, 256);
                using (var fs = new FileStream(h, FileAccess.Read, BluetoothReportLength, true))
                {
                    byte[] report = ReadReport(fs, bt ? BluetoothReportLength : UsbReportLength, 1500);
                    if (report != null && bt && report[0] == SimpleReport)
                    {
                        // simple Bluetooth mode: reading calibration switches it to full reports
                        var f = new byte[41];
                        f[0] = CalibrationFeature;
                        NativeMethods.HidD_GetFeature(h, f, f.Length);
                        for (int i = 0; i < 5 && report != null && report[0] != FullReportBt; i++)
                            report = ReadReport(fs, BluetoothReportLength, 1000);
                    }
                    if (report == null) return null;
                    int idx = report[0] == FullReportBt ? StatusOffsetBt : (report[0] == SimpleReport && !bt ? StatusOffsetUsb : -1);
                    if (idx < 0 || idx >= report.Length) return null;
                    int level = report[idx] & 0x0F, state = (report[idx] >> 4) & 0x0F;
                    var r = new BatteryReading();
                    r.Name = sb.Length > 0 ? sb.ToString() : "DualSense Wireless Controller";
                    r.Level = state == 2 ? 100 : Math.Min(100, level * 10 + 5);
                    r.Charging = state == 1;
                    r.Full = state == 2;
                    r.Via = bt ? "bt" : "usb";
                    r.Id = "dualsense-" + r.Via;
                    return r;
                }
            }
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

        static bool IsDualSense(string p)
        {
            bool sony = p.Contains("vid_054c") || p.Contains("vid&0002054c");
            return sony && (p.Contains("pid_0ce6") || p.Contains("pid&0ce6") || p.Contains("pid_0df2") || p.Contains("pid&0df2"));
        }

        static List<string> HidPaths()
        {
            var list = new List<string>();
            Guid g;
            NativeMethods.HidD_GetHidGuid(out g);
            IntPtr set = NativeMethods.SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, NativeMethods.DIGCF_PRESENT | NativeMethods.DIGCF_DEVICEINTERFACE);
            if (!NativeMethods.IsValidSet(set)) return list;
            try
            {
                for (int i = 0; ; i++)
                {
                    var d = new SP_DEVICE_INTERFACE_DATA();
                    d.cbSize = Marshal.SizeOf(typeof(SP_DEVICE_INTERFACE_DATA));
                    if (!NativeMethods.SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref g, i, ref d)) break;
                    int req;
                    NativeMethods.SetupDiGetDeviceInterfaceDetail(set, ref d, IntPtr.Zero, 0, out req, IntPtr.Zero);
                    if (req <= 0) continue;
                    IntPtr buf = Marshal.AllocHGlobal(req);
                    try
                    {
                        Marshal.WriteInt32(buf, 8); // cbSize of SP_DEVICE_INTERFACE_DETAIL_DATA_W on x64
                        if (NativeMethods.SetupDiGetDeviceInterfaceDetail(set, ref d, buf, req, out req, IntPtr.Zero))
                        {
                            string path = Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + 4));
                            if (IsDualSense(path.ToLowerInvariant())) list.Add(path);
                        }
                    }
                    finally { Marshal.FreeHGlobal(buf); }
                }
            }
            finally { NativeMethods.SetupDiDestroyDeviceInfoList(set); }
            return list;
        }
    }
}
