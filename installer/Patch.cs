// Small updates: changes an installed game in place instead of downloading it all again (C# 5 only).
//
// Godot keeps the whole game in SIDEWAYS.pck: the files' contents, then a list saying where each one is,
// and a header pointing at that list. An update adds only the changed contents and a new list to the end,
// and as the very last step points the header at the new list. Until that one write the old game is intact,
// so an update can stop at any moment and simply be run again.
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;

class Entry { public byte[] path; public long offset; public long size; public byte[] md5; public uint flags; }

class Pck {
    public const string Name = "SIDEWAYS.pck";
    const int PointerAt = 32;      // where the header keeps the position of the list
    public long fileBase, list, end;
    public List<Entry> entries = new List<Entry>();

    public static Pck Read(Stream file) {
        var r = new BinaryReader(file);
        file.Position = 0;
        if (r.ReadUInt32() != 0x43504447) throw new InvalidDataException("Not a game file.");
        uint format = r.ReadUInt32();
        r.ReadBytes(12); // engine version
        uint flags = r.ReadUInt32();
        if ((format != 3 && format != 4) || (flags & 1) != 0) throw new InvalidDataException("Unknown game file format.");
        var pck = new Pck { fileBase = r.ReadInt64(), list = r.ReadInt64() };
        file.Position = pck.list;
        int count = r.ReadInt32();
        for (int i = 0; i < count; i++) pck.entries.Add(new Entry { path = r.ReadBytes(r.ReadInt32()), offset = r.ReadInt64(), size = r.ReadInt64(), md5 = r.ReadBytes(16), flags = r.ReadUInt32() });
        pck.end = file.Position;
        return pck;
    }

    public static string Key(byte[] md5, long size) { return Convert.ToBase64String(md5) + size; }

    // One number for "which version is this": every file's name and contents, wherever it sits.
    public static string Digest(List<Entry> entries) {
        var lines = entries.ConvertAll(e => Encoding.UTF8.GetString(e.path).TrimEnd('\0') + "|" + e.size + "|" + Convert.ToBase64String(e.md5) + "|" + e.flags);
        lines.Sort(StringComparer.Ordinal);
        using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(string.Join("\n", lines.ToArray())))).Replace("-", "");
    }

    public void WriteList(FileStream file, List<Entry> next) {
        var w = new BinaryWriter(file);
        long at = file.Position;
        w.Write(next.Count);
        foreach (var e in next) { w.Write(e.path.Length); w.Write(e.path); w.Write(e.offset); w.Write(e.size); w.Write(e.md5); w.Write(e.flags); }
        file.Flush(true);
        // Everything new is on the disk. This single small write is the switch from old to new.
        file.Position = PointerAt;
        w.Write(at);
        file.Flush(true);
    }
}

// A file beside the game file (the program and its libraries). data is only filled in if it changed.
class Extra { public string name; public long size; public string sha256; public bool changed; }

static class Patch {
    const string Magic = "SIDEWAYS-UPDATE-1";

    static string Sha(string path) {
        using (var sha = SHA256.Create()) using (var f = File.OpenRead(path)) return BitConverter.ToString(sha.ComputeHash(f)).Replace("-", "");
    }
    static bool Matches(string path, Extra x) { return File.Exists(path) && new FileInfo(path).Length == x.size && Sha(path) == x.sha256; }

    static void Copy(Stream from, Stream to, long count, HashAlgorithm hash) {
        var buffer = new byte[1 << 20];
        while (count > 0) {
            int read = from.Read(buffer, 0, (int)Math.Min(buffer.Length, count));
            if (read == 0) throw new InvalidDataException("The update file is cut short.");
            if (to != null) to.Write(buffer, 0, read);
            if (hash != null) hash.TransformBlock(buffer, 0, read, null, 0);
            count -= read;
        }
    }

