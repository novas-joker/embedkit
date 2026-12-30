import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import {
  AccentButton,
  Button,
  Field,
  Input,
  Modal,
  PageHeader,
  StatusText,
  formatRelativeDate,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { WebhookDeliveryItem, WebhookEndpointItem } from '../types';

const ALL_EVENTS = [
  'session.created',
  'session.completed',
  'session.failed',
  'verification.passed',
  'verification.failed',
  'verification.manual_review',
];

export function WebhooksPage() {
  const { projectId } = useParams();
  const { selectedProjectId, notify } = useAppStore();
  const pid = projectId || selectedProjectId || 'prj_retail_kyc';

  const [endpoints, setEndpoints] = useState<WebhookEndpointItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryItem[]>([]);
  const [openCreate, setOpenCreate] = useState(false);
  const [newUrl, setNewUrl] = useState('https://api.merchant.example/webhooks/embedkit');
  const [newDesc, setNewDesc] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>(ALL_EVENTS.slice(0, 4));
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  async function loadEndpoints() {
    try {
      const res = await apiRequest<{ items: WebhookEndpointItem[] }>(`/webhooks?project_id=${pid}`);
      setEndpoints(res.items);
      if (!selectedId && res.items[0]) setSelectedId(res.items[0].id);
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function loadDeliveries(id: string) {
    try {
      const res = await apiRequest<{ items: WebhookDeliveryItem[] }>(`/webhooks/${id}/deliveries`);
      setDeliveries(res.items);
    } catch {
      setDeliveries([]);
    }
  }

  useEffect(() => {
    loadEndpoints();
  }, [pid]);

  useEffect(() => {
    if (selectedId) loadDeliveries(selectedId);
  }, [selectedId]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    try {
      const created = await apiRequest<WebhookEndpointItem>('/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          project_id: pid,
          url: newUrl,
          description: newDesc,
          event_types: selectedEvents,
        }),
      });
      setRevealedSecret(created.signing_secret_once || null);
      setOpenCreate(false);
      setNewDesc('');
      await loadEndpoints();
      setSelectedId(created.id);
      notify('Webhook endpoint created.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function handleTest(id: string) {
    try {
      await apiRequest(`/webhooks/${id}/test`, { method: 'POST' });
      await loadDeliveries(id);
      notify('Test webhook dispatched.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function handleRotate(id: string) {
    try {
      const res = await apiRequest<{ signing_secret_once: string }>(`/webhooks/${id}/rotate-secret`, { method: 'POST' });
      setRevealedSecret(res.signing_secret_once);
      notify('Signing secret rotated.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function handleToggle(ep: WebhookEndpointItem) {
    try {
      const updated = await apiRequest<WebhookEndpointItem>(`/webhooks/${ep.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !ep.is_active }),
      });
      setEndpoints((prev) => prev.map((e) => (e.id === ep.id ? { ...e, is_active: updated.is_active } : e)));
      notify(updated.is_active ? 'Endpoint enabled.' : 'Endpoint disabled.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function handleRetry(deliveryId: string) {
    try {
      await apiRequest(`/webhooks/deliveries/${deliveryId}/retry`, { method: 'POST' });
      if (selectedId) await loadDeliveries(selectedId);
      notify('Webhook delivery retried successfully.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Webhooks"
        description="Configure HMAC-SHA256 signed event notifications, rotate secrets, and retry failed deliveries."
        actions={<AccentButton onClick={() => setOpenCreate(true)}>Add endpoint</AccentButton>}
      />

      {revealedSecret && (
        <div className="p-4 border border-[#2563EB] bg-[#F7F8FA] rounded-[6px] space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold text-[#111827]">Signing secret (shown once)</p>
            <button onClick={() => setRevealedSecret(null)} className="text-[11px] text-[#6B7280] cursor-pointer">Dismiss</button>
          </div>
          <code className="block p-2.5 bg-white border border-[#E5E7EB] rounded-[4px] font-mono text-[12px] break-all">
            {revealedSecret}
          </code>
        </div>
      )}

      <div className="border border-[#E5E7EB] rounded-[6px] divide-y divide-[#E5E7EB] bg-white">
        {endpoints.length === 0 ? (
          <div className="p-8 text-center text-[13px] text-[#6B7280]">No webhook endpoints configured yet.</div>
        ) : (
          endpoints.map((ep) => (
            <div
              key={ep.id}
              onClick={() => setSelectedId(ep.id)}
              className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 cursor-pointer ${
                selectedId === ep.id ? 'bg-[#F7F8FA]' : 'hover:bg-[#F7F8FA]/60'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-mono text-[13px] font-medium text-[#111827] break-all">{ep.url}</span>
                  <StatusText status={ep.is_active ? 'active' : 'disabled'} />
                </div>
                <p className="mt-1 text-[12px] text-[#6B7280]">
                  {ep.event_types.length} events · {ep.delivery_count ?? 0} deliveries · {ep.success_rate ?? 100}% success
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                <Button size="sm" onClick={() => handleTest(ep.id)}>Send test</Button>
                <Button size="sm" onClick={() => handleRotate(ep.id)}>Rotate secret</Button>
                <Button size="sm" onClick={() => handleToggle(ep)}>{ep.is_active ? 'Disable' : 'Enable'}</Button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Deliveries table */}
      <div className="space-y-3">
        <h2 className="text-[14px] font-semibold text-[#111827]">Delivery history</h2>
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Event</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">HTTP</th>
                <th className="py-2.5 px-4 font-medium text-right">Attempts</th>
                <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                <th className="py-2.5 px-4 font-medium text-right">Time</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {deliveries.length === 0 ? (
                <tr><td colSpan={7} className="py-6 text-center text-[#6B7280]">No deliveries yet.</td></tr>
              ) : (
                deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 px-4 font-mono text-[12px] text-[#111827]">{d.event_type}</td>
                    <td className="py-2.5 px-4"><StatusText status={d.status} /></td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{d.response_status}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{d.attempt_count}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#6B7280]">{d.latency_ms}ms</td>
                    <td className="py-2.5 px-4 text-right text-[12px] text-[#6B7280]">{formatRelativeDate(d.created_at)}</td>
                    <td className="py-2.5 px-4 text-right">
                      {d.status === 'failed' && (
                        <button
                          onClick={() => handleRetry(d.id)}
                          className="text-[12px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                        >
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={openCreate} title="Add webhook endpoint" onClose={() => setOpenCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Destination URL">
            <Input type="url" required value={newUrl} onChange={(e) => setNewUrl(e.target.value)} />
          </Field>
          <Field label="Description">
            <Input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Production consumer" />
          </Field>
          <div className="space-y-2">
            <p className="text-[12px] font-medium text-[#111827]">Subscribed events</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_EVENTS.map((evt) => (
                <label key={evt} className="flex items-center gap-2 text-[12px] font-mono text-[#111827] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedEvents.includes(evt)}
                    onChange={(e) =>
                      setSelectedEvents((prev) =>
                        e.target.checked ? [...prev, evt] : prev.filter((x) => x !== evt),
                      )
                    }
                  />
                  {evt}
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" onClick={() => setOpenCreate(false)}>Cancel</Button>
            <AccentButton type="submit">Create endpoint</AccentButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
