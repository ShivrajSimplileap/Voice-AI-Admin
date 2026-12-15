import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  BellRing,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ConciergeBell,
  Copy,
  GripVertical,
  Headset,
  LayoutTemplate,
  Megaphone,
  PackageCheck,
  Pencil,
  Plus,
  Rocket,
  ShoppingCart,
  Sparkles,
  Target,
  Trash2,
  UserSearch,
  type LucideIcon,
} from 'lucide-react';
import { api, TEMPLATE_ICONS, type AgentTemplate, type AgentTemplateInput, type CanvasSection, type TemplateIcon } from '../api';
import { useTitle } from '../router';
import { useAdmin } from '../session';
import { Alert, Badge, Button, Card, Confirm, Modal, PageHeader, SelectField, TextField, Toggle, cx, timeAgo } from '../components/ui';
import { Toast } from '../components/Toast';
import { Loaded, useLoad } from '../components/data';

/**
 * Agent templates: the ready-made agents the CRM offers under Agents → Templates. Published ones
 * show there in this order. An agent made from a template gets a copy, so editing a template here
 * changes only agents made from it afterwards.
 */

const ICONS: Record<TemplateIcon, LucideIcon> = {
  generic: Sparkles,
  recruit: UserSearch,
  qualify: Target,
  onboard: Rocket,
  cart: ShoppingCart,
  support: Headset,
  reminder: BellRing,
  announce: Megaphone,
  frontdesk: ConciergeBell,
  survey: ClipboardList,
  cod: PackageCheck,
};
const ICON_LABEL: Record<TemplateIcon, string> = {
  generic: 'General',
  recruit: 'Recruitment',
  qualify: 'Lead qualification',
  onboard: 'Onboarding',
  cart: 'Shopping cart',
  support: 'Support',
  reminder: 'Reminder',
  announce: 'Announcement',
  frontdesk: 'Front desk',
  survey: 'Survey',
  cod: 'Order / COD',
};

/** What the four standard sections are for (shown under each heading). */
const SECTION_HINTS: Record<string, string> = {
  identity: 'Who the agent is, how they sound, what they’re trying to achieve, and the lines they must never cross.',
  starter: 'The opening line after the greeting: introduce the call and confirm it’s the right person.',
  flow: 'Each step of the call in order: what the agent asks and where the conversation goes based on each answer.',
  closing: 'How the agent wraps up: what it confirms, the next step, and how it says goodbye.',
};

const VARIABLES = ['first_name', 'last_name', 'name', 'lead_company', 'phone', 'email', 'agent_name', 'company_name', 'today', 'time_now'];
const VARIABLE = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]{0,39})\s*\}\}/g;
const variablesIn = (...texts: string[]) => [...new Set(texts.flatMap((t) => [...t.matchAll(VARIABLE)].map((m) => m[1].toLowerCase())))];

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const blank = (): AgentTemplateInput => ({
  label: '',
  description: '',
  icon: 'generic',
  published: false,
  agent: {
    name: '',
    title: '',
    persona: '',
    introduction: 'Say you are {{agent_name}} from {{company_name}}.',
    welcomeMessage: '',
    canvas: [
      { id: 'identity', title: 'Identity and Demeanour', body: '' },
      { id: 'starter', title: 'Conversation Starter', body: '' },
      { id: 'flow', title: 'Conversation Flow', body: '' },
      { id: 'closing', title: 'Closing', body: '' },
    ],
  },
});

const inputOf = (t: AgentTemplate): AgentTemplateInput => ({
  label: t.label,
  description: t.description,
  icon: t.icon,
  published: t.published,
  agent: structuredClone(t.agent),
});

/** The card as workspaces see it in the CRM. */
function CrmCard({ label, description, icon }: { label: string; description: string; icon: TemplateIcon }) {
  const Icon = ICONS[icon] ?? Sparkles;
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3">
      <span className="grid size-[34px] shrink-0 place-items-center rounded-[11px] bg-accent-soft text-accent">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-[13.5px] font-semibold text-ink">{label || 'Template name'}</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{description || 'A one-line description of what the agent does.'}</span>
      </span>
    </div>
  );
}

