import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { api, dataOf } from '../api/client';

export function UsersView() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'user' });
  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => dataOf<any[]>(await api.get('/admin/users')),
  });
  async function create(event: FormEvent) {
    event.preventDefault();
    await api.post('/admin/users', { ...form, isActive: true });
    setForm({ name: '', email: '', password: '', role: 'user' });
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
  }
  async function deactivate(id: string) {
    await api.delete(`/admin/users/${id}`);
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
  }
  return <section className="space-y-6"><h1 className="text-3xl font-bold">Usuários</h1>
    <form onSubmit={create} className="grid gap-3 md:grid-cols-5 rounded-xl bg-slate-900 border border-slate-800 p-4">
      <input className="field" placeholder="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
      <input className="field" type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
      <input className="field" type="password" placeholder="Senha" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
      <select className="field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="user">Usuário</option><option value="admin">Admin</option></select>
      <button className="primary">Criar</button>
    </form>
    <div className="rounded-xl border border-slate-800 overflow-hidden"><table className="w-full"><thead className="bg-slate-900"><tr><th className="p-3 text-left">Nome</th><th className="text-left">Email</th><th>Perfil</th><th>Status</th><th /></tr></thead><tbody>{users.data?.map((item) => <tr key={item.id} className="border-t border-slate-800"><td className="p-3">{item.name}</td><td>{item.email}</td><td className="text-center">{item.role}</td><td className="text-center">{item.isActive ? 'Ativo' : 'Inativo'}</td><td className="text-right p-3">{item.isActive && <button onClick={() => deactivate(item.id)} className="text-red-400">Desativar</button>}</td></tr>)}</tbody></table></div>
  </section>;
}
