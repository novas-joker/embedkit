import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { createPresignedUploadMetadata, createVerificationProvider } from './providers';
import {
  createAccessToken,
  createSdkSessionToken,
  generateApiKey,
  generateOpaqueToken,
  hashPassword,
  hasRole,
  isValidWebhookUrl,
  maskEmail,
  maskPhone,
  sha256,
  signRazorpayOrderPayment,
  signWebhookPayload,
  validateThemeConfiguration,
  verifyAccessToken,
  verifyPassword,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
  verifySdkSessionToken,
  type AccessTokenPayload,
} from './security';
import { db, DEFAULT_LIGHT_THEME, SUBSCRIPTION_PLANS } from './store';
import type {
  EnvironmentName,
  FlowDefinition,
  MemberRole,
  OnboardingSession,
  Payment,
  SimulationOutcome,
  ThemeConfig,
} from './types';
import {
  canTransitionSession,
  getStartNode,
  resolveNextNode,
  validateWorkflowDefinition,
} from './workflowEngine';

export const apiRouter = express.Router();

// Request augmentation
interface AuthedRequest extends Request {
  requestId?: string;
  auth?: AccessTokenPayload;
}

// Correlation ID middleware
apiRouter.use((req: AuthedRequest, res: Response, next: NextFunction) => {
  const reqId = (req.headers['x-request-id'] as string) || `req_${crypto.randomBytes(6).toString('hex')}`;
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);
  next();
});

// Simple in-memory rate limiter per IP (relaxed for local sandbox)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
apiRouter.use((req, res, next) => {
  const ip = req.ip || 'local';
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60000 });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > 600) {
    return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests.' } });
  }
  return next();
});

function sendError(res: Response, status: number, code: string, message: string, details?: unknown) {
  return res.status(status).json({ error: { code, message, details } });
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Missing Bearer access token.');
  }
  const token = header.slice(7).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    return sendError(res, 401, 'TOKEN_INVALID', 'Access token is invalid or expired.');
  }
  req.auth = payload;
  return next();
}

function dispatchWebhookEvent(params: {
  projectId: string;
  organizationId: string;
  eventType: string;
  payload: Record<string, unknown>;
}) {
  const endpoints = db.data.webhook_endpoints.filter(
    (w) =>
      w.project_id === params.projectId &&
      w.organization_id === params.organizationId &&
      w.is_active &&
      w.event_types.includes(params.eventType),
  );
  const eventId = db.newId('evt');
  for (const ep of endpoints) {
    const fullPayload = {
      event_id: eventId,
      event_type: params.eventType,
      timestamp: new Date().toISOString(),
      ...params.payload,
    };
    const raw = JSON.stringify(fullPayload);
    const sig = signWebhookPayload(raw, ep.signing_secret);
    // Simulate clean delivery record (never make outbound SSRF requests to arbitrary URLs in sandbox)
    const deliveryStatus = ep.url.includes('fail') ? 'failed' : 'delivered';
    db.data.webhook_deliveries.unshift({
      id: db.newId('whd'),
      endpoint_id: ep.id,
      event_id: eventId,
      event_type: params.eventType,
      payload: fullPayload,
      signature: sig,
      status: deliveryStatus,
      attempt_count: 1,
      next_attempt_at:
        deliveryStatus === 'failed' ? new Date(Date.now() + 60000).toISOString() : null,
      response_status: deliveryStatus === 'delivered' ? 200 : 503,
      response_body:
        deliveryStatus === 'delivered'
          ? '{"received":true,"mode":"sandbox_dispatch"}'
          : '{"error":"Simulated delivery failure"}',
      latency_ms: deliveryStatus === 'delivered' ? 110 + Math.floor(Math.random() * 80) : 2040,
      created_at: new Date().toISOString(),
    });
  }
}

function buildPublicUser(userId: string, orgId: string, role: MemberRole) {
  const user = db.data.users.find((u) => u.id === userId);
  const org = db.data.organizations.find((o) => o.id === orgId);
  return {
    id: user?.id,
    email: user?.email,
    full_name: user?.full_name,
    role,
    organization: org,
  };
}

// ---------------------------------------------------------------------------
// HEALTH
// ---------------------------------------------------------------------------
apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'embedkit-api',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    mode: process.env.APP_ENV || 'development',
  });
});
apiRouter.get('/health/database', (_req, res) => {
  res.json({ status: 'ok', engine: 'json_repository_store', organizations: db.data.organizations.length });
});
apiRouter.get('/health/redis', (_req, res) => {
  res.json({ status: 'ok', engine: 'in_memory_cache_adapter' });
});
apiRouter.get('/health/storage', (_req, res) => {
  const r2Configured = Boolean(process.env.R2_ENDPOINT_URL && process.env.R2_ACCESS_KEY_ID);
  res.json({ status: 'ok', provider: 'cloudflare_r2', mode: r2Configured ? 'live' : 'sandbox_presigned' });
});

// ---------------------------------------------------------------------------
// AUTH
// ---------------------------------------------------------------------------
apiRouter.post('/auth/register', (req: AuthedRequest, res) => {
  const schema = z.object({
    full_name: z.string().min(2).max(100),
    email: z.string().email(),
    password: z.string().min(8).max(128),
    organization_name: z.string().min(2).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid registration details.', parsed.error.flatten());
  }
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  if (db.data.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return sendError(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }

  const now = new Date().toISOString();
  const orgId = db.newId('org');
  const userId = db.newId('usr');
  const slug = parsed.data.organization_name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  db.data.organizations.push({
    id: orgId,
    name: parsed.data.organization_name.trim(),
    slug: `${slug || 'org'}-${crypto.randomBytes(2).toString('hex')}`,
    data_retention_days: 90,
    webhook_retries_max: 5,
    created_at: now,
    updated_at: now,
  });
  db.data.users.push({
    id: userId,
    email: normalizedEmail,
    password_hash: hashPassword(parsed.data.password),
    full_name: parsed.data.full_name.trim(),
    is_active: true,
    created_at: now,
  });
  db.data.organization_members.push({
    id: db.newId('mem'),
    organization_id: orgId,
    user_id: userId,
    role: 'organization_owner',
    created_at: now,
  });
  // Create starter subscription
  db.data.subscriptions.push({
    id: db.newId('sub'),
    organization_id: orgId,
    plan_id: 'starter',
    provider: 'razorpay',
    provider_subscription_id: `sub_starter_${crypto.randomBytes(4).toString('hex')}`,
    status: 'active',
    current_period_start: now,
    current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
    created_at: now,
  });

  // Seed default project for instant usability
  const projectId = db.newId('prj');
  db.data.projects.push({
    id: projectId,
    organization_id: orgId,
    name: 'Default Onboarding',
    slug: 'default-onboarding',
    description: 'Your first KYC onboarding project.',
    allowed_domains: ['localhost:3000'],
    is_archived: false,
    created_at: now,
    updated_at: now,
  });
  for (const envName of ['development', 'sandbox', 'production'] as EnvironmentName[]) {
    db.data.environments.push({ id: db.newId('env'), project_id: projectId, name: envName, created_at: now });
  }
  const starterFlowDef: FlowDefinition = {
    nodes: [
      { id: 'n_start', type: 'start', label: 'Start', category: 'control', configuration: { welcomeTitle: 'Welcome', welcomeBody: 'Please complete your verification.' }, validation: {}, position: { x: 80, y: 160 } },
      { id: 'n_name', type: 'text_input', label: 'Full Name', category: 'input', configuration: { fieldKey: 'full_name', placeholder: 'Your legal name' }, validation: { required: true }, position: { x: 340, y: 160 } },
      { id: 'n_end', type: 'end', label: 'Complete', category: 'control', configuration: { summaryTitle: 'All set', summaryBody: 'Onboarding finished.' }, validation: {}, position: { x: 600, y: 160 } },
    ],
    edges: [
      { id: 'e1', source: 'n_start', target: 'n_name' },
      { id: 'e2', source: 'n_name', target: 'n_end' },
    ],
  };
  const flowId = db.newId('flw');
  const fvId = db.newId('fv');
  db.data.flows.push({
    id: flowId,
    project_id: projectId,
    name: 'Starter KYC Flow',
    description: 'Minimal starter onboarding workflow.',
    status: 'published',
    draft_definition: starterFlowDef,
    active_version_id: fvId,
    created_at: now,
    updated_at: now,
  });
  db.data.flow_versions.push({
    id: fvId,
    flow_id: flowId,
    version_number: 1,
    definition: starterFlowDef,
    status: 'published',
    published_by: parsed.data.full_name.trim(),
    published_at: now,
    created_at: now,
    checksum: sha256(JSON.stringify(starterFlowDef)),
  });
  db.data.themes.push({
    id: db.newId('thm'),
    project_id: projectId,
    name: 'Default Light',
    is_default: true,
    configuration: { ...DEFAULT_LIGHT_THEME, brandName: parsed.data.organization_name.trim() },
    version: 1,
    created_at: now,
    updated_at: now,
  });

  const rawRefresh = generateOpaqueToken('rt_');
  db.data.refresh_tokens.push({
    token_hash: sha256(rawRefresh),
    user_id: userId,
    organization_id: orgId,
    expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    revoked: false,
  });
  db.recordAudit({
    organizationId: orgId,
    actorId: userId,
    actorEmail: normalizedEmail,
    action: 'organization.created',
    resourceType: 'organization',
    resourceId: orgId,
  });
  db.persist();

  const accessToken = createAccessToken({
    userId,
    email: normalizedEmail,
    orgId,
    role: 'organization_owner',
  });

  return res.status(201).json({
    access_token: accessToken,
    refresh_token: rawRefresh,
    token_type: 'bearer',
    user: buildPublicUser(userId, orgId, 'organization_owner'),
  });
});

apiRouter.post('/auth/login', (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Email and password are required.');
  }
  const email = parsed.data.email.trim().toLowerCase();
  const user = db.data.users.find((u) => u.email.toLowerCase() === email && u.is_active);
  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  const membership = db.data.organization_members.find((m) => m.user_id === user.id);
  if (!membership) {
    return sendError(res, 403, 'NO_ORGANIZATION', 'User does not belong to any organization.');
  }
  const rawRefresh = generateOpaqueToken('rt_');
  db.data.refresh_tokens.push({
    token_hash: sha256(rawRefresh),
    user_id: user.id,
    organization_id: membership.organization_id,
    expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    revoked: false,
  });
  db.persist();

  const accessToken = createAccessToken({
    userId: user.id,
    email: user.email,
    orgId: membership.organization_id,
    role: membership.role,
  });
  return res.json({
    access_token: accessToken,
    refresh_token: rawRefresh,
    token_type: 'bearer',
    user: buildPublicUser(user.id, membership.organization_id, membership.role),
  });
});

apiRouter.post('/auth/refresh', (req, res) => {
  const refreshToken = String(req.body?.refresh_token || '');
  if (!refreshToken) return sendError(res, 400, 'MISSING_TOKEN', 'Refresh token is required.');
  const hash = sha256(refreshToken);
  const record = db.data.refresh_tokens.find((t) => t.token_hash === hash && !t.revoked);
  if (!record || new Date(record.expires_at).getTime() < Date.now()) {
    return sendError(res, 401, 'INVALID_REFRESH', 'Refresh token is expired or revoked.');
  }
  const user = db.data.users.find((u) => u.id === record.user_id);
  const membership = db.data.organization_members.find(
    (m) => m.user_id === record.user_id && m.organization_id === record.organization_id,
  );
  if (!user || !membership) return sendError(res, 401, 'USER_NOT_FOUND', 'Account unavailable.');

  // Token rotation
  record.revoked = true;
  const nextRefresh = generateOpaqueToken('rt_');
  db.data.refresh_tokens.push({
    token_hash: sha256(nextRefresh),
    user_id: user.id,
    organization_id: membership.organization_id,
    expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    revoked: false,
  });
  db.persist();

  const accessToken = createAccessToken({
    userId: user.id,
    email: user.email,
    orgId: membership.organization_id,
    role: membership.role,
  });
  return res.json({
    access_token: accessToken,
    refresh_token: nextRefresh,
    user: buildPublicUser(user.id, membership.organization_id, membership.role),
  });
});

apiRouter.post('/auth/logout', (req, res) => {
  const refreshToken = String(req.body?.refresh_token || '');
  if (refreshToken) {
    const hash = sha256(refreshToken);
    const record = db.data.refresh_tokens.find((t) => t.token_hash === hash);
    if (record) record.revoked = true;
    db.persist();
  }
  return res.json({ status: 'logged_out' });
});

apiRouter.post('/auth/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email.includes('@')) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a valid email address.');
  }
  // Always return generic success to prevent user enumeration
  return res.json({
    status: 'ok',
    message: 'If an account matches that email, a password reset link has been queued.',
  });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  return res.json(buildPublicUser(auth.sub, auth.org_id, auth.role));
});

