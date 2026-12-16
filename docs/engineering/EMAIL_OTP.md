# AppForge email code authentication

Owner-requested extension to Generation 1.0, using the existing Supabase identity boundary and the numeric OTP pattern from TrillionAI Identity. No runtime dependency on Identity.

- Existing customers: request a numeric sign-in code through the rate-limited, CSRF-protected same-origin endpoint; provider initiation uses shouldCreateUser:false and neutral responses. Registration continues through existing signup policy; the confirmation page can redeem a numeric code instead of opening a link.
- Supabase owns issuance, expiration, replay rejection, verification and session creation. Existing AppForge session and owner step-up rules remain in force.
- Enable only after configuring Supabase Magic Link and Confirm Signup templates to include {{ .Token }} (six digits) and qualifying both template journeys. Retain existing signup confirmation link. Do not advertise unqualified magic-link login.
- Set APPFORGE_EMAIL_OTP_ENABLED=true on backend and VITE_APPFORGE_EMAIL_OTP_ENABLED=true at frontend build only after staging qualification. Default is disabled; no hosted configuration or deployment is changed by this patch. The flags gate the AppForge UI and initiation route, not direct Supabase API access.
- Qualification still required: real provider delivery, signup and returning customer code redemption, invalid/expired/replayed codes, resend/throttle, unknown account neutrality, session sync, owner MFA, and concurrent load. Existing password signup/login must remain working. This change does not implement passwordless creation of new accounts; registration retains its existing password requirement.
