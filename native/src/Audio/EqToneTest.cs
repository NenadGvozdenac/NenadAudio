// Effect test that needs no admin rights: plays two quiet sine tones on a render device while
// recording the same device in loopback mode. The loopback stream is the engine output after the
// APO effects, so comparing the two measured levels shows whether an EQ curve is being applied.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using NenadHelper.Core;
using NenadHelper.Interop;

namespace NenadHelper.Audio
{
    class EqToneTest
    {
        const float Amplitude = 0.06f; // about -24 dBFS
        const int LoopbackFlag = 0x00020000;
        const int SilentFlag = 0x2;

        readonly IMMDeviceEnumerator enumerator;
        volatile bool running;

        public EqToneTest(IMMDeviceEnumerator enumerator)
        {
            this.enumerator = enumerator;
        }

        public void Start(AudioDevice device, double f1, double f2)
        {
            if (running || device == null || device.IsCapture) return;
            running = true;
            string id = device.Id;
            int key = device.Key;
            var t = new Thread(() =>
            {
                try { Output.Emit(Run(id, key, f1, f2)); }
                catch (Exception ex) { Output.Emit(ErrorJson(key, ex.Message)); }
                finally { running = false; }
            });
            t.IsBackground = true;
            t.Start();
        }

        static string ErrorJson(int key, string msg)
        {
            var sb = new StringBuilder();
            sb.Append("{\"t\":\"eqtest\",\"key\":").Append(key).Append(",\"error\":");
            Json.Str(sb, msg);
            sb.Append('}');
            return sb.ToString();
        }

        string Run(string deviceId, int key, double f1, double f2)
        {
            IMMDevice dev;
            if (enumerator.GetDevice(deviceId, out dev) != 0 || dev == null) throw new Exception("device not found");
            var renderClient = CoreAudio.Activate(dev, CoreAudio.IID_AudioClient) as IAudioClient;
            var loopbackClient = CoreAudio.Activate(dev, CoreAudio.IID_AudioClient) as IAudioClient;
            if (renderClient == null || loopbackClient == null) throw new Exception("cannot open the device");

            int channels, rate;
            InitStreams(renderClient, loopbackClient, out channels, out rate);

            object o;
            renderClient.GetService(ref CoreAudio.IID_RenderClient, out o);
            var render = o as IAudioRenderClient;
            loopbackClient.GetService(ref CoreAudio.IID_CaptureClient, out o);
            var capture = o as IAudioCaptureClient;
            if (render == null || capture == null) throw new Exception("cannot get stream services");

            float[] signal = BuildSignal(rate, f1, f2);
            float[] recorded = PlayAndRecord(renderClient, render, loopbackClient, capture, signal, channels, rate);

            int backgroundEnd = Math.Min(recorded.Length, rate / 5);
            var sb = new StringBuilder();
            sb.Append("{\"t\":\"eqtest\",\"key\":").Append(key);
            sb.Append(",\"f1\":").Append(Json.Num(f1)).Append(",\"f2\":").Append(Json.Num(f2));
            sb.Append(",\"amp\":").Append(Json.Num(20 * Math.Log10(Amplitude)));
            sb.Append(",\"l1\":").Append(Json.Num(MaxToneDb(recorded, 0, recorded.Length, rate, f1)));
            sb.Append(",\"l2\":").Append(Json.Num(MaxToneDb(recorded, 0, recorded.Length, rate, f2)));
            sb.Append(",\"b1\":").Append(Json.Num(MaxToneDb(recorded, 0, backgroundEnd, rate, f1)));
            sb.Append(",\"b2\":").Append(Json.Num(MaxToneDb(recorded, 0, backgroundEnd, rate, f2)));
            sb.Append(",\"samples\":").Append(recorded.Length).Append(",\"rate\":").Append(rate).Append('}');
            return sb.ToString();
        }

        static void InitStreams(IAudioClient renderClient, IAudioClient loopbackClient, out int channels, out int rate)
        {
            IntPtr fmt;
            if (renderClient.GetMixFormat(out fmt) != 0) throw new Exception("cannot read mix format");
            try
            {
                int tag = (ushort)Marshal.ReadInt16(fmt, 0);
                channels = Marshal.ReadInt16(fmt, 2);
                rate = Marshal.ReadInt32(fmt, 4);
                int bits = Marshal.ReadInt16(fmt, 14);
                bool isFloat = tag == 3 || (tag == 0xFFFE && Marshal.ReadInt32(fmt, 24) == 3);
                if (!isFloat || bits != 32) throw new Exception("mix format is not 32-bit float");
                int hr = renderClient.Initialize(0, 0, 3000000, 0, fmt, IntPtr.Zero);
                if (hr != 0) throw new Exception("render init failed 0x" + hr.ToString("X8"));
                hr = loopbackClient.Initialize(0, LoopbackFlag, 3000000, 0, fmt, IntPtr.Zero);
                if (hr != 0) throw new Exception("loopback init failed 0x" + hr.ToString("X8"));
            }
            finally { Marshal.FreeCoTaskMem(fmt); }
        }

