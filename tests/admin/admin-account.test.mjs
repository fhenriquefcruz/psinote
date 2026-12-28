import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

// Roda contra os emuladores de Auth e Firestore: npm run test:admin
const PROJECT = 'demo-psinote-admin';
const EMAIL = 'admin@example.test';

const run = (action) =>
  JSON.parse(execFileSync(
    process.execPath,
    ['scripts/admin-account.mjs', PROJECT, action, EMAIL],
    { encoding: 'utf8' }
  ));

test('grants, blocks, unblocks and revokes through the real script', async () => {
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST, 'execute com npm run test:admin');
  const response = await fetch(
    'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST
      + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: 'Quality-1!' })
    }
  );
  assert.ok(response.ok);

  assert.equal(run('status').admin, false);
  assert.equal(run('grant-admin').admin, true);

  const blocked = run('block');
  assert.equal(blocked.loginDisabled, true);
  assert.equal(blocked.profileBlocked, true);
  assert.equal(blocked.admin, true);

  const unblocked = run('unblock');
  assert.equal(unblocked.loginDisabled, false);
  assert.equal(unblocked.profileBlocked, false);
  assert.equal(run('revoke-admin').admin, false);
});
