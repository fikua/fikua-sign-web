// Pure helpers of the Fikua CA section: no DOM, no network, tested with node --test.
// The CA service checks everything again: these rules only tell earlier what is wrong.
import { certPhase, commonName, CERT_PHASES } from './format.js'

/** What the CA issues (fikua-docs ADR 0022, section 3). */
export const PROFILES = {
  person: { label: 'Persona física', note: 'Una persona inventada, amb un document de prova.', kind: 'person' },
  person_corporate: { label: 'Persona vinculada a una entitat', note: 'Certificat corporatiu: una persona inventada i l\'organització on treballa.', kind: 'person' },
  seal: { label: 'Segell electrònic', note: 'Una organització que segella documents o credencials.', kind: 'legal' },
  wallet: { label: 'Proveïdor de cartera', note: 'Signa les atestacions de les seves carteres.', kind: 'legal' },
  access: { label: 'Accés a la cartera', note: 'Un servei que demana o emet credencials.', kind: 'legal' },
}

const REGISTERED = { issuing_ca: 'CA emissora', root: 'CA arrel', list_signer: 'Signant de llista', legacy_ca: 'CA antiga' }

export const profileLabel = profile => PROFILES[profile]?.label ?? REGISTERED[profile] ?? profile

/** The reasons a certificate of this PKI can be revoked for (RFC 5280, 5.3.1). */
export const REASONS = {
  unspecified: 'Sense motiu concret',
  keyCompromise: 'La clau s\'ha perdut o l\'ha vist algú altre',
  superseded: 'N\'hi ha un de nou que el substitueix',
  cessationOfOperation: 'Ja no es fa servir',
  affiliationChanged: 'Han canviat les dades o l\'entitat',
  privilegeWithdrawn: 'Ja no hi té dret',
}

export const ENVIRONMENTS = [['dev', 'DEV'], ['stg', 'STG'], ['pro', 'PRO'], ['ohvea', 'OHVEA']]

const NAME_MAX = 64
const ENTITY_ID = /^(VAT|NTR|PSD|LEI)[A-Z]{2}-[A-Za-z0-9]+$/
const COUNTRY = /^[A-Z]{2}$/
const PASSPORT = /^[A-Z0-9]{5,20}$/
const NATIONAL_ID = /^([0-9]{8}|[XYZ][0-9]{7})[A-Z]$/
const HOLDER = /^(fikua-sign|external):[A-Za-z0-9._-]+$/
const HOST = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/
const LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE'

export const PASSWORD_MIN = 12

/** "12.345.678-z" → "12345678Z". */
export const compact = value => String(value ?? '').replace(/[\s.-]/g, '').toUpperCase()

/** The letter that a DNI, a NIE or a NIF with K, L or M must end with. */
const controlLetter = id => LETTERS[Number(id.slice(0, -1).replace(/^[XYZ]/, c => 'XYZ'.indexOf(c)).replace(/^[KLM]/, '')) % 23]

/** '' if the DNI or NIE is right; if not, what is wrong. */
export function nationalIdError(id) {
  if (!id) return 'Cal el DNI o el NIE.'
  if (!NATIONAL_ID.test(id)) return 'Un DNI té 8 xifres i una lletra; un NIE, X, Y o Z, 7 xifres i una lletra.'
  // Not the right letter: the mistake may be in a digit.
  return controlLetter(id) === id.at(-1) ? '' : 'La lletra no correspon al número.'
}

const DNI = /^IDCES-[0-9]/

/** The test documents of the CA in words: { national, passport }. */
export function testDocumentTexts({ documents, passport_prefix: prefix }) {
  const national = documents.filter(d => d.startsWith('IDCES-'))
  const numbers = of => national.filter(d => DNI.test(d) === of).map(d => d.slice('IDCES-'.length)).join(', ')
  const passports = documents.filter(d => d.startsWith('PAS')).map(d => `${d.slice(6)} (${d.slice(3, 5)})`)
  return {
    national: `Només documents de prova. DNI: ${numbers(true)}. NIE: ${numbers(false)}.`,
    passport: `Només documents de prova: un número que comenci per ${prefix}${passports.length ? `, o ${passports.join(', ')}` : ''}.`,
  }
}

