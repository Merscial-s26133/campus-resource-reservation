// Sign in / Register (section 6.1 item 4, FR-01 .. FR-03).
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { Button, Field, Input, Notice } from '../../components/ui';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from './AuthProvider';

const signInSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

const registerSchema = z
  .object({
    displayName: z.string().trim().min(2, 'At least 2 characters').max(60, 'At most 60 characters'),
    email: z.email('Enter a valid email address'),
    password: z.string().min(8, 'At least 8 characters'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: 'Passwords do not match', path: ['confirm'] });

function AuthFrame({ title, eyebrow, children }: { title: string; eyebrow: string; children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-4xl gap-0 border-2 border-ink bg-card shadow-[8px_8px_0_0_var(--color-ink)] md:grid-cols-[1fr_1.2fr] animate-rise">
      <div className="hatch-signal relative hidden border-r-2 border-ink md:block">
        <div className="absolute inset-6 flex flex-col justify-end bg-paper p-6">
          <p className="eyebrow">Platform</p>
          <p className="mt-2 font-display text-3xl leading-tight">
            Rooms, labs, courts and projectors — <em className="text-signal">one timetable.</em>
          </p>
        </div>
      </div>
      <div className="p-6 sm:p-10">
        <p className="eyebrow mb-2">{eyebrow}</p>
        <h1 className="mb-6 text-4xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function authMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.';
  if (/already registered|already been registered/i.test(message)) return 'An account already exists with this email.';
  return message;
}

export function SignInPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard';
  const form = useForm<z.infer<typeof signInSchema>>({ resolver: zodResolver(signInSchema) });

  if (session) return <Navigate to={from} replace />;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const { error: authError } = await supabase.auth.signInWithPassword(values);
    if (authError) {
      setError(authMessage(authError.message));
      return;
    }
    await queryClient.invalidateQueries();
    navigate(from, { replace: true });
  });

  return (
    <AuthFrame title="Sign in" eyebrow="Welcome back">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Email" error={form.formState.errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...form.register('email')} />}
        </Field>
        <Field label="Password" error={form.formState.errors.password?.message}>
          {(p) => <Input {...p} type="password" autoComplete="current-password" {...form.register('password')} />}
        </Field>
        <Button type="submit" busy={form.formState.isSubmitting} className="mt-2">
          Sign in
        </Button>
        <p className="text-sm text-ink-2">
          No account yet?{' '}
          <Link to="/register" state={location.state} className="font-bold text-signal underline">
            Register
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const form = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });
  const from = (location.state as { from?: string } | null)?.from ?? '/resources';

  if (session) return <Navigate to={from} replace />;

  const onSubmit = form.handleSubmit(async ({ displayName, email, password }) => {
    setError(null);
    setInfo(null);
    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    });
    if (authError) {
      setError(authMessage(authError.message));
      return;
    }
    // FR-02: email confirmation is disabled, so a session is returned at once.
    if (data.session) {
      navigate(from, { replace: true });
    } else {
      setInfo('Account created. You can now sign in.');
    }
  });

  return (
    <AuthFrame title="Create an account" eyebrow="New member">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {error && <Notice tone="error">{error}</Notice>}
        {info && <Notice tone="success">{info}</Notice>}
        <Field label="Display name" error={form.formState.errors.displayName?.message} hint="Shown to resource managers.">
          {(p) => <Input {...p} autoComplete="nickname" {...form.register('displayName')} />}
        </Field>
        <Field label="Email" error={form.formState.errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...form.register('email')} />}
        </Field>
        <Field label="Password" error={form.formState.errors.password?.message} hint="At least 8 characters.">
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('password')} />}
        </Field>
        <Field label="Confirm password" error={form.formState.errors.confirm?.message}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('confirm')} />}
        </Field>
        <Button type="submit" busy={form.formState.isSubmitting} className="mt-2">
          Create account
        </Button>
        <p className="text-sm text-ink-2">
          Already registered?{' '}
          <Link to="/sign-in" state={location.state} className="font-bold text-signal underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}
