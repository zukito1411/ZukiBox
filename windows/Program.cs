using System.Diagnostics;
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
                var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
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
                    core.DOMContentLoaded += async (_, _) =>
                    {
                        var ready = await core.ExecuteScriptAsync(
                            "Boolean(document.querySelector('#featured') && window.ZukiBoxBundle && window.ZukiBoxCatalog)");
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
                MessageBox.Show(window, "ZukiBox could not start. Check that Microsoft Edge WebView2 Runtime is installed.\n\n" +
                    error.Message, "ZukiBox", MessageBoxButtons.OK, MessageBoxIcon.Error);
                window.Close();
            }
        };
        Application.Run(window);
    }

    private static void OpenLink(Uri? uri)
    {
        if (uri?.Scheme != Uri.UriSchemeHttps) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception error) { MessageBox.Show(error.Message, "ZukiBox"); }
    }
}
