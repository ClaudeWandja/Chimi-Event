import { zodResolver } from '@hookform/resolvers/zod';
import { LogIn } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { usePublicSettings } from '../lib/queries';
import { Button } from '../ui/Button';
import { Field, TextInput } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useAdminMe, useLogin } from './hooks';

const schema = z.object({
  email: z.string().trim().pipe(z.email('Saisissez votre adresse e-mail.')),
  password: z.string().min(1, 'Saisissez votre mot de passe.'),
});
type Values = z.infer<typeof schema>;

/** Seules les adresses internes à l'administration sont acceptées comme destination après connexion. */
function safeNext(value: string | null): string {
  return value && value.startsWith('/admin') && !value.startsWith('//') ? value : '/admin';
}

export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const me = useAdminMe();
  const login = useLogin();
  const settings = usePublicSettings();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });
  const next = safeNext(params.get('suite'));

  if (me.data) return <Navigate to={next} replace />;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await login.mutateAsync(values);
      navigate(next, { replace: true });
    } catch {
      form.setValue('password', '');
      form.setFocus('password');
    }
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md">
        <p className="mb-6 text-center font-display text-3xl font-semibold text-brand-800">
          {settings.data?.businessName ?? 'Chimi Events'}
        </p>
        <form
          onSubmit={onSubmit}
          noValidate
          className="space-y-5 rounded-card border border-line bg-surface p-6 shadow-sm sm:p-8"
        >
          <div>
            <h1 className="text-2xl font-semibold">Connexion à l’administration</h1>
            <p className="mt-1 text-ink-muted">Espace réservé à l’équipe.</p>
          </div>
          {login.isError && <Notice tone="error">{login.error.message}</Notice>}
          <Field label="Adresse e-mail" error={form.formState.errors.email?.message}>
            {(props) => (
              <TextInput
                {...props}
                type="email"
                autoComplete="username"
                autoFocus
                {...form.register('email')}
              />
            )}
          </Field>
          <Field label="Mot de passe" error={form.formState.errors.password?.message}>
            {(props) => (
              <TextInput
                {...props}
                type="password"
                autoComplete="current-password"
                {...form.register('password')}
              />
            )}
          </Field>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={login.isPending}
            icon={<LogIn aria-hidden="true" className="size-5" />}
          >
            Se connecter
          </Button>
          <p className="text-sm text-ink-muted">
            Mot de passe oublié ? Demandez à un autre administrateur de vous créer un nouvel accès,
            ou utilisez la procédure décrite dans le guide d’installation.
          </p>
        </form>
      </div>
    </main>
  );
}
