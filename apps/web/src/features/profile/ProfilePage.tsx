// Profile (section 6.2 item 8, FR-04, FR-05): display name, theme, password.
import { useState, type FormEvent, type ReactNode } from 'react';
import { useToast } from '../../components/Toaster';
import { Button, Field, Input, Notice, PageHeader, cx } from '../../components/ui';
import { errorMessage } from '../../lib/apiClient';
import { supabase } from '../../lib/supabaseClient';
import { fmtDate } from '../../lib/time';
import type { Me, Theme } from '../../lib/types';
import { applyTheme, useAuth } from '../auth/AuthProvider';
import { useUpdateMe } from '../queries';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border border-ink bg-card p-6">
      <h2 className="mb-4 text-2xl">{title}</h2>
      {children}
    </section>
  );
}

function NameForm({ me }: { me: Me }) {
  const update = useUpdateMe();
  const toast = useToast();
  const [name, setName] = useState(me.displayName);
  const invalid = name.trim().length < 2 || name.trim().length > 60;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid) return;
        try {
          await update.mutateAsync({ displayName: name.trim() });
          toast({ tone: 'success', title: 'Name updated' });
        } catch (err) {
          toast({ tone: 'error', title: 'Update failed', body: errorMessage(err) });
        }
      }}
    >
      <Field label="Display name" error={invalid ? 'Between 2 and 60 characters' : undefined}>
        {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Button type="submit" size="sm" busy={update.isPending} disabled={name.trim() === me.displayName} className="self-start">
        Save
      </Button>
    </form>
  );
}

function ThemePicker({ me }: { me: Me }) {
  const update = useUpdateMe();
  const options: { value: Theme; label: string }[] = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={me.theme === o.value}
          onClick={() => {
            applyTheme(o.value);
            update.mutate({ theme: o.value });
          }}
          className={cx(
            'border px-3 py-3 font-bold transition-colors',
            me.theme === o.value ? 'border-ink bg-ink text-paper' : 'border-rule hover:border-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [state, setState] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const problem = password.length > 0 && password.length < 8 ? 'At least 8 characters' : confirm && confirm !== password ? 'Passwords do not match' : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problem || !password) return;
    setBusy(true);
    setState(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setState({ tone: 'error', text: error.message });
    else {
      setState({ tone: 'success', text: 'Password changed.' });
      setPassword('');
      setConfirm('');
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field label="New password" hint="At least 8 characters.">
        {(p) => <Input {...p} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
      </Field>
      <Field label="Confirm new password" error={problem ?? undefined}>
        {(p) => <Input {...p} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
      </Field>
      {state && <Notice tone={state.tone}>{state.text}</Notice>}
      <Button type="submit" size="sm" busy={busy} disabled={!password || !!problem || confirm !== password} className="self-start">
        Change password
      </Button>
    </form>
  );
}

export function ProfilePage() {
  const { me } = useAuth();
  if (!me) return null;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={`${me.role} · since ${fmtDate(me.createdAt)}`} title="Your profile" />
      {me.accountStatus === 'suspended' && (
        <div className="mb-6">
          <Notice tone="error">
            Your account is suspended{me.suspensionReason ? `: ${me.suspensionReason}` : ''}. You can browse but not book.
          </Notice>
        </div>
      )}
      <div className="flex flex-col gap-6">
        <Section title="Identity">
          <p className="mb-4 text-sm text-ink-2">
            Email: <strong className="text-ink">{me.email}</strong>
          </p>
          <NameForm me={me} />
        </Section>
        <Section title="Appearance">
          <ThemePicker me={me} />
        </Section>
        <Section title="Password">
          <PasswordForm />
        </Section>
      </div>
    </div>
  );
}
