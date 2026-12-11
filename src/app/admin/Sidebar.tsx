'use client';

import Brand from '@/components/Brand';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const grid = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg>;
const chevron = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>;
const team = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.4-3.2 2.8-5 5.5-5s5.1 1.8 5.5 5" /><path d="M16 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.3c1.8.6 3 2.2 3.2 4.7" /></svg>;
const board = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="10" rx="1.5" /><rect x="16.5" y="4" width="4" height="13" rx="1.5" /></svg>;
const globe = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5z" /></svg>;
const coin = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M14.8 9.2c-.5-.8-1.5-1.2-2.8-1.2-1.6 0-2.7.8-2.7 2s1 1.7 2.7 2 2.7.8 2.7 2-1.1 2-2.7 2c-1.3 0-2.3-.4-2.8-1.2M12 6.5V8m0 8v1.5" /></svg>;
const wrench = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="7.5" width="17" height="12" rx="2" /><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3.5 13h17" /></svg>;
const checkIc = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4.5" y="3.5" width="15" height="17" rx="2" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></svg>;
const clockIc = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;
const out = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 4.5H5.5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1H9" /><path d="m16 8 4 4-4 4M20 12H9" /></svg>;

export default function Sidebar({ name, email, open, pending, cuDue, tools, home, signOut, ai, plugins }: { cuDue: number; name: string; email: string; open: number; pending: number; tools: string[]; home: string; signOut: () => Promise<void>; ai: boolean; plugins: boolean }) {
  const path = usePathname();
  const [menu, setMenu] = useState(false); // the phone menu
  const onRequests = path.startsWith('/admin/requests');
  const onAi = path.startsWith('/aireviewer');
  const onTeam = path.startsWith('/admin/team');
  const onClickup = path.startsWith('/clickup');
  const onWebsites = path.startsWith('/websites');
  const onPlugins = path.startsWith('/websites/plugins');
  const onCosts = path.startsWith('/costs');
  const onApprovals = path.startsWith('/time/approvals');
  const onApprDetail = path.startsWith('/time/approvals/detailed');
  const onApprReports = path.startsWith('/time/approvals/reports');
  const onTime = path.startsWith('/time') && !onApprovals;
  const onDetailed = path.startsWith('/time/detailed');
  const onReports = path.startsWith('/time/reports');
  const proofingOn = !onRequests && !onAi && !onTeam && !onClickup && !onWebsites && !onCosts && !onTime && !onApprovals;
  const has = (t: string) => tools.includes(t);
  const [grp, setGrp] = useState<Record<string, boolean>>({});
  const pick = (g: string) => setGrp((o) => ({ ...o, [g]: true }));
  const hasTools = has('PROOFS') || has('REQUESTS') || (ai && (has('AI_REVIEW') || has('AI_CRITERIA')));
  const toolsOpen = grp.tools ?? ((has('PROOFS') && proofingOn) || onRequests || onAi); // open on one of its pages until the person closes it
  const aiHref = has('AI_REVIEW') ? '/aireviewer' : '/aireviewer/clients';

  useEffect(() => setGrp((o) => { if (o.tools === undefined) return o; const { tools: _t, ...rest } = o; return rest; }), [path]); // a new page goes back to showing Tools by its own pages
  useEffect(() => setMenu(false), [path]); // close the phone menu after choosing a page
  useEffect(() => {
    try { document.documentElement.classList.toggle('side-collapsed', localStorage.getItem('rp:side') === 'collapsed'); } catch { /* storage unavailable */ }
  }, []);
  const toggle = () => {
    const c = document.documentElement.classList.toggle('side-collapsed');
    try { localStorage.setItem('rp:side', c ? 'collapsed' : 'open'); } catch { /* storage unavailable */ }
  };

  return (
    <aside className={`side ${menu ? 'menu-open' : ''}`} data-spotlight>
      <div className="side-top">
        <Link href={home} className="brand" aria-label="Reyal Design Studio home">
          <Brand />
        </Link>
        <button className="side-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">{menu ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</svg>
        </button>
      </div>
      <nav className="side-nav" aria-label="Main">
        {has('TIME') && <Link href="/time" onClick={() => pick('time')} className={`side-item ${onTime && !onDetailed && !onReports ? 'on' : ''}`} title="Time">{clockIc}<span className="side-label">Time</span></Link>}
        {has('TIME') && (onTime || grp.time) && <Link href="/time/detailed" className={`side-item side-sub ${onDetailed ? 'on' : ''}`} title="Detailed"><span className="side-label">Detailed</span></Link>}
        {has('TIME') && (onTime || grp.time) && <Link href="/time/reports" className={`side-item side-sub ${onReports ? 'on' : ''}`} title="Reports"><span className="side-label">Reports</span></Link>}
        {has('CLICKUP') && <Link href="/clickup" className={`side-item ${onClickup ? 'on' : ''}`} title="Tasks">{board}<span className="side-label">Tasks</span>{cuDue > 0 && <span className="side-badge side-badge-late" title="Overdue tasks">{cuDue}</span>}</Link>}
        {has('WEBSITES') && <Link href="/websites" onClick={() => pick('websites')} className={`side-item ${onWebsites && !onPlugins ? 'on' : ''}`} title="Websites">{globe}<span className="side-label">Websites</span></Link>}
        {has('WEBSITES') && plugins && (onWebsites || grp.websites) && <Link href="/websites/plugins" className={`side-item side-sub ${onPlugins ? 'on' : ''}`} title="Plugins"><span className="side-label">Plugins</span></Link>}
        {has('COSTS') && <Link href="/costs" className={`side-item ${onCosts ? 'on' : ''}`} title="Stack costs">{coin}<span className="side-label">Stack costs</span></Link>}
        {hasTools && (
          <>
            <button type="button" className="side-item" title="Tools" aria-expanded={toolsOpen} onClick={() => setGrp((o) => ({ ...o, tools: !toolsOpen }))}>{wrench}<span className="side-label">Tools</span>{open > 0 && has('REQUESTS') && !toolsOpen && <span className="side-badge">{open}</span>}</button>
            {toolsOpen && has('PROOFS') && <Link href="/admin" className={`side-item side-sub ${proofingOn ? 'on' : ''}`} title="Proofing"><span className="side-label">Proofing</span></Link>}
            {toolsOpen && has('REQUESTS') && (
              <Link href="/admin/requests" className={`side-item side-sub ${onRequests ? 'on' : ''}`} title="Requests">
                <span className="side-label">Requests</span>
                {open > 0 && <span className="side-badge">{open}</span>}
              </Link>
            )}
            {toolsOpen && ai && (has('AI_REVIEW') || has('AI_CRITERIA')) && <Link href={aiHref} className={`side-item side-sub ${onAi ? 'on' : ''}`} title="AI Reviewer"><span className="side-label">AI Reviewer</span></Link>}
          </>
        )}
        {(has('TEAM') || has('TIME_APPROVE')) && <div className="side-section side-label">Admin</div>}
        {has('TIME_APPROVE') && <Link href="/time/approvals" onClick={() => pick('approvals')} className={`side-item ${onApprovals && !onApprDetail && !onApprReports ? 'on' : ''}`} title="Time approvals">{checkIc}<span className="side-label">Time approvals</span></Link>}
        {has('TIME_APPROVE') && (onApprovals || grp.approvals) && <Link href="/time/approvals/detailed" className={`side-item side-sub ${onApprDetail ? 'on' : ''}`} title="Detailed"><span className="side-label">Detailed</span></Link>}
        {has('TIME_APPROVE') && (onApprovals || grp.approvals) && <Link href="/time/approvals/reports" className={`side-item side-sub ${onApprReports ? 'on' : ''}`} title="Reports"><span className="side-label">Reports</span></Link>}
        {has('TEAM') && (
          <Link href="/admin/team" className={`side-item ${onTeam ? 'on' : ''}`} title="Team & access">
            {team}<span className="side-label">Team & access</span>
            {pending > 0 && <span className="side-badge side-badge-warn">{pending}</span>}
          </Link>
        )}
      </nav>
      <div className="side-bottom">
        <div className="side-user">
          <span className="avatar">{name.charAt(0)}</span>
          <span className="side-label"><b>{name}</b><small>{email}</small></span>
        </div>
        <form action={signOut}>
          <button className="side-item" title="Sign out">{out}<span className="side-label">Sign out</span></button>
        </form>
        <button className="side-toggle" onClick={toggle} aria-label="Collapse sidebar">{chevron}</button>
      </div>
    </aside>
  );
}
