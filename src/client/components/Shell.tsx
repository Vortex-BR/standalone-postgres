import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { api, dataOf } from '../api/client';
import { useAuth } from '../contexts/AuthContext';

export function Shell() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => dataOf<any[]>(await api.get('/admin/users')),
    enabled: auth.user?.role === 'admin',
  });

  function scope(userId: string) {
    auth.setActAsUserId(userId || null);
    queryClient.clear();
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/90 px-6 py-4 flex flex-wrap items-center gap-4">
        <Link to="/" className="font-bold text-xl text-emerald-400">Campaign Hub</Link>
        <nav className="flex gap-4 text-sm">
          <NavLink to="/" className={({ isActive }) => isActive ? 'text-white' : 'text-slate-400'}>Campanhas</NavLink>
          <NavLink to="/settings" className={({ isActive }) => isActive ? 'text-white' : 'text-slate-400'}>Configurações</NavLink>
          {auth.user?.role === 'admin' && <NavLink to="/users" className={({ isActive }) => isActive ? 'text-white' : 'text-slate-400'}>Usuários</NavLink>}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {auth.user?.role === 'admin' && (
            <select value={auth.actAsUserId || ''} onChange={(event) => scope(event.target.value)} className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-sm">
              <option value="">Minha conta</option>
              {users.data?.filter((item) => item.id !== auth.user?.id && item.isActive).map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          )}
          <span className="text-sm text-slate-400">{auth.user?.name}</span>
          <button onClick={() => auth.logout()} className="rounded border border-slate-700 px-3 py-1 text-sm">Sair</button>
        </div>
      </header>
      <main className="max-w-7xl mx-auto p-6">
        <Outlet />
      </main>
    </div>
  );
}
