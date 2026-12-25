# SPDX-License-Identifier: GPL-3.0-only
"""Build a standalone page or a Windows x64 distribution. Python 3.11+."""
import base64
import html
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DIST = ROOT / "dist"
TEMP = ROOT / "temp"
SDK = ROOT / "sdk/webview2.zip"
DIGEST = "ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74"
URL = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg"
MODULES = "state settings templates projects flow protection export xml validation review start".split()


def source_archive():
    # Explicit allowlist: exclude SDKs, local state and user files.
    names = ['README.md', 'README_CN.md', 'LICENSE.md', 'THIRD_PARTY.md', 'tests/requirements.txt', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'docs/validation.md', '.github/workflows/check.yml', '.github/ISSUE_TEMPLATE/bug.md', '.gitattributes', 'build.py', '.gitignore', 'tests/browser.py', 'examples/rest.json', 'src/app.ico', 'src/Desktop.cs', 'src/ElectroStep.svg', 'src/index.html', 'src/style.css', 'src/使用说明.txt']
    names.extend("src/js/" + name + ".js" for name in MODULES)
    target = DIST / "ElectroStep-Project.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as bundle:
        for name in sorted(names):
            bundle.write(ROOT / name, "ElectroStep/" + name)
    return base64.b64encode(target.read_bytes()).decode("ascii")


def web():
    DIST.mkdir(exist_ok=True)
    page = (SRC / "index.html").read_text("utf8")
    page = page.replace("GPL_FULL_TEXT", html.escape((ROOT / "LICENSE.md").read_text("utf8")))
    page = page.replace("SOURCE_ARCHIVE", source_archive())
    scripts = "\n;\n".join((SRC / "js" / (name + ".js")).read_text("utf8") for name in MODULES)
    for marker, content in [("/* STYLES */", (SRC / "style.css").read_text("utf8")),
                            ("/* SCRIPTS */", scripts)]:
        if page.count(marker) != 1:
            raise ValueError("Missing build marker " + marker)
        page = page.replace(marker, content)
    (DIST / "ElectroStep.html").write_text(page, "utf8")
    print("Built dist/ElectroStep.html")


def sdk():
    data = SDK.read_bytes() if SDK.exists() else urllib.request.urlopen(URL, timeout=60).read()
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError("Unexpected SDK checksum")
    if not SDK.exists():
        SDK.parent.mkdir(exist_ok=True)
        SDK.write_bytes(data)


def desktop():
    sdk()
    TEMP.mkdir(exist_ok=True)
    for key in ("TEMP", "TMP", "TMPDIR"):
        os.environ[key] = str(TEMP)
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    with tempfile.TemporaryDirectory(dir=TEMP, ignore_cleanup_errors=True) as folder:
        d = Path(folder)
        with zipfile.ZipFile(SDK) as z:
            for item in ["LICENSE.txt", "NOTICE.txt", "runtimes/win-x64/native/WebView2Loader.dll",
                         "lib/net462/Microsoft.Web.WebView2.Core.dll",
                         "lib/net462/Microsoft.Web.WebView2.WinForms.dll"]:
                (d / Path(item).name).write_bytes(z.read(item))
        shutil.copyfile(SRC / "使用说明.txt", d / "使用说明.txt")
        shutil.copyfile(ROOT / "LICENSE.md", d / "COPYING.txt")
        shutil.copyfile(DIST / "ElectroStep-Project.zip", d / "ElectroStep-Project.zip")
        exe = d / "ElectroStep.exe"
        args = [str(compiler), "/nologo", "/target:winexe", "/optimize+", "/platform:x64",
                "/codepage:65001", "/win32icon:" + str(SRC / "app.ico"),
                "/resource:" + str(DIST / "ElectroStep.html") + ",Editor", "/out:" + str(exe),
                *["/r:" + str(f) for f in d.glob("Microsoft.*.dll")], str(SRC / "Desktop.cs")]
        subprocess.run(args[:1] + ["/define:SELFTEST"] + args[1:], check=True)
        files = sorted(p.name for p in d.iterdir() if p.is_file())
        subprocess.run([exe, "--self-test"], cwd=d, creationflags=subprocess.CREATE_NO_WINDOW,
                       check=True, timeout=60)
        report = (d / "result.txt").read_text("utf8")
        if report != "7" or ET.fromstring((d / "sample.xml").read_text("ascii")).find(".//Step_Info") is None:
            raise RuntimeError("Desktop check failed: " + report)
        subprocess.run(args, check=True)
        target = DIST / "Windows"
        target.mkdir(exist_ok=True)
        with zipfile.ZipFile(DIST / "ElectroStep-Windows-x64.zip", "w", zipfile.ZIP_DEFLATED) as z:
            for name in files:
                shutil.copyfile(d / name, target / name)
                z.write(d / name, "ElectroStep/" + name)
        print("Desktop: seven presets and XML download passed")


if __name__ == "__main__":
    web()
    if "--web" not in sys.argv:
        desktop()
