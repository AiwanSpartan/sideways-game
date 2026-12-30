// SIDEWAYS-Setup.exe: one window that downloads the game in pieces and installs it for this user.
// Built by release.ps1 with the C# compiler that ships with Windows (so: C# 5, no newer syntax).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

class Part { public string name; public long bytes; public long raw; public string sha256; public string from; }
class GameFile { public string path; public long bytes; public string sha256; public List<Part> parts = new List<Part>(); }

static class Program {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main(string[] args) {
        try { SetProcessDPIAware(); } catch { }
        ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; // TLS 1.2
        Application.EnableVisualStyles();
        bool first;
        using (var only = new Mutex(true, "SIDEWAYS-Setup", out first)) {
            if (!first) return;
            Application.Run(new Setup(args));
        }
    }
}

class Setup : Form {
    enum Page { Welcome, Working, Done, Error, Remove, Removed }
    const int W = 960, H = 600;
    static readonly Color Ink = Color.FromArgb(13, 15, 18), Bone = Color.FromArgb(243, 244, 242), Heat = Color.FromArgb(255, 90, 31), Dim = Color.FromArgb(175, 243, 244, 242);
    static readonly string[] Tips = {
        "Hold Space to throw it sideways.",
        "Manual gears are the default. Automatic is in Settings.",
        "Online: one of you hosts, the rest type the room code.",
        "In taxi mode, press M for the map.",
        "Watch the fuel, or switch on infinite fuel in Settings.",
    };

    string version, baseUrl, dir;
    string gameVersion;            // the release the full game's pieces belong to (older than version in an update build)
    Part update;                   // set in a small-update build: the manifest is then the version it starts from
    bool updating;                 // the game is already here, so only the update is needed
    readonly List<GameFile> files = new List<GameFile>();
    long download, installed;
    Page page = Page.Welcome;
    bool shortcut = true;
    bool fromGame;                 // /update: the game started this to update itself, and wants to be reopened
    int waitFor;                   // /wait=: the game's process, which has to be gone before its files change
    volatile bool paused, stopping;
    volatile string step = "", error = "";
    long done;                     // compressed bytes finished, read with Interlocked
    int piece, pieces;
    double speed, shownFraction;
    long speedBytes; DateTime speedAt = DateTime.UtcNow;
    readonly DateTime started = DateTime.UtcNow;
    Thread worker;
    readonly List<Image> slides = new List<Image>();
    Image logo;
    PrivateFontCollection heavy = new PrivateFontCollection(), light = new PrivateFontCollection();
    readonly Dictionary<string, Rectangle> buttons = new Dictionary<string, Rectangle>();
    string hover = "";
    float scale = 1;
    Point grab;

    public Setup(string[] args) {
        ReadManifest();
        dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs" + Path.DirectorySeparatorChar + "SIDEWAYS");
        baseUrl = "https://github.com/AiwanSpartan/sideways-game/releases/download/v" + gameVersion;
        foreach (var a in args) {
            if (a.StartsWith("/dir=")) dir = a.Substring(5);
            if (a.StartsWith("/base=")) { baseUrl = a.Substring(6); if (update != null) update.from = baseUrl; }
            if (a.StartsWith("/patch=") && update != null) update.from = a.Substring(7); // where the game already put the update
            if (a == "/update") { fromGame = true; shortcut = false; }
            if (a.StartsWith("/wait=")) int.TryParse(a.Substring(6), out waitFor);
            if (a == "/uninstall") { page = Page.Remove; dir = Path.GetDirectoryName(Application.ExecutablePath); }
        }
        updating = update != null && File.Exists(Path.Combine(dir, Pck.Name));
        LoadArt();
        using (var g = CreateGraphics()) scale = Math.Max(1f, g.DpiX / 96f);
        Text = "SIDEWAYS Setup";
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size((int)(W * scale), (int)(H * scale));
        BackColor = Ink;
        DoubleBuffered = true;
        KeyPreview = true;
        var tick = new System.Windows.Forms.Timer { Interval = 33 };
        tick.Tick += delegate { Measure(); Invalidate(); };
        tick.Start();
        // /auto starts installing straight away, for trying a build.
        if ((fromGame || Array.IndexOf(args, "/auto") >= 0) && page == Page.Welcome) Shown += delegate { Begin(); };
    }

