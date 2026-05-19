'use strict';
/**
 * bunkatukun.js の生成器
 * 全ソースを読み込み、ユニバーサルなワンファイルランチャーを出力する
 */
const fs   = require('fs');
const path = require('path');

const SRC_BASE = '/home/taise/projects/win-organizer';
const OUT_FILE = '/home/taise/homework/bunkatukun.js';

const FILE_LIST = [
    'package.json',
    'binding.gyp',
    'index.js',
    'src/layouts/presets.js',
    'src/core/paginator.js',
    'src/core/autostart.js',
    'src/core/config.js',
    'src/core/orchestrator.js',
    'src/native/addon_shared.h',
    'src/native/addon_entry.cpp',
    'src/native/window_manager.cpp',
    'src/native/win32_hooks.cpp',
    'src/native/overlay.cpp',
    'src/native/settings_win.cpp',
];

// JSON.stringify で完全エスケープしてオブジェクトリテラルを生成
let sourcesBlock = 'const SOURCES = {\n';
for (const f of FILE_LIST) {
    const content = fs.readFileSync(path.join(SRC_BASE, f), 'utf8');
    sourcesBlock += '  ' + JSON.stringify(f) + ': ' + JSON.stringify(content) + ',\n';
}
sourcesBlock += '};\n';

// ─── bunkatukun.js 本体（文字列結合で記述→エスケープ問題なし）───────────────
const parts = [];

parts.push("'use strict';");
parts.push("/**");
parts.push(" * bunkatukun.js  ─  Win Organizer ユニバーサルランチャー");
parts.push(" * ─────────────────────────────────────────────────────────");
parts.push(" * 動作環境 : Windows PowerShell / cmd  または  WSL: Ubuntu");
parts.push(" * 使い方   : node bunkatukun.js");
parts.push(" *");
parts.push(" * 初回  … ファイル展開 → npm install → C++ ビルド → 起動");
parts.push(" * 2回目 … 差分ファイルのみ更新 → 必要ならビルド → 起動");
parts.push(" *");
parts.push(" * インストール先（自動解決・変更可能）:");
parts.push(" *   Windows : %LOCALAPPDATA%\\win-organizer");
parts.push(" *   上書き  : 環境変数 WIN_ORGANIZER_PATH で任意パスを指定");
parts.push(" */");
parts.push("");
parts.push("const fs   = require('fs');");
parts.push("const path = require('path');");
parts.push("const os   = require('os');");
parts.push("const { spawnSync } = require('child_process');");
parts.push("");

// ─ 環境検出 ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  環境検出");
parts.push("// ════════════════════════════════════════════════════════");
parts.push("const ENV = (function () {");
parts.push("  if (process.platform === 'win32') return 'windows';");
parts.push("  try {");
parts.push("    const v = fs.readFileSync('/proc/version', 'utf8').toLowerCase();");
parts.push("    if (v.includes('microsoft') || v.includes('wsl')) return 'wsl';");
parts.push("  } catch (_) {}");
parts.push("  return 'other';");
parts.push("}());");
parts.push("");
parts.push("if (ENV === 'other') {");
parts.push("  process.stderr.write('[ERR] Windows または WSL 環境でのみ動作します\\n');");
parts.push("  process.exit(1);");
parts.push("}");
parts.push("");
parts.push("// VSCode ターミナル内かどうかを検出");
parts.push("const IS_VSCODE = !!(");
parts.push("  process.env.TERM_PROGRAM === 'vscode' ||");
parts.push("  process.env.VSCODE_INJECTION ||");
parts.push("  process.env.VSCODE_IPC_HOOK_CLI");
parts.push(");");
parts.push("");

