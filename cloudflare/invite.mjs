// Makes a private link with which one person creates a sign-in for the portal, or a new password for an email that already has one.
//   npm run invite -- https://the-address-of-the-website          (add --local for the test database on this computer)
import { execFileSync } from 'node:child_process'; import { createHash, randomBytes } from 'node:crypto';
const [site] = process.argv.slice(2).filter(a => !a.startsWith('--')), local = process.argv.includes('--local'); if (!/^https?:\/\/[\w.:-]+\/?$/.test(site || '')) { console.error('Add the address of the website, for example https://sharp-hd.example.workers.dev'); process.exit(1); }
const key = randomBytes(24).toString('hex'), until = Math.floor(Date.now() / 1000) + 7 * 86400;
execFileSync('npx', ['wrangler', 'd1', 'execute', 'sharp-hd-portal', local ? '--local' : '--remote', '--yes', '--command', `INSERT INTO invites (key, until) VALUES ('${createHash('sha256').update(key).digest('hex')}', ${until})`], { stdio: ['ignore', 'ignore', 'inherit'] });
console.log(`Works once, for seven days:\n${site.replace(/\/$/, '')}/admin/#invite=${key}`);
