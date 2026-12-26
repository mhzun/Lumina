# 琉明 Lumina

本地优先的刷题 / 练习软件。Web、Windows、Android 三端共用同一份 `src/`：

- **前端**：Vue 3 + Vite + TypeScript，Vue Router 4 + Pinia
- **UI**：liquid-glass（MIT）—— 原样放在 `src/components/glass/`，通过一层 React ↔ Vue 桥接使用（见「liquid-glass 集成」）
- **壳**：Tauri v2（Rust）
- **存储**：桌面 / 安卓用 SQLite（`@tauri-apps/plugin-sql`），浏览器用 IndexedDB（Dexie），由 `src/repositories/` 里的 Repository 接口隔离差异

本阶段只做练习；考试模式只预留字段（`Question.exam`），不实现计时交卷、成绩单。

## 环境依赖

| 依赖 | 说明 |
| --- | --- |
| Node.js ≥ 20 | 建议 LTS；`npm` 随 Node 安装 |
| Rust（rustup） | `cargo`、`rustc` 在 PATH 里即可 |
| WebView2 | Windows 10 / 11 自带；Windows 7 / 8 需要单独安装 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)（安装包会引导） |
| 安卓（可选） | Android Studio + Android SDK + **NDK**，并执行 `rustup target add aarch64-linux-android armv7-linux-androideabi`；另需 JDK 17 |

桌面打包需要 Windows 的 MSVC 构建工具（Tauri 首次构建会检查）；WiX / NSIS 由 Tauri CLI 自动下载到 `src-tauri/target`。

## 脚本

| 命令 | 作用 |
| --- | --- |
| `npm install` | 安装依赖 |
| `npm run dev` | 浏览器开发（http://localhost:1420 ，IndexedDB） |
| `npm run build` | 类型检查 + 前端构建到 `dist/` |
| `npm run tauri:dev` | Windows 原生窗口（SQLite） |
| `npm run tauri:build` | 打包 `.msi` / `.exe`（体积目标 < 15MB） |
| `npm run android:dev` / `npm run android:build` | 安卓调试 / 出 APK 并签名（需要完整安卓环境） |
| `npm run android:sign` | 只给现有的 APK 签名（`scripts/sign-apk.mjs`） |
| `npm run fixtures` | 重新生成 `fixtures/` 下的验收示例题库 |
| `npm run acceptance` | 无人值守自动验收（Windows 用 `scripts/acceptance.ps1`） |

## 目录
```
src/
  views/            Home / Practice / Banks / BanksEdit / WrongBook / Stats / Settings
  components/
    glass/          liquid-glass 原样复制的 React 组件（.tsx，不参与类型检查）
    glass/bridge/   React ↔ Vue 桥接：ReactGlass.vue + GCard / GBtn / GTabs / GSelect / GMenu / GDialog / GSwitch / GBadge / GToaster
    QuestionCard.vue  OptionGrid.vue  FillStem.vue  ExplainPanel.vue  AiPromptDialog.vue  QuestionDrawer.vue  PracticeSetup.vue  BankList.vue  ImportDialog.vue  QuestionEditor.vue  MemorySession.vue …
    layout/         NavBar.vue（底部玻璃坞）  TitleBar.vue（桌面端自绘标题栏）  Wallpaper.vue
  stores/           bank / practice / memory / wrongbook / stats / settings（Pinia）
  repositories/     Repository 接口 + indexeddb.ts（Dexie）+ sqlite.ts（Tauri）
  utils/            platform.ts  importer/（zip 解析 + 格式识别 + 去重）  aiPrompt.ts  fill.ts  glass.ts  srs.ts  markdown.ts …
  types/            models.ts（题目数据模型）  glass-kit.d.ts（桥接层用到的组件类型）
src-tauri/          标准 Tauri v2 结构（Rust 壳 + capabilities）
scripts/            acceptance.mjs / .ps1 / .sh、make-fixtures.mjs
fixtures/           验收用示例题库（100 题 + 3 重复 + 1 冲突）
artifacts/          验收截图与日志
```

