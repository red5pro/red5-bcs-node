const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const mod = require('../index.js');
const Red5Client = mod.default || mod;

const MASTER_KEY = 'test-master-key-0001';
const CREDS = {
  conferenceSecret: 'test-conference-secret',
  pubnubSecret: 'sec-c-test',
  pubKey: 'pub-c-test',
  subKey: 'sub-c-test',
  streamManagerHost: 'sm.example.com',
};

function makeMasterSecret(key, creds) {
  const bundle = [
    creds.conferenceSecret,
    creds.pubnubSecret,
    creds.pubKey,
    creds.subKey,
    creds.streamManagerHost,
  ].join('|');
  const hash = crypto.createHash('md5').update(Buffer.from(key.substring(0, 16))).digest();
  const cipher = crypto.createCipheriv('aes-128-ecb', hash, null);
  const hex = cipher.update(bundle, 'utf8', 'hex') + cipher.final('hex');
  return Buffer.from(hex).toString('base64');
}

test('exports the Red5Client class', () => {
  assert.equal(typeof Red5Client, 'function');
});

test('extracts credentials from master key and secret', () => {
  const client = new Red5Client(MASTER_KEY, makeMasterSecret(MASTER_KEY, CREDS));
  assert.deepEqual(client.getCredentials(), CREDS);
});

test('conference token round-trips through the decode helpers', async () => {
  const client = new Red5Client(MASTER_KEY, makeMasterSecret(MASTER_KEY, CREDS));
  const token = await client._createConferenceToken(
    CREDS.conferenceSecret, 'user-1', 'room-1', 'publisher',
    CREDS.subKey, CREDS.pubKey, 'pn-token', 5,
  );
  assert.equal(jwt.verify(token, CREDS.conferenceSecret).uid, 'user-1');
  assert.equal(client.validateConferenceToken(token), true);
  assert.equal(client.extractPubnubToken(token), 'pn-token');
  const decoded = client.decodeToken(token);
  assert.equal(decoded.roomId, 'room-1');
  assert.equal(decoded.role, 'publisher');
  assert.equal(decoded.isValid, true);
});

test('admin token is signed with the conference secret', () => {
  const client = new Red5Client(MASTER_KEY, makeMasterSecret(MASTER_KEY, CREDS));
  const payload = jwt.verify(client._generateAdminToken('room-1', 5), CREDS.conferenceSecret);
  assert.equal(payload.role, 'admin');
  assert.equal(payload.roomId, 'room-1');
});

test('rejects malformed tokens', () => {
  const client = new Red5Client(MASTER_KEY, makeMasterSecret(MASTER_KEY, CREDS));
  assert.equal(client.validateConferenceToken('not-a-token'), false);
  assert.equal(client.extractPubnubToken('a.b'), null);
  assert.equal(client.decodeToken('x'), null);
});

test('conference token requires userId and roomId', async () => {
  const client = new Red5Client(MASTER_KEY, makeMasterSecret(MASTER_KEY, CREDS));
  await assert.rejects(client.getConferenceToken('', 'room-1'), /userId and roomId are required/);
});
