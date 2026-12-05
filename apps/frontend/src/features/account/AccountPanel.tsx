import { useState, type FormEvent } from 'react';
import { useLogin, useLogout, useRegister } from '../../api/account';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { useSession } from '../../lib/session';

type Mode = 'register' | 'login';

// Reservations belong to the browser until an account takes them over: with a login and a
// password they can be reached from anywhere and do not disappear with the browser's data.
export function AccountPanel() {
  const { t } = useI18n();
  const session = useSession();
  const [mode, setMode] = useState<Mode>('register');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [created, setCreated] = useState<string | null>(null);
  const [askingToSignOut, setAskingToSignOut] = useState(false);

  const register = useRegister();
  const signIn = useLogin();
  const signOut = useLogout();
  const action = mode === 'register' ? register : signIn;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setCreated(null);
    action.mutate(
      { login, password },
      {
        onSuccess: (done) => {
          setPassword('');
          setLogin('');
          if (mode === 'register') setCreated(done.login);
        },
      },
    );
  };

  const changeMode = (next: Mode) => {
    setMode(next);
    register.reset();
    signIn.reset();
  };

  if (session) {
    return (
      <div className="account">
        <p>
          {t('account.signedIn', { login: session.login })}{' '}
          {created && <span className="success">{t('account.created')}</span>}
        </p>
        <button type="button" className="secondary" onClick={() => setAskingToSignOut(true)}>
          {t('account.logout')}
        </button>
        {askingToSignOut && (
          <ConfirmDialog
            title={t('account.logoutTitle')}
            confirmLabel={t('account.logoutYes')}
            onConfirm={() => {
              setAskingToSignOut(false);
              setCreated(null);
              void signOut();
            }}
            onCancel={() => setAskingToSignOut(false)}
          >
            <p>{t('account.logoutText', { login: session.login })}</p>
          </ConfirmDialog>
        )}
      </div>
    );
  }

  return (
    <div className="account">
      <h3>{t('account.title')}</h3>
      <p className="hint">{t('account.anonymousHint')}</p>

      <div className="account__modes" role="group" aria-label={t('account.title')}>
        {(['register', 'login'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={mode === value ? '' : 'secondary'}
            aria-pressed={mode === value}
            onClick={() => changeMode(value)}
          >
            {t(value === 'register' ? 'account.modeRegister' : 'account.modeLogin')}
          </button>
        ))}
      </div>

      <form className="account__form" onSubmit={submit}>
        {mode === 'register' && <p className="hint">{t('account.registerHint')}</p>}
        <div className="field">
          <label htmlFor="account-login">{t('account.login')}</label>
          <input
            id="account-login"
            value={login}
            onChange={(event) => setLogin(event.target.value)}
            autoComplete="username"
            minLength={3}
            maxLength={32}
            pattern="[A-Za-z0-9._\-]{3,32}"
            required
          />
          {mode === 'register' && <p className="hint">{t('account.loginHint')}</p>}
        </div>
        <div className="field">
          <label htmlFor="account-password">{t('account.password')}</label>
          <input
            id="account-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            minLength={8}
            maxLength={128}
            required
          />
          {mode === 'register' && <p className="hint">{t('account.passwordHint')}</p>}
        </div>
        <button type="submit" disabled={action.isPending}>
          {action.isPending
            ? t('account.working')
            : t(mode === 'register' ? 'account.submitRegister' : 'account.submitLogin')}
        </button>
        {action.isError && (
          <p role="alert" className="warning">
            {getErrorMessage(action.error, t)}
          </p>
        )}
      </form>
    </div>
  );
}
