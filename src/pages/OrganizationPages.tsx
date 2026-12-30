import { useEffect, useState, type FormEvent } from 'react';
import {
  AccentButton,
  Button,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  formatRelativeDate,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { AuditLogItem, MemberRole } from '../types';

export function TeamPage() {
  const { user, notify } = useAppStore();
  const orgId = user?.organization?.id || '';
  const [members, setMembers] = useState<
    Array<{ id: string; full_name: string; email: string; role: MemberRole; created_at: string }>
  >([]);
  const [openInvite, setOpenInvite] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Exclude<MemberRole, 'organization_owner'>>('developer');

  async function load() {
    if (!orgId) return;
    try {
      const res = await apiRequest<{ items: typeof members }>(`/organizations/${orgId}/members`);
      setMembers(res.items);
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  useEffect(() => {
    load();
  }, [orgId]);

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest(`/organizations/${orgId}/members`, {
        method: 'POST',
        body: JSON.stringify({ full_name: fullName, email, role }),
      });
      setOpenInvite(false);
      setFullName('');
      setEmail('');
      await load();
      notify('Team member invited.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team & permissions"
        description="Role-based access control across organization owners, admins, developers, and designers."
        actions={<AccentButton onClick={() => setOpenInvite(true)}>Invite member</AccentButton>}
      />

      <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
            <tr>
              <th className="py-3 px-4 font-medium">Name</th>
              <th className="py-3 px-4 font-medium">Email</th>
              <th className="py-3 px-4 font-medium">Role</th>
              <th className="py-3 px-4 font-medium text-right">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="py-2.5 px-4 font-medium text-[#111827]">{m.full_name}</td>
                <td className="py-2.5 px-4 font-mono text-[12px] text-[#6B7280]">{m.email}</td>
                <td className="py-2.5 px-4 capitalize text-[#111827]">{m.role.replaceAll('_', ' ')}</td>
                <td className="py-2.5 px-4 text-right text-[12px] text-[#6B7280]">{formatRelativeDate(m.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={openInvite} title="Invite team member" onClose={() => setOpenInvite(false)}>
        <form onSubmit={handleInvite} className="space-y-4">
          <Field label="Full name">
            <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Rivera" />
          </Field>
          <Field label="Email">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@company.com" />
          </Field>
          <Field label="Role">
            <Select value={role} onChange={(e) => setRole(e.target.value as any)} className="w-full">
              <option value="admin">Admin</option>
              <option value="developer">Developer</option>
              <option value="designer">Designer</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" onClick={() => setOpenInvite(false)}>Cancel</Button>
            <AccentButton type="submit">Send invite</AccentButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function SettingsPage() {
  const { user, notify } = useAppStore();
  const org = user?.organization;
  const [name, setName] = useState(org?.name || '');
  const [retention, setRetention] = useState(org?.data_retention_days || 90);
  const [retries, setRetries] = useState(org?.webhook_retries_max || 5);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!org?.id) return;
    setName(org.name);
    setRetention(org.data_retention_days);
    setRetries(org.webhook_retries_max);
    apiRequest<{ items: AuditLogItem[] }>(`/organizations/${org.id}/audit-logs`)
      .then((res) => setLogs(res.items))
      .catch(() => {});
  }, [org?.id]);

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    if (!org?.id) return;
    setSaving(true);
    try {
      await apiRequest(`/organizations/${org.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          data_retention_days: Number(retention),
          webhook_retries_max: Number(retries),
        }),
      });
      notify('Organization settings updated.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Organization settings"
        description="Manage tenant identity, document retention policy, webhook retries, and security audit trail."
      />

      <form onSubmit={saveSettings} className="max-w-xl border border-[#E5E7EB] rounded-[6px] p-6 space-y-4 bg-white">
        <Field label="Organization name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Document retention (days)">
            <Input type="number" min={7} max={3650} value={retention} onChange={(e) => setRetention(Number(e.target.value))} />
          </Field>
          <Field label="Max webhook retries">
            <Input type="number" min={1} max={10} value={retries} onChange={(e) => setRetries(Number(e.target.value))} />
          </Field>
        </div>
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save settings'}
        </Button>
      </form>

      <div className="space-y-3">
        <h2 className="text-[14px] font-semibold text-[#111827]">Audit trail</h2>
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 px-4 font-medium">Actor</th>
                <th className="py-2.5 px-4 font-medium">Resource</th>
                <th className="py-2.5 px-4 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 font-mono text-[12px] text-[#111827]">{log.action}</td>
                  <td className="py-2.5 px-4 text-[12px] text-[#6B7280]">{log.actor_email}</td>
                  <td className="py-2.5 px-4 font-mono text-[12px] text-[#6B7280]">
                    {log.resource_type} · {log.resource_id}
                  </td>
                  <td className="py-2.5 px-4 text-right text-[12px] text-[#6B7280]">
                    {formatRelativeDate(log.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
