# Contributing to OpenFolk

Thank you for taking the time to contribute.

## Before you start

- **Bugs and ideas** go into the issue tracker. Please use the templates; they ask for the details we need to
  reproduce or evaluate.
- **Security issues** must not be reported publicly. See the [security policy](SECURITY.md).
- **Bigger changes** (new features, architectural changes) start with an issue so we can agree on the approach
  before you invest time.

## License and contributor agreement

OpenFolk is released under the [GNU Affero General Public License, version 3](LICENSE); [LICENSING.md](LICENSING.md)
says what that covers. Before we can take over your first pull request, we ask you to accept the
[OpenFolk Contributor License Agreement](CLA.md) (CLA). It is short; in essence:

- **You keep the copyright** in your contribution and can use it however you like.
- You grant Flowdesk GmbH, which maintains OpenFolk, a non-exclusive, permanent right to use your contribution and to
  license it under other terms as well: that is what lets us offer commercial licenses next to the AGPL and keep the
  project going.
- Flowdesk commits to keep your contribution publicly available under an open-source or source-available license;
  it will not disappear into a closed version.
- You confirm the contribution is yours to give (and, if you write it for an employer, that they agree).

You accept once, with a comment in your first pull request; a check on the pull request tells you how and remembers
it for all further ones. If you contribute on behalf of a company, please tell us in the pull request.

## Pull requests

1. Fork the repository and create a branch from `main`. Read `AGENTS.md` first: it names the rules this project
   does not bend and the surfaces every change has to cover (browser, desktop and mobile apps; the engines;
   several machines; both languages).
2. **One problem per pull request.** A pull request that solves two independent problems is split, even when
   both fixes are good. Include everything that one problem needs: protocol, backend, web app, tests, docs.
   An adjacent cleanup gets its own pull request.
3. Follow the existing style of the code you touch: same naming, same comment density, same idioms. Code,
   comments and commit messages are English; user-facing texts go into the i18n dictionaries in both languages
   (`webapp/i18n/en.js` and `de.js`, `local/src/i18n.ts`).
4. Add or update tests and make sure `npm run typecheck`, `npm run lint` and `npm test` pass.
5. **Show the evidence.** Describe in the pull request *what* changes and *why*, how you reproduced the problem,
   which checks you ran and what they printed, and what you could not check. "Tests pass" alone does not show
   that the change works. UI changes need before-and-after screenshots; anything with motion or timing a short
   recording. Link the related issue.
6. **The CLA check must be green.** We take over pull requests by hand into our main repository; one without an
   accepted CLA waits until it is accepted.

## Commit messages

Use the imperative mood in the subject line ("Add approval timeout", not "Added"). Keep the subject under 72
characters and explain the reasoning in the body if it is not obvious from the diff.

## Code of conduct

Everyone participating in OpenFolk is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
