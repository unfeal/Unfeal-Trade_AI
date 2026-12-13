using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;

static class Launcher
{
    const string Url = "http://127.0.0.1:8787/";

    static int Main(string[] args)
    {
        bool smoke = args.Length == 1 && args[0] == "--smoke-test";
        using (var mutex = new Mutex(false, @"Local\UnfealTradingAI.Server"))
        {
            bool acquired;
            try { acquired = mutex.WaitOne(0); }
            catch (AbandonedMutexException) { acquired = true; }
            if (!acquired)
            {
                Console.Error.WriteLine("UNFEAL Trading AI is already running.");
                return 1;
            }
            try { return Run(smoke); }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                if (!smoke && !Console.IsInputRedirected)
                {
                    Console.WriteLine("Press Enter to close.");
                    Console.ReadLine();
                }
                return 1;
            }
            finally { mutex.ReleaseMutex(); }
        }
    }

    static int Run(bool smoke)
    {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var folder = smoke ? Path.Combine(Path.GetTempPath(), "unfeal-test-" + Guid.NewGuid().ToString("N"))
                           : Path.Combine(local, "UNFEAL Trading AI");
        var probe = new TcpListener(IPAddress.Loopback, 8787);
        try { probe.Start(); }
        catch (SocketException) { throw new InvalidOperationException("Local port 8787 is already in use."); }
        finally { probe.Stop(); }
        Directory.CreateDirectory(folder);
        try
        {
            using (var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("UnfealPayload"))
            using (var archive = new ZipArchive(payload, ZipArchiveMode.Read))
            {
                foreach (var file in archive.Entries)
                    file.ExtractToFile(Path.Combine(folder, file.Name), true);
            }
            var start = new ProcessStartInfo(Path.Combine(folder, "node.exe"), "lab-server.mjs");
            start.WorkingDirectory = folder;
            start.UseShellExecute = false;
            using (var server = Process.Start(start))
            {
                try
                {
                    WaitForApp(server);
                    if (smoke)
                    {
                        Console.WriteLine("Live-Trading, Windows startup and bundled Node.js verified.");
                        return 0;
                    }
                    Process.Start(new ProcessStartInfo(Url) { UseShellExecute = true });
                    Console.WriteLine("UNFEAL Trading AI is running. Close this window to stop the local server.");
                    server.WaitForExit();
                    return server.ExitCode;
                }
                finally
                {
                    if (!server.HasExited) { server.Kill(); server.WaitForExit(); }
                }
            }
        }
        finally { if (smoke) Directory.Delete(folder, true); }
    }

    static void WaitForApp(Process server)
    {
        var timer = Stopwatch.StartNew();
        while (timer.Elapsed < TimeSpan.FromSeconds(15) && !server.HasExited)
        {
            try
            {
                var request = (HttpWebRequest)WebRequest.Create(Url);
                request.Proxy = null;
                request.Timeout = 1000;
                request.ReadWriteTimeout = 1000;
                using (var response = request.GetResponse())
                using (var content = new StreamReader(response.GetResponseStream()))
                {
                    if (content.ReadToEnd().Contains("id=\"budget-form\"") && !server.HasExited) return;
                }
            }
            catch (WebException) {}
            Thread.Sleep(200);
        }
        throw new InvalidOperationException("Live-Trading did not start. Check that local port 8787 is available.");
    }
}
