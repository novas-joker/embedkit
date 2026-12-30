import crypto from 'node:crypto';
import type { EnvironmentName, MemberRole, ThemeConfig } from './types';

const JWT_SECRET = process.env.JWT_SECRET_KEY || crypto.randomBytes(32).toString('hex');
const SDK_TOKEN_SECRET = process.env.APP_SECRET_KEY || crypto.randomBytes(32).toString('hex');
const WEBHOOK_FALLBACK_KEY = crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const normalized = input.replaceAll('-', '+').replaceAll('_', '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64').toString('utf8');
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  org_id: string;
  role: MemberRole;
  typ: 'access';
  iat: number;
  exp: number;
}

export interface SdkSessionTokenPayload {
  sid: string;
  pid: string;
  oid: string;
  env: EnvironmentName;
  typ: 'sdk_session';
  iat: number;
  exp: number;
}

export function signToken(payload: Record<string, unknown>, secret = JWT_SECRET): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const signature = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
  return `${data}.${signature}`;
}

export function verifyToken<T>(token: string, secret = JWT_SECRET): T | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const data = `${header}.${body}`;
    const expected = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecode(body)) as T & { exp?: number };
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function createAccessToken(user: {
  userId: string;
  email: string;
  orgId: string;
  role: MemberRole;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const ttlMinutes = Number(process.env.JWT_ACCESS_TOKEN_EXPIRE_MINUTES || 120);
  const payload: AccessTokenPayload = {
    sub: user.userId,
    email: user.email,
    org_id: user.orgId,
    role: user.role,
    typ: 'access',
    iat: now,
    exp: now + ttlMinutes * 60,
  };
  return signToken(payload as unknown as Record<string, unknown>, JWT_SECRET);
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  const decoded = verifyToken<AccessTokenPayload>(token, JWT_SECRET);
  if (!decoded || decoded.typ !== 'access') return null;
  return decoded;
}

export function createSdkSessionToken(params: {
  sessionId: string;
  projectId: string;
  orgId: string;
  environment: EnvironmentName;
  expiresInSeconds?: number;
}): { token: string; expiresAt: string } {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + (params.expiresInSeconds ?? 3600);
  const payload: SdkSessionTokenPayload = {
    sid: params.sessionId,
    pid: params.projectId,
    oid: params.orgId,
    env: params.environment,
    typ: 'sdk_session',
    iat: now,
    exp,
  };
  return {
    token: signToken(payload as unknown as Record<string, unknown>, SDK_TOKEN_SECRET),
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifySdkSessionToken(token: string): SdkSessionTokenPayload | null {
  const decoded = verifyToken<SdkSessionTokenPayload>(token, SDK_TOKEN_SECRET);
  if (!decoded || decoded.typ !== 'sdk_session') return null;
  return decoded;
}

export function generateOpaqueToken(prefix = ''): string {
  return `${prefix}${crypto.randomBytes(24).toString('base64url')}`;
}

export function generateApiKey(environment: EnvironmentName): {
  rawKey: string;
  prefix: string;
  hash: string;
} {
  const envTag = environment === 'production' ? 'live' : environment === 'sandbox' ? 'test' : 'dev';
  const rawKey = `ek_${envTag}_${crypto.randomBytes(24).toString('hex')}`;
  const prefix = rawKey.slice(0, 14);
  return { rawKey, prefix, hash: sha256(rawKey) };
}

export function signWebhookPayload(payloadString: string, secret: string): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const signedPayload = `${timestamp}.${payloadString}`;
  const hmac = crypto
    .createHmac('sha256', secret || WEBHOOK_FALLBACK_KEY)
    .update(signedPayload)
    .digest('hex');
  return `t=${timestamp},v1=${hmac}`;
}

export function signRazorpayOrderPayment(orderId: string, paymentId: string): string {
  const secret = process.env.RAZORPAY_KEY_SECRET || 'razorpay_test_sandbox_secret';
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

export function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
): boolean {
  const expected = signRazorpayOrderPayment(orderId, paymentId);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || 'razorpay_test_webhook_secret';
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function maskEmail(email?: string): string {
  if (!email) return '—';
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

export function maskPhone(phone?: string): string {
  if (!phone) return '—';
  const digits = phone.replace(/\s+/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskString(val?: unknown): string {
  if (typeof val !== 'string' || !val) return '—';
  if (val.includes('@')) return maskEmail(val);
  if (val.length <= 4) return '****';
  return `${val.slice(0, 2)}${'*'.repeat(Math.min(6, val.length - 4))}${val.slice(-2)}`;
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const SAFE_FONT_RE = /^[a-zA-Z0-9\s,'"-]+$/;
const SAFE_URL_RE = /^(https:\/\/|\/|data:image\/(png|jpeg|svg\+xml|webp);base64,)/;

export function validateThemeConfiguration(config: Partial<ThemeConfig>): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const colorFields: Array<keyof ThemeConfig> = [
    'background',
    'surface',
    'primaryText',
    'secondaryText',
    'border',
    'accent',
    'accentText',
    'success',
    'warning',
    'danger',
  ];

  for (const field of colorFields) {
    const value = config[field];
    if (value !== undefined && (typeof value !== 'string' || !HEX_COLOR_RE.test(value))) {
      errors.push(`Invalid hex color for ${field}: expected #RGB or #RRGGBB`);
    }
  }

  if (config.fontFamily !== undefined) {
    if (
      typeof config.fontFamily !== 'string' ||
      !SAFE_FONT_RE.test(config.fontFamily) ||
      config.fontFamily.toLowerCase().includes('url(') ||
      config.fontFamily.toLowerCase().includes('expression(')
    ) {
      errors.push('Invalid fontFamily value (contains unsafe CSS characters)');
    }
  }

  if (config.logoUrl !== undefined && config.logoUrl !== '') {
    if (typeof config.logoUrl !== 'string' || !SAFE_URL_RE.test(config.logoUrl)) {
      errors.push('Logo URL must use https://, relative /, or a safe image data URI');
    }
  }

  const numericBounds: Array<{ key: keyof ThemeConfig; min: number; max: number }> = [
    { key: 'borderRadiusPx', min: 0, max: 16 },
    { key: 'spacingUnitPx', min: 4, max: 16 },
    { key: 'buttonHeightPx', min: 32, max: 56 },
    { key: 'inputHeightPx', min: 32, max: 56 },
  ];

  for (const bound of numericBounds) {
    const v = config[bound.key];
    if (v !== undefined && (typeof v !== 'number' || Number.isNaN(v) || v < bound.min || v > bound.max)) {
      errors.push(`${bound.key} must be between ${bound.min} and ${bound.max}px`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function isValidWebhookUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    // Basic SSRF protection: block cloud metadata & raw private link-local IPs
    if (host === '169.254.169.254' || host === 'metadata.google.internal') return false;
    return true;
  } catch {
    return false;
  }
}

export function hasRole(role: MemberRole, allowed: MemberRole[]): boolean {
  return allowed.includes(role);
}
