import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/**
 * Release packager (Phase 6) — zero extra npm dependencies.
 * 1. Runs the production build (`npm run build`).
 * 2. Validates `dist/manifest.json`, permissions, required assets, and absence
 *    of development-only/secret files.
 * 3. Creates `release/Personal-Video-Library-v<version>.zip` from `dist/`
 *    contents with `manifest.json` at the ZIP root and cross-platform `/` paths.
 * 4. Extracts the ZIP to a temp directory and independently validates its
 *    root manifest and required assets before succeeding.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const RELEASE_DIR = path.join(ROOT, 'release');

const ALLOWED_PERMISSIONS = new Set(['activeTab', 'scripting', 'contextMenus']);
const FORBIDDEN_PATTERNS = [
  /(^|\/)\.git(\/|$)/i,
  /(^|\/)node_modules(\/|$)/i,
  /(^|\/)\.env(\.|$)/i,
  /(^|\/)video_library_agent_prompts(\/|$)/i,
  /\.map$/i,
  /\.test\.(ts|tsx|js|jsx)$/i,
  /^src\/.+\.(ts|tsx)$/i,
];

function fail(message) {
  console.error(`\nRelease packaging failed: ${message}`);
  process.exit(1);
}

function collectFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, base));
    } else if (entry.isFile()) {
      const rel = path.relative(base, full).replaceAll('\\', '/');
      out.push({ full, rel });
    }
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

function getRequiredAssets(manifest) {
  const required = new Set(['manifest.json', 'content/extractor.js']);
  for (const iconPath of Object.values(manifest.icons ?? {})) {
    if (typeof iconPath === 'string') required.add(iconPath);
  }
  for (const iconPath of Object.values(manifest.action?.default_icon ?? {})) {
    if (typeof iconPath === 'string') required.add(iconPath);
  }
  if (typeof manifest.action?.default_popup === 'string') {
    required.add(manifest.action.default_popup);
  }
  if (typeof manifest.options_ui?.page === 'string') {
    required.add(manifest.options_ui.page);
  }
  if (typeof manifest.background?.service_worker === 'string') {
    required.add(manifest.background.service_worker);
  }
  return [...required];
}

function validateDirectory(targetDir, label) {
  const manifestPath = path.join(targetDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    fail(`${label}: missing manifest.json at root.`);
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    fail(`${label}: manifest.json is not valid JSON (${error.message}).`);
  }
  if (manifest.manifest_version !== 3) {
    fail(`${label}: expected manifest_version 3, got ${manifest.manifest_version}.`);
  }
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
    fail(`${label}: manifest.name is missing.`);
  }
  if (typeof manifest.version !== 'string' || !manifest.version.trim()) {
    fail(`${label}: manifest.version is missing.`);
  }
  if (Array.isArray(manifest.host_permissions) && manifest.host_permissions.length > 0) {
    fail(`${label}: unexpected host_permissions present: ${manifest.host_permissions.join(', ')}`);
  }
  const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  for (const perm of permissions) {
    if (!ALLOWED_PERMISSIONS.has(perm)) {
      fail(`${label}: unexpected permission "${perm}".`);
    }
  }

  const requiredAssets = getRequiredAssets(manifest);
  for (const rel of requiredAssets) {
    const assetPath = path.join(targetDir, rel);
    if (!fs.existsSync(assetPath)) {
      fail(`${label}: required asset missing: ${rel}`);
    }
  }

  const files = collectFiles(targetDir);
  if (files.length === 0) {
    fail(`${label}: directory is empty.`);
  }
  for (const { rel } of files) {
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(rel)) {
        fail(`${label}: forbidden dev/secret file found: ${rel}`);
      }
    }
  }

  // Ensure every HTML entry references existing local JS/CSS bundles.
  for (const { full, rel } of files) {
    if (!rel.endsWith('.html')) continue;
    const html = fs.readFileSync(full, 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    for (const ref of refs) {
      if (/^(https?:|data:|chrome-extension:)/i.test(ref)) continue;
      const resolved = ref.startsWith('/')
        ? path.join(targetDir, ref.slice(1))
        : path.resolve(path.dirname(full), ref);
      if (!fs.existsSync(resolved)) {
        fail(`${label}: HTML "${rel}" references missing asset "${ref}".`);
      }
    }
  }

  return { manifest, fileCount: files.length, files };
}

function createZip(sourceDir, zipPath) {
  if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true });
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });

  if (process.platform === 'win32') {
    // Use .NET ZipFile directly so entry names use forward slashes ('/')
    // for cross-platform compatibility on Windows, macOS, Linux, and Chrome.
    const psScript = [
      'Add-Type -AssemblyName System.IO.Compression',
      'Add-Type -AssemblyName System.IO.Compression.FileSystem',
      `$src = (Resolve-Path -LiteralPath '${sourceDir.replaceAll("'", "''")}').Path`,
      `$dst = '${zipPath.replaceAll("'", "''")}'`,
      '$zip = [System.IO.Compression.ZipFile]::Open($dst, [System.IO.Compression.ZipArchiveMode]::Create)',
      'try {',
      '  Get-ChildItem -LiteralPath $src -Recurse -File | Sort-Object FullName | ForEach-Object {',
      "    $entryName = $_.FullName.Substring($src.Length + 1).Replace('\\', '/')",
      '    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null',
      '  }',
      '} finally { $zip.Dispose() }',
    ].join('\n');
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      stdio: 'inherit',
    });
    return;
  }

  execFileSync('zip', ['-r', '-q', zipPath, '.'], { cwd: sourceDir, stdio: 'inherit' });
}

function extractZip(zipPath, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  if (process.platform === 'win32') {
    const psScript = [
      'Add-Type -AssemblyName System.IO.Compression.FileSystem',
      `[System.IO.Compression.ZipFile]::ExtractToDirectory('${zipPath.replaceAll("'", "''")}', '${targetDir.replaceAll("'", "''")}')`,
    ].join('\n');
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      stdio: 'inherit',
    });
    return;
  }
  execFileSync('unzip', ['-q', zipPath, '-d', targetDir], { stdio: 'inherit' });
}

function main() {
  console.log('1/4 Running production build...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npmCmd, ['run', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  console.log('2/4 Validating dist/ output...');
  const distCheck = validateDirectory(DIST_DIR, 'dist');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  if (distCheck.manifest.version !== pkg.version) {
    fail(
      `Version mismatch: package.json is ${pkg.version}, dist/manifest.json is ${distCheck.manifest.version}.`,
    );
  }

  const zipName = `Personal-Video-Library-v${distCheck.manifest.version}.zip`;
  const zipPath = path.join(RELEASE_DIR, zipName);

  console.log(`3/4 Creating ${path.relative(ROOT, zipPath)}...`);
  createZip(DIST_DIR, zipPath);

  console.log('4/4 Extracting and verifying ZIP contents...');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvl-release-check-'));
  try {
    extractZip(zipPath, tempDir);
    const zipCheck = validateDirectory(tempDir, zipName);
    if (zipCheck.fileCount !== distCheck.fileCount) {
      fail(
        `Entry count mismatch: dist has ${distCheck.fileCount} files, ZIP extracted ${zipCheck.fileCount}.`,
      );
    }
    const stat = fs.statSync(zipPath);
    const kb = (stat.size / 1024).toFixed(1);
    console.log('\nRelease package verified successfully:');
    console.log(`  File:    ${path.relative(ROOT, zipPath)}`);
    console.log(`  Version: v${zipCheck.manifest.version}`);
    console.log(`  Entries: ${zipCheck.fileCount} files (manifest.json at root)`);
    console.log(`  Size:    ${stat.size} bytes (${kb} KB)`);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main();
