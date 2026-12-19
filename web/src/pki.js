// A person's key, made in this page: the request for the CA and the .p12 file.
// The key and the password never leave the browser (fikua-docs ADR 0024, section 6).
import { fromBER, BmpString, OctetString } from 'asn1js'
import {
  Attribute, AuthenticatedSafe, CertBag, Certificate, CertificationRequest, PFX, PKCS8ShroudedKeyBag, PrivateKeyInfo, SafeBag, SafeContents,
} from 'pkijs'
import { fromPem, toPem } from './pem.js'

const EC = { name: 'ECDSA', namedCurve: 'P-256' }
const OID = {
  shroudedKeyBag: '1.2.840.113549.1.12.10.1.2',
  certBag: '1.2.840.113549.1.12.10.1.3',
  friendlyName: '1.2.840.113549.1.9.20',
  localKeyId: '1.2.840.113549.1.9.21',
}
// PBKDF2 runs in WebCrypto; the MAC's derivation, in JavaScript: fewer rounds.
// The file has no other protection, so the cost is high on purpose.
const KEY_ITERATIONS = 600_000
const MAC_ITERATIONS = 100_000

const hex = der => Array.from(new Uint8Array(der), b => b.toString(16).padStart(2, '0')).join('')

/**
 * A new P-256 key and its request. The request has no subject: the CA writes it
 * from the form. `sha256` is how the CA's register names the request.
 */
export async function newRequest() {
  const keys = await crypto.subtle.generateKey(EC, true, ['sign', 'verify'])
  // The attributes are mandatory, also when there are none (RFC 2986, section 4.1).
  const request = new CertificationRequest({ attributes: [] })
  await request.subjectPublicKeyInfo.importKey(keys.publicKey)
  await request.sign(keys.privateKey, 'SHA-256')
  const der = request.toSchema(true).toBER(false)
  return { key: keys.privateKey, csr: toPem('CERTIFICATE REQUEST', der), sha256: hex(await crypto.subtle.digest('SHA-256', der)) }
}

const certificate = der => new Certificate({ schema: fromBER(der).result })

/** The certificate's public key is the one of this private key. */
async function matches(key, cert) {
  const { x, y } = await crypto.subtle.exportKey('jwk', key)
  const own = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y }, EC, true, [])
  return hex(await crypto.subtle.exportKey('spki', own)) === hex(cert.subjectPublicKeyInfo.toSchema().toBER(false))
}

/**
 * The PKCS#12 file (RFC 7292): the key, its certificate and the CAs, all
 * encrypted with AES-256. `name` is how a certificate store shows it.
 */
export async function pkcs12({ key, pem, chain = [], password, name }) {
  const own = fromPem(pem)
  if (!await matches(key, certificate(own))) throw new Error('the certificate is not of this key')
  const secret = new TextEncoder().encode(password).buffer
  const protection = () => ({
    password: secret, contentEncryptionAlgorithm: { name: 'AES-CBC', length: 256 }, hmacHashAlgorithm: 'SHA-256', iterationCount: KEY_ITERATIONS,
  })
  // It only ties the key to its certificate inside the file: any value is valid.
  const id = new OctetString({ valueHex: await crypto.subtle.digest('SHA-256', own) })
  const ownAttributes = () => [
    new Attribute({ type: OID.friendlyName, values: [new BmpString({ value: name })] }),
    new Attribute({ type: OID.localKeyId, values: [id] }),
  ]

  const shrouded = new PKCS8ShroudedKeyBag({
    parsedValue: new PrivateKeyInfo({ schema: fromBER(await crypto.subtle.exportKey('pkcs8', key)).result }),
  })
  await shrouded.makeInternalValues(protection())
  const certBag = (der, bagAttributes) => new SafeBag({
    bagId: OID.certBag, bagValue: new CertBag({ parsedValue: certificate(der) }), bagAttributes,
  })
  const safe = new AuthenticatedSafe({
    parsedValue: {
      safeContents: [
        { privacyMode: 1, value: new SafeContents({ safeBags: [certBag(own, ownAttributes()), ...chain.map(c => certBag(fromPem(c)))] }) },
        { privacyMode: 0, value: new SafeContents({ safeBags: [new SafeBag({ bagId: OID.shroudedKeyBag, bagValue: shrouded, bagAttributes: ownAttributes() })] }) },
      ],
    },
  })
  await safe.makeInternalValues({ safeContents: [protection(), {}] })
  const pfx = new PFX({ parsedValue: { integrityMode: 0, authenticatedSafe: safe } })
  await pfx.makeInternalValues({ password: secret, iterations: MAC_ITERATIONS, pbkdf2HashAlgorithm: 'SHA-256', hmacHashAlgorithm: 'SHA-256' })
  return pfx.toSchema().toBER(false)
}
