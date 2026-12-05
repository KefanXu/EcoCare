import { randomBytes, scryptSync } from 'node:crypto';
import { emitKeypressEvents } from 'node:readline';
import { pathToFileURL } from 'node:url';

export function hashPasscode(passcode: string): string {
  if (passcode.length < 10 || passcode.length > 256) throw new Error('Use a passphrase of 10-256 characters; longer is recommended.');
  const salt = randomBytes(16);
  const derived = scryptSync(passcode, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$32768$8$1$${salt.toString('hex')}$${derived.toString('hex')}`;
}

async function hiddenPrompt(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) throw new Error('Run this command in a terminal; passcodes are never accepted as arguments or piped input.');
  process.stderr.write(prompt);
  emitKeypressEvents(process.stdin); process.stdin.setRawMode(true); process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = () => { process.stdin.removeListener('keypress', listener); process.stdin.setRawMode(false); process.stdin.pause(); process.stderr.write('\n'); };
    const listener = (text: string | undefined, key: { name?: string; ctrl?: boolean; meta?: boolean }) => {
      if (key.ctrl && key.name === 'c') { finish(); reject(new Error('Cancelled.')); }
      else if (key.name === 'return' || key.name === 'enter') { finish(); resolve(value); }
      else if (key.name === 'backspace') value = Array.from(value).slice(0, -1).join('');
      else if (text && !key.ctrl && !key.meta && !/[\u0000-\u001f\u007f]/.test(text) && value.length + text.length <= 256) value += text;
    };
    process.stdin.on('keypress', listener);
  });
}

async function main() {
  if (process.argv.length !== 2) throw new Error('No command-line passcode arguments are accepted.');
  const passcode = await hiddenPrompt('Researcher passphrase (hidden, 10-256 characters; longer recommended): ');
  const confirm = await hiddenPrompt('Confirm passphrase (hidden): ');
  if (passcode !== confirm) throw new Error('Passphrases did not match.');
  const passwordHash = hashPasscode(passcode);
  process.stdout.write(`ECOCARE_RESEARCHER_PASSWORD_HASH='${passwordHash}'\nECOCARE_RESEARCH_SESSION_SECRET='${randomBytes(32).toString('base64url')}'\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : 'Credential generation failed.'}\n`); process.exitCode = 1; });
}