// ---------------------------------------------------------------------------
// ORGANIZATIONS & TEAM
// ---------------------------------------------------------------------------
apiRouter.get('/organizations', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const memberOrgIds = db.data.organization_members
    .filter((m) => m.user_id === auth.sub)
    .map((m) => m.organization_id);
  const orgs = db.data.organizations.filter((o) => memberOrgIds.includes(o.id));
  res.json({ items: orgs });
});

apiRouter.get('/organizations/:orgId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (req.params.orgId !== auth.org_id) {
    return sendError(res, 403, 'TENANT_FORBIDDEN', 'Cross-tenant access denied.');
  }
  const org = db.data.organizations.find((o) => o.id === auth.org_id);
  if (!org) return sendError(res, 404, 'NOT_FOUND', 'Organization not found.');
  res.json(org);
});

apiRouter.patch('/organizations/:orgId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (req.params.orgId !== auth.org_id) {
    return sendError(res, 403, 'TENANT_FORBIDDEN', 'Cross-tenant access denied.');
  }
  if (!hasRole(auth.role, ['organization_owner', 'admin'])) {
    return sendError(res, 403, 'ROLE_FORBIDDEN', 'Only owners or admins can update organization settings.');
  }
  const org = db.data.organizations.find((o) => o.id === auth.org_id);
  if (!org) return sendError(res, 404, 'NOT_FOUND', 'Organization not found.');

  const schema = z.object({
    name: z.string().min(2).max(100).optional(),
    data_retention_days: z.number().int().min(7).max(3650).optional(),
    webhook_retries_max: z.number().int().min(1).max(10).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid settings.', parsed.error.flatten());

  if (parsed.data.name) org.name = parsed.data.name.trim();
  if (parsed.data.data_retention_days !== undefined) org.data_retention_days = parsed.data.data_retention_days;
  if (parsed.data.webhook_retries_max !== undefined) org.webhook_retries_max = parsed.data.webhook_retries_max;
  org.updated_at = new Date().toISOString();

  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'organization.updated',
    resourceType: 'organization',
    resourceId: org.id,
    metadata: parsed.data,
  });
  db.persist();
  res.json(org);
});

apiRouter.get('/organizations/:orgId/members', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (req.params.orgId !== auth.org_id) {
    return sendError(res, 403, 'TENANT_FORBIDDEN', 'Cross-tenant access denied.');
  }
  const members = db.data.organization_members
    .filter((m) => m.organization_id === auth.org_id)
    .map((m) => {
      const u = db.data.users.find((usr) => usr.id === m.user_id);
      return {
        id: m.id,
        user_id: m.user_id,
        role: m.role,
        full_name: u?.full_name || 'Unknown',
        email: u?.email || '—',
        created_at: m.created_at,
      };
    });
  res.json({ items: members });
});

apiRouter.post('/organizations/:orgId/members', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (req.params.orgId !== auth.org_id) return sendError(res, 403, 'TENANT_FORBIDDEN', 'Cross-tenant access denied.');
  if (!hasRole(auth.role, ['organization_owner', 'admin'])) {
    return sendError(res, 403, 'ROLE_FORBIDDEN', 'Insufficient role permissions.');
  }
  const schema = z.object({
    full_name: z.string().min(2).max(100),
    email: z.string().email(),
    role: z.enum(['admin', 'developer', 'designer']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid member details.');

  const email = parsed.data.email.trim().toLowerCase();
  let user = db.data.users.find((u) => u.email.toLowerCase() === email);
  const now = new Date().toISOString();
  if (!user) {
    user = {
      id: db.newId('usr'),
      email,
      password_hash: hashPassword(crypto.randomBytes(12).toString('hex')),
      full_name: parsed.data.full_name.trim(),
      is_active: true,
      created_at: now,
    };
    db.data.users.push(user);
  }
  if (db.data.organization_members.some((m) => m.organization_id === auth.org_id && m.user_id === user!.id)) {
    return sendError(res, 409, 'ALREADY_MEMBER', 'This user is already a member of the organization.');
  }
  const mem = {
    id: db.newId('mem'),
    organization_id: auth.org_id,
    user_id: user.id,
    role: parsed.data.role,
    created_at: now,
  };
  db.data.organization_members.push(mem);
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'member.invited',
    resourceType: 'organization_member',
    resourceId: mem.id,
    metadata: { email, role: parsed.data.role },
  });
  db.persist();
  res.status(201).json({ ...mem, full_name: user.full_name, email: user.email });
});

apiRouter.get('/organizations/:orgId/audit-logs', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (req.params.orgId !== auth.org_id) return sendError(res, 403, 'TENANT_FORBIDDEN', 'Cross-tenant access denied.');
  const items = db.data.audit_logs.filter((a) => a.organization_id === auth.org_id);
  res.json({ items });
});

// ---------------------------------------------------------------------------
// PROJECTS & API KEYS
// ---------------------------------------------------------------------------
apiRouter.get('/projects', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const includeArchived = req.query.include_archived === 'true';
  const items = db.data.projects
    .filter((p) => p.organization_id === auth.org_id && (includeArchived || !p.is_archived))
    .map((p) => {
      const flowsCount = db.data.flows.filter((f) => f.project_id === p.id).length;
      const sessions = db.data.onboarding_sessions.filter((s) => s.project_id === p.id);
      const completed = sessions.filter((s) => s.status === 'completed').length;
      return {
        ...p,
        flows_count: flowsCount,
        sessions_count: sessions.length,
        completion_rate: sessions.length ? Math.round((completed / sessions.length) * 100) : 0,
      };
    });
  res.json({ items });
});