const LEGAL_NIF = /^[A-Z]{3}ES-(?:.*\D)?(\d{8}[A-Z]|[XYZKLM]\d{7}[A-Z])$/
// Every place where a document can start, also with dots, hyphens or spaces.
const PERSONAL_ID = /(?=([\dXYZKLM](?:[^\dA-Z]{0,3}\d){7})[^\dA-Z]{0,3}([A-Z])(?![\dA-Z]))/g

/** The documents of persons (DNI, NIE, or NIF with K, L or M) in a text. */
function personalIds(text) {
  const upper = text.toUpperCase()
  // A longer number does not have a DNI, but a digit can go before a letter.
  const inNumber = at => /^\d\d/.test(upper.slice(Math.max(at - 1, 0), at + 1))
  return [...upper.matchAll(PERSONAL_ID)]
    .filter(({ index }) => !inNumber(index))
    .map(([, digits, letter]) => digits.replaceAll(/[^\dA-Z]/g, '') + letter)
    .filter(id => controlLetter(id) === id.at(-1))
}

/**
 * '' if the text has no document of a person, or a test one. Without the list
 * of the CA it says nothing: the CA checks it. `more` are other documents found.
 */
function personalError(text, testDocuments, more = []) {
  if (!testDocuments || !text) return ''
  return [...personalIds(text), ...more].every(id => testDocuments.documents.includes(`IDCES-${id}`)) ? ''
    : `Hi ha el document d'una persona. ${testDocumentTexts(testDocuments).national}`
}

/** '' if the document, as it is in the serialNumber, is one of the CA's test documents. */
const notForTests = (serialNumber, testDocuments, text) => testDocuments.documents.includes(serialNumber) ? '' : text

function passportError({ passport, passportCountry }, testDocuments) {
  if (!PASSPORT.test(passport)) return 'De 5 a 20 lletres o xifres.'
  if (passport.startsWith(testDocuments.passport_prefix)) return ''
  return notForTests(`PAS${passportCountry}-${passport}`, testDocuments, testDocumentTexts(testDocuments).passport)
}

function nameError(value, missing) {
  if (!value) return missing
  return [...value].length > NAME_MAX ? `Com a molt, ${NAME_MAX} caràcters.` : ''
}

function entityErrors({ entityName, entityId }, testDocuments) {
  return {
    entityName: nameError(entityName, 'Cal el nom de l\'entitat.') || personalError(entityName, testDocuments),
    entityId: ENTITY_ID.test(entityId) ? personalError(entityId, testDocuments, LEGAL_NIF.exec(entityId.toUpperCase())?.slice(1)) : 'Tipus, país, guionet i número. Per exemple, VATES-B00000000.',
  }
}

const onlyWrong = errors => Object.fromEntries(Object.entries(errors).filter(([, text]) => text))

/**
 * The wrong fields of a person's form: {field: text}. `testDocuments` is what
 * the CA accepts: a person's document must be one that nobody has.
 */
export function personErrors(f, testDocuments) {
  const passport = f.document === 'passport'
  return onlyWrong({
    given: nameError(f.given, 'Cal el nom.') || personalError(f.given, testDocuments),
    surname: nameError(f.surname, 'Calen els cognoms.') ||
      ([...`${f.given} ${f.surname}`].length > NAME_MAX ? `El nom i els cognoms junts, com a molt ${NAME_MAX} caràcters.` : '') ||
      personalError(f.surname, testDocuments) || (personalError(f.given, testDocuments) ? '' : personalError(`${f.given} ${f.surname}`, testDocuments)),
    nationalId: passport ? '' : nationalIdError(f.nationalId) ||
      notForTests(`IDCES-${f.nationalId}`, testDocuments, testDocumentTexts(testDocuments).national),
    passport: passport ? passportError(f, testDocuments) : '',
    passportCountry: passport && !COUNTRY.test(f.passportCountry) ? 'Dues lletres: ES, FR...' : '',
    ...(f.profile === 'person_corporate' ? entityErrors(f, testDocuments) : {}),
  })
}

// Crockford's base 32: no i, l, o or u, so nothing looks like 1 or 0 when it is read or typed.
const BASE32 = [...'0123456789', ...'abcdefghjkmnpqrstvwxyz']

/** A random password of 20 characters (100 bits), in groups: "k7mwp-3xq9d-...". */
export function newPassword() {
  const letters = Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => BASE32[byte & 31])
  return letters.join('').match(/.{5}/g).join('-')
}

