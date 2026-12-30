import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AccentButton,
  Button,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  StatusText,
  formatRelativeDate,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { FlowItem } from '../types';

export function FlowsPage() {
  const { projectId } = useParams();
  const { selectedProjectId, notify } = useAppStore();
  const navigate = useNavigate();
  const pid = projectId || selectedProjectId || 'prj_retail_kyc';

  const [flows, setFlows] = useState<FlowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [openCreate, setOpenCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: FlowItem[] }>(`/projects/${pid}/flows`);
      setFlows(res.items);
    } catch (err: any) {
      notify(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [pid]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    try {
      const created = await apiRequest<FlowItem>(`/projects/${pid}/flows`, {
        method: 'POST',
        body: JSON.stringify({ name, description }),
      });
      setOpenCreate(false);
      setName('');
      setDescription('');
      navigate(`/projects/${pid}/flows/${created.id}/builder`);
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Onboarding flows"
        description="Design visual KYC/KYB DAG workflows, validate topology, and publish immutable versions."
        actions={<AccentButton onClick={() => setOpenCreate(true)}>Create flow</AccentButton>}
      />

      {loading ? (
        <div className="text-[13px] text-[#6B7280]">Loading flows...</div>
      ) : flows.length === 0 ? (
        <EmptyState
          title="No flows yet"
          description="Create your first onboarding workflow to open the visual editor."
          action={<AccentButton onClick={() => setOpenCreate(true)}>Create flow</AccentButton>}
        />
      ) : (
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
              <tr>
                <th className="py-3 px-4 font-medium">Flow name</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Published ver.</th>
                <th className="py-3 px-4 font-medium text-right">Nodes</th>
                <th className="py-3 px-4 font-medium text-right">Updated</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {flows.map((f) => (
                <tr key={f.id} className="hover:bg-[#F7F8FA]">
                  <td className="py-3 px-4">
                    <Link
                      to={`/projects/${pid}/flows/${f.id}/builder`}
                      className="font-medium text-[#111827] hover:text-[#2563EB]"
                    >
                      {f.name}
                    </Link>
                    <p className="text-[12px] text-[#6B7280] mt-0.5 truncate max-w-md">{f.description || '—'}</p>
                  </td>
                  <td className="py-3 px-4"><StatusText status={f.status} /></td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">
                    {f.active_version_number ? `v${f.active_version_number}` : 'Draft'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6B7280]">
                    {f.node_count ?? f.draft_definition.nodes.length}
                  </td>
                  <td className="py-3 px-4 text-right text-[12px] text-[#6B7280] tabular-nums">
                    {formatRelativeDate(f.updated_at)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Link
                      to={`/projects/${pid}/flows/${f.id}/builder`}
                      className="text-[12px] font-medium text-[#2563EB] hover:underline"
                    >
                      Open builder
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={openCreate} title="Create workflow" onClose={() => setOpenCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Flow name">
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="EU Individual KYC" />
          </Field>
          <Field label="Description">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Passport and liveness verification workflow" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" onClick={() => setOpenCreate(false)}>Cancel</Button>
            <AccentButton type="submit">Create and edit</AccentButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