## 页面

| 页面 | 内容 |
| --- | --- |
| 首页 | 仪表盘：今天的目标（每日目标进度、连续天数）、昨天的战况（题量 / 答对 / 答错、与前天对比）、明天的任务（到复习时间的错题、新练题量、收藏待练）、累计概览与最近 14 天正确率。不直接开始刷题 |
| 练习 | 没有进行中的练习时显示练习设置（模式 / 题库 / 题量 / 限时 / 打乱选项 / 显示解析）；开始后是答题界面，底部可以「上一题 / 下一题」，「退出练习」回到设置 |
| 题库 | 新建题库、编辑题库（题库信息 + 题目增删改查：搜索、按题型筛选、分页、批量删除）、导入 zip / json / md / csv、多题库切换 / 启用停用 / 导出 / 删除、撤销上次导入 |
| 错题本 | 筛选（题库 / 知识点 / 错误次数 / 最近错误时间 / 已掌握 / 到期）、重做、移除、导出 |
| 统计 | 今日与累计练习量、正确率趋势、薄弱知识点 Top N |
| 设置 | 玻璃强度、主题、壁纸、练习默认值、每日目标、问 AI 学科、数据备份与清空 |

页面切换带方向动画（按底部导航的顺序左右滑动），页面本身被缓存（`KeepAlive`），来回切换时玻璃不用重新搭建；切换动画结束后会让所有玻璃重新量尺寸并重拍背后的页面（`utils/glass.ts` 的 `refreshGlassLayout`），不会出现错位。

## 记忆模式（艾宾浩斯遗忘曲线）

练习页的模式里多了一个「记忆」，把题目当单词背：

1. 卡片正面只有题干，先回想；点「显示答案」（或空格 / 回车）翻面。
2. 翻面后选「不认识 / 模糊 / 认识」（数字键 1 / 2 / 3），按钮上写着这个评价之后多久再复习。
3. 复习点按艾宾浩斯遗忘曲线：5 分钟 → 30 分钟 → 12 小时 → 1 天 → 2 天 → 4 天 → 7 天 → 15 天 → 30 天。
   - 认识：进入下一个复习点。
   - 模糊：阶段不变，间隔退回上一轮（至少 5 分钟）。
   - 不认识：回到第一个复习点，5 分钟后重背，并且这张卡放回本轮队尾。
4. 翻面前可以直接「斩」：已经掌握，之后不再出现。
5. 抽题顺序：到期的卡在前（越早到期越靠前），没背过的新卡在后。

**每日计划**（设置 → 记忆计划）：每天新学多少题、每天最多复习多少张到期的卡；「今日计划」按这两个数抽题，也可以改成只背「生词本」（上次评「不认识 / 模糊」的卡）或「全部」。

**普通练习也会喂给记忆卡**：答对往下一个复习点走，答错回到第一个点——不管在哪个模式里做的，同一道题共用一张卡。

**统计页的「记忆」区块**：平均记忆持久度（按 R = e^(-t/S) 估算，约定在下次复习的时刻降到 70%）、待复习数、生词本、已斩、未来 15 天复习量、各阶段分布。

每张卡的状态存在本机（`memory` 表，IndexedDB 与 SQLite 都有），每次评价也会记一条练习记录（计入今日题量与正确率）；记忆模式不往错题本里写。

## 崩溃恢复

进行中的练习与记忆复习会随时把快照写进设置表（抽好的题目、做到第几题、已作答记录、疑难点标记）。应用崩溃、刷新或意外退出后，下次启动会把它恢复回内存，回到练习页就能接着做；首页的按钮也会变成「继续上次练习」。题目在停下来的期间被删掉的，会从恢复的会话里去掉。

## 题目数据模型