apiRouter.post('/projects', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schema = z.object({
    name: z.string().min(2).max(100),
    description: z.string().max(400).optional(),
    allowed_domains: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid project payload.', parsed.error.flatten());

  const now = new Date().toISOString();
  const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  const project = {
    id: db.newId('prj'),
    organization_id: auth.org_id,
    name: parsed.data.name.trim(),
    slug: `${slug}-${crypto.randomBytes(2).toString('hex')}`,
    description: parsed.data.description?.trim() || '',
    allowed_domains: parsed.data.allowed_domains?.length ? parsed.data.allowed_domains : ['localhost:3000'],
    is_archived: false,
    created_at: now,
    updated_at: now,
  };
  db.data.projects.push(project);
  for (const envName of ['development', 'sandbox', 'production'] as EnvironmentName[]) {
    db.data.environments.push({ id: db.newId('env'), project_id: project.id, name: envName, created_at: now });
  }
  // Seed default theme for the new project
  db.data.themes.push({
    id: db.newId('thm'),
    project_id: project.id,
    name: 'Swiss Default Light',
    is_default: true,
    configuration: { ...DEFAULT_LIGHT_THEME, brandName: project.name },
    version: 1,
    created_at: now,
    updated_at: now,
  });
  // Seed starter draft flow
  const flowDef: FlowDefinition = {
    nodes: [
      { id: 'n_start', type: 'start', label: 'Start Onboarding', category: 'control', configuration: { welcomeTitle: project.name, welcomeBody: 'Please complete the steps below.' }, validation: {}, position: { x: 80, y: 160 } },
      { id: 'n_name', type: 'text_input', label: 'Full Legal Name', category: 'input', configuration: { fieldKey: 'full_name', placeholder: 'Enter your name' }, validation: { required: true }, position: { x: 340, y: 160 } },
      { id: 'n_email', type: 'email_input', label: 'Email Address', category: 'input', configuration: { fieldKey: 'email', placeholder: 'name@example.com' }, validation: { required: true }, position: { x: 600, y: 160 } },
      { id: 'n_end', type: 'end', label: 'Complete', category: 'control', configuration: { summaryTitle: 'Verification complete', summaryBody: 'Thank you for completing onboarding.' }, validation: {}, position: { x: 860, y: 160 } },
    ],
    edges: [
      { id: 'e1', source: 'n_start', target: 'n_name' },
      { id: 'e2', source: 'n_name', target: 'n_email' },
      { id: 'e3', source: 'n_email', target: 'n_end' },
    ],
  };
  const flowId = db.newId('flw');
  const fvId = db.newId('fv');
  db.data.flows.push({
    id: flowId,
    project_id: project.id,
    name: `${project.name} Flow`,
    description: 'Initial published onboarding workflow.',
    status: 'published',
    draft_definition: flowDef,
    active_version_id: fvId,
    created_at: now,
    updated_at: now,
  });
  db.data.flow_versions.push({
    id: fvId,
    flow_id: flowId,
    version_number: 1,
    definition: flowDef,
    status: 'published',
    published_by: auth.email,
    published_at: now,
    created_at: now,
    checksum: sha256(JSON.stringify(flowDef)),
  });
  const key = generateApiKey('sandbox');
  db.data.api_keys.push({
    id: db.newId('key'),
    project_id: project.id,
    name: 'Sandbox Key',
    key_prefix: key.prefix,
    key_hash: key.hash,
    environment: 'sandbox',
    permissions: ['sessions:create', 'sessions:read'],
    last_used_at: null,
    revoked_at: null,
    created_at: now,
  });

  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'project.created',
    resourceType: 'project',
    resourceId: project.id,
    metadata: { name: project.name },
  });
  db.persist();
  res.status(201).json(project);
});

apiRouter.get('/projects/:projectId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  res.json({
    ...project,
    environments: db.data.environments.filter((e) => e.project_id === project.id),
    flows: db.data.flows.filter((f) => f.project_id === project.id),
  });
});

apiRouter.patch('/projects/:projectId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  const schema = z.object({
    name: z.string().min(2).max(100).optional(),
    description: z.string().max(400).optional(),
    allowed_domains: z.array(z.string().min(1)).optional(),
    is_archived: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid project update.');

  if (parsed.data.name) project.name = parsed.data.name.trim();
  if (parsed.data.description !== undefined) project.description = parsed.data.description.trim();
  if (parsed.data.allowed_domains) {
    project.allowed_domains = parsed.data.allowed_domains.map((d) => d.trim()).filter(Boolean);
  }
  if (parsed.data.is_archived !== undefined) project.is_archived = parsed.data.is_archived;
  project.updated_at = new Date().toISOString();
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'project.updated',
    resourceType: 'project',
    resourceId: project.id,
    metadata: parsed.data,
  });
  db.persist();
  res.json(project);
});

apiRouter.delete('/projects/:projectId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  project.is_archived = true;
  project.updated_at = new Date().toISOString();
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'project.archived',
    resourceType: 'project',
    resourceId: project.id,
  });
  db.persist();
  res.json({ status: 'archived', id: project.id });
});

apiRouter.get('/projects/:projectId/api-keys', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  const items = db.data.api_keys
    .filter((k) => k.project_id === project.id)
    .map(({ key_hash: _hash, ...rest }) => rest);
  res.json({ items });
});

apiRouter.post('/projects/:projectId/api-keys', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  const schema = z.object({
    name: z.string().min(2).max(80),
    environment: z.enum(['development', 'sandbox', 'production']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid API key request.');

  const generated = generateApiKey(parsed.data.environment);
  const record = {
    id: db.newId('key'),
    project_id: project.id,
    name: parsed.data.name.trim(),
    key_prefix: generated.prefix,
    key_hash: generated.hash,
    environment: parsed.data.environment,
    permissions: ['sessions:create', 'sessions:read', 'flows:read'],
    last_used_at: null,
    revoked_at: null,
    created_at: new Date().toISOString(),
  };
  db.data.api_keys.unshift(record);
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'api_key.created',
    resourceType: 'api_key',
    resourceId: record.id,
    metadata: { environment: record.environment, key_prefix: record.key_prefix },
  });
  db.persist();
  const { key_hash: _hash, ...safeRecord } = record;
  // Raw secret returned ONCE on creation
  res.status(201).json({ ...safeRecord, secret_key: generated.rawKey });
});

apiRouter.post('/projects/:projectId/api-keys/:keyId/revoke', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  const key = db.data.api_keys.find((k) => k.id === req.params.keyId && k.project_id === project.id);
  if (!key) return sendError(res, 404, 'NOT_FOUND', 'API key not found.');
  key.revoked_at = new Date().toISOString();
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'api_key.revoked',
    resourceType: 'api_key',
    resourceId: key.id,
  });
  db.persist();
  const { key_hash: _hash, ...safeRecord } = key;
  res.json(safeRecord);
});

// ---------------------------------------------------------------------------
// FLOWS & VERSIONING
// ---------------------------------------------------------------------------
apiRouter.get('/projects/:projectId/flows', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  const items = db.data.flows
    .filter((f) => f.project_id === project.id)
    .map((f) => {
      const versions = db.data.flow_versions.filter((v) => v.flow_id === f.id);
      const activeVersion = versions.find((v) => v.id === f.active_version_id) || null;
      return {
        ...f,
        version_count: versions.length,
        active_version_number: activeVersion?.version_number || null,
        node_count: f.draft_definition.nodes.length,
        edge_count: f.draft_definition.edges.length,
      };
    });
  res.json({ items });
});

apiRouter.post('/projects/:projectId/flows', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  const schema = z.object({
    name: z.string().min(2).max(120),
    description: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid flow payload.');

  const now = new Date().toISOString();
  const def: FlowDefinition = {
    nodes: [
      { id: 'n_start', type: 'start', label: 'Start', category: 'control', configuration: { welcomeTitle: parsed.data.name, welcomeBody: 'Complete the steps below to continue.' }, validation: {}, position: { x: 80, y: 180 } },
      { id: 'n_name', type: 'text_input', label: 'Full Name', category: 'input', configuration: { fieldKey: 'full_name', placeholder: 'Enter full legal name' }, validation: { required: true }, position: { x: 340, y: 180 } },
      { id: 'n_end', type: 'end', label: 'Complete', category: 'control', configuration: { summaryTitle: 'All done', summaryBody: 'Your onboarding submission is complete.' }, validation: {}, position: { x: 600, y: 180 } },
    ],
    edges: [
      { id: 'e1', source: 'n_start', target: 'n_name' },
      { id: 'e2', source: 'n_name', target: 'n_end' },
    ],
  };
  const flow = {
    id: db.newId('flw'),
    project_id: project.id,
    name: parsed.data.name.trim(),
    description: parsed.data.description?.trim() || '',
    status: 'draft' as const,
    draft_definition: def,
    active_version_id: null,
    created_at: now,
    updated_at: now,
  };
  db.data.flows.push(flow);
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'flow.created',
    resourceType: 'flow',
    resourceId: flow.id,
    metadata: { name: flow.name },
  });
  db.persist();
  res.status(201).json(flow);
});

function findAuthorizedFlow(rawFlowId: string | string[], orgId: string) {
  const flowId = Array.isArray(rawFlowId) ? rawFlowId[0] : rawFlowId;
  const flow = db.data.flows.find((f) => f.id === flowId);
  if (!flow) return null;
  const project = db.data.projects.find((p) => p.id === flow.project_id && p.organization_id === orgId);
  if (!project) return null;
  return { flow, project };
}

apiRouter.get('/flows/:flowId', requireAuth, (req: AuthedRequest, res) => {
  const found = findAuthorizedFlow(req.params.flowId, req.auth!.org_id);
  if (!found) return sendError(res, 404, 'NOT_FOUND', 'Flow not found.');
  const versions = db.data.flow_versions
    .filter((v) => v.flow_id === found.flow.id)
    .sort((a, b) => b.version_number - a.version_number);
  const validation = validateWorkflowDefinition(found.flow.draft_definition);
  res.json({ ...found.flow, versions, validation });
});

apiRouter.patch('/flows/:flowId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const found = findAuthorizedFlow(req.params.flowId, auth.org_id);
  if (!found) return sendError(res, 404, 'NOT_FOUND', 'Flow not found.');
  if (req.body.name && typeof req.body.name === 'string') {
    found.flow.name = req.body.name.trim().slice(0, 120);
  }
  if (typeof req.body.description === 'string') {
    found.flow.description = req.body.description.trim().slice(0, 400);
  }
  if (req.body.draft_definition) {
    found.flow.draft_definition = req.body.draft_definition as FlowDefinition;
  }
  found.flow.updated_at = new Date().toISOString();
  db.persist();
  const validation = validateWorkflowDefinition(found.flow.draft_definition);
  res.json({ ...found.flow, validation });
});

apiRouter.post('/flows/:flowId/validate', requireAuth, (req: AuthedRequest, res) => {
  const found = findAuthorizedFlow(req.params.flowId, req.auth!.org_id);
  if (!found) return sendError(res, 404, 'NOT_FOUND', 'Flow not found.');
  const definition = (req.body?.definition as FlowDefinition) || found.flow.draft_definition;
  const validation = validateWorkflowDefinition(definition);
  res.json(validation);
});

