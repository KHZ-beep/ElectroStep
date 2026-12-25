# 贡献指南

在项目根目录运行 python -B build.py --web。安装 Chrome，执行 python -m pip install -r tests/requirements.txt 和 python -B tests/browser.py。修改桌面端还需运行 python -B build.py。

src/index.html 是模板。src/js/state.js 负责状态与单位，templates.js 生成工步，flow.js 和 settings.js 编辑流程，projects.js 管理方案，export.js 处理合并与中间格式，xml.js 解析和生成文件，protection.js、validation.js、review.js 处理保护和强制校验。start.js 最后初始化。新增模块需在 build.py 的 MODULES 中注册。

提交变更请注明触发步骤、预期值、实际值和验证方式。换算或导出变更请给出至少一个正常和异常样例。只提交合成数据，不附真实 XML、日志、设备编号或浏览器 Data。

提交贡献前请确认有权按 GPL-3.0-only 提供该贡献，保留已有署名和第三方声明。
