# ElectroStep｜电池工步编辑器

[English](README.md) · [校验范围](docs/validation.md) · [更新记录](CHANGELOG.md)

Windows x64 桌面版和离线网页共用一套中文编辑器。无需连接测试设备。支持活性材料循环及倍率、Li‖Li 循环及倍率、Li‖Cu、CCD 阶梯和限流浮充。

## 第一次使用

1. 将 Windows 压缩包完整解压到可写目录，保留 DLL，运行 ElectroStep.exe。需要 .NET Framework 4.8 和 WebView2。网页版直接打开构建好的 HTML。
2. 用“打开 XML / JSON”载入 [60 秒静置示例](examples/rest.json)。切换预设会清空流程，套用模板会重建工步，请先保存。
3. 新建测试时先设电极尺寸、比容量和活性质量，展开“模板、设备量程与全局保护”。填写设备实际限制，选择模板参数并套用。修改模板参数后需重新套用。
4. 点击工步编辑参数，Ctrl 多选、Shift 连选，拖动红色箭头两端修改循环。两个及以上循环按 A、B、C 分框，点击标签可整组复制或删除；字母仅用于显示。用“我的模板”保留本地副本，跨设备使用工程 JSON。
5. 点击“导出工步 XML”，检查合并后的步号、实际电流、截止和保护。红色问题必须修正；勾选确认后才能下载。目标客户端中仍须复核，尤其是保护和循环。

桌面模板保存在 Data，网页模板取决于浏览器和文件路径。更换程序前先备份 JSON。桌面版不包含原开发版的设备控制接口。1.1.0-beta 未完成设备验证。

## 开发

Python 3.11 以上执行 `python -B build.py --web`，生成 dist/ElectroStep.html；Windows 执行 `python -B build.py` 还会生成桌面程序与 ZIP。首次桌面构建联网获取并校验 SDK。运行测试见 [贡献指南](CONTRIBUTING.md)。不要直接编辑 dist。

## 许可

Copyright (C) 2026 ElectroStep contributors

ElectroStep 仅采用 [GNU GPL 第 3 版](LICENSE.md)（GPL-3.0-only）。可依该许可使用、修改及再分发，在法律允许范围内不提供担保。分发程序或修改版时请遵守 GPL，包括提供相应源码。Windows 包内附 ElectroStep-Project.zip；网页底部提供许可全文和源码。第三方组件适用[各自条款](THIRD_PARTY.md)。用户自行创建的实验参数不因使用本工具自动适用 GPL。

全局记录条件：间隔按秒输入，最小 0.001 秒，表示数据采样记录间隔，不是时间截止。留空的单步沿用全局；要覆盖已有单步值，点击“全部工步沿用全局”并确认。XML 同时写入全局和各实际工步，再次导入时与全局相等的值按继承处理。要保留显式设置请保存工程 JSON。
