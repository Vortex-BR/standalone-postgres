import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, dataOf } from '../api/client';

export function CampaignDetail() {
  const { campaignId = '' } = useParams();
  const queryClient = useQueryClient();
  const [contact, setContact] = useState({ name: '', phone: '' });
  const [message, setMessage] = useState({ name: 'Principal', text: '' });
  const [preview, setPreview] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);

  const campaign = useQuery({
    queryKey: ['campaign', campaignId],
    queryFn: async () => dataOf<any>(await api.get(`/campaigns/${campaignId}`)),
    refetchInterval: (query) => ['running', 'paused'].includes(query.state.data?.status) ? 5000 : false,
  });
  const contacts = useQuery({
    queryKey: ['contacts', campaignId],
    queryFn: async () => dataOf<any>(await api.get(`/campaigns/${campaignId}/contacts?pageSize=100`)),
    refetchInterval: campaign.data?.status === 'running' ? 5000 : false,
  });
  const logs = useQuery({
    queryKey: ['logs', campaignId],
    queryFn: async () => dataOf<any>(await api.get(`/campaigns/${campaignId}/logs?pageSize=20`)),
    refetchInterval: campaign.data?.status === 'running' ? 5000 : false,
  });

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ['campaign', campaignId] });
    queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    queryClient.invalidateQueries({ queryKey: ['contacts', campaignId] });
    queryClient.invalidateQueries({ queryKey: ['logs', campaignId] });
  }

  const action = useMutation({
    mutationFn: (name: string) => api.post(
      `/campaigns/${campaignId}/${name}`,
      name === 'start' ? { confirmed: true } : {},
    ),
    onSuccess: refresh,
  });
  const addContact = useMutation({
    mutationFn: () => api.post(`/campaigns/${campaignId}/contacts`, contact),
    onSuccess: () => { setContact({ name: '', phone: '' }); refresh(); },
  });
  const addMessage = useMutation({
    mutationFn: () => api.post(`/campaigns/${campaignId}/messages`, { ...message, weight: 1, active: true }),
    onSuccess: () => { setMessage({ name: 'Principal', text: '' }); refresh(); },
  });

  async function previewImport() {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    const response = await api.post(`/campaigns/${campaignId}/contacts/import-preview`, form, {
      headers: { 'content-type': 'multipart/form-data' },
    });
    setPreview(dataOf(response));
  }

  async function confirmImport() {
    await api.post(`/campaigns/${campaignId}/contacts/import-confirm`, {
      batchId: preview.id,
      duplicateStrategy: 'skip',
    });
    setPreview(null);
    setFile(null);
    refresh();
  }

  async function uploadMedia(selected: File | null) {
    if (!selected) return;
    const form = new FormData();
    form.append('file', selected);
    await api.post(`/campaigns/${campaignId}/media`, form, {
      headers: { 'content-type': 'multipart/form-data' },
    });
    refresh();
  }

  if (!campaign.data) return <p>Carregando…</p>;
  const value = campaign.data;
  const progress = value.totalContacts
    ? Math.round(((value.totalSent + value.totalFailed + value.totalSkipped + value.totalInvalid + value.totalBlocked) / value.totalContacts) * 100)
    : 0;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/" className="text-slate-400">← Campanhas</Link>
        <h1 className="text-3xl font-bold">{value.name}</h1>
        <span className="uppercase text-xs rounded-full bg-slate-800 px-3 py-1">{value.status}</span>
        <div className="ml-auto flex gap-2">
          {value.status === 'ready' && <Action onClick={() => {
            if (!value.safeModeEnabled || window.confirm('Confirma o início da campanha em modo seguro?')) {
              action.mutate('start');
            }
          }}>Iniciar</Action>}
          {value.status === 'running' && <Action onClick={() => action.mutate('pause')}>Pausar</Action>}
          {value.status === 'paused' && <Action onClick={() => action.mutate('resume')}>Retomar</Action>}
          {!['completed', 'cancelled'].includes(value.status) && <Action onClick={() => action.mutate('cancel')}>Cancelar</Action>}
        </div>
      </div>

      {action.error && <ErrorMessage error={action.error} />}

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          ['Total', value.totalContacts],
          ['Pendentes', value.totalPending],
          ['Processando', value.totalProcessing],
          ['Enviados', value.totalSent],
          ['Falhas', value.totalFailed],
          ['Inválidos', value.totalInvalid],
          ['Progresso', `${progress}%`],
        ].map(([label, count]) => <div key={label} className="rounded-xl bg-slate-900 border border-slate-800 p-3"><strong className="text-xl block">{count}</strong><span className="text-xs text-slate-500">{label}</span></div>)}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Variações de mensagem">
          <form onSubmit={(event: FormEvent) => { event.preventDefault(); addMessage.mutate(); }} className="space-y-3">
            <input className="field" value={message.name} onChange={(e) => setMessage({ ...message, name: e.target.value })} placeholder="Nome" required />
            <textarea className="field min-h-28" value={message.text} onChange={(e) => setMessage({ ...message, text: e.target.value })} placeholder="Olá {name}, sua mensagem…" required />
            <button className="primary">Adicionar mensagem</button>
          </form>
          <div className="mt-4 space-y-2">{value.messages?.map((item: any) => <div key={item.id} className="rounded bg-slate-950 p-3"><strong>{item.name}</strong><p className="text-sm text-slate-400 whitespace-pre-wrap">{item.text}</p></div>)}</div>
        </Panel>

        <Panel title="Adicionar contato">
          <form onSubmit={(event: FormEvent) => { event.preventDefault(); addContact.mutate(); }} className="space-y-3">
            <input className="field" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} placeholder="Nome" required />
            <input className="field" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} placeholder="Telefone" required />
            <button className="primary">Adicionar contato</button>
          </form>
        </Panel>

        <Panel title="Importar contatos">
          <input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <button className="primary ml-3" disabled={!file} onClick={previewImport}>Gerar preview</button>
          {preview && <div className="mt-4 rounded bg-slate-950 p-3 text-sm">
            <p>Válidos: {preview.validCount} · Inválidos: {preview.invalidCount} · Duplicados: {preview.duplicateCount}</p>
            <button className="primary mt-3" onClick={confirmImport}>Confirmar importação</button>
          </div>}
        </Panel>

        <Panel title="Mídias">
          <input type="file" accept="image/*,audio/*,video/*,application/pdf" onChange={(e) => uploadMedia(e.target.files?.[0] || null)} />
          <div className="mt-4 space-y-2">{value.mediaAssets?.map((item: any) => <a className="block text-emerald-400 text-sm" key={item.id} href={item.signedUrl || '#'}>{item.originalName}</a>)}</div>
        </Panel>
      </div>

      <Panel title={`Contatos (${contacts.data?.total || 0})`}>
        <div className="overflow-auto">
          <table className="w-full text-sm"><thead><tr className="text-left text-slate-500"><th className="p-2">Nome</th><th>Telefone</th><th>Status</th><th>Tentativas</th></tr></thead>
            <tbody>{contacts.data?.items?.map((item: any) => <tr key={item.id} className="border-t border-slate-800"><td className="p-2">{item.name}</td><td>{item.phone}</td><td>{item.status}</td><td>{item.attempts}/{item.maxAttempts}</td></tr>)}</tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Logs recentes">
        <div className="space-y-2 text-sm">{logs.data?.items?.map((item: any) => <div key={item.id} className="rounded bg-slate-950 p-3"><span className="text-slate-500">{new Date(item.createdAt).toLocaleString()}</span> · {item.message}</div>)}</div>
      </Panel>
    </section>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="font-semibold text-lg mb-4">{title}</h2>{children}</div>;
}

function Action({ onClick, children }: { onClick(): void; children: ReactNode }) {
  return <button onClick={onClick} className="rounded border border-slate-700 px-3 py-2 text-sm hover:border-emerald-500">{children}</button>;
}

function ErrorMessage({ error }: { error: any }) {
  return <p className="rounded bg-red-950/50 border border-red-900 p-3 text-red-300">{error.response?.data?.message || String(error)}</p>;
}