    // ---------- art and manifest (both packed inside the exe) ----------
    static Stream Packed(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }

    void ReadManifest() {
        var text = new StreamReader(Packed("manifest.json")).ReadToEnd();
        var json = (Dictionary<string, object>)new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.DeserializeObject(text);
        version = gameVersion = (string)json["version"];
        foreach (Dictionary<string, object> f in (IEnumerable)json["files"]) {
            var file = new GameFile { path = ((string)f["path"]).Replace('\\', Path.DirectorySeparatorChar), bytes = Convert.ToInt64(f["bytes"]), sha256 = (string)f["sha256"] };
            foreach (Dictionary<string, object> p in (IEnumerable)f["parts"]) {
                var part = new Part { name = (string)p["name"], bytes = Convert.ToInt64(p["bytes"]), raw = Convert.ToInt64(p["raw"]), sha256 = (string)p["sha256"] };
                file.parts.Add(part); download += part.bytes; pieces++;
            }
            files.Add(file); installed += file.bytes;
        }
        if (Packed("update.json") == null) return;
        var u = (Dictionary<string, object>)new JavaScriptSerializer().DeserializeObject(new StreamReader(Packed("update.json")).ReadToEnd());
        version = (string)u["version"];
        update = new Part { name = (string)u["name"], bytes = Convert.ToInt64(u["bytes"]), sha256 = (string)u["sha256"],
            from = "https://github.com/AiwanSpartan/sideways-game/releases/download/v" + version };
    }

    void LoadArt() {
        for (int i = 0; i < 5; i++) slides.Add(Image.FromStream(Packed("slide" + i + ".jpg")));
        logo = Image.FromStream(Packed("logo.png"));
        AddFont(heavy, "Black.ttf"); AddFont(light, "Medium.ttf");
    }

    static void AddFont(PrivateFontCollection into, string name) {
        var path = Path.Combine(Path.GetTempPath(), "sideways-" + name);
        try { using (var s = Packed(name)) using (var f = File.Create(path)) s.CopyTo(f); } catch (IOException) { }
        into.AddFontFile(path);
    }

    // ---------- drawing ----------
    Font F(bool big, float size) {
        var set = big ? heavy : light;
        var family = set.Families.Length > 0 ? set.Families[0] : FontFamily.GenericSansSerif;
        // Outside Windows (where this is only tried out) fonts have to be installed to be drawn.
        if (!Windows) try { family = new FontFamily(big ? "Archivo Expanded Black" : "Archivo"); } catch (ArgumentException) { }
        foreach (var style in new[] { big ? FontStyle.Italic : FontStyle.Regular, FontStyle.Regular, FontStyle.Bold, FontStyle.Italic })
            if (family.IsStyleAvailable(style)) return new Font(family, size, style, GraphicsUnit.Pixel);
        return new Font(FontFamily.GenericSansSerif, size, GraphicsUnit.Pixel);
    }

    void Write(Graphics g, string s, bool big, float size, Color colour, float x, float y, float width = 0, bool centre = false) {
        using (var font = F(big, size)) using (var brush = new SolidBrush(colour)) using (var format = (StringFormat)StringFormat.GenericTypographic.Clone()) {
            format.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
            if (centre) format.Alignment = StringAlignment.Center;
            if (width > 0) g.DrawString(s, font, brush, new RectangleF(x, y, width, H - y), format);
            else g.DrawString(s, font, brush, x, y, format);
        }
    }

    static GraphicsPath Slant(Rectangle r) {
        var lean = (int)(r.Height * 0.2f);
        var path = new GraphicsPath();
        path.AddPolygon(new[] { new Point(r.X + lean, r.Y), new Point(r.Right + lean, r.Y), new Point(r.Right - lean, r.Bottom), new Point(r.X - lean, r.Bottom) });
        return path;
    }

