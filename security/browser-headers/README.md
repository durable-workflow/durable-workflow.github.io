# Documentation response-header design

## Current path: one ruleset for all seven hostnames

[`zone-rules.json`](zone-rules.json) holds the documentation rules in the
Cloudflare zone's `http_response_headers_transform` phase entrypoint, for
durable-workflow.com, www, go, php, python, rust and typescript. It is not
the whole entrypoint: the phase also holds rules for other hostnames, such as
"HSTS for the HTTPS chat front door" for chat.durable-workflow.com, which
sits before the documentation rules. Change the documentation rules one at a
time and never replace the entrypoint with this file. It replaces the
Rust-only candidate below, which must not be applied with it, because both
set `Content-Security-Policy`.

Each rule matches HTTPS with the `ssl` field, for example
`(ssl and http.host eq "php.durable-workflow.com")`. The zone is on the
Cloudflare Free plan, which accepts `ssl` and rejects `http.request.scheme`
in response-header rule expressions.

The Cloudflare proxy sets response headers for GitHub Pages on all seven
hostnames. The records use Proxied DNS and Full SSL. In the entrypoint, the
common documentation rule comes first among the documentation rules and the
six resource-policy rules follow it, in this file's order.

The first rule sets these headers on all seven hostnames:

| Header | Value |
| --- | --- |
| `Strict-Transport-Security` | `max-age=300`, no `includeSubDomains`, no preload |
| `Content-Security-Policy` | `frame-ancestors 'none'` (enforced) |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | disables accelerometer, camera, geolocation, gyroscope, magnetometer, microphone, payment and USB |

The six resource rules set `Content-Security-Policy` for their respective
hostnames and preserve `frame-ancestors 'none'`. Each policy starts from
`default-src 'self'` and allows the resources that site's build output and
scripts load.

- **All sites:** the Cloudflare Web Analytics beacon and its requests to
  cloudflareinsights.com.
- **durable-workflow.com:** `'unsafe-inline'` scripts and styles. The build has
  about 1,700 client-redirect pages, each with its own inline script, and
  roughly 227,000 inline style attributes, so hashes cannot cover it. Images
  from GitHub, mermaid.ink and miro.medium.com.
- **go:** no inline scripts. The doc2go pages and the landing page load only
  the site's own scripts, styles and fonts. The `?go-get=1` responses keep
  their `go-import` and `go-source` meta tags; the headers don't change the
  HTML the go command reads.
