export type EnvironmentName = 'development' | 'sandbox' | 'production';
export type MemberRole = 'organization_owner' | 'admin' | 'developer' | 'designer';
export type FlowStatus = 'draft' | 'published' | 'archived';
export type SessionStatus =
  | 'created'
  | 'in_progress'
  | 'manual_review'
  | 'completed'
  | 'failed'
  | 'expired'
  | 'abandoned';
export type VerificationStatus = 'pending' | 'passed' | 'failed' | 'timeout' | 'manual_review';
export type SimulationOutcome = 'success' | 'failure' | 'timeout' | 'manual_review';

export type NodeCategory = 'input' | 'identity' | 'consent' | 'verification' | 'logic' | 'control';

export type NodeType =
  | 'start'
  | 'end'
  | 'redirect'
  | 'retry'
  | 'text_input'
  | 'email_input'
  | 'phone_input'
  | 'date_input'
  | 'address_input'
  | 'document_upload'
  | 'document_capture'
  | 'selfie_capture'
  | 'liveness_verification'
  | 'terms_acceptance'
  | 'privacy_consent'
  | 'declaration'
  | 'document_ocr'
  | 'document_verification'
  | 'identity_verification'
  | 'manual_review'
  | 'condition'
  | 'branch'
  | 'merge';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  data_retention_days: number;
  webhook_retries_max: number;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
}

export interface OrganizationMember {
  id: string;
  organization_id: string;
  user_id: string;
  role: MemberRole;
  created_at: string;
}

export interface Project {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string;
  allowed_domains: string[];
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface EnvironmentRecord {
  id: string;
  project_id: string;
  name: EnvironmentName;
  created_at: string;
}

export interface FlowNode {
  id: string;
  type: NodeType;
  label: string;
  category: NodeCategory;
  configuration: Record<string, unknown>;
  validation: {
    required?: boolean;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    acceptedTypes?: string[];
    maxFileSizeMb?: number;
  };
  position: { x: number; y: number };
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  condition?: string | null;
}

export interface FlowDefinition {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface Flow {
  id: string;
  project_id: string;
  name: string;
  description: string;
  status: FlowStatus;
  draft_definition: FlowDefinition;
  active_version_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface FlowVersion {
  id: string;
  flow_id: string;
  version_number: number;
  definition: FlowDefinition;
  status: 'published' | 'archived';
  published_by: string;
  published_at: string;
  created_at: string;
  checksum: string;
}

export interface ComponentDefinition {
  id: string;
  project_id: string | null;
  name: string;
  component_type: NodeType;
  category: NodeCategory;
  description: string;
  schema: Record<string, unknown>;
  default_config: Record<string, unknown>;
  validation_rules: Record<string, unknown>;
  conditional_visibility: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ThemeConfig {
  mode: 'light' | 'dark';
  brandName: string;
  logoUrl: string;
  background: string;
  surface: string;
  primaryText: string;
  secondaryText: string;
  border: string;
  accent: string;
  accentText: string;
  success: string;
  warning: string;
  danger: string;
  fontFamily: string;
  borderRadiusPx: number;
  spacingUnitPx: number;
  buttonHeightPx: number;
  inputHeightPx: number;
  showStepIndicator: boolean;
}

export interface Theme {
  id: string;
  project_id: string;
  name: string;
  is_default: boolean;
  configuration: ThemeConfig;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface OnboardingSession {
  id: string;
  project_id: string;
  organization_id: string;
  flow_id: string;
  flow_version_id: string;
  flow_version_number: number;
  environment: EnvironmentName;
  external_reference: string;
  customer_email?: string;
  customer_name?: string;
  customer_phone?: string;
  status: SessionStatus;
  current_node_id: string | null;
  context: Record<string, unknown>;
  failure_reason: string | null;
  simulation_outcome: SimulationOutcome;
  expires_at: string;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  created_at: string;
  updated_at: string;
}

export interface SessionStep {
  id: string;
  session_id: string;
  node_id: string;
  node_type: NodeType;
  node_label: string;
  status: 'pending' | 'completed' | 'failed' | 'manual_review' | 'skipped';
  input_data: Record<string, unknown>;
  output_data: Record<string, unknown>;
  idempotency_key: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface SessionEvent {
  id: string;
  session_id: string;
  event_type: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface VerificationAttempt {
  id: string;
  session_id: string;
  node_id: string;
  provider: string;
  verification_type: string;
  status: VerificationStatus;
  provider_reference: string;
  latency_ms: number;
  result: Record<string, unknown>;
  created_at: string;
}

export interface UploadedDocument {
  id: string;
  session_id: string;
  organization_id: string;
  storage_key: string;
  file_name: string;
  file_type: string;
  file_size: number;
  checksum: string;
  status: 'presigned' | 'uploaded' | 'verified' | 'rejected';
  created_at: string;
}

export interface ApiKey {
  id: string;
  project_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  environment: EnvironmentName;
  permissions: string[];
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface WebhookEndpoint {
  id: string;
  project_id: string;
  organization_id: string;
  url: string;
  description: string;
  signing_secret: string;
  event_types: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WebhookDelivery {
  id: string;
  endpoint_id: string;
  event_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  signature: string;
  status: 'delivered' | 'failed' | 'pending';
  attempt_count: number;
  next_attempt_at: string | null;
  response_status: number;
  response_body: string;
  latency_ms: number;
  created_at: string;
}

export interface PlanDefinition {
  id: 'starter' | 'growth' | 'enterprise';
  name: string;
  tagline: string;
  monthly_price_inr: number;
  monthly_price_usd: number;
  sessions_limit: number;
  projects_limit: number;
  team_members_limit: number;
  webhooks_limit: number;
  features: string[];
}

export interface Subscription {
  id: string;
  organization_id: string;
  plan_id: 'starter' | 'growth' | 'enterprise';
  provider: 'razorpay';
  provider_subscription_id: string;
  status: 'active' | 'pending' | 'cancelled' | 'past_due';
  current_period_start: string;
  current_period_end: string;
  created_at: string;
}

export interface Payment {
  id: string;
  organization_id: string;
  subscription_id: string | null;
  plan_id: 'starter' | 'growth' | 'enterprise';
  provider: 'razorpay';
  provider_order_id: string;
  provider_payment_id: string | null;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  invoice_number: string;
  idempotency_key: string | null;
  refund_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  organization_id: string;
  actor_id: string | null;
  actor_email: string;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface RefreshTokenRecord {
  token_hash: string;
  user_id: string;
  organization_id: string;
  expires_at: string;
  revoked: boolean;
}

export interface DatabaseSchema {
  organizations: Organization[];
  users: User[];
  organization_members: OrganizationMember[];
  projects: Project[];
  environments: EnvironmentRecord[];
  flows: Flow[];
  flow_versions: FlowVersion[];
  component_definitions: ComponentDefinition[];
  themes: Theme[];
  onboarding_sessions: OnboardingSession[];
  session_steps: SessionStep[];
  session_events: SessionEvent[];
  verification_attempts: VerificationAttempt[];
  uploaded_documents: UploadedDocument[];
  api_keys: ApiKey[];
  webhook_endpoints: WebhookEndpoint[];
  webhook_deliveries: WebhookDelivery[];
  subscriptions: Subscription[];
  payments: Payment[];
  audit_logs: AuditLog[];
  refresh_tokens: RefreshTokenRecord[];
  processed_idempotency_keys: Record<string, { response: unknown; status: number; created_at: string }>;
  processed_webhook_event_ids: string[];
}
