"""Compile/link actual GLSL ES sources without starting a server. Requires glslangValidator."""
import pathlib
import re
import subprocess
import tempfile

source = pathlib.Path("src/renderer/models/sprites.ts").read_text()
with tempfile.TemporaryDirectory(prefix="ld-aircraft-shader-") as folder:
    files = []
    for name, ext in [("VS", "vert"), ("FS", "frag")]:
        text = re.search(r"const " + name + r" = `(.+?)`;", source, re.S)[1]
        if name == "VS":
            text = "precision highp float;\n" + text
        file = pathlib.Path(folder) / ("aircraft." + ext)
        file.write_text(text)
        files.append(str(file))
    subprocess.run(["glslangValidator", "-l", *files], check=True)
