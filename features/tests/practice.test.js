const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const P='x_2326424_legal_0_';
let db, roles, user, groups, sequence, legal, counsel, context;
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
    setGroup(v){this.group=v;}
    addAggregate(op,f){this.aggregate=[op,f];}
    query(){super.query();const rows=this.rows;const [op,f]=this.aggregate;this.result=op==='MAX'?Math.max(0,...rows.map(x=>Number(x[f]||0))):rows.reduce((n,x)=>n+Number(x[f]||0),0);this.rows=[{}];this.position=-1;}
    getAggregate(){return value(this.result);}
}
class DateTime{
    constructor(s){this.date=new Date(s?value(s).replace(' ','T')+'Z':'2026-12-07T10:00:00Z');}
    getValue(){return this.date.toISOString().slice(0,19).replace('T',' ');}getNumericValue(){return this.date.getTime();}addDaysUTC(n){this.date.setUTCDate(this.date.getUTCDate()+n);}addSeconds(n){this.date.setTime(this.date.getTime()+n*1000);}
}
function row(t,data){const r=new Record(P+t);r.data={sys_id:'test-'+(++sequence),...data};(db[P+t]||=[]).push({...r.data});return r;}
function clone(r){const n=new Record(r.table);n.data={...r.data};return n;}
beforeEach(()=>{
    db={};roles=new Set(['x_2326424_legal_0.legal_team_member']);groups=new Set();user='alice';sequence=0;
    context=vm.createContext({Class:{create:()=>function(){this.initialize();}},GlideRecord:Record,GlideAggregate:Aggregate,GlideDateTime:DateTime,GlideSysAttachment:function(){this.copy=()=>[];},gs:{hasRole:r=>roles.has(r),getUserID:()=>user,getUser:()=>({isMemberOf:g=>groups.has(g)}),nowDate:()=> '2026-12-07',eventQueue:()=>{},info:()=>{}}});
    vm.runInContext(fs.readFileSync('features/server/LegalPractice.js','utf8'),context);legal=new context.LegalPractice();
    vm.runInContext('Object.extendsObject=function(parent,properties){return Object.assign(Object.create(parent.prototype),properties);};',context);
    vm.runInContext(fs.readFileSync('features/server/LegalCounsel.js','utf8'),context);counsel=new context.LegalCounsel();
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
    const source=require('../plan_source')();
    vm.runInContext(source,context);const first=Object.fromEntries(Object.entries(db).map(([t,rows])=>[t,rows.length]));vm.runInContext(source,context);assert.deepEqual(Object.fromEntries(Object.entries(db).map(([t,rows])=>[t,rows.length])),first);
    for(const [t,rows]of Object.entries(db)){if(t==='sys_scope')continue;for(const r of rows)assert.equal(r.sys_scope,'852601f30ffc5750a5226dd530d1b2bd');}
    assert.equal((db.sys_user_has_role||[]).length,0);
    for(const r of db.sys_db_object)assert.ok(r.name.length<=30);
    for(const r of db.sys_dictionary)if(!['reference','glide_list'].includes(r.internal_type))assert.ok(!r.reference, r.name+'.'+r.element+' must not inherit a reference target');
});

