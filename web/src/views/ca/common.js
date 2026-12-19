// What the views of Fikua CA share.
import { esc, fmtDate } from '../../format.js'
import { PHASES, caErrorText, fileName } from '../../ca.js'
import { fromPem } from '../../pem.js'
import { badge, download, errorBlock } from '../../ui.js'

export const EYEBROW = 'Fikua CA'

/** An error of the CA in place of the page's content; Fikua Sign's section still works. */
export function caErrorBlock(err, retry) {
  if (err?.status === 403) {
    return errorBlock('El teu compte no pot fer servir Fikua CA',
      'Cal ser al grup pki-operators del realm fikua. Quan t\'hi hagin afegit, surt i torna a entrar.')
  }
  return errorBlock('No es pot llegir Fikua CA', caErrorText(err), retry)
}

export const phaseBadge = phase => badge(PHASES[phase])

export const kv = (k, v, mono = false) => `<div class="cert-kv"><dt>${esc(k)}</dt><dd${mono ? ' class="mono"' : ''}>${v}</dd></div>`

export const subjectList = rows => `<dl class="cert-kvs">${rows.map(([k, v]) => kv(k, esc(v))).join('')}</dl>`

export const moment = iso => `${fmtDate(iso)} ${new Date(iso).toLocaleTimeString('ca-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}`

/** The certificate alone, in DER: what Windows, macOS and the browsers open. */
export const downloadCer = c => download(`${fileName(c.subject)}.cer`, fromPem(c.pem), 'application/pkix-cert')

/** The certificate and its CAs, in PEM: what a server takes. */
export const downloadChain = c => download(`${fileName(c.subject)}-cadena.pem`, [c.pem, ...(c.chain ?? [])].join(''), 'application/x-pem-file')
