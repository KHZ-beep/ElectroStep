# ElectroStep

[中文说明](README_CN.md) · [Validation notes](docs/validation.md) · [Contributing](CONTRIBUTING.md)

An offline battery protocol editor with a Chinese interface. Build a flow, move loop endpoints, calculate absolute currents and review what the exported file actually contains. Windows x64 and standalone HTML share the same editor. Neither controls a tester.

**1.1.0-beta · hardware compatibility unverified.** The XML writer supports a subset of v17. Preview and read-back are software checks, not a device safety guarantee.

## Try it

Extract the Windows archive into a writable folder. Keep the DLLs beside ElectroStep.exe. Windows requires .NET Framework 4.8 and WebView2 Runtime. Alternatively open the built HTML in Chrome or Edge. Import [rest.json](examples/rest.json) to inspect a synthetic 60-second rest. Save editable work as project JSON; use XML only after checking the target client.

## Build from source

Python 3.11+; no third-party Python dependency for the build. Run from the repository root:

```sh
python -B build.py --web
```

Open dist/ElectroStep.html. On Windows x64 run `python -B build.py` to additionally build dist/ElectroStep-Windows-x64.zip. Requires the Framework64 v4 C# compiler and WebView2 Runtime. The first desktop build downloads a pinned WebView2 SDK from NuGet and verifies SHA-256; subsequent builds use sdk/webview2.zip. The application itself works offline.

For regression tests install Chrome and run `python -m pip install -r tests/requirements.txt` followed by `python -B tests/browser.py`. The desktop build also checks all seven presets and an XML download in a temporary WebView2 profile.

## Distribution

Copyright (C) 2026 ElectroStep contributors

ElectroStep is free software licensed under the [GNU General Public License, version 3 only](LICENSE.md) (SPDX: GPL-3.0-only). You may redistribute and modify it under that license. It comes without warranty to the extent permitted by law. The Windows archive contains the corresponding project source in ElectroStep-Project.zip. Keep third-party notices with the binaries. See [third-party terms](THIRD_PARTY.md).

## Time recording
Blank step intervals follow the global interval in seconds. Apply to all to clear overrides. XML writes the effective interval in milliseconds to each active step and the global default separately. Matching values inherit on XML import. Save project JSON to preserve explicit overrides.

Rate tests default to voltage-only CC charge and discharge. Optional CC-CV charging uses an editable total time limit per C-rate, initially 3600 / rate seconds rounded to the nearest millisecond. At 1 C the entire step is limited to one hour; the timer may end the CV phase early. Discharge remains voltage-limited CC. Recording intervals are independent.
