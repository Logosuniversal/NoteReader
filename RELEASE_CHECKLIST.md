# GitHub release checklist

Run this checklist before the first public push and before every packaged release.

## Branding

- [ ] Search the proposed replacement across GitHub, browser/app stores, package registries, domains, and the trademark databases relevant to the intended markets.
- [ ] Update `manifest.json`, `package.json`, visible UI copy, documentation, exported HTML metadata, and the repository slug together.

The name search performed for this checklist is only a collision screen, not trademark clearance.

## Licensing and attribution

- [x] License NoteReader's own original code under MIT in the root `LICENSE`.
- [ ] Keep `THIRD_PARTY_NOTICES.md` and the attribution comment in `src/templates.js`.
- [ ] Do not add upstream screenshots, icons, example configuration, or other assets without confirming their license and attribution.
- [ ] Review every newly copied snippet against its exact upstream revision and license.

The project MIT license does not replace third-party notices or grant rights to excluded local assets.

## Sensitive information

- [ ] Inspect the exact staged file list with `git diff --cached --name-only`.
- [ ] Search staged content for API keys, tokens, passwords, private keys, personal email addresses, absolute user paths, extension IDs, and internal hosts.
- [ ] Confirm `.env*`, credential files, local agent directories, packaged extensions, archives, logs, and build output are ignored.
- [ ] If a real secret ever entered a commit, revoke/rotate it first, then clean Git history; deleting it only from the latest file is insufficient.
- [ ] Prefer GitHub's private-email setting before making the first commit if the author email should not be public.

Suggested optional scanner after Git is initialized:

```powershell
gitleaks git --redact --no-banner
```

## Quality and package review

- [ ] Run `npm.cmd test` and `npm.cmd run check`.
- [ ] Load the unpacked extension in a clean Chrome profile and exercise import, local preview, AI settings, export, and revision restore.
- [ ] On ChatGPT, Gemini, Claude, Qwen, and DeepSeek, verify smart mode preserves every loaded user/assistant turn in DOM order; verify the latest-answer option remains limited to one answer.
- [ ] Verify the action popup, all four template choices, full-page viewer, back-to-original-page flow, HTML export, and advanced-editor handoff.
- [ ] Verify inline and display formulas from Gemini and ChatGPT: fractions, roots, subscripts, superscripts, Greek symbols, Chinese `text{}` labels, and safe LaTeX fallback.
- [ ] Inspect the final ZIP/CRX contents rather than assuming `.gitignore` controls packaging.
- [ ] Confirm `manifest.json` has no fixed extension `key`, unnecessary host permissions, or development-only URLs.
- [ ] Explain `activeTab` and `scripting` in the Chrome Web Store permission justification: one-time, user-initiated import with no persistent host access or content script.
- [ ] Confirm API credentials are absent from exported HTML and screenshots.
