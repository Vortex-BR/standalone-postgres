import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
      navigate('/');
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white grid place-items-center p-6">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl space-y-5">
        <div>
          <p className="text-emerald-400 text-sm font-semibold">Campaign Hub</p>
          <h1 className="text-3xl font-bold mt-1">Entrar</h1>
          <p className="text-slate-400 mt-2">Acesse campanhas, contatos e execução.</p>
        </div>
        <label className="block text-sm">Email
          <input className="mt-2 w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block text-sm">Senha
          <input className="mt-2 w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
        </label>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button className="w-full rounded-lg bg-emerald-500 py-2.5 font-semibold text-slate-950 disabled:opacity-50" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
