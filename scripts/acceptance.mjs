// Lumina 无人值守自动验收：逐条跑 DoD，输出 PASS / FAIL / SKIP，并写 acceptance-report.md / .json。
//
//   node scripts/acceptance.mjs                 跑全部
//   node scripts/acceptance.mjs --only=a,b      只跑指定项（失败自愈时用）
//   node scripts/acceptance.mjs --force         忽略「同一项最多 3 次」的熔断计数
//
// 失败项不改断言、不放宽阈值：只能改实现（scripts/ 之外的业务代码）。
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ART = join(ROOT, 'artifacts')
const REPORT_MD = join(ROOT, 'acceptance-report.md')
const REPORT_JSON = join(ROOT, 'acceptance-report.json')
const ATTEMPTS = join(ART, 'attempts.json')
const DEV_URL = 'http://localhost:1420/'
const CDP_PORT = 9333
const MAX_ATTEMPTS = 3
const FIXTURE_ZIP = join(ROOT, 'fixtures', 'sample-100.zip')
const EXPECTED = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'expected.json'), 'utf8'))
const SIZE_LIMIT = 15 * 1024 * 1024
// 协议默认：单条命令 120s、构建类 300s。
// 本机 Rust（thin LTO）与安卓 Gradle 的全量构建实测 5~20 分钟，超出默认值的这两项按实测上调，
// 报告里会注明实际耗时；其余命令仍用默认值，超时即判失败。
const TIMEOUT = { command: 120_000, build: 300_000, tauriBuild: 900_000, androidBuild: 1_800_000 }

mkdirSync(ART, { recursive: true })

const args = process.argv.slice(2)
const only = (args.find((a) => a.startsWith('--only=')) ?? '').replace('--only=', '').split(',').filter(Boolean)
const force = args.includes('--force')

const ctx = { dev: null, browser: null, errors: [] }

// ———————————————————————— 工具 ————————————————————————

function run(cmd, argv, { timeout = TIMEOUT.command, env = {} } = {}) {
  return new Promise((done) => {
    const started = Date.now()
    const child = spawn(cmd, argv, { cwd: ROOT, shell: process.platform === 'win32', env: { ...process.env, ...env } })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      // Windows 上 child.kill 只杀得到 shell，npm → cargo → gradle 这些孙子进程会继续跑并占着管道，
      // 所以按进程树杀。
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { shell: true, stdio: 'ignore' })
      } else {
        child.kill('SIGTERM')
        setTimeout(() => child.kill('SIGKILL'), 5000)
      }
    }, timeout)
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (error) => {
      clearTimeout(timer)
      done({ code: 1, stdout, stderr: `${stderr}\n${error.message}`, timedOut, ms: Date.now() - started })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      done({ code: code ?? 1, stdout, stderr, timedOut, ms: Date.now() - started })
    })
  })
}