    void Button(Graphics g, string id, string label, int x, int y, int w, int h, bool solid) {
        var r = new Rectangle(x, y, w, h);
        buttons[id] = r;
        bool over = hover == id;
        if (over) r.Offset(0, -2);
        using (var path = Slant(r)) {
            if (solid) {
                if (over) using (var glow = new Pen(Color.FromArgb(90, Heat), 9)) g.DrawPath(glow, path);
                using (var b = new SolidBrush(over ? Color.FromArgb(255, 118, 66) : Heat)) g.FillPath(b, path);
            } else {
                using (var b = new SolidBrush(Color.FromArgb(over ? 90 : 40, Bone))) g.FillPath(b, path);
                using (var p = new Pen(Color.FromArgb(120, Bone), 1.5f)) g.DrawPath(p, path);
            }
        }
        float size = h > 48 ? 21 : 13;
        Write(g, label, true, size, solid ? Ink : Bone, r.X, r.Y + (h - size * 1.15f) / 2, w, true);
    }

    protected override void OnPaint(PaintEventArgs e) {
        var g = e.Graphics;
        g.ScaleTransform(scale, scale);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBilinear;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        buttons.Clear();

        // Game pictures drifting past, one every eight seconds.
        double t = (DateTime.UtcNow - started).TotalSeconds;
        int at = (int)(t / 8) % slides.Count;
        float into = (float)(t % 8);
        Slide(g, slides[at], 1f, into / 8f);
        if (into > 7f) Slide(g, slides[(at + 1) % slides.Count], into - 7f, 0);
        using (var side = new LinearGradientBrush(new Rectangle(-1, 0, 722, H), Color.FromArgb(240, Ink), Color.FromArgb(0, Ink), 0f)) g.FillRectangle(side, 0, 0, 720, H);
        using (var low = new LinearGradientBrush(new Rectangle(0, 279, W, 322), Color.FromArgb(0, Ink), Color.FromArgb(250, Ink), 90f)) g.FillRectangle(low, 0, 280, W, 320);
        using (var b = new SolidBrush(Heat)) g.FillRectangle(b, 0, 0, W, 4);

        g.DrawImage(logo, 48, 46, 390, 390 * logo.Height / logo.Width);
        Chrome(g);

        if (page == Page.Welcome) {
            Write(g, "GET SIDEWAYS.", true, 46, Bone, 48, 250);
            Write(g, "Race your mates. Hunt them down. Or just drive them home.", false, 17, Dim, 50, 312);
            Write(g, "Version " + version + "   \u00B7   " + Bytes(Total()) + (updating ? " update" : " download") + "   \u00B7   free", false, 14, Heat, 50, 342);
            Button(g, "install", updating ? "UPDATE" : Resuming() ? "CARRY ON" : "INSTALL", 62, 420, 250, 66, true);
            Check(g, 56, 510);
            Write(g, "You can stop any time. It carries on where it left off.", false, 13, Dim, 50, 556);
        } else if (page == Page.Working) Progress(g);
        else if (page == Page.Done) {
            Write(g, "YOU'RE IN.", true, 70, Bone, 46, 244);
            Write(g, "SIDEWAYS " + version + " is installed. Tell the group chat.", false, 18, Dim, 50, 334);
            Button(g, "play", "PLAY NOW", 62, 420, 250, 66, true);
            Button(g, "close", "CLOSE", 344, 431, 120, 44, false);
            Checkered(g, 0, H - 26, W, 13);
        } else if (page == Page.Error) {
            Write(g, "PIT STOP.", true, 56, Bone, 46, 244);
            Write(g, error, false, 17, Bone, 50, 326, 520);
            Write(g, "Nothing is lost. It carries on where it stopped.", false, 14, Dim, 50, 390);
            Button(g, "install", "TRY AGAIN", 62, 440, 230, 62, true);
            Button(g, "close", "CLOSE", 324, 449, 120, 44, false);
            // The old game stays whole until the very last step, so a failed update still leaves it playable.
            if (fromGame && File.Exists(Path.Combine(dir, "SIDEWAYS.exe"))) Button(g, "play", "PLAY ANYWAY", 466, 449, 170, 44, false);
        } else if (page == Page.Remove) {
            Write(g, "LEAVING THE RACE?", true, 40, Bone, 48, 254);
            Write(g, "This removes SIDEWAYS from this PC.", false, 17, Dim, 50, 318);
            Button(g, "remove", "REMOVE", 62, 420, 220, 62, true);
            Button(g, "close", "KEEP IT", 314, 429, 140, 44, false);
        } else {
            Write(g, "SEE YOU.", true, 56, Bone, 46, 254);
            Write(g, "SIDEWAYS has been removed.", false, 17, Dim, 50, 340);
            Button(g, "close", "CLOSE", 62, 430, 160, 52, true);
        }
    }

