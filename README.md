# ConvoPin

![ConvoPin logo](icons/128.png)

Pin individual prompts and replies in ChatGPT. Open **Pinned messages** from the pushpin at the upper right, then select a preview to jump back. Use the pushpin beside a message or the unpin button in the drawer to remove it.

## Install

Download the files for your browser from [GitHub Releases](https://github.com/khaled-0/convopin/releases/latest).

- **Chromium:** Extract `convopin-chromium.zip`. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the extracted folder containing `manifest.json`.
- **Firefox 128+:** Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `convopin-firefox.zip`. Firefox removes temporary add-ons when it restarts; permanent installation in standard Firefox requires a Mozilla-signed build.
- **Tampermonkey or Violentmonkey:** Import `convopin.user.js` in your userscript manager. Use one distribution per browser profile; their storage is separate.

Reload any open `chatgpt.com` tab after installing. The drawer starts collapsed.

## Development and support

Requires Node.js 22.18+ and npm. Builds are written to `dist/`.

```sh
npm ci
npm run check
npm test
npm run build
```

`src/chatgpt.ts` contains the host selectors and transcript integration. `src/app.ts` coordinates conversation changes, mounted messages, and pin navigation. `src/pins.ts` handles identification and persistence behind a small storage interface; `src/ui.ts` and the scoped CSS provide the controls. Both entry points bundle the same implementation with no runtime dependencies.

ChatGPT is the only supported platform. Controls appear in saved conversations where a supported message and action row are present. ChatGPT can unmount off-screen messages in long conversations; scroll until the message is rendered to make its pin selectable again. Removed or regenerated messages keep their original pins, marked **Not in view** when no exact match is mounted. ConvoPin never guesses based on a nearby message or position.

Pins and the drawer preference stay in local extension or userscript storage. ConvoPin stores identifiers, roles, timestamps, and short previews, not full conversations. It makes no network requests and has no telemetry or sync.

## Changelog

### [0.1.0](https://github.com/khaled-0/convopin/releases/tag/v0.1.0) — 2026-12-06

- Pin and unpin individual ChatGPT prompts and responses.
- Browse previews in a collapsible drawer and jump to pinned messages with a brief highlight.
- Keep pins separate by conversation and save them locally, along with the drawer preference.
- Initial Chromium, Firefox, Tampermonkey, and Violentmonkey builds.

[MIT license](LICENSE).