        // 250 ms silence, 500 ms f1, 150 ms silence, 500 ms f2, 250 ms silence
        static float[] BuildSignal(int rate, double f1, double f2)
        {
            int silence = rate / 4, tone = rate / 2, gap = rate * 15 / 100, fade = rate / 100;
            var sig = new float[silence + tone + gap + tone + silence];
            FillTone(sig, silence, tone, f1, rate, fade);
            FillTone(sig, silence + tone + gap, tone, f2, rate, fade);
            return sig;
        }

        static void FillTone(float[] sig, int start, int len, double f, int rate, int fade)
        {
            for (int i = 0; i < len; i++)
            {
                double env = 1;
                if (i < fade) env = (double)i / fade;
                else if (i > len - fade) env = (double)(len - i) / fade;
                sig[start + i] = (float)(Amplitude * env * Math.Sin(2 * Math.PI * f * i / rate));
            }
        }

        static float[] PlayAndRecord(IAudioClient rc, IAudioRenderClient render, IAudioClient lc, IAudioCaptureClient capture,
                                     float[] signal, int channels, int rate)
        {
            int bufferFrames;
            rc.GetBufferSize(out bufferFrames);
            var recorded = new List<float>(signal.Length + rate);
            lc.Start();
            rc.Start();
            int pos = 0;
            var sw = Stopwatch.StartNew();
            long totalMs = (long)signal.Length * 1000 / rate;
            while (sw.ElapsedMilliseconds < totalMs + 500 && sw.ElapsedMilliseconds < 10000)
            {
                if (pos < signal.Length) pos += Feed(rc, render, signal, pos, bufferFrames, channels);
                Drain(capture, recorded, channels);
                Thread.Sleep(5);
            }
            rc.Stop();
            lc.Stop();
            return recorded.ToArray();
        }

        static int Feed(IAudioClient rc, IAudioRenderClient render, float[] signal, int pos, int bufferFrames, int channels)
        {
            int padding;
            rc.GetCurrentPadding(out padding);
            int n = Math.Min(bufferFrames - padding, signal.Length - pos);
            IntPtr p;
            if (n <= 0 || render.GetBuffer(n, out p) != 0) return 0;
            var tmp = new float[n * channels];
            for (int i = 0; i < n; i++) for (int c = 0; c < channels; c++) tmp[i * channels + c] = signal[pos + i];
            Marshal.Copy(tmp, 0, p, tmp.Length);
            render.ReleaseBuffer(n, 0);
            return n;
        }

        static void Drain(IAudioCaptureClient capture, List<float> recorded, int channels)
        {
            int packet;
            while (capture.GetNextPacketSize(out packet) == 0 && packet > 0)
            {
                IntPtr data;
                int frames, flags;
                long devicePos, qpc;
                if (capture.GetBuffer(out data, out frames, out flags, out devicePos, out qpc) != 0) break;
                var tmp = new float[frames * channels];
                if ((flags & SilentFlag) == 0 && data != IntPtr.Zero) Marshal.Copy(data, tmp, 0, tmp.Length);
                for (int i = 0; i < frames; i++)
                {
                    float s = 0;
                    for (int c = 0; c < channels; c++) s += tmp[i * channels + c];
                    recorded.Add(s / channels);
                }
                capture.ReleaseBuffer(frames);
            }
        }

        // Highest sine amplitude (dBFS) at frequency f over Hann-windowed Goertzel blocks.
        static double MaxToneDb(float[] x, int from, int to, int rate, double f)
        {
            const int N = 4096, Hop = 1024;
            double best = 1e-9;
            double w = 2 * Math.PI * f / rate, coeff = 2 * Math.Cos(w);
            for (int s = from; s + N <= to; s += Hop)
            {
                double q1 = 0, q2 = 0;
                for (int i = 0; i < N; i++)
                {
                    double win = 0.5 - 0.5 * Math.Cos(2 * Math.PI * i / (N - 1));
                    double q0 = coeff * q1 - q2 + x[s + i] * win;
                    q2 = q1;
                    q1 = q0;
                }
                double re = q1 - q2 * Math.Cos(w), im = q2 * Math.Sin(w);
                double amp = 4 * Math.Sqrt(re * re + im * im) / N;
                if (amp > best) best = amp;
            }
            return 20 * Math.Log10(best);
        }
    }
}