    void Slide(Graphics g, Image img, float alpha, float zoom) {
        float s = Math.Max((float)W / img.Width, (float)H / img.Height) * (1.02f + 0.07f * zoom);
        float w = img.Width * s, h = img.Height * s;
        var dest = new Rectangle((int)((W - w) * 0.75f), (int)((H - h) * 0.5f), (int)w, (int)h);
        using (var attr = new System.Drawing.Imaging.ImageAttributes()) {
            var m = new System.Drawing.Imaging.ColorMatrix(); m.Matrix33 = Math.Min(1f, alpha);
            attr.SetColorMatrix(m);
            g.DrawImage(img, dest, 0, 0, img.Width, img.Height, GraphicsUnit.Pixel, attr);
        }
    }

    void Chrome(Graphics g) {
        buttons["min"] = new Rectangle(W - 92, 12, 36, 30);
        buttons["x"] = new Rectangle(W - 50, 12, 36, 30);
        foreach (var id in new[] { "min", "x" }) {
            var r = buttons[id];
            using (var b = new SolidBrush(Color.FromArgb(hover == id ? 220 : 120, id == "x" && hover == id ? Heat : Ink))) g.FillRectangle(b, r);
            using (var p = new Pen(Bone, 1.6f)) {
                int cx = r.X + r.Width / 2, cy = r.Y + r.Height / 2;
                if (id == "x") { g.DrawLine(p, cx - 5, cy - 5, cx + 5, cy + 5); g.DrawLine(p, cx - 5, cy + 5, cx + 5, cy - 5); }
                else g.DrawLine(p, cx - 6, cy, cx + 6, cy);
            }
        }
    }

    void Check(Graphics g, int x, int y) {
        buttons["shortcut"] = new Rectangle(x - 4, y - 4, 300, 28);
        using (var path = Slant(new Rectangle(x, y, 18, 18))) {
            using (var b = new SolidBrush(shortcut ? Heat : Color.FromArgb(60, Bone))) g.FillPath(b, path);
            using (var p = new Pen(Color.FromArgb(150, Bone), 1.2f)) g.DrawPath(p, path);
        }
        if (shortcut) using (var p = new Pen(Ink, 2.6f)) g.DrawLines(p, new[] { new Point(x + 4, y + 9), new Point(x + 8, y + 13), new Point(x + 15, y + 5) });
        Write(g, "Put a shortcut on my desktop", false, 14, Bone, x + 32, y);
    }

    void Checkered(Graphics g, int x, int y, int w, int size) {
        using (var light_ = new SolidBrush(Color.FromArgb(220, Bone))) using (var dark = new SolidBrush(Color.FromArgb(220, Ink)))
            for (int row = 0; row < 2; row++)
                for (int i = 0; i * size < w; i++) g.FillRectangle((i + row) % 2 == 0 ? light_ : dark, x + i * size, y + row * size, size, size);
    }

