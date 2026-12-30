import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { FlowDefinition, FlowNode, ThemeConfig } from '../types';

export interface EmbedKitProps {
  /** Signed session token from POST /api/v1/sdk/sessions (live mode) */
  clientToken?: string;
  sessionId?: string;
  /** Optional local draft definition for Flow Builder / Theme Studio preview */
  previewDefinition?: FlowDefinition;
  environment?: 'development' | 'sandbox' | 'production';
  theme?: ThemeConfig;
  viewport?: 'desktop' | 'mobile';
  onReady?: (info: { mode: 'live' | 'preview'; nodeId: string | null }) => void;
  onStepChange?: (node: FlowNode) => void;
  onComplete?: (result: { status: string; sessionId?: string; data: Record<string, unknown> }) => void;
  onError?: (error: { message: string }) => void;
}

const FALLBACK_THEME: ThemeConfig = {
  mode: 'light',
  brandName: 'EmbedKit',
  logoUrl: '',
  background: '#FFFFFF',
  surface: '#F7F8FA',
  primaryText: '#111827',
  secondaryText: '#6B7280',
  border: '#E5E7EB',
  accent: '#2563EB',
  accentText: '#FFFFFF',
  success: '#15803D',
  warning: '#D97706',
  danger: '#DC2626',
  fontFamily: 'Inter, system-ui, sans-serif',
  borderRadiusPx: 6,
  spacingUnitPx: 8,
  buttonHeightPx: 40,
  inputHeightPx: 40,
  showStepIndicator: true,
};

/**
 * @embedkit/react — Embeddable onboarding workflow runtime component.
 * Runs either live against /api/v1/sdk/sessions/:id or in local preview mode.
 */
