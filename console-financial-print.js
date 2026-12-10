import {financialPdfHtml} from './console-financial-export.js';

// The opener passes a server-authorized snapshot in memory. Nothing is in the URL or storage.
window.renderFinancialStatement = async (report,labels) => {
 const parsed=new DOMParser().parseFromString(financialPdfHtml(report,labels,location.origin),'text/html');
 document.title=parsed.title;
 document.head.append(parsed.querySelector('style'));
 document.body.replaceChildren(...parsed.body.childNodes);
 await Promise.all([document.fonts.load('11px NCArabic'),document.fonts.load('700 11px NCArabic')]);
 await document.fonts.ready;
 document.querySelector('[data-print]').addEventListener('click',()=>window.print());
};
