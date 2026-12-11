import { redirect } from 'next/navigation';
import { requireMe } from '@/lib/access';
import Shell from '../admin/Shell';
import './time.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Time' };

export default async function TimeLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  if (!me.tools.includes('TIME') && !me.tools.includes('TIME_APPROVE')) redirect('/no-access?tool=TIME'); // each page still checks its own permission
  return <Shell>{children}</Shell>;
}
