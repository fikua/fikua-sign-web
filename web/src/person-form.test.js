import { test } from 'node:test'
import assert from 'node:assert/strict'
import { testDocumentTexts } from './ca.js'

// The view's modules listen to the page when they load; its HTML needs no page.
globalThis.addEventListener ??= () => {}
const { personForm } = await import('./views/ca/issue.js')

const documents = testDocumentTexts({ documents: ['IDCES-99999999R', 'IDCES-X0000000T', 'IDCES-12345678Z', 'PASFR-AB12345'], passport_prefix: 'TEST' })

test('the help says every test document that the CA accepts', () => {
  assert.equal(documents.national, 'Només documents de prova. DNI: 99999999R, 12345678Z. NIE: X0000000T.')
  assert.equal(documents.passport, 'Només documents de prova: un número que comenci per TEST, o AB12345 (FR).')
  assert.equal(testDocumentTexts({ documents: [], passport_prefix: 'TEST' }).passport, 'Només documents de prova: un número que comenci per TEST.')
})

test('the form of a person says, before its first field, that the data must be invented', () => {
  for (const corporate of [false, true]) {
    const html = personForm(corporate, documents)
    const notice = html.indexOf('Només dades inventades.')
    assert.ok(notice >= 0 && notice < html.search(/<(input|select|textarea)/))
    assert.ok(html.includes(documents.national) && html.includes(documents.passport))
  }
})
