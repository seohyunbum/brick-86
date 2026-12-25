/* =========================================================================
 * quality-gate.mjs — 정적 품질 게이트
 *
 * 이 저장소가 스스로 지키는 계약을 검사한다. 외부 서비스에 아무것도 보내지 않는다.
 *   1) 실행 계약: index.html 더블클릭(file://) — ES module import 금지, CDN 금지
 *   2) 모듈 계약: 로드 순서, 모듈 크기 래칫(과대 모듈 방지)
 *   3) 색 계약: 색은 src/bricks.js 의 팔레트만 — 자유 RGB 증가 금지
 *   4) 안전 계약: 상대는 무인 기계뿐, 조종 모드에 게임오버 없음
 *   5) 출처 계약: vendor 자산의 라이선스 증거와 SHA-256 일치
 *   6) 예산: 런타임 payload 10MB 이하, 개별 파일 4MB 이하
 * ========================================================================= */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const fail = (message) => errors.push(message);
const posix = (value) => value.replaceAll('\\', '/');
const read = (path) => readFileSync(join(root, path), 'utf8');

function walk(path) {
  const absolute = join(root, path);
  if (!existsSync(absolute)) return [];
  const files = [];
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const child = join(absolute, entry.name);
    if (entry.isDirectory()) files.push(...walk(posix(relative(root, child))));
    else files.push(posix(relative(root, child)));
  }
  return files;
}

function sha256(path, mode = 'bytes') {
  let data = readFileSync(join(root, path));
  if (mode === 'text-lf') data = Buffer.from(data.toString('utf8').replace(/\r\n/gu, '\n'), 'utf8');
  return createHash('sha256').update(data).digest('hex');
}

// ---------------------------------------------------------------- 1) 문서
for (const path of ['README.md', 'CLAUDE.md', 'docs/DESIGN.md', 'THIRD_PARTY_NOTICES.md']) {
  if (!existsSync(join(root, path))) fail(`필수 문서 없음: ${path}`);
  else if (read(path).length < 400) fail(`필수 문서가 지나치게 짧음: ${path}`);
}