```ts
interface Question {
  id: string
  type: 'single' | 'multiple' | 'judge' | 'fill' | 'qa'
  stem: string
  options?: { key: string; text: string }[]
  answer: string | string[]
  explanation?: string   // 可空 → 触发「问 AI 要解析」
  knowledge?: string[]
  difficulty?: 1 | 2 | 3
  source?: string
  note?: string          // 用户笔记（Markdown），随导入导出保留
  assets?: string[]      // 题库 zip 里 assets/ 下的图片路径
  favorite?: boolean     // 收藏
  stars?: 0 | 1 | 2 | 3  // 1-3 星标记
  exam?: { score?: number; paperId?: string; section?: string; order?: number; required?: boolean } // 考试模式预留
}
```

判分规则：

- 单选 / 判断按 key；多选按集合；问答由用户自评「答对 / 答错」，自评结果同样计入错题本与统计。
- **填空题**有两种形态：
  1. 题干里写了占位符（`{{1}}`、`{{2}}`…、`{{}}` 或三条以上连续下划线）→ 在题干里逐空作答，按空的位置判分；参考答案用 `;` 或 `；` 分隔各空，同一空的多种写法用 `|` 或 `｜` 分隔。
  2. 题干里没有占位符 → 单个输入框，整体判分：按 `;` / `；` 拆成若干答案，与顺序无关。

  两种形态都先归一化（去空白 / 标点 / 大小写）再比较。

## 题库导入

支持 **zip**（题库文件 + `assets/` 图片）与单文件 **JSON / Markdown / CSV**（JSON 为主格式）。

- **去重**：先按 `id` 主键；再用「题干 + 选项 + 答案」归一化哈希（去空白、去中英文标点、选项按文本排序因此与顺序无关）二次去重。`id` 相同且内容相同 → 重复跳过；`id` 相同但内容不同 → 冲突（可选择保留原题或覆盖）。
- **暂存确认**：解析后先暂存，弹窗展示「新增 X / 重复跳过 Y / 冲突 Z」与明细，确认后才入库。
- **撤销**：每次入库记一条批次（`ImportBatch`），可一键撤销：删除新增题与资源、被覆盖的题写回、导入时新建的空题库一并删除。

JSON 字段别名：`stem|question|title|content`，`options|choices`（数组、`{A: "…"}` 映射或字符串数组），`answer|correct`，`explanation|analysis`，`knowledge|knowledgePoints|tags`，`type` 支持 `single/单选`、`multiple/多选`、`judge/判断`、`fill/填空`、`qa/问答`；没有 `id` 时按内容哈希生成稳定 id。

Markdown 格式（题与题之间用 `##` 标题或 `---` 分隔）：

```markdown
## 1. 题干
- A. 选项一
- B. 选项二
答案：B
解析：…
知识点：数据结构, 算法
难度：2
```

CSV 表头：`id,type,stem,optionA,optionB,optionC,optionD,answer,explanation,knowledge,difficulty`（也认中文表头）。

Markdown / CSV 没写题型时自动判断：有选项看答案个数（单选 / 多选）；没有选项、答案是「正确 / 错误 / 对 / 错 / true / false」且题干里没有占位符 → 判断题；其余按答案长短分填空 / 问答。Markdown 里的一级标题 `# 题库名` 当作题库名。

## 问 AI 要解析

解析区在**作答之后**才出现「问 AI 要解析」按钮（提示词里带着参考答案，提前看到等于抄答案）。点击后生成下面的提示词，可复制 / 分享：

```
你是一位资深{学科}老师。请针对下面这道{题型}题给出：1)正确答案及理由 2)逐项分析对错 3)关联核心知识点 4)一个易混淆点提醒。
【题干】{stem}
【选项】{options}
【我的作答】{userAnswer}
【参考答案】{answer}
请用中文分点回答，控制在300字内。
```

选项或参考答案缺失时对应行省略；学科取题库的学科，其次是设置里的「学科」。

