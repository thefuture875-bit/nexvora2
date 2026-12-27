/**
 * Turn the owner's password into the two environment values the console needs.
 *
 *   node --experimental-strip-types scripts/world-set-password.ts
 *
 * It reads the password from stdin, never from an argument, so it does not land
 * in your shell history or in `ps`. It prints a scrypt hash and a session secret
 * and nothing else: neither line reveals the password.
 *
 *   node --experimental-strip-types scripts/world-set-password.ts --check
 *
 * checks a password from stdin against WORLD_OWNER_PASSWORD_HASH and exits 0 or 1.
 */
import { createHash, randomBytes } from 'node:crypto';
import { hashPassword, verifyPassword } from '../lib/world/auth.ts';

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

async function main(): Promise<number> {
  const password = await readStdin();
  if (process.argv.includes('--check')) {
    const stored = process.env.WORLD_OWNER_PASSWORD_HASH ?? '';
    if (!stored) {
      console.error('WORLD_OWNER_PASSWORD_HASH is not set, so there is nothing to check against.');
      return 1;
    }
    const ok = verifyPassword(password, stored);
    console.log(ok ? 'the password matches the stored hash' : 'the password does NOT match the stored hash');
    return ok ? 0 : 1;
  }

  if (!password) {
    console.error('no password on stdin. Example: read -rs P && printf %s "$P" | node --experimental-strip-types scripts/world-set-password.ts');
    return 1;
  }

  let hash: string;
  try {
    hash = hashPassword(password);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  const secret = randomBytes(48).toString('base64url');
  // A fingerprint, not the password: it lets you tell two attempts apart in a log.
  const fingerprint = createHash('sha256').update(password).digest('hex').slice(0, 8);
  console.log('# add these to the Vercel project, Production and Preview, then redeploy');
  console.log(`WORLD_OWNER_PASSWORD_HASH=${hash}`);
  console.log(`WORLD_SESSION_SECRET=${secret}`);
  console.log(`# password fingerprint ${fingerprint}, ${password.length} characters`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
