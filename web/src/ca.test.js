import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  compact, nationalIdError, personErrors, personBody, personSubject, passwordErrors, legalErrors, legalBody, legalSubject,
  fileName, registerRows, filterRegister, providers, crlState, caErrorText, phaseOf, caSummary, newPassword,
} from './ca.js'

const now = new Date('2026-12-19T10:00:00Z')
const person = { profile: 'person', document: 'national', given: 'Núria', surname: 'Puig Test', nationalId: '99999999R' }
const testDocuments = { documents: ['IDCES-99999999R', 'IDCES-00000000T', 'IDCES-X0000000T', 'PASFR-PAB123456'], passport_prefix: 'TEST' }
const corporate = { ...person, profile: 'person_corporate', entityName: 'Entitat (TEST)', entityId: 'VATES-B00000000' }
const passport = { ...person, document: 'passport', nationalId: '', passport: 'PAB123456', passportCountry: 'FR' }
const seal = {
  profile: 'seal', country: 'ES', entityName: 'Entitat (TEST)', entityId: 'VATES-B00000000', unit: '', commonName: 'Segell',
  environment: 'dev', holder: 'fikua-sign:entitat-dev-001', needsCsr: false,
}
const access = { ...seal, profile: 'access', host: 'verifier.example.com', uris: 'https://example.com/contacte', emails: '', holder: 'external:verifier' }

test('DNI and NIE: format and letter', () => {
  for (const id of ['99999999R', '00000000T', 'X0000000T', 'Y0000000Z', 'Z0000000M']) assert.equal(nationalIdError(id), '', id)
  assert.match(nationalIdError('99999999A'), /lletra no correspon/)
  for (const id of ['9999999R', 'W0000000T', '999999999', '99999999r']) assert.match(nationalIdError(id), /Un DNI/, id)
  assert.match(nationalIdError(''), /Cal/)
  assert.equal(compact(' 99.999.999-r '), '99999999R')
})

test('a person: what is wrong, field by field', () => {
  assert.deepEqual(personErrors(person, testDocuments), {})
  assert.deepEqual(personErrors(passport, testDocuments), {})
  assert.deepEqual(personErrors(corporate, testDocuments), {})
  assert.deepEqual(Object.keys(personErrors({ ...person, given: '', surname: '', nationalId: '1' }, testDocuments)), ['given', 'surname', 'nationalId'])
  assert.deepEqual(Object.keys(personErrors({ ...passport, passport: 'a', passportCountry: 'Fr' }, testDocuments)), ['passport', 'passportCountry'])
  assert.deepEqual(Object.keys(personErrors({ ...corporate, entityName: '', entityId: 'B00000000' }, testDocuments)), ['entityName', 'entityId'])
  // The common name is both: 64 characters at most.
  assert.deepEqual(Object.keys(personErrors({ ...person, given: 'a'.repeat(40), surname: 'b'.repeat(40) }, testDocuments)), ['surname'])
})

test('a person: the request has only what its type takes', () => {
  assert.deepEqual(personBody(person, 'CSR'), { profile: 'person', csr: 'CSR', person: { given_name: 'Núria', surname: 'Puig Test', national_id: '99999999R' } })
  assert.deepEqual(personBody({ ...corporate, ...passport, profile: 'person_corporate' }, 'CSR').person, {
    given_name: 'Núria', surname: 'Puig Test', passport: 'PAB123456', passport_country: 'FR', entity: { name: 'Entitat (TEST)', id: 'VATES-B00000000' },
  })
  // Fields of a type that is no longer chosen do not travel.
  assert.equal(personBody({ ...corporate, profile: 'person' }, 'CSR').person.entity, undefined)
})

test('a person: the subject before issuing', () => {
  const value = (f, what) => personSubject(f).find(([k]) => k.includes(what))?.[1]
  assert.equal(value(person, 'CN'), 'Núria Puig Test')
  assert.equal(value(person, 'serialNumber'), 'IDCES-99999999R')
  assert.equal(value(passport, 'serialNumber'), 'PASFR-PAB123456')
  assert.equal(value(person, '(O)'), undefined)
  assert.equal(value(corporate, 'organizationIdentifier'), 'VATES-B00000000')
  assert.deepEqual(personSubject({ profile: 'person', given: '', surname: '', nationalId: '' }), [['País (C)', 'ES']])
})

