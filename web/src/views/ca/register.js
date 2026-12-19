import { ca } from '../../api.js'
import { esc, fmtDate, expiryText } from '../../format.js'
import { registerRows, filterRegister, profileLabel } from '../../ca.js'
import { $, $$, icon, intro, loading } from '../../ui.js'
import { EYEBROW, caErrorBlock, phaseBadge } from './common.js'

const PHASE_FILTERS = [['', 'Tots'], ['valid', 'Vàlids'], ['expiring', 'Caduquen aviat'], ['expired', 'Caducats'], ['revoked', 'Revocats']]

const table = rows => `<div class="table-wrap"><table class="table cert-table"><caption class="sr-only">Certificats emesos</caption>
  <thead><tr><th scope="col">Certificat</th><th scope="col" class="hide-sm">Emissor</th><th scope="col" class="hide-sm">Emès</th><th scope="col">Caduca</th><th scope="col">Estat</th></tr></thead>
  <tbody>${rows.map(r => `<tr>
    <td><a href="#/ca/certificat/${esc(r.id)}">${esc(r.name)}</a><span class="sub">${esc(profileLabel(r.profile))}</span></td>
    <td class="hide-sm">${esc(r.issuerName)}</td><td class="cert-exp hide-sm">${esc(fmtDate(r.not_before))}</td>
    <td class="cert-exp"><span class="nm">${esc(expiryText(r.not_after))}</span><span class="sub">${esc(fmtDate(r.not_after))}</span></td>
    <td>${phaseBadge(r.phase)}</td></tr>`).join('')}</tbody></table></div>`

/** The register, of one CA if `authority` is given. */
export async function renderRegister(main, authority = '') {
  const head = intro(EYEBROW, 'Certificats emesos', 'El registre de la PKI: tot el que s\'ha emès, també el que ja no val. Els últims, primer.',
    `<a class="btn primary" href="#/ca/emet" data-testid="register-issue">${icon('plus')}Emet un certificat</a>`)
  main.innerHTML = head + loading()
  let rows
  try {
    rows = registerRows(await ca.certificates())
  } catch (err) {
    main.innerHTML = head + caErrorBlock(err, '#/ca/certificats')
    return
  }
  const issuers = [...new Map(rows.filter(r => r.authority && r.profile !== 'root').map(r => [r.authority, r.issuerName]))]
    .sort((a, b) => a[1].localeCompare(b[1]))
  main.innerHTML = head + `
    <div class="toolbar"><div class="search">${icon('search')}<label class="sr-only" for="r-q">Cerca certificats</label><input id="r-q" type="search" placeholder="Cerca per nom, número de sèrie o titular" data-testid="register-search"></div>
      <div class="field"><label class="sr-only" for="r-ca">CA</label><select id="r-ca" data-testid="register-ca"><option value="">Totes les CAs</option>${issuers.map(([id, name]) =>
        `<option value="${esc(id)}"${id === authority ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></div></div>
    <div class="toolbar"><div class="segmented" role="group" aria-label="Estat" id="r-phase">${PHASE_FILTERS.map(([v, l]) =>
      `<button type="button" aria-pressed="${v === ''}" data-v="${v}">${esc(l)} <span class="count"></span></button>`).join('')}</div></div>
    <div id="r-list"></div>`
  let phase = ''
  const draw = () => {
    const q = $('#r-q', main).value
    const from = $('#r-ca', main).value
    $$('#r-phase button', main).forEach(b => { $('.count', b).textContent = filterRegister(rows, q, b.dataset.v, from).length })
    const found = filterRegister(rows, q, phase, from)
    $('#r-list', main).innerHTML = found.length ? table(found)
      : '<div class="empty-state"><h2>Cap certificat</h2><p>No n\'hi ha cap amb aquest filtre.</p></div>'
  }
  $('#r-q', main).addEventListener('input', draw)
  $('#r-ca', main).addEventListener('change', draw)
  $$('#r-phase button', main).forEach(b => b.addEventListener('click', () => {
    phase = b.dataset.v
    $$('#r-phase button', main).forEach(x => x.setAttribute('aria-pressed', String(x === b)))
    draw()
  }))
  draw()
}