- **php:** one inline-script hash. Prism, Fuse and css-vars-ponyfill are
  served from the site itself (sdk-php #483), so no third-party script or
  style origin remains.
- **python:** five inline-script hashes from mkdocs-material, and api.github.com
  for the repository widget.
- **rust:** four inline-script hashes, and README badge images.
- **typescript:** one inline-script hash, TypeDoc's theme preload script, and
  three `<style>` hashes for the member filters. TypeDoc's `main.js` adds an
  empty `<style data-for="filters">` and appends one rule per filter
  (Inherited, then External); each state is hashed. Search and navigation
  data are separate files. The hashes change only when the pinned TypeDoc
  version or the site's filter options change.

Only the durable-workflow.com and www policies may use `'unsafe-inline'`;
`validate` refuses it for the SDK sites.

### Verification and changes

1. Exercise navigation, versioned pages, search, code samples and fonts under
   the candidate policy. Inspect browser CSP violations and failed requests.
2. Read the zone's current `http_response_headers_transform` entrypoint,
   including the rules for other hostnames. Update the selected host rule
   individually and preserve the ruleset order.
   Keep the previous rule body available for rollback.
3. Run `node scripts/docs-security-headers.js check-live --json` and check the
   seven live hostnames, including the `www` redirect. For go it also checks
   that `/sdk/workflow?go-get=1` still returns the `go-import` meta tag. Rerun the browser journeys
   against the enforced responses.
4. Keep HSTS at `max-age=300` for this rollout. A longer policy needs separate
   hostname and rollback verification.

`node scripts/docs-security-headers.js validate` and the unit tests in
`scripts/docs-security-headers.test.js` keep these invariants. After a site's
generator or theme changes, rerun
`node scripts/docs-security-headers.js inventory --root <built site> --origin https://<host>`
and update that site's hashes and origins.

The policies were checked on November 25, 2026 against the current Pages
builds (docs and php artifacts, python and rust mirrors). Headless Chromium
158 loaded 83 sample pages under each host's real origin with the Report-Only
header, including home, versioned, localized, search, help, settings, API and
mermaid pages, and recorded no violations.

The go and typescript policies were checked on December 19, 2026 against the
Pages artifacts of sdk-go run 50541333619 and sdk-typescript run 50522683584.
A local static server served each build with the headers this ruleset sets
on its hostname, and headless Chromium 160 loaded it under the real origin
without network access (the script and full results are in
[#859](https://github.com/durable-workflow/durable-workflow.github.io/pull/859)). It visits every page and the 404
page, and exercises the theme toggle, SDK switcher, copy button, API
navigation, TypeDoc search, filters and theme setting, a 375px viewport and
the `?go-get=1` pages of every Go module. It fails on any CSP violation,
console error or failed request, and checks that an injected inline script,
an inline style attribute and a cross-origin frame are refused. The
`inventory` command doesn't see the `<style>` elements TypeDoc creates at
run time, so repeat the browser check after a TypeDoc upgrade.

## Earlier Rust-only design

This is the source-only design for [organization issue 268](https://github.com/durable-workflow/.github/issues/268).
General selected the existing Cloudflare response-header path. General owns a later
rollout decision, following Security review. Nothing in this directory applies a
rule or changes DNS, proxy status, Pages, certificates, custom domains or Workers.
The candidate is disabled and both approval flags remain false.

## Reviewed input and source prerequisite

`rust-policy.json` binds the accepted Rust 4.12.0 public crate and the
[protected documentation run](https://github.com/durable-workflow/sdk-rust/actions/runs/41959739724),
artifact 13384761426. Its ZIP SHA-256 is recorded with its tooling revision.
The full input contains 484 regular files and 372 HTML pages.

The earlier artifact's `help.html` and `settings.html` contained executable
links and inline history-back handlers. The generator refuses them. The merged
[SDK source correction](https://github.com/durable-workflow/sdk-rust/pull/207)
provides a safe crate-index fallback and an external history listener. The sole
automatic protected build and deployment for the current proposal are successful
at tooling revision `46cf36514f7a39e819213771abf9efc82321c062`. Public package/source
identities remain unchanged. Eight live identity, navigation, help/settings and
API files matched this artifact on November 5, 2026. The
[current staging proposal](rust-stage-proposal.md) records their hashes and the
separate acceptance that remains pending.

The current inventory describes that accepted published artifact.
`source_preparation` is null. `history/` retains the earlier local derivative and
the accepted SDK #207 artifact's browser result as historical evidence only.
The derivative was not a public artifact. Compared with accepted SDK #212,
SDK #211 changes exactly `__build.json`, `help.html` and `settings.html`. The two
utility pages only replace `workflow_testing` with `worker_latency` in generated
`data-current-crate` metadata. All 372 page-resource records, executable script
hashes and the parsed rule are unchanged. That static comparison does not carry
forward the earlier browser pass. Current compatibility is unrun and the rule
remains disabled.

## Policy and inventory

The generator hashes every file and inventories every HTML page. It collects
executable inline script/style hashes, handlers, JavaScript URLs, inline-style
counts and declarative resource origins. It rejects symlinks, unreviewed origins,
handlers, JavaScript URLs, inline-style attributes, build/provenance drift and
headers exceeding the provider's 4 KB limit. URL validation uses allowed schemes
and refuses normalized active schemes, including VBScript and embedded controls.
Rustdoc's unresolved `crate::`, `super::` and `TryFuture::` reference targets are
allowed only as restricted Rust path syntax in anchor links. They remain
unresolved references, not script or asset origins. Hashes authorize script elements;
they do not authorize event-handler attributes.

The Rust prototype has 49 distinct executable inline-script hashes. Its policy
uses exact hashes, self-hosted assets, and these explicitly reviewed external
origins:

| Use | Origins | Reason |
| --- | --- | --- |
| Script | `static.cloudflareinsights.com` | Existing analytics loader |
| Connect | `cloudflareinsights.com`, `cloud.durable-workflow.com` | Existing analytics and promotion requests |
| Image | `github.com`, `img.shields.io`, `sonarcloud.io` | Existing README badges |

Images also allow `data:`. Other resources use their recorded self-hosted policy.
The HTML inventory cannot discover every URL constructed by JavaScript or CSS.
The allowlist also requires asset-source review and browser checks. Observing an
origin never adds it to the policy automatically. External scripts retain the
trust already granted to those providers and may change independently.

The response rule targets only HTTPS requests to `rust.durable-workflow.com` in
`http_response_headers_transform`. It sets:

- CSP with `default-src 'none'`, explicit resources/hashes, no inline attributes,
  no eval, no objects, no child frames and `frame-ancestors 'none'`.
- `Strict-Transport-Security: max-age=300`, without `includeSubDomains` or preload.
- `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- A permissions policy disabling camera, microphone, geolocation, payment and USB.
- `X-Frame-Options: DENY` as a response-header compatibility fallback.

Frame protection must be delivered in the HTTP response. An HTML meta tag cannot
substitute for `frame-ancestors` or X-Frame-Options.

## Reproduce the source checks

Use the repository's Node 24 toolchain and installed locked dependencies:

```sh
npm run test:browser-security-headers
node scripts/browser-security-headers.js --root "$public_site_directory"
```

The second command reads public build output and the fixed policy, then writes
only `rust-inventory.json` and `rust-rule.candidate.json` in this directory. It
makes no network or provider request. Supply only the verified public artifact
or its explicitly documented local derivative. Compare regenerated files before
committing. Do not hash a private workspace or credential directory.

`rust-browser.test.cjs` is an optional local compatibility test. With Playwright
1.64.0 available, its arguments are the public site directory, candidate JSON and
inventory JSON. Run it in a bounded, disposable, network-disabled container using
the matching official Playwright image. Copy only these public inputs and the
test dependencies into the container, set an absolute deadline, and remove the
container afterward. It serves on container loopback and intercepts external
requests locally. It does not need credentials, published ports or a Docker socket.

`history/rust-sdk207-browser-validation.json` records the earlier accepted-artifact check: Chromium
156.0.8078.4, 54 pages covering all 49 script hashes, search, history back,
direct-entry fallback, compact navigation, rejection of an unapproved inline
script, and response framing rejection. The earlier prototype's first attempt failed a test-harness
assumption about a new page's history length. The successful attempt explicitly
resets navigation history for the direct-entry control. It does not establish
TLS, HSTS, public telemetry delivery or public rollout acceptance.

`rust-browser-validation.json` records that the current artifact has not received
a browser compatibility check. No current-artifact browser run or provider stage
is authorized by this source proposal. Follow `rust-stage-proposal.md` for the
exact input bindings, ownership, proposed checks and rollback decision.

`rust-local-browser-plan.md` and `rust-local-browser-packet.json` define the
separately reviewable, unrun local browser/telemetry packet. Normal CI exercises
only its inert source controls. The optional browser entrypoint requires its
own exact run admission; it makes no provider or production request.
`rust-preparation-proposal.md` supplies the next separately reviewed acquisition
and immutable-image custody design. No acquisition, seal or prepared image exists.
The separately gated [controller source](rust-preparation-controller.md) has
inert fault controls; its operational admission remains unset.

## Rust-only staged acceptance and rollback

1. Bind the accepted package, source/tooling revisions, protected artifact ZIP
   and `__build.json` (as recorded above for the current Rust build).
   Regenerate the complete inventory and candidate and repeat compatibility
   controls against those exact inputs. No manual build dispatch is implied.
2. Security reviews the exact candidate, asset origins, browser evidence and
   provider limits. General decides whether to admit the separate rollout.
3. The admitted executor first reads the existing zone, DNS/proxy state, active
   rules and their order. Cloudflare must actually serve the response for a
   Transform Rule to affect it. A DNS-only Pages origin does not qualify. Any
   required proxy change needs a separately reviewed decision preserving Pages
   origin routing, certificate validation and custom domains. Stop on drift.
4. Save the previous rule set and precise rollback diff. Preserve every unrelated
   rule and its order. Do not replace a full ruleset with this single candidate.
   Apply only the admitted Rust rule. A report-only CSP stage may precede
   enforcement if the reviewed rollout specifies it; the committed candidate
   describes the eventual enforcing policy, not an authorized API payload.
5. Check actual HTTPS responses at the Rust hostname: exact headers, redirects,
   MIME types, asset loading, search, keyboard/compact navigation, both Back
   behaviors, analytics requests and an independent framing/inline-script
   negative control. Confirm apex, Python, PHP and www behavior is unchanged.
   Record deployed rule identity and exact artifact/live evidence on issue 268.
6. On a broken asset, navigation failure, unexpected CSP violation, origin or
   certificate regression, disable/remove only the new rule or restore its saved
   predecessor. Verify the old headers and normal page behavior. Keep the failed
   evidence. HSTS persists in clients for up to 300 seconds; removing the header
   does not immediately clear their cached policy. A reviewed rollback may send
   `max-age=0` over valid HTTPS. Never use DNS or certificate changes as an
   improvised header rollback.

Future documentation releases must regenerate hashes before changing public
assets. A reviewed transition may temporarily admit the union of old and new
hashes, verify the exact new artifact live, then remove obsolete hashes. A new
domain, resource origin, handler or a policy exceeding the header limit requires
new source review. Do not silently add unsafe-inline, unsafe-eval or wildcards.

The apex, www redirect, Python and PHP sites require separate complete artifact
inventories and browser acceptance after Rust succeeds. Homepage sampling found
additional Docusaurus/Sphinx inline content and is insufficient for a CSP. No
policy for those hosts is generated or admitted by this packet.

References: [Cloudflare proxy status](https://developers.cloudflare.com/dns/proxy-status/),
[response-header API](https://developers.cloudflare.com/rules/transform/response-header-modification/create-api/),
[header limits](https://developers.cloudflare.com/rules/transform/response-header-modification/reference/header-format/),
[CSP specification](https://www.w3.org/TR/CSP3/).
