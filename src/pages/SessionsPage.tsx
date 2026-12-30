import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Button,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusText,
  formatDuration,
  formatRelativeDate,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { OnboardingSession } from '../types';

export function SessionsPage() {
  const { projectId } = useParams();
  const { selectedProjectId, environment, notify } = useAppStore();
  const pid = projectId || selectedProjectId || '';

  const [sessions, setSessions] = useState<OnboardingSession[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [revealPii, setRevealPii] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<any | null>(null);

  async function load() {
    setLoading(true);
    try {
      const q = new URLSearchParams({
        environment,
        status: statusFilter,
        reveal_pii: String(revealPii),
      });
      if (pid) q.set('project_id', pid);
      if (search.trim()) q.set('search', search.trim());
      const res = await apiRequest<{ items: OnboardingSession[] }>(`/sessions?${q}`);
      setSessions(res.items);
    } catch (err: any) {
      notify(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [pid, environment, statusFilter, revealPii]);

  async function openDetail(id: string) {
    try {
      const res = await apiRequest<any>(`/sessions/${id}?reveal_pii=${revealPii}`);
      setDetail(res);
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Onboarding sessions"
        description="Inspect execution history, verification attempts, uploaded document metadata, and event timelines."
        actions={
          <Button
            size="sm"
            variant={revealPii ? 'danger' : 'secondary'}
            onClick={() => {
              const next = !revealPii;
              setRevealPii(next);
              notify(next ? 'PII reveal logged to audit trail.' : 'PII masked.', next ? 'default' : 'success');
            }}
          >
            {revealPii ? 'Mask PII' : 'Reveal PII (audited)'}
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3">
        <Input
          placeholder="Search by session ID, customer, or reference..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load()}
          className="sm:max-w-sm h-9"
        />
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 text-[12px]">
          <option value="all">All statuses</option>
          <option value="created">Created</option>
          <option value="in_progress">In progress</option>
          <option value="manual_review">Manual review</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
          <option value="abandoned">Abandoned</option>
        </Select>
        <Button size="sm" className="h-9" onClick={load}>Apply</Button>
      </div>

      <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
            <tr>
              <th className="py-3 px-4 font-medium">Session ID</th>
              <th className="py-3 px-4 font-medium">Customer</th>
              <th className="py-3 px-4 font-medium">Email</th>
              <th className="py-3 px-4 font-medium">Flow ver.</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Duration</th>
              <th className="py-3 px-4 font-medium text-right">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {loading ? (
              <tr><td colSpan={7} className="py-8 text-center text-[#6B7280]">Loading sessions...</td></tr>
            ) : sessions.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-[#6B7280]">No matching onboarding sessions.</td></tr>
            ) : (
              sessions.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => openDetail(s.id)}
                  className="hover:bg-[#F7F8FA] cursor-pointer"
                >
                  <td className="py-2.5 px-4 font-mono text-[12px] text-[#2563EB]">{s.id}</td>
                  <td className="py-2.5 px-4 text-[#111827]">{s.customer_name || s.external_reference}</td>
                  <td className="py-2.5 px-4 font-mono text-[12px] text-[#6B7280]">{s.customer_email || '—'}</td>
                  <td className="py-2.5 px-4 font-mono text-[12px] text-[#6B7280]">v{s.flow_version_number}</td>
                  <td className="py-2.5 px-4"><StatusText status={s.status} /></td>
                  <td className="py-2.5 px-4 text-right font-mono text-[12px] tabular-nums text-[#6B7280]">
                    {formatDuration(s.duration_ms)}
                  </td>
                  <td className="py-2.5 px-4 text-right text-[12px] tabular-nums text-[#6B7280]">
                    {formatRelativeDate(s.created_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(detail)}
        title={detail ? `Session ${detail.session.id}` : ''}
        onClose={() => setDetail(null)}
        widthClass="max-w-2xl"
      >
        {detail && (
          <div className="space-y-6 text-[13px]">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#E5E7EB]">
              <div>
                <p className="text-[11px] text-[#6B7280]">Status</p>
                <StatusText status={detail.session.status} />
              </div>
              <div>
                <p className="text-[11px] text-[#6B7280]">Reference</p>
                <p className="font-mono text-[12px]">{detail.session.external_reference}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#6B7280]">Email</p>
                <p className="font-mono text-[12px] truncate">{detail.session.customer_email || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#6B7280]">Flow version</p>
                <p className="font-mono text-[12px]">v{detail.session.flow_version_number}</p>
              </div>
            </div>

            {detail.session.failure_reason && (
              <div className="p-3 border border-[#DC2626] rounded-[6px] text-[12px] text-[#DC2626]">
                {detail.session.failure_reason}
              </div>
            )}

            <div>
              <h3 className="text-[12px] font-semibold text-[#111827] mb-2">Verification attempts</h3>
              {detail.verifications.length === 0 ? (
                <p className="text-[12px] text-[#6B7280]">No verification attempts recorded.</p>
              ) : (
                <div className="border border-[#E5E7EB] rounded-[6px] divide-y divide-[#E5E7EB]">
                  {detail.verifications.map((v: any) => (
                    <div key={v.id} className="p-3 flex items-center justify-between gap-2 text-[12px]">
                      <div>
                        <p className="font-medium text-[#111827]">{v.verification_type}</p>
                        <p className="font-mono text-[11px] text-[#6B7280]">{v.provider} · {v.provider_reference}</p>
                      </div>
                      <div className="text-right">
                        <StatusText status={v.status} />
                        <p className="font-mono text-[11px] text-[#6B7280] tabular-nums">{v.latency_ms}ms</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-[12px] font-semibold text-[#111827] mb-2">Event timeline</h3>
              <div className="border border-[#E5E7EB] rounded-[6px] divide-y divide-[#E5E7EB] max-h-[220px] overflow-y-auto">
                {detail.events.map((ev: any) => (
                  <div key={ev.id} className="px-3 py-2 flex items-center justify-between text-[12px]">
                    <span className="font-mono text-[#111827]">{ev.event_type}</span>
                    <span className="text-[11px] text-[#6B7280] tabular-nums">{formatRelativeDate(ev.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
