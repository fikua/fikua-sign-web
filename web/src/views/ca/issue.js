import { api, ca } from '../../api.js'
import { esc, errorText } from '../../format.js'
import {
  ENVIRONMENTS, PASSWORD_MIN, PROFILES, caErrorText, compact, legalBody, legalErrors, legalSubject, newPassword, passwordErrors, personBody, personErrors, personSubject,
  testDocumentTexts,
} from '../../ca.js'
import { $, $$, icon, intro, loading, alertBox, confirm, busy, toast } from '../../ui.js'
import { EYEBROW, caErrorBlock, subjectList } from './common.js'
import { showIssued } from './issued.js'

/** One field; its id is `i-<name>`. `control` is the HTML of another control than an input. */
function field(name, label, { help = '', attrs = '', control = '', autocomplete = 'off' } = {}) {
  const describe = `aria-describedby="h-i-${name}"`
  return `<div class="field" id="f-i-${name}" data-field="${name}"><label for="i-${name}">${esc(label)}</label>` +
    (control ? control.replace(/^<(\w+)/, `<$1 id="i-${name}" name="${name}" ${describe} data-testid="i-${name}"`)
      : `<input id="i-${name}" name="${name}" autocomplete="${autocomplete}" ${describe} data-testid="i-${name}" ${attrs}>`) +
    `<div class="help" id="h-i-${name}" data-help="${esc(help)}">${esc(help)}</div></div>`
}

const options = list => list.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')

const entityFields = () => `<div class="grid2">${field('entityName', 'Nom de l\'entitat', { attrs: 'maxlength="64"' })}
  ${field('entityId', 'Identificador de l\'entitat', { help: 'Amb el NIF: VATES- i el número. Per exemple, VATES-B00000000.', attrs: 'class="mono"' })}</div>`

const inventedData = `<div class="flush" data-testid="invented-data">${alertBox('warning', 'Només dades inventades.', ' No hi posis el nom, el document ni cap dada d\'una persona real. Queden al registre durant anys i no es poden canviar.')}</div>`

export const personForm = (corporate, documents) => `
  ${inventedData}
  <section class="form-part"><h2>Persona</h2><div class="grid2">
    ${field('given', 'Nom', { attrs: 'maxlength="64"' })}${field('surname', 'Cognoms', { attrs: 'maxlength="64"' })}
    ${field('document', 'Document', { control: `<select>${options([['national', 'DNI o NIE'], ['passport', 'Passaport']])}</select>` })}
    ${field('nationalId', 'Número del DNI o NIE', { help: documents.national, attrs: 'class="mono"' })}
    ${field('passport', 'Número del passaport', { help: documents.passport, attrs: 'class="mono"' })}
    ${field('passportCountry', 'País del passaport', { help: 'Dues lletres: ES, FR...', attrs: 'class="mono" maxlength="2"' })}
  </div></section>
  ${corporate ? `<section class="form-part"><h2>Entitat</h2>${entityFields()}</section>` : ''}
  <section class="form-part"><h2>Contrasenya del .p12</h2><p>El navegador crea la clau i el fitxer. Ni la clau ni la contrasenya surten d'aquest ordinador.</p>
    <div class="password-actions"><button class="btn sm" type="button" id="i-generate" data-testid="password-generate">${icon('lock')}Genera'n una</button>
      <button class="btn sm" type="button" id="i-copy" data-testid="password-copy">${icon('copy')}Copia</button>
      <button class="btn sm" type="button" id="i-show" aria-pressed="false" data-testid="password-show">${icon('eye')}Mostra</button></div><div class="grid2">
    ${field('password', 'Contrasenya', { help: `Com a mínim, ${PASSWORD_MIN} caràcters. No es pot recuperar.`, attrs: 'type="password"', autocomplete: 'new-password' })}
    ${field('repeated', 'Repeteix la contrasenya', { attrs: 'type="password"', autocomplete: 'new-password' })}</div></section>`

export const legalForm = (access, credentials) => `
  ${inventedData}
  <section class="form-part"><h2>Entitat</h2>${entityFields()}<div class="grid2">
    ${field('country', 'País', { help: 'Dues lletres.', attrs: 'class="mono" maxlength="2" value="ES"' })}
    ${field('unit', 'Unitat (opcional)', { attrs: 'maxlength="64"' })}
    ${field('commonName', 'Nom comú', { help: access ? '' : 'Sense l\'entorn: si en tries un, la CA l\'hi afegeix.', attrs: 'maxlength="64"' })}
    ${field('environment', 'Entorn', { control: `<select>${options([['', access ? 'Tria\'n un' : 'Cap'], ...ENVIRONMENTS])}</select>` })}</div></section>
  ${access ? `<section class="form-part"><h2>Servei</h2><div class="grid2">
    ${field('host', 'Nom del servidor', { help: 'Sense https://.', attrs: 'class="mono"' })}
    ${field('uris', 'Adreça de contacte', { help: 'Una pàgina https. O bé un correu.', attrs: 'class="mono"' })}
    ${field('emails', 'Correu de contacte', { attrs: 'class="mono"' })}</div></section>` : ''}
  <section class="form-part"><h2>Clau</h2><p>La té qui farà servir el certificat. Aquí només en cal la petició (CSR).</p>
    ${field('source', 'Qui té la clau', { control: `<select>${options([...(credentials.length ? [['fikua-sign', 'Una credencial de Fikua Sign']] : []), ['external', 'Un altre sistema']])}</select>` })}
    ${field('credential', 'Credencial', { help: 'La consola en pren la CSR i, un cop emès, hi instal·la el certificat.',
      control: `<select>${options(credentials.map(c => [c.id, `${c.id}${c.status === 'pending' ? ' (pendent de certificat)' : ' (renovació)'}`]))}</select>` })}
    ${field('system', 'Nom del sistema', { help: 'Queda al registre, per saber on és la clau. Si tries un entorn, l\'ha de dir: verificador-dev.', attrs: 'class="mono"' })}
    ${field('csr', 'CSR (PEM)', { control: '<textarea class="pem" spellcheck="false"></textarea>' })}</section>`