    void Progress(Graphics g) {
        double f = shownFraction;
        var title = step == "wait" && !paused ? "WAITING FOR WI-FI." : step == "check" ? "CHECKING THE PARTS." : paused ? "PARKED." : step == "finish" ? "LAST CORNER." : "FILLING THE TANK.";
        Write(g, title, true, 34, Bone, 48, 262);
        Write(g, "Tip: " + Tips[(int)((DateTime.UtcNow - started).TotalSeconds / 7) % Tips.Length], false, 15, Dim, 50, 310);
        Write(g, ((int)(f * 100)).ToString(), true, 96, Bone, 46, 342);
        float pw; using (var font = F(true, 96)) pw = g.MeasureString(((int)(f * 100)).ToString(), font, 900, StringFormat.GenericTypographic).Width;
        Write(g, "%", true, 40, Heat, 54 + pw, 386);

        // The progress bar is a road, and the car drives along it to the flag.
        const int x = 48, y = 478, w = W - 96, h = 24;
        using (var b = new SolidBrush(Color.FromArgb(235, 36, 40, 46))) g.FillRectangle(b, x, y, w, h);
        using (var p = new Pen(Color.FromArgb(110, Bone), 2) { DashPattern = new float[] { 9, 8 } }) {
            p.DashOffset = paused ? 0 : -(float)((DateTime.UtcNow - started).TotalSeconds * 20 % 17);
            g.DrawLine(p, x, y + h / 2, x + w, y + h / 2);
        }
        int cx = x + (int)((w - 20) * f);
        if (cx > x + 2) using (var b = new LinearGradientBrush(new Rectangle(x - 1, y, cx - x + 2, h), Color.FromArgb(40, Heat), Heat, 0f)) g.FillRectangle(b, x, y, cx - x, h);
        Checkered(g, x + w - 14, y, 14, 12);
        Car(g, cx, y + 1);

        var line = Bytes(Interlocked.Read(ref done)) + " of " + Bytes(Total());
        if (step == "get" && !paused && speed > 1000) {
            double left = (Total() - Interlocked.Read(ref done)) / speed;
            line += "   \u00B7   " + Bytes((long)speed) + "/s   \u00B7   " + (left > 5400 ? (left / 3600).ToString("0.0") + " hours left" : left > 90 ? Math.Ceiling(left / 60) + " min left" : "under 2 min left");
        }
        if (piece > 0) line += "   \u00B7   piece " + piece + " of " + pieces;
        Write(g, line, false, 14, Bone, 50, 518);
        Button(g, "pause", paused ? "RESUME" : "PAUSE", W - 176, 540, 124, 38, paused);
        Write(g, "You can close this and finish later.", false, 13, Dim, 50, 556);
    }

    void Car(Graphics g, int x, int y) {
        using (var shadow = new SolidBrush(Color.FromArgb(110, 0, 0, 0))) g.FillEllipse(shadow, x - 26, y + 14, 58, 10);
        var body = new[] { new Point(x - 24, y + 14), new Point(x - 23, y + 4), new Point(x - 14, y + 2), new Point(x - 4, y - 7), new Point(x + 12, y - 7), new Point(x + 21, y + 2), new Point(x + 30, y + 6), new Point(x + 30, y + 14) };
        using (var b = new SolidBrush(Bone)) g.FillPolygon(b, body);
        using (var b = new SolidBrush(Ink)) {
            g.FillPolygon(b, new[] { new Point(x - 10, y + 2), new Point(x - 2, y - 4), new Point(x + 10, y - 4), new Point(x + 16, y + 2) });
            g.FillEllipse(b, x - 19, y + 8, 13, 13); g.FillEllipse(b, x + 11, y + 8, 13, 13);
        }
        using (var b = new SolidBrush(Heat)) { g.FillEllipse(b, x - 15, y + 12, 5, 5); g.FillEllipse(b, x + 15, y + 12, 5, 5); }
    }

    static string Bytes(long bytes) {
        if (bytes >= 1000000000L) return (bytes / 1e9).ToString("0.0") + " GB";
        if (bytes >= 1000000L) return (bytes / 1e6).ToString("0.0") + " MB";
        return (bytes / 1e3).ToString("0") + " KB";
    }

    void Measure() {
        var now = DateTime.UtcNow;
        double dt = (now - speedAt).TotalSeconds;
        long d = Interlocked.Read(ref done);
        if (dt >= 1) {
            double current = Math.Max(0, d - speedBytes) / dt;
            speed = speed == 0 ? current : speed * 0.75 + current * 0.25;
            speedBytes = d; speedAt = now;
        }
        double target = Total() > 0 ? Math.Min(1.0, (double)d / Total()) : 0;
        shownFraction += (target - shownFraction) * 0.2;
    }

