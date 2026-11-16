// Creates or changes the root password for the site.
//
//   npm run auth:set            asks for the password and stores only its hash in Vercel
//   npm run auth:set -- --print asks for the password and prints the hash instead
//
// The password is typed here, hidden, and never leaves this computer. Only a salted scrypt hash is sent, as a
// write-only Vercel variable (ROOT_PASSWORD_HASH). Changing the password signs every device out.
import { spawn } from 'node:child_process';
import { hashPassword } from '../api/_lib/crypto.js';

const MIN_LENGTH = 12;
const printOnly = process.argv.includes('--print');

/** Reads a line without echoing it. Needs a real terminal. */
function askHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error('Run this in a terminal so the password can be typed hidden.'));
    process.stdout.write(question);
    let text = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const done = (error) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener('data', onData);
      process.stdout.write('\n');
      error ? reject(error) : resolve(text);
    };
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\u0003') return done(new Error('Cancelled.'));
        if (char === '\r' || char === '\n') return done();
        if (char === '\u007f' || char === '\b') text = text.slice(0, -1);
        else text += char;
      }
    };
    process.stdin.on('data', onData);
  });
}

function storeHash(hash) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'npx',
      ['--yes', 'vercel', 'env', 'add', 'ROOT_PASSWORD_HASH', '--environment', 'production,preview', '--sensitive', '--force', '--yes'],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`vercel env add failed with code ${code}`))));
    child.stdin.end(hash);
  });
}

try {
  const password = await askHidden(`New root password (at least ${MIN_LENGTH} characters): `);
  if (password.length < MIN_LENGTH) throw new Error(`Use at least ${MIN_LENGTH} characters. A few random words is a good choice.`);
  if (password !== (await askHidden('Type it again: '))) throw new Error('The two entries do not match.');

  const hash = await hashPassword(password);
  if (printOnly) {
    console.log(`\nROOT_PASSWORD_HASH=${hash}`);
  } else {
    await storeHash(hash);
    console.log('\nSaved the hash to Vercel (production and preview). Redeploy so the site picks it up:');
    console.log('  git push   (or)   npx vercel deploy --prod --yes');
  }
} catch (error) {
  console.error(`\n${error.message}`);
  process.exit(1);
}
