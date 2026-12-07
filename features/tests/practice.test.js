const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const P='x_2326424_legal_0_';
let db, roles, user, groups, sequence, legal, context;
function value(v){return v===null||v===undefined?'':String(v);}
class Record {
    constructor(table){this.table=table;this.data={};this.filters=[];this.rows=[];this.position=-1;this.sort=[];}
    getTableName(){return this.table;}
    initialize(){this.data={sys_id:'test-'+(++sequence)};}
    getUniqueValue(){return value(this.data.sys_id);}
    getValue(f){return value(this.data[f]);}
    setValue(f,v){this.data[f]=value(v);}
    get(id){const row=(db[this.table]||[]).find(x=>x.sys_id===id);if(!row)return false;this.data={...row};return true;}
    addQuery(f,op,v){if(v===undefined){v=op;op='=';}const clause=[f,op,value(v)];this.filters.push([clause]);return {addOrCondition:(f,v)=>{this.filters[this.filters.length-1].push([f,'=',value(v)]);}};}
    addNullQuery(f){this.addQuery(f,'');}
    addNotNullQuery(f){this.addQuery(f,'!=','');}
    addEncodedQuery(q){q.split('^').filter(Boolean).forEach(s=>{let m=s.match(/^(.+?)(ISEMPTY|IN|!=|>=|<=|=|<|>)(.*)$/);if(!m)throw Error('Unsupported mock query '+s);this.addQuery(m[1],m[2],m[3]);});}
    orderBy(f){this.sort.push([f,1]);}orderByDesc(f){this.sort.push([f,-1]);}setLimit(n){this.limit=n;}
    query(){
        const match=(row,[f,op,v])=>{const x=value(row[f]);switch(op){case '=':return x===v||['true','1'].includes(x)&&['true','1'].includes(v);case '!=':return x!==v;case 'IN':return v.split(',').includes(x);case 'ISEMPTY':return !x;case '>=':return x>=v;case '<=':return x<=v;case '<':return x<v;case '>':return x>v;case 'NOT LIKE':return !x.includes(v);default:throw Error(op);}};
        this.rows=(db[this.table]||[]).filter(r=>this.filters.every(or=>or.some(c=>match(r,c))));
        this.rows.sort((a,b)=>{for(const [f,d]of this.sort){if(value(a[f])<value(b[f]))return -d;if(value(a[f])>value(b[f]))return d;}return 0;});
        if(this.limit)this.rows=this.rows.slice(0,this.limit);this.position=-1;
    }
    next(){this.position++;if(this.position>=this.rows.length)return false;this.data={...this.rows[this.position]};return true;}
    hasNext(){return this.position+1<this.rows.length;}
    insert(){if(!this.data.sys_id)this.data.sys_id='test-'+(++sequence);(db[this.table]||=[]).push({...this.data});return this.data.sys_id;}
    update(){const list=db[this.table]||=[];const i=list.findIndex(r=>r.sys_id===this.data.sys_id);if(i<0)throw Error('Missing update '+this.table);list[i]={...this.data};return this.data.sys_id;}
    isValidField(){return true;}operation(){return 'update';}
}
class Aggregate extends Record{
    addAggregate(op,f){this.aggregate=[op,f];}
    query(){super.query();const rows=this.rows;const [op,f]=this.aggregate;this.result=op==='MAX'?Math.max(0,...rows.map(x=>Number(x[f]||0))):rows.reduce((n,x)=>n+Number(x[f]||0),0);this.rows=[{}];this.position=-1;}
    getAggregate(){return value(this.result);}
}
class DateTime{
    constructor(s){this.date=new Date(s?value(s).replace(' ','T')+'Z':'2026-12-07T10:00:00Z');}
    getValue(){return this.date.toISOString().slice(0,19).replace('T',' ');}getNumericValue(){return this.date.getTime();}addDaysUTC(n){this.date.setUTCDate(this.date.getUTCDate()+n);}
}
function row(t,data){const r=new Record(P+t);r.data={sys_id:'test-'+(++sequence),...data};(db[P+t]||=[]).push({...r.data});return r;}
function clone(r){const n=new Record(r.table);n.data={...r.data};return n;}
beforeEach(()=>{
    db={};roles=new Set(['x_2326424_legal_0.legal_team_member']);groups=new Set();user='alice';sequence=0;
    context=vm.createContext({Class:{create:()=>function(){this.initialize();}},GlideRecord:Record,GlideAggregate:Aggregate,GlideDateTime:DateTime,GlideSysAttachment:function(){this.copy=()=>[];},gs:{hasRole:r=>roles.has(r),getUserID:()=>user,getUser:()=>({isMemberOf:g=>groups.has(g)}),nowDate:()=> '2026-12-07',eventQueue:()=>{},info:()=>{}}});
    vm.runInContext(fs.readFileSync('features/server/LegalPractice.js','utf8'),context);legal=new context.LegalPractice();
});
function matter(){row('rate_card',{active:'true',billing_currency:'gbp',valid_from:'2026-01-01',hourly_rate:'150'});return row('case',{client:'client1',lead_attorney:'alice',billing_currency:'gbp',budget_amount:'1000',status:'open'});}
function time(c,extra={}){return row('time_entry',{legal_case:c.getUniqueValue(),team_member:'alice',work_date:'2026-12-07',work_description:'Research',hours_worked:'2',hourly_rate:'150',billing_currency:'gbp',billable:'true',status:'draft',...extra});}
test('matter access requires assignment and named membership for privileged matters',()=>{
    const c=matter();assert.equal(legal.canCase(c.getUniqueValue()),true);user='bob';assert.equal(legal.canCase(c.getUniqueValue()),false);
    c.setValue('assigned_team','team');c.update();groups.add('team');assert.equal(legal.canCase(c.getUniqueValue()),true);
    c.setValue('confidentiality','attorney_client_privilege');c.update();assert.equal(legal.canCase(c.getUniqueValue()),false);
    row('case_member',{legal_case:c.getUniqueValue(),member:'bob',active:'true'});assert.equal(legal.canCase(c.getUniqueValue()),true);
});
test('negative, empty and excessive hours fail; valid time calculates precisely',()=>{
    const c=matter(),t=time(c);legal.validateWork(t,null);assert.equal(t.getValue('total_amount'),'300.00');
    for(const n of ['-2','','25','NaN']){t.setValue('hours_worked',n);assert.throws(()=>legal.validateWork(t,null));}
});
test('daily total across records cannot exceed 24 hours',()=>{
    const c=matter();time(c,{hours_worked:'23'});const t=time(c,{hours_worked:'2'});assert.throws(()=>legal.validateWork(t,null),/exceed 24/);
});
test('self approval fails even for an administrator',()=>{
    roles.add('x_2326424_legal_0.legal_admin');const c=matter(),t=time(c,{status:'submitted'}),prev=clone(t);t.setValue('status','approved');assert.throws(()=>legal.validateWork(t,prev),/other than/);
});
test('independent assigned approver stamps the decision and locks approved time',()=>{
    const c=matter(),t=time(c,{team_member:'bob',status:'submitted'}),prev=clone(t);roles.add('x_2326424_legal_0.legal_approver');t.setValue('status','approved');legal.validateWork(t,prev);assert.equal(t.getValue('approved_by'),'alice');
    const approved=clone(t);t.setValue('hours_worked','3');assert.throws(()=>legal.validateWork(t,approved),/locked/);
});
test('rate matching favours client/member specificity and excludes expired rates',()=>{
    const c=matter();row('rate_card',{active:'true',billing_currency:'gbp',valid_from:'2026-01-01',hourly_rate:'100'});row('rate_card',{active:'true',billing_currency:'gbp',valid_from:'2026-01-01',client:'client1',team_member:'alice',hourly_rate:'200'});row('rate_card',{active:'true',billing_currency:'gbp',valid_from:'2025-01-01',valid_until:'2025-12-31',client:'client1',team_member:'alice',hourly_rate:'999'});
    assert.equal(legal.findRate(c,'alice','','2026-12-07'),'200');
});
test('expense submission requires a real receipt and matching currency',()=>{
    const c=matter(),e=row('expense',{legal_case:c.getUniqueValue(),incurred_by:'alice',amount:'50',currency:'usd',expense_date:'2026-12-07',status:'draft'});assert.throws(()=>legal.validateWork(e,null),/currency/);
    e.setValue('currency','gbp');legal.validateWork(e,null);const p=clone(e);e.setValue('status','submitted');e.setValue('receipt_required','true');assert.throws(()=>legal.validateWork(e,p),/receipt/);
});
test('invoice uses immutable lines and posted payments, not manually entered totals',()=>{
    roles.add('x_2326424_legal_0.legal_finance');const c=matter(),i=row('invoice',{legal_case:c.getUniqueValue(),client:'client1',billing_currency:'gbp',status:'draft',tax_rate:'20',invoice_date:'2026-12-07',due_date:'2026-12-31',time_charges:'9999'});
    row('invoice_line',{invoice:i.getUniqueValue(),line_type:'time',line_amount:'300'});row('invoice_line',{invoice:i.getUniqueValue(),line_type:'expense',line_amount:'50'});legal.validateInvoice(i,null);assert.equal(i.getValue('total_amount'),'420.00');assert.equal(i.getValue('balance_due'),'420.00');
    row('payment',{invoice:i.getUniqueValue(),status:'posted',amount:'100'});i.setValue('status','sent');legal.validateInvoice(i,clone(i));assert.equal(i.getValue('balance_due'),'320.00');assert.equal(i.getValue('status'),'partially_paid');
});
test('overpayment is rejected',()=>{
    roles.add('x_2326424_legal_0.legal_finance');const c=matter(),i=row('invoice',{legal_case:c.getUniqueValue(),status:'sent',balance_due:'100',billing_currency:'gbp'}),p=row('payment',{invoice:i.getUniqueValue(),amount:'101',billing_currency:'gbp',payment_reference:'BANK-1',payment_date:'2026-12-07'});assert.throws(()=>legal.validatePayment(p,null),/exceeds/);
});
test('invoice source rejects unapproved, already billed and cross-case work',()=>{
    roles.add('x_2326424_legal_0.legal_finance');const c=matter(),i=row('invoice',{legal_case:c.getUniqueValue(),status:'draft',billing_currency:'gbp'}),t=time(c),l=row('invoice_line',{invoice:i.getUniqueValue(),line_type:'time',time_entry:t.getUniqueValue()});assert.throws(()=>legal.validateInvoiceLine(l,null),/approved/);
    t.setValue('status','approved');t.setValue('total_amount','300');t.update();legal.validateInvoiceLine(l,null);assert.equal(l.getValue('source_key'),'time_entry:'+t.getUniqueValue());assert.equal(l.getValue('line_amount'),'300');
    t.setValue('invoice','other');t.update();assert.throws(()=>legal.validateInvoiceLine(l,null),/unbilled/);
});
test('touching hearing boundaries are allowed, overlapping hearings are detected',()=>{
    const c=matter(),a=row('hearing',{legal_case:c.getUniqueValue(),hearing_date:'2026-12-08 10:00:00',duration_hours:'1',status:'scheduled'}),b=row('hearing',{legal_case:c.getUniqueValue(),hearing_date:'2026-12-08 11:00:00',duration_hours:'1',status:'scheduled'});row('attendee',{hearing:a.getUniqueValue(),attendee:'alice',request_status:'approved'});assert.equal(legal.conflicts(b,'alice').length,0);b.setValue('hearing_date','2026-12-08 10:30:00');assert.equal(legal.conflicts(b,'alice').length,1);
});
test('another team member cannot respond to an invitation',()=>{
    const c=matter(),h=row('hearing',{legal_case:c.getUniqueValue(),hearing_date:'2026-12-08 10:00:00',duration_hours:'1'}),a=row('attendee',{hearing:h.getUniqueValue(),attendee:'bob',request_status:'pending'}),p=clone(a);a.setValue('request_status','approved');assert.throws(()=>legal.validateAttendance(a,p),/Only the invited/);
});
test('attendance must reference an accepted invitation and ordered times',()=>{
    const c=matter(),h=row('hearing',{legal_case:c.getUniqueValue()}),l=row('att_log',{hearing:h.getUniqueValue(),attendee:'alice',attended:'true',check_in_time:'2026-12-07 10:00:00',check_out_time:'2026-12-07 11:00:00'});assert.throws(()=>legal.validateAttendance(l,null),/accepted/);
    row('attendee',{hearing:h.getUniqueValue(),attendee:'alice',request_status:'approved'});legal.validateAttendance(l,null);assert.equal(l.getValue('duration_hours'),'1.00');l.setValue('check_out_time','2026-12-07 09:00:00');assert.throws(()=>legal.validateAttendance(l,null),/Check-out/);
});
test('client activation requires conflict review and all checklist items',()=>{
    const c=row('client',{status:'onboarding',assigned_attorney:'alice'}),p=clone(c);c.setValue('status','active');assert.throws(()=>legal.validateClient(c,p),/conflict/);c.setValue('conflict_status','cleared');c.setValue('conflict_notes','Manually reviewed');roles.add('x_2326424_legal_0.legal_approver');assert.throws(()=>legal.validateClient(c,p),/checklist/);
    for(let n=0;n<4;n++)row('onboarding',{client:c.getUniqueValue(),status:'completed'});legal.validateClient(c,p);
});
test('document approval requires independent reviewer and an unchanged frozen snapshot',()=>{
    const c=matter(),d=row('document',{legal_case:c.getUniqueValue(),status:'draft',author:'bob',reviewer:'alice',version:'1.0'}),p=clone(d);d.setValue('status','approved');assert.throws(()=>legal.validateDocument(d,p),/Freeze/);row('doc_version',{version_key:d.getUniqueValue()+':1.0',attachment_manifest:'different'});assert.throws(()=>legal.validateDocument(d,p),/changed/);
});
test('installer is repeatable and confines records to Legal scope',()=>{
    db.sys_scope=[{sys_id:'852601f30ffc5750a5226dd530d1b2bd',scope:'x_2326424_legal_0'}];roles.add('admin');
    // Fixture metadata types reflect fields declared by this installer. Real platform validation is a separate deployment gate.
    const source=fs.readFileSync('features/server/install.js','utf8').replace("'__LEGAL_SERVICE_SOURCE__'",JSON.stringify(fs.readFileSync('features/server/LegalPractice.js','utf8')));
    vm.runInContext(source,context);const first=Object.fromEntries(Object.entries(db).map(([t,rows])=>[t,rows.length]));vm.runInContext(source,context);assert.deepEqual(Object.fromEntries(Object.entries(db).map(([t,rows])=>[t,rows.length])),first);
    for(const [t,rows]of Object.entries(db)){if(t==='sys_scope')continue;for(const r of rows)assert.equal(r.sys_scope,'852601f30ffc5750a5226dd530d1b2bd');}
    assert.equal((db.sys_user_has_role||[]).length,0);
    for(const r of db.sys_db_object)assert.ok(r.name.length<=30);
});
