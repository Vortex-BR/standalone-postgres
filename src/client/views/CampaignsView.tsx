import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, dataOf } from '../api/client';

export function CampaignsView() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const campaigns = useQuery({
    queryKey: ['campaigns'],
    queryFn: async () => dataOf<any>(await api.get('/campaigns')),
  });
  const create = useMutation({
    mutationFn: async () => dataOf(await api.post('/campaigns', {
      name,
      minSec: 75,
      maxSec: 120,
      safeModeEnabled: true,
    })),
    onSuccess: () => {
      setName('');
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Campanhas</h1>
        <p className="text-slate-400 mt-1">Postgres é a fonte única de contatos, mensagens e progresso.</p>
      </div>
      <form onSubmit={submit} className="rounded-xl border border-slate-800 bg-slate-900 p-4 flex gap-3">
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Nome da nova campanha" className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
        <button className="rounded-lg bg-emerald-500 text-slate-950 font-semibold px-5" disabled={create.isPending}>Criar</button>
      </form>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {campaigns.data?.items?.map((campaign: any) => (
          <Link key={campaign.id} to={`/campaigns/${campaign.id}`} className="rounded-xl border border-slate-800 bg-slate-900 p-5 hover:border-emerald-500/50">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold text-lg">{campaign.name}</h2>
              <span className="text-xs uppercase rounded-full bg-slate-800 px-2 py-1">{campaign.status}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-5 text-center text-sm">
              <Metric label="Contatos" value={campaign.totalContacts} />
              <Metric label="Enviados" value={campaign.totalSent} />
              <Metric label="Falhas" value={campaign.totalFailed} />
            </div>
          </Link>
        ))}
      </div>
      {campaigns.isLoading && <p className="text-slate-400">Carregando campanhas…</p>}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg bg-slate-950 p-2"><strong className="block">{value}</strong><span className="text-slate-500 text-xs">{label}</span></div>;
}
