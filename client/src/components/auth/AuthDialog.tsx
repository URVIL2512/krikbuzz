import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { type InputHTMLAttributes, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { errorMessage } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { cx } from '../../utils/format';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

const loginSchema = z.object({
  name: z.string().optional(),
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
  confirmPassword: z.string().optional(),
});

const signupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must contain at least 2 characters')
      .max(40, 'Name must contain at most 40 characters'),
    email: z.email('Enter a valid email address'),
    password: z.string().min(8, 'Use at least 8 characters').max(72, 'Password is too long'),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

interface FormValues {
  name?: string;
  email: string;
  password: string;
  confirmPassword?: string;
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

function Field({ label, error, id, children, className, ...props }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cx(
            'h-12 w-full rounded-lg border bg-bg px-3.5 text-base outline-offset-1',
            error ? 'border-wicket' : 'border-line',
            className,
          )}
          {...props}
        />
        {children}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-semibold text-wicket">
          {error}
        </p>
      )}
    </div>
  );
}

function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const isSignup = mode === 'signup';
  const { authenticate, openDialog } = useAuthStore();
  const showToast = useUiStore((state) => state.showToast);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(isSignup ? signupSchema : loginSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });

  const submit = handleSubmit(async ({ name, email, password }) => {
    setServerError(null);
    try {
      const input = isSignup ? { name, email, password } : { email, password };
      const user = await authenticate(mode, input);
      showToast(isSignup ? `Welcome, ${user.name}` : `Welcome back, ${user.name}`, 'success');
    } catch (error) {
      setServerError(errorMessage(error));
    }
  });

  const passwordType = isPasswordVisible ? 'text' : 'password';
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {isSignup && (
        <Field
          id="name"
          label="Name"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name')}
        />
      )}
      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <Field
        id="password"
        label="Password"
        type={passwordType}
        autoComplete={isSignup ? 'new-password' : 'current-password'}
        className="pr-12"
        error={errors.password?.message}
        {...register('password')}
      >
        <button
          type="button"
          aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
          onClick={() => setIsPasswordVisible(!isPasswordVisible)}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-lg text-muted hover:text-text"
        >
          {isPasswordVisible ? (
            <EyeOff aria-hidden className="size-5" />
          ) : (
            <Eye aria-hidden className="size-5" />
          )}
        </button>
      </Field>
      {isSignup && (
        <Field
          id="confirmPassword"
          label="Confirm password"
          type={passwordType}
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
      )}
      {serverError && (
        <p role="alert" className="text-sm font-semibold text-wicket">
          {serverError}
        </p>
      )}
      <Button type="submit" className="w-full" isLoading={isSubmitting}>
        {isSignup ? 'Create account' : 'Log in'}
      </Button>
      <p className="text-center text-sm text-muted">
        {isSignup ? 'Already have an account?' : 'New to Krikbuzz Live?'}{' '}
        <button
          type="button"
          onClick={() => openDialog(isSignup ? 'login' : 'signup')}
          className="min-h-11 px-1 font-bold text-accent underline-offset-4 hover:underline"
        >
          {isSignup ? 'Log in' : 'Create an account'}
        </button>
      </p>
    </form>
  );
}

export function AuthDialog() {
  const { dialog, openDialog } = useAuthStore();
  return (
    <Dialog
      isOpen={dialog !== null}
      onClose={() => openDialog(null)}
      title={dialog === 'signup' ? 'Create your account' : 'Log in'}
      description="Predict overs, join the chat and climb the leaderboard."
    >
      {dialog && <AuthForm key={dialog} mode={dialog} />}
    </Dialog>
  );
}
