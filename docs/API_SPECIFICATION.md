# API Specification (`/api/v1`)

All responses use JSON and include an `X-Request-Id` header for correlation.

- **Auth**: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `GET /auth/me`
- **Organizations**: `GET /organizations`, `GET /organizations/:id`, `PATCH /organizations/:id`, `GET/POST /organizations/:id/members`, `GET /organizations/:id/audit-logs`
- **Projects & Keys**: `GET/POST /projects`, `GET/PATCH/DELETE /projects/:id`, `GET/POST /projects/:id/api-keys`, `POST /projects/:id/api-keys/:keyId/revoke`
- **Flows**: `GET/POST /projects/:id/flows`, `GET/PATCH /flows/:id`, `POST /flows/:id/validate`, `POST /flows/:id/publish`, `GET /flows/:id/versions`, `POST /flows/:id/rollback`
- **Components & Themes**: `GET/POST /components`, `PATCH /components/:id`, `GET/POST /projects/:id/themes`, `PATCH /themes/:id`
- **SDK Runtime**: `POST /sdk/sessions`, `GET /sdk/sessions/:id`, `POST /sdk/sessions/:id/steps/:nodeId/complete`, `POST /sdk/sessions/:id/resume`, `POST /sdk/sessions/:id/simulate`
- **Storage**: `POST /storage/presigned-upload`, `POST /storage/confirm-upload`
- **Sessions**: `GET /sessions`, `GET /sessions/:id`, `GET /sessions/:id/events`
- **Webhooks**: `GET/POST /webhooks`, `PATCH /webhooks/:id`, `POST /webhooks/:id/rotate-secret`, `POST /webhooks/:id/test`, `GET /webhooks/:id/deliveries`, `POST /webhooks/deliveries/:id/retry`
- **Analytics**: `GET /analytics/overview`, `GET /analytics/funnel`, `GET /analytics/providers`
- **Billing**: `GET /billing/plans`, `GET /billing/subscription`, `POST /billing/orders`, `POST /billing/verify-payment`, `GET /billing/payments`, `POST /billing/refunds`, `POST /billing/webhooks/razorpay`
- **Health**: `GET /health`, `GET /health/database`, `GET /health/redis`, `GET /health/storage`
