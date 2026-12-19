import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/jetbrains-mono/600.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/app.css'

import { currentSession, signIn, signOut, api, ca } from './api.js'
import { initials } from './format.js'
import { $, $$, errorBlock, toast } from './ui.js'
import { renderHome } from './views/home.js'
import { renderUsers, renderNewUser, renderUser } from './views/users.js'
import { renderCredentials, renderCredential } from './views/credentials.js'
import { renderCertificates } from './views/certificates.js'
import { renderSecrets, forgetSecrets } from './views/secrets.js'
import { renderAuthorities } from './views/ca/authorities.js'
import { renderRegister } from './views/ca/register.js'
import { renderCaCertificate } from './views/ca/certificate.js'
import { renderIssue } from './views/ca/issue.js'
import { renderIssued, unsaved } from './views/ca/issued.js'

const main = $('#main')

function noAccess() {
  main.innerHTML = errorBlock('El teu compte no pot administrar Fikua Trust',
    'Cal ser al grup dss-admins (Fikua Sign) o pki-operators (Fikua CA) del realm fikua. Demana-ho a l\'administració de la plataforma.')
}

// [path, page in the navigation, view]. The section comes from the page.
const routes = [
  [/^$/, 'index', renderHome],
  [/^usuaris$/, 'usuaris', renderUsers],
  [/^usuaris\/nou$/, 'usuaris', renderNewUser],
  [/^usuari\/(.+)$/, 'usuaris', (m, id) => renderUser(m, id)],
  [/^credencials$/, 'credencials', renderCredentials],
  [/^credencial\/(.+)$/, 'credencials', (m, id) => renderCredential(m, id)],
  [/^certificats$/, 'certificats', renderCertificates],
  [/^secrets$/, '', renderSecrets],
  [/^ca$/, 'ca', renderAuthorities],
  [/^ca\/certificats(?:\/(.+))?$/, 'ca-certificats', renderRegister],
  [/^ca\/certificat\/([0-9a-f]+)$/, 'ca-certificats', renderCaCertificate],
  [/^ca\/emet$/, 'ca-emet', renderIssue],
  [/^ca\/emes$/, 'ca-emet', renderIssued],
  [/^sense-acces$/, '', noAccess],
]

function sectionOf(nav) {
  if (nav === 'index' || !nav) return nav
  return nav.startsWith('ca') ? 'ca' : 'sign'
}

function route() {
  const path = decodeURIComponent(location.hash.replace(/^#\/?/, ''))
  if (path !== 'secrets') forgetSecrets()
  if (path !== 'ca/emes' && unsaved()) {
    location.replace('#/ca/emes')
    toast('Baixa primer el .p12: només és en aquesta pàgina.', 'warning')
    return
  }
  const [, nav, render, ...args] = (() => {
    for (const [re, n, r] of routes) {
      const m = re.exec(path)
      if (m) return [m, n, r, ...m.slice(1)]
    }
    return [null, '', m => { m.innerHTML = errorBlock('No existeix', 'Aquesta pàgina no existeix.', '#/') }]
  })()
  const section = sectionOf(nav)
  const mark = (a, current, value) => current ? a.setAttribute('aria-current', value) : a.removeAttribute('aria-current')
  $$('[data-nav]').forEach(a => mark(a, a.dataset.nav === nav, 'page'))
  $$('[data-section]').forEach(a => mark(a, a.dataset.section === section, section === 'index' ? 'page' : 'true'))
  $('#subnav-sign').hidden = section !== 'sign'
  $('#subnav-ca').hidden = section !== 'ca'
  render(main, ...args)
  main.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

function userMenu(name) {
  const btn = $('#user-btn')
  const dd = $('#user-dd')
  $('#user-name').textContent = $('#user-name-lg').textContent = name || 'Administració'
  $('#user-initials').textContent = $('#user-initials-lg').textContent = initials(name)
  btn.addEventListener('click', () => {
    dd.hidden = !dd.hidden
    btn.setAttribute('aria-expanded', String(!dd.hidden))
  })
  document.addEventListener('click', e => {
    if (!e.target.closest('.user-menu')) {
      dd.hidden = true
      btn.setAttribute('aria-expanded', 'false')
    }
  })
  $('#logout').addEventListener('click', signOut)
}

async function start() {
  let session
  try {
    session = await currentSession()
  } catch {
    main.innerHTML = errorBlock('El portal no respon', 'Torna-ho a provar d\'aquí a uns minuts.', '#/')
    return
  }
  if (!session) {
    signIn()
    return
  }
  // Each service has its group: one is enough to enter.
  const access = await Promise.allSettled([api.me(), ca.me()])
  if (access.every(a => a.reason?.status === 403)) {
    noAccess()
    return
  }
  $('#header-right').hidden = false
  userMenu(session.name)
  addEventListener('hashchange', route)
  route()
}

await start()
