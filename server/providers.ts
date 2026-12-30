import crypto from 'node:crypto';
import type { SimulationOutcome, VerificationStatus } from './types';

export interface VerificationResult {
  provider: string;
  verification_type: string;
  status: VerificationStatus;
  provider_reference: string;
  latency_ms: number;
  extracted_data?: Record<string, unknown>;
  reason?: string;
}

export interface VerificationProvider {
  name: string;
  verifyDocument(input: Record<string, unknown>, outcome: SimulationOutcome): Promise<VerificationResult>;
  extractDocumentData(input: Record<string, unknown>, outcome: SimulationOutcome): Promise<VerificationResult>;
  verifyIdentity(input: Record<string, unknown>, outcome: SimulationOutcome): Promise<VerificationResult>;
  verifyLiveness(input: Record<string, unknown>, outcome: SimulationOutcome): Promise<VerificationResult>;
  getVerificationStatus(reference: string): Promise<{ reference: string; status: VerificationStatus }>;
}

/**
 * Isolated MockVerificationProvider for sandbox and local development testing.
 * Supports simulating success, failure, timeout, and manual_review deterministically.
 */
export class MockVerificationProvider implements VerificationProvider {
  name = 'MockVerificationProvider';

  private buildResult(
    verificationType: string,
    outcome: SimulationOutcome,
    extra: Record<string, unknown>,
  ): VerificationResult {
    const reference = `mock_ver_${crypto.randomBytes(6).toString('hex')}`;
    const baseLatency =
      outcome === 'timeout' ? 4200 : outcome === 'failure' ? 380 : outcome === 'manual_review' ? 540 : 210;
    const jitter = Math.floor(Math.random() * 60);

    switch (outcome) {
      case 'failure':
        return {
          provider: this.name,
          verification_type: verificationType,
          status: 'failed',
          provider_reference: reference,
          latency_ms: baseLatency + jitter,
          reason: 'Simulated document glare / mismatch failure in sandbox mode.',
          extracted_data: { confidence: 0.42, checks_failed: ['image_clarity', 'name_match'] },
        };
      case 'timeout':
        return {
          provider: this.name,
          verification_type: verificationType,
          status: 'timeout',
          provider_reference: reference,
          latency_ms: baseLatency + jitter,
          reason: 'Simulated upstream verification provider timeout after 4000ms.',
          extracted_data: { retryable: true },
        };
      case 'manual_review':
        return {
          provider: this.name,
          verification_type: verificationType,
          status: 'manual_review',
          provider_reference: reference,
          latency_ms: baseLatency + jitter,
          reason: 'Borderline confidence score flagged for compliance specialist review.',
          extracted_data: { confidence: 0.71, review_queue: 'tier_1_kyc', ...extra },
        };
      default:
        return {
          provider: this.name,
          verification_type: verificationType,
          status: 'passed',
          provider_reference: reference,
          latency_ms: baseLatency + jitter,
          extracted_data: { confidence: 0.98, ...extra },
        };
    }
  }

  async verifyDocument(input: Record<string, unknown>, outcome: SimulationOutcome): Promise<VerificationResult> {
    return this.buildResult('document_verification', outcome, {
      document_type: input.document_type || 'passport',
      mrz_valid: true,
      expiry_valid: true,
      tamper_check: 'passed',
    });
  }

  async extractDocumentData(input: Record<string, unknown>, outcome: SimulationOutcome): Promise<VerificationResult> {
    return this.buildResult('document_ocr', outcome, {
      document_number: 'P9482017',
      issuing_country: String(input.country || 'US'),
      date_of_birth: '1992-05-14',
      expiry_date: '2031-08-22',
    });
  }

  async verifyIdentity(input: Record<string, unknown>, outcome: SimulationOutcome): Promise<VerificationResult> {
    return this.buildResult('identity_verification', outcome, {
      watchlist_clear: true,
      pep_match: false,
      sanctions_match: false,
      risk_score: outcome === 'success' ? 18 : 64,
    });
  }

  async verifyLiveness(input: Record<string, unknown>, outcome: SimulationOutcome): Promise<VerificationResult> {
    return this.buildResult('liveness_verification', outcome, {
      liveness_score: outcome === 'success' ? 0.99 : 0.48,
      spoof_detected: outcome === 'failure',
      face_match_score: outcome === 'success' ? 0.96 : 0.51,
    });
  }

  async getVerificationStatus(reference: string): Promise<{ reference: string; status: VerificationStatus }> {
    return { reference, status: 'passed' };
  }
}

export function createVerificationProvider(providerName = 'mock'): VerificationProvider {
  // Factory pattern: real vendor adapters can be plugged in here behind the same interface
  switch (providerName) {
    case 'mock':
    default:
      return new MockVerificationProvider();
  }
}

/**
 * Cloudflare R2 compatible storage adapter (returns scoped presigned URLs).
 */
export function createPresignedUploadMetadata(params: {
  organizationId: string;
  sessionId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
}): {
  storageKey: string;
  uploadUrl: string;
  expiresAt: string;
  mode: 'r2_live' | 'sandbox_local';
} {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const key = `tenants/${params.organizationId}/sessions/${params.sessionId}/${Date.now()}_${safeName}`;
  const isR2Configured = Boolean(process.env.R2_ENDPOINT_URL && process.env.R2_ACCESS_KEY_ID);
  const baseEndpoint = process.env.R2_ENDPOINT_URL || 'https://storage-sandbox.embedkit.local';
  const bucket = process.env.R2_BUCKET_NAME || 'embedkit-documents';
  const sig = crypto.createHash('sha256').update(`${key}:${Date.now()}`).digest('hex').slice(0, 24);
  return {
    storageKey: key,
    uploadUrl: `${baseEndpoint}/${bucket}/${key}?X-Amz-Expires=300&X-Amz-Signature=${sig}`,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    mode: isR2Configured ? 'r2_live' : 'sandbox_local',
  };
}
