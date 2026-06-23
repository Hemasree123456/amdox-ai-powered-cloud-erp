import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [tenantDomain, setTenantDomain] = useState('acme-demo');
  const [email, setEmail] = useState('admin@acme.com');
  const [password, setPassword] = useState('Demo@1234');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(tenantDomain, email, password);
      navigate('/');
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Login failed. Check your credentials and try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-amdox-navy px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="text-white font-bold text-2xl tracking-tight">AMDOX</div>
          <div className="text-slate-400 text-sm mt-1">AI-Powered Cloud ERP Suite</div>
        </div>
        <form onSubmit={handleSubmit} className="card p-6 space-y-4">
          <div>
            <label className="label-text">Tenant domain</label>
            <input
              className="input-field mt-1"
              value={tenantDomain}
              onChange={(e) => setTenantDomain(e.target.value)}
              placeholder="acme-demo"
              required
            />
          </div>
          <div>
            <label className="label-text">Email</label>
            <input
              type="email"
              className="input-field mt-1"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label-text">Password</label>
            <input
              type="password"
              className="input-field mt-1"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
          <p className="text-xs text-slate-400 text-center pt-2">
            Demo: admin@acme.com / manager@acme.com / viewer@acme.com — password Demo@1234
          </p>
        </form>
      </div>
    </div>
  );
}
