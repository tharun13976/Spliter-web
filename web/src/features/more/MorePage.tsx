import { Link } from 'react-router-dom';
import { ChevronRight, CloudUpload, FileText, HelpCircle, LogOut, Palette, Receipt, RotateCcw, Shield, ShieldCheck, Terminal, User, UserCog, type LucideIcon } from 'lucide-react';
import { useSignOut } from '@/features/auth/useSignOut';
import { FEATURE_FLAGS } from '@/config/featureFlags';

type Item = { to: string; label: string; hint: string; icon: LucideIcon; show?: () => boolean };

const SECTIONS: { title: string; items: Item[] }[] = [
  {
    title: 'You',
    items: [
      { to: '/profile', label: 'Profile', hint: 'Your name and payment details', icon: User },
      { to: '/appearance', label: 'Appearance', hint: 'Theme and accent colour', icon: Palette },
      { to: '/account', label: 'Account', hint: 'Password, data export and deletion', icon: UserCog },
      { to: '/bills', label: 'Bills', hint: 'Recurring bills and due dates', icon: Receipt, show: () => FEATURE_FLAGS.personalLedger },
    ],
  },
  {
    title: 'Data',
    items: [
      { to: '/backup', label: 'Backup', hint: 'Create an encrypted backup', icon: CloudUpload },
      { to: '/restore', label: 'Restore from backup', hint: 'Bring your data back', icon: RotateCcw },
      { to: '/privacy-center', label: 'Privacy center', hint: 'Consent and what is stored', icon: ShieldCheck },
    ],
  },
  {
    title: 'Help & legal',
    items: [
      { to: '/help', label: 'Help', hint: 'How Spliter works', icon: HelpCircle },
      { to: '/backend-script', label: 'Backend script', hint: 'Copy the Google Apps Script', icon: Terminal },
      { to: '/privacy', label: 'Privacy policy', hint: '', icon: Shield },
      { to: '/terms', label: 'Terms', hint: '', icon: FileText },
    ],
  },
];

export default function MorePage() {
  const signOut = useSignOut();
  return (
    <main className="more-page">
      <h1>More</h1>
      {SECTIONS.map((section) => {
        const items = section.items.filter((i) => (i.show?.() ?? true));
        return (
          <section key={section.title} aria-label={section.title}>
            <h2 className="more-page__heading">{section.title}</h2>
            <ul className="menu-list">
              {items.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className="menu-item" aria-label={item.label}>
                    <span className="menu-item__icon"><item.icon size={19} aria-hidden="true" /></span>
                    <span className="menu-item__text">
                      <span className="menu-item__label">{item.label}</span>
                      {item.hint && <span className="menu-item__hint">{item.hint}</span>}
                    </span>
                    <ChevronRight size={18} aria-hidden="true" className="menu-item__chev" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <button type="button" className="more-page__signout" onClick={signOut}>
        <LogOut size={18} aria-hidden="true" /> Sign out
      </button>
    </main>
  );
}
