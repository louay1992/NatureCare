// The bar at the foot of a record's window. It names the step that comes next; the others stand after it, and on a phone behind
// «إجراءات أخرى» (console-order-page.js opens them from any window). «إغلاق» is a quiet way out: a green button never only closes.
// The order's page has it since it was drawn anew (orderActionButtons, console-forms.js), and every other record takes it from here.
import {button} from './console-views.js';

const ROOM=2;
/**
 * next: the button of the step that comes next, '' when nothing waits. others: the buttons of what else may be done, in their
 * order, a step that takes something back last. More of them than `room` stand as a block in the page beside a list. tools: others
 * that stand in the bar whatever their number. close: the button of the way out, for a window with one of its own, '' for none. note: words under the block.
 * → {footer, block}: the bar, and the block for the end of the page.
 */
export function recordBar({next='',others=[],tools=[],close,room=ROOM,note='',id=''}={}){
 let rest=others.filter(Boolean),near=tools.filter(Boolean);
 // Nothing waits: the first of the others takes its place, in its own colour.
 const lead=next||rest.shift()||near.shift()||'';
 if(rest.length<=room){near=[...rest,...near];rest=[];}
 const out=close??button('إغلاق','close','',lead?'text':'secondary');
 const more=rest.length||near.length?button('إجراءات أخرى','order-more',id,'secondary','dots-three'):'';
 return {footer:`<footer class="sheet-footer order-manage" role="presentation">${lead}${more}${near.join('')}${out&&out.replace('class="button','class="button record-close')}</footer>`,
  block:rest.length?`<section class="detail-block order-actions"><h3>إجراءات أخرى</h3><div class="button-row wrap">${rest.join('')}</div>${note}</section>`:''};
}
