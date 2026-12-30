// MakePatch.exe <installed game folder> <new build folder> <update file> [earlier update files...]   (see make-update.ps1)
using System;
using System.Linq;
static class MakePatch {
    static int Main(string[] args) {
        if (args.Length < 3) { Console.Error.WriteLine("usage: MakePatch <installed folder> <new build folder> <update file> [earlier update files...]"); return 1; }
        Console.WriteLine(Patch.Make(args[0], args[1], args[2], args.Skip(3).ToArray()));
        return 0;
    }
}
