// What has just been issued. A person's .p12 exists only here until it is saved.
import { esc, commonName, fmtDate } from '../../format.js'
import { fileName, profileLabel } from '../../ca.js'
import { $, icon, intro, alertBox, confirm, download, toast } from '../../ui.js'
import { EYEBROW, downloadCer, downloadChain, kv } from './common.js'

let issued = null

/** Shows a certificate. `p12` is the file of a person, with its `password`, and `warning` what could not be done after issuing. */
export function showIssued({ certificate, p12 = null, password = '', warning = '' }) {
  issued = { certificate, p12, password, warning, saved: !p12 }
  location.hash = '#/ca/emes'
}

/** The .p12 is not saved yet: the page must not be left. */
export const unsaved = () => Boolean(issued && !issued.saved)

addEventListener('beforeunload', e => { if (unsaved()) e.preventDefault() })

function leave(to) {
  issued = null
  location.replace(to)
}

export function renderIssued(main) {
  if (!issued) {
    location.replace('#/ca/certificats')
    return
  }
  const { certificate: c, p12, password, warning } = issued
  const detail = `#/ca/certificat/${c.id}`
  main.innerHTML = intro(EYEBROW, 'Certificat emès', `${commonName(c.subject)}. ${profileLabel(c.profile)}.`) +
    (warning ? alertBox('error', 'Ha quedat a mitges.', ' ' + warning) : '') +
    (p12 ? alertBox('warning', 'Baixa el .p12 ara.', ' Porta la clau, i no en queda cap còpia enlloc. Si el perds, cal revocar el certificat i emetre\'n un altre.') : '') + `
    <div class="card"><div class="card-bd"><dl class="cert-kvs">${kv('Subject', esc(c.subject), true)}${kv('Número de sèrie', esc(c.serial), true)}
      ${kv('Validesa', `${esc(fmtDate(c.not_before))} – ${esc(fmtDate(c.not_after))}`)}</dl>
      <div class="detail-actions">
        ${p12 ? `<button class="btn primary" type="button" id="is-p12" data-testid="issued-p12">${icon('download')}Clau i certificat (.p12)</button>` : ''}
        ${p12 ? `<button class="btn" type="button" id="is-password" data-testid="issued-password">${icon('copy')}Copia la contrasenya</button>` : ''}
        <button class="btn" type="button" id="is-cer" data-testid="issued-cer">${icon('download')}Certificat (.cer)</button>
        ${p12 ? '' : `<button class="btn" type="button" id="is-chain" data-testid="issued-chain">${icon('download')}Amb la cadena (.pem)</button>`}</div></div></div>
    ${p12 ? '<p class="foot-note tight">Dona el .p12 i la contrasenya per camins diferents. El .cer no és secret.</p>' : ''}
    <div class="form-actions">${p12 ? '<button class="btn danger" type="button" id="is-drop" data-testid="issued-drop">Surt sense el .p12</button>' : ''}
      <button class="btn${p12 ? '' : ' primary'}" type="button" id="is-done" data-testid="issued-done"${issued.saved ? '' : ' disabled'}>Fet</button></div>`
  $('#is-cer', main).addEventListener('click', () => downloadCer(c))
  $('#is-password', main)?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(password)
    toast('Contrasenya copiada')
  })
  $('#is-chain', main)?.addEventListener('click', () => downloadChain(c))
  $('#is-done', main).addEventListener('click', () => leave(detail))
  $('#is-p12', main)?.addEventListener('click', () => {
    download(`${fileName(c.subject)}.p12`, p12, 'application/x-pkcs12')
    issued.saved = true
    $('#is-done', main).disabled = false
    $('#is-drop', main)?.remove()
  })
  $('#is-drop', main)?.addEventListener('click', async () => {
    const ok = await confirm({ title: 'Sortir sense el .p12', ok: 'Surt i perd la clau', danger: true,
      text: 'El certificat queda emès, però ningú no en tindrà la clau. Revoca\'l a la seva fitxa.' })
    if (ok) leave(detail)
  })
}
