# AppForge email code authentication

Owner-approved extension to Generation 1.0. Supabase Auth owns identity, code issuance, expiration, replay rejection, verification and session creation. AppForge does not keep a second user store or a custom OTP table. There is no runtime dependency on TrillionAI Identity.

## Customer path

1. Enter an email address. A mobile number and password are optional.
2. AppForge asks Supabase to send a six-digit code through the configured authentication email transport.
3. The customer enters the code and receives the existing Supabase session. Password login, recovery links and signup confirmation links remain available.

Passwordless registration is `signInWithOtp` with `shouldCreateUser: true`. Returning sign-in is `signInWithOtp` with `shouldCreateUser: false`. A provider duplicate-account response does not create another identity and uses the same neutral HTTP response as a new request. Unknown-account sign-in responses stay neutral.

## Safeguards kept

- Startup readiness, CSRF, trusted redirect origin and the shared authentication rate limit still apply.
- Invalid email, oversized email and malformed optional phone numbers are rejected.
- Client-supplied owner, role, AAL or app-metadata fields are rejected before any provider call.
- Owner access still requires the existing owner email check and separate owner MFA. A customer code cannot adopt an owner step-up session.
- Password signup, password recovery, confirmation links, billing gates and customer build admission are unchanged.
- Flags stay off until an operator enables them after template qualification. `APPFORGE_EMAIL_OTP_ENABLED` and `VITE_APPFORGE_EMAIL_OTP_ENABLED` gate AppForge routes and UI only. They do not block direct Supabase API access.

## Templates and sending domain

Copy these files into the Supabase Magic Link and Confirm Signup templates. Do not remove the confirmation link.

- `docs/engineering/email-templates/magic-link.html`
- `docs/engineering/email-templates/confirm-signup.html`

Both include `{{ .Token }}` and `{{ .ConfirmationURL }}`. Configure the sender in Supabase custom SMTP. AppForge does not send this mail itself and this change does not activate a paid mail provider or change production DNS.

Sending-domain configuration, not yet applied:

- SPF: authorize only the SMTP provider used by Supabase. Publish one SPF record on the visible From domain.
- DKIM: enable the provider selector and publish the matching DNS key. Confirm alignment with the From domain.
- DMARC: publish a policy for the From domain, starting at `p=none` with reporting, then move to `p=quarantine` or `p=reject` after alignment is observed.
- Do not treat this document as evidence that SPF, DKIM or DMARC already pass.

## Qualification

Executable offline tests cover duplicate accounts, invalid, expired and reused codes, concurrent verification, resend abuse and owner-privilege rejection. Live mailbox delivery, delivery latency and large-scale concurrent registration are not qualified here. Those belong to TrillionAI-TestLab and are recorded as not executed.
