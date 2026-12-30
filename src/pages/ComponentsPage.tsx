import { useEffect, useState, type FormEvent } from 'react';
import {
  AccentButton,
  Button,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { ComponentDefinition, NodeCategory } from '../types';

export function ComponentsPage() {
  const { notify } = useAppStore();
  const [components, setComponents] = useState<ComponentDefinition[]>([]);
  const [selected, setSelected] = useState<ComponentDefinition | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [openCreate, setOpenCreate] = useState(false);

  const [name, setName] = useState('');
  const [compType, setCompType] = useState('text_input');
  const [category, setCategory] = useState<NodeCategory>('input');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState('');
  const [schemaDraft, setSchemaDraft] = useState('');

  async function load() {
    const res = await apiRequest<{ items: ComponentDefinition[] }>('/components');
    setComponents(res.items);
    if (!selected && res.items[0]) {
      setSelected(res.items[0]);
      setSchemaDraft(JSON.stringify(res.items[0].schema, null, 2));
      setVisibility(res.items[0].conditional_visibility || '');
    }
  }

  useEffect(() => {
    load().catch((err) => notify(err.message, 'danger'));
  }, []);

  const filtered = categoryFilter === 'all' ? components : components.filter((c) => c.category === categoryFilter);

  async function handleSaveSchema() {
    if (!selected) return;
    try {
      const parsed = JSON.parse(schemaDraft);
      const updated = await apiRequest<ComponentDefinition>(`/components/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          schema: parsed,
          conditional_visibility: visibility.trim() || null,
        }),
      });
      setComponents((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setSelected(updated);
      notify(`Saved component v${updated.version}.`, 'success');
    } catch (err: any) {
      notify(err.message || 'Invalid JSON schema.', 'danger');
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    try {
      const created = await apiRequest<ComponentDefinition>('/components', {
        method: 'POST',
        body: JSON.stringify({
          name,
          component_type: compType,
          category,
          description,
          schema: { type: 'object', properties: { fieldKey: { type: 'string' } } },
        }),
      });
      setComponents((prev) => [...prev, created]);
      setSelected(created);
      setSchemaDraft(JSON.stringify(created.schema, null, 2));
      setOpenCreate(false);
      setName('');
      setDescription('');
      notify(`Component "${created.name}" registered.`, 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Component registry"
        description="Versioned onboarding field schemas, validation rules, and conditional visibility definitions."
        actions={<AccentButton onClick={() => setOpenCreate(true)}>Register component</AccentButton>}
      />

      {/* Category Filter */}
      <div className="flex items-center gap-1 p-1 bg-[#F7F8FA] border border-[#E5E7EB] rounded-[6px] w-fit flex-wrap">
        {['all', 'input', 'identity', 'consent', 'verification', 'logic'].map((cat) => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat)}
            className={`h-7 px-3 text-[12px] font-medium capitalize rounded-[4px] cursor-pointer ${
              categoryFilter === cat
                ? 'bg-white text-[#111827] border border-[#E5E7EB]'
                : 'text-[#6B7280] hover:text-[#111827] border border-transparent'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 border border-[#E5E7EB] rounded-[6px] divide-y divide-[#E5E7EB] bg-white">
          {filtered.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setSelected(c);
                setSchemaDraft(JSON.stringify(c.schema, null, 2));
                setVisibility(c.conditional_visibility || '');
              }}
              className={`w-full text-left p-4 cursor-pointer transition-colors ${
                selected?.id === c.id ? 'bg-[#F7F8FA]' : 'hover:bg-[#F7F8FA]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-semibold text-[#111827]">{c.name}</p>
                <span className="text-[11px] font-mono text-[#6B7280]">v{c.version}</span>
              </div>
              <p className="text-[12px] text-[#6B7280] mt-1">{c.description}</p>
              <p className="text-[11px] font-mono text-[#6B7280] mt-1.5">
                {c.category} · {c.component_type}
              </p>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 border border-[#E5E7EB] rounded-[6px] p-5 space-y-5 bg-white">
          {selected ? (
            <>
              <div className="pb-4 border-b border-[#E5E7EB] flex items-center justify-between">
                <div>
                  <h2 className="text-[16px] font-semibold text-[#111827]">{selected.name}</h2>
                  <p className="text-[12px] text-[#6B7280] mt-0.5">{selected.description}</p>
                </div>
                <span className="text-[12px] font-mono text-[#6B7280]">Version {selected.version}</span>
              </div>

              <Field label="Conditional visibility rule" hint='Optional expression, e.g. entity_type == "company"'>
                <Input
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  className="font-mono text-[12px]"
                  placeholder='country == "US"'
                />
              </Field>

              <Field label="JSON Input Schema">
                <textarea
                  value={schemaDraft}
                  onChange={(e) => setSchemaDraft(e.target.value)}
                  rows={12}
                  className="w-full p-3 font-mono text-[12px] bg-[#F7F8FA] text-[#111827] border border-[#E5E7EB] rounded-[6px] focus:outline-none focus:border-[#2563EB]"
                />
              </Field>

              <div className="flex justify-end">
                <Button variant="primary" onClick={handleSaveSchema}>
                  Save new version
                </Button>
              </div>
            </>
          ) : (
            <p className="text-[13px] text-[#6B7280]">Select a component to inspect its schema.</p>
          )}
        </div>
      </div>

      <Modal open={openCreate} title="Register reusable component" onClose={() => setOpenCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Component name">
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="PAN Card Number" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Select value={category} onChange={(e) => setCategory(e.target.value as NodeCategory)} className="w-full">
                <option value="input">Input</option>
                <option value="identity">Identity</option>
                <option value="consent">Consent</option>
                <option value="verification">Verification</option>
                <option value="logic">Logic</option>
              </Select>
            </Field>
            <Field label="Runtime type">
              <Select value={compType} onChange={(e) => setCompType(e.target.value)} className="w-full">
                <option value="text_input">text_input</option>
                <option value="email_input">email_input</option>
                <option value="document_upload">document_upload</option>
                <option value="privacy_consent">privacy_consent</option>
                <option value="document_verification">document_verification</option>
              </Select>
            </Field>
          </div>
          <Field label="Description">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Collect and validate tax identifier" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" onClick={() => setOpenCreate(false)}>Cancel</Button>
            <AccentButton type="submit">Register</AccentButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