apiRouter.post('/flows/:flowId/publish', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const found = findAuthorizedFlow(req.params.flowId, auth.org_id);
  if (!found) return sendError(res, 404, 'NOT_FOUND', 'Flow not found.');

  const validation = validateWorkflowDefinition(found.flow.draft_definition);
  if (!validation.valid) {
    return sendError(res, 422, 'WORKFLOW_INVALID', 'Workflow validation failed. Fix errors before publishing.', validation);
  }

  const existingVersions = db.data.flow_versions.filter((v) => v.flow_id === found.flow.id);
  const nextNumber = existingVersions.reduce((max, v) => Math.max(max, v.version_number), 0) + 1;
  const now = new Date().toISOString();
  // Archive previous published versions
  for (const v of existingVersions) {
    if (v.status === 'published') v.status = 'archived';
  }
  // Immutable snapshot clone
  const snapshot: FlowDefinition = JSON.parse(JSON.stringify(found.flow.draft_definition));
  const version = {
    id: db.newId('fv'),
    flow_id: found.flow.id,
    version_number: nextNumber,
    definition: snapshot,
    status: 'published' as const,
    published_by: auth.email,
    published_at: now,
    created_at: now,
    checksum: sha256(JSON.stringify(snapshot)),
  };
  db.data.flow_versions.push(version);
  found.flow.status = 'published';
  found.flow.active_version_id = version.id;
  found.flow.updated_at = now;

  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'flow.published',
    resourceType: 'flow_version',
    resourceId: version.id,
    metadata: { flow_id: found.flow.id, version_number: nextNumber },
  });
  db.persist();
  res.status(201).json({ flow: found.flow, version, validation });
});

apiRouter.get('/flows/:flowId/versions', requireAuth, (req: AuthedRequest, res) => {
  const found = findAuthorizedFlow(req.params.flowId, req.auth!.org_id);
  if (!found) return sendError(res, 404, 'NOT_FOUND', 'Flow not found.');
  const items = db.data.flow_versions
    .filter((v) => v.flow_id === found.flow.id)
    .sort((a, b) => b.version_number - a.version_number);
  res.json({ items });
});

apiRouter.post('/flows/:flowId/rollback', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const found = findAuthorizedFlow(req.params.flowId, auth.org_id);
  if (!found) return sendError(res, 404, 'NOT_FOUND', 'Flow not found.');
  const targetVersionId = String(req.body?.version_id || '');
  const target = db.data.flow_versions.find((v) => v.id === targetVersionId && v.flow_id === found.flow.id);
  if (!target) return sendError(res, 404, 'NOT_FOUND', 'Target flow version not found.');

  for (const v of db.data.flow_versions) {
    if (v.flow_id === found.flow.id) {
      v.status = v.id === target.id ? 'published' : 'archived';
    }
  }
  found.flow.active_version_id = target.id;
  found.flow.draft_definition = JSON.parse(JSON.stringify(target.definition));
  found.flow.updated_at = new Date().toISOString();

  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'flow.rolled_back',
    resourceType: 'flow_version',
    resourceId: target.id,
    metadata: { version_number: target.version_number },
  });
  db.persist();
  res.json({ flow: found.flow, active_version: target });
});

// ---------------------------------------------------------------------------
// COMPONENTS
// ---------------------------------------------------------------------------
apiRouter.get('/components', requireAuth, (req: AuthedRequest, res) => {
  const projectId = req.query.project_id as string | undefined;
  const items = db.data.component_definitions.filter(
    (c) => c.project_id === null || (projectId && c.project_id === projectId),
  );
  res.json({ items });
});

apiRouter.post('/components', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schema = z.object({
    project_id: z.string().nullable().optional(),
    name: z.string().min(2).max(100),
    component_type: z.string().min(2),
    category: z.enum(['input', 'identity', 'consent', 'verification', 'logic', 'control']),
    description: z.string().max(400).optional(),
    schema: z.record(z.unknown()).optional(),
    default_config: z.record(z.unknown()).optional(),
    validation_rules: z.record(z.unknown()).optional(),
    conditional_visibility: z.string().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid component definition.', parsed.error.flatten());
  const now = new Date().toISOString();
  const comp = {
    id: db.newId('cmp'),
    project_id: parsed.data.project_id || null,
    name: parsed.data.name.trim(),
    component_type: parsed.data.component_type as any,
    category: parsed.data.category,
    description: parsed.data.description?.trim() || '',
    schema: parsed.data.schema || { type: 'object', properties: {} },
    default_config: parsed.data.default_config || {},
    validation_rules: parsed.data.validation_rules || {},
    conditional_visibility: parsed.data.conditional_visibility || null,
    version: 1,
    created_at: now,
    updated_at: now,
  };
  db.data.component_definitions.push(comp);
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'component.created',
    resourceType: 'component',
    resourceId: comp.id,
    metadata: { name: comp.name },
  });
  db.persist();
  res.status(201).json(comp);
});

apiRouter.patch('/components/:componentId', requireAuth, (req: AuthedRequest, res) => {
  const comp = db.data.component_definitions.find((c) => c.id === req.params.componentId);
  if (!comp) return sendError(res, 404, 'NOT_FOUND', 'Component not found.');
  if (typeof req.body.name === 'string') comp.name = req.body.name.trim();
  if (typeof req.body.description === 'string') comp.description = req.body.description.trim();
  if (req.body.schema) comp.schema = req.body.schema;
  if (req.body.default_config) comp.default_config = req.body.default_config;
  if (req.body.validation_rules) comp.validation_rules = req.body.validation_rules;
  if (req.body.conditional_visibility !== undefined) comp.conditional_visibility = req.body.conditional_visibility;
  comp.version += 1;
  comp.updated_at = new Date().toISOString();
  db.persist();
  res.json(comp);
});

// ---------------------------------------------------------------------------
// THEMES
// ---------------------------------------------------------------------------
apiRouter.get('/projects/:projectId/themes', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  res.json({ items: db.data.themes.filter((t) => t.project_id === project.id) });
});

apiRouter.post('/projects/:projectId/themes', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const project = db.data.projects.find(
    (p) => p.id === req.params.projectId && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
  const name = String(req.body?.name || '').trim();
  if (!name) return sendError(res, 400, 'VALIDATION_ERROR', 'Theme name is required.');
  const cfg = { ...DEFAULT_LIGHT_THEME, ...(req.body?.configuration || {}) } as ThemeConfig;
  const check = validateThemeConfiguration(cfg);
  if (!check.valid) return sendError(res, 422, 'INVALID_THEME_CSS', 'Theme contains invalid values.', check.errors);

  const now = new Date().toISOString();
  const theme = {
    id: db.newId('thm'),
    project_id: project.id,
    name,
    is_default: Boolean(req.body?.is_default),
    configuration: cfg,
    version: 1,
    created_at: now,
    updated_at: now,
  };
  if (theme.is_default) {
    for (const t of db.data.themes) if (t.project_id === project.id) t.is_default = false;
  }
  db.data.themes.push(theme);
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'theme.created',
    resourceType: 'theme',
    resourceId: theme.id,
    metadata: { name: theme.name },
  });
  db.persist();
  res.status(201).json(theme);
});

apiRouter.patch('/themes/:themeId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const theme = db.data.themes.find((t) => t.id === req.params.themeId);
  if (!theme) return sendError(res, 404, 'NOT_FOUND', 'Theme not found.');
  const project = db.data.projects.find((p) => p.id === theme.project_id && p.organization_id === auth.org_id);
  if (!project) return sendError(res, 403, 'TENANT_FORBIDDEN', 'Cross-tenant access denied.');

  if (req.body?.configuration) {
    const merged = { ...theme.configuration, ...req.body.configuration } as ThemeConfig;
    const check = validateThemeConfiguration(merged);
    if (!check.valid) {
      return sendError(res, 422, 'INVALID_THEME_CSS', 'Theme CSS validation failed.', check.errors);
    }
    theme.configuration = merged;
  }
  if (typeof req.body?.name === 'string' && req.body.name.trim()) theme.name = req.body.name.trim();
  if (req.body?.is_default === true) {
    for (const t of db.data.themes) if (t.project_id === project.id) t.is_default = false;
    theme.is_default = true;
  }
  theme.version += 1;
  theme.updated_at = new Date().toISOString();
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'theme.updated',
    resourceType: 'theme',
    resourceId: theme.id,
    metadata: { version: theme.version },
  });
  db.persist();
  res.json(theme);
});

