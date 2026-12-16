import type { Metadata } from 'next';
import { FocusShell } from '@/components/rookie/app-shell';

export const metadata: Metadata = {
  title: 'Targeted Topic Practice',
};

export default function InsightsFocusLayout({ children }: { children: React.ReactNode }) {
  return <FocusShell>{children}</FocusShell>;
}
