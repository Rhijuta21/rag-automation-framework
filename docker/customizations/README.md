# AnythingLLM UI/feature overlay

Our own visual redesign and an additive export feature on top of the
official `mintplexlabs/anythingllm:latest` image. Applied via
`../Dockerfile`, a thin wrapper -- AnythingLLM's own source is never
forked.

What's in here:
- `server/public/custom.css` -- a cool teal/emerald theme, overriding
  AnythingLLM's own `--theme-*` design tokens (`:root` for the
  default/dark palette, `[data-theme="light"]` for the light override).
  AnythingLLM has no supported Custom CSS setting in this edition (only
  logo/app-name branding), confirmed live: `POST
  /system-settings` changes to `CustomCss`/`LoginDisclaimer`-equivalent
  fields silently don't persist here either, matching what we found on
  Jellyfin. A further live-confirmed wrinkle specific to AnythingLLM:
  several components use a Tailwind `light:bg-blue-200`-style hardcoded
  override that bypasses the `--theme-*` variable system entirely in
  light mode -- a CSS override can't reach those. `server/utils/boot/MetaGenerator.js`
  (patched, see below) defaults new sessions to the dark palette instead,
  which this stylesheet fully redesigns and which has no such hardcoded
  escapes.
- `server/utils/boot/MetaGenerator.js` -- AnythingLLM's real index.html
  is not a static file; this class holds it as a JS template literal.
  Patched to add the `custom.css` link, the `rag-enhancements.js` script
  tag, and the dark-default bootstrap (`localStorage.setItem("theme",
  "dark")` only if the user hasn't already chosen a theme for themselves).
- `server/public/rag-enhancements.js` -- adds a floating "Export chat"
  button on any workspace page. Calls AnythingLLM's own
  session-authenticated `GET /api/workspace/:slug/chats` (the same route
  the app's own UI uses) and downloads the conversation as Markdown.
  Pure front-end, read-only.

`/app/server/public` and `/app/server/utils` are plain image filesystem
(not volumes, unlike `/app/server/storage`), so a rebuild always applies
this overlay -- no fresh-volume caveat like the Jellyfin project's plugin.

To change the theme: edit `server/public/custom.css`, then
`docker compose build anythingllm`.
