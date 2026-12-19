import { api, ca } from '../api.js'
import { esc, summary } from '../format.js'
import { caSummary } from '../ca.js'
import { icon, intro, loading, errorBlock, alertBox } from '../ui.js'
import { caErrorBlock } from './ca/common.js'

const kpi = (label, n, href, warn = false) =>
  `<div class="meta-cell${warn && n ? ' warn' : ''}"><dt>${esc(label)}</dt><dd><a class="n" href="${href}">${n}</a></dd></div>`

const section = (title, body) => `<div class="section-head section-gap"><h2>${esc(title)}</h2></div>${body}`

function signSection({ status, value, reason }) {
  if (status === 'rejected') {
    return { alerts: [], html: reason?.status === 403
      ? errorBlock('El teu compte no pot administrar Fikua Sign', 'Cal ser al grup dss-admins del realm fikua.')
      : errorBlock('No es pot llegir Fikua Sign', 'El servei de signatura no respon. Les firmes en curs no es veuen afectades.', '#/') }
  }
  const s = summary(...value)
  return { alerts: s.alerts, html: `<dl class="meta-grid">${kpi('Usuaris actius', s.activeUsers, '#/usuaris')}${kpi('Credencials actives', s.activeCredentials, '#/credencials')}` +
    `${kpi('Pendents de certificat', s.pending, '#/credencials', true)}${kpi('Caduquen en 30 dies', s.expiring, '#/certificats', true)}</dl>` }
}

function caSection({ status, value, reason }) {
  if (status === 'rejected') return { alerts: [], html: caErrorBlock(reason, '#/') }
  const s = caSummary(...value)
  return { alerts: s.alerts, html: `<dl class="meta-grid">${kpi('CAs emissores', s.issuing, '#/ca')}${kpi('Certificats vigents', s.valid, '#/ca/certificats')}` +
    `${kpi('Revocats', s.revoked, '#/ca/certificats')}${kpi('CRL per revisar', s.lateCrls, '#/ca', true)}</dl>` }
}

export async function renderHome(main) {
  const head = intro('Fikua Trust', 'Inici', 'Les signatures i els certificats, i el que demana atenció.')
  main.innerHTML = head + loading()
  const [signed, certified] = await Promise.allSettled([
    Promise.all([api.users(), api.credentials()]), Promise.all([ca.authorities(), ca.certificates()]),
  ])
  const [s, c] = [signSection(signed), caSection(certified)]
  const alerts = [...c.alerts, ...s.alerts]
  main.innerHTML = head + section('Fikua Sign', s.html) + section('Fikua CA', c.html) + section('Cal atenció', alerts.length
    ? '<ul class="alerts">' + alerts.map(a => '<li>' + alertBox(a.tone, a.title, ' ' + a.text, a.href) + '</li>').join('') + '</ul>'
    : '<p class="foot-note tight">Res pendent.</p>') +
    `<div class="form-actions"><a class="btn" href="#/usuaris/nou" data-testid="home-new-user">${icon('plus')}Nou usuari de Fikua Sign</a>` +
    `<a class="btn primary" href="#/ca/emet" data-testid="home-issue">${icon('plus')}Emet un certificat</a></div>`
}