    // Changes the game in `dir`. Returns false, having touched nothing, if what is installed there
    // is not something this update can start from (then the full game has to be fetched first).
    // `stop` is only for tests: it is called between the steps.
    public static bool Apply(string patch, string dir, Action<string> stop) {
        using (var packed = File.OpenRead(patch)) using (var gz = new GZipStream(packed, CompressionMode.Decompress)) using (var r = new BinaryReader(gz)) {
            if (r.ReadString() != Magic) throw new InvalidDataException("Not an update file.");
            var target = r.ReadString();
            var next = new List<Entry>();
            for (int i = r.ReadInt32(); i > 0; i--) next.Add(new Entry { path = r.ReadBytes(r.ReadInt32()), size = r.ReadInt64(), md5 = r.ReadBytes(16), flags = r.ReadUInt32() });
            var blobs = new List<Entry>();
            for (int i = r.ReadInt32(); i > 0; i--) blobs.Add(new Entry { size = r.ReadInt64(), md5 = r.ReadBytes(16) });
            var extras = new List<Extra>();
            for (int i = r.ReadInt32(); i > 0; i--) extras.Add(new Extra { name = r.ReadString(), size = r.ReadInt64(), sha256 = r.ReadString(), changed = r.ReadBoolean() });

            var game = Path.Combine(dir, Pck.Name);
            if (!File.Exists(game)) return false;
            var todo = extras.FindAll(x => !Matches(Path.Combine(dir, x.name), x));
            if (todo.Exists(x => !x.changed)) return false;

            using (var file = new FileStream(game, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) {
                Pck now;
                try { now = Pck.Read(file); } catch (Exception e) { if (e is InvalidDataException || e is EndOfStreamException || e is ArgumentException) return false; throw; }
                bool switched = Pck.Digest(now.entries) == target;
                if (switched && todo.Count == 0) return true; // already up to date

                var have = new Dictionary<string, long>();
                foreach (var e in now.entries) have[Pck.Key(e.md5, e.size)] = e.offset;
                var coming = new HashSet<string>();
                foreach (var b in blobs) coming.Add(Pck.Key(b.md5, b.size));
                if (!switched && next.Exists(e => !have.ContainsKey(Pck.Key(e.md5, e.size)) && !coming.Contains(Pck.Key(e.md5, e.size)))) return false;

                // New contents go after the current list, over anything an interrupted try left there.
                if (!switched) { file.SetLength(now.end); file.Position = now.end; }
                var added = new List<Entry>();
                foreach (var b in blobs) {
                    if (switched || have.ContainsKey(Pck.Key(b.md5, b.size))) { Copy(gz, null, b.size, null); continue; }
                    while (file.Position % 32 != 0) file.WriteByte(0);
                    b.offset = file.Position - now.fileBase;
                    Copy(gz, file, b.size, null);
                    have[Pck.Key(b.md5, b.size)] = b.offset;
                    added.Add(b);
                }
                foreach (var x in extras) {
                    if (!x.changed) continue;
                    var fresh = Path.Combine(dir, x.name) + ".new";
                    bool wanted = todo.Contains(x);
                    if (wanted) Directory.CreateDirectory(Path.GetDirectoryName(fresh));
                    using (var to = wanted ? File.Create(fresh) : null) { Copy(gz, to, x.size, null); if (to != null) to.Flush(true); }
                    if (wanted && Sha(fresh) != x.sha256) throw new InvalidDataException("The update arrived damaged.");
                }
                if (!switched) {
                    // Read the new contents back before trusting them.
                    file.Flush(true);
                    foreach (var b in added) {
                        file.Position = now.fileBase + b.offset;
                        using (var md5 = MD5.Create()) {
                            Copy(file, null, b.size, md5);
                            md5.TransformFinalBlock(new byte[0], 0, 0);
                            if (Convert.ToBase64String(md5.Hash) != Convert.ToBase64String(b.md5)) throw new InvalidDataException("The update arrived damaged.");
                        }
                    }
                    foreach (var e in next) e.offset = have[Pck.Key(e.md5, e.size)];
                    file.Position = file.Length;
                    if (stop != null) stop("before-switch");
                    now.WriteList(file, next);
                }
            }
            if (stop != null) stop("after-switch");
            foreach (var x in todo) {
                var path = Path.Combine(dir, x.name);
                if (File.Exists(path)) File.Delete(path);
                File.Move(path + ".new", path);
            }
            return true;
        }
    }

    // A game that took an earlier update only still lists what that update listed. So anything of 1.3.0's
    // that it dropped has to be sent again, and so does every program file it changed.
    static void Earlier(string patch, HashSet<string> held, HashSet<string> names) {
        using (var packed = File.OpenRead(patch)) using (var gz = new GZipStream(packed, CompressionMode.Decompress)) using (var r = new BinaryReader(gz)) {
            if (r.ReadString() != Magic) throw new InvalidDataException("Not an update file: " + patch);
            r.ReadString();
            var listed = new HashSet<string>();
            for (int i = r.ReadInt32(); i > 0; i--) {
                r.ReadBytes(r.ReadInt32());
                long size = r.ReadInt64(); listed.Add(Pck.Key(r.ReadBytes(16), size)); r.ReadUInt32();
            }
            held.IntersectWith(listed);
            for (int i = r.ReadInt32(); i > 0; i--) { r.ReadInt64(); r.ReadBytes(16); }
            for (int i = r.ReadInt32(); i > 0; i--) { var name = r.ReadString(); r.ReadInt64(); r.ReadString(); if (r.ReadBoolean()) names.Add(name); }
        }
    }

    // Writes the update that turns the game folder `from` into the freshly built folder `to`.
    // `earlier` are the update files published before this one.
    public static string Make(string from, string to, string output, params string[] earlier) {
        var touchedNames = new HashSet<string>();
        Pck old, built;
        using (var f = File.OpenRead(Path.Combine(from, Pck.Name))) old = Pck.Read(f);
        using (var source = File.OpenRead(Path.Combine(to, Pck.Name))) {
            built = Pck.Read(source);
            var have = new HashSet<string>();
            foreach (var e in old.entries) have.Add(Pck.Key(e.md5, e.size));
            foreach (var patch in earlier) Earlier(patch, have, touchedNames);
            var blobs = new List<Entry>();
            foreach (var e in built.entries) if (have.Add(Pck.Key(e.md5, e.size))) blobs.Add(e);

            var extras = new List<Extra>();
            var root = Path.GetFullPath(to).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            foreach (var path in Directory.GetFiles(root, "*", SearchOption.AllDirectories)) {
                var name = path.Substring(root.Length);
                if (name == Pck.Name) continue;
                var x = new Extra { name = name, size = new FileInfo(path).Length, sha256 = Sha(path) };
                x.changed = touchedNames.Contains(name) || !Matches(Path.Combine(from, name), x);
                extras.Add(x);
            }

            using (var packed = File.Create(output)) using (var gz = new GZipStream(packed, CompressionMode.Compress)) using (var w = new BinaryWriter(gz)) {
                w.Write(Magic);
                w.Write(Pck.Digest(built.entries));
                w.Write(built.entries.Count);
                foreach (var e in built.entries) { w.Write(e.path.Length); w.Write(e.path); w.Write(e.size); w.Write(e.md5); w.Write(e.flags); }
                w.Write(blobs.Count);
                foreach (var b in blobs) { w.Write(b.size); w.Write(b.md5); }
                w.Write(extras.Count);
                foreach (var x in extras) { w.Write(x.name); w.Write(x.size); w.Write(x.sha256); w.Write(x.changed); }
                w.Flush();
                foreach (var b in blobs) { source.Position = built.fileBase + b.offset; Copy(source, gz, b.size, null); }
                foreach (var x in extras) if (x.changed) using (var f = File.OpenRead(Path.Combine(to, x.name))) Copy(f, gz, x.size, null);
            }
            return blobs.Count + " changed files in the game, " + extras.FindAll(x => x.changed).Count + " beside it";
        }
    }
}
