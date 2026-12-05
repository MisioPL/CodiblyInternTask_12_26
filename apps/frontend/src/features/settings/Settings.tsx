import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';
import { TimeZoneSwitcher } from './TimeZoneSwitcher';

export function Settings() {
  return (
    <div className="settings">
      <LanguageSwitcher />
      <ThemeSwitcher />
      <TimeZoneSwitcher />
    </div>
  );
}
