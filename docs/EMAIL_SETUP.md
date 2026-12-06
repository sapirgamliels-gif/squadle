# Password reset emails: connect an email provider (SMTP)

Supabase's built-in email sender is only for testing: it sends just to members of the Supabase
team and only about 2 emails an hour. Real users don't get their reset link. The fix is to let
Supabase send through a real email provider. This takes about 15 minutes.

Everything on the app's side is ready:
- The reset link works on any phone or browser (`/auth/confirm`), not only the one that asked for it.
- A Squadle-styled email: `supabase/email/reset-password.html`.
- If an email fails to send, the reason is logged in Vercel (Logs → search "Password reset email failed").
  The person always sees the same message, so the form can't be used to check who has an account.

## Before you start: you need a domain

Resend (recommended) sends only from a domain you own, such as `squadle.app`. You can't use
`squadle-six.vercel.app`, because you can't add DNS records to it. A domain costs about $10 a year
(Cloudflare, Namecheap, or Vercel → Domains). If you buy it on Vercel, it's also easy to point
the site at it later.

No domain? See "Without a domain" at the end.

## Steps with Resend (free: 3,000 emails a month, 100 a day)

1. **Create the account.** Sign up at https://resend.com.
2. **Add your domain.** In Resend go to **Domains → Add domain**. Use a subdomain such as
   `mail.squadle.app`, so it doesn't touch any other email on the domain. For the region, pick
   **Ireland (eu-west-1)**, the closest to Israel.
3. **Add the DNS records** Resend shows you (an MX record and a few TXT records: SPF and DKIM)
   wherever you bought the domain. Back in Resend, click **Verify**. It usually takes a few
   minutes, sometimes up to an hour. Wait until the domain says **Verified**.
4. **Create an API key.** Go to **API Keys → Create API key**, give it **Sending access** to this
   domain only, and copy it. It's shown only once, and it's your SMTP password.
   *Shortcut:* **Resend → Integrations → Supabase** can fill in step 5 for you.
5. **Connect it in Supabase.** In the Squadle project, go to **Authentication → Emails → SMTP Settings**
   and turn on **Enable custom SMTP**:
   | Field | Value |
   |---|---|
   | Sender email | `no-reply@mail.squadle.app` (your verified domain) |
   | Sender name | `Squadle` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | the API key from step 4 |
   | Minimum interval between emails | `60` seconds (leave it) |

   Click **Save**.
6. **Raise the email limit.** Go to **Authentication → Rate Limits → Rate limit for sending emails**
   and change it from 2 to `30` an hour. Supabase only lets you change this once custom SMTP is on.
7. **Use the Squadle email.** Do this after the pull request with `/auth/confirm` is deployed.
   Go to **Authentication → Emails → Templates → Reset Password**:
   - Subject: `Reset your Squadle password`
   - Message body: paste all of `supabase/email/reset-password.html`.

   Until you do this, the default template keeps working, but only on the browser that asked for the link.
8. **Check the URLs** (already set, just confirm). Under **Authentication → URL Configuration**,
   Site URL should be `https://squadle-six.vercel.app` and Redirect URLs should include
   `https://squadle-six.vercel.app/**`. If you move to your own domain, add `https://<your domain>/**` too.
9. **Test it.** Open the site's **Forgot password?** and enter a real address that has a Squadle
   account. The email should arrive within a minute (check spam the first time). Open the link
   on a different device than the one you asked from: it should open "Choose a new password".
   Nothing arrived? Check **Resend → Emails** (was it sent or bounced?) and **Vercel → Logs**
   ("Password reset email failed").

Steps 6 and 7 can also be done from here through the Supabase API, once step 5 is saved. Just ask.

## Without a domain: Brevo (free, 300 emails a day)

Brevo can send without a domain of your own. You verify a normal address (for example a Gmail
address), and Brevo sends from it.

1. **Create the account.** Sign up at https://brevo.com. It asks a few questions about your
   business; any honest answer is fine.
2. **Add a sender.** Go to **Senders, Domains & Dedicated IPs → Senders → Add a sender**. From name
   `Squadle`, From email: your address. Brevo emails you a code; enter it.
3. **Get the SMTP details.** Go to **SMTP & API → SMTP**. Copy the **Login** (it looks like
   `xxxx@smtp-brevo.com`, not your own email). Click **Generate a new SMTP key**, name it `Supabase`,
   and copy it. It's shown only once.
4. **Connect it in Supabase.** In the Squadle project, go to **Authentication → Emails → SMTP Settings**
   and turn on **Enable custom SMTP**:
   | Field | Value |
   |---|---|
   | Sender email | the address you verified in step 2 |
   | Sender name | `Squadle` |
   | Host | `smtp-relay.brevo.com` |
   | Port | `587` |
   | Username | the Login from step 3 |
   | Password | the SMTP key from step 3 |
   | Minimum interval between emails | `60` seconds (leave it) |

   Click **Save**.
5. Do steps 6–9 from the Resend steps above: raise the limit, paste the template, check the URLs, test.

**What to expect:** Gmail, Yahoo and Outlook don't accept mail "from" a Gmail address that was sent by
another service. So Brevo automatically replaces the sender address with one of its own (on
`brevosend.com`). The email still arrives and still says "Squadle", but the address under the name
looks odd, and the first emails may land in spam. That's fine for password resets. A domain of
your own (with Resend or Brevo) is the long-term fix.

If the test email never shows up in **Brevo → Transactional → Logs**, Brevo may still be reviewing
the new account. Check your inbox for a message from Brevo, or contact their support.
