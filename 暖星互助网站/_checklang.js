const fs=require('fs');
global.window={}; global.localStorage={getItem:()=>null,setItem:()=>{}};
eval(fs.readFileSync('assets/js/lang.js','utf8'));
const DICT=window.I18N.DICT;
const en=DICT['en']||{};
const app=fs.readFileSync('assets/js/app.js','utf8');
const re=/\bt\(\s*'((?:[^'\\]|\\.)*)'\s*[,)]/g;
const re2=/\bt\(\s*"((?:[^"\\]|\\.)*)"\s*[,)]/g;
const found=new Set();
let m;
while((m=re.exec(app))){found.add(m[1].replace(/\\'/g,"'"));}
while((m=re2.exec(app))){found.add(m[1].replace(/\\"/g,'"'));}
const missing=[];
for(const s of found){
  if(!/[\u4e00-\u9fa5]/.test(s)) continue;
  if(!Object.prototype.hasOwnProperty.call(en,s)) missing.push(s);
}
console.log('TOTAL t() chinese keys:',[...found].filter(s=>/[\u4e00-\u9fa5]/.test(s)).length);
console.log('MISSING in en:',missing.length);
missing.forEach(s=>console.log('::'+s));
