import { movementTitle, sources } from "./finance.ts";
import { cleanLabel, StatementFile, statementTypeface, textRuns } from "./statementFont.ts";
import type { SalesStatement } from "./statementData.ts";

const H = 842, margin = 24, R = 571, inner = 547, rowH = 40;
const ink = "#12392e", pine = "#074835", muted = "#4b685f", sage = "#e7f1eb", green = "#126b4c";
const gold = "#ffdda0", sep = "#d8e3dc", negative = "#9b352b", white = "#ffffff";
const n = (value: number) => String(+value.toFixed(3));
const colors = new Map<string,string>();
function color(value: string) {
  if (!colors.has(value)) colors.set(value,[1,3,5].map(i=>n(parseInt(value.slice(i,i+2),16)/255)).join(" ")+" rg ");
  return colors.get(value)!;
}
const money = new Intl.NumberFormat("en-US",{maximumFractionDigits:2});
const fmt = (v: number) => money.format(v === 0 ? 0 : v);
const signed = (v: number) => v > 0 ? "+"+fmt(v) : fmt(v);
const tone = (v: number) => v < 0 ? negative : v > 0 ? green : muted;
const date = (iso: string) => iso.split("-").reverse().join("/");
const stamp = new Intl.DateTimeFormat("en-GB", {
  timeZone:"Asia/Damascus",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23",
});
const points = [564,497,422,240,167,96];
const widths = [57,66,173,64,64,66];
const headings = ["التاريخ والوقت","المرجع","الحركة والجهة","الأثر على المتاح","المتاح قبل","المتاح بعد"];

