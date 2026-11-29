/**
 * The one weight a panel's destructive action is allowed to have: a ghost
 * button in the danger ink. The map panels wore it first (`PanelDangerFooter`);
 * the relationship, faction and fact panels ended in a full-width filled red
 * button, the loudest thing on each (UX-3-22, D-8), and wear it now too.
 */
export const QUIET_DANGER = 'w-full gap-1.5 text-[hsl(var(--danger-ink))] hover:bg-[hsl(var(--danger-ink)/0.1)] hover:text-[hsl(var(--danger-ink))]'
