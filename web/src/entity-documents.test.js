// Acceptance tests of fikua-platform-iac#341: no document of a real person enters by the fields of an entity.
// Every document here is invented.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { legalErrors, personErrors } from './ca.js'

// The view's modules listen to the page when they load; its HTML needs no page.
globalThis.addEventListener ??= () => {}
const { legalForm } = await import('./views/ca/issue.js')

// What Fikua CA answers to GET /test-documents, without and with authorised documents.
const ALWAYS = ['IDCES-99999999R', 'IDCES-00000000T', 'IDCES-X0000000T']
const withoutList = { documents: ALWAYS, passport_prefix: 'TEST' }
const withList = { documents: [...ALWAYS, 'IDCES-12345678Z', 'PASFR-AB12345'], passport_prefix: 'TEST' }

const entity = { entityName: 'Entitat', entityId: 'VATES-B00000000' }
const person = { profile: 'person', document: 'national', given: 'Núria', surname: 'Prova', nationalId: '99999999R', passport: '', passportCountry: '' }
const seal = { ...entity, profile: 'seal', country: 'ES', unit: 'Unitat', commonName: 'Servei', environment: '', holder: 'external:sistema', needsCsr: false }

// Each profile: a right form, its errors, and its free texts.
const FORMS = {
  person: { f: person, errors: personErrors, texts: ['given', 'surname'] },
  person_corporate: { f: { ...person, ...entity, profile: 'person_corporate' }, errors: personErrors, texts: ['given', 'surname', 'entityName'] },
  seal: { f: seal, errors: legalErrors, texts: ['entityName', 'unit', 'commonName'] },
  wallet: { f: { ...seal, profile: 'wallet' }, errors: legalErrors, texts: ['entityName', 'unit', 'commonName'] },
  access: {
    f: { ...seal, profile: 'access', environment: 'dev', host: 'verifier.example.com', uris: 'https://example.com/contacte', emails: '' },
    errors: legalErrors, texts: ['entityName', 'unit', 'commonName'],
  },
}
const LEGAL = ['seal', 'wallet', 'access']
const WITH_ENTITY = ['person_corporate', ...LEGAL]

const errorsOf = (profile, change, testDocuments) => FORMS[profile].errors({ ...FORMS[profile].f, ...change }, testDocuments)

function accepted(profile, field, value, testDocuments) {
  assert.deepEqual(errorsOf(profile, { [field]: value }, testDocuments), {}, `${profile}, ${field}: ${value}`)
}

/** Only this field is wrong, and the text says that it is because of a person's document. */
function refused(profile, field, value, testDocuments) {
  const errors = errorsOf(profile, { [field]: value }, testDocuments)
  assert.deepEqual(Object.keys(errors), [field], `${profile}, ${field}: ${value}`)
  assert.match(errors[field], /\b(DNI|NIE|NIF|persona|persones)\b/i, `${profile}, ${field}: ${value}: does not say why`)
}

const texts = value => Object.entries(FORMS).flatMap(([profile, { texts }]) => texts.map(field => [profile, field, value]))

test('example 1: normal entities are accepted', () => {
  const ids = [
    'NTRES-SANDBOXPID', 'VATES-B12345674', 'NTRES-OIDFCONFORMANCE', 'VATES-B00000000',
    'VATES-A12345674', 'VATES-Q1234567D', 'VATES-N1234567D', 'NTRES-1234567890123',
  ]
  for (const id of ids) for (const profile of WITH_ENTITY) accepted(profile, 'entityId', id, withoutList)
  // Nine digits, whose end looks like a DNI; and a date, whose letter is T.
  for (const text of ['Entitat B12345674', 'Projecte 1234567890123', 'Lot 123456789D', 'Segell 2026-12-29 Test']) {
    for (const row of texts(text)) accepted(...row, withoutList)
  }
  for (const holder of ['fikua-sign:entitat-001', 'external:lot-123456789d', 'external:sistema-20261229-test']) {
    for (const profile of LEGAL) accepted(profile, 'holder', holder, withoutList)
  }
})

test('example 2: an identifier with the DNI, the NIE or the NIF (K, L, M) of a person is refused, and the text says why', () => {
  const ids = [
    'VATES-12345678Z', 'VATES-87654321X', 'VATES-87654321x', 'NTRES-87654321X', 'NTRES-X1234567L', 'VATES-Y1234567X', 'VATES-Z1234567R',
    'VATES-K1234567L', 'VATES-L1234567L', 'VATES-M1234567L', 'NTRES-m1234567l',
  ]
  for (const id of ids) for (const profile of WITH_ENTITY) refused(profile, 'entityId', id, withoutList)
})

test('example 4: a DNI or a NIE in a text is refused, however it is written', () => {
  const written = [
    '87654321X', 'Prova 87654321X', 'Prova (87654321X) Test', 'Prova 87654321x', 'Prova 87.654.321-X', 'Prova 87.654.321-x Test', 'Prova 87654321-X',
    'Prova 87654321 X', 'Prova 87 654 321 X', 'X1234567L', 'Prova x-1.234.567-l', 'Prova Y-1234567-X', 'Prova Z 1234567 R',
  ]
  for (const text of written) for (const row of texts(text)) refused(...row, withList)
})

test('example 4: a DNI or a NIE in the holder of the key is refused', () => {
  const holders = [
    'external:87654321X', 'external:nuria-87654321x', 'external:nuria_87654321X', 'external:87.654.321-x', 'fikua-sign:x-87654321x-001',
    'external:X1234567L', 'external:x-1.234.567-l',
  ]
  for (const holder of holders) for (const profile of LEGAL) refused(profile, 'holder', holder, withList)
})

test('example 5: an allowed document, always or by the list, is accepted as the identifier', () => {
  for (const profile of WITH_ENTITY) {
    for (const id of ['VATES-99999999R', 'VATES-00000000T', 'VATES-X0000000T', 'NTRES-99999999R']) accepted(profile, 'entityId', id, withoutList)
    accepted(profile, 'entityId', 'VATES-12345678Z', withList)
  }
})

test('example 7: the form of an entity says, before its first field, that the data must be invented', () => {
  assert.equal(typeof legalForm, 'function', 'views/ca/issue.js does not export legalForm')
  for (const access of [false, true]) {
    const html = legalForm(access, [{ id: 'entitat-dev-001', status: 'pending' }])
    const notice = html.indexOf('Només dades inventades.')
    const first = html.search(/<(input|select|textarea)/)
    assert.ok(first >= 0 && notice >= 0 && notice < first, `access ${access}: notice at ${notice}, first field at ${first}`)
  }
})
