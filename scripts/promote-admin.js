require('dotenv').config();
const { initDatabase, query } = require('../src/db');

async function promote() {
  const email = process.argv[2]?.trim();
  if (!email) throw new Error('Uso: node scripts/promote-admin.js email@exemplo.com');
  await initDatabase();
  const users = await query('SELECT id FROM users WHERE lower(email) = lower(?)', [email]);
  if (users.length !== 1) throw new Error('Cadastre uma conta com esse e-mail primeiro. O e-mail deve identificar uma única conta.');
  await query("UPDATE users SET role = 'admin' WHERE id = ?", [users[0].id]);
  console.log('Conta promovida a administradora.');
}

promote().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
