using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("在途工单平台 · 本机体验版")]
[assembly: System.Reflection.AssemblyVersion("0.2.12.0")]

sealed class Launcher : Form
{
    readonly Label status, address;
    readonly Button open;
    readonly Process server = new Process();
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    bool started, closing;
    string url;

    [STAThread]
    static void Main(string[] args)
    {
        bool first;
        using (var request = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\WorkOrderPlatformExperience028", out first))
        {
            if (!first) { request.Set(); return; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Launcher(request, Array.IndexOf(args, "--no-browser") < 0));
        }
    }

    Label Line(string text, int top, float size, Color color, bool bold)
    {
        var label = new Label {
            Location = new Point(24, top), Size = new Size(420, 30), Text = text,
            ForeColor = color, Font = new Font("Microsoft YaHei UI", size, bold ? FontStyle.Bold : FontStyle.Regular)
        };
        Controls.Add(label);
        return label;
    }
    Button ActionButton(string text, int left, Color bg, Color fg)
    {
        var button = new Button { Location = new Point(left, 210), Size = new Size(127, 38),
            Text = text, ForeColor = fg, BackColor = bg, FlatStyle = FlatStyle.Flat,
            Font = new Font("Microsoft YaHei UI", 10), Cursor = Cursors.Hand };
        button.FlatAppearance.BorderSize = 0;
        Controls.Add(button);
        return button;
    }
    Launcher(EventWaitHandle request, bool launchBrowser)
    {
        Text = "在途工单平台 · 本机体验版";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(468, 270);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        BackColor = Color.White;
        var ink = Color.FromArgb(17, 48, 76);
        var muted = Color.FromArgb(74, 100, 121);
        var teal = Color.FromArgb(0, 120, 138);
        Controls.Add(new Panel {Dock=DockStyle.Top, Height=5, BackColor=teal});
        Line("在途工单全流程跟踪与智能督办平台", 23, 14, ink, true);
        status = Line("正在启动本机服务…", 67, 10, teal, true);
        address = Line("", 97, 10, muted, false);
        Line("体验账号   demo-admin       密码   local-demo", 132, 10, ink, true);
        Line("关闭此窗口会停止服务。体验数据保存在本机。", 164, 9, muted, false);
        var stop = ActionButton("关闭服务", 181, Color.FromArgb(238,244,248), ink);
        open = ActionButton("打开平台", 317, teal, Color.White);
        open.Enabled = false;
        open.Click += delegate { OpenPlatform(); };
        stop.Click += delegate { Close(); };
        FormClosing += delegate {
            closing = true;
            timer.Stop();
            if (started && !server.HasExited) {
                server.StandardInput.Close();
                server.WaitForExit(2500);
            }
            server.Dispose();
        };
        Shown += async delegate {
            try {
                string folder = AppDomain.CurrentDomain.BaseDirectory;
                server.StartInfo = new ProcessStartInfo {
                    FileName = Path.Combine(folder, "node.exe"),
                    Arguments = @"--disable-warning=ExperimentalWarning apps\api\dist\server.cjs",
                    WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true,
                    RedirectStandardInput = true, RedirectStandardOutput = true
                };
                started = server.Start();
                string result = await server.StandardOutput.ReadLineAsync();
                if (closing) return;
                Uri local;
                if (!Uri.TryCreate(result, UriKind.Absolute, out local) || local.Scheme != "http" ||
                    local.Host != "127.0.0.1" || local.Port < 1) throw new IOException();
                url = "http://127.0.0.1:" + local.Port + "/";
                status.Text = "已启动    ·    仅本机可用";
                address.Text = url;
                open.Enabled = true;
                timer.Interval = 500;
                timer.Tick += delegate {
                    if (server.HasExited) { timer.Stop(); Failed(); }
                    else if (request.WaitOne(0)) {
                        WindowState = FormWindowState.Normal; Activate(); OpenPlatform();
                    }
                };
                timer.Start();
                if (launchBrowser) OpenPlatform();
            } catch (Exception) { if (!closing) Failed(); }
        };
    }
    void Failed()
    {
        status.Text = "服务未能运行，请完整解压后重试。";
        address.Text = "请确认使用 64 位 Windows，且当前用户可写入本机数据。";
        open.Enabled = false;
    }
    void OpenPlatform()
    {
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch (Exception) { status.Text = "请在浏览器中打开下方本机地址"; }
    }
}