/** The wrong fields of the password of a .p12. */
export function passwordErrors(password, repeated) {
  return onlyWrong({
    password: [...password].length < PASSWORD_MIN ? `Com a mínim, ${PASSWORD_MIN} caràcters.` : '',
    repeated: password === repeated ? '' : 'No és la mateixa contrasenya.',
  })
}

const entity = f => ({ name: f.entityName, id: f.entityId })

/** What the CA service takes for a person. */
export function personBody(f, csr) {
  const document = f.document === 'passport' ? { passport: f.passport, passport_country: f.passportCountry } : { national_id: f.nationalId }
  return {
    profile: f.profile, csr,
    person: { given_name: f.given, surname: f.surname, ...document, ...(f.profile === 'person_corporate' ? { entity: entity(f) } : {}) },
  }
}

const present = rows => rows.filter(([, value]) => value)

/** The certificate's subject as the CA writes it: [[what, value]], in its order. */
export function personSubject(f) {
  const passport = f.document === 'passport'
  const number = passport ? f.passport && `PAS${f.passportCountry}-${f.passport}` : f.nationalId && `IDCES-${f.nationalId}`
  return present([
    ['País (C)', 'ES'],
    ...(f.profile === 'person_corporate' ? [['Organització (O)', f.entityName], ['Identificador (organizationIdentifier)', f.entityId]] : []),
    ['Nom (GN)', f.given], ['Cognoms (SN)', f.surname], ['Document (serialNumber)', number],
    ['Nom comú (CN)', [f.given, f.surname].filter(Boolean).join(' ')],
  ])
}

const list = value => String(value ?? '').split(/[\s,;]+/).filter(Boolean)

/** The environments that a holder names, as words. */
const named = holder => holder.split(/[-:._]/).filter(word => ENVIRONMENTS.some(([id]) => id === word))

/** The wrong fields of the form of a seal, a wallet provider or an access certificate. */
export function legalErrors(f, testDocuments) {
  const access = f.profile === 'access'
  const others = named(f.holder)
  let holder = HOLDER.test(f.holder) ? '' : 'Lletres, xifres, punts i guionets.'
  if (!holder && !access && f.environment && (others.length === 0 || others.some(e => e !== f.environment))) {
    holder = `El nom ha de dir l'entorn triat (${f.environment}), i cap altre.`
  }
  holder ||= personalError(f.holder, testDocuments)
  const contacts = [...list(f.uris), ...list(f.emails)]
  return onlyWrong({
    ...entityErrors(f, testDocuments),
    country: COUNTRY.test(f.country) ? '' : 'Dues lletres: ES, FR, EU...',
    unit: f.unit ? nameError(f.unit, '') || personalError(f.unit, testDocuments) : '',
    commonName: nameError(f.commonName, 'Cal el nom comú.') ||
      (!access && f.environment && /(DEV|STG|PRO|OHVEA|\(TEST\))/.test(f.commonName) ? 'Sense l\'entorn ni (TEST): els hi posa la CA.' : '') || personalError(f.commonName, testDocuments),
    environment: access && !f.environment ? 'Cal l\'entorn: cada un té la seva CA.' : '',
    holder,
    host: access && !HOST.test(f.host) ? 'El nom del servidor, sense https://. Per exemple, verifier.example.com.' : '',
    uris: access && (!contacts.length || list(f.uris).some(u => !/^https:\/\/[^/]+/.test(u))) ? 'Cal un contacte: una adreça https o un correu.' : '',
    csr: f.needsCsr && !/^\s*-----BEGIN CERTIFICATE REQUEST-----[\s\S]+-----END CERTIFICATE REQUEST-----\s*$/.test(f.csr)
      ? 'Enganxa una sola CSR en PEM (-----BEGIN CERTIFICATE REQUEST-----).' : '',
  })
}

export function legalBody(f, csr) {
  return {
    profile: f.profile, holder: f.holder, csr, ...(f.environment ? { environment: f.environment } : {}),
    legal: { country: f.country, entity: entity(f), ...(f.unit ? { unit: f.unit } : {}), common_name: f.commonName },
    ...(f.profile === 'access' ? { contact: { host: f.host, uris: list(f.uris), emails: list(f.emails) } } : {}),
  }
}