// ─ ユーティリティ ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  共通ユーティリティ");
parts.push("// ════════════════════════════════════════════════════════");
parts.push("");
parts.push("// タイムスタンプ付きログ");
parts.push("function log(tag, msg) {");
parts.push("  const t = new Date().toTimeString().slice(0, 8);");
parts.push("  process.stdout.write('[' + t + '] ' + String(tag).padEnd(8) + ' ' + msg + '\\n');");
parts.push("}");
parts.push("function warn(msg) { log('警告', msg); }");
parts.push("function die(msg)  { log('エラー', msg); process.exit(1); }");
parts.push("");
parts.push("// cmd.exe のフルパスを解決（WSL 用）");
parts.push("const CMD_EXE = (function () {");
parts.push("  if (ENV !== 'wsl') return null;");
parts.push("  const candidates = [");
parts.push("    'cmd.exe',");
parts.push("    '/mnt/c/Windows/System32/cmd.exe',");
parts.push("  ];");
parts.push("  for (const c of candidates) {");
parts.push("    const r = spawnSync('which', [c], { encoding: 'utf8' });");
parts.push("    if (r.status === 0 && r.stdout.trim()) return c;");
parts.push("    // which が失敗してもフルパスなら試す");
parts.push("    if (c.startsWith('/') && fs.existsSync(c)) return c;");
parts.push("  }");
parts.push("  return 'cmd.exe';");
parts.push("}());");
parts.push("");
parts.push("// Windows コマンドを実行する共通関数");
parts.push("// opts.interactive=true : stdio を inherit（ビルド出力表示用）");
parts.push("// opts.file = {local, win}: WSL でクォート問題を回避する一時バッチファイルのパス");
parts.push("//   → cmd に '\"' が含まれる場合は必ず opts.file を指定すること");
parts.push("function execWin(cmd, opts) {");
parts.push("  opts = opts || {};");
parts.push("  var ioOpts = opts.interactive");
parts.push("    ? { stdio: 'inherit' }");
parts.push("    : { encoding: 'utf8', stdio: 'pipe' };");
parts.push("  var r;");
parts.push("  if (ENV === 'wsl') {");
parts.push("    if (opts.file) {");
parts.push("      // WSL のクォート問題を回避: コマンドを一時 .cmd ファイル経由で実行");
parts.push("      // args 配列での '\"' は WSL の argv→cmdline 変換で \\\" になり cmd.exe が誤解する。");
parts.push("      // .cmd ファイルのパス（スペースなし保証）は単一引数で安全に渡せる。");
parts.push("      fs.writeFileSync(opts.file.local, '@' + cmd + '\\r\\n', 'utf8');");
parts.push("      r = spawnSync(CMD_EXE, ['/c', opts.file.win], ioOpts);");
parts.push("    } else {");
parts.push("      r = spawnSync(CMD_EXE, ['/c', cmd], ioOpts);");
parts.push("    }");
parts.push("  } else {");
parts.push("    r = spawnSync(cmd, [], Object.assign({ shell: true }, ioOpts));");
parts.push("  }");
parts.push("  return {");
parts.push("    ok:     r.status === 0,");
parts.push("    stdout: r.stdout  ? String(r.stdout).trim()  : '',");
parts.push("    stderr: r.stderr  ? String(r.stderr).trim()  : '',");
parts.push("    status: r.status,");
parts.push("  };");
parts.push("}");
parts.push("");
parts.push("// Windows パスを WSL パスに変換（wslpath → フォールバック）");
parts.push("function winToWsl(winPath) {");
parts.push("  var r = spawnSync('wslpath', ['-u', winPath], { encoding: 'utf8' });");
parts.push("  if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();");
parts.push("  // フォールバック: 手動変換  C:\\foo\\bar → /mnt/c/foo/bar");
parts.push("  return winPath");
parts.push("    .replace(/^([A-Za-z]):[\\\\]/, function (_, d) { return '/mnt/' + d.toLowerCase() + '/'; })");
parts.push("    .replace(/\\\\/g, '/');");
parts.push("}");
parts.push("");
parts.push("// ファイルを書き込む（内容が変わったときのみ）");
parts.push("// 戻り値: true=更新した / false=変更なし");
parts.push("function writeIfChanged(filePath, content) {");
parts.push("  fs.mkdirSync(path.dirname(filePath), { recursive: true });");
parts.push("  var existing = '';");
parts.push("  try { existing = fs.readFileSync(filePath, 'utf8'); } catch (_) {}");
parts.push("  if (existing === content) return false;");
parts.push("  fs.writeFileSync(filePath, content, 'utf8');");
parts.push("  return true;");
parts.push("}");
parts.push("");
parts.push("// Windows パスをコマンド内でクォートして安全に使う");
parts.push("// '\"' は Windows ファイル名の禁止文字だが除去して多層防御とする");
parts.push("function qp(winPath) { return '\"' + winPath.replace(/\"/g, '') + '\"'; }");
parts.push("");

