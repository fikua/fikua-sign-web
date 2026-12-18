import { api } from '../api.js'
import { esc, fmtDate, certificateRows, filterCertificates, expiryText, CERT_PHASES } from '../format.js'
import { $, $$, icon, badge, intro, loading, errorBlock } from '../ui.js'

const PHASES = [['', 'Tots'], ['expired', 'Caducats'], ['expiring', 'Caduquen aviat'], ['valid', 'Vàlids']]

const credentialLink = id => `<a class="mono" href="#/credencial/${encodeURIComponent(id)}">${esc(id)}</a>`

const kv = (k, v, mono = false) => `<div class="cert-kv"><dt>${esc(k)}</dt><dd${mono ? ' class="mono"' : ''}>${v}</dd></div>`

function chain(r) {
  const steps = r.ca ? [r.ca.root, r.ca.name, r.name] : r.selfSigned ? [r.name] : [r.issuerName, r.name]
  return `<ol class="cert-chain">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>`
}

function details(r, i) {
  const revocation = r.ca
    ? `<p class="sub">Aquí només es veu la caducitat. Si està revocat, ho diu la CRL de la seva CA.</p>
      <div class="cert-links"><a href="${esc(r.ca.crt)}" rel="noopener">${icon('download')}Certificat de la CA</a>` +
      `<a href="${esc(r.ca.crl)}" rel="noopener">${icon('download')}CRL de la CA</a></div>`
    : r.selfSigned
      ? '<p class="sub">Autosignat: no té CRL. Deixa de valer quan les llistes de confiança el treuen.</p>'
      : '<p class="sub">La seva CA és fora de la PKI de proves i no publica cap CRL aquí.</p>'
  return `<tr class="cert-detail" id="cert-d-${i}" hidden><td colspan="5"><div class="cert-detail-body">
    <dl class="cert-kvs">
      ${kv('Subject', esc(r.subject), true)}${kv('Emissor', esc(r.issuer), true)}
      ${kv('Número de sèrie', esc(r.serialNumber), true)}${kv('Validesa', `${esc(fmtDate(r.notBefore))} – ${esc(fmtDate(r.notAfter))}`)}
      ${kv('SHA-256', esc(r.sha256), true)}
    </dl>
    <div><h3 class="cert-h">Cadena</h3>${chain(r)}
      <h3 class="cert-h">Revocació</h3>${revocation}</div>
  </div></td></tr>`
}

function row(r, i) {
  const phase = CERT_PHASES[r.phase]
  return `<tr class="cert-row">
    <td><button type="button" class="cert-toggle" aria-expanded="false" aria-controls="cert-d-${i}">${icon('chevron-right')}<span class="nm">${esc(r.name)}</span></button>
      ${r.env ? `<span class="meta-chip">${esc(r.env)}</span>` : ''}</td>
    <td>${r.selfSigned ? '<span class="sub">Autosignat</span>' : esc(r.issuerName)}</td>
    <td class="cert-exp"><span class="nm">${esc(expiryText(r.notAfter))}</span><span class="sub">${esc(fmtDate(r.notAfter))}</span></td>
    <td>${badge(phase)}</td>
    <td class="cert-creds">${r.credentials.map(credentialLink).join('<br>')}</td>
  </tr>` + details(r, i)
}

function table(rows) {
  return `<div class="table-wrap"><table class="table cert-table"><caption class="sr-only">Certificats en ús</caption>
    <thead><tr><th scope="col">Certificat</th><th scope="col">Emissor</th><th scope="col">Caduca</th><th scope="col">Estat</th><th scope="col">Credencials</th></tr></thead>
    <tbody>${rows.map(row).join('')}</tbody></table></div>`
}

export async function renderCertificates(main) {
  const head = intro('Cadena de confiança', 'Certificats',
    'Els certificats amb què signen les credencials, primer els que caduquen abans. Els emet la PKI; el d\'una credencial s\'instal·la des de la seva fitxa.')
  main.innerHTML = head + loading()
  let creds
  try {
    creds = await api.credentials()
  } catch {
    main.innerHTML = head + errorBlock('No es poden llegir els certificats', 'El servei de signatura no respon.', '#/certificats')
    return
  }
  const rows = certificateRows(creds)
  if (!rows.length) {
    main.innerHTML = head + '<div class="empty-state"><h2>Cap certificat</h2><p>Les credencials actives encara no en tenen.</p></div>'
    return
  }
  const count = phase => rows.filter(r => !phase || r.phase === phase).length
  main.innerHTML = head + `
    <div class="toolbar"><div class="search">${icon('search')}<label class="sr-only" for="ce-q">Cerca certificats</label><input id="ce-q" type="search" placeholder="Cerca per nom, emissor, número de sèrie o credencial" data-testid="certs-search"></div>
      <div class="segmented" role="group" aria-label="Estat" id="ce-phase">${PHASES.map(([v, l]) =>
        `<button type="button" aria-pressed="${v === ''}" data-v="${v}">${esc(l)} <span class="count">${count(v)}</span></button>`).join('')}</div></div>
    <div id="ce-list"></div>`
  let phase = ''
  const draw = () => {
    const list = filterCertificates(rows, $('#ce-q', main).value, phase)
    $('#ce-list', main).innerHTML = list.length ? table(list)
      : '<div class="empty-state"><h2>Cap certificat</h2><p>No n\'hi ha cap amb aquest filtre.</p></div>'
  }
  $('#ce-q', main).addEventListener('input', draw)
  $$('#ce-phase button', main).forEach(b => b.addEventListener('click', () => {
    phase = b.dataset.v
    $$('#ce-phase button', main).forEach(x => x.setAttribute('aria-pressed', String(x === b)))
    draw()
  }))
  $('#ce-list', main).addEventListener('click', e => {
    const t = e.target.closest('.cert-toggle')
    if (!t) return
    const open = t.getAttribute('aria-expanded') !== 'true'
    t.setAttribute('aria-expanded', String(open))
    $('#' + t.getAttribute('aria-controls'), main).hidden = !open
  })
  draw()
}