export function EmbedKit({
  clientToken,
  sessionId,
  previewDefinition,
  environment = 'sandbox',
  theme: themeProp,
  viewport = 'desktop',
  onReady,
  onStepChange,
  onComplete,
  onError,
}: EmbedKitProps) {
  const [definition, setDefinition] = useState<FlowDefinition | null>(previewDefinition || null);
  const [currentNode, setCurrentNode] = useState<FlowNode | null>(null);
  const [activeTheme, setActiveTheme] = useState<ThemeConfig>(themeProp || FALLBACK_THEME);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ tone: 'error' | 'warning' | 'success'; text: string } | null>(null);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);
  const [terminalStatus, setTerminalStatus] = useState<string | null>(null);

  const isLive = Boolean(clientToken && sessionId);

  useEffect(() => {
    if (themeProp) setActiveTheme(themeProp);
  }, [themeProp]);

  // Initialize live session or preview
  useEffect(() => {
    let cancelled = false;
    async function init() {
      setStatusMessage(null);
      setTerminalStatus(null);
      setFormData({});
      setUploadedFileName('');

      if (isLive && sessionId && clientToken) {
        setLoading(true);
        try {
          const data = await apiRequest<{
            session: { status: string; failure_reason: string | null; context: Record<string, unknown> };
            current_node: FlowNode | null;
            definition: FlowDefinition;
            theme: ThemeConfig;
          }>(`/sdk/sessions/${sessionId}`, { clientToken });
          if (cancelled) return;
          setDefinition(data.definition);
          setCurrentNode(data.current_node);
          if (!themeProp && data.theme) setActiveTheme(data.theme);
          setVisitedIds(data.current_node ? [data.current_node.id] : []);
          if (data.session.status === 'completed') setTerminalStatus('completed');
          if (data.session.status === 'failed') {
            setTerminalStatus('failed');
            setStatusMessage({ tone: 'error', text: data.session.failure_reason || 'Verification failed.' });
          }
          if (data.session.status === 'manual_review') {
            setTerminalStatus('manual_review');
            setStatusMessage({ tone: 'warning', text: data.session.failure_reason || 'Flagged for manual review.' });
          }
          onReady?.({ mode: 'live', nodeId: data.current_node?.id || null });
        } catch (err: any) {
          if (!cancelled) {
            setStatusMessage({ tone: 'error', text: err.message || 'Failed to initialize session.' });
            onError?.({ message: err.message || 'Failed to initialize session.' });
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      } else if (previewDefinition) {
        setDefinition(previewDefinition);
        const start = previewDefinition.nodes.find((n) => n.type === 'start') || previewDefinition.nodes[0] || null;
        setCurrentNode(start);
        setVisitedIds(start ? [start.id] : []);
        onReady?.({ mode: 'preview', nodeId: start?.id || null });
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [clientToken, sessionId, previewDefinition, isLive]);

  const totalLinearSteps = useMemo(() => {
    if (!definition) return 1;
    return Math.max(1, definition.nodes.filter((n) => !['condition', 'branch', 'merge'].includes(n.type)).length);
  }, [definition]);

  const progressPct = Math.min(100, Math.round((visitedIds.length / totalLinearSteps) * 100));

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setUploadedFileName(file.name);
    const fieldKey = String(currentNode?.configuration?.fieldKey || 'document');
    setFormData((prev) => ({ ...prev, [fieldKey]: file.name, file_name: file.name, file_type: file.type, file_size: file.size }));

    if (isLive && sessionId && clientToken) {
      try {
        const mime = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)
          ? file.type
          : 'image/jpeg';
        const presign = await apiRequest<{ document: { id: string } }>('/storage/presigned-upload', {
          method: 'POST',
          clientToken,
          body: JSON.stringify({
            session_id: sessionId,
            file_name: file.name,
            file_type: mime,
            file_size: Math.max(1024, Math.min(file.size || 2048, 10 * 1024 * 1024)),
          }),
        });
        await apiRequest('/storage/confirm-upload', {
          method: 'POST',
          clientToken,
          body: JSON.stringify({ document_id: presign.document.id }),
        });
      } catch (err: any) {
        onError?.({ message: err.message || 'Document upload failed.' });
      }
    }
  }

  async function handleAdvance() {
    if (!currentNode || !definition) return;
    setStatusMessage(null);

    const fieldKey = String(currentNode.configuration?.fieldKey || currentNode.id);
    if (
      currentNode.validation?.required &&
      ['text_input', 'email_input', 'phone_input', 'date_input', 'address_input'].includes(currentNode.type)
    ) {
      const val = String(formData[fieldKey] || '').trim();
      if (!val) {
        setStatusMessage({ tone: 'error', text: `${currentNode.label} is required.` });
        return;
      }
      if (currentNode.type === 'email_input' && !val.includes('@')) {
        setStatusMessage({ tone: 'error', text: 'Please enter a valid email address.' });
        return;
      }
    }

    if (
      currentNode.validation?.required &&
      ['terms_acceptance', 'privacy_consent', 'declaration'].includes(currentNode.type) &&
      !formData[fieldKey]
    ) {
      setStatusMessage({ tone: 'error', text: 'Please check the box to continue.' });
      return;
    }

    if (isLive && sessionId && clientToken) {
      setSubmitting(true);
      try {
        const res = await apiRequest<{
          session: { status: string; failure_reason: string | null };
          next_node: FlowNode | null;
        }>(`/sdk/sessions/${sessionId}/steps/${currentNode.id}/complete`, {
          method: 'POST',
          clientToken,
          headers: { 'Idempotency-Key': `sdk_${sessionId}_${currentNode.id}_${Date.now()}` },
          body: JSON.stringify({ data: formData }),
        });

        if (res.session.status === 'failed') {
          setTerminalStatus('failed');
          setStatusMessage({ tone: 'error', text: res.session.failure_reason || 'Verification check failed.' });
          onError?.({ message: res.session.failure_reason || 'Verification failed.' });
          return;
        }
        if (res.session.status === 'manual_review') {
          setTerminalStatus('manual_review');
          setCurrentNode(res.next_node);
          setStatusMessage({ tone: 'warning', text: res.session.failure_reason || 'Routed to manual compliance review.' });
          onComplete?.({ status: 'manual_review', sessionId, data: formData });
          return;
        }
        if (res.next_node) {
          setCurrentNode(res.next_node);
          setVisitedIds((prev) => (prev.includes(res.next_node!.id) ? prev : [...prev, res.next_node!.id]));
          onStepChange?.(res.next_node);
          if (res.next_node.type === 'end' || res.next_node.type === 'redirect' || res.session.status === 'completed') {
            setTerminalStatus('completed');
            onComplete?.({ status: 'completed', sessionId, data: formData });
          }
        } else {
          setTerminalStatus('completed');
          onComplete?.({ status: 'completed', sessionId, data: formData });
        }
      } catch (err: any) {
        setStatusMessage({ tone: 'error', text: err.message || 'Could not complete step.' });
        onError?.({ message: err.message || 'Could not complete step.' });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Preview mode local step navigation
    const outEdge = definition.edges.find((e) => e.source === currentNode.id);
    if (!outEdge) {
      setTerminalStatus('completed');
      onComplete?.({ status: 'completed', data: formData });
      return;
    }
    let next = definition.nodes.find((n) => n.id === outEdge.target) || null;
    while (next && ['condition', 'branch', 'merge'].includes(next.type)) {
      const follow = definition.edges.find((e) => e.source === next!.id);
      next = follow ? definition.nodes.find((n) => n.id === follow.target) || null : null;
    }
    if (next) {
      setCurrentNode(next);
      setVisitedIds((prev) => (prev.includes(next!.id) ? prev : [...prev, next!.id]));
      onStepChange?.(next);
      if (next.type === 'end' || next.type === 'redirect') {
        setTerminalStatus('completed');
        onComplete?.({ status: 'completed', data: formData });
      }
    }
  }

  function handleResetPreview() {
    if (!definition) return;
    const start = definition.nodes.find((n) => n.type === 'start') || definition.nodes[0] || null;
    setCurrentNode(start);
    setVisitedIds(start ? [start.id] : []);
    setFormData({});
    setUploadedFileName('');
    setTerminalStatus(null);
    setStatusMessage(null);
  }

  const radius = `${activeTheme.borderRadiusPx}px`;
  const pad = `${activeTheme.spacingUnitPx * 3}px`;

  return (
    <div
      className={`mx-auto w-full transition-all border overflow-hidden ${viewport === 'mobile' ? 'max-w-[360px]' : 'max-w-[520px]'}`}
      style={{
        backgroundColor: activeTheme.background,
        color: activeTheme.primaryText,
        borderColor: activeTheme.border,
        borderRadius: radius,
        fontFamily: activeTheme.fontFamily,
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between border-b"
        style={{
          padding: `${activeTheme.spacingUnitPx * 2}px ${pad}`,
          borderColor: activeTheme.border,
          backgroundColor: activeTheme.surface,
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {activeTheme.logoUrl ? (
            <img
              src={activeTheme.logoUrl}
              alt={activeTheme.brandName}
              referrerPolicy="no-referrer"
              className="h-6 w-6 object-contain"
            />
          ) : (
            <span
              className="inline-block w-5 h-5 shrink-0"
              style={{ backgroundColor: activeTheme.accent, borderRadius: `${Math.max(2, activeTheme.borderRadiusPx - 2)}px` }}
            />
          )}
          <span className="text-[13px] font-semibold truncate">{activeTheme.brandName || 'EmbedKit'}</span>
        </div>
        <span className="text-[11px] capitalize" style={{ color: activeTheme.secondaryText }}>
          {environment}
        </span>
      </div>

      {/* Step progress bar */}
      {activeTheme.showStepIndicator && (
        <div className="h-[3px] w-full" style={{ backgroundColor: activeTheme.border }}>
          <div
            className="h-full transition-all duration-200"
            style={{ width: `${terminalStatus === 'completed' ? 100 : progressPct}%`, backgroundColor: activeTheme.accent }}
          />
        </div>
      )}

      {/* Body */}
      <div style={{ padding: pad }}>
        {loading ? (
          <div className="py-12 text-center text-[13px]" style={{ color: activeTheme.secondaryText }}>
            Initializing onboarding session...
          </div>
        ) : !currentNode ? (
          <div className="py-12 text-center text-[13px]" style={{ color: activeTheme.secondaryText }}>
            No workflow nodes configured.
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] mb-1 tabular-nums" style={{ color: activeTheme.secondaryText }}>
                Step {Math.min(visitedIds.length, totalLinearSteps)} of {totalLinearSteps}
              </p>
              <h3 className="text-[18px] font-semibold leading-snug">
                {String(currentNode.configuration?.welcomeTitle || currentNode.configuration?.summaryTitle || currentNode.label)}
              </h3>
              {(currentNode.configuration?.welcomeBody || currentNode.configuration?.summaryBody || currentNode.configuration?.helperText) ? (
                <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: activeTheme.secondaryText }}>
                  {String(
                    currentNode.configuration?.welcomeBody ||
                      currentNode.configuration?.summaryBody ||
                      currentNode.configuration?.helperText,
                  )}
                </p>
              ) : null}
            </div>

            {statusMessage && (
              <div
                className="p-3 text-[12px] border"
                style={{
                  borderRadius: radius,
                  borderColor:
                    statusMessage.tone === 'error'
                      ? activeTheme.danger
                      : statusMessage.tone === 'warning'
                      ? activeTheme.warning
                      : activeTheme.success,
                  color:
                    statusMessage.tone === 'error'
                      ? activeTheme.danger
                      : statusMessage.tone === 'warning'
                      ? activeTheme.warning
                      : activeTheme.success,
                }}
              >
                {statusMessage.text}
              </div>
            )}

            {/* Dynamic field rendering */}
            {['text_input', 'email_input', 'phone_input', 'date_input', 'address_input'].includes(currentNode.type) && (() => {
              const fieldKey = String(currentNode.configuration?.fieldKey || currentNode.id);
              const inputType =
                currentNode.type === 'email_input'
                  ? 'email'
                  : currentNode.type === 'phone_input'
                  ? 'tel'
                  : currentNode.type === 'date_input'
                  ? 'date'
                  : 'text';
              return (
                <div>
                  <label className="block text-[12px] font-medium mb-1.5">
                    {currentNode.label}
                    {currentNode.validation?.required ? ' *' : ''}
                  </label>
                  <input
                    type={inputType}
                    value={String(formData[fieldKey] || '')}
                    onChange={(e) => setFormData((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
                    placeholder={String(currentNode.configuration?.placeholder || '')}
                    className="w-full px-3 text-[13px] border focus:outline-none"
                    style={{
                      height: `${activeTheme.inputHeightPx}px`,
                      borderRadius: radius,
                      borderColor: activeTheme.border,
                      backgroundColor: activeTheme.background,
                      color: activeTheme.primaryText,
                    }}
                  />
                </div>
              );
            })()}

            {['document_upload', 'document_capture', 'selfie_capture'].includes(currentNode.type) && (
              <div
                className="border border-dashed p-5 text-center space-y-2"
                style={{ borderColor: activeTheme.border, borderRadius: radius, backgroundColor: activeTheme.surface }}
              >
                <p className="text-[13px] font-medium">
                  {uploadedFileName ? uploadedFileName : `Select ${currentNode.label}`}
                </p>
                <p className="text-[11px]" style={{ color: activeTheme.secondaryText }}>
                  JPEG, PNG, WebP or PDF · Uploaded securely via presigned URL
                </p>
                <label
                  className="inline-flex items-center justify-center px-3 text-[12px] font-medium border cursor-pointer"
                  style={{
                    height: '34px',
                    borderRadius: radius,
                    borderColor: activeTheme.border,
                    backgroundColor: activeTheme.background,
                  }}
                >
                  Choose file
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="sr-only"
                    onChange={(e) => handleFileSelect(e.target.files?.[0])}
                  />
                </label>
              </div>
            )}

            {['terms_acceptance', 'privacy_consent', 'declaration'].includes(currentNode.type) && (() => {
              const fieldKey = String(currentNode.configuration?.fieldKey || currentNode.id);
              return (
                <label
                  className="flex items-start gap-2.5 p-3 border cursor-pointer text-[13px]"
                  style={{ borderColor: activeTheme.border, borderRadius: radius, backgroundColor: activeTheme.surface }}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(formData[fieldKey])}
                    onChange={(e) => setFormData((prev) => ({ ...prev, [fieldKey]: e.target.checked }))}
                    className="mt-0.5"
                  />
                  <span>{String(currentNode.configuration?.checkboxLabel || 'I agree and consent to proceed.')}</span>
                </label>
              );
            })()}

            {['document_verification', 'document_ocr', 'identity_verification', 'liveness_verification', 'manual_review'].includes(
              currentNode.type,
            ) && (
              <div
                className="p-4 border space-y-1 text-[12px]"
                style={{ borderColor: activeTheme.border, borderRadius: radius, backgroundColor: activeTheme.surface }}
              >
                <p className="font-medium">Verification step: {currentNode.label}</p>
                <p style={{ color: activeTheme.secondaryText }}>
                  Provider: {String(currentNode.configuration?.provider || 'MockVerificationProvider')}
                </p>
                {terminalStatus === 'manual_review' && (
                  <p style={{ color: activeTheme.warning }}>Application queued for compliance review.</p>
                )}
              </div>
            )}

            {terminalStatus === 'completed' || currentNode.type === 'end' || currentNode.type === 'redirect' ? (
              <div className="pt-2 space-y-3">
                <p className="text-[13px] font-medium" style={{ color: activeTheme.success }}>
                  Onboarding completed successfully.
                </p>
                {!isLive && (
                  <button
                    type="button"
                    onClick={handleResetPreview}
                    className="w-full text-[13px] font-medium border cursor-pointer"
                    style={{
                      height: `${activeTheme.buttonHeightPx}px`,
                      borderRadius: radius,
                      borderColor: activeTheme.border,
                    }}
                  >
                    Restart preview
                  </button>
                )}
              </div>
            ) : terminalStatus === 'failed' ? (
              <button
                type="button"
                onClick={async () => {
                  if (isLive && sessionId && clientToken) {
                    await apiRequest(`/sdk/sessions/${sessionId}/resume`, { method: 'POST', clientToken });
                    setTerminalStatus(null);
                    setStatusMessage(null);
                  } else {
                    handleResetPreview();
                  }
                }}
                className="w-full text-[13px] font-medium border cursor-pointer"
                style={{
                  height: `${activeTheme.buttonHeightPx}px`,
                  borderRadius: radius,
                  borderColor: activeTheme.border,
                }}
              >
                Retry verification step
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleAdvance}
                className="w-full text-[13px] font-medium cursor-pointer disabled:opacity-50"
                style={{
                  height: `${activeTheme.buttonHeightPx}px`,
                  borderRadius: radius,
                  backgroundColor: activeTheme.accent,
                  color: activeTheme.accentText,
                }}
              >
                {submitting
                  ? 'Processing...'
                  : currentNode.type === 'start'
                  ? 'Get started'
                  : currentNode.category === 'verification'
                  ? 'Run verification'
                  : 'Continue'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div
        className="flex items-center justify-between px-6 py-3 border-t text-[11px]"
        style={{ borderColor: activeTheme.border, color: activeTheme.secondaryText }}
      >
        <span>Secured by EmbedKit</span>
        <span className="font-mono">{isLive ? sessionId : 'preview'}</span>
      </div>
    </div>
  );
}