    // ---------- mouse ----------
    string Under(Point p) {
        var at = new Point((int)(p.X / scale), (int)(p.Y / scale));
        foreach (var b in buttons) if (b.Value.Contains(at)) return b.Key;
        return "";
    }
    protected override void OnMouseMove(MouseEventArgs e) {
        if (e.Button == MouseButtons.Left && hover == "" && !grab.IsEmpty) { Location = new Point(Left + e.X - grab.X, Top + e.Y - grab.Y); return; }
        hover = Under(e.Location);
        Cursor = hover == "" ? Cursors.Default : Cursors.Hand;
    }
    protected override void OnMouseDown(MouseEventArgs e) { grab = e.Location; hover = Under(e.Location); }
    protected override void OnMouseUp(MouseEventArgs e) {
        grab = Point.Empty;
        switch (Under(e.Location)) {
            case "x": case "close": Close(); break;
            case "min": WindowState = FormWindowState.Minimized; break;
            case "shortcut": shortcut = !shortcut; break;
            case "install": Begin(); break;
            case "pause": paused = !paused; speed = 0; break;
            case "play": Play(); break;
            case "remove": Remove(); break;
        }
    }
    protected override void OnKeyDown(KeyEventArgs e) {
        if (e.KeyCode == Keys.Escape) Close();
        if (e.KeyCode == Keys.Enter && (page == Page.Welcome || page == Page.Error)) Begin();
    }
    protected override void OnFormClosing(FormClosingEventArgs e) {
        if (page == Page.Working && MessageBox.Show(this, "Stop for now? Run this file again and it carries on.", "SIDEWAYS", MessageBoxButtons.YesNo) != DialogResult.Yes) e.Cancel = true;
        else stopping = true;
    }

    // ---------- the work ----------
    long Total() { return update == null ? download : updating ? update.bytes : download + update.bytes; }

    bool Resuming() { return Directory.Exists(Path.Combine(dir, "download")); }

    const string RunningText = "SIDEWAYS is running. Close the game first.";
    static bool Running() { return Process.GetProcessesByName("SIDEWAYS").Length > 0; }

    void Play() {
        try { Process.Start(new ProcessStartInfo(Path.Combine(dir, "SIDEWAYS.exe")) { WorkingDirectory = dir }); } catch { }
        Close();
    }

    void Begin() {
        if (!fromGame && Running()) { error = RunningText; page = Page.Error; return; }
        page = Page.Working; paused = false; step = "check"; Interlocked.Exchange(ref done, 0); speed = 0; speedBytes = 0; shownFraction = 0;
        worker = new Thread(Work) { IsBackground = true };
        worker.Start();
    }

    static string Hash(string path) {
        using (var sha = SHA256.Create()) using (var f = File.OpenRead(path)) return BitConverter.ToString(sha.ComputeHash(f)).Replace("-", "");
    }
    static bool Same(string path, long bytes, string sha) {
        return File.Exists(path) && new FileInfo(path).Length == bytes && string.Equals(Hash(path), sha, StringComparison.OrdinalIgnoreCase);
    }

    void Work() {
        try {
            if (fromGame) {
                try { if (waitFor > 0) Process.GetProcessById(waitFor).WaitForExit(60000); } catch (ArgumentException) { } // already gone
                if (Running()) throw new Exception(RunningText);
            }
            var temp = Path.Combine(dir, "download");
            Directory.CreateDirectory(temp);
            // A small update changes the game that is there. Without one to change, fetch the full game first.
            string patch = null;
            bool done = false;
            if (update != null) {
                patch = Download(update, temp);
                step = "check";
                done = Patch.Apply(patch, dir, null);
            }
            if (!done) {
                updating = false;
                FetchGame(temp);
                if (patch != null && !Patch.Apply(patch, dir, null)) throw new Exception("The update doesn't fit this download. Get the newest SIDEWAYS-Setup.exe.");
            }
            step = "finish"; piece = 0;
            Directory.Delete(temp, true);
            Register();
            BeginInvoke((Action)delegate { page = Page.Done; if (fromGame) { Invalidate(); Play(); } });
        } catch (ThreadAbortException) {
        } catch (Exception e) {
            if (stopping) return;
            error = e.Message;
            BeginInvoke((Action)delegate { page = Page.Error; });
        }
    }