/** The form's values. Codes are written without spaces and in capitals. */
function read(form, profile) {
  const v = Object.fromEntries([...new FormData(form)].map(([k, value]) => [k, String(value)]))
  const text = name => (v[name] ?? '').trim().replaceAll(/\s+/g, ' ')
  const f = { profile, document: v.document, source: v.source, environment: v.environment ?? '', csr: v.csr ?? '' }
  for (const name of ['given', 'surname', 'entityName', 'unit', 'commonName', 'host', 'uris', 'emails']) f[name] = text(name)
  f.nationalId = compact(v.nationalId)
  f.passport = compact(v.passport)
  f.passportCountry = compact(v.passportCountry)
  f.country = compact(v.country)
  f.entityId = text('entityId').replace(/^[a-z]+/, c => c.toUpperCase())
  f.host = f.host.toLowerCase()
  f.needsCsr = f.source === 'external'
  f.credential = v.credential ?? ''
  f.holder = f.needsCsr ? `external:${text('system')}` : `fikua-sign:${f.credential}`
  return f
}

/** The errors of `holder` go to the field that the administrator sees. */
const place = (errors, f) => {
  const { holder, ...rest } = errors
  return holder ? { ...rest, [f.needsCsr ? 'system' : 'credential']: holder } : rest
}

function clearError(el) {
  el.classList.remove('err')
  $('[aria-invalid]', el)?.removeAttribute('aria-invalid')
  $('.help', el).textContent = $('.help', el).dataset.help
}

function showErrors(form, errors) {
  $$('[data-field]', form).forEach(el => {
    const text = errors[el.dataset.field]
    clearError(el)
    if (!text) return
    el.classList.add('err')
    $('input,select,textarea', el).setAttribute('aria-invalid', 'true')
    $('.help', el).textContent = text
  })
  const first = $('[aria-invalid]', form)
  first?.focus()
  return !first
}

/**
 * Issues, and finds the certificate if the answer is lost: it may be in the
 * register, and without it the key made for it would be of no use.
 */
async function issue(body, sha256) {
  try {
    return await ca.issue(body)
  } catch (err) {
    if (err.status && err.status < 500) throw err
    const mine = (await ca.certificates().catch(() => [])).find(c => c.csr_sha256 === sha256)
    if (!mine) throw err
    return ca.certificate(mine.id)
  }
}

async function issuePerson(f, password) {
  const { newRequest, pkcs12 } = await import('../../pki.js')
  const { key, csr, sha256 } = await newRequest()
  const certificate = await issue(personBody(f, csr), sha256)
  try {
    const p12 = await pkcs12({ key, pem: certificate.pem, chain: certificate.chain, password, name: `${f.given} ${f.surname}` })
    showIssued({ certificate, p12, password })
  } catch {
    showIssued({ certificate, warning: 'El certificat és al registre, però el navegador no ha pogut fer el .p12. Revoca\'l a la seva fitxa i torna-ho a provar.' })
  }
}

async function issueLegal(f) {
  if (f.needsCsr) {
    showIssued({ certificate: await ca.issue(legalBody(f, f.csr.trim() + '\n')) })
    return
  }
  let csr
  try {
    csr = await api.csr(f.credential, '')
  } catch (err) {
    throw Object.assign(new Error('no request from Fikua Sign'), { text: `Fikua Sign no ha donat la CSR. ${errorText(err)}` })
  }
  const certificate = await ca.issue(legalBody(f, csr))
  try {
    // The credential takes the certificate and its issuing CA, not the root.
    await api.installCertificate(f.credential, certificate.pem + (certificate.chain?.[0] ?? ''))
    showIssued({ certificate })
  } catch (err) {
    showIssued({ certificate, warning: `El certificat és al registre, però no s'ha instal·lat a ${f.credential}. ${errorText(err)} Baixa'l i instal·la'l a la fitxa de la credencial.` })
  }
}

