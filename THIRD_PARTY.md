# Third-party components

Windows builds use [Microsoft.Web.WebView2 1.0.2903.40](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40). build.py pins the package digest and copies the package LICENSE.txt and NOTICE.txt unchanged alongside the redistributed DLLs. Those terms apply to the SDK, not the editor. WebView2 Runtime is not bundled. Playwright is test-only.