test('password of the .p12', () => {
  assert.deepEqual(passwordErrors('una frase llarga', 'una frase llarga'), {})
  assert.deepEqual(Object.keys(passwordErrors('curta', 'altra')), ['password', 'repeated'])
})

test('a generated password', () => {
  const many = Array.from({ length: 200 }, () => newPassword())
  for (const password of many) assert.match(password, /^([0-9a-hjkmnp-tv-z]{5}-){3}[0-9a-hjkmnp-tv-z]{5}$/)
  assert.equal(new Set(many).size, many.length)
  // Every letter comes out.
  assert.equal(new Set(many.join('').replaceAll('-', '')).size, 32)
  assert.deepEqual(passwordErrors(many[0], many[0]), {})
})

test('a legal person: what is wrong', () => {
  assert.deepEqual(legalErrors(seal), {})
  assert.deepEqual(legalErrors(access), {})
  assert.deepEqual(legalErrors({ ...seal, environment: '', holder: 'external:sistema' }), {})
  assert.deepEqual(Object.keys(legalErrors({ ...seal, holder: 'fikua-sign:entitat-stg-001' })), ['holder'])
  assert.deepEqual(Object.keys(legalErrors({ ...seal, holder: 'fikua-sign:entitat' })), ['holder'])
  assert.deepEqual(Object.keys(legalErrors({ ...seal, commonName: 'Segell DEV' })), ['commonName'])
  assert.deepEqual(Object.keys(legalErrors({ ...seal, needsCsr: true, csr: 'x' })), ['csr'])
  assert.deepEqual(Object.keys(legalErrors({ ...access, environment: '', host: 'https://x', uris: '' })), ['environment', 'host', 'uris'])
  assert.deepEqual(legalErrors({ ...access, uris: '', emails: 'suport@example.com' }), {})
})

test('a legal person: request and subject', () => {
  assert.deepEqual(legalBody(seal, 'CSR'), {
    profile: 'seal', holder: 'fikua-sign:entitat-dev-001', csr: 'CSR', environment: 'dev',
    legal: { country: 'ES', entity: { name: 'Entitat (TEST)', id: 'VATES-B00000000' }, common_name: 'Segell' },
  })
  assert.deepEqual(legalBody({ ...access, emails: 'a@example.com, b@example.com' }, 'CSR').contact,
    { host: 'verifier.example.com', uris: ['https://example.com/contacte'], emails: ['a@example.com', 'b@example.com'] })
  assert.equal(legalSubject(seal).at(-1)[1], 'Segell DEV (TEST)')
  assert.equal(legalSubject({ ...seal, environment: '' }).at(-1)[1], 'Segell')
  assert.deepEqual(legalSubject(access).slice(-2).map(([, v]) => v), ['Segell', 'verifier.example.com'])
})

test('file names', () => {
  assert.equal(fileName('CN=Núria Puig Test,serialNumber=IDCES-99999999R,C=ES'), 'nuria-puig-test')
  assert.equal(fileName('CN=(TEST)'), 'test')
  assert.equal(fileName('CN=—'), 'certificat')
})

const entry = (name, from, to, more = {}) => ({
  id: name, authority: 'sandbox-qtsp/ca-persons', profile: 'person', status: 'valid', serial: '0A', issuer: 'CN=Sandbox Persons CA (TEST),C=ES',
  subject: `CN=${name},C=ES`, not_before: from, not_after: to, holder: 'p12:console', ...more,
})

test('register: state, order and filter', () => {
  const rows = registerRows([
    entry('vell', '2024-01-01T00:00:00Z', '2026-01-01T00:00:00Z', { status: 'expired' }),
    entry('nou', '2026-12-01T00:00:00Z', '2028-12-01T00:00:00Z'),
    entry('aviat', '2025-01-01T00:00:00Z', '2027-01-01T00:00:00Z', { authority: 'sandbox-qtsp/ca-seals', profile: 'seal' }),
    entry('revocat', '2026-11-01T00:00:00Z', '2028-11-01T00:00:00Z', { status: 'revoked' }),
  ], now)
  assert.deepEqual(rows.map(r => [r.name, r.phase]), [['nou', 'valid'], ['revocat', 'revoked'], ['aviat', 'expiring'], ['vell', 'expired']])
  const names = (...args) => filterRegister(rows, ...args).map(r => r.name)
  assert.deepEqual(names('', 'revoked'), ['revocat'])
  assert.deepEqual(names('segell', ''), ['aviat'])
  assert.deepEqual(names('', '', 'sandbox-qtsp/ca-seals'), ['aviat'])
  assert.deepEqual(names('0a', 'valid'), ['nou'])
  // Revoked wins over expired, as in the service.
  assert.equal(phaseOf(entry('x', '2024-01-01T00:00:00Z', '2025-01-01T00:00:00Z', { status: 'revoked' }), now), 'revoked')
})

