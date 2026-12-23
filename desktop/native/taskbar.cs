// 工作列偵測小程式：告訴主程式「工作列在哪、右邊系統匣從哪開始、哪幾段是空的」，讓長條放進空位。
// 只讀視窗位置，不讀內容、不截圖、不連網。主程式結束（標準輸入關閉）時跟著結束。
// 用法：
//   taskbar.exe watch <長條視窗代碼>   每次有變化就輸出一行 JSON（座標為實體像素）
//   taskbar.exe once                   只量一次
//   taskbar.exe icons <程式路徑>       這支程式的系統匣圖示：總數、固定顯示的數量（-1＝這版 Windows 沒有這項設定）
//   taskbar.exe pin <程式路徑>         把這支程式的圖示都設為固定顯示（使用者按下按鈕時）
//   taskbar.exe inherit <程式路徑>     使用者本來就固定過其中一顆，才把還沒決定過的其他幾顆也固定
// 編譯：Windows 內建的 csc.exe，見 desktop/native/build.ps1。
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using Microsoft.Win32;

static class Program
{
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int Size; public RECT Monitor; public RECT Work; public int Flags; }
    [DllImport("user32")] static extern IntPtr FindWindow(string cls, string name);
    [DllImport("user32")] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
    [DllImport("user32")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
    [DllImport("user32")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32")] static extern bool SetProcessDPIAware();
    [DllImport("user32")] static extern int GetSystemMetrics(int index);

    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [DllImport("user32")] static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint process);
    [DllImport("user32")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] static extern bool ShowWindowAsync(IntPtr h, int command);

    const uint GW_HWNDPREV = 3, NOSIZE = 1, NOMOVE = 2, NOACTIVATE = 0x10, NOOWNERZORDER = 0x200, ASYNC = 0x4000;
    // 桌面本身、工作列與系統的切換畫面也會蓋滿整個螢幕，不算「全螢幕程式」。
    static readonly string[] Shell = { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "XamlExplorerHostIslandWindow", "MultitaskingViewFrame", "ForegroundStaging", "Windows.UI.Core.CoreWindow" };

    static bool Debug;

    static bool Fullscreen(IntPtr bar)
    {
        IntPtr front = GetForegroundWindow();
        if (front == IntPtr.Zero) return false;
        var name = new StringBuilder(128);
        GetClassName(front, name, 128);
        if (Array.IndexOf(Shell, name.ToString()) >= 0) return false;
        IntPtr monitor = MonitorFromWindow(bar, 2);
        if (MonitorFromWindow(front, 2) != monitor) return false;
        var info = new MONITORINFO(); info.Size = Marshal.SizeOf(typeof(MONITORINFO));
        RECT r;
        if (!GetMonitorInfo(monitor, ref info) || !GetWindowRect(front, out r)) return false;
        return r.L <= info.Monitor.L && r.T <= info.Monitor.T && r.R >= info.Monitor.R && r.B >= info.Monitor.B;
    }

    // 工作列上「系統匣以左」沒有被按鈕佔用的空位，格式 [左,右],[左,右]…；null＝讀不到按鈕。
    static string Gaps(IntPtr bar, int left, int trayLeft)
    {
        var taken = new List<int[]>();
        try
        {
            var request = new CacheRequest();
            request.Add(AutomationElement.BoundingRectangleProperty);
            using (request.Activate())
            {
                var kinds = new OrCondition(
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.SplitButton),
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
                foreach (AutomationElement item in AutomationElement.FromHandle(bar).FindAll(TreeScope.Descendants, kinds))
                {
                    var box = item.Cached.BoundingRectangle;
                    if (box.IsEmpty || box.Width < 2 || box.Left >= trayLeft) continue;
                    taken.Add(new[] { (int)Math.Floor(box.Left), (int)Math.Ceiling(box.Right) });
                }
            }
        }
        catch (Exception error) { if (Debug) Console.Error.WriteLine(error); return "null"; }
        if (taken.Count == 0) return "null";
        taken.Sort((x, y) => x[0].CompareTo(y[0]));
        var gaps = new List<string>();
        int at = left;
        foreach (var box in taken)
        {
            if (box[0] - at >= 20) gaps.Add("[" + at + "," + box[0] + "]");
            at = Math.Max(at, box[1]);
        }
        if (trayLeft - at >= 20) gaps.Add("[" + at + "," + trayLeft + "]");
        return "[" + string.Join(",", gaps) + "]";
    }

    static void Raise(IntPtr strip) { SetWindowPos(strip, new IntPtr(-1), 0, 0, 0, 0, NOSIZE | NOMOVE | NOACTIVATE | NOOWNERZORDER | ASYNC); }

    // 長條被蓋住時放回最上層（不搶焦點）：點過工作列、回到桌面，或別的視窗壓上來都算。
    // 懸浮時長條不在工作列上，只比工作列的上下層不夠，所以每秒再看一次正中央是不是別的程式的視窗。
    static void KeepAbove(IntPtr strip, IntPtr bar, int tick)
    {
        if (strip == IntPtr.Zero || !IsWindow(strip) || !IsWindowVisible(strip)) return;
        if (IsIconic(strip)) { ShowWindowAsync(strip, 4); return; } // 4＝還原但不搶焦點
        int steps = 0;
        for (IntPtr h = GetWindow(strip, GW_HWNDPREV); h != IntPtr.Zero && steps < 2000; h = GetWindow(h, GW_HWNDPREV), steps++)
            if (h == bar) { Raise(strip); return; }
        RECT r;
        if (tick % 5 != 0 || !GetWindowRect(strip, out r)) return;
        IntPtr hit = WindowFromPoint(new POINT { X = (r.L + r.R) / 2, Y = (r.T + r.B) / 2 });
        if (hit == IntPtr.Zero || GetAncestor(hit, 2) == strip) return;
        uint mine, other;
        GetWindowThreadProcessId(strip, out mine);
        GetWindowThreadProcessId(hit, out other);
        if (mine != other) Raise(strip); // 自己的面板蓋在上面是正常的
    }

    // Windows 11 會把新圖示先收進「^」；是否固定顯示記在這裡，每顆圖示一筆。只動路徑等於自己程式的那幾筆。
    static void Icons(string action, string exe)
    {
        int total = 0, shown = 0;
        string tail = ",\"icon\":" + GetSystemMetrics(49) + "}"; // 49＝系統小圖示的實際像素大小
        using (var root = Registry.CurrentUser.OpenSubKey(@"Control Panel\NotifyIconSettings"))
        {
            if (root == null) { Console.Out.WriteLine("{\"total\":-1,\"shown\":-1" + tail); return; }
            var mine = new List<string>();
            foreach (string name in root.GetSubKeyNames())
                using (var key = root.OpenSubKey(name))
                {
                    if (key == null || !string.Equals(key.GetValue("ExecutablePath") as string, exe, StringComparison.OrdinalIgnoreCase)) continue;
                    mine.Add(name);
                    if (Equals(key.GetValue("IsPromoted"), 1)) shown++;
                }
            total = mine.Count;
            if (action == "pin" || (action == "inherit" && shown > 0))
                foreach (string name in mine)
                    using (var key = root.OpenSubKey(name, true))
                    {
                        if (key == null || Equals(key.GetValue("IsPromoted"), 1)) continue;
                        if (action == "inherit" && key.GetValue("IsPromoted") != null) continue; // 使用者自己關掉的不動
                        key.SetValue("IsPromoted", 1, RegistryValueKind.DWord);
                        shown++;
                    }
        }
        Console.Out.WriteLine("{\"total\":" + total + ",\"shown\":" + shown + tail);
    }

    static void Main(string[] args)
    {
        try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); } catch { try { SetProcessDPIAware(); } catch { } }
        string mode = args.Length > 0 ? args[0] : "once";
        if (args.Length > 1 && (mode == "icons" || mode == "pin" || mode == "inherit")) { Icons(mode, args[1]); return; }
        bool once = mode != "watch";
        IntPtr strip = !once && args.Length > 1 ? new IntPtr(long.Parse(args[1])) : IntPtr.Zero;
        Debug = once;
        if (!once)
        {
            var watch = new Thread(() => { while (Console.In.Read() >= 0) { } Environment.Exit(0); });
            watch.IsBackground = true;
            watch.Start();
        }
        string last = "";
        string gaps = "null";
        int measuredAt = int.MinValue;
        for (int tick = 0; ; tick++)
        {
            string line;
            IntPtr bar = FindWindow("Shell_TrayWnd", null);
            RECT b, t;
            if (bar == IntPtr.Zero || !IsWindowVisible(bar) || !GetWindowRect(bar, out b)) line = "{\"found\":false}";
            else
            {
                IntPtr tray = FindWindowEx(bar, IntPtr.Zero, "TrayNotifyWnd", null);
                int trayLeft = tray != IntPtr.Zero && GetWindowRect(tray, out t) && t.R > t.L ? t.L : b.R;
                // 按鈕位置每 2 秒量一次就夠；其他（全螢幕、上下層）每 0.2 秒看一次。
                // 系統匣一變寬或變窄（多了麥克風、輸入法圖示）就馬上重量，空位才不會和系統匣的位置對不起來。
                if (tick % 10 == 0 || trayLeft != measuredAt) { gaps = b.R - b.L > b.B - b.T ? Gaps(bar, b.L, trayLeft) : "null"; measuredAt = trayLeft; }
                var info = new MONITORINFO(); info.Size = Marshal.SizeOf(typeof(MONITORINFO));
                GetMonitorInfo(MonitorFromWindow(bar, 2), ref info);
                int shown = Math.Min(b.B, info.Monitor.B) - Math.Max(b.T, info.Monitor.T);
                line = string.Format("{{\"found\":true,\"bar\":[{0},{1},{2},{3}],\"trayLeft\":{4},\"gaps\":{5},\"shown\":{6},\"fullscreen\":{7}}}",
                    b.L, b.T, b.R, b.B, trayLeft, gaps, shown, Fullscreen(bar) ? "true" : "false");
                KeepAbove(strip, bar, tick);
            }
            if (line != last) { Console.Out.WriteLine(line); Console.Out.Flush(); last = line; }
            if (once) return;
            Thread.Sleep(200);
        }
    }
}
