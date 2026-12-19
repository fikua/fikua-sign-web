import { ca } from '../../api.js'
import { esc, commonName, fmtDate } from '../../format.js'
import { REASONS, caErrorText, phaseOf, profileLabel } from '../../ca.js'
import { $, icon, backLink, loading, confirm, toast, busy } from '../../ui.js'
import { caErrorBlock, downloadCer, downloadChain, kv, moment, phaseBadge } from './common.js'

/** Who has the key, in words. */
function holderText(c) {
  if (!c.holder) return 'No consta'
  const [kind, id] = [c.holder.slice(0, c.holder.indexOf(':')), c.holder.slice(c.holder.indexOf(':') + 1)]
  if (kind === 'fikua-sign') return `Fikua Sign: <a class="mono" href="#/credencial/${encodeURIComponent(id)}">${esc(id)}</a>`
  if (kind === 'p12') return 'Qui té el fitxer .p12. Aquí no se\'n guarda cap còpia.'
  return `Fora de Fikua: <span class="mono">${esc(id)}</span>`
}

export async function renderCaCertificate(main, id) {
  const back = backLink('#/ca/certificats', 'Certificats emesos')
  main.innerHTML = back + loading()
  let c
  try {
    c = await ca.certificate(id)
  } catch (err) {
    main.innerHTML = back + caErrorBlock(err, location.hash)
    return
  }
  // What a root has issued is revoked offline, and what is only registered, nowhere.
  const revocable = c.status === 'valid' && c.authority && !c.authority.endsWith('/root')
  main.innerHTML = back + `
    <div class="detail-top"><div class="status-row">${phaseBadge(phaseOf(c))}<span class="meta-chip">${esc(profileLabel(c.profile))}</span></div>
      <h1 class="type-name">${esc(commonName(c.subject))}</h1>
      <p class="lede">Emès per ${esc(commonName(c.issuer))}.</p>
      <div class="detail-actions"><button class="btn" type="button" id="cc-cer" data-testid="download-cer">${icon('download')}Certificat (.cer)</button>
        <button class="btn" type="button" id="cc-chain" data-testid="download-chain">${icon('download')}Amb la cadena (.pem)</button>
        ${revocable ? `<button class="btn danger" type="button" id="cc-revoke" data-testid="ca-revoke">${icon('trash')}Revoca</button>` : ''}</div></div>
    <div class="card"><div class="card-bd"><dl class="cert-kvs">
      ${c.revocation ? kv('Revocat', `${esc(moment(c.revocation.at))}. ${esc(REASONS[c.revocation.reason] ?? c.revocation.reason)}.`) : ''}
      ${kv('Subject', esc(c.subject), true)}${kv('Emissor', esc(c.issuer), true)}${kv('Número de sèrie', esc(c.serial), true)}
      ${kv('Validesa', `${esc(fmtDate(c.not_before))} – ${esc(fmtDate(c.not_after))}`)}${kv('Qui té la clau', holderText(c))}
      ${kv('Qui el va aprovar', esc(c.approved_by), true)}${kv('SHA-256', esc(c.id), true)}
    </dl></div></div>`
  $('#cc-cer', main).addEventListener('click', () => downloadCer(c))
  $('#cc-chain', main).addEventListener('click', () => downloadChain(c))
  $('#cc-revoke', main)?.addEventListener('click', async e => {
    const button = e.currentTarget
    const ok = await confirm({ title: `Revocar ${commonName(c.subject)}`, ok: 'Revoca', danger: true, iconName: 'trash',
      text: 'No es pot desfer. La CA publica de seguida una CRL nova, i els validadors el deixen d\'acceptar quan la llegeixen.',
      extra: `<div class="field"><label for="m-reason">Motiu</label><select id="m-reason" data-testid="revoke-reason">${Object.entries(REASONS).map(([v, l]) =>
        `<option value="${v}">${esc(l)}</option>`).join('')}</select></div>` })
    if (!ok) return
    const reason = $('#m-reason').value
    try {
      const result = await busy(button, () => ca.revoke(c.id, reason))
      if (result.crl_published) toast('Certificat revocat, i CRL nova publicada')
      else toast('Certificat revocat. La CRL encara no s\'ha publicat: la CA ho torna a provar sola.', 'warning')
      await renderCaCertificate(main, id)
    } catch (err) { toast(caErrorText(err), 'error') }
  })
}
