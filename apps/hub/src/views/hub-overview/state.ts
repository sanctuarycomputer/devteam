// kit-1008 ruling 2: hub-overview's top-level state that another view of hub.html reads (compat-scan's
// cross-view state rule). The view's port reads and writes it here.
export const hubOverviewState = {
  HUB_VIEWS: ['overview', 'terminal', 'settings'],
  // what the box's alert text is now, and what it was until no tab folds it any more (hub.html's BOXMEM; ruling
  // m-20261129-025324977): the Overview's paint and, after kit-1011, the shell's tabs read it through the alerts lib
  BOXMEM: { now: null as string | null, was: null as string | null },
};
