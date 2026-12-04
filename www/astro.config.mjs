// The public site, www.tabooki.xyz (docs/DEPLOY.md): static pages in Spanish (/) and English (/en/).
// The design is docs/design/public_website.kaku. Built into the php image and served by Caddy.
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://www.tabooki.xyz',
  server: { host: '127.0.0.1', port: 5177 },
  devToolbar: { enabled: false },
});
