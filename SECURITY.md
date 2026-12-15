# Security

## The supported model

Version 1 of changebook is built for **one person**: their coding agents and their browser talk to one server that
runs on their own machine (`127.0.0.1`) or on their private network. One passphrase opens everything (the web and the
agents' tokens); there are no user accounts and no isolation between users.

changebook is **not built to face the internet**. Do not expose the server on a public address; if you reach it from
other devices, keep it inside a private network or a VPN, behind a TLS proxy you trust.

## What counts as a vulnerability

Anything that breaks the model above, for example:

- content from a bundle (Markdown, Mermaid, file names, references) escaping the sanitizer and running script or
  reaching another origin in the web;
- the passphrase or a token leaking into logs, files in clear, error messages, URLs or responses;
- a bundle archive or a request reading or writing outside the server's data folder (path traversal, links);
- access to the API without the passphrase or a valid token, or a way around the login's rate limit or the CSRF check.

Not in scope: attacks that need the passphrase, a server deliberately exposed to the internet, several people sharing
one server, and denial of service by someone who already holds a token.

## Reporting

Please report privately through GitHub's
[private vulnerability reporting](https://github.com/syncrea/changebook/security/advisories/new) ("Report a
vulnerability" on the repository's Security tab), not in a public issue. Say what is affected, the version, and how
to reproduce it. We aim to answer within a week and to publish a fix and an advisory once it is ready; tell us if you
want to be credited.

## Supported versions

Fixes go into the latest release; there are no backports before version 1.0.