    void FetchGame(string temp) {
        var todo = new List<GameFile>();
        long need = 1300000000L;
        foreach (var file in files) {
            if (Same(Path.Combine(dir, file.path), file.bytes, file.sha256)) { foreach (var p in file.parts) Interlocked.Add(ref done, p.bytes); }
            else { todo.Add(file); need += file.bytes; }
        }
        if (todo.Count > 0) {
            long free = -1;
            try { free = new DriveInfo(Path.GetPathRoot(Path.GetFullPath(dir))).AvailableFreeSpace; } catch { }
            if (free >= 0 && free < Math.Min(need, installed + 1300000000L)) throw new Exception("Not enough space: " + Bytes(need) + " needed, " + Bytes(free) + " free.");
        }
        foreach (var file in todo) Fetch(file, temp);
    }

    void Fetch(GameFile file, string temp) {
        var target = Path.Combine(dir, file.path);
        string fresh = target + ".new", mark = target + ".done"; // the mark counts the pieces already inside .new
        Directory.CreateDirectory(Path.GetDirectoryName(target));
        int have = 0;
        if (File.Exists(fresh) && File.Exists(mark)) {
            var saved = File.ReadAllText(mark).Split(' ');
            if (saved.Length > 1 && saved[1].Trim() == file.sha256) have = int.Parse(saved[0]);
        }
        long length = 0;
        for (int i = 0; i < have; i++) { length += file.parts[i].raw; Interlocked.Add(ref done, file.parts[i].bytes); }
        speedBytes = Interlocked.Read(ref done);
        using (var output = new FileStream(fresh, FileMode.OpenOrCreate, FileAccess.Write)) {
            if (output.Length < length) { have = 0; length = 0; Interlocked.Exchange(ref done, 0); }
            output.SetLength(length); // drop a half-written piece
            output.Seek(0, SeekOrigin.End);
            for (int i = have; i < file.parts.Count; i++) {
                var part = file.parts[i];
                piece = PartNumber(part);
                var path = Download(part, temp);
                using (var input = File.OpenRead(path)) using (var gz = new GZipStream(input, CompressionMode.Decompress)) gz.CopyTo(output, 1 << 22);
                output.Flush(true);
                File.WriteAllText(mark, (i + 1) + " " + file.sha256);
                File.Delete(path);
            }
        }
        step = "check";
        if (!Same(fresh, file.bytes, file.sha256)) { File.Delete(fresh); File.Delete(mark); throw new Exception(file.path + " did not arrive in one piece. Press Try again."); }
        if (File.Exists(target)) File.Delete(target);
        File.Move(fresh, target);
        File.Delete(mark);
    }

    int PartNumber(Part wanted) {
        int n = 0;
        foreach (var f in files) foreach (var p in f.parts) { n++; if (p == wanted) return n; }
        return n;
    }

