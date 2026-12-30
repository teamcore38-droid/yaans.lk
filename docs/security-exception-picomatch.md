# Retired picomatch build-tool exception

Status: **Retired on 30 December 2026** (no active security exceptions remain).

## Resolution

GitHub Advisory Database officially withdrew `GHSA-fc5q-39xc-vjpf` (`CVE-2026-112366`) on **18 November 2026 (`2026-11-18T15:38:56Z`)** with the summary *"Withdrawn Advisory: picomatch vulnerable to ReDoS through single-branch repeated extglobs — This advisory has been withdrawn because it is not a security issue."*

- `config/security-exceptions.json` and `scripts/security-exception-policy.mjs` have been removed.
- `scripts/security-audit.mjs` enforces zero-exception dependency auditing across root, `backend`, and `frontend` lockfiles using both `npm audit` (production and full graphs) and OSV, while retaining full JSON reports in `test-results/security/`.
- `scripts/runtime-dependency-boundary.mjs` and the `enforce-production-dependency-boundary` Vite plugin remain active so build/test tools (`picomatch`, `vite`, `vitest`) can never enter the production browser bundle.
