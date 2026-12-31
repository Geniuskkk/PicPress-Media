import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertMediaTarget, binaryTarget, verifyToolFiles, verifyVersions } from '../../scripts/media-tools.mjs'
import { readWindowsImports } from '../../scripts/prepare-resources.mjs'

// Node's -p accepts an expression where objdump's -p accepts a binary path.
// This exercises real child-process pipes without needing a Windows toolchain.
test('DLL imports survive large output and split lines', async () => {
  const imports = await readWindowsImports(`
    process.stdout.write('unwind table entry\\n'.repeat(200000));
    process.stdout.write('    DLL Na');
    setTimeout(() => {
      process.stdout.write('me: libvips-42.dll\\r\\n    DLL Name: KERNEL32.dll\\r\\n');
      process.stdout.write('export table entry\\n'.repeat(200000));
      process.stdout.write('    DLL Name: libheif.dll\\n    DLL Name: libvips-42.dll\\n');
    }, 10);
    ''
  `, process.execPath)
  assert.deepEqual(imports, ['libvips-42.dll', 'KERNEL32.dll', 'libheif.dll'])
})

test('DLL inspection failures identify the input and retain diagnostics', async () => {
  await assert.rejects(readWindowsImports(`process.stderr.write('invalid PE file'); process.exit(7)`, process.execPath),
    /objdump failed.*7.*invalid PE file/)
})

test('missing inspection tool rejects instead of returning an empty import list', async () => {
  await assert.rejects(readWindowsImports('input.exe', 'picpress-nonexistent-objdump'), { code: 'ENOENT' })
})

test('targets require native Mach-O arm64, PE x64 or ELF x64 headers', () => {
  assert.throws(() => assertMediaTarget('darwin', 'x64'), /Unsupported/)
  assert.throws(() => assertMediaTarget('win32', 'arm64'), /Unsupported/)
  const mach = Buffer.alloc(64)
  mach.writeUInt32LE(0xfeedfacf)
  mach.writeUInt32LE(0x0100000c, 4)
  assert.equal(binaryTarget(mach), 'darwin-arm64')
  mach.writeUInt32LE(0x01000007, 4)
  assert.equal(binaryTarget(mach), 'unsupported')

  const pe = Buffer.alloc(256)
  pe.write('MZ')
  pe.writeUInt32LE(128, 0x3c)
  pe.write('PE', 128)
  pe.writeUInt16LE(0x8664, 132)
  assert.equal(binaryTarget(pe), 'win32-x64')
  pe.writeUInt16LE(0x014c, 132)
  assert.equal(binaryTarget(pe), 'unsupported')

  const elf = Buffer.alloc(64)
  elf.write('\x7fELF\x02\x01')
  elf.writeUInt16LE(62, 18)
  assert.equal(binaryTarget(elf), 'linux-x64')
  elf.writeUInt16LE(183, 18)
  assert.equal(binaryTarget(elf), 'unsupported')
})

test('only the expected tools may exist in resources, and none inside ASAR', () => {
  const expected = ['bin/ffmpeg', 'bin/ffprobe']
  verifyToolFiles([...expected, 'bin/licenses/ffmpeg-LICENSE'], expected)
  verifyToolFiles(['bin\\ffmpeg.exe', 'bin\\ffprobe.exe'], ['bin/ffmpeg.exe', 'bin/ffprobe.exe'])
  assert.throws(() => verifyToolFiles(['bin/ffmpeg'], expected), /Missing or extra/)
  assert.throws(() => verifyToolFiles([...expected, 'app.asar.unpacked/node_modules/ffprobe-static/bin/win32/x64/ffprobe.exe'], expected), /Missing or extra/)
  assert.throws(() => verifyToolFiles(['/node_modules/@seankit/ffmpeg-linux-x64/bin/ffmpeg'], []), /Missing or extra/)
})

test('the full FFmpeg and FFprobe build identifiers must match the pinned platform build', () => {
  const check = (a, b) => verifyVersions('win32-x64', 'ffmpeg version ' + a, 'ffprobe version ' + b)
  const build = '9.0.2-essentials_build-www.gyan.dev'
  assert.equal(verifyVersions('linux-x64', 'ffmpeg version 9.0.2', 'ffprobe version 9.0.2'), '9.0.2')
  assert.equal(check(build, build), build)
  assert.throws(() => check(build, '9.0.1'), /version mismatch/)
  assert.throws(() => check('9.0.2', '9.0.2'), /Unexpected FFmpeg release/)
})
