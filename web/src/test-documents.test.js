// Acceptance tests: the form of a person only takes test documents. Every document here is invented.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compact, personErrors } from './ca.js'

// What Fikua CA answers to GET /test-documents, with two authorised documents.
const ALWAYS = ['IDCES-99999999R', 'IDCES-00000000T', 'IDCES-X0000000T']
const withList = { documents: [...ALWAYS, 'IDCES-12345678Z', 'PASFR-AB12345'], passport_prefix: 'TEST' }
const withoutList = { documents: ALWAYS, passport_prefix: 'TEST' }

const names = { profile: 'person', given: 'Núria', surname: 'Puig Test' }
const dni = nationalId => ({ ...names, document: 'national', nationalId, passport: '', passportCountry: '' })
const passport = (passportCountry, number) => ({ ...names, document: 'passport', nationalId: '', passport: number, passportCountry })
const corporate = f => ({ ...f, profile: 'person_corporate', entityName: 'Entitat (TEST)', entityId: 'VATES-B00000000' })

/** Only this field is wrong, for a person and for one linked to an entity; the text of the error. */
function refused(f, field, testDocuments, what) {
  const errors = personErrors(f, testDocuments)
  assert.deepEqual(Object.keys(errors), [field], what)
  assert.deepEqual(Object.keys(personErrors(corporate(f), testDocuments)), [field], `${what}, linked to an entity`)
  return errors[field]
}

/** The text says that only test documents are valid, and names those that are, and no other. */
function namesTheAllowed(text, allowed, what) {
  assert.match(text, /prov(a|es)\b/i, `${what}: does not say that it is for tests`)
  const named = text.match(/\b(?=[A-Z0-9]*[0-9])[A-Z0-9]{7,}\b/g) ?? []
  assert.ok(allowed.some(number => text.includes(number)), `${what}: names no document that can be used: ${text}`)
  for (const number of named) assert.ok(allowed.some(a => number.startsWith(a)), `${what}: names ${number}, which cannot be used`)
}

test('example 1: a test document or one of the list is accepted', () => {
  const accepted = {
    'DNI of nines': [dni('99999999R'), withoutList],
    'DNI of zeros': [dni('00000000T'), withoutList],
    'NIE of zeros': [dni('X0000000T'), withoutList],
    'passport that starts with TEST': [passport('PT', 'TEST12345'), withoutList],
    'DNI on the list': [dni('12345678Z'), withList],
    'passport on the list': [passport('FR', 'AB12345'), withList],
  }
  for (const [what, [f, testDocuments]] of Object.entries(accepted)) {
    assert.deepEqual(personErrors(f, testDocuments), {}, what)
    assert.deepEqual(personErrors(corporate(f), testDocuments), {}, `${what}, linked to an entity`)
  }
})

test('example 2: a DNI or NIE that is not allowed is refused, though its letter is right, and the error names those that are', () => {
  const other = {
    'DNI': [dni('87654321X'), withList],
    'NIE': [dni('X1234567L'), withList],
    'DNI typed with dots, a hyphen and in lower case': [dni(compact(' 87.654.321-x ')), withList],
    'DNI that is not on the list': [dni('12345678Z'), withoutList],
  }
  for (const [what, [f, testDocuments]] of Object.entries(other)) {
    const numbers = testDocuments.documents.filter(d => d.startsWith('IDCES-')).map(d => d.slice('IDCES-'.length))
    namesTheAllowed(refused(f, 'nationalId', testDocuments, what), numbers, what)
  }
})

test('example 2: a passport that is not allowed is refused, and the error names those that are', () => {
  const other = {
    'passport': [passport('FR', 'ZX98765'), withList],
    'TEST not at the start': [passport('FR', 'ZXTEST98765'), withList],
    'almost TEST': [passport('FR', 'TES98765'), withList],
    'the one of the list, of another country': [passport('PT', 'AB12345'), withList],
    'longer than the one of the list': [passport('FR', 'AB123456'), withList],
    'the DNI of the list, as a passport': [passport('ES', '12345678Z'), withList],
    'the DNI of nines, as a passport': [passport('ES', '99999999R'), withList],
    'a DNI that is not allowed, as a passport': [passport('ES', '87654321X'), withList],
    'a passport that is not on the list': [passport('FR', 'AB12345'), withoutList],
  }
  for (const [what, [f, testDocuments]] of Object.entries(other)) {
    const usable = testDocuments === withList ? ['TEST', 'AB12345'] : ['TEST']
    namesTheAllowed(refused(f, 'passport', testDocuments, what), usable, what)
  }
})

test('example 2: only the document that is sent counts', () => {
  // The other field is hidden, and its value does not travel.
  assert.deepEqual(personErrors({ ...dni('99999999R'), passport: 'ZX98765', passportCountry: 'FR' }, withList), {})
  assert.deepEqual(personErrors({ ...passport('FR', 'TEST12345'), nationalId: '87654321X' }, withList), {})
  // An allowed document in the hidden field does not make the other one right.
  refused({ ...dni('87654321X'), passport: 'TEST12345', passportCountry: 'FR' }, 'nationalId', withList, 'DNI with a test passport')
  refused({ ...passport('FR', 'ZX98765'), nationalId: '99999999R' }, 'passport', withList, 'passport with a test DNI')
})

test('example 2: the other errors of the form are still shown', () => {
  assert.deepEqual(Object.keys(personErrors({ ...dni('87654321X'), given: '' }, withList)).sort(), ['given', 'nationalId'])
  assert.deepEqual(Object.keys(personErrors(dni('99999999A'), withList)), ['nationalId'])
})
