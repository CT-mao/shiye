// Run a Gradle task in app/android (default: assembleDebug). Uses gradlew.bat on Windows, ./gradlew elsewhere.
//   node scripts/android-build.mjs [task...]
// Requires JAVA_HOME (JDK 21) and ANDROID_HOME / ANDROID_SDK_ROOT pointing at an Android SDK with platform 37 + build-tools 37.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const ANDROID = join(APP, 'android')
const tasks = process.argv.slice(2).filter((a) => !a.startsWith('--'))
if (!tasks.length) tasks.push('assembleDebug')

if (!existsSync(ANDROID)) {
  console.error('app/android not found — run `npx cap add android` first')
  process.exit(1)
}
const win = process.platform === 'win32'
const gradlew = join(ANDROID, win ? 'gradlew.bat' : 'gradlew')
if (!existsSync(gradlew)) {
  console.error('gradlew not found in app/android')
  process.exit(1)
}
if (!process.env.ANDROID_HOME && process.env.ANDROID_SDK_ROOT) process.env.ANDROID_HOME = process.env.ANDROID_SDK_ROOT
if (!process.env.JAVA_HOME) {
  const jdk = 'C:\\Program Files\\Microsoft\\jdk-21.0.9.10-hotspot'
  if (existsSync(jdk)) process.env.JAVA_HOME = jdk
}
const INIT = join(ANDROID, 'gradle', 'mirrors.init.gradle') // maven mirrors (see the file's comment)

const r = spawnSync(
  gradlew,
  [...tasks, '--console=plain', ...(existsSync(INIT) ? ['-I', INIT] : [])],
  { cwd: ANDROID, stdio: 'inherit', shell: win, env: process.env },
)
process.exit(r.status ?? 1)
