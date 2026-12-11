import { errorText, isConnected } from '@/lib/clickup';
import { myOpenTasks, spaceTree } from '@/lib/clickupData';
import { SPACE_ID } from '@/lib/clickupView';
import type { TimeTask } from '@/lib/timeShared';

/** The client and task lists for the pickers, and a hint when they could not be loaded. Clients are the ClickUp Fulfillment folders; tasks are only this person's open ones. */
export async function pickers(userId: string): Promise<{ projects: string[]; tasks: TimeTask[]; hint: string }> {
  if (!(await isConnected(userId))) return { projects: [], tasks: [], hint: 'Connect ClickUp on the Tasks page to pick a client and task. You can still track time without them.' };
  try {
    const [tree, mine] = await Promise.all([spaceTree(userId), myOpenTasks(userId)]);
    return {
      projects: tree.folders.map((f) => f.name).sort((a, b) => a.localeCompare(b)),
      tasks: mine.filter((t) => t.space?.id === SPACE_ID).map((t) => ({ id: t.id, name: t.name, project: t.folder?.name ?? '' })),
      hint: '',
    };
  } catch (e) { return { projects: [], tasks: [], hint: `${errorText(e)} You can still track time without picking a client or task.` }; }
}
