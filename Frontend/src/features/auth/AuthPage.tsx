import { useState, type FormEvent } from 'react';
import { PASSWORD_MIN_LENGTH } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import { useLoginOrSignup } from '../../hooks/useAuth';
import { credentialsSchema } from './authSchema';

const EMAIL_ID = 'auth-email';
const PASSWORD_ID = 'auth-password';
const EMAIL_ERROR_ID = 'auth-email-error';
const PASSWORD_ERROR_ID = 'auth-password-error';
const PASSWORD_HINT_ID = 'auth-password-hint';
const TITLE_ID = 'auth-title';

/** Field-level problems found before sending. */
type FieldErrors = Partial<Record<'email' | 'password', string>>;

/**
 * Login and sign-up page, one form that switches between the two. Shown until the user is
 * logged in; the app opens as soon as the backend accepts the details.
 * @returns The page
 */
export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const submit = useLoginOrSignup(mode);
  const isLogin = mode === 'login';

  /** Validates the form and sends it. */
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = credentialsSchema.safeParse({ email, password });
    if (!result.success) {
      const errors: FieldErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof FieldErrors;
        errors[field] ??= issue.message;
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    submit.mutate(result.data);
  };

  /** Switches between log in and sign up, and clears old messages. */
  const switchMode = () => {
    setMode(isLogin ? 'signup' : 'login');
    setFieldErrors({});
    submit.reset();
  };

  const buttonText = isLogin
    ? submit.isPending ? MESSAGES.AUTH_LOGGING_IN : MESSAGES.AUTH_LOGIN
    : submit.isPending ? MESSAGES.AUTH_SIGNING_UP : MESSAGES.AUTH_SIGNUP;

  return (
    <section className="auth card" aria-labelledby={TITLE_ID}>
      <h1 id={TITLE_ID} className="auth__title">{isLogin ? MESSAGES.AUTH_LOGIN_TITLE : MESSAGES.AUTH_SIGNUP_TITLE}</h1>
      <p className="auth__intro">{MESSAGES.AUTH_INTRO}</p>

      <form className="auth__form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label className="field__label" htmlFor={EMAIL_ID}>{MESSAGES.AUTH_EMAIL}</label>
          <input
            id={EMAIL_ID}
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? EMAIL_ERROR_ID : undefined}
            disabled={submit.isPending}
          />
          {fieldErrors.email && <span id={EMAIL_ERROR_ID} className="field__error">{fieldErrors.email}</span>}
        </div>

        <div className="field">
          <label className="field__label" htmlFor={PASSWORD_ID}>{MESSAGES.AUTH_PASSWORD}</label>
          <input
            id={PASSWORD_ID}
            className="input"
            type="password"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={[isLogin ? '' : PASSWORD_HINT_ID, fieldErrors.password ? PASSWORD_ERROR_ID : ''].filter(Boolean).join(' ') || undefined}
            disabled={submit.isPending}
          />
          {!isLogin && <span id={PASSWORD_HINT_ID} className="field__hint">{MESSAGES.AUTH_PASSWORD_HINT(PASSWORD_MIN_LENGTH)}</span>}
          {fieldErrors.password && <span id={PASSWORD_ERROR_ID} className="field__error">{fieldErrors.password}</span>}
        </div>

        {submit.error && (
          <p className="message message--error" role="alert">
            {submit.error.message}
          </p>
        )}

        <button type="submit" disabled={submit.isPending}>{buttonText}</button>
      </form>

      <button type="button" className="auth__switch" onClick={switchMode} disabled={submit.isPending}>
        {isLogin ? MESSAGES.AUTH_TO_SIGNUP : MESSAGES.AUTH_TO_LOGIN}
      </button>
    </section>
  );
}
