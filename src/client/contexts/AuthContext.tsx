import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from 'react';
import { api, dataOf, setAdministrativeScope } from '../api/client';

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  actAsUserId: string | null;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  setActAsUserId(userId: string | null): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [actAsUserId, setScope] = useState<string | null>(null);

  useEffect(() => {
    api.get('/auth/me')
      .then((response) => setUser(dataOf<{ user: CurrentUser }>(response).user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function login(email: string, password: string) {
    const response = await api.post('/auth/login', { email, password });
    setUser(dataOf<{ user: CurrentUser }>(response).user);
  }

  async function logout() {
    await api.post('/auth/logout');
    setAdministrativeScope(null);
    setScope(null);
    setUser(null);
  }

  function setActAsUserId(userId: string | null) {
    setAdministrativeScope(userId);
    setScope(userId);
  }

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      actAsUserId,
      login,
      logout,
      setActAsUserId,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