// The caller has already checked every page against the same server snapshot.
// Keep the complete period summary even when only a filtered set is printed.
export async function createStatementPDF(
  name: string, dataset: SalesStatement, labels: string,
  fonts: [Uint8Array,Uint8Array], signal: AbortSignal,
) {
  signal.throwIfAborted();
  const {period,rows} = dataset;
  if (dataset.next || rows.length!==dataset.count || rows.some((r,i)=>!Number.isFinite(Date.parse(r.at)) ||
    ![r.before,r.after,r.delta,r.face].every(Number.isFinite) ||
    Math.abs(r.before + r.delta - r.after) > .001 || (i>0 && Date.parse(rows[i-1].at)>Date.parse(r.at)))) {
    throw Error("تعذّر مطابقة حركات الكشف");
  }
  const pdf = new StatementFile();
  const faces = fonts.map((bytes,i)=>statementTypeface(bytes,!!i));
  const title = dataset.role==="supervisor" ? "كشف حركات الرصيد" : "كشف الرصيد الموحّد";
  const role = dataset.role==="general" ? "مديرة مبيعات عامة" : dataset.role==="manager" ? "مديرة مبيعات فريق" : dataset.role==="supervisor" ? "مشرفة الفريق" : "";
  const owner = [name,role].filter(Boolean).join(" · ");
  const dates = period.from===period.to ? date(period.to) : date(period.from)+" حتى "+date(period.to);
  const filtered = !!(dataset.filtered || labels);
  const label = filtered ? "كشف مصفى" : "كشف كامل للفترة";
  const filters = cleanLabel(labels).match(/.{1,93}(?:\s|$)|.{1,93}/gu) || [];
  if (filters.length>25) throw Error("تعذّر عرض فلاتر الكشف");
  const contents: string[] = [];
  let ops = "";
  const rect = (x:number,y:number,w:number,h:number,c:string) => {
    ops += color(c) + [x,H-y-h,w,h].map(n).join(" ") + " re f\n";
  };
  function pen(x:number,y:number,line:string,max:number,size=9,bold=false,c=ink,align="r") {
    const b = Number(bold), words = textRuns(line,b,faces[b]);
    if (!words.length) return;
    const units = words.reduce((v,t)=>v+t.width+.255,-.255);
    const multiplier = Math.min(1,max/(size*units)), fontSize = size*Math.max(.84,multiplier);
    const scale = multiplier*size/fontSize;
    let pos = x-(align==="l"?0:align==="c"?.5:1)*units*size*multiplier;
    ops += color(c)+"BT ";
    for (const t of words) {
      ops += "/"+t.font+" "+n(fontSize)+" Tf "+n(scale)+" 0 0 1 "+n(pos)+" "+n(H-y)+" Tm <"+t.text+"> Tj ";
      pos += (t.width+.255)*size*multiplier;
    }
    ops += "ET\n";
  }
  function summary() {
    rect(margin,80,inner,50,sage);
    const chunks: [string,number][] = [["المتاح أول الفترة",period.open],["المتاح آخر الفترة",period.close],["المتاح الآن",dataset.available]];
    chunks.forEach(([k,v],i)=>{
      const right = R-i*182;
      if (i) rect(right,89,.7,32,"#bdd3c7");
      pen(right-12,97,k,154,8.8,true,muted);
      pen(right-12,119,fmt(v),154,15.5,true,pine);
    });
    const totals: [string,number|undefined][] = [["الإضافات",period.plus],["الحسميات",-period.minus],
      ["الحجوزات الجديدة",period.heldIn],["فك الحجز والتسوية",period.heldOut],["المحجوز آخر الفترة",period.heldClose]];
    totals.forEach(([k,v],i)=>{
      pen(R-i*109-8,145,k,101,8.2,true,muted);
      pen(R-i*109-8,160,v==null?"-":fmt(v),101,9.4,true,ink);
    });
    rect(margin,168,inner,.6,sep);
    const held = period.heldOpen!=null && period.heldClose!=null ?
      " · المحجوز أولها "+fmt(period.heldOpen)+" · تغير المحجوز "+signed(period.heldClose-period.heldOpen) : "";
    pen(R-4,181,"ملخص الفترة يشمل جميع الحركات"+held,inner-8,8,false,muted);
    if (period.sums) {
      const groups = sources.slice(0,dataset.role==="supervisor" ? 2 : 4);
      groups.forEach((source,i)=>{
        const width = inner/groups.length;
        pen(R-8-i*width,198,source+" · "+fmt(period.sums![i]),width-12,8.35,true,pine);
      });
    }
    filters.forEach((f,i)=>pen(R-4,214+13*i,f,inner-8,8.2,true,pine));
  }
  const firstTop = 253+13*filters.length;
  const count = (top:number)=>Math.floor((791-top)/rowH);
  const pages = 1+Math.max(0,Math.ceil((rows.length-count(firstTop))/count(127)));
  let from = 0;
  for(let idx=0;idx<pages;idx++) {
    signal.throwIfAborted();
    const top = idx ? 127 : firstTop;
    const portion = rows.slice(from,from+count(top));
    ops = "";
    rect(margin,21,inner,55,pine);
    rect(R-2.5,21,2.5,55,"#d8a757");
    pen(557,44,title,240,15,true,white);
    pen(557,64,owner,240,9,true,gold);
    pen(37,44,"NatureCare",115,14.1,true,gold,"l");
    pen(37,64,label+" · "+dates,246,8.8,false,white,"l");
    if (!idx) summary();
    const index = idx ? "الحركات "+(from+1)+" - "+(from+portion.length)+" من "+rows.length : "عدد الحركات "+rows.length;
    pen(R-4,top-32,index+" · من الأقدم إلى الأحدث",260,8.7,true,pine);
    pen(margin+4,top-32,"أثر "+(filtered?"النتائج المصفاة":"الفترة")+" على المتاح "+signed(dataset.delta),258,8.7,true,ink,"l");
    rect(margin,top-24,inner,24,"#dcece3");
    headings.forEach((h,i)=>pen(points[i],top-9,h,widths[i],8.5,true,pine));
    if (!portion.length) pen(297,top+44,"لا توجد حركات ضمن هذا الاختيار",460,11,true,muted,"c");
    portion.forEach((row,j)=>{
      const y = top+rowH*j;
      if (j%2===0) rect(margin,y,inner,rowH,"#f5f8f5");
      rect(margin,y+rowH-.4,inner,.4,sep);
      const cell = (col:number,str:string,dy=16,heavy=false,c=ink,sz=8.4)=>pen(points[col],y+dy,str,widths[col],sz,heavy,c);
      const parts = Object.fromEntries(stamp.formatToParts(new Date(row.at)).map(x=>[x.type,x.value]));
      cell(0,[parts.day,parts.month,parts.year].join("/"),16,false,ink,8.2);
      cell(0,parts.hour+":"+parts.minute,29,false,muted,8);
      cell(1,row.order!=null?"طلب "+row.order:row.ref,16,true,pine);
      cell(1,row.teamNumber!=null?"فريق "+row.teamNumber:"حركة "+row.uid,29,false,muted,7.4);
      const source = row.source==null ? "" : sources[row.source];
      const route = row.source===3 && row.route ? "عبر "+row.route : "";
      const party = row.team || row.customer || row.reason || "";
      const who = row.team ? [row.supervisor,route,row.customer].filter(Boolean).join(" · ") : "";
      cell(2,movementTitle(row)+(row.kind==="return"&&source ? " · "+source : ""),12,true,pine,8.5);
      cell(2,party,24,false,ink,8.1);
      if (who) cell(2,who,35,false,muted,7.7);
      const payout = row.kind==="paid" || row.kind==="hold" || row.kind==="release";
      cell(3,signed(row.delta),payout || row.base!=null?16:23,true,tone(row.delta),8.9);
      if (payout) cell(3,(row.kind==="paid"?"صرف ":row.kind==="release"?"فك حجز ":"حجز ")+fmt(row.face),29,false,muted,7.7);
      else if (row.base!=null) cell(3,"الأساس "+fmt(row.base),29,false,muted,7.6);
      cell(4,fmt(row.before),23,false,muted,8.6);
      cell(5,fmt(row.after),23,true,pine,8.8);
    });
    rect(margin,795,inner,.8,"#b7cec1");
    pen(R-2,809,"الصفحة "+(idx+1)+" من "+pages+" · ل.س",241,8.3,true,muted);
    pen(margin+2,809,filtered?"المتاح قبل كل حركة وبعدها يعكس كامل الحساب":"الصرف من المحجوز يثبت مرة واحدة دون خصم ثان من المتاح",298,7.8,false,muted,"l");
    contents.push(await pdf.stream(ops));
    from += portion.length;
    if (idx%2===0) await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  signal.throwIfAborted();
  const embedded = await Promise.all(faces.map(face=>face.embed(pdf)));
  signal.throwIfAborted();
  const latin = ["Helvetica","Helvetica-Bold"].map(f=>pdf.register("<< /Type /Font /Subtype /Type1 /BaseFont /"+f+" /Encoding /WinAnsiEncoding >>"));
  const resources = pdf.register("<< /Font << /A0 "+embedded[0]+" /A1 "+embedded[1]+" /L0 "+latin[0]+" /L1 "+latin[1]+" >> >>");
  for (const content of contents) pdf.children.push(pdf.register("<< /Type /Page /Parent "+pdf.pages+
    " /MediaBox [0 0 595 842] /Resources "+resources+" /Contents "+content+" >>"));
  return pdf.serialize();
}
