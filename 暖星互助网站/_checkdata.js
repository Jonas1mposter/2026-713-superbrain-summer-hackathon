const fs=require('fs');
global.window={}; global.localStorage={getItem:()=>null,setItem:()=>{}};
eval(fs.readFileSync('assets/js/lang.js','utf8'));
const DICT=window.I18N.DICT; const en=DICT['en']||{};
// load data.js (defines const SCIENCE_DATA, MATERIALS, ORGS, EMERGENCY)
eval(fs.readFileSync('assets/js/data.js','utf8')+'\nglobal.SCIENCE_DATA=SCIENCE_DATA;');
const SCIENCE_DATA=global.SCIENCE_DATA;
function chk(label, arr){
  const miss=[];
  arr.forEach(s=>{ if(s && /[\u4e00-\u9fa5]/.test(s) && !Object.prototype.hasOwnProperty.call(en,s)) miss.push(s); });
  console.log('\n=== '+label+' missing:'+miss.length+' ===');
  miss.forEach(s=>console.log('::'+s));
}
// SCIENCE_DATA: object of category -> [{title,summary,body}]
let sci=[];
Object.keys(SCIENCE_DATA).forEach(k=>SCIENCE_DATA[k].forEach(a=>{sci.push(a.title);sci.push(a.summary);sci.push(a.body);}));
chk('SCIENCE_DATA', sci);
