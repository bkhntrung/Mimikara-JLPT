/**
 * Bảo đảm dist/ khớp với mã nguồn hiện tại (dùng cho Chay_Mimikara.bat).
 *   node scripts/ensure-build.cjs          cài thư viện / biên dịch lại nếu mã nguồn đã đổi
 *   node scripts/ensure-build.cjs --stamp  chỉ ghi dấu cho dist/ vừa biên dịch (npm run build tự gọi)
 * So theo nội dung file nên dùng được cả khi cập nhật bằng git lẫn tải ZIP.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const SOURCES = ['src', 'index.html', 'vite.config.js', 'tailwind.config.js', 'postcss.config.js', 'package.json', 'package-lock.json'];

function listFiles(target) {
  if (!fs.existsSync(target)) return [];
  if (!fs.statSync(target).isDirectory()) return [target];
  return fs.readdirSync(target).sort().flatMap(name => listFiles(path.join(target, name)));
}

// Bỏ qua khác biệt CRLF / LF do cấu hình git trên từng máy
function hashFiles(root, targets) {
  const hash = crypto.createHash('sha256');
  for (const target of targets) {
    for (const file of listFiles(path.join(root, target))) {
      hash.update(path.relative(root, file).replace(/\\/g, '/'));
      hash.update(fs.readFileSync(file).toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
    }
  }
  return hash.digest('hex');
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return null;
  }
}

const sourceSignature = (root) => hashFiles(root, SOURCES);
const lockSignature = (root) => hashFiles(root, ['package.json', 'package-lock.json']);
const stampFile = (root, dir = 'dist') => path.join(root, dir, '.build-signature');
const lockFile = (root) => path.join(root, 'node_modules', '.mimikara-lock');

function isBuildCurrent(root) {
  return fs.existsSync(path.join(root, 'dist', 'index.html')) && readText(stampFile(root)) === sourceSignature(root);
}

function ensureBuild(root, run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' })) {
  if (isBuildCurrent(root)) return 'current';

  const hasOldBuild = fs.existsSync(path.join(root, 'dist', 'index.html'));
  const nextDir = path.join(root, 'dist-next');
  try {
    const hasModules = fs.existsSync(path.join(root, 'node_modules'));
    if (!hasModules || readText(lockFile(root)) !== lockSignature(root)) {
      console.log('[*] Dang cai dat thu vien can thiet...');
      try {
        run('npm install --no-audit --no-fund');
        fs.writeFileSync(lockFile(root), lockSignature(root));
      } catch (e) {
        // Mất mạng nhưng đã có thư viện cũ: vẫn thử biên dịch
        if (!hasModules) throw e;
      }
    }

    console.log('[*] Dang bien dich phien ban moi...');
    // Biên dịch ra thư mục tạm, thành công mới thay dist/ để lỗi không làm mất bản đang chạy được
    fs.rmSync(nextDir, { recursive: true, force: true });
    const signature = sourceSignature(root);
    run('npx vite build --outDir dist-next --emptyOutDir');
    fs.writeFileSync(stampFile(root, 'dist-next'), signature);
    fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
    fs.renameSync(nextDir, path.join(root, 'dist'));
    return 'built';
  } catch (e) {
    fs.rmSync(nextDir, { recursive: true, force: true });
    if (!hasOldBuild || !fs.existsSync(path.join(root, 'dist', 'index.html'))) throw e;
    console.log('[!] Khong bien dich duoc phien ban moi, tam mo phien ban cu.');
    return 'kept-old';
  }
}

module.exports = { ensureBuild, isBuildCurrent, sourceSignature };

if (require.main === module) {
  const root = path.join(__dirname, '..');
  if (process.argv.includes('--stamp')) {
    fs.writeFileSync(stampFile(root), sourceSignature(root));
  } else {
    try {
      ensureBuild(root);
    } catch (e) {
      console.error('[!] ' + e.message);
      process.exit(1);
    }
  }
}