## liquid-glass 集成

liquid-glass 是 React 19 + Tailwind v4 组件库，而技术栈锁定 Vue 3，所以：

- 组件 `.tsx` 原样复制到 `src/components/glass/`（不改动、不参与 `vue-tsc`，类型由 `src/types/glass-kit.d.ts` 声明）。
- `src/components/glass/bridge/ReactGlass.vue` 用 `react-dom` 的 `createRoot` 在 Vue 组件里挂载一个 React 根；Vue 的默认插槽经 `Teleport` 注入 React 树（`vueSlot.ts`），事件与响应式照常工作；函数型 prop 换成稳定代理，避免闭包过期。
- 复合组件（如对话框）由 `dialogTree.ts` 在 React 侧拼成完整的一棵树，Vue 只负责正文插槽与按钮数据。
- 样式：Tailwind v4 的 `@source` 扫描 kit 的类名；`index.html` 顶部先声明 `@layer theme, base, components, ui-sdk, utilities`，保证运行时注入的样式不会打乱层顺序。

**玻璃强度**（设置页）：「高」= WebGL2 液态玻璃引擎；「中」= 原库的 CSS 玻璃降级样式（`backdrop-filter`），不跑 WebGL；「关」= 纯色面板、不做任何模糊。老旧安卓 WebView 掉帧时降级。深色模式默认跟随系统。

**导航**：底部居中的悬浮玻璃坞（`NavBar.vue`）：`GCard` 里放原库的 `GlassTabs`，选中项是一枚会滑动的玻璃透镜；窄屏只留图标。降级（「中 / 关」）时用自绘的滑动选中块，同样有滑动效果。

**下拉与菜单**：不使用浏览器自带的 `<select>` 与右键菜单。下拉是原库的 `GlassSelect`（`GSelect.vue`），行操作是原库的 `GlassDropdownMenu`（`GMenu.vue`），都按 `tempo: 'quick'` 展开；降级时是自绘的下拉 / 菜单（`popup.ts` 负责定位）。

**自定义壁纸**（设置 → 外观 → 壁纸）：选一张图片，最长边压到 2560 转成 JPEG data URL 存进设置里，只存在本机；「恢复默认」回到纯色背景。壁纸用 `<img>` 铺底而不是 CSS background——玻璃引擎的页面快照能画 `<img>`，这样壁纸才会被折射。

## 界面约定

- **字体**：不打包字体文件，全部用系统自带或开源可商用的黑体——拉丁字母与数字取 Segoe UI，中文按「苹方 → 鸿蒙黑体 → 思源黑体（Noto Sans SC / Source Han Sans）→ 微软雅黑」的顺序取第一个装了的；标题与数字用大字号版的 Segoe UI Display。缺字由系统回退，不会出现豆腐块。
- **滚动条**全部隐藏（仍可滚动）；页面不允许横向滚动，也不在到头时把整页拽走。
- **文字不可复制**：除输入框与「问 AI」提示词（`data-selectable`）外，全局 `user-select: none`，并拦截 `copy` / `cut` / `dragstart`。
- **没有浏览器右键菜单**：`contextmenu` 一律拦截。
- **主题切换**：深浅色切换的同一帧里改写所有玻璃宿主的文字色调（`utils/glass.ts`），切到浅色时文字不会先白一会儿才变黑。
- **桌面窗口**：不要系统标题栏与控制按钮，标题栏由前端自绘（`TitleBar.vue`：拖动区 + 最小化 / 最大化 / 关闭）；窗口圆角通过 `DwmSetWindowAttribute(DWMWA_WINDOW_CORNER_PREFERENCE)` 交给系统（Windows 11 生效，Windows 10 保持直角）。

## 自动验收

`scripts/acceptance.ps1`（Windows）/ `scripts/acceptance.sh` 逐条执行 DoD，输出 PASS / FAIL / SKIP，并生成 `acceptance-report.md`、`acceptance-report.json`，截图与日志放 `artifacts/`。