// ---------------------------------------------------------------- 2) 실행 계약
const index = read('index.html');
if (/<script[^>]+src=["']https?:/iu.test(index) || /@import\s+url\(["']?https?:/iu.test(read('src/style.css'))) {
  fail('CDN 또는 원격 런타임 의존성 발견 — 인터넷 없이 돌아야 한다');
}
if (/<script[^>]+type=["']module/iu.test(index)) fail('ES module script 발견 — file:// 에서 CORS 로 막힌다');

const srcFiles = walk('src').filter((p) => p.endsWith('.js'));
for (const path of srcFiles) {
  const text = read(path);
  if (/^\s*(import|export)\s/mu.test(text)) fail(`${path}: ES module 구문 발견(클래식 script + 전역 namespace 만 쓴다)`);
}

const runtimeCode = [...srcFiles, 'index.html'].map(read).join('\n');
if (/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/u.test(runtimeCode)) {
  fail('런타임에 통신 API 가 들어왔다 — 이 작품은 오프라인 전용이다');
}

// 로드 순서(의존 파일이 먼저)
const order = [
  './src/touch-mode.js', './vendor/three.min.js', './src/rounded-box.js', './src/bricks.js', './src/storage.js',
  './src/minifig.js', './src/rng.js', './src/motion.js', './src/cel.js', './src/mech86.js',
  './src/mech-weapons.js', './src/story-set.js', './src/story-script.js', './src/story-acts.js',
  './src/story86.js', './src/legion.js', './src/audio.js', './src/input.js',
  './src/pilot-hud.js', './src/pilot.js', './src/story-app.js',
];
let previous = -1;
for (const path of order) {
  const at = index.indexOf(path);
  if (at < 0) fail(`모듈 누락: ${path}`);
  else if (at < previous) fail(`모듈 로드 순서 불일치: ${path}`);
  previous = Math.max(previous, at);
}
// index.html 이 로드하지 않는 src 스크립트가 남아 있으면 죽은 코드다
for (const path of srcFiles) {
  if (!index.includes('./' + path)) fail(`index.html 이 로드하지 않는 모듈: ${path}`);
}

// ---------------------------------------------------------------- 3) 색 계약
let rawColorCount = 0;
for (const path of srcFiles.filter((p) => p !== 'src/bricks.js')) {
  rawColorCount += read(path).match(/0x[0-9a-f]{6}\b/giu)?.length || 0;
}
const RAW_COLOR_CAP = 2;   // 현재 1개(minifig 의 specular). 팔레트로 옮기기 전까지의 상한.
if (rawColorCount > RAW_COLOR_CAP) {
  fail(`팔레트 밖 직접 색상 증가: ${rawColorCount} > ${RAW_COLOR_CAP} — src/bricks.js 의 COLORS 에 이름을 붙여 쓴다`);
}

// 대본은 story-script.js 한 곳에만 있어야 한다(연출·배우 모듈에 컷 표가 복제되면 막는다)
if (/SHOTS\s*=\s*\[/u.test(read('src/story86.js')) || /SHOTS\s*=\s*\[/u.test(read('src/story-acts.js'))) {
  fail('컷 표(SHOTS)가 story-script.js 밖에 복제됐다 — 대본 정본은 한 곳이어야 한다');
}

// ---------------------------------------------------------------- 4) 안전 계약
// 상대는 무인 기계뿐이다. 미니피그(사람)를 표적 코드가 만지면 막는다.
const legionCode = read('src/legion.js');
if (/minifig|citizen/iu.test(legionCode)) fail('적 모듈이 사람(미니피그)을 참조한다 — 상대는 무인 기계뿐이어야 한다');
if (!legionCode.includes('scrapWalker')) fail('적 모듈이 무생물 기계 팩토리를 쓰지 않는다');
// 진행을 막는 게임오버를 두지 않는다(장갑 0 → 수리 후 계속)
const pilotCode = read('src/pilot.js');
if (/\bgameOver\s*\(/u.test(pilotCode)) fail('조종 모드에 게임오버 경로가 들어왔다');
if (!/repair/u.test(pilotCode)) fail('조종 모드에 장갑 0 이후의 수리 경로가 없다');
// 반복 점멸 금지: 총구 섬광은 한 번만 켜지는 타이머여야 한다
if (!read('src/mech86.js').includes('flashTimer')) fail('총구 섬광이 1회성 타이머로 관리되지 않는다');

// ---------------------------------------------------------------- 5) 모듈 크기 래칫
const lineLimit = {
  'src/motion.js': 215, 'src/cel.js': 280, 'src/mech86.js': 350, 'src/story-set.js': 440,
  'src/story-script.js': 160, 'src/story-acts.js': 470, 'src/story86.js': 285,
  'src/story-app.js': 245, 'src/mech-weapons.js': 195,
  'src/legion.js': 245, 'src/pilot.js': 335, 'src/pilot-hud.js': 100, 'src/input.js': 205,
};
for (const [path, limit] of Object.entries(lineLimit)) {
  const lines = read(path).split(/\r?\n/u).length - 1;
  if (lines > limit) fail(`과대 모듈 증가: ${path} ${lines}줄 > ${limit} — 역할별로 쪼갠다`);
}

// ---------------------------------------------------------------- 6) 출처 계약
const manifest = JSON.parse(read('assets/third-party-assets.json'));
const allowedLicenses = new Set(['MIT', 'CC0-1.0', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'OFL-1.1']);
const registered = new Set();
for (const asset of manifest.assets || []) {
  if (!allowedLicenses.has(asset.license)) fail(`${asset.id}: 허용되지 않은 라이선스 ${asset.license}`);
  for (const field of ['source_url', 'source_version', 'author', 'license_evidence', 'reviewed_at']) {
    if (!asset[field]) fail(`${asset.id}: 필수 필드 누락 ${field}`);
  }
  if (!existsSync(join(root, asset.license_evidence || ''))) fail(`${asset.id}: 라이선스 증거 파일 없음`);
  if (!read('THIRD_PARTY_NOTICES.md').includes(asset.id)) fail(`${asset.id}: THIRD_PARTY_NOTICES 누락`);
  for (const file of asset.files || []) {
    registered.add(file.path);
    if (!existsSync(join(root, file.path || ''))) { fail(`${asset.id}: 파일 없음 ${file.path}`); continue; }
    if (sha256(file.path, file.hash_mode) !== file.sha256) fail(`${asset.id}: SHA-256 불일치 ${file.path}`);
  }
}
for (const path of walk('vendor')) {
  if (!registered.has(path)) fail(`manifest 미등록 vendor 파일: ${path}`);
}

// ---------------------------------------------------------------- 7) 예산
const runtimeFiles = ['index.html', ...walk('src'), ...walk('vendor')];
let runtimeBytes = 0;
for (const path of runtimeFiles) {
  const size = statSync(join(root, path)).size;
  runtimeBytes += size;
  if (size > 4 * 1024 * 1024) fail(`개별 런타임 파일 4MB 초과: ${path}`);
}
if (runtimeBytes > 10 * 1024 * 1024) fail(`런타임 payload 10MB 초과: ${(runtimeBytes / 1048576).toFixed(2)}MB`);

// ---------------------------------------------------------------- 8) CI 계약
const workflow = read('.github/workflows/ci.yml');
for (const line of workflow.split(/\r?\n/u).filter((value) => value.includes('uses:'))) {
  if (!/uses:\s+[\w-]+\/[\w-]+@[0-9a-f]{40}(?:\s|$)/u.test(line)) fail(`Action SHA 미고정: ${line.trim()}`);
}
if (!workflow.includes('needs: quality')) fail('deploy job 이 quality job 을 의존하지 않는다');

if (errors.length) {
  console.error(`정적 품질 게이트 실패 ${errors.length}건`);
  for (const error of errors) console.error(' - ' + error);
  process.exit(1);
}
console.log(`정적 품질 게이트 통과: 런타임 ${(runtimeBytes / 1048576).toFixed(2)}MB, ` +
  `직접 색상 ${rawColorCount}/${RAW_COLOR_CAP}, vendor 자산 ${registered.size}개`);