// ─ パス解決 ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  インストールパスの自動解決");
parts.push("// ════════════════════════════════════════════════════════");
parts.push("// 優先順: 環境変数 WIN_ORGANIZER_PATH > %LOCALAPPDATA%\\win-organizer");
parts.push("function resolvePaths() {");
parts.push("  var winDir, localDir;");
parts.push("");
parts.push("  if (process.env.WIN_ORGANIZER_PATH) {");
parts.push("    winDir  = process.env.WIN_ORGANIZER_PATH;");
parts.push("    localDir = ENV === 'wsl' ? winToWsl(winDir) : winDir;");
parts.push("    return { win: winDir, local: localDir };");
parts.push("  }");
parts.push("");
parts.push("  if (ENV === 'windows') {");
parts.push("    var base = process.env.LOCALAPPDATA ||");
parts.push("               path.join(os.homedir(), 'AppData', 'Local');");
parts.push("    winDir   = path.join(base, 'win-organizer');");
parts.push("    localDir = winDir;");
parts.push("  } else {");
parts.push("    // WSL: cmd.exe 経由で Windows の %LOCALAPPDATA% を取得");
parts.push("    var r = execWin('echo %LOCALAPPDATA%');");
parts.push("    var winBase;");
parts.push("    if (r.ok && r.stdout && !r.stdout.includes('%LOCALAPPDATA%')) {");
parts.push("      winBase = r.stdout;");
parts.push("    } else {");
parts.push("      // PowerShell フォールバック（cmd.exe で展開できなかった場合）");
parts.push("      var rp = spawnSync('powershell.exe',");
parts.push("        ['-NoProfile', '-NonInteractive', '-Command',");
parts.push("         '[Environment]::GetFolderPath(\"LocalApplicationData\")'],");
parts.push("        { encoding: 'utf8' });");
parts.push("      if (rp.status === 0 && rp.stdout && rp.stdout.trim()) {");
parts.push("        winBase = rp.stdout.trim();");
parts.push("      } else {");
parts.push("        // 最終フォールバック: %USERPROFILE% から推定");
parts.push("        var ru = execWin('echo %USERPROFILE%');");
parts.push("        winBase = ru.ok && !ru.stdout.includes('%USERPROFILE%')");
parts.push("          ? path.win32.join(ru.stdout, 'AppData', 'Local')");
parts.push("          : 'C:\\\\Users\\\\Public\\\\AppData\\\\Local';");
parts.push("      }");
parts.push("    }");
parts.push("    winDir   = path.win32.join(winBase, 'win-organizer');");
parts.push("    localDir = winToWsl(winDir);");
parts.push("  }");
parts.push("  return { win: winDir, local: localDir };");
parts.push("}");
parts.push("");

// ─ 診断 ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  事前診断");
parts.push("// ════════════════════════════════════════════════════════");
parts.push("function diagnose(paths) {");
parts.push("  log('診断', '環境: ' + (ENV === 'wsl' ? 'WSL: Ubuntu' : 'Windows'));");
parts.push("  log('診断', 'インストール先: ' + paths.win);");
parts.push("");
parts.push("  if (ENV === 'wsl') {");
parts.push("    // Windows node.exe");
parts.push("    var rn = spawnSync('node.exe', ['--version'], { encoding: 'utf8' });");
parts.push("    if (!rn.stdout || rn.status !== 0) {");
parts.push("      die('Windows 側の Node.js が見つかりません。\\n' +");
parts.push("          '     https://nodejs.org/ からインストール後、PowerShell を再起動してください。');");
parts.push("    }");
parts.push("    log('診断', 'Windows Node.js: ' + rn.stdout.trim());");
parts.push("");
parts.push("    // /mnt/c");
parts.push("    if (!fs.existsSync('/mnt/c')) {");
parts.push("      die('/mnt/c が見つかりません。wsl.conf の automount 設定を確認してください。');");
parts.push("    }");
parts.push("");
parts.push("    // ローカルパスへのアクセス確認");
parts.push("    try {");
parts.push("      fs.mkdirSync(paths.local, { recursive: true });");
parts.push("    } catch (e) {");
parts.push("      die('インストール先に書き込めません: ' + paths.local + '\\n     ' + e.message);");
parts.push("    }");
parts.push("  }");
parts.push("}");
parts.push("");

// ─ SOURCES ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  埋め込みソースファイル（自動生成・編集不要）");
parts.push("// ════════════════════════════════════════════════════════");
parts.push(sourcesBlock);

