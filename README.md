# ConvoPin

Pin individual prompts and replies in ChatGPT. Open **Pinned messages** from the pushpin at the upper right, then select a preview to jump back. Use the pushpin beside a message or the unpin button in the drawer to remove it.

## Build and install

Requires Node.js 22.18+ and npm.

```sh
npm ci
npm run check
npm test
npm run build
```

- **Chromium:** Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `dist/chromium`.
- **Firefox 128+:** Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `dist/firefox/manifest.json`. Firefox removes temporary add-ons when it restarts; permanent installation in standard Firefox requires a Mozilla-signed build.
- **Tampermonkey or Violentmonkey:** Install `dist/convopin.user.js` using the manager’s import feature, or paste the complete file (including metadata) into a new script and save. Use one distribution per browser profile; their storage is separate.

Reload any open `chatgpt.com` tab after installing. No popup, account, or setup is required. The drawer starts collapsed.

## Development and support

`src/chatgpt.ts` contains the host selectors and transcript integration. `src/app.ts` coordinates conversation changes, mounted messages, and pin navigation. `src/pins.ts` handles identification and persistence behind a small storage interface; `src/ui.ts` and the scoped CSS provide the controls. Both entry points bundle the same implementation with no runtime dependencies.

ChatGPT is the only supported platform. Controls appear in saved conversations where a supported message and action row are present. ChatGPT can unmount off-screen messages in long conversations; scroll until the message is rendered to make its pin selectable again. Removed or regenerated messages keep their original pins, marked **Not in view** when no exact match is mounted. ConvoPin never guesses based on a nearby message or position.

Pins and the drawer preference stay in local extension or userscript storage. ConvoPin stores identifiers, roles, timestamps, and short previews, not full conversations. It makes no network requests and has no telemetry or sync.

[MIT license](LICENSE).
