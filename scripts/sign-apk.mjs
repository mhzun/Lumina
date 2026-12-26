// 给安卓 release APK 签名。安卓只装带签名的包，没有签名会报「软件包似乎无效 / 缺乏开发者证书」。
//
//   node scripts/sign-apk.mjs            （npm run android:build 结束后会自动跑）
//
// 密钥在 keys/lumina-release.jks，口令写在 keys/keystore.properties；两者都没有时用 keytool 生成一把。
// 这把密钥决定以后能不能覆盖安装升级，务必把 keys/ 目录备份好（它已被 .gitignore 忽略）。
// 证书的 CN 默认是 Lumina，可用环境变量 LUMINA_SIGN_CN 指定。
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const KEYS = join(ROOT, 'keys')
const STORE = join(KEYS, 'lumina-release.jks')
const PROPS = join(KEYS, 'keystore.properties')
const ALIAS = 'lumina'
const CN = process.env.LUMINA_SIGN_CN || 'Lumina'
const APK_ROOT = join(ROOT, 'src-tauri', 'gen', 'android', 'app', 'build', 'outputs', 'apk')
const isWin = process.platform === 'win32'

function run(cmd, args) {
  // Windows 上的 apksigner 是 .bat，要经 cmd 启动
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell: isWin && /\.(bat|cmd)$/i.test(cmd) })
  if (r.status !== 0) {
    console.error(r.stdout, r.stderr, r.error?.message)
    throw new Error(`${cmd} 失败（exit ${r.status}）`)
  }
  return r.stdout
}

/** ANDROID_HOME/build-tools 里最新版本的某个工具。 */
function buildTool(name) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
  if (!sdk) throw new Error('未设置 ANDROID_HOME，找不到 build-tools')
  const dir = join(sdk, 'build-tools')
  const versions = readdirSync(dir)
    .filter((version) => existsSync(join(dir, version, name)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  if (!versions.length) throw new Error(`${dir} 里没有 ${name}`)
  return join(dir, versions.at(-1), name)
}

function readProps() {
  const props = Object.fromEntries(
    readFileSync(PROPS, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.includes('='))
      .map((line) => {
        const i = line.indexOf('=')
        return [line.slice(0, i).trim(), line.slice(i + 1).trim()]
      }),
  )
  return { storePassword: props.storePassword, keyAlias: props.keyAlias || ALIAS, keyPassword: props.keyPassword || props.storePassword }
}

function ensureKeystore() {
  if (existsSync(STORE) && existsSync(PROPS)) return readProps()
  mkdirSync(KEYS, { recursive: true })
  const password = process.env.LUMINA_KEYSTORE_PASSWORD || randomBytes(18).toString('base64url')
  const keytool = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', isWin ? 'keytool.exe' : 'keytool') : 'keytool'
  run(keytool, [
    '-genkeypair',
    '-v',
    '-keystore',
    STORE,
    '-storetype',
    'PKCS12',
    '-keyalg',
    'RSA',
    '-keysize',
    '2048',
    '-validity',
    '10000',
    '-alias',
    ALIAS,
    '-storepass',
    password,
    '-keypass',
    password,
    '-dname',
    `CN=${CN}, OU=Lumina, O=Lumina, C=CN`,
  ])
  writeFileSync(PROPS, `storeFile=lumina-release.jks\nstorePassword=${password}\nkeyAlias=${ALIAS}\nkeyPassword=${password}\n`, 'utf8')
  console.log(`已生成签名密钥：${STORE}\n口令写在：${PROPS}\n这把密钥决定以后能否覆盖升级，请把 keys/ 目录备份好。`)
  return { storePassword: password, keyAlias: ALIAS, keyPassword: password }
}

function listApks(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    return entry.isDirectory() ? listApks(full) : entry.name.endsWith('.apk') ? [full] : []
  })
}

const apks = listApks(APK_ROOT)
const unsigned = apks.filter((file) => /-unsigned\.apk$/.test(file))
const candidates = unsigned.length ? unsigned : apks
if (!candidates.length) throw new Error(`${APK_ROOT} 里没有 APK，请先跑 npm run android:build`)
const input = candidates.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
const output = input.replace(/-unsigned\.apk$/, '.apk')

const { storePassword, keyAlias, keyPassword } = ensureKeystore()
const zipalign = buildTool(isWin ? 'zipalign.exe' : 'zipalign')
const apksigner = buildTool(isWin ? 'apksigner.bat' : 'apksigner')
const aligned = `${input}.aligned.apk`

run(zipalign, ['-p', '-f', '4', input, aligned])
run(apksigner, [
  'sign',
  '--ks',
  STORE,
  '--ks-key-alias',
  keyAlias,
  '--ks-pass',
  `pass:${storePassword}`,
  '--key-pass',
  `pass:${keyPassword}`,
  '--v1-signing-enabled',
  'true',
  '--v2-signing-enabled',
  'true',
  '--v3-signing-enabled',
  'true',
  '--out',
  output,
  aligned,
])
rmSync(aligned, { force: true })

const verified = run(apksigner, ['verify', '--print-certs', output])
console.log(verified.trim())
console.log(`已签名：${output}（${(statSync(output).size / 1024 / 1024).toFixed(2)} MB）`)
