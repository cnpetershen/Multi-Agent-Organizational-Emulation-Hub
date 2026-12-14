import { createCipheriv, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Keep original synthetic-study replies outside Git, encrypted for this Windows user only.
export function privateStudy(prefix = 'generalization-') {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) throw new Error('Windows DPAPI required');
  const root = join(process.env.LOCALAPPDATA, 'MAOEH', 'studies');
  mkdirSync(root, { recursive: true });
  const dir = mkdtempSync(join(root, prefix));
  const key = randomBytes(32);
  const wrapped = execFileSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', `
      $ErrorActionPreference='Stop'
      Add-Type -AssemblyName System.Security
      $key=[Convert]::FromBase64String([Console]::In.ReadToEnd())
      $encoded=[Security.Cryptography.ProtectedData]::Protect($key,$null,'CurrentUser')
      [Console]::Write([Convert]::ToBase64String($encoded))`],
    { input: key.toString('base64'), windowsHide: true });
  if (!wrapped.length) throw new Error('No archival key');
  writeFileSync(join(dir, 'key.dpapi'), wrapped, { flag: 'wx' });
  return { dir, save(ref, texts) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.from(ref));
    const bytes = Buffer.concat([cipher.update(JSON.stringify(texts), 'utf8'), cipher.final()]);
    writeFileSync(join(dir, `${ref}.enc`), Buffer.concat([nonce, cipher.getAuthTag(), bytes]), { flag: 'wx' });
  } };
}