    // One piece, carrying on from whatever is already on disk, with patience for bad Wi-Fi.
    string Download(Part part, string temp) {
        var path = Path.Combine(temp, part.name);
        long before = Interlocked.Read(ref done);
        for (int attempt = 1; ; attempt++) {
            long have = File.Exists(path) ? new FileInfo(path).Length : 0;
            if (have >= part.bytes) {
                if (Same(path, part.bytes, part.sha256)) { Interlocked.Exchange(ref done, before + part.bytes); return path; }
                File.Delete(path); have = 0;
            }
            Interlocked.Exchange(ref done, before + have);
            try {
                while (paused && !stopping) Thread.Sleep(200);
                step = "get";
                // /base= can also be a folder of pieces, to try a build on the PC that made it.
                var folder = part.from ?? baseUrl;
                if (Directory.Exists(folder)) { File.Copy(Path.Combine(folder, part.name), path, true); continue; }
                var request = (HttpWebRequest)WebRequest.Create((part.from ?? baseUrl) + "/" + part.name);
                request.UserAgent = "SIDEWAYS-Setup/" + version;
                request.Timeout = 30000; request.ReadWriteTimeout = 30000;
                if (have > 0) request.AddRange(have);
                using (var response = (HttpWebResponse)request.GetResponse()) {
                    bool carried = response.StatusCode == HttpStatusCode.PartialContent;
                    if (!carried) Interlocked.Exchange(ref done, before);
                    using (var from = response.GetResponseStream()) using (var to = new FileStream(path, carried ? FileMode.Append : FileMode.Create)) {
                        var buffer = new byte[1 << 16];
                        int read;
                        while ((read = from.Read(buffer, 0, buffer.Length)) > 0) {
                            if (stopping) throw new ThreadStateException();
                            to.Write(buffer, 0, read);
                            Interlocked.Add(ref done, read);
                            if (paused) break; // drop the connection; it carries on from here
                        }
                    }
                }
                if (paused) attempt = 0;
                else if (attempt > 3) Thread.Sleep(2000);
            } catch (ThreadStateException) { throw; }
            catch (Exception) {
                if (stopping) throw;
                if (attempt >= 20) throw new Exception("Could not download. Check your internet and press Try again.");
                step = "wait";
                Thread.Sleep(Math.Min(15000, attempt * 2000));
            }
            if (attempt > 40) throw new Exception("The download keeps arriving broken. Press Try again later.");
        }
    }

    // ---------- shortcuts, the Windows list of apps, and removing ----------
    static bool Windows { get { return Environment.OSVersion.Platform == PlatformID.Win32NT; } }
    const string Key = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SIDEWAYS";
    static string Link(Environment.SpecialFolder folder) { return Path.Combine(Environment.GetFolderPath(folder), "SIDEWAYS.lnk"); }

    void Shortcut(string at) {
        var type = Type.GetTypeFromProgID("WScript.Shell");
        var shell = Activator.CreateInstance(type);
        var link = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { at });
        link.GetType().InvokeMember("TargetPath", BindingFlags.SetProperty, null, link, new object[] { Path.Combine(dir, "SIDEWAYS.exe") });
        link.GetType().InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, link, new object[] { dir });
        link.GetType().InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
    }

    void Register() {
        File.WriteAllLines(Path.Combine(dir, "installed.txt"), files.ConvertAll(f => f.path).ToArray());
        var self = Path.Combine(dir, "Uninstall.exe");
        if (!string.Equals(Path.GetFullPath(Application.ExecutablePath), Path.GetFullPath(self), StringComparison.OrdinalIgnoreCase)) File.Copy(Application.ExecutablePath, self, true);
        if (!Windows) return;
        Shortcut(Link(Environment.SpecialFolder.Programs));
        if (shortcut) Shortcut(Link(Environment.SpecialFolder.DesktopDirectory));
        using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(Key)) {
            k.SetValue("DisplayName", "SIDEWAYS"); k.SetValue("DisplayVersion", version);
            k.SetValue("DisplayIcon", Path.Combine(dir, "SIDEWAYS.exe"));
            k.SetValue("UninstallString", "\"" + self + "\" /uninstall");
            k.SetValue("EstimatedSize", (int)(installed / 1024), Microsoft.Win32.RegistryValueKind.DWord);
            k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1);
        }
    }

    void Remove() {
        try {
            var list = Path.Combine(dir, "installed.txt");
            if (!File.Exists(list)) throw new Exception("This doesn't look like a SIDEWAYS folder.");
            foreach (var name in File.ReadAllLines(list)) File.Delete(Path.Combine(dir, name));
            File.Delete(list);
            if (Windows) {
                File.Delete(Link(Environment.SpecialFolder.Programs)); File.Delete(Link(Environment.SpecialFolder.DesktopDirectory));
                Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(Key, false);
                // This program can't delete itself while running, so a hidden command does it a moment later.
                Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & del \"" + Application.ExecutablePath + "\" & rmdir \"" + dir + "\"") { CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
            }
            page = Page.Removed;
        } catch (Exception e) { error = e.Message; page = Page.Error; }
    }
}