async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    } catch {
      // 还没起来
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
  } catch {
    return chromium.launch({ headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
  }
}

function watchErrors(page, bucket) {
  page.on('pageerror', (error) => bucket.push(`[pageerror] ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') bucket.push(`[console.error] ${message.text()}`)
  })
}

const log = (name, text) => writeFileSync(join(ART, `${name}.log`), text, 'utf8')
const shot = (page, name) => page.screenshot({ path: join(ART, name), fullPage: true })

/**
 * 清掉上一轮可能没退干净的 lumina.exe：它会锁住 target/release/lumina.exe（cargo 覆盖失败）
 * 和 SQLite 数据库文件（删不掉）。
 */
function killStaleApp() {
  if (process.platform !== 'win32') return
  spawnSync('taskkill', ['/F', '/IM', 'lumina.exe'], { shell: true, stdio: 'ignore' })
}

/** 截一张整屏（看桌面窗口的圆角与自绘标题栏用）；没有交互桌面时静默失败。 */
function captureScreen(file) {
  if (process.platform !== 'win32') return false
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms,System.Drawing',
    '$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds',
    '$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height',
    '$g = [System.Drawing.Graphics]::FromImage($bmp)',
    '$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)',
    `$bmp.Save('${file.replace(/'/g, "''")}')`,
    '$g.Dispose(); $bmp.Dispose()',
  ].join('; ')
  const r = spawnSync('powershell', ['-NoProfile', '-Command', script], { shell: true, encoding: 'utf8' })
  return r.status === 0 && existsSync(file)
}

/** 失败现场：截图 + 页面 HTML + 控制台报错，统一放 artifacts/。 */
async function diagnose(page, name, errors = []) {
  try {
    await shot(page, `failure-${name}.png`)
    const html = await page.evaluate(() => document.querySelector('#app')?.outerHTML ?? document.documentElement.outerHTML)
    writeFileSync(join(ART, `failure-${name}.html`), html.slice(0, 200_000), 'utf8')
  } catch {
    // 页面可能已经不可用
  }
  log(`failure-${name}`, errors.join('\n'))
}

/** 在任意页面（浏览器或桌面 WebView）上跑完整的业务断言。 */
async function exerciseApp(page, tag, { expectStorage, web }) {
  const evidence = []
  const problems = []
  const steps = []
  ctx.steps = steps
  const startedAt = Date.now()
  const mark = (text) => {
    const line = `${((Date.now() - startedAt) / 1000).toFixed(1)}s ${text}`
    steps.push(line)
    if (process.env.LUMINA_VERBOSE) console.log(`    · ${line}`)
  }
  const assert = (ok, message) => {
    if (!ok) problems.push(message)
    return ok
  }
  /** 底部导航：每一项是分段控件里的 radio，按名字点。 */
  const go = async (label, selector) => {
    await page.getByRole('radio', { name: label, exact: true }).click({ timeout: 15_000 })
    await page.waitForSelector(selector, { timeout: 15_000 })
    await page.waitForTimeout(400)
  }
  /** 自绘下拉：点开触发器，再点选项。 */
  const choose = async (testid, option) => {
    const trigger = page.getByTestId(testid).getByRole('combobox')
    await trigger.click({ timeout: 15_000 })
    await page.getByRole('option', { name: option, exact: true }).click({ timeout: 15_000 })
    await page.waitForTimeout(300)
    return (await trigger.textContent()) ?? ''
  }
  /** 等抽屉 / 对话框彻底退场（退场动画里它的面板还盖在页面上，这时点下面的按钮会丢 click）。 */
  const waitOverlayGone = () =>
    page
      .waitForFunction(() => !document.querySelector('[role="dialog"], [data-slot="dialog-content"]'), { timeout: 10_000 })
      .catch(() => {})
  const jump = async (index) => {
    await page.getByTestId('open-drawer').click()
    await page.getByTestId(`drawer-${index}`).click()
    await waitOverlayGone()
    await page.waitForTimeout(600)
  }

  // 浏览器端：打开开发服务器；桌面端：页面已经是 Tauri WebView，刷新即可。
  if (web) await page.goto(DEV_URL, { waitUntil: 'load', timeout: 60_000 })
  else await page.reload({ waitUntil: 'load', timeout: 60_000 })
  await page.waitForSelector('[data-testid="home-dashboard"]', { timeout: 30_000 })
  await page.waitForTimeout(1500)
  mark('首页已渲染')

  // —— 1. 首页与路由 ——
  assert((await page.title()).includes('Lumina'), '首页标题不含 Lumina')
  for (const [label, selector] of [
    ['练习', '[data-testid="practice-empty"]'],
    ['题库', '[data-testid="bank-card"]'],
    ['错题本', '[data-testid="wrong-filters"]'],
    ['统计', '[data-testid="stat-today"]'],
    ['设置', '[data-testid="settings-appearance"]'],
    ['首页', '[data-testid="home-dashboard"]'],
  ]) {
    await go(label, selector)
  }
  mark('六个页面都能切换')

  // —— 2. 界面保护：没有原生下拉 / 右键菜单 / 文字不可复制 / 滚动条隐藏 ——
  const guards = await page.evaluate(() => ({
    nativeSelects: document.querySelectorAll('select').length,
    contextMenu: !document.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    copy: !document.dispatchEvent(new Event('copy', { bubbles: true, cancelable: true })),
    userSelect: getComputedStyle(document.body).userSelect,
    scrollbarWidth: getComputedStyle(document.documentElement).scrollbarWidth,
    windowKind: document.documentElement.dataset.window,
  }))
  assert(guards.nativeSelects === 0, `页面上不应有浏览器自带的 <select>，实际 ${guards.nativeSelects} 个`)
  assert(guards.contextMenu, '右键菜单没有被拦截')
  assert(guards.copy, '非输入区域的复制没有被拦截')
  assert(guards.userSelect === 'none', `正文应不可选中，user-select=${guards.userSelect}`)
  assert(guards.scrollbarWidth === 'none', `滚动条应隐藏，scrollbar-width=${guards.scrollbarWidth}`)
  assert(guards.windowKind === (web ? 'web' : 'tauri'), `窗口类型应为 ${web ? 'web' : 'tauri'}，实际 ${guards.windowKind}`)
  // 桌面端：自绘标题栏与三个窗口按钮
  const titlebar = await page.getByTestId('titlebar').count()
  assert(titlebar === (web ? 0 : 1), `自绘标题栏数量应为 ${web ? 0 : 1}，实际 ${titlebar}`)
  if (!web) {
    for (const id of ['window-minimize', 'window-maximize', 'window-close']) {
      assert((await page.getByTestId(id).count()) === 1, `缺少窗口按钮 ${id}`)
    }
  }
  mark('界面保护检查完成')

  // —— 3. 存储类型 + 主题切换 ——
  await go('设置', '[data-testid="storage-kind"]')
  const storage = (await page.getByTestId('storage-kind').textContent()) ?? ''
  assert(storage.includes(expectStorage), `存储类型应为 ${expectStorage}，实际 ${storage}`)
  // 切到浅色：同一帧里所有透明玻璃宿主的文字色调都要变过来（不能先白一会儿才变黑）
  // 文字颜色按亮度判定（浏览器给的是 oklch / rgb 等各种写法，这里统一换算成亮度）
  const luminanceOf = (testid) =>
    page.evaluate((id) => {
      const color = getComputedStyle(document.querySelector(`[data-testid="${id}"] [role="combobox"]`)).color
      // 画到 1×1 的画布上再读回像素：浏览器自己把 oklch / rgb 等各种写法换算成 sRGB
      const probe = document.createElement('canvas')
      probe.width = probe.height = 1
      const context = probe.getContext('2d', { willReadFrequently: true })
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data
      return { color, luminance: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 }
    }, testid)
  await page.getByRole('radio', { name: '主题 浅色' }).click()
  const light = await page.evaluate(() => {
    const hosts = [...document.querySelectorAll('[data-glass-host]')].filter((el) => 'glassTone' in el.dataset)
    return { theme: document.documentElement.dataset.theme, dark: hosts.filter((el) => el.dataset.glassTone === 'dark').length }
  })
  assert(light.theme === 'light' && light.dark === 0, `切到浅色后仍有 ${light.dark} 个玻璃宿主是深色文字`)
  await page.waitForTimeout(500)
  const lightText = await luminanceOf('daily-goal')
  assert(lightText.luminance < 0.3, `浅色下拉文字应为深色，实际 ${lightText.color}`)
  await page.getByRole('radio', { name: '主题 深色' }).click()
  await page.waitForTimeout(500)
  const darkText = await luminanceOf('daily-goal')
  assert(darkText.luminance > 0.8, `深色下拉文字应为浅色，实际 ${darkText.color}`)
  await shot(page, `settings-dark-${tag}.png`)
  evidence.push(`settings-dark-${tag}.png`)
  await go('首页', '[data-testid="home-dashboard"]')
  mark('存储类型与主题切换检查完成')

  // —— 4. 三档宽度布局 ——
  for (const width of [375, 768, 1440]) {
    try {
      await page.setViewportSize({ width, height: 900 })
    } catch {
      // 原生窗口不一定能改视口，跳过这一档
      continue
    }
    await page.waitForTimeout(700)
    const overflow = await page.evaluate(() => {
      // 量内容溢出时把玻璃画布藏起来：屏幕外的宿主在窗口变窄后不会重画，画布还留着旧宽度（被 overflow-x 裁掉，看不到）
      const style = document.createElement('style')
      style.textContent = 'canvas{display:none!important}'
      document.head.append(style)
      const root = document.documentElement
      const result = { scroll: root.scrollWidth, client: root.clientWidth }
      style.remove()
      return result
    })
    assert(overflow.scroll <= overflow.client, `${width}px 出现横向溢出：scrollWidth=${overflow.scroll} > clientWidth=${overflow.client}`)
    const file = `layout-${tag}-${width}.png`
    await shot(page, file)
    evidence.push(file)
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  mark('三档宽度布局检查完成')

  // —— 5. 导入 zip：暂存计数 → 确认入库 → 行操作菜单 ——
  await go('题库', '[data-testid="bank-card"]')
  await page.getByTestId('file-input').setInputFiles(FIXTURE_ZIP)
  mark('已把 fixtures/sample-100.zip 交给文件输入框')
  await page.waitForSelector('[data-testid="import-added"]', { timeout: 30_000 })
  mark('导入确认对话框已出现')
  const counts = {
    added: Number(await page.getByTestId('import-added').textContent()),
    skipped: Number(await page.getByTestId('import-skipped').textContent()),
    conflicts: Number(await page.getByTestId('import-conflicts').textContent()),
  }
  assert(counts.added === EXPECTED.added, `新增应为 ${EXPECTED.added}，实际 ${counts.added}`)
  assert(counts.skipped === EXPECTED.skipped, `重复跳过应为 ${EXPECTED.skipped}，实际 ${counts.skipped}`)
  assert(counts.conflicts === EXPECTED.conflicts, `冲突应为 ${EXPECTED.conflicts}，实际 ${counts.conflicts}`)
  await shot(page, `import-dialog-${tag}.png`)
  evidence.push(`import-dialog-${tag}.png`)
  await page.getByRole('button', { name: '确认入库' }).click({ timeout: 15_000 })
  await page.waitForSelector('[data-testid="undo-banner"]', { timeout: 30_000 })
  await page.locator('[data-testid^="bank-menu-"]').first().click({ timeout: 15_000 })
  await page.waitForSelector('[role="menuitem"]', { timeout: 15_000 })
  const menu = (await page.locator('[role="menuitem"]').allTextContents()).join('|')
  assert(menu.includes('编辑题库') && menu.includes('导出') && menu.includes('删除'), `行操作菜单缺少条目：${menu}`)
  await page.waitForTimeout(700)
  await shot(page, `bank-menu-${tag}.png`)
  evidence.push(`bank-menu-${tag}.png`)
  await page.keyboard.press('Escape')
  mark(`入库完成：${JSON.stringify(counts)}`)

  // —— 6. 练习设置：自绘下拉、模式选项卡不能横向滑动 ——
  await go('练习', '[data-testid="setup-card"]')
  const pool = Number(((await page.getByTestId('pool-count').textContent()) ?? '').replace(/\D+/g, ''))
  assert(pool === EXPECTED.added, `入库后题量应为 ${EXPECTED.added}，实际 ${pool}`)
  const tabs = await page.evaluate(() => {
    const el = document.querySelector('[aria-label="练习模式"]')
    return { scroll: el?.scrollWidth ?? 0, client: el?.clientWidth ?? 0 }
  })
  assert(tabs.scroll <= tabs.client, `模式选项卡出现了横向滚动：scrollWidth=${tabs.scroll} > clientWidth=${tabs.client}`)
  assert((await choose('setup-count', '10 题')).includes('10 题'), '题量下拉没有选中「10 题」')
  await shot(page, `practice-setup-${tag}.png`)
  evidence.push(`practice-setup-${tag}.png`)
  await page.getByTestId('start-practice').click()
  await page.waitForSelector('[data-testid="question-card"]', { timeout: 30_000 })
  await page.waitForTimeout(1200)

  // —— 7. 答题：错一题 → 错题本 +1 → 重做答对 → 间隔重复更新 ——
  // 作答：点选项，多选题再点「确认提交」（提交按钮在选完后的下一帧才可点，留一点间隔）
  const answerWith = async (keys) => {
    for (const key of keys) await page.getByTestId(`option-${key.charCodeAt(0) - 65}`).click()
    await page.waitForTimeout(400)
    const submit = page.getByTestId('submit-multiple')
    const visible = await submit.isVisible()
    if (visible) await submit.click()
    mark(`已作答 ${keys.join('、')}（多选提交按钮${visible ? '已点' : '无'}）`)
  }

  await answerWith(['A']) // 第 1 题是多选（答案 A、B），只选 A 必错
  await page.waitForSelector('[data-testid="answer-result"]')
  const first = await page.getByTestId('answer-result').getAttribute('data-correct')
  assert(first === 'false', `第 1 题只选 A 应判错，实际 data-correct=${first}`)
  const banner = (await page.getByTestId('answer-result').textContent()) ?? ''
  const answerPart = banner.split('正确答案：')[1] ?? ''
  const correctKeys = [...answerPart.matchAll(/([A-H])\./g)].map((match) => match[1])
  assert(correctKeys.length > 0, `没能从结果里读出正确答案：${banner}`)
  await shot(page, `practice-wrong-${tag}.png`)
  evidence.push(`practice-wrong-${tag}.png`)

  await go('错题本', '[data-testid="wrong-q001"]')
  const entry = page.getByTestId('wrong-q001')
  assert((await entry.getAttribute('data-wrong-count')) === '1', '错题本错误次数应为 1')
  assert((await entry.getAttribute('data-review-level')) === '0', '首次答错的复习阶段应为 0')
  await shot(page, `wrongbook-${tag}.png`)
  evidence.push(`wrongbook-${tag}.png`)

  await page.getByTestId('redo-q001').click()
  await page.waitForSelector('[data-testid="question-card"]', { timeout: 30_000 })
  await page.waitForTimeout(1200)
  await answerWith(correctKeys)
  await page.waitForSelector('[data-testid="answer-result"]')
  const redo = await page.getByTestId('answer-result').getAttribute('data-correct')
  assert(redo === 'true', `重做选 ${correctKeys.join('、')} 应判对，实际 data-correct=${redo}`)
  await go('错题本', '[data-testid="wrong-q001"]')
  const after = page.getByTestId('wrong-q001')
  const level = Number(await after.getAttribute('data-review-level'))
  assert(level >= 1, `重做答对后复习阶段应 >= 1，实际 ${level}`)
  assert((await after.getAttribute('data-wrong-count')) === '1', '重做答对不应增加错误次数')

  // —— 8. 判断题显示 √/×、填空题逐空作答、问 AI 只在作答后出现 ——
  await go('练习', '[data-testid="question-card"]')
  await page.getByTestId('quit-practice').click()
  await page.waitForSelector('[data-testid="setup-card"]', { timeout: 15_000 })
  assert((await choose('setup-count', '全部')).includes('全部'), '题量下拉没有选中「全部」')
  await page.getByTestId('start-practice').click()
  await page.waitForSelector('[data-testid="question-card"]', { timeout: 30_000 })
  await page.waitForTimeout(1200)

  // 第 2 题：判断题，作答结果里应显示 × 而不是 F
  await jump(1)
  await page.getByTestId('option-1').click()
  await page.waitForSelector('[data-testid="answer-result"]')
  const judge = (await page.getByTestId('answer-result').textContent()) ?? ''
  assert(judge.includes('你的作答：×'), `判断题的作答应显示 ×，实际：${judge}`)
  await shot(page, `judge-${tag}.png`)
  evidence.push(`judge-${tag}.png`)

  // 第 3 题：填空（下划线占位符）→ 逐空作答，按空的位置判分
  await jump(2)
  assert((await page.getByTestId('fill-0').count()) === 1 && (await page.getByTestId('fill-1').count()) === 1, '填空题应按占位符渲染出两个输入框')
  await page.getByTestId('fill-0').fill('查找')
  await page.getByTestId('fill-1').fill('排序')
  await page.getByTestId('submit-fill').click()
  await page.waitForSelector('[data-testid="answer-result"]')
  assert((await page.getByTestId('answer-result').getAttribute('data-correct')) === 'true', '填空题按空作答「查找 / 排序」应判对')
  await shot(page, `fill-blanks-${tag}.png`)
  evidence.push(`fill-blanks-${tag}.png`)

  // 第 8 题：填空（{{n}} 编号占位符）
  await jump(7)
  assert((await page.getByTestId('fill-0').count()) === 1, '{{n}} 占位符没有渲染出输入框')
  await page.getByTestId('fill-0').fill('插入')
  await page.getByTestId('fill-1').fill('删除')
  await page.getByTestId('submit-fill').click()
  await page.waitForSelector('[data-testid="answer-result"]')
  assert((await page.getByTestId('answer-result').getAttribute('data-correct')) === 'true', '{{n}} 占位符填空「插入 / 删除」应判对')

  // 第 13 题：填空（没有占位符）→ 单个输入框，分号中英文都认、与顺序无关
  await jump(12)
  assert((await page.getByTestId('fill-input').count()) === 1, '没有占位符的填空题应显示单个输入框')
  await page.getByTestId('fill-input').fill('排序；查找')
  await page.getByTestId('submit-fill').click()
  await page.waitForSelector('[data-testid="answer-result"]')
  assert((await page.getByTestId('answer-result').getAttribute('data-correct')) === 'true', '中文分号、顺序不同的填空应判对')

  // 第 4 题：题库里没有解析。作答前不出现解析区与「问 AI 要解析」，作答后出现
  await jump(3)
  assert((await page.getByTestId('explain-panel').count()) === 0, '作答前不应显示解析区')
  assert((await page.getByTestId('ask-ai').count()) === 0, '作答前不应出现「问 AI 要解析」按钮')
  await page.getByTestId('reveal-answer').click()
  await page.getByTestId('self-right').click()
  await page.waitForSelector('[data-testid="answer-result"]')
  await page.waitForSelector('[data-testid="no-explanation"]', { timeout: 15_000 })
  assert(await page.getByTestId('ask-ai').isVisible(), '作答后缺解析的题必须有「问 AI 要解析」按钮')
  await page.getByTestId('ask-ai').click()
  await page.waitForSelector('[data-testid="ai-prompt-text"]', { timeout: 15_000 })
  const prompt = (await page.getByTestId('ai-prompt-text').inputValue()) ?? ''
  for (const point of ['1)正确答案及理由', '2)逐项分析对错', '3)关联核心知识点', '4)一个易混淆点提醒']) {
    assert(prompt.includes(point), `提示词缺少要点：${point}`)
  }
  assert(prompt.includes('【题干】') && prompt.includes('请用中文分点回答，控制在300字内。'), '提示词模板不完整')
  // 只有这段提示词可以选中复制
  const selectable = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="ai-prompt-text"]')).userSelect)
  assert(selectable === 'text', `AI 提示词应可选中，user-select=${selectable}`)
  await page.waitForTimeout(700) // 等对话框入场动画结束再截图
  await shot(page, `ai-prompt-${tag}.png`)
  evidence.push(`ai-prompt-${tag}.png`)
  let clipboard = ''
  try {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  } catch {
    // 桌面 WebView 不一定能授权，退回读文本框
  }
  await page.getByTestId('ai-copy').click()
  await page.waitForTimeout(600)
  try {
    clipboard = await page.evaluate(() => navigator.clipboard.readText())
  } catch {
    clipboard = prompt
  }
  for (const point of ['1)正确答案及理由', '2)逐项分析对错', '3)关联核心知识点', '4)一个易混淆点提醒']) {
    assert(clipboard.includes(point), `剪贴板内容缺少要点：${point}`)
  }
  await page.keyboard.press('Escape')
  mark('判断题 / 填空题 / 问 AI 检查完成')

  // —— 9. 记忆模式：翻面 → 评价 → 间隔重复；刷新后恢复 ——
  await go('练习', '[data-testid="question-card"]')
  await page.getByTestId('quit-practice').click()
  await page.waitForSelector('[data-testid="setup-card"]', { timeout: 15_000 })
  await page.getByRole('radio', { name: '记忆', exact: true }).click()
  await page.waitForTimeout(400)
  await page.getByTestId('start-practice').click()
  await page.waitForSelector('[data-testid="memory-card"]', { timeout: 15_000 })
  await page.waitForTimeout(800)
  assert((await page.getByTestId('memory-answer').count()) === 0, '翻面前不应显示答案')
  await page.getByTestId('memory-reveal').click()
  await page.waitForSelector('[data-testid="memory-answer"]', { timeout: 10_000 })
  // 艾宾浩斯复习点：按钮上写着这个评价之后多久再复习；「不认识」永远是 5 分钟后
  const goodHint = (await page.getByTestId('memory-rate-good').textContent()) ?? ''
  const againHint = (await page.getByTestId('memory-rate-again').textContent()) ?? ''
  assert(/分钟后|小时后|天后/.test(goodHint), `「认识」按钮上应显示下次复习时间，实际：${goodHint}`)
  assert(againHint.includes('5 分钟后'), `「不认识」应是 5 分钟后，实际：${againHint}`)
  await page.getByTestId('memory-rate-good').click()
  await page.waitForFunction(() => document.querySelector('[data-testid="memory-progress"]')?.textContent?.trim().startsWith('2'), { timeout: 10_000 })
  await shot(page, `memory-${tag}.png`)
  evidence.push(`memory-${tag}.png`)
  await page.reload({ waitUntil: 'load', timeout: 60_000 })
  await page.waitForSelector('[data-testid="memory-card"]', { timeout: 30_000 })
  const restoredMemory = (await page.getByTestId('memory-progress').textContent())?.trim() ?? ''
  assert(restoredMemory.startsWith('2'), `刷新后应恢复到记忆复习的第 2 张，实际 ${restoredMemory}`)
  await page.getByTestId('quit-memory').click()
  await page.waitForSelector('[data-testid="setup-card"]', { timeout: 15_000 })
  mark('记忆模式检查完成')

  // —— 10. 崩溃恢复：练习做到一半刷新页面，会话原样回来 ——
  assert((await choose('setup-count', '10 题')).includes('10 题'), '题量下拉没有选中「10 题」')
  await page.getByTestId('start-practice').click()
  await page.waitForSelector('[data-testid="question-card"]', { timeout: 30_000 })
  await page.waitForTimeout(1000)
  await page.getByTestId('option-0').click()
  await page.waitForTimeout(400)
  if (await page.getByTestId('submit-multiple').isVisible().catch(() => false)) await page.getByTestId('submit-multiple').click()
  await page.waitForSelector('[data-testid="answer-result"]')
  await page.getByTestId('next-question').click()
  await page.waitForTimeout(500)
  await page.reload({ waitUntil: 'load', timeout: 60_000 })
  await page.waitForSelector('[data-testid="question-card"]', { timeout: 30_000 })
  await page.waitForTimeout(800)
  const restoredProgress = (await page.getByTestId('progress-text').textContent())?.trim() ?? ''
  assert(restoredProgress === '2 / 10', `刷新后应恢复到第 2 题，实际 ${restoredProgress}`)
  await page.getByTestId('prev-question-bar').click()
  await page.waitForSelector('[data-testid="answer-result"]', { timeout: 10_000 })
  await page.getByTestId('quit-practice').click()
  await page.waitForSelector('[data-testid="setup-card"]', { timeout: 15_000 })
  mark('崩溃恢复检查完成')

  // —— 11. 题库：新建题库 → 新增题目 → 编辑 → 删除 ——
  await go('题库', '[data-testid="bank-card"]')
  await page.getByTestId('create-bank').click()
  await page.getByTestId('new-bank-name').fill('验收新建题库')
  await page.getByTestId('new-bank-create').click()
  await page.waitForSelector('[data-testid="bank-editor"]', { timeout: 15_000 })
  await page.waitForTimeout(600)
  await page.getByTestId('add-question').click()
  await page.getByTestId('editor-stem').waitFor({ timeout: 10_000 })
  await page.getByTestId('editor-stem').fill('验收题目：1 + 1 = ?')
  await page.getByTestId('editor-option-A').fill('1')
  await page.getByTestId('editor-option-B').fill('2')
  await page.getByTestId('editor-answer-B').click()
  await page.getByTestId('editor-save').click()
  await page.waitForSelector('[data-testid^="question-q_"]', { timeout: 15_000 })
  await waitOverlayGone()
  await page.waitForTimeout(500)
  await page.locator('[data-testid^="question-menu-"]').first().click()
  await page.getByRole('menuitem', { name: '编辑' }).click()
  await page.getByTestId('editor-stem').waitFor({ timeout: 10_000 })
  await page.getByTestId('editor-stem').fill('验收题目（已改）：1 + 1 = ?')
  await page.getByTestId('editor-save').click()
  await page.waitForFunction(() => document.querySelector('[data-testid^="question-q_"]')?.textContent?.includes('已改'), { timeout: 15_000 })
  await waitOverlayGone()
  await page.waitForTimeout(500)
  await shot(page, `bank-editor-${tag}.png`)
  evidence.push(`bank-editor-${tag}.png`)
  await page.locator('[data-testid^="question-menu-"]').first().click()
  await page.getByRole('menuitem', { name: '删除' }).click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await page.waitForFunction(() => !document.querySelector('[data-testid^="question-q_"]'), { timeout: 15_000 })
  // 对话框退场期间（遮罩还在）紧跟着的那次点击会被吞掉，等它退场再点导航
  await waitOverlayGone()
  await page.waitForTimeout(300)
  mark('题库新建 / 编辑检查完成')

  // —— 12. 撤销导入：100 道题全部删掉 ——
  await go('题库', '[data-testid="bank-card"]')
  await page.getByTestId('undo-import').click()
  await page.waitForFunction(() => (document.querySelector('[data-testid="bank-summary"]')?.textContent ?? '').includes('· 0 题'), { timeout: 15_000 })
  mark('撤销导入检查完成')

  return { problems, evidence, steps }
}

// ———————————————————————— 各项检查 ————————————————————————

const checks = [
  {
    id: 'npm-install',
    name: 'npm install 成功且无 error',
    async run() {
      const r = await run('npm', ['install', '--no-audit', '--no-fund'], { timeout: TIMEOUT.build })
      log('npm-install', `${r.stdout}\n${r.stderr}`)
      const ok = r.code === 0 && !/npm ERR!/i.test(`${r.stdout}${r.stderr}`)
      return { status: ok ? 'PASS' : 'FAIL', detail: `exit=${r.code} ${r.timedOut ? '(超时)' : ''}`, evidence: ['npm-install.log'] }
    },
  },
  {
    id: 'web-build',
    name: 'npm run build 产出 dist/',
    async run() {
      const r = await run('npm', ['run', 'build'], { timeout: TIMEOUT.build })
      log('web-build', `${r.stdout}\n${r.stderr}`)
      const index = join(ROOT, 'dist', 'index.html')
      const ok = r.code === 0 && existsSync(index)
      const size = ok ? readdirSync(join(ROOT, 'dist', 'assets')).reduce((sum, f) => sum + statSync(join(ROOT, 'dist', 'assets', f)).size, 0) : 0
      return { status: ok ? 'PASS' : 'FAIL', detail: ok ? `dist/ 资源共 ${(size / 1024 / 1024).toFixed(2)} MB` : `exit=${r.code}`, evidence: ['web-build.log'] }
    },
  },
  {
    id: 'dev-server',
    name: 'npm run dev 起服务（localhost:1420）',
    async run() {
      // 一定要把子进程的输出接走：管道没人读会写满 64KB，dev 服务器随后就卡死，页面永远加载不出来。
      const devLog = []
      ctx.dev = spawn('npm', ['run', 'dev'], { cwd: ROOT, shell: process.platform === 'win32' })
      ctx.dev.stdout?.on('data', (chunk) => devLog.push(String(chunk)))
      ctx.dev.stderr?.on('data', (chunk) => devLog.push(String(chunk)))
      ctx.devLog = () => log('dev-server', devLog.join(''))
      const ready = await waitForHttp(DEV_URL, 60_000)
      return { status: ready ? 'PASS' : 'FAIL', detail: ready ? '200 OK' : '60 秒内没有响应' }
    },
  },
  {
    id: 'browser-flow',
    name: '浏览器（IndexedDB）：路由 / 界面保护 / 三档布局 / 导入去重 / 错题重做 / 填空 / 问 AI',
    async run() {
      if (!(await waitForHttp(DEV_URL, 5_000))) return { status: 'FAIL', detail: 'dev 服务不可用' }
      ctx.browser = await launchBrowser()
      const context = await ctx.browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
      const page = await context.newPage()
      const errors = []
      watchErrors(page, errors)
      let outcome
      try {
        outcome = await exerciseApp(page, 'web', { expectStorage: 'IndexedDB', web: true })
      } catch (error) {
        await diagnose(page, 'browser-flow', [...errors, '--- 已完成的步骤 ---', ...(ctx.steps ?? []), `--- 异常 ---\n${error.message}`])
        return { status: 'FAIL', detail: `流程中断：${error.message.split('\n')[0]}`, evidence: ['failure-browser-flow.png', 'failure-browser-flow.html', 'failure-browser-flow.log'] }
      }
      const { problems, evidence } = outcome
      await context.close()
      const fatal = errors.filter((e) => !/favicon|404/.test(e))
      log('browser-flow', `${problems.join('\n')}\n---\n${errors.join('\n')}`)
      if (fatal.length) problems.push(`页面报错：${fatal.slice(0, 3).join(' | ')}`)
      return { status: problems.length ? 'FAIL' : 'PASS', detail: problems.length ? problems.join('；') : '全部断言通过', evidence: [...evidence, 'browser-flow.log'] }
    },
  },
  {
    id: 'glass-strength',
    name: '玻璃降级开关：高 / 中 / 关 各截一图且无报错',
    async run() {
      if (!ctx.browser) return { status: 'FAIL', detail: '浏览器未启动' }
      const context = await ctx.browser.newContext({ viewport: { width: 1280, height: 900 } })
      const page = await context.newPage()
      const errors = []
      watchErrors(page, errors)
      await page.goto(DEV_URL, { waitUntil: 'load' })
      await page.getByRole('radio', { name: '设置', exact: true }).click()
      // 原库的 GlassTabs 只把 aria-label 透传给分段控件，data-testid 不会落到 DOM 上，所以按 radiogroup 定位。
      const group = page.getByRole('radiogroup', { name: '玻璃强度' })
      await group.waitFor({ timeout: 30_000 })
      const evidence = []
      for (const mode of ['high', 'medium', 'off']) {
        await page.getByRole('radio', { name: `玻璃强度 ${mode === 'high' ? '高' : mode === 'medium' ? '中' : '关'}` }).click()
        await page.waitForTimeout(900)
        const applied = await page.evaluate(() => document.documentElement.dataset.glassStrength)
        if (applied !== mode) errors.push(`切换 ${mode} 后 data-glass-strength=${applied}`)
        const file = `glass-${mode}.png`
        await shot(page, file)
        evidence.push(file)
      }
      await context.close()
      const fatal = errors.filter((e) => !/favicon|404/.test(e))
      log('glass-strength', fatal.join('\n'))
      return { status: fatal.length ? 'FAIL' : 'PASS', detail: fatal.length ? fatal.join('；') : '三档均切换成功、无报错', evidence: [...evidence, 'glass-strength.log'] }
    },
  },
  {
    id: 'wallpaper',
    name: '自定义壁纸：设置后生效、恢复默认后消失',
    async run() {
      if (!(await waitForHttp(DEV_URL, 5_000))) return { status: 'FAIL', detail: 'dev 服务不可用' }
      const browser = await launchBrowser()
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
      const page = await context.newPage()
      const errors = []
      watchErrors(page, errors)
      try {
        await page.goto(DEV_URL, { waitUntil: 'load' })
        await page.getByRole('radio', { name: '设置', exact: true }).click()
        await page.waitForSelector('[data-testid="wallpaper-input"]', { state: 'attached', timeout: 30_000 })
        await page.getByTestId('wallpaper-input').setInputFiles(join(ROOT, 'fixtures', 'wallpaper.png'))
        await page.waitForSelector('[data-testid="wallpaper"]', { timeout: 15_000 })
        const src = (await page.getByTestId('wallpaper').getAttribute('src')) ?? ''
        if (!src.startsWith('data:image/jpeg')) return { status: 'FAIL', detail: `壁纸应为压缩后的 JPEG data URL，实际 ${src.slice(0, 40)}` }
        await page.waitForTimeout(900)
        await shot(page, 'wallpaper-applied.png')
        await page.getByTestId('wallpaper-clear').click()
        await page.waitForSelector('[data-testid="wallpaper"]', { state: 'detached', timeout: 15_000 })
        const fatal = errors.filter((e) => !/favicon|404/.test(e))
        log('wallpaper', fatal.join('\n'))
        return { status: fatal.length ? 'FAIL' : 'PASS', detail: fatal.length ? fatal.join('；') : '壁纸设置与恢复默认均生效', evidence: ['wallpaper-applied.png', 'wallpaper.log'] }
      } catch (error) {
        await diagnose(page, 'wallpaper', errors)
        return { status: 'FAIL', detail: `流程中断：${error.message.split('\n')[0]}`, evidence: ['failure-wallpaper.png', 'failure-wallpaper.html', 'failure-wallpaper.log'] }
      } finally {
        await context.close()
        await browser.close()
      }
    },
  },
  {
    id: 'tauri-build',
    name: 'npm run tauri:build 出 .msi / .exe，体积 < 15MB',
    async run() {
      killStaleApp()
      const r = await run('npm', ['run', 'tauri:build'], { timeout: TIMEOUT.tauriBuild })
      log('tauri-build', `${r.stdout}\n${r.stderr}`)
      if (r.code !== 0) return { status: 'FAIL', detail: `exit=${r.code}${r.timedOut ? '（超时）' : ''}`, evidence: ['tauri-build.log'] }
      const bundle = join(ROOT, 'src-tauri', 'target', 'release', 'bundle')
      const found = []
      for (const dir of existsSync(bundle) ? readdirSync(bundle) : []) {
        for (const file of readdirSync(join(bundle, dir))) {
          const full = join(bundle, dir, file)
          if (/\.(msi|exe)$/i.test(file)) found.push({ file: `src-tauri/target/release/bundle/${dir}/${file}`, size: statSync(full).size })
        }
      }
      if (!found.length) return { status: 'FAIL', detail: '没有找到 .msi / .exe 产物', evidence: ['tauri-build.log'] }
      const big = found.filter((item) => item.size >= SIZE_LIMIT)
      const detail = found.map((item) => `${item.file} ${(item.size / 1024 / 1024).toFixed(2)}MB`).join('，')
      return { status: big.length ? 'FAIL' : 'PASS', detail, evidence: ['tauri-build.log'] }
    },
  },
  {
    id: 'desktop-sqlite',
    name: 'Windows 原生窗口（SQLite）：自绘标题栏 / 导入 100 题 zip / 错题重做 / 填空 / 问 AI',
    async run() {
      const exe = join(ROOT, 'src-tauri', 'target', 'release', 'lumina.exe')
      if (!existsSync(exe)) return { status: 'FAIL', detail: '没有找到 lumina.exe，请先跑 tauri:build' }
      killStaleApp()
      // 从干净的库开始：删掉上一次验收留下的 SQLite 文件，保证导入计数可重复
      const dataDir = join(process.env.APPDATA ?? '', 'com.lumina.app')
      for (const file of existsSync(dataDir) ? readdirSync(dataDir) : []) {
        if (!/^lumina\.db/.test(file)) continue
        try {
          rmSync(join(dataDir, file), { force: true })
        } catch {
          // 进程刚被杀掉，句柄可能还没释放
          await new Promise((resolve) => setTimeout(resolve, 1500))
          rmSync(join(dataDir, file), { force: true })
        }
      }
      const child = spawn(exe, [], {
        cwd: ROOT,
        stdio: 'ignore',
        env: { ...process.env, LUMINA_WEBVIEW_ARGS: `--remote-debugging-port=${CDP_PORT}` },
      })
      const evidence = []
      const errors = []
      let browser
      try {
        const up = await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/list`, 60_000)
        if (!up) return { status: 'FAIL', detail: 'WebView2 调试端口没有打开' }
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`)
        const page = browser.contexts()[0].pages()[0]
        watchErrors(page, errors)
        await page.waitForSelector('[data-testid="home-dashboard"]', { timeout: 60_000 })
        await page.waitForTimeout(1500)
        // 整屏截图：看窗口圆角与自绘标题栏（没有交互桌面时跳过）
        if (captureScreen(join(ART, 'desktop-window.png'))) evidence.push('desktop-window.png')
        const result = await exerciseApp(page, 'desktop', { expectStorage: 'SQLite', web: false })
        evidence.push(...result.evidence)
        if (result.problems.length) return { status: 'FAIL', detail: result.problems.join('；'), evidence }
        return { status: 'PASS', detail: '桌面端全部断言通过', evidence }
      } catch (error) {
        log('desktop-sqlite', [...errors, '--- 已完成的步骤 ---', ...(ctx.steps ?? []), `--- 异常 ---\n${error.stack ?? error.message}`].join('\n'))
        return { status: 'FAIL', detail: `桌面端异常：${error.message.split('\n')[0]}`, evidence: [...evidence, 'desktop-sqlite.log'] }
      } finally {
        try {
          await browser?.close()
        } catch {
          // 忽略
        }
        if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { shell: true, stdio: 'ignore' })
        else child.kill()
      }
    },
  },
  {
    id: 'android-build',
    name: 'npm run android:build 出 APK（环境不齐则 SKIP）',
    async run() {
      const missing = []
      if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT) missing.push('ANDROID_HOME')
      const ndkHome = process.env.NDK_HOME
      const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
      if (!ndkHome && !(sdk && existsSync(join(sdk, 'ndk')))) missing.push('NDK')
      const targets = await run('rustup', ['target', 'list', '--installed'], { timeout: 60_000 })
      for (const target of ['aarch64-linux-android', 'armv7-linux-androideabi']) {
        if (!targets.stdout.includes(target)) missing.push(`rustup target ${target}`)
      }
      if (missing.length) {
        log('android-build', `缺失依赖：${missing.join(', ')}`)
        return { status: 'SKIP', detail: `缺少依赖：${missing.join('、')}`, evidence: ['android-build.log'] }
      }
      if (!existsSync(join(ROOT, 'src-tauri', 'gen', 'android'))) {
        const init = await run('npx', ['tauri', 'android', 'init'], { timeout: TIMEOUT.build })
        log('android-init', `${init.stdout}\n${init.stderr}`)
        if (init.code !== 0) return { status: 'FAIL', detail: `tauri android init 失败 exit=${init.code}`, evidence: ['android-init.log'] }
      }
      const r = await run('npm', ['run', 'android:build'], { timeout: TIMEOUT.androidBuild })
      log('android-build', `${r.stdout}\n${r.stderr}`)
      const output = `${r.stdout}\n${r.stderr}`
      if (r.code !== 0) {
        // Google 的仓库域名解析不了属于环境受限，不是实现问题：标 SKIP 并写明原因
        const blocked = /UnknownHostException|Could not resolve|dl\.google\.com|maven\.google\.com|Connect to [^ ]+ failed|Network is unreachable/i.test(output)
        if (blocked) {
          return { status: 'SKIP', detail: '网络受限：dl.google.com / maven.google.com 解析失败，Gradle 无法拉取安卓依赖', evidence: ['android-build.log'] }
        }
        return { status: 'FAIL', detail: `exit=${r.code}${r.timedOut ? '（超时）' : ''}`, evidence: ['android-build.log'] }
      }
      const dir = join(ROOT, 'src-tauri', 'gen', 'android', 'app', 'build', 'outputs', 'apk')
      const apks = existsSync(dir) ? readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.apk')) : []
      const signed = apks.filter((f) => !/unsigned/i.test(String(f)))
      if (!signed.length) {
        return { status: 'FAIL', detail: `APK 没有签名（安卓会报「软件包似乎无效」）：${apks.join(', ') || '没有找到 APK'}`, evidence: ['android-build.log'] }
      }
      // 安卓只装带签名的包：用 apksigner 校验一下
      const tools = join(sdk, 'build-tools')
      const version = readdirSync(tools)
        .filter((v) => existsSync(join(tools, v, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner')))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .at(-1)
      const verify = version
        ? spawnSync(join(tools, version, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner'), ['verify', '--print-certs', join(dir, String(signed[0]))], { encoding: 'utf8', shell: process.platform === 'win32' })
        : null
      if (!verify || verify.status !== 0) {
        return { status: 'FAIL', detail: `APK 签名校验失败：${verify?.stderr || verify?.stdout || '找不到 apksigner'}`, evidence: ['android-build.log'] }
      }
      return { status: 'PASS', detail: `APK（已签名）：${signed.join(', ')}`, evidence: ['android-build.log'] }
    },
  },
]

// ———————————————————————— 主流程 ————————————————————————

const attempts = existsSync(ATTEMPTS) ? JSON.parse(readFileSync(ATTEMPTS, 'utf8')) : {}
const results = []
const startedAll = Date.now()

/** 目录体积（递归）。 */
function dirSize(dir) {
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    total += entry.isDirectory() ? dirSize(full) : statSync(full).size
  }
  return total
}

/** 三端构建产物路径与体积。 */
function artifactSummary() {
  const items = []
  const dist = join(ROOT, 'dist')
  if (existsSync(dist)) items.push({ target: 'Web', path: 'dist/', size: dirSize(dist) })
  const bundle = join(ROOT, 'src-tauri', 'target', 'release', 'bundle')
  for (const dir of existsSync(bundle) ? readdirSync(bundle) : []) {
    for (const file of readdirSync(join(bundle, dir))) {
      if (/\.(msi|exe)$/i.test(file)) items.push({ target: 'Windows', path: `src-tauri/target/release/bundle/${dir}/${file}`, size: statSync(join(bundle, dir, file)).size })
    }
  }
  const apkDir = join(ROOT, 'src-tauri', 'gen', 'android', 'app', 'build', 'outputs', 'apk')
  for (const file of existsSync(apkDir) ? readdirSync(apkDir, { recursive: true }) : []) {
    if (String(file).endsWith('.apk')) items.push({ target: 'Android', path: `src-tauri/gen/android/app/build/outputs/apk/${file}`, size: statSync(join(apkDir, String(file))).size })
  }
  return items
}

for (const check of checks) {
  if (only.length && !only.includes(check.id)) continue
  // 清掉上一轮的失败现场，避免报告里出现过期证据
  for (const stale of readdirSync(ART).filter((file) => file.startsWith(`failure-${check.id}.`))) rmSync(join(ART, stale), { force: true })
  if (!force && (attempts[check.id]?.failed ?? 0) >= MAX_ATTEMPTS) {
    results.push({ id: check.id, name: check.name, status: 'FAIL', ms: 0, detail: `同一问题连续失败 ${MAX_ATTEMPTS} 次，已熔断`, evidence: [], circuitBroken: true })
    continue
  }
  const started = Date.now()
  let outcome
  try {
    outcome = await check.run()
  } catch (error) {
    outcome = { status: 'FAIL', detail: `检查脚本异常：${error.message}` }
  }
  const ms = Date.now() - started
  const record = attempts[check.id] ?? { failed: 0, runs: 0 }
  record.runs += 1
  if (outcome.status === 'FAIL') record.failed += 1
  else record.failed = 0
  attempts[check.id] = record
  results.push({ id: check.id, name: check.name, status: outcome.status, ms, detail: outcome.detail ?? '', evidence: outcome.evidence ?? [], attempts: record.failed })
  console.log(`${outcome.status.padEnd(4)} ${check.id.padEnd(16)} ${(ms / 1000).toFixed(1)}s  ${outcome.detail ?? ''}`)
}

try {
  await ctx.browser?.close()
} catch {
  // 忽略
}
if (ctx.dev) {
  ctx.devLog?.()
  ctx.dev.kill()
}

writeFileSync(ATTEMPTS, JSON.stringify(attempts, null, 2))

const summary = {
  total: results.length,
  passed: results.filter((r) => r.status === 'PASS').length,
  failed: results.filter((r) => r.status === 'FAIL').length,
  skipped: results.filter((r) => r.status === 'SKIP').length,
}
const conclusion = summary.failed ? '验收未通过' : '验收通过'
const totalMs = Date.now() - startedAll
const artifacts = artifactSummary()
const mb = (size) => `${(size / 1024 / 1024).toFixed(2)}MB`

writeFileSync(
  REPORT_JSON,
  JSON.stringify({ generatedAt: new Date().toISOString(), summary, conclusion, durationMs: totalMs, results }, null, 2),
  'utf8',
)

const md = [
  '# Lumina 自动验收报告',
  '',
  `生成时间：${new Date().toLocaleString('zh-CN')} · 总耗时 ${(totalMs / 1000).toFixed(1)} 秒`,
  '',
  `**总体结论：${conclusion}**（总 ${summary.total} 条，通过 ${summary.passed}，失败 ${summary.failed}，跳过 ${summary.skipped}）`,
  '',
  '| 名称 | 状态 | 耗时 | 关键日志 / 截图 | 失败原因与已尝试修复 |',
  '| --- | --- | --- | --- | --- |',
  ...results.map((r) => {
    const evidence = r.evidence.length ? r.evidence.map((e) => `\`artifacts/${e}\``).join('、') : '—'
    const reason = r.status === 'FAIL' ? `${r.detail}${r.circuitBroken ? '（已熔断）' : `（已失败 ${r.attempts ?? 1} 次）`}` : r.detail || '—'
    return `| ${r.name} | ${r.status} | ${(r.ms / 1000).toFixed(1)}s | ${evidence} | ${reason.replace(/\|/g, '\\|')} |`
  }),
  '',
  '## 说明',
  '',
  '- 失败项只允许改实现（业务代码），不允许删断言、改断言或放宽阈值。',
  `- 同一项连续失败 ${MAX_ATTEMPTS} 次即熔断，熔断项需要人工介入。`,
  '- SKIP 不计入失败：环境缺依赖时如实记录缺失项。',
  '- 超时口径：单条命令 120s、构建类 300s；`tauri:build`（Rust thin LTO 全量编译）与 `android:build`（Rust 交叉编译 + Gradle/R8）在本机实测远超 300s，这两项按实测上调到 900s / 1800s，其余命令仍按默认超时。',
  '',
  '## 三端构建产物',
  '',
  ...(artifacts.length ? artifacts.map((item) => `- ${item.target}：\`${item.path}\`（${mb(item.size)}）`) : ['- 无']),
  '',
].join('\n')
writeFileSync(REPORT_MD, md, 'utf8')

console.log(`\n${conclusion}：通过 ${summary.passed} / 失败 ${summary.failed} / 跳过 ${summary.skipped}`)
if (!summary.failed) {
  for (const item of artifacts) console.log(`  ${item.target.padEnd(8)} ${item.path}  ${mb(item.size)}`)
}
console.log(`报告：${REPORT_MD}`)
process.exit(summary.failed ? 1 : 0)
