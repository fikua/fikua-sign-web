// PEM, the text form of a certificate.

const toBase64 = der => btoa(Array.from(new Uint8Array(der), b => String.fromCodePoint(b)).join(''))

export const toPem = (label, der) => `-----BEGIN ${label}-----\n${toBase64(der).match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`

/** The DER of one PEM block. */
export function fromPem(pem) {
  const body = String(pem).replaceAll(/-----[^-]+-----/g, '').replaceAll(/\s+/g, '')
  return Uint8Array.from(atob(body), c => c.codePointAt(0)).buffer
}