export function TemplatesPage() {
  useTitle('Agent templates');
  const canAct = useAdmin().role !== 'viewer';
  const state = useLoad(() => api.agentTemplates(), []);
  const [notice, setNotice] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [editing, setEditing] = useState<AgentTemplate | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AgentTemplate | null>(null);
  // The list as shown, so a drag reorders it at once; saved when the drag ends.
  const [order, setOrder] = useState<AgentTemplate[]>([]);
  const dragId = useRef<string | null>(null);
  useEffect(() => {
    if (state.data) setOrder(state.data.data);
  }, [state.data]);

  const fail = (err: unknown) => setNotice({ tone: 'bad', text: err instanceof Error ? err.message : 'Something went wrong.' });

  const saveOrder = async (list: AgentTemplate[]) => {
    try {
      await api.reorderAgentTemplates(list.map((t) => t.id));
      setNotice({ tone: 'good', text: 'Order saved. The CRM shows the templates in this order.' });
    } catch (err) {
      fail(err);
      void state.reload();
    }
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [t] = next.splice(from, 1);
    next.splice(to, 0, t);
    setOrder(next);
    return next;
  };

  const togglePublished = async (t: AgentTemplate) => {
    try {
      const updated = await api.updateAgentTemplate(t.id, { published: !t.published });
      setOrder((list) => list.map((x) => (x.id === t.id ? updated : x)));
      setNotice({ tone: 'good', text: updated.published ? `“${t.label}” is now in the CRM.` : `“${t.label}” is hidden from the CRM.` });
    } catch (err) {
      fail(err);
    }
  };

  const duplicate = async (t: AgentTemplate) => {
    try {
      const copy = await api.duplicateAgentTemplate(t.id);
      setOrder((list) => [...list, copy]);
      setNotice({ tone: 'good', text: `Made “${copy.label}”. It’s unpublished until you publish it.` });
    } catch (err) {
      fail(err);
    }
  };

  const published = order.filter((t) => t.published).length;

  return (
    <>
      <PageHeader
        title="Agent templates"
        subtitle="The ready-made agents workspaces pick from in the CRM (Agents → Templates). Published ones show there in this order. Changes apply to agents made afterwards; existing agents keep their own copy."
        actions={
          canAct ? (
            <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
              New template
            </Button>
          ) : null
        }
      />
      {notice ? (
        <Toast tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}

      <Loaded state={state}>
        {(data) => (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
              <span>
                <strong className="text-ink">{order.length}</strong> template{order.length === 1 ? '' : 's'}
              </span>
              <span>
                <strong className="text-ink">{published}</strong> published in the CRM
              </span>
              {canAct && order.length > 1 ? <span>Drag to reorder</span> : null}
            </div>
            {!order.length ? (
              <Card className="grid justify-items-center gap-2 p-10 text-center">
                <LayoutTemplate className="size-6 text-muted" />
                <p className="font-semibold">No templates yet</p>
                <p className="max-w-md text-sm text-muted">Workspaces only see Build from scratch until you add one.</p>
              </Card>
            ) : (
              <Card className="divide-y divide-line/70">
                {order.map((t, i) => {
                  const Icon = ICONS[t.icon] ?? Sparkles;
                  const sections = t.agent.canvas.filter((s) => s.body.trim()).length;
                  const vars = variablesIn(t.agent.welcomeMessage, ...t.agent.canvas.map((s) => s.body)).length;
                  return (
                    <div
                      key={t.id}
                      draggable={canAct}
                      onDragStart={(e: DragEvent) => {
                        dragId.current = t.id;
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e: DragEvent) => {
                        if (!dragId.current || dragId.current === t.id) return;
                        e.preventDefault();
                        const from = order.findIndex((x) => x.id === dragId.current);
                        move(from, i);
                      }}
                      onDragEnd={() => {
                        if (dragId.current) void saveOrder(order);
                        dragId.current = null;
                      }}
                      className={cx('flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-soft/60', !t.published && 'opacity-75')}
                    >
                      {canAct ? (
                        <span className="flex shrink-0 items-center text-muted-2">
                          <GripVertical className="size-4 cursor-grab" aria-hidden />
                          <span className="flex flex-col">
                            <button
                              type="button"
                              className="grid size-5 place-items-center rounded hover:bg-soft hover:text-ink disabled:opacity-30"
                              disabled={i === 0}
                              onClick={() => {
                                const next = move(i, i - 1);
                                if (next) void saveOrder(next);
                              }}
                              aria-label={`Move ${t.label} up`}
                            >
                              <ChevronUp className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              className="grid size-5 place-items-center rounded hover:bg-soft hover:text-ink disabled:opacity-30"
                              disabled={i === order.length - 1}
                              onClick={() => {
                                const next = move(i, i + 1);
                                if (next) void saveOrder(next);
                              }}
                              aria-label={`Move ${t.label} down`}
                            >
                              <ChevronDown className="size-3.5" />
                            </button>
                          </span>
                        </span>
                      ) : null}
                      <span className="w-6 shrink-0 text-center text-[12px] font-bold text-muted-2 tabular-nums">{i + 1}</span>
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                        <Icon className="size-[18px]" />
                      </span>
                      <div className="min-w-[200px] flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{t.label}</span>
                          {t.published ? <Badge tone="good">Published</Badge> : <Badge>Hidden</Badge>}
                        </div>
                        <p className="mt-0.5 text-[13px] text-muted">{t.description || 'No description'}</p>
                      </div>
                      <div className="hidden w-48 shrink-0 text-[12.5px] text-muted lg:block">
                        <div>
                          Agent <span className="font-semibold text-ink-2">{t.agent.name}</span>
                          {t.agent.title ? ` · ${t.agent.title}` : ''}
                        </div>
                        <div>
                          {sections} section{sections === 1 ? '' : 's'} · {vars} variable{vars === 1 ? '' : 's'}
                        </div>
                      </div>
                      <div className="hidden w-36 shrink-0 text-[12.5px] text-muted md:block">
                        Updated {timeAgo(t.updatedAt)}
                        {t.updatedByName ? <div className="truncate">by {t.updatedByName}</div> : null}
                      </div>
                      {canAct ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={t.published}
                            aria-label={t.published ? `Hide ${t.label} from the CRM` : `Publish ${t.label} in the CRM`}
                            title={t.published ? 'Published: click to hide from the CRM' : 'Hidden: click to publish in the CRM'}
                            onClick={() => void togglePublished(t)}
                            className={cx('relative mr-2 h-6 w-11 rounded-full transition', t.published ? 'bg-good' : 'bg-line')}
                          >
                            <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', t.published ? 'left-[22px]' : 'left-0.5')} />
                          </button>
                          <Button size="sm" variant="soft" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(t)}>
                            Edit
                          </Button>
                          <button type="button" className="grid size-8 place-items-center rounded-full text-muted hover:bg-soft hover:text-ink" title="Duplicate" aria-label={`Duplicate ${t.label}`} onClick={() => void duplicate(t)}>
                            <Copy className="size-4" />
                          </button>
                          <button type="button" className="grid size-8 place-items-center rounded-full text-muted hover:bg-bad-soft hover:text-bad" title="Delete" aria-label={`Delete ${t.label}`} onClick={() => setDeleting(t)}>
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      ) : (
                        <Button size="sm" variant="soft" onClick={() => setEditing(t)}>
                          View
                        </Button>
                      )}
                    </div>
                  );
                })}
              </Card>
            )}

            {editing ? (
              <TemplateEditor
                template={editing === 'new' ? null : editing}
                personas={data.personas}
                readOnly={!canAct}
                onClose={() => setEditing(null)}
                onSaved={(saved, created) => {
                  setOrder((list) => (created ? [...list, saved] : list.map((x) => (x.id === saved.id ? saved : x))));
                  setEditing(null);
                  setNotice({ tone: 'good', text: created ? `Created “${saved.label}”.` : `Saved “${saved.label}”. New agents made from it get the changes.` });
                }}
              />
            ) : null}
          </>
        )}
      </Loaded>

      {deleting ? (
        <Confirm
          title={`Delete “${deleting.label}”?`}
          body="It disappears from the CRM’s templates. Agents already made from it keep working; they have their own copy."
          confirmLabel="Delete template"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.deleteAgentTemplate(deleting.id);
            setOrder((list) => list.filter((x) => x.id !== deleting.id));
            setNotice({ tone: 'good', text: `Deleted “${deleting.label}”.` });
          }}
        />
      ) : null}
    </>
  );
}