/** The password can be typed or generated; a generated one is shown, to save it. */
function passwordActions(form) {
  const inputs = [$('#i-password', form), $('#i-repeated', form)]
  const show = visible => {
    inputs.forEach(i => { i.type = visible ? 'text' : 'password' })
    $('#i-show', form).setAttribute('aria-pressed', String(visible))
  }
  $('#i-show', form).addEventListener('click', () => show(inputs[0].type === 'password'))
  $('#i-generate', form).addEventListener('click', () => {
    const password = newPassword()
    inputs.forEach(i => {
      i.value = password
      i.dispatchEvent(new Event('input', { bubbles: true }))
    })
    show(true)
  })
  $('#i-copy', form).addEventListener('click', async () => {
    if (!inputs[0].value) return
    await navigator.clipboard.writeText(inputs[0].value)
    toast('Contrasenya copiada')
  })
}

/** Only the fields of what is chosen are in the form. */
function toggleFields(form) {
  const show = (name, visible) => {
    const el = $(`#f-i-${name}`, form)
    if (!el) return
    el.hidden = !visible
    $('input,select,textarea', el).disabled = !visible
  }
  const passport = $('#i-document', form)?.value === 'passport'
  show('nationalId', !passport)
  show('passport', passport)
  show('passportCountry', passport)
  const external = $('#i-source', form)?.value === 'external'
  show('credential', !external)
  show('system', external)
  show('csr', external)
}

export async function renderIssue(main) {
  const head = intro(EYEBROW, 'Emet un certificat', 'Tots són de proves. Quan l\'emets queda al registre, amb el teu compte com a qui l\'ha aprovat.')
  main.innerHTML = head + loading()
  let credentials, testDocuments
  try {
    const [, documents, list] = await Promise.all([ca.me(), ca.testDocuments().catch(() => null), api.credentials().catch(() => [])])
    testDocuments = documents
    // Those whose key the service made; the pending ones first.
    credentials = list.filter(c => c.key === 'service' && c.status !== 'revoked').sort((a, b) => (b.status === 'pending') - (a.status === 'pending'))
  } catch (err) {
    main.innerHTML = head + caErrorBlock(err, '#/ca/emet')
    return
  }
  main.innerHTML = head + `
    <fieldset class="type-choice" id="i-types"><legend>Tipus de certificat</legend><div class="profile-grid">${Object.entries(PROFILES).map(([id, p]) => `
      <label class="profile-card"><input type="radio" name="type" value="${id}" data-testid="type-${id}"><h3><span class="dot"></span>${esc(p.label)}</h3><p class="note">${esc(p.note)}</p></label>`).join('')}</div></fieldset>
    <div id="i-body"></div>`
  $('#i-types', main).addEventListener('change', e => drawForm(main, e.target.value, { credentials, testDocuments }))
}

function drawForm(main, profile, { credentials, testDocuments }) {
  const person = PROFILES[profile].kind === 'person'
  if (person && !testDocuments) {
    $('#i-body', main).innerHTML = alertBox('error', 'Ara no es pot emetre a una persona.', ' Fikua CA no ha dit quins documents de prova accepta. Torna a carregar la pàgina.')
    return
  }
  $('#i-body', main).innerHTML = `<div class="issue"><div class="card"><div class="card-bd"><form id="i-form" novalidate>
      ${person ? personForm(profile === 'person_corporate', testDocumentTexts(testDocuments)) : legalForm(profile === 'access', credentials)}
      <div class="valbox flush" aria-live="polite" id="i-val"></div>
      <div class="form-actions"><button class="btn primary" type="submit" data-testid="issue-submit">Revisa i emet</button></div></form></div></div>
    <aside class="card issue-subject" aria-label="Com quedarà"><div class="card-bd"><h2>Com quedarà</h2><div id="i-subject"></div></div></aside></div>`
  const form = $('#i-form', main)
  const subjectOf = f => person ? personSubject(f) : legalSubject(f)
  const refresh = () => {
    toggleFields(form)
    $('#i-subject', main).innerHTML = subjectList([['Tipus', PROFILES[profile].label], ...subjectOf(read(form, profile))])
  }
  form.addEventListener('input', e => {
    const el = e.target.closest('.field.err')
    if (el) clearError(el)
    refresh()
  })
  refresh()
  if (person) passwordActions(form)
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const button = e.submitter
    $('#i-val', main).innerHTML = ''
    const f = read(form, profile)
    const [password, repeated] = [$('#i-password', form)?.value, $('#i-repeated', form)?.value]
    const errors = person ? { ...personErrors(f, testDocuments), ...passwordErrors(password, repeated) } : place(legalErrors(f, testDocuments), f)
    if (!showErrors(form, errors)) return
    const ok = await confirm({ title: 'Emetre aquest certificat', ok: 'Emet', iconName: 'shield-check',
      text: 'Comprova les dades: un cop emès no es poden canviar, només revocar-lo.', extra: subjectList(subjectOf(f)) })
    if (!ok) return
    try {
      await busy(button, () => person ? issuePerson(f, password) : issueLegal(f))
    } catch (err) {
      $('#i-val', main).innerHTML = alertBox('error', 'No s\'ha emès.', ' ' + (err.text ?? caErrorText(err)))
    }
  })
}