test('authorities under their root, and their CRLs', () => {
  const ca = (id, from, to, root = false) => ({ id, root, crl: { this_update: from, next_update: to } })
  const root = ca('a/root', '2026-01-01T00:00:00Z', '2027-02-01T00:00:00Z', true)
  const one = ca('a/ca-1', '2026-12-19T01:00:00Z', '2026-12-26T01:00:00Z')
  const list = [root, one, ca('b/root', '2026-12-01T00:00:00Z', '2027-12-31T00:00:00Z', true), ca('b/ca-2', '2026-12-16T00:00:00Z', '2026-12-23T00:00:00Z')]
  assert.deepEqual(providers(list).map(p => [p.root.id, p.issuing.map(a => a.id)]), [['a/root', ['a/ca-1']], ['b/root', ['b/ca-2']]])
  assert.equal(crlState(one, now).tone, 'success')
  assert.equal(crlState(list[3], now).label, 'CRL endarrerida')
  assert.equal(crlState(ca('x/ca', '2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z'), now).tone, 'error')
  assert.equal(crlState(root, new Date('2027-01-20T00:00:00Z')).tone, 'warning')
})

test('errors of the CA service', () => {
  assert.match(caErrorText({ error: 'already_revoked' }), /ja està revocat/)
  assert.match(caErrorText({ error: 'invalid_request', description: 'invalid request: the country: two letters' }), /refusat: the country/)
  assert.match(caErrorText(new TypeError('Failed to fetch')), /connexió/)
})

test('summary of the home page', () => {
  const ca = (id, root, from, to) => ({ id, root, subject: `CN=${id}`, crl: { this_update: from, next_update: to } })
  const s = caSummary([
    ca('root', true, '2026-12-01T00:00:00Z', '2027-12-31T00:00:00Z'), ca('bona', false, '2026-12-19T01:00:00Z', '2026-12-26T01:00:00Z'),
    ca('vella', false, '2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z'),
  ], [entry('a', '2026-12-01T00:00:00Z', '2028-12-01T00:00:00Z'), entry('b', '2026-12-01T00:00:00Z', '2028-12-01T00:00:00Z', { status: 'revoked' })], now)
  assert.deepEqual([s.issuing, s.valid, s.revoked, s.lateCrls], [2, 1, 1, 1])
  assert.deepEqual(s.alerts.map(a => [a.tone, a.title]), [['error', 'vella: CRL caducada.']])
})

test('finds the document of a person as the CA does (internal/ca/documents_test.go)', () => {
  const field = text => 'unit' in legalErrors({ ...seal, unit: text }, testDocuments)
  for (const text of ['87654321X', 'Segell 87.654.321 - x', 'DNI87654321X', 'ES-X1234567L_dev', 'k 1234567 l', '1 87654321X', '99999999R i 87654321X', '2024X1234567L', '1k1234567l', '12345678X1234567L']) assert.ok(field(text), text)
  for (const text of ['99.999.999-R', 'Segell 2026-12-29 A', '87654321A', '187654321X', '87654321Xarxa', 'B12345674', 'VATES-87654321A']) assert.ok(!field(text), text)
  const id = entityId => 'entityId' in legalErrors({ ...seal, entityId }, testDocuments)
  for (const entityId of ['VATES-87654321A', 'NTRES-m1234567a', 'VATES-ES87654321A', 'VATES-1X1234567L', 'NTRFR-87654321X']) assert.ok(id(entityId), entityId)
  for (const entityId of ['VATES-99999999R', 'VATES-B12345674', 'VATES-Q1234567C', 'VATCY-87654321A']) assert.ok(!id(entityId), entityId)
  assert.ok('surname' in personErrors({ ...person, given: '87654321', surname: 'X' }, testDocuments))
  assert.deepEqual(legalErrors({ ...seal, unit: '87654321X' }, null), {}, 'without the list, the CA decides')
})
