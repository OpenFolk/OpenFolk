# Licensing of OpenFolk

Copyright (C) 2026 Flowdesk GmbH and the contributors named in [NOTICE](NOTICE).

This file says what is licensed how. The license itself is the unchanged text of the GNU Affero General Public
License, version 3, in [LICENSE](LICENSE). Where this file and LICENSE disagree, LICENSE wins, except for the
additional permission in section 3, which is granted under section 7 of that license.

## 1. What is under the AGPL

From version 1.0.0 on, everything in this repository is licensed under the **GNU Affero General Public License,
version 3 only** (SPDX `AGPL-3.0-only`): the backend (`local/`), the relay (`relay/`), the web app (`webapp/`), the
desktop and mobile apps (`desktop/`, `mobile/`), the shared protocol (`shared/`), the scripts, tests and
documentation.

In short, and without replacing the license text: you may run, study, change and pass on OpenFolk, for yourself, for
your company and for your customers, with or without payment. If you pass it on, or let other people use a version
**you changed** over a network, you give those people the source code of your version under the same license.
Running an unchanged OpenFolk, for yourself or for others, obliges you to nothing more than keeping the license and
copyright notices in place.

What the AGPL does and does not do, so nobody reads more into it:

- **Hosting by others stays allowed**, unchanged or changed, free or paid. Whoever runs a changed OpenFolk as a
  network service must offer the users of that service the source code of the running version (section 13 of the
  AGPL). That is the whole obligation; no permission from Flowdesk is needed.
- **It does not keep anyone from competing.** A separate product next to OpenFolk, for example a catalog or
  marketplace of its own that only uses the interfaces named in section 2, can be proprietary.

## 2. Clarification: independent works that only use OpenFolk's interfaces

The AGPL covers OpenFolk and works based on it. This section states how Flowdesk GmbH, as the copyright holder, reads
its own license; it is not an exception to the AGPL and takes no right away that the AGPL gives you.

Flowdesk GmbH does not regard the following as works based on OpenFolk and will not claim that the AGPL applies to
them, as long as they are separate works that contain no code of this repository and reach OpenFolk only through its
protocol, its package format or its other interfaces:

- **Agent packages** in the OpenFolk agent package format (`openfolk-agent.json`, `AGENTS.md`, skills, knowledge,
  routines) and whatever a bot works with in its folder. A package is under the license its publisher names, free or
  paid.
- **Agent Skills** (`SKILL.md` and their scripts), which a bot's engine reads as data and runs as its own commands.
- **MCP servers** that run as processes of their own or on another host, and the services behind them.
- **Programs that talk to OpenFolk from outside**: over the protocol between web app, relay and backend, over the
  bots' tools, HTTP endpoints, webhooks or the command line. Implementing the protocol yourself is fine; copying
  `shared/protocol.ts` or other files of this repository is copying OpenFolk.
- **What the bots produce** (code, texts, files) and **the projects in the bots' folders**. A repository an OpenFolk
  bot works in does not come under the AGPL by that.

Not covered by this clarification: anything that includes, links or modifies code of this repository. That is a work
based on OpenFolk, and the AGPL applies to it.

## 3. Additional permission under AGPL section 7: two proprietary engine packages

OpenFolk's backend uses two packages of third parties that are not free software. They are named here one by one;
this permission covers these and nothing else.

1. **Claude Agent SDK** (npm `@anthropic-ai/claude-agent-sdk`, © Anthropic PBC, under Anthropic's terms), including
   the Claude Code program that comes inside that package. The backend imports it in its own process.
2. **GitHub Copilot CLI** (npm `@github/copilot` and its platform packages `@github/copilot-<platform>-<arch>`,
   © GitHub, Inc., under GitHub's terms). The backend starts it as a separate program; it is an optional dependency
   and is installed next to the backend.

Additional permission under section 7 of the GNU Affero General Public License, version 3:

> If you modify OpenFolk, or any covered work, by linking or combining it with the Claude Agent SDK or the GitHub
> Copilot CLI as named above (or a later or modified version of one of them that keeps its interface), the copyright
> holders of OpenFolk grant you additional permission to convey the resulting work, also as an installer or a
> container image that contains or installs these packages. The Corresponding Source of a work conveyed this way need
> not include the source code of these two packages.

The two packages stay under their own terms; this permission gives you no rights in them, and whether you may pass
them on is decided by Anthropic's and GitHub's terms, not by this file. If you pass OpenFolk on, you may remove this
additional permission from your copy, as section 7 allows.

For orientation, no permission is needed for the other engines: the Codex CLI (`@openai/codex`, Apache-2.0) and
OpenCode (`opencode-ai`, MIT) are free software and run as separate programs; Cursor and Antigravity are programs the
user installs, which OpenFolk starts and talks to over a protocol, as section 2 describes.

## 4. Earlier versions stay MIT

OpenFolk was published under the MIT License up to and including every **0.8.x** version. Those versions stay under
the MIT License for good: whoever has them may keep using, changing and passing them on under MIT. The AGPL applies to
version 1.0.0 and everything after it. The MIT text those versions carried is kept in [NOTICE](NOTICE).

## 5. Contributions

Contributions come in under the [Contributor License Agreement](CLA.md): you keep your copyright and grant Flowdesk
GmbH the right to license your contribution under other terms as well. Contributions taken over before the agreement
existed were made under the MIT License; their authors and that license are named in [NOTICE](NOTICE), and those
parts may be used under MIT as well as, within OpenFolk, under the AGPL.

## 6. The package format

The OpenFolk agent package format (specification, JSON Schema, validator) lives in its own repository under the
**Apache License 2.0**, independently of this one. `local/src/agent-package.ts` is the same code as `src/manifest.ts`
there and may be used under either license.

## 7. Commercial licenses

If the AGPL does not fit what you plan (for example building OpenFolk's code into a closed product, or offering a
changed version as a service without publishing the changes), Flowdesk GmbH offers licenses under other terms.
Write to <support@openfolk.app>.

The hosted services Flowdesk runs around OpenFolk (the push service of openfolk.app, hosted relays, the planned
catalog of agent packages) are services, not part of this repository's license grant.

## 8. The name "OpenFolk"

The name "OpenFolk" and the OpenFolk logo are signs of Flowdesk GmbH and are not licensed with the code. The license
above gives no right to use them beyond what is needed to say truthfully what your software is or is based on
("based on OpenFolk", "works with OpenFolk"). A changed version you pass on or host for others must not present
itself as the official OpenFolk; give it another name and logo, or ask first.

## 9. Third-party software

The libraries OpenFolk depends on keep their own licenses (mostly MIT, ISC, Apache-2.0, BSD; `web-push` MPL-2.0);
the lock files name them, and their license texts come with the packages. The mobile apps in the Apple App Store and
on Google Play are distributed by Flowdesk GmbH, the copyright holder, under the stores' terms in addition; their
source is this repository.

## 10. No warranty

OpenFolk comes without any warranty, as sections 15 and 16 of the AGPL say.
