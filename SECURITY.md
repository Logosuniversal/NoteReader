# Security policy

## Reporting a vulnerability

Please use GitHub Private Vulnerability Reporting when it is enabled for the repository. Do not put exploit details, API keys, tokens, private notes, exported documents, local file paths, or screenshots containing personal data in a public issue.

If private reporting is not yet enabled, open a public issue only to request a private contact channel; do not include vulnerability details.

## Exposed credentials

If a real credential is committed, revoke or rotate it immediately. Removing it from the latest revision is not sufficient because it may remain in Git history, forks, caches, and release archives. Clean the repository history only after the credential has been invalidated.

NoteReader does not ship developer API credentials. User-supplied cloud keys and optional local-model tokens are intended to remain in `chrome.storage.session`.
