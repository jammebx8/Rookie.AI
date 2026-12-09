import type { Metadata } from 'next';
import { FocusShell } from '@/components/rookie/app-shell';

export const metadata: Metadata = {
  title: 'Smart Revision & Forgetting Curve | Rookie.AI',
  description:
    'Lock in fading JEE chapters with 24h & 72h spaced-repetition recall checks and vector-matched similar questions on Rookie.AI.',
};

export default function RevisionLayout({ children }: { children: React.ReactNode }) {
  return <FocusShell>{children}</FocusShell>;
}
