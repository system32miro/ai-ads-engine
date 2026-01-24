# Security Policy

## Supported versions

This repository is under development. Security fixes are released as part of normal development updates.

## Reporting a vulnerability

Please do not open public issues for security vulnerabilities.

Preferred: use the repository’s Security Advisories feature (if available in the hosting platform).  
Otherwise: contact the maintainers via the repository’s private contact channel.

When reporting, include:

- A clear description of the issue and impact
- Steps to reproduce
- A minimal proof of concept, if possible
- A suggested fix, if you have one

## Secrets

- Never commit real secrets (`.env` is ignored). Use `.env.example` as a template.
- Treat `adDataToken` as opaque. Avoid logging full tokens in production.