// ─ デプロイ ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  ファイル展開（差分のみ書き込み）");
parts.push("// ════════════════════════════════════════════════════════");
parts.push("var CPP_SOURCES = new Set([");
parts.push("  'src/native/win32_hooks.cpp',");
parts.push("  'src/native/window_manager.cpp',");
parts.push("  'src/native/overlay.cpp',");
parts.push("  'src/native/settings_win.cpp',");
parts.push("  'src/native/addon_entry.cpp',");
parts.push("  'src/native/addon_shared.h',");
parts.push("  'binding.gyp',");
parts.push("]);");
parts.push("");
parts.push("function deploy(localDir) {");
parts.push("  var cppChanged = false;");
parts.push("  var updated    = 0;");
parts.push("  var entries    = Object.entries(SOURCES);");
parts.push("  for (var i = 0; i < entries.length; i++) {");
parts.push("    var rel     = entries[i][0];");
parts.push("    var content = entries[i][1];");
parts.push("    var full    = path.join(localDir, rel);");
parts.push("    if (writeIfChanged(full, content)) {");
parts.push("      log('展開', rel);");
parts.push("      updated++;");
parts.push("      if (CPP_SOURCES.has(rel)) cppChanged = true;");
parts.push("    }");
parts.push("  }");
parts.push("  if (updated === 0) log('展開', '全ファイル最新');");
parts.push("  else               log('展開', updated + ' ファイル更新');");
parts.push("  return cppChanged;");
parts.push("}");
parts.push("");

// ─ ビルド ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  依存関係インストール & ビルド");
parts.push("// ════════════════════════════════════════════════════════");
parts.push("function buildIfNeeded(paths, cppChanged) {");
parts.push("  var nodeFile   = path.join(paths.local, 'build', 'Release', 'win_organizer.node');");
parts.push("  var nodeExists = fs.existsSync(nodeFile);  // var にすること（npm install 後に再代入）");
parts.push("  var nmExists   = fs.existsSync(path.join(paths.local, 'node_modules'));");
parts.push("");
parts.push("  // WSL: パスにスペースが含まれる場合の argv クォート問題を回避するため");
parts.push("  //      一時 .cmd ファイルを使用（スペースなしパスへの単一引数渡しは安全）");
parts.push("  var tmpFile = ENV === 'wsl'");
parts.push("    ? { local: path.join(paths.local, '_wo_build.cmd'),");
parts.push("        win:   paths.win + '\\\\_wo_build.cmd' }");
parts.push("    : null;");
parts.push("");
parts.push("  // npm install（node_modules がない場合のみ）");
parts.push("  if (!nmExists) {");
parts.push("    log('ビルド', 'npm install ...');");
parts.push("    var ri = execWin('cd /d ' + qp(paths.win) + ' && npm install',");
parts.push("                     { interactive: true, file: tmpFile });");
parts.push("    if (!ri.ok) die('npm install に失敗しました');");
parts.push("    // binding.gyp を検出して npm install が自動ビルドした可能性があるため再確認");
parts.push("    // → 既に .node が生成されていれば次の npm run build はスキップ");
parts.push("    nodeExists = fs.existsSync(nodeFile);");
parts.push("  }");
parts.push("");
parts.push("  // npm run build（.node がない、または C++ ソースが変更された場合）");
parts.push("  if (!nodeExists || cppChanged) {");
parts.push("    log('ビルド', 'C++ アドオンをビルドします（数分かかります）...');");
parts.push("    var rb = execWin('cd /d ' + qp(paths.win) + ' && npm run build',");
parts.push("                     { interactive: true, file: tmpFile });");
parts.push("    if (!rb.ok) die('ビルドに失敗しました。エラーログを確認してください。');");
parts.push("    log('ビルド', '完了');");
parts.push("  } else {");
parts.push("    log('ビルド', 'ビルド済みバイナリを使用');");
parts.push("  }");
parts.push("  // 一時 .cmd ファイルを削除");
parts.push("  if (tmpFile) { try { fs.unlinkSync(tmpFile.local); } catch (_) {} }");
parts.push("}");
parts.push("");

