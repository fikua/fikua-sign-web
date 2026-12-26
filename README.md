# Fikua Trust · administration console

**State:** Sandbox · running for the test environments of Fikua Ohvea and other systems. What anyone can see: [trust.fikua.com](https://trust.fikua.com/en/).

> **Sandbox project.** Fikua is not a trust service provider. The certificates have no legal validity. The console is only for the people who operate the service.

Console of the two services of Fikua Trust, for Fikua's team:

- **[Fikua Sign](https://github.com/fikua/fikua-sign-service)**: users, credentials and the certificates they sign with. Group `dss-admins`.
- **[Fikua CA](https://github.com/fikua/fikua-ca-service)**: authorities and their CRLs, the register, issuing and revoking certificates (fikua-docs ADR 0024). Group `pki-operators`.

If one service does not respond, or the account is not in its group, its section says so and the other one works. `prototype/` keeps the navigable mockup it started from.

## How it works

One Go binary serves the page (HTML, CSS and JavaScript built by Vite, embedded) and is its backend (BFF):

```
browser ──cookie──▶ portal (Go) ──Bearer──▶ Fikua Sign /admin/v1 (port 9092, not routed)
                       ├───────────Bearer──▶ Fikua CA   /admin/v1 (port 8080, not routed)
                       └── Keycloak, realm fikua: code + PKCE, private_key_jwt
```

- **Sign-in**: authorization code with PKCE (S256), `state` and `nonce`, client `fikua-sign-web` of the realm `fikua`. The portal authenticates to the realm with a key it makes at start (`private_key_jwt`, ES256): there is no shared secret. Keycloak reads the public key from `/auth/jwks`. TOTP and the groups are the realm's.
- **Session**: on the server, in memory; the browser only keeps an `HttpOnly`, `Secure`, `SameSite=Strict` cookie with the `__Host-` prefix. The tokens never reach the browser. 30 minutes idle, 8 hours at most; a restart signs everyone out.
- **APIs**: `/api/v1/*` goes to `/admin/v1/*` of Fikua Sign and `/api/ca/v1/*` to that of Fikua CA, with the administrator's access token, renewed with the refresh token. Requests that change something also need the session's CSRF token (`X-CSRF-Token`) and the portal's `Origin`. Only `Accept`, `Content-Type` and `Content-Length` pass; never the browser's cookies.
- **Page**: CSP without inline script or style and no other origin; fonts self-hosted.
- **A person's certificate**: the browser makes the P-256 key, its CSR and the `.p12` (`web/src/pki.js`, with [PKI.js](https://pkijs.org/) over WebCrypto). Only the CSR and the person's data reach a server; the key and the password do not. The password is typed, or generated in the page. The `.p12` exists only in the page until it is saved. It is encrypted with AES-256 and its MAC is SHA-256: macOS's old `security import` does not read it, `SecPKCS12Import` does.

Each service checks the token again (issuer, audience `https://dss-admin.fikua.com`, its group) and audits every operation.

## Configuration

| Variable | Default | |
|---|---|---|
| `PUBLIC_URL` | | Where browsers reach the portal: `https://dss-admin.fikua.com`; plain HTTP only on `localhost` |
| `OIDC_ISSUER` | | The realm, as in its tokens: `https://auth.fikua.com/realms/fikua` |
| `OIDC_INTERNAL_ISSUER` | `OIDC_ISSUER` | The same realm from the server (token and keys): `http://keycloak:8080/realms/fikua` |
| `OIDC_CLIENT_ID` | `fikua-sign-web` | |
| `ADMIN_API_URL` | | Fikua Sign's administration port: `http://fikua-digital-signature-service:9092` |
| `CA_API_URL` | | The Fikua CA service: `http://fikua-ca-service:8080` |
| `SESSION_IDLE`, `SESSION_MAX` | `30m`, `8h` | |
| `LISTEN_ADDR` | `:8080` | |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME`, `OTEL_RESOURCE_ATTRIBUTES` | | Traces, metrics and logs over OTLP/HTTP to the platform Collector. Without the endpoint, logs only go to stdout |

The client's `jwks.url` in Keycloak must reach `/auth/jwks` (in production `http://fikua-sign-web:8080/auth/jwks`, on `traefik-public`).

## Development

```bash
pre-commit install        # blocks commits with secrets
make test                 # Go tests (with -race) and the page's helpers (node --test)
make web                  # builds the page into internal/web/dist
make image                # the production image
```

Locally, with a Keycloak with the realms of `fikua-platform-iac/tofu/keycloak` and a Fikua Sign and a Fikua CA service:

```bash
go run ./cmd/portal       # PUBLIC_URL=http://localhost:5173 OIDC_ISSUER=… ADMIN_API_URL=… CA_API_URL=…
cd web && npm run dev     # http://localhost:5173, /auth and /api go to :8080
```

## Image

`ghcr.io/fikua/fikua-digital-signature-service-web`, published by CI on every push to `main` and on releases. Deployed from `fikua-platform-iac/projects/fikua-digital-signature-service-web`.

## License

Proprietary software, source available: all rights reserved. Publishing it does not grant permission to copy, modify, run or distribute it. See [LICENSE](LICENSE). Contact: hola@fikua.com