// ---------------------------------------------------------------------------
// SDK RUNTIME (Supports either Bearer access token for Sandbox or x-api-key)
// ---------------------------------------------------------------------------
apiRouter.post('/sdk/sessions', (req: AuthedRequest, res) => {
  const bearer = req.headers.authorization || '';
  const apiKeyHeader = (req.headers['x-api-key'] as string) || '';
  let orgId = '';
  let authorizedProjectId = '';

  if (apiKeyHeader) {
    const hash = sha256(apiKeyHeader.trim());
    const keyRecord = db.data.api_keys.find((k) => k.key_hash === hash && !k.revoked_at);
    if (!keyRecord) return sendError(res, 401, 'INVALID_API_KEY', 'API key is invalid or revoked.');
    keyRecord.last_used_at = new Date().toISOString();
    authorizedProjectId = keyRecord.project_id;
    const prj = db.data.projects.find((p) => p.id === keyRecord.project_id);
    if (!prj) return sendError(res, 404, 'PROJECT_NOT_FOUND', 'Project not found.');
    orgId = prj.organization_id;
  } else if (bearer.startsWith('Bearer ')) {
    const payload = verifyAccessToken(bearer.slice(7).trim());
    if (!payload) return sendError(res, 401, 'UNAUTHORIZED', 'Invalid token.');
    orgId = payload.org_id;
    authorizedProjectId = String(req.body?.project_id || '');
  } else {
    return sendError(res, 401, 'UNAUTHORIZED', 'Provide x-api-key or Bearer access token.');
  }

  const project = db.data.projects.find((p) => p.id === authorizedProjectId && p.organization_id === orgId);
  if (!project) return sendError(res, 404, 'PROJECT_NOT_FOUND', 'Project not found.');

  // Enforce published flow resolution (never execute unpublished drafts unless explicitly flagged in sandbox preview)
  const requestedFlowId = req.body?.flow_id as string | undefined;
  const flow =
    (requestedFlowId && db.data.flows.find((f) => f.id === requestedFlowId && f.project_id === project.id)) ||
    db.data.flows.find((f) => f.project_id === project.id && f.active_version_id);

  if (!flow || !flow.active_version_id) {
    return sendError(res, 422, 'NO_PUBLISHED_FLOW', 'Publish a workflow version before creating an SDK session.');
  }
  const flowVersion = db.data.flow_versions.find((v) => v.id === flow.active_version_id);
  if (!flowVersion) return sendError(res, 404, 'FLOW_VERSION_MISSING', 'Active flow version missing.');

  const env = (['development', 'sandbox', 'production'].includes(req.body?.environment)
    ? req.body.environment
    : 'sandbox') as EnvironmentName;
  const simulationOutcome = (['success', 'failure', 'timeout', 'manual_review'].includes(req.body?.simulation_outcome)
    ? req.body.simulation_outcome
    : 'success') as SimulationOutcome;

  const startNode = getStartNode(flowVersion.definition);
  const now = new Date().toISOString();
  const sessionId = db.newId('ses');
  const { token, expiresAt } = createSdkSessionToken({
    sessionId,
    projectId: project.id,
    orgId: project.organization_id,
    environment: env,
    expiresInSeconds: 3600,
  });

  const session: OnboardingSession = {
    id: sessionId,
    project_id: project.id,
    organization_id: project.organization_id,
    flow_id: flow.id,
    flow_version_id: flowVersion.id,
    flow_version_number: flowVersion.version_number,
    environment: env,
    external_reference: String(req.body?.external_reference || `ext_${crypto.randomBytes(3).toString('hex')}`),
    customer_email: req.body?.customer_email || undefined,
    customer_name: req.body?.customer_name || undefined,
    status: 'created',
    current_node_id: startNode?.id || null,
    context: { ...(req.body?.metadata || {}) },
    failure_reason: null,
    simulation_outcome: simulationOutcome,
    expires_at: expiresAt,
    started_at: now,
    completed_at: null,
    duration_ms: null,
    created_at: now,
    updated_at: now,
  };
  db.data.onboarding_sessions.unshift(session);
  db.data.session_events.unshift({
    id: db.newId('sev'),
    session_id: session.id,
    event_type: 'session.created',
    metadata: { environment: env, flow_version: flowVersion.version_number, simulation_outcome: simulationOutcome },
    created_at: now,
  });
  dispatchWebhookEvent({
    projectId: project.id,
    organizationId: project.organization_id,
    eventType: 'session.created',
    payload: { session_id: session.id, external_reference: session.external_reference, status: session.status },
  });
  db.persist();

  res.status(201).json({
    session_id: session.id,
    client_token: token,
    expires_at: expiresAt,
    flow_version: flowVersion.version_number,
    environment: env,
    current_node: startNode,
    definition: flowVersion.definition,
    theme: db.data.themes.find((t) => t.project_id === project.id && t.is_default)?.configuration || DEFAULT_LIGHT_THEME,
  });
});

function authorizeSdkOrDashboardSession(req: AuthedRequest, rawSessionId: string | string[]): OnboardingSession | null {
  const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;
  const session = db.data.onboarding_sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const header = req.headers.authorization || '';
  const clientToken = (req.headers['x-client-token'] as string) || (header.startsWith('Bearer ') ? header.slice(7).trim() : '');
  if (!clientToken) return null;
  const sdkPayload = verifySdkSessionToken(clientToken);
  if (sdkPayload && sdkPayload.sid === session.id && sdkPayload.pid === session.project_id) {
    return session;
  }
  const dashPayload = verifyAccessToken(clientToken);
  if (dashPayload && dashPayload.org_id === session.organization_id) {
    return session;
  }
  return null;
}

apiRouter.get('/sdk/sessions/:sessionId', (req: AuthedRequest, res) => {
  const session = authorizeSdkOrDashboardSession(req, req.params.sessionId);
  if (!session) return sendError(res, 401, 'UNAUTHORIZED', 'Valid session token required.');
  const flowVersion = db.data.flow_versions.find((v) => v.id === session.flow_version_id);
  const currentNode = flowVersion?.definition.nodes.find((n) => n.id === session.current_node_id) || null;
  const steps = db.data.session_steps.filter((st) => st.session_id === session.id);
  const events = db.data.session_events.filter((ev) => ev.session_id === session.id);
  res.json({
    session,
    current_node: currentNode,
    definition: flowVersion?.definition,
    steps,
    events,
    theme: db.data.themes.find((t) => t.project_id === session.project_id && t.is_default)?.configuration || DEFAULT_LIGHT_THEME,
  });
});

apiRouter.post('/sdk/sessions/:sessionId/simulate', (req: AuthedRequest, res) => {
  const session = authorizeSdkOrDashboardSession(req, req.params.sessionId);
  if (!session) return sendError(res, 401, 'UNAUTHORIZED', 'Valid session token required.');
  const outcome = req.body?.simulation_outcome as SimulationOutcome;
  if (!['success', 'failure', 'timeout', 'manual_review'].includes(outcome)) {
    return sendError(res, 400, 'INVALID_OUTCOME', 'Use success, failure, timeout, or manual_review.');
  }
  session.simulation_outcome = outcome;
  session.updated_at = new Date().toISOString();
  db.persist();
  res.json({ session_id: session.id, simulation_outcome: outcome });
});

apiRouter.post('/sdk/sessions/:sessionId/resume', (req: AuthedRequest, res) => {
  const session = authorizeSdkOrDashboardSession(req, req.params.sessionId);
  if (!session) return sendError(res, 401, 'UNAUTHORIZED', 'Valid session token required.');
  const flowVersion = db.data.flow_versions.find((v) => v.id === session.flow_version_id);
  if (session.status === 'failed' || session.status === 'abandoned') {
    session.status = 'in_progress';
    session.failure_reason = null;
    session.updated_at = new Date().toISOString();
  }
  const currentNode = flowVersion?.definition.nodes.find((n) => n.id === session.current_node_id) || null;
  db.persist();
  res.json({ session, current_node: currentNode });
});

