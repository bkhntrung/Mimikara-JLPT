import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ensureBuildModule from '../scripts/ensure-build.cjs';

const { ensureBuild, isBuildCurrent } = ensureBuildModule;
let root;
let commands;
const write = (file, text) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
// Giả lập npm và vite
const fakeRun = (cmd) => {
  commands.push(cmd.split(' ').slice(0, 2).join(' '));
  if (cmd.startsWith('npm')) fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
  else write('dist-next/index.html', 'built:' + fs.readFileSync(path.join(root, 'src/app.js'), 'utf8'));
};
const readDist = () => fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'mimikara-'));
  commands = [];
  write('src/app.js', 'v1\n');
  write('package.json', '{}');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('ensureBuild: lần đầu cài và biên dịch, lần sau không làm gì', () => {
  assert.equal(ensureBuild(root, fakeRun), 'built');
  assert.deepEqual(commands, ['npm install', 'npx vite']);
  assert.equal(ensureBuild(root, fakeRun), 'current');
  assert.equal(commands.length, 2);
});

test('ensureBuild: mã nguồn đổi thì biên dịch lại, chỉ cài lại khi package đổi', () => {
  ensureBuild(root, fakeRun);
  write('src/app.js', 'v2\n');
  commands = [];
  assert.equal(ensureBuild(root, fakeRun), 'built');
  assert.deepEqual(commands, ['npx vite']);
  assert.equal(readDist(), 'built:v2\n');

  write('package.json', '{"a":1}');
  commands = [];
  ensureBuild(root, fakeRun);
  assert.deepEqual(commands, ['npm install', 'npx vite']);
});

test('ensureBuild: khác biệt CRLF / LF không tính là thay đổi', () => {
  ensureBuild(root, fakeRun);
  write('src/app.js', 'v1\r\n');
  assert.equal(isBuildCurrent(root), true);
});

test('ensureBuild: biên dịch lỗi thì giữ bản cũ; chưa có bản nào thì báo lỗi', () => {
  const failing = (cmd) => {
    if (cmd.startsWith('npm')) return fakeRun(cmd);
    throw new Error('build failed');
  };
  assert.throws(() => ensureBuild(root, failing), /build failed/);
  ensureBuild(root, fakeRun);
  write('src/app.js', 'broken');
  assert.equal(ensureBuild(root, failing), 'kept-old');
  assert.equal(readDist(), 'built:v1\n');
  assert.equal(isBuildCurrent(root), false);
});
