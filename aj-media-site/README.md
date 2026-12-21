# AJ Media: live booking site

index.html (the site) + api/booking.js (the backend that sends email and WhatsApp).

## Go live (about 20 minutes)
1. Create a free account at vercel.com and a free account at resend.com.
2. Put this folder in a GitHub repo, then import it in Vercel (or run `npx vercel` in this folder).
3. In Vercel, add the environment variables from `.env.example` with your real values. Redeploy.
4. Add your domain in Vercel > Domains. HTTPS is automatic. Set ALLOWED_ORIGIN to that domain.

## Email (Resend)
- Verify your domain in Resend, then set MAIL_FROM to an address on it. Without a verified domain Resend only delivers to your own account email.

## WhatsApp (Meta WhatsApp Cloud API)
- Create a Meta developer app, add the WhatsApp product, and note the Phone Number ID and a permanent access token.
- Create a message template named `booking_alert`, category Utility, language English, body: `New booking: {{1}}`. Wait for approval.
- Add 2349017768695 as the recipient. Business-initiated alerts must use an approved template.

## Security notes
- Keys live only in environment variables, never in the page.
- The API checks the request origin, validates and cleans every field, rate-limits per IP, and uses a honeypot against bots.
- Totals sent by the page are estimates. Confirm the final price yourself before the client pays.
- Payments: replace `payLink` in index.html with your Paystack or Flutterwave payment link.