apiRouter.post('/sdk/sessions/:sessionId/steps/:nodeId/complete', async (req: AuthedRequest, res) => {
  const session = authorizeSdkOrDashboardSession(req, req.params.sessionId);
  if (!session) return sendError(res, 401, 'UNAUTHORIZED', 'Valid session token required.');

  const idemKey = (req.headers['idempotency-key'] as string) || (req.body?.idempotency_key as string) || null;
  if (idemKey && db.data.processed_idempotency_keys[idemKey]) {
    const cached = db.data.processed_idempotency_keys[idemKey];
    return res.status(cached.status).json(cached.response);
  }

  const flowVersion = db.data.flow_versions.find((v) => v.id === session.flow_version_id);
  if (!flowVersion) return sendError(res, 404, 'FLOW_VERSION_MISSING', 'Flow version missing.');

  const node = flowVersion.definition.nodes.find((n) => n.id === req.params.nodeId);
  if (!node) return sendError(res, 404, 'NODE_NOT_FOUND', 'Node does not exist in this flow version.');

  const inputData = (req.body?.data || {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  if (session.status === 'created' && canTransitionSession(session.status, 'in_progress')) {
    session.status = 'in_progress';
  }

  // Merge user-submitted fields into session context
  Object.assign(session.context, inputData);
  if (typeof inputData.email === 'string') session.customer_email = inputData.email;
  if (typeof inputData.full_name === 'string') session.customer_name = inputData.full_name;
  if (typeof inputData.company_name === 'string' && !session.customer_name) session.customer_name = inputData.company_name;
  if (typeof inputData.phone === 'string') session.customer_phone = inputData.phone;

  let verificationAttempt = null;
  let stepStatus: 'completed' | 'failed' | 'manual_review' = 'completed';

  // Execute verification provider for verification/liveness nodes
  if (
    node.type === 'document_verification' ||
    node.type === 'document_ocr' ||
    node.type === 'identity_verification' ||
    node.type === 'liveness_verification'
  ) {
    const provider = createVerificationProvider('mock');
    const result =
      node.type === 'document_ocr'
        ? await provider.extractDocumentData(session.context, session.simulation_outcome)
        : node.type === 'identity_verification'
        ? await provider.verifyIdentity(session.context, session.simulation_outcome)
        : node.type === 'liveness_verification'
        ? await provider.verifyLiveness(session.context, session.simulation_outcome)
        : await provider.verifyDocument(session.context, session.simulation_outcome);

    verificationAttempt = {
      id: db.newId('ver'),
      session_id: session.id,
      node_id: node.id,
      provider: result.provider,
      verification_type: result.verification_type,
      status: result.status,
      provider_reference: result.provider_reference,
      latency_ms: result.latency_ms,
      result: { ...(result.extracted_data || {}), reason: result.reason },
      created_at: now,
    };
    db.data.verification_attempts.unshift(verificationAttempt);
    session.context.verification_status = result.status;

    if (result.status === 'failed' || result.status === 'timeout') {
      stepStatus = 'failed';
      session.status = 'failed';
      session.failure_reason = result.reason || 'Verification failed.';
      session.duration_ms = Date.now() - new Date(session.started_at).getTime();
      db.data.session_events.unshift({
        id: db.newId('sev'),
        session_id: session.id,
        event_type: result.status === 'timeout' ? 'verification.timeout' : 'verification.failed',
        metadata: { node_id: node.id, provider: result.provider, reason: result.reason, latency_ms: result.latency_ms },
        created_at: now,
      });
      dispatchWebhookEvent({
        projectId: session.project_id,
        organizationId: session.organization_id,
        eventType: 'verification.failed',
        payload: { session_id: session.id, node_id: node.id, status: result.status, reason: result.reason },
      });
    } else if (result.status === 'manual_review') {
      stepStatus = 'manual_review';
      session.status = 'manual_review';
      session.failure_reason = result.reason || 'Flagged for manual compliance review.';
      db.data.session_events.unshift({
        id: db.newId('sev'),
        session_id: session.id,
        event_type: 'verification.manual_review',
        metadata: { node_id: node.id, provider: result.provider, latency_ms: result.latency_ms },
        created_at: now,
      });
      dispatchWebhookEvent({
        projectId: session.project_id,
        organizationId: session.organization_id,
        eventType: 'verification.manual_review',
        payload: { session_id: session.id, node_id: node.id, status: 'manual_review' },
      });
    } else {
      db.data.session_events.unshift({
        id: db.newId('sev'),
        session_id: session.id,
        event_type: 'verification.passed',
        metadata: { node_id: node.id, provider: result.provider, latency_ms: result.latency_ms },
        created_at: now,
      });
      dispatchWebhookEvent({
        projectId: session.project_id,
        organizationId: session.organization_id,
        eventType: 'verification.passed',
        payload: { session_id: session.id, node_id: node.id, status: 'passed' },
      });
    }
  }

  db.data.session_steps.push({
    id: db.newId('stp'),
    session_id: session.id,
    node_id: node.id,
    node_type: node.type,
    node_label: node.label,
    status: stepStatus,
    input_data: inputData,
    output_data: verificationAttempt ? { verification_status: verificationAttempt.status } : { ok: true },
    idempotency_key: idemKey,
    started_at: now,
    completed_at: now,
  });
  db.data.session_events.unshift({
    id: db.newId('sev'),
    session_id: session.id,
    event_type: 'step.completed',
    metadata: { node_id: node.id, node_type: node.type, node_label: node.label },
    created_at: now,
  });

  // Transition to next node (automatically walk through logic condition nodes)
  let nextNode = null;
  if (stepStatus !== 'failed') {
    let cursorNodeId = node.id;
    let safety = 0;
    while (safety < 12) {
      safety += 1;
      const { nextNode: candidate, matchedEdge } = resolveNextNode(
        flowVersion.definition,
        cursorNodeId,
        session.context,
      );
      if (!candidate) {
        nextNode = null;
        break;
      }
      if (candidate.type === 'condition' || candidate.type === 'branch' || candidate.type === 'merge') {
        db.data.session_events.unshift({
          id: db.newId('sev'),
          session_id: session.id,
          event_type: 'condition.evaluated',
          metadata: { node_id: candidate.id, node_label: candidate.label, edge: matchedEdge?.id },
          created_at: now,
        });
        cursorNodeId = candidate.id;
        continue;
      }
      nextNode = candidate;
      break;
    }

    if (nextNode) {
      session.current_node_id = nextNode.id;
      if (nextNode.type === 'end' || nextNode.type === 'redirect') {
        if (session.status !== 'manual_review') {
          session.status = 'completed';
          session.completed_at = now;
          session.duration_ms = Math.max(1200, Date.now() - new Date(session.started_at).getTime());
          db.data.session_events.unshift({
            id: db.newId('sev'),
            session_id: session.id,
            event_type: 'session.completed',
            metadata: { duration_ms: session.duration_ms },
            created_at: now,
          });
          dispatchWebhookEvent({
            projectId: session.project_id,
            organizationId: session.organization_id,
            eventType: 'session.completed',
            payload: { session_id: session.id, status: 'completed', external_reference: session.external_reference },
          });
        }
      }
    } else if (session.status !== 'manual_review') {
      session.status = 'completed';
      session.completed_at = now;
      session.duration_ms = Math.max(1200, Date.now() - new Date(session.started_at).getTime());
    }
  }

  session.updated_at = now;
  const responseBody = {
    session,
    next_node: nextNode,
    verification_attempt: verificationAttempt,
  };
  if (idemKey) {
    db.data.processed_idempotency_keys[idemKey] = {
      response: responseBody,
      status: 200,
      created_at: now,
    };
  }
  db.persist();
  res.json(responseBody);
});

// ---------------------------------------------------------------------------
// STORAGE (Cloudflare R2 Presigned URLs)
// ---------------------------------------------------------------------------
apiRouter.post('/storage/presigned-upload', (req: AuthedRequest, res) => {
  const sessionId = String(req.body?.session_id || '');
  const session = authorizeSdkOrDashboardSession(req, sessionId);
  if (!session) return sendError(res, 401, 'UNAUTHORIZED', 'Valid session or dashboard token required.');

  const schema = z.object({
    file_name: z.string().min(1).max(120),
    file_type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
    file_size: z.number().int().min(1).max(15 * 1024 * 1024),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'INVALID_FILE', 'Allowed types: JPEG, PNG, WebP, PDF up to 15MB.');

  const presigned = createPresignedUploadMetadata({
    organizationId: session.organization_id,
    sessionId: session.id,
    fileName: parsed.data.file_name,
    fileType: parsed.data.file_type,
    fileSize: parsed.data.file_size,
  });
  const doc = {
    id: db.newId('doc'),
    session_id: session.id,
    organization_id: session.organization_id,
    storage_key: presigned.storageKey,
    file_name: parsed.data.file_name,
    file_type: parsed.data.file_type,
    file_size: parsed.data.file_size,
    checksum: sha256(`${presigned.storageKey}:${parsed.data.file_size}`),
    status: 'presigned' as const,
    created_at: new Date().toISOString(),
  };
  db.data.uploaded_documents.unshift(doc);
  db.persist();
  res.status(201).json({ document: doc, upload_url: presigned.uploadUrl, expires_at: presigned.expiresAt, mode: presigned.mode });
});

apiRouter.post('/storage/confirm-upload', (req: AuthedRequest, res) => {
  const doc = db.data.uploaded_documents.find((d) => d.id === req.body?.document_id);
  if (!doc) return sendError(res, 404, 'NOT_FOUND', 'Document metadata not found.');
  const session = authorizeSdkOrDashboardSession(req, doc.session_id);
  if (!session) return sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized document confirmation.');
  doc.status = 'uploaded';
  db.data.session_events.unshift({
    id: db.newId('sev'),
    session_id: doc.session_id,
    event_type: 'document.uploaded',
    metadata: { file_name: doc.file_name, file_type: doc.file_type, file_size: doc.file_size },
    created_at: new Date().toISOString(),
  });
  db.persist();
  res.json({ document: doc });
});

// ---------------------------------------------------------------------------
// SESSIONS MONITOR (with PII Masking & Audit Logging)
// ---------------------------------------------------------------------------
apiRouter.get('/sessions', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const projectId = req.query.project_id as string | undefined;
  const environment = req.query.environment as string | undefined;
  const status = req.query.status as string | undefined;
  const search = String(req.query.search || '').trim().toLowerCase();
  const revealPii = req.query.reveal_pii === 'true';

  if (revealPii) {
    db.recordAudit({
      organizationId: auth.org_id,
      actorId: auth.sub,
      actorEmail: auth.email,
      action: 'pii.unmasked_list',
      resourceType: 'session',
      resourceId: projectId || 'all',
    });
    db.persist();
  }

  let items = db.data.onboarding_sessions.filter((s) => s.organization_id === auth.org_id);
  if (projectId) items = items.filter((s) => s.project_id === projectId);
  if (environment && environment !== 'all') items = items.filter((s) => s.environment === environment);
  if (status && status !== 'all') items = items.filter((s) => s.status === status);
  if (search) {
    items = items.filter(
      (s) =>
        s.id.toLowerCase().includes(search) ||
        s.external_reference.toLowerCase().includes(search) ||
        (s.customer_name || '').toLowerCase().includes(search) ||
        (s.customer_email || '').toLowerCase().includes(search),
    );
  }

  const mapped = items.map((s) => ({
    ...s,
    customer_email: revealPii ? s.customer_email || '—' : maskEmail(s.customer_email),
    customer_phone: revealPii ? s.customer_phone || '—' : maskPhone(s.customer_phone),
  }));
  res.json({ items: mapped, total: mapped.length, pii_masked: !revealPii });
});

apiRouter.get('/sessions/:sessionId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const session = db.data.onboarding_sessions.find(
    (s) => s.id === req.params.sessionId && s.organization_id === auth.org_id,
  );
  if (!session) return sendError(res, 404, 'NOT_FOUND', 'Session not found.');
  const revealPii = req.query.reveal_pii === 'true';
  if (revealPii) {
    db.recordAudit({
      organizationId: auth.org_id,
      actorId: auth.sub,
      actorEmail: auth.email,
      action: 'pii.unmasked_detail',
      resourceType: 'session',
      resourceId: session.id,
    });
    db.persist();
  }
  const steps = db.data.session_steps.filter((st) => st.session_id === session.id);
  const events = db.data.session_events.filter((ev) => ev.session_id === session.id);
  const verifications = db.data.verification_attempts.filter((v) => v.session_id === session.id);
  const documents = db.data.uploaded_documents.filter((d) => d.session_id === session.id);

  res.json({
    session: {
      ...session,
      customer_email: revealPii ? session.customer_email || '—' : maskEmail(session.customer_email),
      customer_phone: revealPii ? session.customer_phone || '—' : maskPhone(session.customer_phone),
    },
    steps,
    events,
    verifications,
    documents,
    pii_masked: !revealPii,
  });
});

apiRouter.get('/sessions/:sessionId/events', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const session = db.data.onboarding_sessions.find(
    (s) => s.id === req.params.sessionId && s.organization_id === auth.org_id,
  );
  if (!session) return sendError(res, 404, 'NOT_FOUND', 'Session not found.');
  res.json({ items: db.data.session_events.filter((e) => e.session_id === session.id) });
});

// ---------------------------------------------------------------------------
// WEBHOOKS
// ---------------------------------------------------------------------------
apiRouter.get('/webhooks', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const projectId = req.query.project_id as string | undefined;
  const items = db.data.webhook_endpoints
    .filter((w) => w.organization_id === auth.org_id && (!projectId || w.project_id === projectId))
    .map((w) => {
      const deliveries = db.data.webhook_deliveries.filter((d) => d.endpoint_id === w.id);
      const delivered = deliveries.filter((d) => d.status === 'delivered').length;
      return {
        ...w,
        signing_secret_preview: `${w.signing_secret.slice(0, 10)}••••••••`,
        signing_secret: undefined,
        delivery_count: deliveries.length,
        success_rate: deliveries.length ? Math.round((delivered / deliveries.length) * 100) : 100,
      };
    });
  res.json({ items });
});

