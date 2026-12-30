import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AccentButton, Button, PageHeader, Select, StatusText } from '../components/ui';
import { apiRequest } from '../lib/api';
import { EmbedKit } from '../sdk/EmbedKit';
import { useAppStore } from '../store/useAppStore';
import type { FlowItem, SimulationOutcome } from '../types';

interface RuntimeEventEntry {
  id: string;
  time: string;
  event: string;
  detail: string;
}

export function SandboxPage() {
  const { projectId } = useParams();
  const { selectedProjectId, notify } = useAppStore();
  const pid = projectId || selectedProjectId || 'prj_retail_kyc';

  const [flows, setFlows] = useState<FlowItem[]>([]);
  const [flowId, setFlowId] = useState<string>('');
  const [outcome, setOutcome] = useState<SimulationOutcome>('success');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [clientToken, setClientToken] = useState<string | null>(null);
  const [flowVersion, setFlowVersion] = useState<number | null>(null);
  const [sessionStatus, setSessionStatus] = useState<string>('idle');
  const [events, setEvents] = useState<RuntimeEventEntry[]>([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    apiRequest<{ items: FlowItem[] }>(`/projects/${pid}/flows`)
      .then((res) => {
        const published = res.items.filter((f) => Boolean(f.active_version_id));
        setFlows(published);
        if (published[0]) setFlowId(published[0].id);
      })
      .catch((err) => notify(err.message, 'danger'));
  }, [pid]);

  function logEvent(event: string, detail: string) {
    setEvents((prev) => [
      {
        id: `${Date.now()}_${Math.random()}`,
        time: new Date().toLocaleTimeString(),
        event,
        detail,
      },
      ...prev,
    ]);
  }

  async function startTestSession() {
    setCreating(true);
    try {
      const res = await apiRequest<{
        session_id: string;
        client_token: string;
        flow_version: number;
      }>('/sdk/sessions', {
        method: 'POST',
        body: JSON.stringify({
          project_id: pid,
          flow_id: flowId || undefined,
          environment: 'sandbox',
          simulation_outcome: outcome,
          external_reference: `sandbox_${Date.now().toString().slice(-5)}`,
        }),
      });
      setSessionId(res.session_id);
      setClientToken(res.client_token);
      setFlowVersion(res.flow_version);
      setSessionStatus('created');
      setEvents([]);
      logEvent('session.created', `Session ${res.session_id} initialized on published v${res.flow_version} (${outcome})`);
    } catch (err: any) {
      notify(err.message || 'Publish a flow first before launching sandbox.', 'danger');
    } finally {
      setCreating(false);
    }
  }

  async function updateOutcome(next: SimulationOutcome) {
    setOutcome(next);
    if (sessionId && clientToken) {
      try {
        await apiRequest(`/sdk/sessions/${sessionId}/simulate`, {
          method: 'POST',
          clientToken,
          body: JSON.stringify({ simulation_outcome: next }),
        });
        logEvent('sandbox.outcome_changed', `MockVerificationProvider will now return "${next}".`);
      } catch (err: any) {
        notify(err.message, 'danger');
      }
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sandbox & Demo Merchant"
        description="Execute published workflows using the live EmbedKit SDK and simulate verification outcomes safely."
        actions={
          <div className="flex items-center gap-2">
            {sessionId && (
              <Button
                size="sm"
                onClick={() => {
                  setSessionId(null);
                  setClientToken(null);
                  setSessionStatus('idle');
                  setEvents([]);
                }}
              >
                Reset
              </Button>
            )}
            <AccentButton onClick={startTestSession} disabled={creating} className="h-9 text-[12px]">
              {creating ? 'Creating...' : sessionId ? 'New test session' : 'Create test session'}
            </AccentButton>
          </div>
        }
      />

      {/* Controls Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 border border-[#E5E7EB] rounded-[6px] bg-[#F7F8FA]">
        <div>
          <label className="block text-[11px] font-medium text-[#6B7280] mb-1">Published workflow</label>
          <Select value={flowId} onChange={(e) => setFlowId(e.target.value)} className="w-full h-9 text-[12px]">
            {flows.length === 0 && <option value="">No published flows</option>}
            {flows.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} (v{f.active_version_number})
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#6B7280] mb-1">Simulated verification outcome</label>
          <Select
            value={outcome}
            onChange={(e) => updateOutcome(e.target.value as SimulationOutcome)}
            className="w-full h-9 text-[12px]"
          >
            <option value="success">Simulate success</option>
            <option value="failure">Simulate failure</option>
            <option value="timeout">Simulate timeout</option>
            <option value="manual_review">Simulate manual review</option>
          </Select>
        </div>

        <div className="flex items-end justify-between gap-2 pb-1">
          <div>
            <p className="text-[11px] text-[#6B7280]">Session status</p>
            <StatusText status={sessionStatus} />
          </div>
          {flowVersion && (
            <span className="font-mono text-[12px] text-[#111827]">v{flowVersion}</span>
          )}
        </div>
      </div>

      {/* Side-by-side Merchant App Preview + Runtime Event Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 border border-[#E5E7EB] rounded-[6px] bg-[#F7F8FA] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E5E7EB] bg-white flex items-center justify-between text-[12px]">
            <span className="font-medium text-[#111827]">Demo Merchant Host</span>
            <span className="font-mono text-[11px] text-[#6B7280]">app.merchant.example/onboarding</span>
          </div>
          <div className="p-6 sm:p-8">
            {sessionId && clientToken ? (
              <EmbedKit
                sessionId={sessionId}
                clientToken={clientToken}
                environment="sandbox"
                onReady={(info) => {
                  setSessionStatus('in_progress');
                  logEvent('onReady', `Mounted ${info.mode} runtime at node "${info.nodeId}".`);
                }}
                onStepChange={(node) => {
                  setSessionStatus('in_progress');
                  logEvent('onStepChange', `Transitioned to "${node.label}" (${node.type}).`);
                }}
                onComplete={(result) => {
                  setSessionStatus(result.status);
                  logEvent('onComplete', `Session ended with status "${result.status}".`);
                }}
                onError={(err) => {
                  setSessionStatus('failed');
                  logEvent('onError', err.message);
                }}
              />
            ) : (
              <div className="py-16 text-center space-y-3">
                <p className="text-[14px] font-medium text-[#111827]">No active sandbox session</p>
                <p className="text-[13px] text-[#6B7280] max-w-sm mx-auto">
                  Create a test session to mount the EmbedKit SDK with a short-lived signed token.
                </p>
                <AccentButton onClick={startTestSession} disabled={creating || flows.length === 0}>
                  Start test session
                </AccentButton>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 border border-[#E5E7EB] rounded-[6px] bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-[#111827]">Runtime events &amp; callbacks</h2>
            <span className="text-[11px] font-mono text-[#6B7280] tabular-nums">{events.length}</span>
          </div>
          <div className="max-h-[480px] overflow-y-auto divide-y divide-[#E5E7EB]">
            {events.length === 0 ? (
              <p className="p-6 text-[12px] text-[#6B7280] text-center">
                SDK lifecycle callbacks (onReady, onStepChange, onComplete, onError) appear here.
              </p>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="p-3.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium text-[#2563EB]">{ev.event}</span>
                    <span className="text-[11px] font-mono text-[#6B7280] tabular-nums">{ev.time}</span>
                  </div>
                  <p className="mt-1 text-[#111827]">{ev.detail}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
