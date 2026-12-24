using System.Diagnostics;
using System.Security.AccessControl;
using System.Security.Principal;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class Program
{
    private const string Host = "zukibox.example";

    [STAThread]
    private static void Main(string[] args)
    {
        bool smokeTest = args.Contains("--smoke-test");
        if (smokeTest) Environment.ExitCode = 1;
        ApplicationConfiguration.Initialize();
        using var window = new Form
        {
            Text = "ZukiBox", BackColor = Color.Black,
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath),
            MinimumSize = new Size(640, 400), Size = new Size(1280, 800),
            StartPosition = FormStartPosition.CenterScreen
        };
        var view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };
        window.Controls.Add(view);
        window.Shown += async (_, _) =>
        {
            try
            {
                var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "ZukiBox", "WebView2");
                var runtime = Path.Combine(AppContext.BaseDirectory, "WebView2");
                var browser = Path.Combine(runtime, "msedgewebview2.exe");
                if (!File.Exists(browser)) throw new FileNotFoundException("The bundled web engine is missing.");
                if (smokeTest) Console.Error.WriteLine($"Bundled engine: {browser}");
                AllowRendererAccess(runtime);
                var environment = await CoreWebView2Environment.CreateAsync(runtime, profile);
                await view.EnsureCoreWebView2Async(environment);
                var core = view.CoreWebView2;
                core.SetVirtualHostNameToFolderMapping(Host, Path.Combine(AppContext.BaseDirectory, "web"),
                    CoreWebView2HostResourceAccessKind.Deny);
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = false;
                core.NavigationStarting += (_, e) =>
                {
                    if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri) &&
                        uri.Scheme == Uri.UriSchemeHttps && uri.Host == Host && uri.IsDefaultPort) return;
                    e.Cancel = true;
                    if (e.IsUserInitiated) OpenLink(uri);
                };
                core.NewWindowRequested += (_, e) =>
                {
                    e.Handled = true;
                    if (e.IsUserInitiated && Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri)) OpenLink(uri);
                };
                var previousState = window.WindowState;
                core.ContainsFullScreenElementChanged += (_, _) =>
                {
                    if (core.ContainsFullScreenElement)
                    {
                        previousState = window.WindowState;
                        window.WindowState = FormWindowState.Normal;
                        window.FormBorderStyle = FormBorderStyle.None;
                        window.WindowState = FormWindowState.Maximized;
                    }
                    else
                    {
                        window.WindowState = FormWindowState.Normal;
                        window.FormBorderStyle = FormBorderStyle.Sizable;
                        window.WindowState = previousState;
                    }
                };
                if (smokeTest)
                {
                    using var process = Process.GetProcessById((int)core.BrowserProcessId);
                    // The Windows temp directory may be given as an 8.3 short path by the host.
                    var actual = process.MainModule?.FileName ?? throw new InvalidOperationException("No browser image path.");
                    Console.Error.WriteLine($"Running engine: {actual} ({environment.BrowserVersionString})");
                    if (!string.Equals(Path.GetFullPath(actual), Path.GetFullPath(browser), StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("The bundled web engine was not used.");
                    core.NavigationCompleted += (_, e) =>
                    {
                        if (!e.IsSuccess) Console.Error.WriteLine($"Navigation failed: {e.WebErrorStatus}");
                    };
                    core.DOMContentLoaded += async (_, _) =>
                    {
                        var ready = await core.ExecuteScriptAsync(
                            "Boolean(document.querySelector('#featured') && window.ZukiBoxBundle && window.ZukiBoxCatalog)");
                        Console.Error.WriteLine($"Home rendered: {ready}");
                        if (ready == "true") Environment.ExitCode = 0;
                        window.Close();
                    };
                }
                core.Navigate($"https://{Host}/index.html");
                view.Focus();
            }
            catch (Exception error)
            {
                if (window.IsDisposed) return;
                if (smokeTest)
                {
                    Console.Error.WriteLine(error);
                    window.Close();
                    return;
                }
                MessageBox.Show(window, "ZukiBox could not start. Check free disk space and try a fresh copy of the EXE.\n\n" +
                    error.Message, "ZukiBox", MessageBoxButtons.OK, MessageBoxIcon.Error);
                window.Close();
            }
        };
        Application.Run(window);
    }

    // AppContainer renderers need read/execute access to the fixed runtime.
    private static void AllowRendererAccess(string runtime)
    {
        var directory = new DirectoryInfo(runtime);
        var access = directory.GetAccessControl();
        foreach (string sid in new[] { "S-1-15-2-1", "S-1-15-2-2" })
        {
            access.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid),
                FileSystemRights.ReadAndExecute, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
                PropagationFlags.None, AccessControlType.Allow));
        }
        directory.SetAccessControl(access);
    }

    private static void OpenLink(Uri? uri)
    {
        if (uri?.Scheme != Uri.UriSchemeHttps) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception error) { MessageBox.Show(error.Message, "ZukiBox"); }
    }
}
