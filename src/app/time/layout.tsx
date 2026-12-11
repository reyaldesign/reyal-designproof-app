import { requireTool } from '@/lib/access';
import Shell from '../admin/Shell';
import './time.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Time' };

export default async function TimeLayout({ children }: { children: React.ReactNode }) {
  await requireTool('TIME');
  return <Shell>{children}</Shell>;
}
