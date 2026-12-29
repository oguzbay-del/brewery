# GitHub and Cloudflare Pages deployment workflow

**Status:** Current hosting rule. Supersedes the 15 November 2026 Vercel batch policy.
**Updated:** 29 December 2026

## Objective

Keep GitHub as the source of truth. Publish marketing-site previews on Cloudflare Pages. Do not use Vercel.

## Mandatory workflow

1. **Work in GitHub first.** Make changes on feature branches. Use the local Astro build and the GitHub Actions checks as the normal development loop.
2. **Parallelize independent work.** Split work into small, non-overlapping tasks and branches where practical. Coordinate shared files to avoid conflicts.
3. **Accumulate related changes.** Group coherent improvements into a reviewable batch. Keep documentation and `OTURUM.md` in sync with the batch.
4. **Validate before deployment.** Run the available GitHub Actions checks: install, type and build, static validation, Playwright responsive tests, axe accessibility tests and relevant workflow checks. Review the full diff and generated artifacts.
5. **No automatic merge.** Do not enable GitHub Auto-merge. Merge manually only after required checks pass and the diff has been reviewed.
6. **Use Cloudflare Pages for previews.** Review the Cloudflare Pages branch preview. Keep preview pages `noindex, nofollow`.
7. **Do not deploy to Vercel.** Do not recreate a Vercel project, reconnect the Vercel GitHub app, or wait for a Vercel check.
8. **Protect production.** Do not change production deployment settings, DNS, or domain routing without explicit owner approval.
9. **Report truthfully.** Distinguish GitHub Actions, GitHub Pages and Cloudflare Pages. Describe a deployment as successful only when its status is verified.
10. **Keep handoff current.** Update `OTURUM.md` after each meaningful batch with branch or PR, changed scope, checks, merge and deployment status, and remaining release gates.

## Parallel execution rules

- Parallelize research, copy audits, independent page reviews, test design and non-overlapping asset work.
- Do not concurrently edit the same file from multiple branches unless one owner coordinates integration.
- Keep feature branches short-lived and refresh against current `main` before opening or updating a PR.
- Batch documentation-only updates with the implementation they describe when practical.
- Do not parallelize risky production configuration changes.

## Release gates remain unchanged

- Do not invent product capabilities, customer proof, pricing, integrations, security certifications or launch dates.
- Do not publish calculators until WP-09 formula and test-vector validation and public-use approval are complete.
- Do not publish technical guides until WP-10 evidence, primary sources and subject-matter review are complete.
- Keep manual screen-reader, true 200% zoom, full keyboard and focus, and SVG text-contrast checks explicitly open until actually performed.

## Definition of a deployment-ready batch

A batch is ready only when:

- Its scope and acceptance criteria are documented.
- GitHub Actions checks pass.
- The full diff and screenshots or artifacts are reviewed.
- No unsupported claims or unresolved high-severity accessibility defects remain.
- The PR is manually merged to the intended branch.
- The Cloudflare Pages preview for that change is reviewed when the change touches `marketing-site/`.
