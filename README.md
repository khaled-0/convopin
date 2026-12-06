<img src="logo.png" alt="ConvoPin logo" width="128">

# ConvoPin
ConvoPin lets you pin individual prompts and responses in ChatGPT.

- To pin a message, select the pushpin next to the message.
- To open the **Pinned messages** drawer, select the pushpin in the upper-right corner.
- To go to a pinned message, select its preview in the drawer.
- To unpin a message, select its pushpin again. You can also select the unpin button next to its preview.

## Install

Download the files for your browser from [GitHub Releases](https://github.com/khaled-0/convopin/releases/latest).

### Chromium

1. Extract `convopin-chromium.zip`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Select the folder that contains `manifest.json`.

### Firefox 128 or later

1. Open `about:debugging#/runtime/this-firefox`.
2. Select **Load Temporary Add-on**.
3. Select `convopin-firefox.zip`.

Firefox removes temporary add-ons when it restarts. Standard Firefox requires a build with a Mozilla signature for permanent installation.

### Tampermonkey or Violentmonkey

Import `convopin.user.js` into your userscript manager. Use only one distribution per browser profile. Each distribution stores its pins separately.

After installation, reload any open `chatgpt.com` tabs. The drawer starts collapsed.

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
- `src/ui.ts` creates the controls. Scoped CSS styles those controls without changing other ChatGPT elements.

The extension and the userscript use the same code. Neither requires runtime dependencies.

### Supported conversations

ConvoPin supports only ChatGPT. It adds pin buttons in saved conversations when it can find a supported message and its row of action buttons.

In long conversations, ChatGPT can remove off-screen messages from the page. ConvoPin labels a pin **Not in view** when it cannot find the exact message on the page. Scroll until ChatGPT renders the message again. You can then select its preview.

ConvoPin keeps pins for messages that ChatGPT removes or regenerates. It does not scroll to a nearby message or use a previous message position as a substitute.

### Privacy

ConvoPin keeps pins and the drawer preference in local extension or userscript storage. It stores identifiers, roles, timestamps, and short previews. It does not store full conversations, make network requests, collect telemetry, or sync data.

## Changelog

### [0.1.0](https://github.com/khaled-0/convopin/releases/tag/v0.1.0) — 2026-12-06

- Added controls to pin and unpin individual ChatGPT prompts and responses.
- Added a collapsible drawer that shows message previews. Select a preview to scroll to the message and highlight it briefly.
- Added local storage for pins and the drawer preference. ConvoPin stores pins separately for each conversation.
- Released extension builds for Chromium and Firefox and a userscript for Tampermonkey and Violentmonkey.

[MIT license](LICENSE).
