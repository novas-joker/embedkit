export type EnvironmentName = 'development' | 'sandbox' | 'production';
export type MemberRole = 'organization_owner' | 'admin' | 'developer' | 'designer';
export type NodeCategory = 'input' | 'identity' | 'consent' | 'verification' | 'logic' | 'control';
export type SimulationOutcome = 'success' | 'failure' | 'timeout' | 'manual_review';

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

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: MemberRole;
  organization: Organization;
}

export interface ProjectItem {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string;
  allowed_domains: string[];
  is_archived: boolean;
  flows_count?: number;
  sessions_count?: number;
  completion_rate?: number;
  created_at: string;
  updated_at: string;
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

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  topologicalOrder: string[];
  hasCycle: boolean;
  cycleNodes: string[];
  unreachableNodes: string[];
  stats: {
    nodeCount: number;
    edgeCount: number;
    startNodes: number;
    endNodes: number;
    branchNodes: number;
  };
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

export interface FlowItem {
  id: string;
  project_id: string;
  name: string;
  description: string;
  status: 'draft' | 'published' | 'archived';
  draft_definition: FlowDefinition;
  active_version_id: string | null;
  version_count?: number;
  active_version_number?: number | null;
  node_count?: number;
  edge_count?: number;
  versions?: FlowVersion[];
  validation?: WorkflowValidationResult;
  created_at: string;
  updated_at: string;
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

export interface ThemeItem {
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
  flow_id: string;
  flow_version_number: number;
  environment: EnvironmentName;
  external_reference: string;
  customer_email?: string;
  customer_name?: string;
  customer_phone?: string;
  status: 'created' | 'in_progress' | 'manual_review' | 'completed' | 'failed' | 'expired' | 'abandoned';
  current_node_id: string | null;
  context: Record<string, unknown>;
  failure_reason: string | null;
  simulation_outcome: SimulationOutcome;
  duration_ms: number | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface ApiKeyItem {
  id: string;
  project_id: string;
  name: string;
  key_prefix: string;
  environment: EnvironmentName;
  permissions: string[];
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
  secret_key?: string;
}

export interface WebhookEndpointItem {
  id: string;
  project_id: string;
  url: string;
  description: string;
  event_types: string[];
  is_active: boolean;
  signing_secret_preview?: string;
  signing_secret_once?: string;
  delivery_count?: number;
  success_rate?: number;
  created_at: string;
}

export interface WebhookDeliveryItem {
  id: string;
  endpoint_id: string;
  event_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  signature: string;
  status: 'delivered' | 'failed' | 'pending';
  attempt_count: number;
  response_status: number;
  response_body: string;
  latency_ms: number;
  created_at: string;
}

export interface AnalyticsOverview {
  projects_count: number;
  total_sessions: number;
  active_sessions: number;
  completed_sessions: number;
  abandoned_sessions: number;
  failed_sessions: number;
  completion_rate: number;
  abandonment_rate: number;
  avg_duration_seconds: number;
  verification_failure_rate: number;
  webhook_success_rate: number;
  latency_ms: { p50: number; p95: number; p99: number };
  daily_trend: Array<{
    day: string;
    completed: number;
    active: number;
    failed: number;
    abandoned: number;
  }>;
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

export interface PaymentItem {
  id: string;
  plan_id: string;
  provider: string;
  provider_order_id: string;
  provider_payment_id: string | null;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  invoice_number: string;
  refund_id: string | null;
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  actor_email: string;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}
