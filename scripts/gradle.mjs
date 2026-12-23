// Runs the Android Gradle wrapper with JDK 21 and the user-level SDK, without needing global env vars.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const env = { ...process.env };
const msJdks = 'C:\\Program Files\\Microsoft';
if (!env.JAVA_HOME && fs.existsSync(msJdks)) {
  const jdk = fs.readdirSync(msJdks).filter((d) => d.startsWith('jdk-21')).sort().pop();
  if (jdk) env.JAVA_HOME = path.join(msJdks, jdk);
}
env.ANDROID_HOME ??= path.join(os.homedir(), 'Android', 'Sdk');

const isWin = process.platform === 'win32';
const res = spawnSync(isWin ? '.\\gradlew.bat' : './gradlew', process.argv.slice(2), {
  cwd: path.resolve('android'),
  env,
  stdio: 'inherit',
  shell: isWin,
});
process.exit(res.status ?? 1);
