/* Local metadata adapter: evaluates the declarative plan without contacting ServiceNow. */
const fs=require('node:fs'),vm=require('node:vm');
const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const db=input.records, touched={}, idMap=input.id_map||{}, pool=input.ids;
let cursor=0;
const allocated=new Set(Object.values(idMap));
function identity(key){if(idMap[key])return idMap[key];while(cursor<pool.length&&allocated.has(pool[cursor]))cursor++;if(cursor>=pool.length)throw Error('Instance identity pool exhausted');const id=pool[cursor++];allocated.add(id);idMap[key]=id;return id;}
function val(v){if(v===null||v===undefined)return '';return String(v);}
function field(row,f){if(f==='sys_ui_section.name'){const s=(db.sys_ui_section||[]).find(x=>x.sys_id===row.sys_ui_section);return s?s.name:'';}return val(row[f]);}
class Record{
 constructor(t){this.t=t;this.r={};this.filters=[];this.rows=[];this.i=-1;this.sort=[];}
 addQuery(f,op,v){if(v===undefined){v=op;op='=';}this.filters.push([f,op,val(v)]);}
 addNotNullQuery(f){this.addQuery(f,'!=','');}setLimit(n){this.limit=n;}orderBy(f){this.sort.push(f);}orderByDesc(f){this.sort.push(f);}
 query(){this.rows=(db[this.t]||[]).filter(r=>this.filters.every(([f,op,v])=>op==='='?field(r,f)===v:op==='!='?field(r,f)!==v:op==='NOT LIKE'?!field(r,f).includes(v):false));this.rows.sort((a,b)=>{for(const f of this.sort){if(field(a,f)<field(b,f))return -1;if(field(a,f)>field(b,f))return 1;}return 0;});if(this.limit)this.rows=this.rows.slice(0,this.limit);this.i=-1;}
 next(){if(++this.i>=this.rows.length)return false;this.r={...this.rows[this.i]};return true;}hasNext(){return this.i+1<this.rows.length;}
 get(id){const r=(db[this.t]||[]).find(r=>r.sys_id===id);if(!r)return false;this.r={...r};return true;}
 initialize(){this.r={};}getValue(f){return val(this.r[f]);}getUniqueValue(){return this.r.sys_id;}
 isValidField(f){return f==='sys_scope'||f==='sys_package'||(input.schema[this.t]||[]).includes(f);}
 setValue(f,v){this.r[f]=val(v);}save(){
  const key=this.t+':'+JSON.stringify(this.filters);
  if(!this.r.sys_id)this.r.sys_id=identity(key);
  const rows=db[this.t]||=[];const index=rows.findIndex(r=>r.sys_id===this.r.sys_id);
  if(index<0)rows.push({...this.r});else rows[index]={...this.r};
  (touched[this.t]||={})[this.r.sys_id]={...this.r};return this.r.sys_id;
 }insert(){return this.save();}update(){return this.save();}
}
class Aggregate extends Record{
 addAggregate(op,f){this.agg=[op,f];}query(){super.query();this.result=Math.max(0,...this.rows.map(r=>Number(r[this.agg[1]]||0)));this.rows=[{}];this.i=-1;}getAggregate(){return String(this.result);}
}
const service=fs.readFileSync('features/server/LegalPractice.js','utf8');
const source=fs.readFileSync('features/server/install.js','utf8').replace("'__LEGAL_SERVICE_SOURCE__'",JSON.stringify(service));
vm.runInNewContext(source,{GlideRecord:Record,GlideAggregate:Aggregate,gs:{hasRole:()=>true,info:()=>{}}});
fs.writeFileSync(process.argv[3],JSON.stringify({touched,id_map:idMap,records:db},null,2));
