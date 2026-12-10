// kit-998: the peek-kinds view of the dashboard's / route: the content of each kind of peek, ported from index.html
// (peek-kinds' lines 5892-6151, 6197-6466 and 6514-6884) into seven modules and lib/peek-kinds-jobs.ts. Peeks' drawer
// (kit-997) calls these openers. A server module: it renders PeekKindsClient, which puts the page's globals on window.
// Below, every function another view calls from it (APPS.md, The view stubs' exports): each a hoisted function that
// calls peek-kinds' module at call time. Peek-kinds' modules import other views, so call these from a function another
// view runs later, never at its top level.
import * as Tickets from './tickets';
import * as GoalPeek from './goal-peek';
import * as Goals from './goals';
import * as Records from './records';
import * as Lineage from './lineage';
import * as Messages from './messages';
import * as Files from './files';
import * as Jobs from '../../lib/peek-kinds-jobs';
import PeekKindsClient from './client';

export default function View() {
  return <PeekKindsClient />;
}

export function hoursWords(...a: Parameters<typeof Lineage.hoursWords>): ReturnType<typeof Lineage.hoursWords> {
  return Lineage.hoursWords(...a);
}

export function openAct(...a: Parameters<typeof Records.openAct>): ReturnType<typeof Records.openAct> {
  return Records.openAct(...a);
}

export function openBuiltin(...a: Parameters<typeof GoalPeek.openBuiltin>): ReturnType<typeof GoalPeek.openBuiltin> {
  return GoalPeek.openBuiltin(...a);
}

export function openDecision(...a: Parameters<typeof Records.openDecision>): ReturnType<typeof Records.openDecision> {
  return Records.openDecision(...a);
}

export function openFeature(...a: Parameters<typeof Goals.openFeature>): ReturnType<typeof Goals.openFeature> {
  return Goals.openFeature(...a);
}

export function openFile(...a: Parameters<typeof Files.openFile>): ReturnType<typeof Files.openFile> {
  return Files.openFile(...a);
}

export function openGoal(...a: Parameters<typeof Goals.openGoal>): ReturnType<typeof Goals.openGoal> {
  return Goals.openGoal(...a);
}

export function openJob(...a: Parameters<typeof GoalPeek.openJob>): ReturnType<typeof GoalPeek.openJob> {
  return GoalPeek.openJob(...a);
}

export function openLearning(...a: Parameters<typeof Lineage.openLearning>): ReturnType<typeof Lineage.openLearning> {
  return Lineage.openLearning(...a);
}

export function openLesson(...a: Parameters<typeof Records.openLesson>): ReturnType<typeof Records.openLesson> {
  return Records.openLesson(...a);
}

export function openMilestone(...a: Parameters<typeof Goals.openMilestone>): ReturnType<typeof Goals.openMilestone> {
  return Goals.openMilestone(...a);
}

export function openObservation(...a: Parameters<typeof Lineage.openObservation>): ReturnType<typeof Lineage.openObservation> {
  return Lineage.openObservation(...a);
}

export function openPlanner(...a: Parameters<typeof Messages.openPlanner>): ReturnType<typeof Messages.openPlanner> {
  return Messages.openPlanner(...a);
}

export function openProblem(...a: Parameters<typeof Lineage.openProblem>): ReturnType<typeof Lineage.openProblem> {
  return Lineage.openProblem(...a);
}

export function openQuestion(...a: Parameters<typeof Messages.openQuestion>): ReturnType<typeof Messages.openQuestion> {
  return Messages.openQuestion(...a);
}

export function openRelease(...a: Parameters<typeof Goals.openRelease>): ReturnType<typeof Goals.openRelease> {
  return Goals.openRelease(...a);
}

export function openRetro(...a: Parameters<typeof Records.openRetro>): ReturnType<typeof Records.openRetro> {
  return Records.openRetro(...a);
}

export function openSignal(...a: Parameters<typeof Lineage.openSignal>): ReturnType<typeof Lineage.openSignal> {
  return Lineage.openSignal(...a);
}

export function openStory(...a: Parameters<typeof Goals.openStory>): ReturnType<typeof Goals.openStory> {
  return Goals.openStory(...a);
}

export function openThread(...a: Parameters<typeof Messages.openThread>): ReturnType<typeof Messages.openThread> {
  return Messages.openThread(...a);
}

export function openTicket(...a: Parameters<typeof Tickets.openTicket>): ReturnType<typeof Tickets.openTicket> {
  return Tickets.openTicket(...a);
}

export function openWave(...a: Parameters<typeof Goals.openWave>): ReturnType<typeof Goals.openWave> {
  return Goals.openWave(...a);
}

export function recBuiltinNext(...a: Parameters<typeof GoalPeek.recBuiltinNext>): ReturnType<typeof GoalPeek.recBuiltinNext> {
  return GoalPeek.recBuiltinNext(...a);
}

export function recEvery(...a: Parameters<typeof Jobs.recEvery>): ReturnType<typeof Jobs.recEvery> {
  return Jobs.recEvery(...a);
}

export function recKind(...a: Parameters<typeof Jobs.recKind>): ReturnType<typeof Jobs.recKind> {
  return Jobs.recKind(...a);
}

export function recLast(...a: Parameters<typeof GoalPeek.recLast>): ReturnType<typeof GoalPeek.recLast> {
  return GoalPeek.recLast(...a);
}

export function recList(...a: Parameters<typeof GoalPeek.recList>): ReturnType<typeof GoalPeek.recList> {
  return GoalPeek.recList(...a);
}

export function recNext(...a: Parameters<typeof GoalPeek.recNext>): ReturnType<typeof GoalPeek.recNext> {
  return GoalPeek.recNext(...a);
}

export function recProposals(...a: Parameters<typeof GoalPeek.recProposals>): ReturnType<typeof GoalPeek.recProposals> {
  return GoalPeek.recProposals(...a);
}

export function recWord(...a: Parameters<typeof Jobs.recWord>): ReturnType<typeof Jobs.recWord> {
  return Jobs.recWord(...a);
}

export function refetchFile(...a: Parameters<typeof Files.refetchFile>): ReturnType<typeof Files.refetchFile> {
  return Files.refetchFile(...a);
}

export function renderMermaid(...a: Parameters<typeof Files.renderMermaid>): ReturnType<typeof Files.renderMermaid> {
  return Files.renderMermaid(...a);
}

export function retroDate(...a: Parameters<typeof Records.retroDate>): ReturnType<typeof Records.retroDate> {
  return Records.retroDate(...a);
}

export function signalTitle(...a: Parameters<typeof Lineage.signalTitle>): ReturnType<typeof Lineage.signalTitle> {
  return Lineage.signalTitle(...a);
}
