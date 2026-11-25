#!/usr/bin/env node
// Builds Android and iOS at the same time. Works on Windows and macOS.
//
//   Android: local Gradle bundleRelease (default)
//            or EAS cloud build with --android-cloud
//   iOS:     EAS cloud build, production profile
//
// Usage (from mobile-app):
//   npm run build:all
//   npm run build:all -- --android-cloud     # Android in EAS too (no JDK needed)
//   npm run build:all -- --no-clear-cache
//   npm run build:all -- --skip-ios | --skip-android

const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = new Set(process.argv.slice(2));
const isWin = process.platform === 'win32';
const mobileDir = path.resolve(__dirname, '..');
const androidDir = path.join(mobileDir, 'android');
const logFile = path.join(androidDir, 'build', 'build-all-android.log');
const aabPath = path.join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');

const skipIos = args.has('--skip-ios');
const skipAndroid = args.has('--skip-android');
const androidCloud = args.has('--android-cloud');
const clearCache = !args.has('--no-clear-cache');

function findJavaHome() {
  const candidates = isWin
    ? ['C:\\Program Files\\Android\\Android Studio\\jbr']
    : [
        '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
        '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
        '/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
      ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  if (process.env.JAVA_HOME && fs.existsSync(process.env.JAVA_HOME)) return process.env.JAVA_HOME;
  if (!isWin) {
    try {
      return execFileSync('/usr/libexec/java_home', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {}
  }
  return null;
}

function run(cmd, cmdArgs, opts) {
  return new Promise((resolve) => {
    const child = spawn(cmd, cmdArgs, { shell: isWin, ...opts });
    child.on('error', (err) => {
      console.error(`Failed to start ${cmd}: ${err.message}`);
      resolve(1);
    });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

function easBuild(platform) {
  const easArgs = ['eas-cli', 'build', '--platform', platform, '--profile', 'production'];
  if (clearCache) easArgs.push('--clear-cache');
  console.log(`> npx ${easArgs.join(' ')}`);
  return run('npx', easArgs, { cwd: mobileDir, stdio: 'inherit' });
}

function androidLocalBuild() {
  const javaHome = findJavaHome();
  if (!javaHome) {
    console.error(
      'Android: JDK not found. Install Android Studio (it ships a JDK) or set JAVA_HOME,\n' +
        '         or build Android in the cloud: npm run build:all -- --android-cloud'
    );
    return Promise.resolve(1);
  }

  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.openSync(logFile, 'w');
  const env = {
    ...process.env,
    JAVA_HOME: javaHome,
    PATH: path.join(javaHome, 'bin') + path.delimiter + process.env.PATH,
    NODE_ENV: 'production',
  };
  if (!env.ANDROID_HOME) {
    const sdk = isWin
      ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk')
      : path.join(require('os').homedir(), 'Library', 'Android', 'sdk');
    if (fs.existsSync(sdk)) env.ANDROID_HOME = sdk;
  }
  const gradlew = isWin ? 'gradlew.bat' : './gradlew';

  console.log(`Android: gradle bundleRelease started (JDK: ${javaHome})`);
  console.log(`Android: log -> ${logFile}`);
  return run(gradlew, ['bundleRelease'], { cwd: androidDir, env, stdio: ['ignore', log, log] }).then((code) => {
    fs.closeSync(log);
    if (code !== 0) {
      const tail = fs.readFileSync(logFile, 'utf8').split(/\r?\n/).slice(-40).join('\n');
      console.error(`\n----- Android log (last 40 lines) -----\n${tail}\n---------------------------------------`);
    }
    return code;
  });
}

async function main() {
  const results = {};

  if (androidCloud && !skipAndroid && !skipIos) {
    // One EAS command queues both platforms; they build in parallel in the cloud.
    const code = await easBuild('all');
    results['Android + iOS (EAS)'] = code;
  } else {
    const jobs = [];
    // Gradle output goes to a log file so EAS keeps the terminal for its prompts.
    if (!skipAndroid) {
      const p = androidCloud ? easBuild('android') : androidLocalBuild();
      jobs.push(p.then((code) => (results[androidCloud ? 'Android (EAS)' : 'Android'] = code)));
    }
    if (!skipIos) {
      jobs.push(easBuild('ios').then((code) => (results['iOS (EAS)'] = code)));
    }
    await Promise.all(jobs);
  }

  console.log('\n===== Build summary =====');
  for (const [name, code] of Object.entries(results)) {
    let line = `${name}: ${code === 0 ? 'OK' : `FAILED (exit ${code})`}`;
    if (name === 'Android' && code === 0) line += ` -> ${aabPath}`;
    console.log(line);
  }
  process.exit(Object.values(results).every((c) => c === 0) ? 0 : 1);
}

main();
