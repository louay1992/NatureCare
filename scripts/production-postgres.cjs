const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const project = 'kppfaheorfkpifihjcpw';

function productionConnectionOptions(value) {
  let credential = (value || '').trim();
  if (/^(["']).*\1$/.test(credential)) credential = credential.slice(1, -1);
  if (!credential || /[\r\n\0]/.test(credential)) throw Error('Missing or invalid production connection setting');
  const isUri = credential.includes('://');
  const match = isUri
    ? credential.match(/^(?:postgresql|postgres):\/\/([^:]+):(.+)@([a-z0-9.-]+)(?::5432)?\/postgres(?:\?[^#\s]*)?$/)
    : null;
  if (isUri && !match) throw Error('Invalid production PostgreSQL connection URI');
  const [, encodedUser, encodedPassword, host] = match ?? [null, `postgres.${project}`, credential, 'aws-1-eu-central-1.pooler.supabase.com'];
  const user = decodeURIComponent(encodedUser);
  const password = decodeURIComponent(encodedPassword);
  if (/^\[?your[_-]?(?:database[_-]?)?password\]?$/i.test(password)) throw Error('Production database password is still a placeholder');
  assert.ok(
    (host === `db.${project}.supabase.co` && user === 'postgres') ||
    (host.endsWith('.pooler.supabase.com') && user === `postgres.${project}`),
    'Unexpected database destination',
  );
  return {
    host, port: 5432, database: 'postgres', user, password,
    ssl: { ca: fs.readFileSync(path.join(__dirname, 'backup/supabase-prod-ca.crt'), 'utf8'), rejectUnauthorized: true },
    connectionTimeoutMillis: 15000, statement_timeout: 30000,
    retryPassword: isUri && encodedPassword.startsWith('[') && encodedPassword.endsWith(']') ? password.slice(1, -1) : null,
  };
}

async function connectProduction(value) {
  const { retryPassword, ...options } = productionConnectionOptions(value);
  let client = new Client(options);
  try {
    await client.connect();
  } catch (error) {
    await client.end();
    if (error.code !== '28P01' || !retryPassword) throw error;
    client = new Client({ ...options, password: retryPassword });
    try { await client.connect(); } catch (retryError) {
      await client.end();
      throw retryError;
    }
  }
  return client;
}

module.exports = { connectProduction, productionConnectionOptions };
