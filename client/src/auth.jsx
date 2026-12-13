import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setUnauthorizedHandler } from './api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadMeta = useCallback(async () => setMeta(await api.get('/meta')), []);

  useEffect(() => {
    setUnauthorizedHandler(() => { setUser(null); setMeta(null); });
    api.get('/auth/me')
      .then(async (r) => { setUser(r.user); await loadMeta(); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [loadMeta]);

  const authenticate = async (path, body) => {
    const r = await api.post(path, body);
    setUser(r.user);
    await loadMeta();
  };

  const value = {
    user, meta, loading, setUser,
    login: (username, password) => authenticate('/auth/login', { username, password }),
    register: (username, name, password, inviteCode) => authenticate('/auth/register', { username, name, password, inviteCode }),
    reloadMeta: loadMeta,
    logout: async () => { await api.post('/auth/logout').catch(() => {}); setUser(null); setMeta(null); },
    clear: () => { setUser(null); setMeta(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
