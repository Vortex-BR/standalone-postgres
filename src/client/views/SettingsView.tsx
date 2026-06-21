import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { api, dataOf } from '../api/client';
import { useAuth } from '../contexts/AuthContext';

export function SettingsView() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [global, setGlobal] = useState<any>({
    evolutionBaseUrl: '',
    evolutionApiKey: '',
    n8nWebhookBaseUrl: '',
    n8nApiKey: '',
    automationToken: '',
    defaultMinSec: 75,
    defaultMaxSec: 120,
    defaultMaxAttempts: 3,
  });
  const [config, setConfig] = useState<any>({
    workflowId: '',
    webhookPath: '',
    resolvedWebhookUrl: '',
    evolutionInstance: '',
  });
  const globalQuery = useQuery({
    queryKey: ['global-settings'],
    queryFn: async () => dataOf<any>(await api.get('/settings/global')),
    enabled: user?.role === 'admin',
  });
  const configQuery = useQuery({
    queryKey: ['user-config'],
    queryFn: async () => dataOf<any>(await api.get('/settings/user-config')),
  });
  useEffect(() => { if (globalQuery.data) setGlobal((current: any) => ({ ...current, ...globalQuery.data })); }, [globalQuery.data]);
  useEffect(() => { if (configQuery.data) setConfig((current: any) => ({ ...current, ...configQuery.data })); }, [configQuery.data]);

  async function saveGlobal(event: FormEvent) {
    event.preventDefault();
    const payload = Object.fromEntries(Object.entries(global).filter(([, value]) => value !== ''));
    await api.post('/settings/global', payload);
    queryClient.invalidateQueries({ queryKey: ['global-settings'] });
  }
  async function saveConfig(event: FormEvent) {
    event.preventDefault();
    await api.post('/settings/user-config', Object.fromEntries(Object.entries(config).map(([key, value]) => [key, value || null])));
    queryClient.invalidateQueries({ queryKey: ['user-config'] });
  }

  return <section className="space-y-6">
    <div><h1 className="text-3xl font-bold">Configurações</h1><p className="text-slate-400">Integrações e execução por usuário.</p></div>
    {user?.role === 'admin' && <Form title="Configurações globais" onSubmit={saveGlobal}>
      <Field label="Evolution API URL" value={global.evolutionBaseUrl || ''} onChange={(value) => setGlobal({ ...global, evolutionBaseUrl: value })} />
      <Field label="Evolution API Key" type="password" value={global.evolutionApiKey || ''} placeholder={global.hasEvolutionApiKey ? 'Configurada — deixe vazio para manter' : ''} onChange={(value) => setGlobal({ ...global, evolutionApiKey: value })} />
      <Field label="n8n Webhook Base" value={global.n8nWebhookBaseUrl || ''} onChange={(value) => setGlobal({ ...global, n8nWebhookBaseUrl: value })} />
      <Field label="n8n API Key" type="password" value={global.n8nApiKey || ''} placeholder={global.hasN8nApiKey ? 'Configurada — deixe vazio para manter' : ''} onChange={(value) => setGlobal({ ...global, n8nApiKey: value })} />
      <Field label="Automation Token" type="password" value={global.automationToken || ''} placeholder={global.hasAutomationToken ? 'Configurado — deixe vazio para manter' : ''} onChange={(value) => setGlobal({ ...global, automationToken: value })} />
      <div className="grid grid-cols-3 gap-3">
        <Field label="Intervalo mínimo" type="number" value={global.defaultMinSec} onChange={(value) => setGlobal({ ...global, defaultMinSec: Number(value) })} />
        <Field label="Intervalo máximo" type="number" value={global.defaultMaxSec} onChange={(value) => setGlobal({ ...global, defaultMaxSec: Number(value) })} />
        <Field label="Tentativas" type="number" value={global.defaultMaxAttempts} onChange={(value) => setGlobal({ ...global, defaultMaxAttempts: Number(value) })} />
      </div>
    </Form>}
    <Form title="Configuração do usuário" onSubmit={saveConfig}>
      <Field label="Workflow ID" value={config.workflowId || ''} onChange={(value) => setConfig({ ...config, workflowId: value })} />
      <Field label="Webhook Path" value={config.webhookPath || ''} onChange={(value) => setConfig({ ...config, webhookPath: value })} />
      <Field label="Webhook URL resolvida (opcional)" value={config.resolvedWebhookUrl || ''} onChange={(value) => setConfig({ ...config, resolvedWebhookUrl: value })} />
      <Field label="Instância Evolution" value={config.evolutionInstance || ''} onChange={(value) => setConfig({ ...config, evolutionInstance: value })} />
    </Form>
  </section>;
}

function Form({ title, onSubmit, children }: { title: string; onSubmit(event: FormEvent): void; children: ReactNode }) {
  return <form onSubmit={onSubmit} className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4"><h2 className="text-xl font-semibold">{title}</h2>{children}<button className="primary">Salvar</button></form>;
}
function Field({ label, value, onChange, type = 'text', placeholder = '' }: { label: string; value: any; onChange(value: string): void; type?: string; placeholder?: string }) {
  return <label className="block text-sm">{label}<input className="field mt-1" type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></label>;
}
