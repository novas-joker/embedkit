# EmbedKit

Developer-first embedded KYC/KYB onboarding platform with a visual DAG workflow builder, reusable component registry, Theme Studio, embeddable `@embedkit/react` runtime SDK, webhook delivery engine, analytics dashboard, and Razorpay test-mode billing.

## Running Locally

```bash
npm install
npm run dev
```

The server listens on `http://0.0.0.0:3000`, serving both the React SPA and the `/api/v1` REST API.

## Seeded Demo Credentials

- **Email**: `owner@embedkit.dev`
- **Password**: `EmbedKit2026!`
- You can also register a brand new organization from `/register`.

## Runtime Modules

- **Control Plane (`src/pages/`)**: Overview, Projects, Visual Flow Builder (`@xyflow/react`), Component Registry, Theme Studio, Sandbox & Demo Merchant, Sessions Monitor, Analytics (`recharts`), Developers & SDK Center, Webhooks, Razorpay Billing, Team & RBAC, and Audit Logs.
- **Embeddable SDK (`src/sdk/EmbedKit.tsx`)**: Executes published workflows against `/api/v1/sdk/sessions/:id` or runs local draft previews inside Flow Builder and Theme Studio.
- **Backend API (`server/`)**: Express + TypeScript modular backend featuring:
  - `server/workflowEngine.ts`: DFS 3-color cycle detection, Kahn's topological sort, BFS reachability, allowlisted conditional expression evaluator (no `eval`), and session state machine.
  - `server/security.ts`: `scrypt` password hashing, HMAC-SHA256 JWT access/refresh tokens with rotation, hashed API keys, PII masking, CSS sanitizer, webhook HMAC signing, and Razorpay signature verification.
  - `server/providers.ts`: `VerificationProvider` factory with `MockVerificationProvider` (`success`, `failure`, `timeout`, `manual_review`) and Cloudflare R2-compatible presigned upload metadata generator.
  - `server/store.ts`: Persistent JSON-backed repository store (`.embedkit-data.json`) seeded with realistic multi-tenant data.

## Design System

Built strictly in minimalist **Swiss International Typographic Style**:
- Palette: `#FFFFFF`, `#F7F8FA`, `#111827`, `#6B7280`, `#E5E7EB`, `#2563EB`, `#15803D`, `#D97706`, `#DC2626`
- Typography: `Inter` and `JetBrains Mono` with tabular numerals
- Custom geometric SVG primitives (no Lucide icons)

## Documentation

- `docs/ARCHITECTURE.md`
- `docs/WORKFLOW_ENGINE.md`
- `docs/API_SPECIFICATION.md`
- `docs/SECURITY.md`