export function legalSubject(f) {
  const suffix = f.profile !== 'access' && f.environment ? ` ${f.environment.toUpperCase()} (TEST)` : ''
  return present([
    ['País (C)', f.country], ['Organització (O)', f.entityName], ['Identificador (organizationIdentifier)', f.entityId],
    ['Unitat (OU)', f.unit], ['Nom comú (CN)', f.commonName && f.commonName + suffix],
    ...(f.profile === 'access' ? [['Servei (SAN)', f.host]] : []),
  ])
}

/** A name for the files of a certificate: "Núria Puig" → "nuria-puig". */
export function fileName(subject) {
  const slug = commonName(subject).normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')
  return slug.replace(/^-/, '').replace(/-$/, '') || 'certificat'
}

export const PHASES = { ...CERT_PHASES, revoked: { label: 'Revocat', tone: 'error' } }

const cert = c => ({ notAfter: c.not_after })

/** valid, expiring (30 days or less), expired or revoked. */
export const phaseOf = (c, now = new Date()) => c.status === 'revoked' ? 'revoked' : certPhase(cert(c), now)

/** The register, the latest issued first. */
export function registerRows(certificates, now = new Date()) {
  return certificates
    .map(c => ({ ...c, name: commonName(c.subject), issuerName: commonName(c.issuer), phase: phaseOf(c, now) }))
    .sort((a, b) => new Date(b.not_before) - new Date(a.not_before) || a.name.localeCompare(b.name))
}

/** The rows with a phase and an authority ('' for all) that contain the text. */
export function filterRegister(rows, q, phase, authority = '') {
  const needle = q.trim().toLowerCase()
  return rows.filter(r => (!phase || r.phase === phase) && (!authority || r.authority === authority) &&
    (!needle || [r.subject, r.issuerName, r.serial, r.holder, profileLabel(r.profile)].some(v => v.toLowerCase().includes(needle))))
}

/** The CAs under their root: [{root, issuing: []}]. */
export function providers(authorities) {
  const of = a => a.id.slice(0, a.id.lastIndexOf('/'))
  return authorities.filter(a => a.root).map(root => ({ root, issuing: authorities.filter(a => !a.root && of(a) === of(root)) }))
}

/** The state of a CRL: a validator rejects the certificates of a CA whose CRL has ended. */
export function crlState(authority, now = new Date()) {
  const left = new Date(authority.crl.next_update) - now
  if (left < 0) return { label: 'CRL caducada', tone: 'error' }
  // The service signs an issuing CA's CRL every day, for 7 days.
  if (!authority.root && now - new Date(authority.crl.this_update) > 2 * 864e5) return { label: 'CRL endarrerida', tone: 'warning' }
  if (authority.root && left < 30 * 864e5) return { label: 'CRL caduca aviat', tone: 'warning' }
  return { label: 'CRL al dia', tone: 'success' }
}

/** The figures and the warnings of the home page. */
export function caSummary(authorities, certificates, now = new Date()) {
  const rows = registerRows(certificates, now)
  const late = authorities.filter(a => crlState(a, now).tone !== 'success')
  return {
    issuing: authorities.filter(a => !a.root).length,
    valid: rows.filter(r => r.status === 'valid').length,
    revoked: rows.filter(r => r.status === 'revoked').length,
    lateCrls: late.length,
    alerts: late.map(a => ({
      tone: crlState(a, now).tone, title: `${commonName(a.subject)}: ${crlState(a, now).label}.`,
      text: a.root ? 'Es renova amb pki.sh i l\'USB de la CA arrel.' : 'El servei la renova cada dia: mira\'n els registres.', href: '#/ca',
    })),
  }
}

/** The message of an error of the CA service, in the console's language when it is a known one. */
export function caErrorText(err) {
  const known = {
    already_revoked: 'Aquest certificat ja està revocat.',
    offline_ca: 'L\'ha emès una CA arrel, que és fora de línia: es revoca amb pki.sh i el seu USB.',
    not_found: 'Aquest certificat no és al registre.',
    forbidden: 'El teu compte no és al grup pki-operators.',
    temporarily_unavailable: 'Fikua CA no respon ara mateix. Torna-ho a provar d\'aquí a uns minuts.',
    internal: 'Fikua CA no ho ha pogut fer. El motiu és als registres d\'OpenObserve.',
  }
  if (known[err?.error]) return known[err.error]
  if (err?.error === 'invalid_request') return `La CA ho ha refusat: ${String(err.description ?? '').replace(/^invalid request: /, '')}.`
  return 'No hi ha connexió amb la consola. Torna-ho a provar.'
}
