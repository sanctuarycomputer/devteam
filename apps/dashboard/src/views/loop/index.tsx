// kit-996: the Loop page of the dashboard's / route, ported from index.html (loop's lines: the css-loop,
// css-loop-tabs and css-loop-tables regions, the html-loop markup, and the script's renderOoda, Decide's words, the
// loop-tables block, and the learning and loop-place blocks, which are src/lib/loop-*.ts). A server module: its
// markup is exported once into the page, and the script writes into it, as index.html's does. Below, every function
// another view calls from it (APPS.md, The view stubs' exports), each a hoisted function that calls loop's module at
// call time. Loop's modules import other views, so call these from a function another view runs later, never at its
// top level.
import './loop.css';
import './wire';
import * as Ooda from './ooda';
import * as Tables from './tables';
import * as Learning from '../../lib/loop-learning';
import * as Place from '../../lib/loop-place';
import LoopClient from './client';
import Card from '../../shared/ui/card';
import CardHead from '../../shared/ui/card-head';
import TabBar from '../../shared/ui/tab-bar';

export default function View() {
  return (
    <>
      <section id="loop" data-page="loop">
        {/* the bar as tabBar writes it, on Observe with no counts, until loopBar (loop-bar.ts) draws it: index.html's
            #loop-tabs starts empty and is drawn by the same call */}
        <div id="loop-tabs">
          <TabBar
            selected="observe"
            panel="loop-pane"
            tabs={[
              { id: 'observe', label: 'Observe' },
              { id: 'orient', label: 'Orient' },
              { id: 'decide', label: 'Decide' },
              { id: 'act', label: 'Act' },
            ]}
          />
        </div>
        <div id="loop-pane" role="tabpanel" aria-labelledby="tab-loop-pane-observe">
          <div className="loop-panel" data-panel="observe">
            <Card flush><CardHead icon="eye" label="Observations" growId="c-observe" /><div id="observations"></div></Card>
          </div>
          <div className="loop-panel" data-panel="orient" hidden>
            <Card flush><CardHead icon="book-open" label="Knowledge" growId="c-orient" /><div id="knowledge"></div></Card>
          </div>
          <div className="loop-panel" data-panel="decide" hidden>
            <Card flush><CardHead icon="scale" label="Decisions" growId="c-decide" /><div id="decisions-feed"></div></Card>
          </div>
          <div className="loop-panel" data-panel="act" hidden>
            <Card flush><CardHead icon="zap" label="Acts" growId="c-act" /><div id="acts-feed"></div></Card>
          </div>
        </div>
      </section>
      <LoopClient />
    </>
  );
}

export function correctBtn(...a: Parameters<typeof Tables.correctBtn>): ReturnType<typeof Tables.correctBtn> {
  return Tables.correctBtn(...a);
}

export function decideRows(...a: Parameters<typeof Ooda.decideRows>): ReturnType<typeof Ooda.decideRows> {
  return Ooda.decideRows(...a);
}

export function fromWords(...a: Parameters<typeof Place.fromWords>): ReturnType<typeof Place.fromWords> {
  return Place.fromWords(...a);
}

export function lineageList(...a: Parameters<typeof Place.lineageList>): ReturnType<typeof Place.lineageList> {
  return Place.lineageList(...a);
}

export function lineChart(...a: Parameters<typeof Learning.lineChart>): ReturnType<typeof Learning.lineChart> {
  return Learning.lineChart(...a);
}

export function loopPlace(...a: Parameters<typeof Place.loopPlace>): ReturnType<typeof Place.loopPlace> {
  return Place.loopPlace(...a);
}

export function matchedWords(...a: Parameters<typeof Ooda.matchedWords>): ReturnType<typeof Ooda.matchedWords> {
  return Ooda.matchedWords(...a);
}

export function recordHref(...a: Parameters<typeof Place.recordHref>): ReturnType<typeof Place.recordHref> {
  return Place.recordHref(...a);
}

export function renderLoop(...a: Parameters<typeof Tables.renderLoop>): ReturnType<typeof Tables.renderLoop> {
  return Tables.renderLoop(...a);
}

export function renderOoda(...a: Parameters<typeof Ooda.renderOoda>): ReturnType<typeof Ooda.renderOoda> {
  return Ooda.renderOoda(...a);
}
