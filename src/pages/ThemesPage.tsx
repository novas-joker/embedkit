import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AccentButton, Button, Field, Input, PageHeader } from '../components/ui';
import { apiRequest } from '../lib/api';
import { EmbedKit } from '../sdk/EmbedKit';
import { useAppStore } from '../store/useAppStore';
import type { FlowDefinition, ThemeConfig, ThemeItem } from '../types';

const PREVIEW_DEF: FlowDefinition = {
  nodes: [
    {
      id: 'pv_start',
      type: 'start',
      label: 'Verify your identity',
      category: 'control',
      configuration: {
        welcomeTitle: 'Identity Verification',
        welcomeBody: 'Complete a quick check to activate your account securely.',
      },
      validation: {},
      position: { x: 0, y: 0 },
    },
    {
      id: 'pv_name',
      type: 'text_input',
      label: 'Full legal name',
      category: 'input',
      configuration: { fieldKey: 'full_name', placeholder: 'Hannah Lindqvist', helperText: 'Match your government ID.' },
      validation: { required: true },
      position: { x: 0, y: 0 },
    },
    {
      id: 'pv_end',
      type: 'end',
      label: 'Complete',
      category: 'control',
      configuration: { summaryTitle: 'Verification complete', summaryBody: 'Preview finished.' },
      validation: {},
      position: { x: 0, y: 0 },
    },
  ],
  edges: [
    { id: 'e1', source: 'pv_start', target: 'pv_name' },
    { id: 'e2', source: 'pv_name', target: 'pv_end' },
  ],
};