- `--only=a,b` 只跑指定项（失败自愈时用）；`--force` 忽略熔断计数。
- 同一项连续失败 3 次即熔断，熔断项需要人工介入。
- 安卓环境不齐（缺 NDK / rustup target / Google 仓库不可达）时该项标 SKIP 并写明缺失依赖，不算失败。
- 桌面端自动化：主窗口由 `src-tauri/src/lib.rs` 创建，可用环境变量 `LUMINA_WEBVIEW_ARGS=--remote-debugging-port=9333` 打开 WebView2 调试端口，验收脚本用 Playwright 通过 CDP 驱动真实的原生窗口（不设置该变量时不会带任何额外参数）。

## 安卓签名

安卓只装带签名的包，没有签名会报「应用未安装：软件包似乎无效 / 安装包缺乏开发者证书」。

- `npm run android:build` 打完包后会自动跑 `scripts/sign-apk.mjs`：先 `zipalign`，再用 `apksigner` 做 v1 + v2 + v3 签名，最后校验。
- 密钥在 `keys/lumina-release.jks`，口令写在 `keys/keystore.properties`（目录已被 `.gitignore` 忽略）。第一次运行时用 `keytool` 自动生成，证书 CN 取环境变量 `LUMINA_SIGN_CN`，默认 `Lumina`。
- **这把密钥决定以后能不能覆盖安装升级，请把 `keys/` 目录备份好**；丢了就只能卸载重装。
- 产物：`src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk`（已签名）。

## 网络受限时的工具链准备

这台机器上 `dl.google.com` / `github.com` 的 DNS 被污染，下面是实际走通的办法：

- **Rust 依赖**：`src-tauri/.cargo/config.toml` 把 crates.io 换成 rsproxy 稀疏索引镜像（网络正常时删掉该文件即可）。
- **Android NDK**：`curl --resolve dl.google.com:443:223.106.89.225` 下载 `android-ndk-r27c-windows.zip`，解压到 `<ANDROID_HOME>\ndk\27.2.12479018`；`platforms;android-37`、`build-tools;37.0.0` 同理。
- **WiX / NSIS（Tauri 打包工具）**：放到 `%LOCALAPPDATA%\tauri\WixTools-3.14.1` 与 `%LOCALAPPDATA%\tauri\NSIS-3.13`（NSIS 需 3.13，并把 `nsis_tauri_utils.dll` 放进 `Plugins\x86-unicode`）。Tauri 发现目录完整就不再联网下载。
- **安卓 Gradle**：`services.gradle.org` 的发行包会跳转到被屏蔽的 GitHub，`gradle-wrapper` 下载失败（表现为 PKIX 证书错误）。做法：用镜像下载 `gradle-9.9.2-bin.zip` 放进 `%GRADLE_USER_HOME%\wrapper\dists\gradle-9.9.2-bin\<hash>\`；再用一份 `init.d/mirror.gradle` 把 Google Maven 换成阿里云镜像（`https://maven.aliyun.com/repository/google`），通过环境变量 `GRADLE_USER_HOME` 指向这份临时目录，不改工程也不改 `~/.gradle`。
- **安卓 SDK 组件**：Tauri 模板要 `platforms;android-37.0` 与 `platforms;android-36`、build-tools 36/37，手动解压的平台包缺 `package.xml`，需要补上（否则报 `Failed to find Platform SDK`）。

## 已知限制

- 练习快照只存在本机；换设备不会带过去。限时练习恢复后，当前这题的倒计时重新开始。
- 窗口圆角依赖 Windows 11 的 DWM 属性；Windows 10 上窗口保持直角。
- 题库 zip 的图片以 base64 存进数据库，单题库体积上限受 SQLite / IndexedDB 限制。
- 桌面 / 安卓导出文件走 Tauri 保存对话框 + Rust 写盘；浏览器走下载。
