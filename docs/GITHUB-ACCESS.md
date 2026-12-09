# GitHub checks and Windows releases

Repository: [aaraven99/scorebug](https://github.com/aaraven99/scorebug). For
development and QA commands, see [DEVELOPMENT.md](DEVELOPMENT.md) and
[QA.md](QA.md).

## Branch and verification workflow

Work on a feature branch and open a pull request to `main` when the user has
approved that step. Pull requests run Chromium and WebKit browser QA, Windows
unit/data/build checks, Windows native smoke checks, and Windows installer and
portable packaging. A push or tag can run verification as well.

Verification does not publish a public release. The release job runs only from
an explicit **Actions → Verify Scorebug and build desktop apps → Run workflow**
dispatch on `main` with **Publish the tested main commit as the latest desktop
release** enabled. The default is off. Changes must be merged and approved
before that release step. Production website deployment is separate from this
workflow.

## What the Windows pipeline checks

| Build | Required checks |
| --- | --- |
| Browser | Full Chromium regression and user-flow suite; WebKit user-flow suite |
| Windows x64 | Matching package versions, release integrity checks, web/data tests, static build, desktop tests, native smoke, installer and portable packaging, updater manifest validation |
| Release | Explicit manual publish input; source commit, version, asset list, byte sizes, checksums, and updater manifest must match the tested artifacts |

The release contains the Windows installer, portable ZIP, versioned installer,
installer blockmap, `latest.yml`, and `SHA256SUMS.txt`. Release artifacts include
`release-info.json` with the source commit and file hashes for verification.

### Windows download links

| Download | Link |
| --- | --- |
| Windows installer | [Scorebug-Setup-Windows.exe](https://github.com/aaraven99/scorebug/releases/latest/download/Scorebug-Setup-Windows.exe) |
| Windows portable | [Scorebug-Portable-Windows.zip](https://github.com/aaraven99/scorebug/releases/latest/download/Scorebug-Portable-Windows.zip) |

Older published releases remain available in the [GitHub releases archive](https://github.com/aaraven99/scorebug/releases).

## Updates, signing, and external requirements

The installed Windows app downloads stable updates in the background and asks
the user to restart from inside Scorebug. Portable copies require a fresh
download. Update downloads use GitHub HTTPS and verified manifest hashes.
Current Windows builds are unsigned; an Authenticode publisher certificate is
not configured, so Windows may show its standard publisher warning.

Public release publication requires repository write permissions for the
workflow's release job. No GitHub branch-protection setting is changed by the
workflow. Check branch rules in repository settings if required checks need to
be adjusted; the available repository integration does not expose branch-rule
administration.

Do not publish a release or merge to `main` until the user explicitly approves.
