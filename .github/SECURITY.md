# Security Policy

## Supported versions

Only the deployed service and the `dev` branch are supported. Fixes land on `dev` through a pull request.

## Reporting a vulnerability

**Please do not open a public issue for a security problem.** Report it privately:
[**Report a vulnerability**](https://github.com/Im-Fran/relaysniff/security/advisories/new).

Include what the issue is, what an attacker gets out of it and how to reproduce it. You will get an acknowledgement
within a few days, and credit in the advisory unless you would rather not be named. Please allow a reasonable window
for a fix before disclosing publicly.

## Scope

In scope, for example:

- A checked IP address ending up in a log, a URL or any storage.
- A request that takes the API down for others, or runs up cost past the documented limits.
- Bypassing the rate limit.
- A poisoned or malformed upstream feed that passes validation and gets published.
- Anything that exposes the deployment credentials of the workflows.

Out of scope: false positives and missing networks (use the issue templates), coverage gaps already listed in the
documentation, vulnerabilities in Cloudflare or GitHub themselves, and volumetric denial-of-service attacks.
