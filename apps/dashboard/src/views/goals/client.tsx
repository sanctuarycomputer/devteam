'use client';
// kit-992: goals's client code. Its top level runs once when its chunk loads in the browser and registers goals's 4
// COMPAT globals (closedGoalCardHtml, drawFleet, goalState, renderGoals): each the binding goals's own modules use.
// expose() registers nothing on the server. GoalsClient renders nothing; its one effect runs bootGoals() once, behind
// this module's flag, so a remount (development's double effect) adds no second listener.
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { closedGoalCardHtml, goalState, goalStepData } from './cards';
import { drawFleet } from './fleet';
import { bootGoals, moveGoal, renderGoals } from './order';
import { goalsState } from './state';

expose('closedGoalCardHtml', closedGoalCardHtml);
expose('drawFleet', drawFleet);
expose('goalState', goalState);
expose('renderGoals', renderGoals);

let booted = false; // bootGoals() has run

export default function GoalsClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootGoals();
  }, []);
  return null;
}
// index.html's `function goalStepData` (:4289), read by test/dashboard-overview-goals.test.mjs
expose('goalStepData', goalStepData);
// kit-1782: a carry-over: test/flash-not-saved.test.mjs calls it in the page (APPS.md, the kit-1782 line)
expose('moveGoal', moveGoal);
// index.html's top-level `let FLEET` (index.html:4323), read by test/dashboard-pages.test.mjs
if (typeof window !== 'undefined') Object.defineProperty(window, 'FLEET', { get: () => goalsState.FLEET, set: (v: any) => { goalsState.FLEET = v; }, configurable: false });
