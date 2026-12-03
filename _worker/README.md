# Contact form Worker

The contact form on chanelle.au posts to a Cloudflare Worker, which emails the enquiry to hello@chanelle.au through Resend. GitHub Pages skips folders that start with `_`, so this folder never appears on the website.

- Live at https://chanelle-contact.blue-haze-0983.workers.dev
- Code: `src/index.js`. Sender and recipient: `vars` in `wrangler.jsonc`
- Sends from website@chanelle.au; replies go straight to the person who filled in the form
- Resend team "chanelle", domain chanelle.au, region Tokyo (Resend has no Australian region). Its DNS records (resend._domainkey, rsend, send, _dmarc) are in VentraIP DNS Hosting
- Only chanelle.au and www.chanelle.au can use it. Every check the browser does is repeated here

## Changing it

```bash
cd _worker
npx wrangler deploy
```

Replace the Resend key (it lives only in Cloudflare, never in this repo):

```bash
npx wrangler secret put RESEND_API_KEY
```

See failed sends: `npx wrangler tail`, or Workers & Pages > chanelle-contact > Logs in Cloudflare.
