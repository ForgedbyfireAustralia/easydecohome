"""Helper for _ourimages.js: write our photo over an old image file, cropped and resized
to the old file's exact dimensions and format. Input: a JSON file listing jobs
[{"src": our photo, "dst": file to overwrite, "ref": original kept in _originals/}]."""
import json, sys
from PIL import Image, ImageOps

jobs = json.load(open(sys.argv[1], encoding="utf-8"))
for j in jobs:
    ref = Image.open(j["ref"])
    w, h = ref.size
    fmt = (ref.format or "JPEG").upper()
    im = ImageOps.fit(Image.open(j["src"]).convert("RGB"), (w, h), Image.LANCZOS, centering=(0.5, 0.5))
    if fmt == "PNG":
        im.save(j["dst"], "PNG", optimize=True)
    elif fmt == "WEBP":
        im.save(j["dst"], "WEBP", quality=85)
    else:
        im.save(j["dst"], "JPEG", quality=86, optimize=True, progressive=True)
print(f"wrote {len(jobs)} image files")