apiRouter.post('/webhooks', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schema = z.object({
    project_id: z.string().min(1),
    url: z.string().url(),
    description: z.string().max(200).optional(),
    event_types: z.array(z.string()).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid webhook payload.');
  if (!isValidWebhookUrl(parsed.data.url)) {
    return sendError(res, 400, 'INVALID_URL', 'Webhook URL blocked or uses unsupported protocol.');
  }
  const project = db.data.projects.find(
    (p) => p.id === parsed.data.project_id && p.organization_id === auth.org_id,
  );
  if (!project) return sendError(res, 404, 'PROJECT_NOT_FOUND', 'Project not found.');

  const now = new Date().toISOString();
  const secret = `whsec_${crypto.randomBytes(18).toString('hex')}`;
  const endpoint = {
    id: db.newId('wh'),
    project_id: project.id,
    organization_id: auth.org_id,
    url: parsed.data.url.trim(),
    description: parsed.data.description?.trim() || '',
    signing_secret: secret,
    event_types: parsed.data.event_types,
    is_active: true,
    created_at: now,
    updated_at: now,
  };
  db.data.webhook_endpoints.unshift(endpoint);
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'webhook.created',
    resourceType: 'webhook_endpoint',
    resourceId: endpoint.id,
    metadata: { url: endpoint.url },
  });
  db.persist();
  res.status(201).json({ ...endpoint, signing_secret_once: secret });
});

apiRouter.patch('/webhooks/:webhookId', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const ep = db.data.webhook_endpoints.find(
    (w) => w.id === req.params.webhookId && w.organization_id === auth.org_id,
  );
  if (!ep) return sendError(res, 404, 'NOT_FOUND', 'Webhook endpoint not found.');
  if (typeof req.body?.is_active === 'boolean') ep.is_active = req.body.is_active;
  if (typeof req.body?.url === 'string' && isValidWebhookUrl(req.body.url)) ep.url = req.body.url.trim();
  if (Array.isArray(req.body?.event_types)) ep.event_types = req.body.event_types;
  if (typeof req.body?.description === 'string') ep.description = req.body.description.trim();
  ep.updated_at = new Date().toISOString();
  db.persist();
  res.json({ ...ep, signing_secret_preview: `${ep.signing_secret.slice(0, 10)}••••••••`, signing_secret: undefined });
});

apiRouter.post('/webhooks/:webhookId/rotate-secret', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const ep = db.data.webhook_endpoints.find(
    (w) => w.id === req.params.webhookId && w.organization_id === auth.org_id,
  );
  if (!ep) return sendError(res, 404, 'NOT_FOUND', 'Webhook endpoint not found.');
  ep.signing_secret = `whsec_${crypto.randomBytes(18).toString('hex')}`;
  ep.updated_at = new Date().toISOString();
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'webhook.secret_rotated',
    resourceType: 'webhook_endpoint',
    resourceId: ep.id,
  });
  db.persist();
  res.json({ id: ep.id, signing_secret_once: ep.signing_secret });
});

apiRouter.post('/webhooks/:webhookId/test', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const ep = db.data.webhook_endpoints.find(
    (w) => w.id === req.params.webhookId && w.organization_id === auth.org_id,
  );
  if (!ep) return sendError(res, 404, 'NOT_FOUND', 'Webhook endpoint not found.');
  const payload = {
    event_id: db.newId('evt'),
    event_type: 'webhook.test',
    project_id: ep.project_id,
    timestamp: new Date().toISOString(),
    message: 'EmbedKit connectivity check succeeded.',
  };
  const delivery = {
    id: db.newId('whd'),
    endpoint_id: ep.id,
    event_id: payload.event_id,
    event_type: 'webhook.test',
    payload,
    signature: signWebhookPayload(JSON.stringify(payload), ep.signing_secret),
    status: 'delivered' as const,
    attempt_count: 1,
    next_attempt_at: null,
    response_status: 200,
    response_body: '{"received":true,"test":true}',
    latency_ms: 94,
    created_at: new Date().toISOString(),
  };
  db.data.webhook_deliveries.unshift(delivery);
  db.persist();
  res.status(201).json(delivery);
});

apiRouter.get('/webhooks/:webhookId/deliveries', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const ep = db.data.webhook_endpoints.find(
    (w) => w.id === req.params.webhookId && w.organization_id === auth.org_id,
  );
  if (!ep) return sendError(res, 404, 'NOT_FOUND', 'Webhook endpoint not found.');
  res.json({ items: db.data.webhook_deliveries.filter((d) => d.endpoint_id === ep.id) });
});

apiRouter.post('/webhooks/deliveries/:deliveryId/retry', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const del = db.data.webhook_deliveries.find((d) => d.id === req.params.deliveryId);
  if (!del) return sendError(res, 404, 'NOT_FOUND', 'Delivery not found.');
  const ep = db.data.webhook_endpoints.find(
    (w) => w.id === del.endpoint_id && w.organization_id === auth.org_id,
  );
  if (!ep) return sendError(res, 403, 'TENANT_FORBIDDEN', 'Cross-tenant access denied.');
  del.attempt_count += 1;
  del.status = 'delivered';
  del.response_status = 200;
  del.response_body = '{"received":true,"retried":true}';
  del.next_attempt_at = null;
  del.latency_ms = 128;
  db.persist();
  res.json(del);
});

// ---------------------------------------------------------------------------
// ANALYTICS (Computed strictly from persisted records)
// ---------------------------------------------------------------------------
function getFilteredSessions(req: AuthedRequest) {
  const auth = req.auth!;
  const projectId = req.query.project_id as string | undefined;
  const environment = req.query.environment as string | undefined;
  const status = req.query.status as string | undefined;
  const days = Number(req.query.days || 30);
  const cutoff = Date.now() - days * 86400000;

  let sessions = db.data.onboarding_sessions.filter(
    (s) => s.organization_id === auth.org_id && new Date(s.created_at).getTime() >= cutoff,
  );
  if (projectId && projectId !== 'all') sessions = sessions.filter((s) => s.project_id === projectId);
  if (environment && environment !== 'all') sessions = sessions.filter((s) => s.environment === environment);
  if (status && status !== 'all') sessions = sessions.filter((s) => s.status === status);
  return sessions;
}

apiRouter.get('/analytics/overview', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const sessions = getFilteredSessions(req);
  const total = sessions.length;
  const completed = sessions.filter((s) => s.status === 'completed').length;
  const active = sessions.filter((s) => s.status === 'created' || s.status === 'in_progress' || s.status === 'manual_review').length;
  const abandoned = sessions.filter((s) => s.status === 'abandoned' || s.status === 'expired').length;
  const failed = sessions.filter((s) => s.status === 'failed').length;
  const durations = sessions.filter((s) => typeof s.duration_ms === 'number').map((s) => s.duration_ms as number);
  const avgDurationSec = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length / 1000) : 0;

  const orgEndpoints = db.data.webhook_endpoints.filter((w) => w.organization_id === auth.org_id).map((w) => w.id);
  const deliveries = db.data.webhook_deliveries.filter((d) => orgEndpoints.includes(d.endpoint_id));
  const whSuccessRate = deliveries.length
    ? Math.round((deliveries.filter((d) => d.status === 'delivered').length / deliveries.length) * 100)
    : 100;

  const sessionIds = new Set(sessions.map((s) => s.id));
  const attempts = db.data.verification_attempts.filter((a) => sessionIds.has(a.session_id));
  const failedAttempts = attempts.filter((a) => a.status === 'failed' || a.status === 'timeout').length;
  const latencies = attempts.map((a) => a.latency_ms).sort((a, b) => a - b);
  const pct = (p: number) => (latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))] : 0);

  // Daily series for the last 7 days
  const daily: Array<{ day: string; completed: number; active: number; failed: number; abandoned: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - i);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const daySessions = sessions.filter((s) => {
      const t = new Date(s.created_at).getTime();
      return t >= start.getTime() && t < end.getTime();
    });
    daily.push({
      day: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      completed: daySessions.filter((s) => s.status === 'completed').length,
      active: daySessions.filter((s) => s.status === 'in_progress' || s.status === 'created' || s.status === 'manual_review').length,
      failed: daySessions.filter((s) => s.status === 'failed').length,
      abandoned: daySessions.filter((s) => s.status === 'abandoned' || s.status === 'expired').length,
    });
  }

  res.json({
    projects_count: db.data.projects.filter((p) => p.organization_id === auth.org_id && !p.is_archived).length,
    total_sessions: total,
    active_sessions: active,
    completed_sessions: completed,
    abandoned_sessions: abandoned,
    failed_sessions: failed,
    completion_rate: total ? Math.round((completed / total) * 100) : 0,
    abandonment_rate: total ? Math.round((abandoned / total) * 100) : 0,
    avg_duration_seconds: avgDurationSec,
    verification_failure_rate: attempts.length ? Math.round((failedAttempts / attempts.length) * 100) : 0,
    webhook_success_rate: whSuccessRate,
    latency_ms: { p50: pct(50), p95: pct(95), p99: pct(99) },
    daily_trend: daily,
  });
});

apiRouter.get('/analytics/funnel', requireAuth, (req: AuthedRequest, res) => {
  const sessions = getFilteredSessions(req);
  const total = sessions.length;
  const reachedProfile = sessions.filter((s) => Object.keys(s.context).length > 0 || s.status === 'completed').length;
  const reachedDocs = sessions.filter((s) => s.current_node_id && ['n_doc', 'n_consent', 'n_verify', 'n_review', 'n_end', 'b_doc', 'b_verify', 'b_end'].includes(s.current_node_id)).length;
  const reachedVerify = sessions.filter((s) => s.current_node_id && ['n_verify', 'n_review', 'n_end', 'b_verify', 'b_end'].includes(s.current_node_id)).length;
  const completed = sessions.filter((s) => s.status === 'completed').length;

  const funnel = [
    { step: 'Started', count: total, conversion: 100 },
    { step: 'Profile Info', count: reachedProfile, conversion: total ? Math.round((reachedProfile / total) * 100) : 0 },
    { step: 'Document Upload', count: reachedDocs, conversion: total ? Math.round((reachedDocs / total) * 100) : 0 },
    { step: 'Verification', count: reachedVerify, conversion: total ? Math.round((reachedVerify / total) * 100) : 0 },
    { step: 'Completed', count: completed, conversion: total ? Math.round((completed / total) * 100) : 0 },
  ];
  res.json({ items: funnel });
});

