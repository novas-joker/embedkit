# EmbedKit Architecture

## High-Level Planes

```mermaid
flowchart LR
  User[Dashboard User] --> SPA[React + Vite Control Plane]
  Merchant[Merchant App / SDK] --> Runtime[EmbedKit SDK Runtime]
  SPA --> API[Express /api/v1 Router]
  Runtime --> API
  API --> Engine[Workflow DAG Engine]
  API --> Providers[Verification & Storage Adapters]
  API --> Store[(Repository Store)]
  API --> Webhooks[HMAC Webhook Dispatcher]
```

## Runtime Stack Adaptation

This workspace runs a single Node.js 22 process (`server.ts`) combining:
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Zustand, React Flow (`@xyflow/react`), Recharts
- **Backend**: Express 4, TypeScript, Zod validation, Node `crypto` for `scrypt` hashing & HMAC-SHA256 JWT/webhook/Razorpay signatures
- **Persistence**: Repository store persisting to `.embedkit-data.json` with strict `organization_id` tenant scoping on every route. For external PostgreSQL/Redis/Cloudflare R2 deployments, see `.env.example`.
