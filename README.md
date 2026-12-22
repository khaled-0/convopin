<img src="images/logo.png" alt="ConvoPin logo" width="128">

# ConvoPin
ConvoPin lets you pin individual prompts and responses in ChatGPT.

- To pin a message, select the pushpin next to the message.
- To open the **Pinned messages** drawer, select the pushpin in the lower-right corner.
- If the drawer shows a preview, select **Show more** to read the full message. Select **Show less** to restore the preview.
- To scroll to the original message, select the arrow beside its preview.
- To unpin a message, select its pushpin again. You can also select the unpin button next to its preview.

## Screenshots

**Pinned prompts and responses**

![ConvoPin's light-mode drawer showing a pinned prompt and response in a sample conversation](images/pinned-messages.png)

**Expanded response**

![ConvoPin's dark-mode drawer showing the full text of a pinned response](images/expanded-message.png)

## Install

Download the files for your browser from [GitHub Releases](https://github.com/khaled-0/convopin/releases/latest).

### Chromium

1. Extract `convopin-chromium.zip`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Select the folder that contains `manifest.json`.

### Firefox 140 or later (desktop)

1. Open `about:debugging#/runtime/this-firefox`.
2. Select **Load Temporary Add-on**.
3. Select `convopin-firefox.zip`.

Firefox removes temporary add-ons when it restarts. Standard Firefox requires a build with a Mozilla signature for permanent installation.

### Tampermonkey or Violentmonkey

Install [convopin.user.js](https://github.com/khaled-0/convopin/releases/latest/download/convopin.user.js) in your userscript manager. Use only one distribution per browser profile. Each distribution stores its pins separately.

After installation, reload any open `chatgpt.com` tabs. The drawer starts collapsed.

## Updates

Install version 0.3.0 or later once to enable these update paths. Keep the same distribution and browser profile to retain your pins.

- **Userscript:** Enable automatic updates in Tampermonkey or Violentmonkey. The manager checks `convopin.meta.js` on the latest GitHub Release and downloads `convopin.user.js` when the version increases. This includes code changes.
- **Chromium and Firefox extensions:** On installation and roughly daily, the background script checks [selector data](https://raw.githubusercontent.com/khaled-0/convopin/main/src/selectors-v1.json). Reload ChatGPT to use a new configuration. A failed check leaves the last valid copy in place. Without a cached copy, the extension uses bundled defaults. The extension never downloads executable code.
- **Full extension upgrades:** Unpacked or temporary installations still require a manual update for code changes. Automatic code updates require a signed store installation, not a GitHub ZIP.

## Development and support

To build ConvoPin, use Node.js 22.18 or later and npm. The build writes the output to `dist/`.

```sh
npm ci
npm run check
npm test
npm run build
```

- `src/chatgpt.ts` locates ChatGPT messages and their controls.
- `src/app.ts` tracks the current conversation and the messages ChatGPT renders. It also scrolls to pinned messages.
- `src/pins.ts` identifies messages and saves pins through a shared storage interface.
- `src/ui.ts` creates the controls. Scoped CSS styles them without changing the conversation layout.

The extension and the userscript use the same code. Neither requires runtime dependencies.

### Publishing updates

For markup changes, edit `src/selectors-v1.json`, test, and publish to `main`. Keep the v1 keys stable: values are individual lowercase attribute names, class names or test IDs, not CSS expressions. Revert a bad configuration on `main` to roll it back on the next check. New matching logic needs a release.

For a full release, bump the manifest, package and lockfile versions together. Pushing a matching `vX.Y.Z` tag runs `.github/workflows/release.yml` to test, build and publish both browser ZIPs and both userscript files. Keep both JS assets on every latest release.

For store distribution, upload `dist/convopin-chromium.zip` from the release workflow to the Chrome Web Store and `dist/convopin-firefox.zip` to Firefox Add-ons using the publisher accounts. Keep the same listings and Firefox ID for subsequent versions. Store review and signing are separate from the GitHub release.

### Supported conversations

ConvoPin supports only ChatGPT. It adds pin buttons in saved conversations when it can find a supported message and its row of action buttons.

In long conversations, ChatGPT can remove off-screen messages from the page. ConvoPin labels a pin **Not in view** when it cannot find the exact message on the page. You can still read the full saved message in the drawer. Older pins that saved only a preview gain the full text once ConvoPin sees the original message and its actions again. Select the arrow to search the conversation if the arrow is available. Select it again or close the drawer to cancel. The search stops if it cannot find the exact message.


ConvoPin keeps pins for messages that ChatGPT removes or regenerates. It does not scroll to a nearby message or use a previous message position as a substitute.

### Privacy

ConvoPin keeps pins and the drawer preference in local extension or userscript storage. It stores the full text of messages you pin, along with their previews and identifiers. It does not automatically save unpinned messages, collect telemetry, or sync data. The extension uses its `raw.githubusercontent.com` permission only to check the fixed public selector file. It sends no cookies, referrer, chat URLs, message content or pins. GitHub receives normal network information such as your IP address. Userscript update checks and downloads are handled by your userscript manager through GitHub Releases.

## Changelog

### [0.2.0](https://github.com/khaled-0/convopin/releases/tag/v0.2.0) — 2026-12-07

- Read the full saved text of a pin in the drawer, even when ChatGPT no longer displays the message. Older pins gain full text when ConvoPin sees the original message again.
- Use the arrow to jump to the original message or search for it if it is off-screen. The search waits for ChatGPT to load more history near the end of the search and can be cancelled.
- Search and retry messages appear above the drawer without shifting the pinned messages.

### [0.1.0](https://github.com/khaled-0/convopin/releases/tag/v0.1.0) — 2026-12-06

- Added controls to pin and unpin individual ChatGPT prompts and responses.
- Added a collapsible drawer that shows message previews. Select a preview to scroll to the message and highlight it briefly.
- Added local storage for pins and the drawer preference. ConvoPin stores pins separately for each conversation.
- Released extension builds for Chromium and Firefox and a userscript for Tampermonkey and Violentmonkey.

[MIT license](LICENSE).
