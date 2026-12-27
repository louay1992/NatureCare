// The console's styles are written in px. A browser's text size setting only reaches sizes in rem, so the build writes
// the size of every text in rem: 16px = 1rem, the same picture at the setting browsers come with. The width conditions
// become em with them: larger text gets the layout of a narrower screen, as it does with zoom, and console-*.js asks the
// same conditions. The sources stay in px, and a new style needs nothing. A text that must stop growing somewhere takes
// its size from a property of its own: --tab-text:min(.75rem,16px).
const number=n=>String(Number((n/16).toFixed(5))).replace(/^0(?=\.)/,'');
const px=(text,unit)=>text.replace(/(?<![\w.-])(\d*\.?\d+)px\b/g,(all,n)=>number(Number(n))+unit);
// «max-width:760px» and «min-width:761px» are one border: at 125% they would leave a width between them with neither.
const width=(part,unit)=>px(part.replace(/(min-width\s*:\s*)(\d*1)px/,(all,name,n)=>name+(Number(n)-.98)+'px'),unit);
const TEXT=/(?<=[{;\s])((?:font-size|line-height|--body-size|--rec-type|--rec-caption|--sidebar)\s*:|font\s*:)([^;}]*)/g;
// Text cut to one line keeps showing as many letters.
const CUT=/((?:\.clip|\.products-cell)\)?\s*\{[^}]*?max-width\s*:)([^;}]*)/g;
const QUERY=/@(media|container)[^{]*/g;
const WIDTH=/(?:(?:min|max)-)?width\s*(?::|[<>]=?)\s*[\d.]+px/g;
function textSizeStyles(css){
 const sized=(all,name,value)=>name+px(value,'rem');
 return css.replace(TEXT,sized).replace(CUT,sized)
  .replace(QUERY,(query,kind)=>query.replace(WIDTH,part=>width(part,kind==='media'?'em':'rem')));
}
const textSizeScript=js=>js.replace(/\((?:min|max)-width:\s*[\d.]+px\)/g,part=>width(part,'em'));
module.exports={textSizeStyles,textSizeScript};
