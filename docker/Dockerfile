# Thin wrapper around AnythingLLM's official image to apply our own UI
# redesign + an additive export feature. AnythingLLM has no supported
# Custom CSS setting in this edition (only a logo/app-name branding API);
# its real index.html is also not a static file -- it's a JS template
# literal inside utils/boot/MetaGenerator.js -- so the theme/script tags
# are added by patching that file directly, confirmed live to be the
# actual template the server sends (an earlier attempt overlaying
# server/public/_index.html had no effect: that file is never read at
# runtime). Same overlay spirit as docker/parabank/customizations/ in
# the banking project and ott-automation-framework's Jellyfin wrapper.
FROM mintplexlabs/anythingllm:latest
COPY customizations/server/public/custom.css /app/server/public/custom.css
COPY customizations/server/public/rag-enhancements.js /app/server/public/rag-enhancements.js
COPY customizations/server/utils/boot/MetaGenerator.js /app/server/utils/boot/MetaGenerator.js
