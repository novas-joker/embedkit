import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/Icons';
import { AccentButton, Button, Field, Input } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';

function AuthFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left Brand Column */}
      <div className="hidden lg:flex lg:col-span-5 bg-[#F7F8FA] border-r border-[#E5E7EB] p-12 flex-col justify-between">
        <div className="flex items-center gap-2.5">
          <BrandMark className="w-6 h-6 text-[#111827]" />
          <span className="text-[17px] font-semibold tracking-tight text-[#111827]">
            EmbedKit
          </span>
        </div>

        <div className="space-y-6 max-w-md">
          <h1 className="text-[32px] font-semibold tracking-tight leading-[1.15] text-[#111827]">
            Embedded KYC &amp; KYB onboarding built for engineering teams.
          </h1>
          <p className="text-[14px] text-[#6B7280] leading-relaxed">
            Design DAG-validated workflows visually, customize themes with strict CSS validation,
            publish immutable versions, and ship via a lightweight embeddable SDK.
          </p>
          <div className="pt-4 border-t border-[#E5E7EB] grid grid-cols-3 gap-4 text-[12px]">
            <div>
              <p className="font-mono font-semibold text-[#111827] tabular-nums">DAG</p>
              <p className="text-[#6B7280] mt-0.5">Cycle validation</p>
            </div>
            <div>
              <p className="font-mono font-semibold text-[#111827] tabular-nums">HMAC</p>
              <p className="text-[#6B7280] mt-0.5">Signed webhooks</p>
            </div>
            <div>
              <p className="font-mono font-semibold text-[#111827] tabular-nums">RBAC</p>
              <p className="text-[#6B7280] mt-0.5">Tenant isolation</p>
            </div>
          </div>
        </div>

        <p className="text-[12px] text-[#6B7280]">EmbedKit Control Plane · v1.0.0</p>
      </div>

      {/* Right Form Column */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-[400px] space-y-6">
          <div className="flex items-center gap-2 lg:hidden mb-4">
            <BrandMark className="w-5 h-5 text-[#111827]" />
            <span className="text-[15px] font-semibold text-[#111827]">EmbedKit</span>
          </div>
          <div>
            <h2 className="text-[22px] font-semibold tracking-tight text-[#111827]">{title}</h2>
            <p className="mt-1 text-[13px] text-[#6B7280]">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAppStore();
  const navigate = useNavigate();
  const [email, setEmail] = useState('owner@embedkit.dev');
  const [password, setPassword] = useState('EmbedKit2026!');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthFrame
      title="Sign in to EmbedKit"
      subtitle="Access your onboarding workflows, SDK keys, and session analytics."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 text-[12px] text-[#DC2626] border border-[#DC2626] rounded-[6px]">
            {error}
          </div>
        )}
        <Field label="Work email">
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
          />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <div className="flex items-center justify-end">
          <Link to="/forgot-password" className="text-[12px] text-[#2563EB] hover:underline">
            Forgot password?
          </Link>
        </div>
        <AccentButton type="submit" disabled={loading} className="w-full">
          {loading ? 'Signing in...' : 'Sign in'}
        </AccentButton>
      </form>

      <div className="pt-4 border-t border-[#E5E7EB] space-y-3">
        <div className="text-[12px] text-[#6B7280] flex items-center justify-between">
          <span>Demo workspace</span>
          <span className="font-mono text-[#111827]">owner@embedkit.dev</span>
        </div>
        <Button
          type="button"
          className="w-full"
          disabled={loading}
          onClick={async () => {
            setError('');
            setLoading(true);
            try {
              await login('owner@embedkit.dev', 'EmbedKit2026!');
              navigate('/dashboard');
            } catch (err: any) {
              setError(err.message);
            } finally {
              setLoading(false);
            }
          }}
        >
          Continue with seeded demo workspace
        </Button>
        <p className="text-[12px] text-[#6B7280] text-center">
          New organization?{' '}
          <Link to="/register" className="text-[#2563EB] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { register } = useAppStore();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register({
        full_name: fullName,
        organization_name: orgName,
        email,
        password,
      });
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthFrame
      title="Create your organization"
      subtitle="Provision an isolated multi-tenant workspace with Starter plan entitlements."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 text-[12px] text-[#DC2626] border border-[#DC2626] rounded-[6px]">
            {error}
          </div>
        )}
        <Field label="Full name">
          <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ananya Rao" />
        </Field>
        <Field label="Organization name">
          <Input required value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Acme Payments" />
        </Field>
        <Field label="Work email">
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@acme.com" />
        </Field>
        <Field label="Password" hint="Minimum 8 characters">
          <Input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <AccentButton type="submit" disabled={loading} className="w-full">
          {loading ? 'Creating workspace...' : 'Create workspace'}
        </AccentButton>
      </form>
      <p className="text-[12px] text-[#6B7280] text-center">
        Already have an account?{' '}
        <Link to="/login" className="text-[#2563EB] hover:underline">
          Sign in
        </Link>
      </p>
    </AuthFrame>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setDone('');
    try {
      const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setDone(res.message);
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <AuthFrame
      title="Reset password"
      subtitle="Enter your account email and we will send password recovery instructions."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <div className="p-3 text-[12px] text-[#DC2626] border border-[#DC2626] rounded-[6px]">{error}</div>}
        {done && <div className="p-3 text-[12px] text-[#15803D] border border-[#15803D] rounded-[6px]">{done}</div>}
        <Field label="Email address">
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        </Field>
        <AccentButton type="submit" className="w-full">
          Send reset link
        </AccentButton>
      </form>
      <p className="text-[12px] text-[#6B7280] text-center">
        <Link to="/login" className="text-[#2563EB] hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthFrame>
  );
}
