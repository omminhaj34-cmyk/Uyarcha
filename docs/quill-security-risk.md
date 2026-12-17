# Uyarcha Dependency Security Risk

## Advisory
GHSA-v3m3-f69x-jf25

## Affected packages
- react-quill-new: 3.8.3
- quill: 2.0.3

## Audit results
- Critical: 0
- High: 0
- Moderate: 0
- Low: 2

## Existing mitigations
- Semantic HTML export disabled in both editors
- Client-side DOMPurify sanitization
- Server-side HTML sanitization
- Quill HTML normalization
- CMS role-based access control
- MFA authentication
- 126 dedicated security tests passed
- 448 baseline regression tests passed

## Dependency decision
Retain current versions pending a compatible security update.
Do not use npm audit fix --force.

## Residual risk
Existing mitigations reduce exposure but do not eliminate
the underlying dependency vulnerability.

## Status
Mitigations verified.
Residual risk temporarily accepted by the project owner on 2026-12-17. Review weekly and apply a compatible security patch when available.
