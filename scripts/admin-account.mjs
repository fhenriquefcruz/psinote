// Administra contas com credencial de servidor. Nunca roda no navegador.
//
//   npm install --no-save firebase-admin
//   gcloud auth application-default login
//   node scripts/admin-account.mjs <id-do-projeto> <acao> <email>
//
// Ações: status | grant-admin | revoke-admin | block | unblock
// No Google Cloud Shell, o segundo comando não é necessário.
const ACTIONS = ['status', 'grant-admin', 'revoke-admin', 'block', 'unblock'];
const [projectId, action, email] = process.argv.slice(2);

if (!projectId || !ACTIONS.includes(action) || !email) {
  console.error('Uso: node scripts/admin-account.mjs <id-do-projeto> <' + ACTIONS.join('|') + '> <email>');
  process.exit(1);
}

// O Firebase Auth exige um projeto de cota quando a credencial é de uma pessoa.
process.env.GOOGLE_CLOUD_QUOTA_PROJECT ||= projectId;

// Dependência instalada só na máquina de quem administra, fora do bundle.
const load = (name) => import(name).catch(() => {
  console.error('Instale antes: npm install --no-save firebase-admin');
  process.exit(1);
});

const { initializeApp } = await load('firebase-admin/app');
const { getAuth } = await load('firebase-admin/auth');
const { getFirestore, FieldValue } = await load('firebase-admin/firestore');

initializeApp({ projectId });
const auth = getAuth();
const account = await auth.getUserByEmail(email).catch((error) => {
  console.error(
    error.code === 'auth/user-not-found'
      ? 'Conta não encontrada. Entre uma vez no app com este e-mail antes.'
      : 'Falha ao consultar a conta: ' + error.message
  );
  process.exit(1);
});
const profileRef = getFirestore().doc('users/' + account.uid);

if (action === 'grant-admin' || action === 'revoke-admin') {
  const claims = { ...account.customClaims };
  if (action === 'grant-admin') claims.admin = true;
  else delete claims.admin;
  await auth.setCustomUserClaims(account.uid, claims);
  await auth.revokeRefreshTokens(account.uid);
}

if (action === 'block' || action === 'unblock') {
  const blocked = action === 'block';
  // O perfil bloqueado corta o acesso aos dados na hora, mesmo com token válido.
  await profileRef.set(
    { blocked, updatedAt: FieldValue.serverTimestamp() },
    { merge: true }
  );
  await auth.updateUser(account.uid, { disabled: blocked });
  if (blocked) await auth.revokeRefreshTokens(account.uid);
}

const current = await auth.getUser(account.uid);
const profile = await profileRef.get();
console.log(JSON.stringify({
  uid: current.uid,
  admin: current.customClaims?.admin === true,
  loginDisabled: current.disabled,
  profileExists: profile.exists,
  profileBlocked: profile.get('blocked') === true
}, null, 2));