const areaClass =
  'w-full rounded-2xl bg-soft px-4 py-3 text-sm leading-relaxed text-ink placeholder:text-muted-2 outline-none ring-1 ring-transparent transition focus:bg-white focus:ring-blue/60';

function TemplateEditor({
  template,
  personas,
  readOnly,
  onClose,
  onSaved,
}: {
  template: AgentTemplate | null;
  personas: { id: string; label: string }[];
  readOnly: boolean;
  onClose: () => void;
  onSaved: (t: AgentTemplate, created: boolean) => void;
}) {
  const [form, setForm] = useState<AgentTemplateInput>(() => (template ? inputOf(template) : blank()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const focused = useRef<{ el: HTMLInputElement | HTMLTextAreaElement; apply: (v: string) => void } | null>(null);

  const setAgent = (patch: Partial<AgentTemplateInput['agent']>) => setForm((f) => ({ ...f, agent: { ...f.agent, ...patch } }));
  const setSection = (id: string, patch: Partial<CanvasSection>) => setAgent({ canvas: form.agent.canvas.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const moveSection = (i: number, by: -1 | 1) => {
    const next = [...form.agent.canvas];
    const [s] = next.splice(i, 1);
    next.splice(i + by, 0, s);
    setAgent({ canvas: next });
  };
  const used = useMemo(() => variablesIn(form.agent.welcomeMessage, form.agent.introduction, ...form.agent.canvas.map((s) => s.body)), [form.agent]);
  const tokens = Math.ceil((form.agent.welcomeMessage.length + form.agent.canvas.reduce((n, s) => n + s.title.length + s.body.length + 4, 0)) / 4);

  const insertVariable = (key: string) => {
    const target = focused.current;
    if (!target?.el.isConnected) {
      setError('Click into the welcome message or a section first, then pick a variable.');
      return;
    }
    setError(null);
    const { el } = target;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const text = `{{${key}}}`;
    target.apply(el.value.slice(0, start) + text + el.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = template ? await api.updateAgentTemplate(template.id, form) : await api.createAgentTemplate(form);
      onSaved(saved, !template);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save the template.');
      setBusy(false);
    }
  };

  return (
    <Modal
      size="xl"
      title={readOnly ? form.label : template ? `Edit “${template.label}”` : 'New template'}
      subtitle="What a workspace’s new agent starts with. They can change everything in Train me."
      onClose={onClose}
      footer={
        readOnly ? (
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <span className="mr-auto text-[12.5px] text-muted">≈ {tokens.toLocaleString('en-IN')} tokens of instructions</span>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="accent" busy={busy} onClick={() => void save()}>
              {template ? 'Save template' : 'Create template'}
            </Button>
          </>
        )
      }
    >
      <fieldset disabled={readOnly} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-6">
          {error ? <Alert>{error}</Alert> : null}

          <section className="space-y-3">
            <h3 className="text-[13px] font-bold tracking-wide text-muted uppercase">In the CRM</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Template name" value={form.label} maxLength={60} placeholder="e.g. COD Confirmation Agent" onChange={(e) => setForm({ ...form, label: e.target.value })} />
              <TextField
                label="Description"
                value={form.description}
                maxLength={200}
                placeholder="One line on what the agent does"
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div>
              <div className="mb-1.5 text-[13px] font-semibold text-ink-2">Icon</div>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Icon">
                {TEMPLATE_ICONS.map((key) => {
                  const Icon = ICONS[key];
                  const on = form.icon === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      title={ICON_LABEL[key]}
                      aria-label={ICON_LABEL[key]}
                      onClick={() => setForm({ ...form, icon: key })}
                      className={cx('grid size-10 place-items-center rounded-xl transition', on ? 'bg-accent text-white shadow-[0_6px_14px_-6px_rgba(255,77,45,0.7)]' : 'bg-soft text-ink-2 hover:bg-line/70')}
                    >
                      <Icon className="size-[18px]" />
                    </button>
                  );
                })}
              </div>
            </div>
            <Toggle label="Published" hint="Workspaces see it under Agents → Templates" checked={form.published} onChange={(published) => setForm({ ...form, published })} />
          </section>

          <section className="space-y-3">
            <h3 className="text-[13px] font-bold tracking-wide text-muted uppercase">The agent</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField label="Agent name" value={form.agent.name} maxLength={100} placeholder="e.g. Neha" onChange={(e) => setAgent({ name: e.target.value })} />
              <TextField label="Role" value={form.agent.title} maxLength={100} placeholder="e.g. Order confirmation" onChange={(e) => setAgent({ title: e.target.value })} />
              <SelectField
                label="Persona"
                value={form.agent.persona}
                onChange={(persona) => setAgent({ persona })}
                options={[{ value: '', label: 'None' }, ...personas.map((p) => ({ value: p.id, label: p.label }))]}
              />
            </div>
            <label className="block space-y-1.5">
              <span className="block text-[13px] font-semibold text-ink-2">Introduction</span>
              <textarea
                className={areaClass}
                rows={2}
                maxLength={1000}
                value={form.agent.introduction}
                placeholder="What the agent says when asked who it is."
                onFocus={(e) => (focused.current = { el: e.currentTarget, apply: (v) => setAgent({ introduction: v }) })}
                onChange={(e) => setAgent({ introduction: e.target.value })}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="block text-[13px] font-semibold text-ink-2">Welcome message</span>
              <input
                className={cx(areaClass, 'h-11 py-0')}
                maxLength={500}
                value={form.agent.welcomeMessage}
                placeholder="Hi {{first_name}}, this is {{agent_name}} from {{company_name}}."
                onFocus={(e) => (focused.current = { el: e.currentTarget, apply: (v) => setAgent({ welcomeMessage: v }) })}
                onChange={(e) => setAgent({ welcomeMessage: e.target.value })}
              />
              <span className="block text-[12.5px] text-muted">Said word for word when the call connects. Leave empty for a greeting in the agent’s own words.</span>
            </label>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="text-[13px] font-bold tracking-wide text-muted uppercase">Canvas</h3>
              <span className="text-[12.5px] text-muted">The agent’s instructions, section by section</span>
            </div>
            <ol className="space-y-2">
              {form.agent.canvas.map((s, i) => (
                <li key={s.id} className="rounded-2xl border border-line bg-surface p-3 focus-within:border-accent/50 focus-within:shadow-[0_0_0_3px_rgba(255,77,45,0.08)]">
                  <div className="flex items-center gap-2">
                    <span className="w-6 text-center text-[11px] font-bold text-muted-2 tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                    <input
                      className="h-9 min-w-0 flex-1 rounded-xl px-2 text-[14.5px] font-bold text-ink outline-none ring-1 ring-transparent hover:ring-line focus:bg-soft focus:ring-accent/40"
                      value={s.title}
                      maxLength={80}
                      aria-label="Section heading"
                      onChange={(e) => setSection(s.id, { title: e.target.value })}
                    />
                    <button type="button" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink disabled:opacity-30" disabled={i === 0} onClick={() => moveSection(i, -1)} aria-label={`Move ${s.title} up`}>
                      <ChevronUp className="size-4" />
                    </button>
                    <button
                      type="button"
                      className="grid size-8 place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink disabled:opacity-30"
                      disabled={i === form.agent.canvas.length - 1}
                      onClick={() => moveSection(i, 1)}
                      aria-label={`Move ${s.title} down`}
                    >
                      <ChevronDown className="size-4" />
                    </button>
                    <button
                      type="button"
                      className="grid size-8 place-items-center rounded-lg text-muted hover:bg-bad-soft hover:text-bad"
                      onClick={() => setAgent({ canvas: form.agent.canvas.filter((x) => x.id !== s.id) })}
                      aria-label={`Remove ${s.title}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  {SECTION_HINTS[s.id] ? <p className="mt-1 ml-8 text-[12.5px] text-muted">{SECTION_HINTS[s.id]}</p> : null}
                  <textarea
                    className={cx(areaClass, 'mt-2 font-[inherit]')}
                    rows={Math.min(12, Math.max(4, s.body.split('\n').length + 1))}
                    maxLength={8000}
                    value={s.body}
                    placeholder="Write it in plain words. Use - for lists and {{variables}} for details from the lead."
                    onFocus={(e) => (focused.current = { el: e.currentTarget, apply: (v) => setSection(s.id, { body: v }) })}
                    onChange={(e) => setSection(s.id, { body: e.target.value })}
                  />
                </li>
              ))}
            </ol>
            <button
              type="button"
              disabled={form.agent.canvas.length >= 20}
              onClick={() => setAgent({ canvas: [...form.agent.canvas, { id: newId(), title: 'New section', body: '' }] })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-muted-2 px-3.5 py-2 text-[13px] font-semibold text-ink-2 hover:border-accent hover:text-accent"
            >
              <Plus className="size-4" /> Add section
            </button>
          </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-0 lg:self-start">
          <div>
            <h3 className="mb-2 text-[13px] font-bold tracking-wide text-muted uppercase">Preview in the CRM</h3>
            <div className="rounded-2xl bg-soft p-3">
              <CrmCard label={form.label} description={form.description} icon={form.icon} />
            </div>
          </div>
          <div>
            <h3 className="mb-1 text-[13px] font-bold tracking-wide text-muted uppercase">Variables</h3>
            <p className="mb-2 text-[12.5px] text-muted">Click to insert at the cursor. On calls they’re filled from the lead; any lead CSV column works too, e.g. {'{{order_id}}'}.</p>
            <div className="flex flex-wrap gap-1.5">
              {VARIABLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => insertVariable(v)}
                  className="rounded-lg border border-line bg-surface px-2 py-1 font-mono text-[12px] text-ink-2 hover:border-blue hover:text-blue"
                >
                  {v}
                </button>
              ))}
            </div>
            {used.length ? (
              <div className="mt-3">
                <div className="mb-1 text-[12.5px] font-semibold text-ink-2">Used in this template</div>
                <div className="flex flex-wrap gap-1">
                  {used.map((v) => (
                    <span key={v} className="rounded-md bg-blue-soft px-1.5 py-0.5 font-mono text-[11.5px] text-navy">{`{{${v}}}`}</span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </aside>
      </fieldset>
    </Modal>
  );
}
