<!-- Copyright 2026 Signal Messenger, LLC -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Finances releases

`.github/workflows/applock-build.yml` runs every day, on every push to `applock`
and by hand. It takes the latest stable version of Signal, adds the changes of
this fork, checks the result and publishes a signed release. The installed app
looks for it every 30 to 60 minutes and installs it by itself while it is in the
tray; with the window open it shows Signal's update notice instead.

Setup, once:

- Secret `FINANCES_UPDATES_PRIVATE_KEY` of the repository, with the content of
  the file written by `generate-keys.mts`. Its public half is in
  `release-config.mts`. If the key is lost, the installed app can't be updated
  any more: a new one has to be installed by hand.
- `applock` as the default branch, or the schedule doesn't run.

Versions: the second build of Signal 8.39.3 is 8.39.302 (see `version.mts`).

If the changes of the fork conflict with a new version, the run fails, GitHub
sends an email and the installed app stays as it was. To solve it:

1. `git fetch https://github.com/signalapp/Signal-Desktop.git tag v<new>` and
   `git merge-tree --write-tree --merge-base=v<current> HEAD v<new>`
2. Solve the conflicts of the resulting tree, commit it with both parents and
   push it.

`applock` stays on the version of its `package.json` until someone moves it with
`update-signal.mts`; releases are always built on the latest one.
