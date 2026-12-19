import { ca } from '../../api.js'
import { esc, fmtDate, commonName } from '../../format.js'
import { providers, crlState, profileLabel } from '../../ca.js'
import { icon, badge, intro, loading } from '../../ui.js'
import { EYEBROW, caErrorBlock, moment } from './common.js'

function row(a, live) {
  const issues = a.root ? 'Les CAs emissores d\'aquí sota. Fora de línia.' : a.profiles.map(profileLabel).join(', ')
  const count = live.filter(c => c.authority === a.id).length
  // The published names are http on purpose (a validator does not follow a redirect); a link of this page is https.
  const url = a.url.replace(/^http:/, 'https:')
  return `<tr${a.root ? ' class="ca-root"' : ''}>
    <td><a href="#/ca/certificat/${esc(a.certificate)}">${esc(commonName(a.subject))}</a><span class="sub">${esc(issues)}</span></td>
    <td class="num">${a.root ? '—' : `<a href="#/ca/certificats/${encodeURIComponent(a.id)}">${count}</a>`}</td>
    <td class="cert-exp">${esc(fmtDate(a.not_after))}</td>
    <td>${badge(crlState(a))}<span class="sub">Del ${esc(moment(a.crl.this_update))} al ${esc(fmtDate(a.crl.next_update))} · ${a.crl.entries} ${a.crl.entries === 1 ? 'revocat' : 'revocats'}</span></td>
    <td class="cell-links"><a href="${esc(url)}.crt">Certificat</a><a href="${esc(url)}.crl">CRL</a></td></tr>`
}

export async function renderAuthorities(main) {
  const head = intro(EYEBROW, 'Autoritats', 'Les CAs de proves. Cada CA emissora signa els seus certificats i, cada dia, la llista dels revocats (CRL).',
    `<a class="btn primary" href="#/ca/emet" data-testid="ca-issue">${icon('plus')}Emet un certificat</a>`)
  main.innerHTML = head + loading()
  let authorities, certificates
  try {
    ;[authorities, certificates] = await Promise.all([ca.authorities(), ca.certificates()])
  } catch (err) {
    main.innerHTML = head + caErrorBlock(err, '#/ca')
    return
  }
  const live = certificates.filter(c => c.status === 'valid')
  main.innerHTML = head + providers(authorities).map(({ root, issuing }) => `
    <section class="ca-provider"><h2>${esc(/(?:^|,)O=((?:\\.|[^,\\])+)/.exec(root.subject)?.[1].replaceAll('\\', '') ?? commonName(root.subject))}</h2>
      <div class="table-wrap"><table class="table"><caption class="sr-only">CAs de ${esc(commonName(root.subject))}</caption>
        <thead><tr><th scope="col">CA</th><th scope="col">Vigents</th><th scope="col">Caduca</th><th scope="col">CRL</th><th scope="col">Publicat</th></tr></thead>
        <tbody>${[root, ...issuing].map(a => row(a, live)).join('')}</tbody></table></div></section>`).join('')
}
