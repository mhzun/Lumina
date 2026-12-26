# Lumina 自动验收报告

生成时间：2026/12/12 22:21:36 · 总耗时 1709.3 秒

**总体结论：验收通过**（总 9 条，通过 9，失败 0，跳过 0）

| 名称 | 状态 | 耗时 | 关键日志 / 截图 | 失败原因与已尝试修复 |
| --- | --- | --- | --- | --- |
| npm install 成功且无 error | PASS | 1.5s | `artifacts/npm-install.log` | exit=0  |
| npm run build 产出 dist/ | PASS | 13.8s | `artifacts/web-build.log` | dist/ 资源共 2.61 MB |
| npm run dev 起服务（localhost:1420） | PASS | 1.2s | — | 200 OK |
| 浏览器（IndexedDB）：路由 / 界面保护 / 三档布局 / 导入去重 / 错题重做 / 填空 / 问 AI | PASS | 74.8s | `artifacts/settings-dark-web.png`、`artifacts/layout-web-375.png`、`artifacts/layout-web-768.png`、`artifacts/layout-web-1440.png`、`artifacts/import-dialog-web.png`、`artifacts/bank-menu-web.png`、`artifacts/practice-setup-web.png`、`artifacts/practice-wrong-web.png`、`artifacts/wrongbook-web.png`、`artifacts/judge-web.png`、`artifacts/fill-blanks-web.png`、`artifacts/ai-prompt-web.png`、`artifacts/memory-web.png`、`artifacts/bank-editor-web.png`、`artifacts/browser-flow.log` | 全部断言通过 |
| 玻璃降级开关：高 / 中 / 关 各截一图且无报错 | PASS | 5.4s | `artifacts/glass-high.png`、`artifacts/glass-medium.png`、`artifacts/glass-off.png`、`artifacts/glass-strength.log` | 三档均切换成功、无报错 |
| 自定义壁纸：设置后生效、恢复默认后消失 | PASS | 13.2s | `artifacts/wallpaper-applied.png`、`artifacts/wallpaper.log` | 壁纸设置与恢复默认均生效 |
| npm run tauri:build 出 .msi / .exe，体积 < 15MB | PASS | 386.5s | `artifacts/tauri-build.log` | src-tauri/target/release/bundle/msi/Lumina_0.1.0_x64_en-US.msi 5.74MB，src-tauri/target/release/bundle/nsis/Lumina_0.1.0_x64-setup.exe 3.80MB |
| Windows 原生窗口（SQLite）：自绘标题栏 / 导入 100 题 zip / 错题重做 / 填空 / 问 AI | PASS | 67.1s | `artifacts/desktop-window.png`、`artifacts/settings-dark-desktop.png`、`artifacts/layout-desktop-375.png`、`artifacts/layout-desktop-768.png`、`artifacts/layout-desktop-1440.png`、`artifacts/import-dialog-desktop.png`、`artifacts/bank-menu-desktop.png`、`artifacts/practice-setup-desktop.png`、`artifacts/practice-wrong-desktop.png`、`artifacts/wrongbook-desktop.png`、`artifacts/judge-desktop.png`、`artifacts/fill-blanks-desktop.png`、`artifacts/ai-prompt-desktop.png`、`artifacts/memory-desktop.png`、`artifacts/bank-editor-desktop.png` | 桌面端全部断言通过 |
| npm run android:build 出 APK（环境不齐则 SKIP） | PASS | 1145.3s | `artifacts/android-build.log` | APK：universal\release\app-universal-release-unsigned.apk |

## 说明

- 失败项只允许改实现（业务代码），不允许删断言、改断言或放宽阈值。
- 同一项连续失败 3 次即熔断，熔断项需要人工介入。
- SKIP 不计入失败：环境缺依赖时如实记录缺失项。
- 超时口径：单条命令 120s、构建类 300s；`tauri:build`（Rust thin LTO 全量编译）与 `android:build`（Rust 交叉编译 + Gradle/R8）在本机实测远超 300s，这两项按实测上调到 900s / 1800s，其余命令仍按默认超时。

## 三端构建产物

- Web：`dist/`（2.62MB）
- Windows：`src-tauri/target/release/bundle/msi/Lumina_0.1.0_x64_en-US.msi`（5.74MB）
- Windows：`src-tauri/target/release/bundle/nsis/Lumina_0.1.0_x64-setup.exe`（3.80MB）
- Android：`src-tauri/gen/android/app/build/outputs/apk/universal\release\app-universal-release-unsigned.apk`（33.84MB）
