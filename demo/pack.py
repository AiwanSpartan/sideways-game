"""Packs the game's Sunset Canyon, three cars, textures and sounds for the browser demo.
Usage: python3 -I pack.py <game folder> (after demo/export.gd has written <game>/web/*.bin and *.json)."""
import collections, gzip, hashlib, json, os, subprocess, sys
import numpy as np
from PIL import Image

G = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "game")
SIZE = {"pos": (12, "nv"), "nrm": (3, "nv"), "uv": (8, "nv"), "uv2": (8, "nv"), "col": (4, "nv"), "idx": (4, "ni"), "inst": (64, "count")}
IDENTITY = np.eye(4, dtype="<f4").tobytes()

def pack(name):
    d = json.load(open(f"{G}/web/{name}.json"))
    raw = open(f"{G}/web/{name}.bin", "rb").read()
    merged = collections.OrderedDict()
    for m in d["meshes"]:
        parts = {k: raw[o:o + SIZE[k][0] * m[SIZE[k][1]]] for k, o in m["at"].items()}
        inst = parts.pop("inst", None)
        key = (m["mat"], "" if name == "track" else m["name"], hashlib.md5(b"".join(parts.values())).hexdigest())
        if key not in merged:
            merged[key] = [m, parts, []]
        merged[key][2].append(inst or IDENTITY)
    out, meshes = bytearray(), []
    for m, parts, inst in merged.values():
        rec = {"name": m["name"], "mat": m["mat"], "nv": m["nv"], "at": {}}
        inst = b"".join(inst)
        if name == "track" and inst != IDENTITY:
            parts["inst"], rec["count"] = inst, len(inst) // 64
        for k, b in parts.items():
            if k in ("pos", "uv", "uv2", "inst"):   # drop float noise so it compresses
                b = (np.frombuffer(b, "<u4") & 0xFFFFFC00).astype("<u4").tobytes()
            if k == "idx":
                a = np.frombuffer(b, "<u4")
                rec["ni"] = len(a)
                if m["nv"] < 65536:
                    b, rec["short"] = a.astype("<u2").tobytes(), 1
            out += b"\0" * (-len(out) % 4)
            rec["at"][k] = len(out)
            out += b
        meshes.append(rec)
    d["meshes"] = meshes
    open(f"{OUT}/{name}.bin", "wb").write(gzip.compress(bytes(out), 9, mtime=0))
    json.dump(d, open(f"{OUT}/{name}.json", "w"), separators=(",", ":"))

for n in ("track", "comet", "viper", "bolt"):
    pack(n)

def picture(src, dst, size, **kw):
    im = Image.open(src)
    im.resize((size, size), Image.LANCZOS).save(f"{OUT}/{dst}", **kw)

mats = json.load(open(f"{G}/web/track.json"))["mats"]
names = set()
for m in mats:
    for k in ("flat_color_tex", "rock_color_tex", "rock_normal_tex", "tar_color_tex", "tar_normal_tex", "cover_color_tex", "detail_color_tex", "body_color_tex", "card"):
        if k in m:
            names.add(m[k])
dirs = [f"{G}/look/textures", f"{G}/tracks/real/textures", f"{G}/look"]
for n in names:
    src = next(os.path.join(d, n) for d in dirs if os.path.exists(os.path.join(d, n)))
    big = n.startswith(("cliff", "asphalt", "red_dirt"))
    if n.endswith(".png"):
        picture(src, n[:-4] + ".webp", 512, quality=82)
    else:
        picture(src, n[:-4] + ".webp", 768 if big else 256, quality=78)

# Sky: the game's own photo, tone-mapped down to an ordinary picture.
hdr = f"{G}/look/textures/sky_desert_sunset.hdr"
w, h = 2048, 1024
px = subprocess.run(["ffmpeg", "-v", "error", "-i", hdr, "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "gbrpf32le", "-"], capture_output=True, check=True).stdout
a = np.frombuffer(px, "<f4").reshape(3, h, w)[[2, 0, 1]].transpose(1, 2, 0).clip(0)
a = a * (0.32 / max(1e-3, np.median(a[: h // 2])))
a = (a * (2.51 * a + 0.03) / (a * (2.43 * a + 0.59) + 0.14)).clip(0, 1) ** (1 / 2.2)
Image.fromarray((a * 255).astype("uint8")).save(f"{OUT}/sky.webp", quality=82)

def sound(src, dst, rate="56k"):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{G}/audio/{src}", "-ac", "1", "-b:a", rate, f"{OUT}/{dst}"], check=True)

for car in ("comet", "viper", "bolt"):
    for i in (1, 3, 5):
        sound(f"sfx/engine/{car}/on_{i}.wav", f"{car}_{i}.mp3")
for n in ("skid_loop", "boost"):
    src = next(os.path.relpath(os.path.join(r, n + ".wav"), f"{G}/audio") for r, _, f in os.walk(f"{G}/audio/sfx") if n + ".wav" in f)
    sound(src, n + ".mp3")
sound("music/race_canyon.ogg", "music.mp3", "64k")
