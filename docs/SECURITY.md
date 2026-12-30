# Security Architecture

- **Password Hashing**: Salted `scrypt` verified using `crypto.timingSafeEqual`.
- **Tokens**: Short-lived HMAC-SHA256 access tokens, rotating refresh tokens stored only as SHA-256 hashes, and scoped SDK session tokens bound to `session_id` and `project_id`.
- **API Keys**: Stored strictly as SHA-256 hashes with visible prefix (`ek_dev_` / `ek_test_` / `ek_live_`). Full secret is returned once at creation.
- **Multi-Tenant Isolation**: Every control-plane query filters by `req.auth.org_id`. Cross-tenant requests return `403 TENANT_FORBIDDEN`.
- **PII Masking**: Session lists and detail views mask email and phone by default. Unmasking records an entry in `audit_logs`.
- **Theme CSS Sanitization**: Color hex strings, font family names, image URLs, and spacing bounds are validated before saving to prevent CSS injection.
- **Webhook & Razorpay Integrity**: All webhook payloads and Razorpay payment callbacks are signed and verified with HMAC-SHA256 using constant-time comparison.
- **Safe Condition Evaluation**: Workflow edge conditions use an allowlisted regex parser without `eval` or dynamic code execution.