// ─ 起動 ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  起動");
parts.push("// ════════════════════════════════════════════════════════");
parts.push("function launch(paths) {");
parts.push("  if (ENV === 'wsl') {");
parts.push("    // WSL から Windows コンソールを開いて node index.js を実行");
parts.push("    // 'start cmd /k <cmd>' の <cmd> 部分を argv で渡すと WSL が '\"' を");
parts.push("    // '\\\"' にエスケープし cmd.exe が誤解する。");
parts.push("    // → ランチャー .cmd ファイルを deploy 済みディレクトリに書き、");
parts.push("    //   そのファイルパス（スペースなし保証付きパスは不要 — 単一 /c 引数は安全）を渡す。");
parts.push("    var launchLocal = path.join(paths.local, '_wo_launch.cmd');");
parts.push("    var launchWin   = paths.win + '\\\\_wo_launch.cmd';");
parts.push("    var content = '@cd /d ' + qp(paths.win) + '\\r\\n@node index.js\\r\\n';");
parts.push("    fs.writeFileSync(launchLocal, content, 'utf8');");
parts.push("    // VSCode ターミナルから起動時はミニマイズして開く（フォーカス奪いを防止）");
parts.push("    var startArgs = IS_VSCODE");
parts.push("      ? ['/c', 'start', '/min', 'cmd', '/k', launchWin]");
parts.push("      : ['/c', 'start', 'cmd', '/k', launchWin];");
parts.push("    var r = spawnSync(CMD_EXE, startArgs, { stdio: 'ignore' });");
parts.push("    if (r.status !== 0) {");
parts.push("      warn('自動起動に失敗しました。手動で実行してください:');");
parts.push("      warn('  PowerShell: cd ' + qp(paths.win) + '; node index.js');");
parts.push("      return;");
parts.push("    }");
parts.push("    if (IS_VSCODE) {");
parts.push("      log('起動', 'コンソールを最小化状態で起動しました（タスクバーに表示）');");
parts.push("    } else {");
parts.push("      log('起動', '新しいコンソールウィンドウで Win Organizer を起動しました');");
parts.push("    }");
parts.push("    log('起動', 'タスクバー右下の ^ → 青い [i] アイコンを右クリックでメニュー');");
parts.push("  } else {");
parts.push("    // Windows 上で直接起動（このプロセス内で継続動作）");
parts.push("    require(path.join(paths.local, 'index.js'));");
parts.push("  }");
parts.push("}");
parts.push("");

// ─ メイン ─
parts.push("// ════════════════════════════════════════════════════════");
parts.push("//  メイン");
parts.push("// ════════════════════════════════════════════════════════");
parts.push("(function main() {");
parts.push("  console.log('');");
parts.push("  console.log('╔══════════════════════════════════════════╗');");
parts.push("  console.log('║   Win Organizer  ユニバーサルランチャー ║');");
parts.push("  console.log('╚══════════════════════════════════════════╝');");
parts.push("  console.log('');");
parts.push("");
parts.push("  if (IS_VSCODE) {");
parts.push("    log('情報', 'VSCode ターミナルを検出 → コンソールは最小化で起動します');");
parts.push("  }");
parts.push("  log('情報', 'NumLock がオンであることを確認してください（Numpad ホットキー用）');");
parts.push("");
parts.push("  log('step 1/4', '環境診断');");
parts.push("  var PATHS = resolvePaths();");
parts.push("  diagnose(PATHS);");
parts.push("");
parts.push("  log('step 2/4', 'ファイル展開');");
parts.push("  var cppChanged = deploy(PATHS.local);");
parts.push("");
parts.push("  log('step 3/4', 'ビルド確認');");
parts.push("  buildIfNeeded(PATHS, cppChanged);");
parts.push("");
parts.push("  log('step 4/4', '起動');");
parts.push("  launch(PATHS);");
parts.push("}());");

const output = parts.join('\n');

// 構文チェック
try {
    require('vm').compileFunction(output, [], { filename: 'bunkatukun.js' });
} catch (e) {
    console.error('構文エラー:', e.message);
    // エラー箇所を特定するため前後を表示
    const lines = output.split('\n');
    const match = e.message.match(/line (\d+)/);
    if (match) {
        const ln = parseInt(match[1]);
        console.error('周辺コード:');
        lines.slice(Math.max(0, ln - 3), ln + 3).forEach((l, i) => {
            console.error((ln - 2 + i) + ': ' + l);
        });
    }
    process.exit(1);
}

fs.writeFileSync(OUT_FILE, output, 'utf8');
console.log('生成完了  サイズ: ' + Math.round(output.length / 1024) + ' KB');