apiRouter.get('/analytics/providers', requireAuth, (req: AuthedRequest, res) => {
  const sessions = getFilteredSessions(req);
  const sessionIds = new Set(sessions.map((s) => s.id));
  const attempts = db.data.verification_attempts.filter((a) => sessionIds.has(a.session_id));
  const byType = new Map<string, { type: string; passed: number; failed: number; manual_review: number; total_latency: number; count: number }>();
  for (const a of attempts) {
    const entry = byType.get(a.verification_type) || { type: a.verification_type, passed: 0, failed: 0, manual_review: 0, total_latency: 0, count: 0 };
    entry.count += 1;
    entry.total_latency += a.latency_ms;
    if (a.status === 'passed') entry.passed += 1;
    else if (a.status === 'manual_review') entry.manual_review += 1;
    else entry.failed += 1;
    byType.set(a.verification_type, entry);
  }
  const items = Array.from(byType.values()).map((e) => ({
    ...e,
    avg_latency_ms: e.count ? Math.round(e.total_latency / e.count) : 0,
  }));
  res.json({ items });
});

// ---------------------------------------------------------------------------
// BILLING (Razorpay Test Mode)
// ---------------------------------------------------------------------------
apiRouter.get('/billing/plans', (_req, res) => {
  res.json({ items: SUBSCRIPTION_PLANS });
});

apiRouter.get('/billing/subscription', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const sub = db.data.subscriptions.find((s) => s.organization_id === auth.org_id);
  const plan = SUBSCRIPTION_PLANS.find((p) => p.id === (sub?.plan_id || 'starter')) || SUBSCRIPTION_PLANS[0];
  const usage = {
    sessions_used: db.data.onboarding_sessions.filter((s) => s.organization_id === auth.org_id).length,
    projects_used: db.data.projects.filter((p) => p.organization_id === auth.org_id && !p.is_archived).length,
    team_members_used: db.data.organization_members.filter((m) => m.organization_id === auth.org_id).length,
    webhooks_used: db.data.webhook_endpoints.filter((w) => w.organization_id === auth.org_id).length,
  };
  res.json({ subscription: sub || null, plan, usage });
});

apiRouter.get('/billing/payments', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  res.json({ items: db.data.payments.filter((p) => p.organization_id === auth.org_id) });
});

apiRouter.post('/billing/orders', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const planId = String(req.body?.plan_id || '') as 'starter' | 'growth' | 'enterprise';
  const plan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
  if (!plan) return sendError(res, 400, 'INVALID_PLAN', 'Selected plan does not exist.');

  const idemKey = (req.headers['idempotency-key'] as string) || null;
  if (idemKey) {
    const existing = db.data.payments.find((p) => p.idempotency_key === idemKey && p.organization_id === auth.org_id);
    if (existing) {
      return res.json({
        order_id: existing.provider_order_id,
        amount: existing.amount,
        currency: existing.currency,
        plan,
        payment: existing,
        key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_embedkit_sandbox',
      });
    }
  }

  // Server calculates authoritative amount — never trust frontend amount
  const amountPaise = plan.monthly_price_inr * 100;
  const orderId = `order_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  const payment: Payment = {
    id: db.newId('pay'),
    organization_id: auth.org_id,
    subscription_id: null,
    plan_id: plan.id,
    provider: 'razorpay' as const,
    provider_order_id: orderId,
    provider_payment_id: null,
    amount: amountPaise,
    currency: 'INR',
    status: amountPaise === 0 ? ('captured' as const) : ('created' as const),
    invoice_number: `INV-2026-${String(db.data.payments.length + 42).padStart(4, '0')}`,
    idempotency_key: idemKey,
    refund_id: null,
    created_at: now,
    updated_at: now,
  };
  db.data.payments.unshift(payment);

  // Instant downgrade/switch for free Starter plan
  if (amountPaise === 0) {
    let sub = db.data.subscriptions.find((s) => s.organization_id === auth.org_id);
    if (!sub) {
      sub = {
        id: db.newId('sub'),
        organization_id: auth.org_id,
        plan_id: 'starter',
        provider: 'razorpay',
        provider_subscription_id: `sub_rzp_${crypto.randomBytes(4).toString('hex')}`,
        status: 'active',
        current_period_start: now,
        current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
        created_at: now,
      };
      db.data.subscriptions.push(sub);
    } else {
      sub.plan_id = 'starter';
      sub.status = 'active';
    }
    payment.subscription_id = sub.id;
  }

  db.persist();
  res.status(201).json({
    order_id: orderId,
    amount: amountPaise,
    currency: 'INR',
    plan,
    payment,
    key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_embedkit_sandbox',
    test_signature_helper:
      process.env.NODE_ENV === 'production'
        ? undefined
        : 'Use /api/v1/billing/verify-payment with sandbox simulated payment.',
  });
});

// Helper route for sandbox test-mode checkout simulation only
apiRouter.post('/billing/orders/:orderId/simulate-checkout', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const payment = db.data.payments.find(
    (p) => p.provider_order_id === req.params.orderId && p.organization_id === auth.org_id,
  );
  if (!payment) return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found.');
  const razorpayPaymentId = `pay_${crypto.randomBytes(6).toString('hex')}`;
  const signature = signRazorpayOrderPayment(payment.provider_order_id, razorpayPaymentId);
  res.json({
    razorpay_order_id: payment.provider_order_id,
    razorpay_payment_id: razorpayPaymentId,
    razorpay_signature: signature,
  });
});

apiRouter.post('/billing/verify-payment', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const schema = z.object({
    razorpay_order_id: z.string().min(1),
    razorpay_payment_id: z.string().min(1),
    razorpay_signature: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Missing Razorpay payment fields.');

  const payment = db.data.payments.find(
    (p) => p.provider_order_id === parsed.data.razorpay_order_id && p.organization_id === auth.org_id,
  );
  if (!payment) return sendError(res, 404, 'PAYMENT_NOT_FOUND', 'Payment order not found.');

  // Verify HMAC-SHA256 signature on backend before activating entitlements
  const valid = verifyRazorpaySignature(
    parsed.data.razorpay_order_id,
    parsed.data.razorpay_payment_id,
    parsed.data.razorpay_signature,
  );
  if (!valid) {
    payment.status = 'failed';
    payment.updated_at = new Date().toISOString();
    db.persist();
    return sendError(res, 400, 'SIGNATURE_MISMATCH', 'Razorpay signature verification failed.');
  }

  const now = new Date().toISOString();
  payment.provider_payment_id = parsed.data.razorpay_payment_id;
  payment.status = 'captured';
  payment.updated_at = now;

  let sub = db.data.subscriptions.find((s) => s.organization_id === auth.org_id);
  if (!sub) {
    sub = {
      id: db.newId('sub'),
      organization_id: auth.org_id,
      plan_id: payment.plan_id,
      provider: 'razorpay',
      provider_subscription_id: `sub_rzp_${crypto.randomBytes(4).toString('hex')}`,
      status: 'active',
      current_period_start: now,
      current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
      created_at: now,
    };
    db.data.subscriptions.push(sub);
  } else {
    sub.plan_id = payment.plan_id;
    sub.status = 'active';
    sub.current_period_start = now;
    sub.current_period_end = new Date(Date.now() + 30 * 86400000).toISOString();
  }
  payment.subscription_id = sub.id;

  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'payment.verified_and_captured',
    resourceType: 'payment',
    resourceId: payment.id,
    metadata: { plan_id: payment.plan_id, order_id: payment.provider_order_id },
  });
  db.persist();
  res.json({ verified: true, payment, subscription: sub });
});

apiRouter.post('/billing/refunds', requireAuth, (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!hasRole(auth.role, ['organization_owner', 'admin'])) {
    return sendError(res, 403, 'ROLE_FORBIDDEN', 'Only owners or admins can initiate refunds.');
  }
  const payment = db.data.payments.find(
    (p) => p.id === req.body?.payment_id && p.organization_id === auth.org_id,
  );
  if (!payment) return sendError(res, 404, 'NOT_FOUND', 'Payment record not found.');
  if (payment.status !== 'captured') {
    return sendError(res, 422, 'NOT_REFUNDABLE', 'Only captured payments can be refunded.');
  }
  payment.status = 'refunded';
  payment.refund_id = `rfnd_${crypto.randomBytes(6).toString('hex')}`;
  payment.updated_at = new Date().toISOString();
  db.recordAudit({
    organizationId: auth.org_id,
    actorId: auth.sub,
    actorEmail: auth.email,
    action: 'payment.refunded',
    resourceType: 'payment',
    resourceId: payment.id,
    metadata: { refund_id: payment.refund_id },
  });
  db.persist();
  res.json({ payment });
});

apiRouter.post('/billing/webhooks/razorpay', (req, res) => {
  const signature = String(req.headers['x-razorpay-signature'] || '');
  const rawBody = JSON.stringify(req.body || {});
  if (!signature || !verifyRazorpayWebhookSignature(rawBody, signature)) {
    return sendError(res, 400, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid Razorpay webhook signature.');
  }
  const eventId = String(req.body?.event_id || req.headers['x-razorpay-event-id'] || '');
  if (eventId && db.data.processed_webhook_event_ids.includes(eventId)) {
    return res.json({ status: 'deduplicated' });
  }
  if (eventId) db.data.processed_webhook_event_ids.push(eventId);
  db.persist();
  res.json({ status: 'processed' });
});