function counselMatter(){
    const jurisdiction=row('jurisdiction',{name:'England and Wales - employment forum',country_code:'GB',forum:'Configured employment forum',time_zone:'Europe/London',currency:'gbp',active:'true'});
    const c=matter();c.setValue('jurisdiction_ref',jurisdiction.getUniqueValue());c.setValue('time_zone','Europe/London');c.update();
    const skill=row('specialism',{name:'Whistleblowing',code:'whistleblowing',active:'true'});
    const bar=row('barrister',{name:'Test Counsel',languages:'en,fr',active:'true'});
    row('bar_juris',{barrister:bar.getUniqueValue(),jurisdiction:jurisdiction.getUniqueValue(),verification_status:'verified',valid_until:'2027-12-31'});
    row('bar_skill',{barrister:bar.getUniqueValue(),specialism:skill.getUniqueValue(),experience_level:'specialist',active:'true'});
    row('case_need',{legal_case:c.getUniqueValue(),specialism:skill.getUniqueValue(),minimum_level:'experienced',required:'true'});
    const i=row('instruction',{title:'Employment hearing',legal_case:c.getUniqueValue(),barrister:bar.getUniqueValue(),specialism:skill.getUniqueValue(),language_required:'en',requested_start:'2026-12-08 10:00:00',requested_end:'2026-12-08 12:00:00',status:'draft',conflict_status:'not_checked'});
    return {c,bar,skill,jurisdiction,i};
}
test('external barrister can qualify and match without a ServiceNow login',()=>{
    const {c,bar,skill}=counselMatter();assert.equal(bar.getValue('linked_user'),'');assert.equal(counsel.suitability(c,bar.getUniqueValue(),'2026-12-08',skill.getUniqueValue(),'en').length,0);
    assert.ok(counsel.suitability(c,bar.getUniqueValue(),'2026-12-08',skill.getUniqueValue(),'de').length);
});
test('expired qualifications and insufficient skill levels exclude counsel',()=>{
    const {c,bar,skill}=counselMatter();assert.ok(counsel.suitability(c,bar.getUniqueValue(),'2028-01-01',skill.getUniqueValue(),'en').length);
    db[P+'bar_skill'][0].experience_level='developing';assert.ok(counsel.suitability(c,bar.getUniqueValue(),'2026-12-08','','en').length);
});
test('counsel rates use matter over client over general agreements, without mixing units',()=>{
    const {c,bar,i}=counselMatter();
    const rate=(v,extra={})=>row('bar_rate',{barrister:bar.getUniqueValue(),fee_type:'hourly',billing_currency:'gbp',active:'true',valid_from:'2026-01-01',rate:v,...extra});
    rate('150');rate('200',{client:'client1'});rate('250',{legal_case:c.getUniqueValue()});rate('999',{fee_type:'daily',legal_case:c.getUniqueValue()});
    assert.equal(counsel.findCounselRate(i,'hourly','2026-12-08').rate,'250');assert.equal(counsel.findCounselRate(i,'daily','2026-12-08').rate,'999');
    rate('300',{legal_case:c.getUniqueValue()});assert.throws(()=>counsel.findCounselRate(i,'hourly','2026-12-08'),/overlap/);
});
test('fee snapshots keep barrister costs separate from client charges and lock agreed fees',()=>{
    roles.add('x_2326424_legal_0.legal_finance');const {c,bar,i}=counselMatter();
    row('bar_rate',{barrister:bar.getUniqueValue(),fee_type:'hourly',billing_currency:'gbp',active:'true',valid_from:'2026-01-01',rate:'200',terms:'Agreed terms'});
    const f=row('counsel_fee',{instruction:i.getUniqueValue(),description:'Hearing preparation',quantity:'3',client_rate:'300',fee_type:'hourly',billing_currency:'gbp',status:'estimated'});
    counsel.validateFee(f,null);assert.equal(f.getValue('cost_total'),'600.00');assert.equal(f.getValue('client_total'),'900.00');assert.equal(f.getValue('terms_snapshot'),'Agreed terms');
    const p=clone(f);f.setValue('status','agreed');f.setValue('agreement_reference','Test acceptance reference');counsel.validateFee(f,p);assert.equal(f.getValue('agreed_by'),'alice');assert.equal(f.getValue('legal_case'),c.getUniqueValue());assert.throws(()=>counsel.validateFee(f,clone(f)),/immutable/);
});
test('negotiated fees require an override reason and retain case currency',()=>{
    roles.add('x_2326424_legal_0.legal_finance');const {i}=counselMatter(),f=row('counsel_fee',{instruction:i.getUniqueValue(),quantity:'1',cost_rate:'500',client_rate:'700',fee_type:'brief',billing_currency:'gbp',status:'estimated'});
    assert.throws(()=>counsel.validateFee(f,null),/reason/);f.setValue('override_reason','One-off brief agreed with clerk');counsel.validateFee(f,null);f.setValue('billing_currency','eur');assert.throws(()=>counsel.validateFee(f,null),/Currency/);
});
test('instruction acceptance requires conflict clearance and an evidence reference',()=>{
    const {i}=counselMatter();i.setValue('status','requested');const p=clone(i);i.setValue('status','accepted');assert.throws(()=>counsel.validateInstruction(i,p),/conflict/);
    i.setValue('conflict_status','cleared');i.setValue('conflict_reference','Clerk clearance');assert.throws(()=>counsel.validateInstruction(i,p),/reference/);i.setValue('response_reference','Acceptance recorded');counsel.validateInstruction(i,p);assert.equal(i.getValue('decision_by'),'alice');
    const accepted=clone(i);i.setValue('barrister','different');assert.throws(()=>counsel.validateInstruction(i,accepted),/locked/);
});
test('provisional reservations detect collisions across matters without disclosing case details',()=>{
    const {i,bar}=counselMatter(),b=row('counsel_book',{instruction:i.getUniqueValue(),starts_at:'2026-12-08 10:00:00',ends_at:'2026-12-08 11:00:00',status:'provisional'});counsel.validateBooking(b,null);b.update();
    const clash=row('counsel_book',{barrister:bar.getUniqueValue(),instruction:'other-matter-instruction',starts_at:'2026-12-08 10:30:00',ends_at:'2026-12-08 12:00:00',status:'confirmed'});
    assert.throws(()=>counsel.validateBooking(b,null),/Overlapping counsel booking/);clash.setValue('starts_at','2026-12-08 11:00:00');clash.update();counsel.validateBooking(b,null);
});
test('booking confirmation requires accepted instructions and agreed fees',()=>{
    const {i}=counselMatter(),b=row('counsel_book',{instruction:i.getUniqueValue(),starts_at:'2026-12-08 10:00:00',ends_at:'2026-12-08 11:00:00',status:'confirmed'});
    assert.throws(()=>counsel.validateBooking(b,null),/accept/);i.setValue('status','accepted');i.update();assert.throws(()=>counsel.validateBooking(b,null),/agree/);
    row('counsel_fee',{instruction:i.getUniqueValue(),status:'agreed'});counsel.validateBooking(b,null);
});
test('shortlist excludes recorded absence and never selects a barrister automatically',()=>{
    const {i,bar}=counselMatter();assert.equal(counsel.shortlist(i).length,1);row('bar_absence',{barrister:bar.getUniqueValue(),starts_at:'2026-12-08 09:00:00',ends_at:'2026-12-08 17:00:00',active:'true'});assert.equal(counsel.shortlist(i).length,0);assert.equal(i.getValue('status'),'draft');
});
test('counsel attendance records an external person without sys_user attendance',()=>{
    const {c,i,bar}=counselMatter(),b=row('counsel_book',{instruction:i.getUniqueValue(),legal_case:c.getUniqueValue(),barrister:bar.getUniqueValue(),status:'confirmed'}),a=row('bar_attend',{booking:b.getUniqueValue(),attended:'true',check_in:'2026-12-08 10:00:00',check_out:'2026-12-08 11:30:00'});
    counsel.validateAttendance(a,null);assert.equal(a.getValue('actual_hours'),'1.50');assert.equal(a.getValue('barrister'),bar.getUniqueValue());assert.equal(a.getValue('attendee'),'');
});
test('client-charge conversion is repeatable and uses sell price, never counsel cost',()=>{
    roles.add('x_2326424_legal_0.legal_finance');const {c,i}=counselMatter(),f=row('counsel_fee',{instruction:i.getUniqueValue(),legal_case:c.getUniqueValue(),status:'agreed',billing_currency:'gbp',description:'Brief fee',cost_total:'500',client_total:'750'});
    const first=counsel.clientCharge(f),again=counsel.clientCharge(f);assert.equal(first,again);const e=legal.record('expense',first);assert.equal(e.getValue('amount'),'750');assert.equal(e.getValue('status'),'draft');assert.equal(e.getValue('counsel_fee'),f.getUniqueValue());
});
test('jurisdiction and deadline changes require renewed review',()=>{
    const {c,i}=counselMatter();i.setValue('status','accepted');i.update();const prev=clone(c);c.setValue('jurisdiction_ref','new-jurisdiction');assert.throws(()=>counsel.validateMatterContext(c,prev),/active counsel/);
    const d=row('deadline',{legal_case:prev.getUniqueValue(),due_date:'2026-12-10 10:00:00',deadline_source:'Human-reviewed source',verification_status:'verified',verified_by:'reviewer'}),p=clone(d);d.setValue('due_date','2026-12-11 10:00:00');counsel.validateDeadline(d,p);assert.equal(d.getValue('verification_status'),'unverified');assert.equal(d.getValue('verified_by'),'');
});