export function ThemesPage() {
  const { projectId } = useParams();
  const { selectedProjectId, notify } = useAppStore();
  const pid = projectId || selectedProjectId || 'prj_retail_kyc';

  const [themes, setThemes] = useState<ThemeItem[]>([]);
  const [selectedTheme, setSelectedTheme] = useState<ThemeItem | null>(null);
  const [draft, setDraft] = useState<ThemeConfig | null>(null);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest<{ items: ThemeItem[] }>(`/projects/${pid}/themes`)
      .then((res) => {
        setThemes(res.items);
        if (res.items[0]) {
          setSelectedTheme(res.items[0]);
          setDraft({ ...res.items[0].configuration });
        }
      })
      .catch((err) => notify(err.message, 'danger'));
  }, [pid]);

  function updateField<K extends keyof ThemeConfig>(key: K, value: ThemeConfig[K]) {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function applyPreset(mode: 'light' | 'dark') {
    if (!draft) return;
    if (mode === 'dark') {
      setDraft({
        ...draft,
        mode: 'dark',
        background: '#0F172A',
        surface: '#1E293B',
        primaryText: '#F8FAFC',
        secondaryText: '#94A3B8',
        border: '#334155',
        accent: '#3B82F6',
      });
    } else {
      setDraft({
        ...draft,
        mode: 'light',
        background: '#FFFFFF',
        surface: '#F7F8FA',
        primaryText: '#111827',
        secondaryText: '#6B7280',
        border: '#E5E7EB',
        accent: '#2563EB',
      });
    }
  }

  async function handleSave(setDefault = false) {
    if (!selectedTheme || !draft) return;
    setSaving(true);
    try {
      const updated = await apiRequest<ThemeItem>(`/themes/${selectedTheme.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          configuration: draft,
          is_default: setDefault ? true : selectedTheme.is_default,
        }),
      });
      setThemes((prev) =>
        prev.map((t) =>
          t.id === updated.id
            ? updated
            : setDefault
            ? { ...t, is_default: false }
            : t,
        ),
      );
      setSelectedTheme(updated);
      notify(`Saved theme "${updated.name}" v${updated.version}.`, 'success');
    } catch (err: any) {
      notify(err.message || 'CSS validation failed.', 'danger');
    } finally {
      setSaving(false);
    }
  }

  if (!draft) {
    return <div className="text-[13px] text-[#6B7280]">Loading Theme Studio...</div>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Theme Studio"
        description="Customize the embedded SDK appearance with CSS value sanitization and versioned JSON configs."
        actions={
          <>
            <Button size="sm" onClick={() => handleSave(true)} disabled={saving}>
              Set as default
            </Button>
            <AccentButton onClick={() => handleSave(false)} disabled={saving} className="h-8 px-3 text-[12px]">
              {saving ? 'Saving...' : 'Save theme'}
            </AccentButton>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls */}
        <div className="lg:col-span-5 border border-[#E5E7EB] rounded-[6px] p-5 space-y-5 bg-white">
          <div className="flex items-center gap-2 flex-wrap">
            {themes.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setSelectedTheme(t);
                  setDraft({ ...t.configuration });
                }}
                className={`h-8 px-3 text-[12px] font-medium rounded-[4px] border cursor-pointer ${
                  selectedTheme?.id === t.id
                    ? 'bg-[#111827] text-white border-[#111827]'
                    : 'bg-white text-[#6B7280] border-[#E5E7EB] hover:text-[#111827]'
                }`}
              >
                {t.name} {t.is_default ? '· Default' : ''}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => applyPreset('light')}>Light preset</Button>
            <Button size="sm" onClick={() => applyPreset('dark')}>Dark preset</Button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Brand name">
              <Input value={draft.brandName} onChange={(e) => updateField('brandName', e.target.value)} className="h-9" />
            </Field>
            <Field label="Logo URL (https://)">
              <Input value={draft.logoUrl} onChange={(e) => updateField('logoUrl', e.target.value)} placeholder="Optional" className="h-9" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {(
              [
                ['accent', 'Accent'],
                ['background', 'Background'],
                ['surface', 'Surface'],
                ['primaryText', 'Primary text'],
                ['border', 'Border'],
                ['accentText', 'Button text'],
              ] as Array<[keyof ThemeConfig, string]>
            ).map(([key, label]) => (
              <Field key={key} label={label}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={String(draft[key])}
                    onChange={(e) => updateField(key, e.target.value)}
                    className="h-9 w-10 border border-[#E5E7EB] rounded-[4px] cursor-pointer p-0.5 bg-white"
                  />
                  <Input
                    value={String(draft[key])}
                    onChange={(e) => updateField(key, e.target.value)}
                    className="h-9 font-mono text-[12px]"
                  />
                </div>
              </Field>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Field label="Radius (px)">
              <Input
                type="number"
                min={0}
                max={16}
                value={draft.borderRadiusPx}
                onChange={(e) => updateField('borderRadiusPx', Number(e.target.value))}
                className="h-9 font-mono"
              />
            </Field>
            <Field label="Button (px)">
              <Input
                type="number"
                min={32}
                max={56}
                value={draft.buttonHeightPx}
                onChange={(e) => updateField('buttonHeightPx', Number(e.target.value))}
                className="h-9 font-mono"
              />
            </Field>
            <Field label="Input (px)">
              <Input
                type="number"
                min={32}
                max={56}
                value={draft.inputHeightPx}
                onChange={(e) => updateField('inputHeightPx', Number(e.target.value))}
                className="h-9 font-mono"
              />
            </Field>
          </div>

          <label className="flex items-center gap-2 text-[13px] text-[#111827] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.showStepIndicator}
              onChange={(e) => updateField('showStepIndicator', e.target.checked)}
            />
            Show step progress indicator
          </label>
        </div>

        {/* Live Preview */}
        <div className="lg:col-span-7 border border-[#E5E7EB] rounded-[6px] bg-[#F7F8FA] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-medium text-[#6B7280]">Live SDK preview · v{selectedTheme?.version}</p>
            <div className="flex items-center gap-1 p-0.5 bg-white border border-[#E5E7EB] rounded-[4px]">
              {(['desktop', 'mobile'] as const).map((vp) => (
                <button
                  key={vp}
                  onClick={() => setViewport(vp)}
                  className={`h-7 px-3 text-[11px] font-medium capitalize rounded-[3px] cursor-pointer ${
                    viewport === vp ? 'bg-[#111827] text-white' : 'text-[#6B7280]'
                  }`}
                >
                  {vp}
                </button>
              ))}
            </div>
          </div>

          <div className="py-6">
            <EmbedKit
              previewDefinition={PREVIEW_DEF}
              theme={draft}
              viewport={viewport}
              environment="sandbox"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
