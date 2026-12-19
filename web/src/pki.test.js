import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { X509Certificate, createHash } from 'node:crypto'
import { newRequest, pkcs12 } from './pki.js'
import { fromPem } from './pem.js'

// OpenSSL is the other side: it plays the CA and reads the files.
const dir = mkdtempSync(join(tmpdir(), 'pki-test-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const at = name => join(dir, name)
const openssl = (...args) => execFileSync('openssl', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

openssl('req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-subj', '/CN=Test CA', '-days', '2')

function issue(csr, name) {
  writeFileSync(at(`${name}.csr`), csr)
  openssl('x509', '-req', '-in', `${name}.csr`, '-CA', 'ca.pem', '-CAkey', 'ca.key', '-set_serial', '7', '-subj', '/CN=Núria Test', '-days', '1', '-out', `${name}.pem`)
  return readFileSync(at(`${name}.pem`), 'utf8')
}

test('the request is signed with its own P-256 key', async () => {
  const { csr, sha256 } = await newRequest()
  writeFileSync(at('r.csr'), csr)
  const text = openssl('req', '-in', 'r.csr', '-noout', '-text', '-verify')
  assert.match(text, /prime256v1/)
  assert.match(text, /ecdsa-with-SHA256/)
  // OpenSSL forgives a request without attributes; Go, the CA's language, does not.
  assert.match(openssl('asn1parse', '-in', 'r.csr'), /cont \[ 0 \]/)
  assert.equal(sha256, createHash('sha256').update(Buffer.from(fromPem(csr))).digest('hex'))
})

test('OpenSSL opens the .p12 and finds the key, the certificate and the chain', async () => {
  const password = 'contrasenya ñ €'
  const { key, csr } = await newRequest()
  const pem = issue(csr, 'p')
  const ca = readFileSync(at('ca.pem'), 'utf8')
  writeFileSync(at('p.p12'), Buffer.from(await pkcs12({ key, pem, chain: [ca], password, name: 'Núria Test' })))
  const out = openssl('pkcs12', '-in', 'p.p12', '-passin', `pass:${password}`, '-nodes', '-info')
  const certs = out.match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g)
  assert.deepEqual(certs.map(c => new X509Certificate(c).fingerprint256), [pem, ca].map(c => new X509Certificate(c).fingerprint256))
  writeFileSync(at('p.key'), /-----BEGIN PRIVATE KEY-----[^-]+-----END PRIVATE KEY-----/.exec(out)[0])
  assert.equal(openssl('pkey', '-in', 'p.key', '-pubout'), openssl('x509', '-in', 'p.pem', '-noout', '-pubkey'))
  assert.throws(() => openssl('pkcs12', '-in', 'p.p12', '-passin', 'pass:wrong', '-nodes'))
})

test('a certificate of another key is refused', async () => {
  const [one, other] = [await newRequest(), await newRequest()]
  const pem = issue(other.csr, 'o')
  await assert.rejects(pkcs12({ key: one.key, pem, password: 'x', name: 'x' }), /not of this key/)
})