test('parent refresh persists multiple line totals and payment balances without a parent edit',()=>{
    roles.add('x_2326424_legal_0.legal_finance');const c=matter();
    const e=row('estimate',{legal_case:c.getUniqueValue(),status:'draft',billing_currency:'gbp',total_estimate:'0'});
    row('est_line',{estimate:e.getUniqueValue(),line_amount:'150'});row('est_line',{estimate:e.getUniqueValue(),line_amount:'275'});
    legal.refreshEstimate(e.getUniqueValue());e.get(e.getUniqueValue());assert.equal(e.getValue('total_estimate'),'425.00');
    const i=row('invoice',{legal_case:c.getUniqueValue(),client:'client1',status:'draft',billing_currency:'gbp',tax_rate:'0',total_amount:'0',invoice_number:'DEMO-1'});
    row('invoice_line',{invoice:i.getUniqueValue(),line_type:'time',line_amount:'150'});row('invoice_line',{invoice:i.getUniqueValue(),line_type:'time',line_amount:'275'});
    legal.refreshInvoice(i.getUniqueValue());i.get(i.getUniqueValue());assert.equal(i.getValue('total_amount'),'425.00');
    i.setValue('status','sent');i.update();row('payment',{invoice:i.getUniqueValue(),amount:'125',status:'posted'});
    legal.refreshInvoice(i.getUniqueValue());i.get(i.getUniqueValue());assert.equal(i.getValue('balance_due'),'300.00');assert.equal(i.getValue('status'),'partially_paid');
});
