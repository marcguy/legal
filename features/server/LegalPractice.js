/* Server-only Script Include. No client-callable methods. */
var LegalPractice = Class.create();
LegalPractice.prototype = {
    initialize: function () { this.prefix = 'x_2326424_legal_0_'; },
    table: function (name) { return this.prefix + name; },
    value: function (r, f) { return String(r.getValue(f) || ''); },
    record: function (t, id) { var r = new GlideRecord(this.table(t)); return id && r.get(id) ? r : null; },
    isAdmin: function () { return gs.hasRole('x_2326424_legal_0.legal_admin'); },
    isFinance: function () { return this.isAdmin() || gs.hasRole('x_2326424_legal_0.legal_finance'); },
    isMember: function () { return gs.hasRole('x_2326424_legal_0.legal_team_member'); },
    fail: function (message) { throw new Error(message); },
    number: function (v, label, max) {
        var s = String(v === null || typeof v === 'undefined' ? '' : v);
        if (!/^(\d+)(\.\d+)?$/.test(s) || !isFinite(Number(s)) || Number(s) < 0 || (max && Number(s) > max))
            this.fail(label + ' must be a non-negative number' + (max ? ' no greater than ' + max : '') + '.');
        return Number(s);
    },
    money: function (v) { return (Math.round((Number(v) + 1e-9) * 100) / 100).toFixed(2); },
    changed: function (r, p, fields) {
        if (!p) return false;
        for (var i = 0; i < fields.length; i++) if (this.value(r, fields[i]) !== this.value(p, fields[i])) return true;
        return false;
    },
    canCase: function (id) {
        if (this.isAdmin()) return true;
        if (!this.isMember()) return false;
        var c = this.record('case', id);
        if (!c) return false;
        if (this.value(c, 'lead_attorney') === gs.getUserID()) return true;
        // Privileged matters require an explicit named matter membership.
        var m = new GlideRecord(this.table('case_member'));
        m.addQuery('legal_case', id); m.addQuery('member', gs.getUserID()); m.addQuery('active', true); m.setLimit(1); m.query();
        if (m.hasNext()) return true;
        if (['highly_confidential', 'attorney_client_privilege'].indexOf(this.value(c, 'confidentiality')) >= 0) return false;
        var group = this.value(c, 'assigned_team');
        return !!group && gs.getUser().isMemberOf(group);
    },
    canClient: function (id) {
        if (this.isAdmin()) return true;
        var client = this.record('client', id);
        if (!client || !this.isMember()) return false;
        if (this.value(client, 'assigned_attorney') === gs.getUserID()) return true;
        var cases = new GlideRecord(this.table('case')); cases.addQuery('client', id); cases.query();
        while (cases.next()) if (this.canCase(cases.getUniqueValue())) return true;
        return false;
    },
    canRecord: function (r, operation) {
        if (this.isAdmin()) return true;
        if (!this.isMember() || operation === 'delete') return false;
        var table = r.getTableName().replace(this.prefix, '');
        if (table === 'rate_card') return this.isFinance();
        if (operation === 'create' && ['approval_log','doc_version'].indexOf(table) < 0 && !this.value(r,'legal_case') && !this.value(r,'hearing') && !this.value(r,'invoice') && !this.value(r,'estimate') && !this.value(r,'client'))
            return ['invoice','invoice_line','payment'].indexOf(table) < 0 || this.isFinance();
        if (table === 'client') return operation === 'create' || this.canClient(r.getUniqueValue());
        if (table === 'onboarding') return this.canClient(this.value(r, 'client'));
        if (table === 'case') return operation === 'create' ? this.canClient(this.value(r, 'client')) : this.canCase(r.getUniqueValue());
        if (table === 'approval_log' || table === 'doc_version') {
            if (operation !== 'read') return false;
        }
        var caseId = this.value(r, 'legal_case');
        if (table === 'est_line') {
            var estimate = this.record('estimate',this.value(r,'estimate'));
            caseId = estimate ? this.value(estimate,'legal_case') : '';
        }
        if (table === 'attendee' || table === 'att_log') {
            var hearing = this.record('hearing', this.value(r, 'hearing'));
            caseId = hearing ? this.value(hearing, 'legal_case') : '';
        }
        if (table === 'payment' || table === 'invoice_line') {
            var inv = this.record('invoice', this.value(r, 'invoice'));
            caseId = inv ? this.value(inv, 'legal_case') : '';
        }
        if (!this.canCase(caseId)) return false;
        if (table === 'document' && operation === 'write' && ['approved','filed','executed','archived','superseded'].indexOf(this.value(r,'status')) >= 0) return false;
        if (['invoice', 'invoice_line', 'payment'].indexOf(table) >= 0 && operation !== 'read') return this.isFinance();
        if (table === 'case_member' && operation !== 'read') {
            var c = this.record('case', caseId); return c && this.value(c, 'lead_attorney') === gs.getUserID();
        }
        return true;
    },
    canApprove: function (r) {
        var owner = this.value(r, r.getTableName() === this.table('expense') ? 'incurred_by' : 'team_member');
        return owner !== gs.getUserID() && this.canCase(this.value(r, 'legal_case')) &&
            (this.isAdmin() || gs.hasRole('x_2326424_legal_0.legal_approver'));
    },
    caseFor: function (r) {
        var c = this.record('case', this.value(r, 'legal_case'));
        if (!c) this.fail('Select a valid legal case.');
        return c;
    },
    currency: function (r, c) {
        var value = this.value(r, 'billing_currency');
        if (!value) r.setValue('billing_currency', this.value(c, 'billing_currency') || 'gbp');
        else if (value !== (this.value(c, 'billing_currency') || 'gbp')) this.fail('Currency must match the legal case.');
    },
    findRate: function (c, member, role, date) {
        var rates = new GlideRecord(this.table('rate_card'));
        rates.addQuery('active', true); rates.addQuery('billing_currency', this.value(c, 'billing_currency') || 'gbp');
        rates.addQuery('valid_from', '<=', date); rates.addQuery('valid_until', '>=', date).addOrCondition('valid_until', '');
        rates.addQuery('client', this.value(c, 'client')).addOrCondition('client', '');
        rates.orderByDesc('valid_from'); rates.orderByDesc('sys_created_on'); rates.query();
        var best = null, score = -1;
        while (rates.next()) {
            var user = this.value(rates, 'team_member'), rateRole = this.value(rates, 'role_type');
            if (user && user !== member) continue;
            if (!user && rateRole && rateRole !== role) continue;
            var n = (this.value(rates, 'client') ? 4 : 0) + (user ? 2 : rateRole ? 1 : 0);
            if (n > score) { best = this.value(rates, 'hourly_rate'); score = n; }
        }
        return best;
    },
    validateWork: function (r, previous) {
        var kind = r.getTableName() === this.table('expense') ? 'expense' : 'time_entry';
        var c = this.caseFor(r), old = previous ? this.value(previous, 'status') : '', status = this.value(r, 'status') || 'draft';
        if (!this.canCase(c.getUniqueValue())) this.fail('You are not assigned to this matter.');
        if (old === 'invoiced' || (previous && this.value(previous, 'invoice'))) this.fail('Invoiced work is locked.');
        var fields = kind === 'time_entry' ? ['legal_case','team_member','work_date','hours_worked','hourly_rate','billable','legal_task','work_description','billing_currency'] :
            ['legal_case','incurred_by','expense_date','amount','billable','currency','description','expense_type','receipt_required'];
        if (old === 'approved' && (status !== 'approved' || this.changed(r, previous, fields))) this.fail('Approved work is locked; create a correcting entry.');
        if (!previous && status !== 'draft') this.fail('New work must start as a draft.');
        var transitions = {draft:['draft','submitted'], rejected:['rejected','draft','submitted'], submitted:['submitted','approved','rejected'], approved:['approved']};
        if (previous && (!transitions[old] || transitions[old].indexOf(status) < 0)) this.fail('Invalid approval transition.');
        if (old === 'submitted' && this.changed(r, previous, fields)) this.fail('Submitted work cannot be edited during approval.');
        if (status !== old && (status === 'approved' || status === 'rejected')) {
            if (!this.canApprove(r)) this.fail('An assigned approver other than the submitter must decide.');
            if (status === 'rejected' && !this.value(r, 'rejection_reason')) this.fail('Enter a rejection reason.');
            r.setValue('approved_by', gs.getUserID()); r.setValue('approved_on', new GlideDateTime().getValue());
            if (kind === 'expense') r.setValue('approval_date', new GlideDateTime().getValue().slice(0,10));
        } else if (this.changed(r, previous, ['approved_by','approved_on'])) this.fail('Approval stamps are managed by the workflow.');
        if (kind === 'time_entry') {
            var hours = this.number(this.value(r, 'hours_worked'), 'Hours worked', 24);
            if (hours <= 0) this.fail('Hours worked must be greater than zero.');
            var member = this.value(r, 'team_member');
            if (!member) this.fail('Select a team member.');
            if (!this.canApprove(r) && !this.isAdmin() && member !== gs.getUserID()) this.fail('Record your own time.');
            var date = this.value(r, 'work_date');
            if (!date || date > new GlideDateTime().getValue().slice(0,10)) this.fail('Work date must be today or earlier.');
            var task = this.value(r, 'legal_task') ? this.record('task', this.value(r, 'legal_task')) : null;
            if (task && this.value(task, 'legal_case') !== c.getUniqueValue()) this.fail('Task belongs to a different case.');
            this.currency(r, c);
            if (!this.value(r, 'hourly_rate')) {
                var rate = this.findRate(c, member, this.value(r, 'role_type'), date);
                if (rate === null) this.fail('No matching rate card; enter an agreed rate.');
                r.setValue('hourly_rate', rate);
            }
            if((!previous || this.changed(r,previous,['hourly_rate'])) && !this.isFinance()){
                var agreed=this.findRate(c,member,this.value(r,'role_type'),date);
                if(agreed===null || Number(agreed)!==Number(this.value(r,'hourly_rate')))this.fail('The rate must match a valid rate card; finance must agree an override.');
            }
            var rateValue = this.number(this.value(r, 'hourly_rate'), 'Hourly rate');
            var day = new GlideRecord(this.table('time_entry')); day.addQuery('team_member', member); day.addQuery('work_date', date);
            day.addQuery('sys_id', '!=', r.getUniqueValue()); day.addQuery('status', '!=', 'rejected'); day.query();
            var total = hours; while (day.next()) total += Number(day.getValue('hours_worked') || 0);
            if (total > 24) this.fail('Total recorded hours for this person and date exceed 24.');
            r.setValue('total_amount', this.money(hours * rateValue));
        } else {
            if(!this.isFinance() && (!previous || this.changed(r,previous,['receipt_required'])))r.setValue('receipt_required',true);
            if (this.number(this.value(r, 'amount'), 'Expense amount') <= 0) this.fail('Expense amount must be greater than zero.');
            if (this.value(r, 'currency') !== (this.value(c, 'billing_currency') || 'gbp')) this.fail('Expense currency must match the case; convert it before submission.');
            if (!this.value(r, 'incurred_by')) r.setValue('incurred_by', gs.getUserID());
            if (!this.isAdmin() && !this.canApprove(r) && this.value(r, 'incurred_by') !== gs.getUserID()) this.fail('Record your own expenses.');
            if (!this.value(r, 'expense_date') || this.value(r, 'expense_date') > new GlideDateTime().getValue().slice(0,10)) this.fail('Expense date must be today or earlier.');
            if (status === 'submitted' && ['true','1'].indexOf(this.value(r, 'receipt_required')) >= 0 && !this.hasAttachment(r)) this.fail('Attach the expense receipt before submitting.');
        }
    },
    hasAttachment: function (r) {
        var a = new GlideRecord('sys_attachment'); a.addQuery('table_name', r.getTableName()); a.addQuery('table_sys_id', r.getUniqueValue()); a.setLimit(1); a.query(); return a.hasNext();
    },
    approvalHistory: function (r, previous) {
        if (!previous || !this.changed(r, previous, ['status'])) return;
        var log = new GlideRecord(this.table('approval_log')); log.initialize();
        log.setValue('legal_case', this.value(r, 'legal_case')); log.setValue('source_table', r.getTableName()); log.setValue('source_id', r.getUniqueValue());
        log.setValue('previous_status', this.value(previous, 'status')); log.setValue('decision', this.value(r, 'status'));
        log.setValue('decided_by', gs.getUserID()); log.setValue('decided_on', new GlideDateTime().getValue()); log.setValue('reason', this.value(r, 'rejection_reason'));
        if (!log.insert()) this.fail('Approval history could not be recorded.');
    },
    sum: function (table, field, query) {
        var a = new GlideAggregate(this.table(table)); a.addEncodedQuery(query); a.addAggregate('SUM', field); a.setGroup(false); a.query();
        return a.next() ? Number(a.getAggregate('SUM', field) || 0) : 0;
    },
    refreshInvoice: function (invoiceId) {
        var r=this.record('invoice',invoiceId);if(!r)return;
        this.validateInvoice(r,this.record('invoice',invoiceId));
        if(!r.update())this.fail('Invoice totals could not be refreshed.');
    },
    refreshEstimate: function (estimateId) {
        var r=this.record('estimate',estimateId);if(!r)return;
        this.validateEstimate(r,this.record('estimate',estimateId));
        if(!r.update())this.fail('Estimate total could not be refreshed.');
    },
    rollup: function (caseId, taskId) {
        var c = this.record('case', caseId); if (!c) return;
        var q = 'legal_case=' + caseId;
        var fees = this.sum('time_entry','total_amount',q+'^statusINapproved,invoiced^billable=true');
        var expenses = this.sum('expense','amount',q+'^statusINapproved,invoiced^billable=true');
        c.setValue('approved_fees', this.money(fees)); c.setValue('approved_expenses', this.money(expenses));
        c.setValue('invoiced_amount', this.money(this.sum('invoice','total_amount',q+'^statusINsent,partially_paid,paid,overdue,disputed')));
        c.setValue('payments_received', this.money(this.sum('invoice','payment_received',q+'^statusINsent,partially_paid,paid,overdue,disputed')));
        c.setValue('unbilled_amount', this.money(this.sum('time_entry','total_amount',q+'^status=approved^billable=true^invoiceISEMPTY') + this.sum('expense','amount',q+'^status=approved^billable=true^invoiceISEMPTY')));
        c.setValue('budget_remaining', this.money(Number(c.getValue('budget_amount') || 0) - fees - expenses));
        c.update();
        if (taskId) {
            var task = this.record('task',taskId);
            if (task) { task.setValue('actual_hours',this.sum('time_entry','hours_worked','legal_task='+taskId+'^statusINapproved,invoiced')); task.setValue('total_cost',this.money(this.sum('time_entry','total_amount','legal_task='+taskId+'^statusINapproved,invoiced'))); task.update(); }
        }
    },
    validateEstimate: function (r, previous) {
        var c = this.caseFor(r); this.currency(r,c);
        if (!this.canCase(c.getUniqueValue())) this.fail('You are not assigned to this matter.');
        var old = previous ? this.value(previous,'status') : '', state = this.value(r,'status');
        if(!previous && state!=='draft')this.fail('Estimates must start in draft.');
        if (old === 'approved_by_client' || old === 'rejected_by_client') this.fail('Accepted or rejected estimates are immutable; create a revision.');
        if (state === 'approved_by_client' || state === 'rejected_by_client') {
            if (!this.isFinance()) this.fail('Finance must record the client decision.');
            if (!this.value(r,'client_decision_reference')) this.fail('Record the client acceptance/rejection reference.');
            r.setValue('accepted_by',gs.getUserID()); r.setValue('accepted_on',new GlideDateTime().getValue());
        }
        var lines = this.sum('est_line','line_amount','estimate='+r.getUniqueValue());
        var count = new GlideRecord(this.table('est_line'));count.addQuery('estimate',r.getUniqueValue());count.setLimit(1);count.query();
        r.setValue('total_estimate',this.money(count.hasNext() ? lines : this.number(this.value(r,'estimated_hours') || '0','Estimated hours') * this.number(this.value(r,'hourly_rate') || '0','Rate') + this.number(this.value(r,'estimated_expenses') || '0','Expenses')));
        if (this.value(r,'valid_until') && this.value(r,'estimate_date') > this.value(r,'valid_until')) this.fail('Estimate validity ends before its date.');
    },
    reviseEstimate: function (r) {
        if (!this.canCase(this.value(r,'legal_case'))) this.fail('You are not assigned to this matter.');
        var n = new GlideRecord(this.table('estimate'));n.initialize();
        var fields=['estimate_title','legal_case','estimated_hours','hourly_rate','estimated_expenses','billing_currency','notes'];
        for(var i=0;i<fields.length;i++)n.setValue(fields[i],this.value(r,fields[i]));
        n.setValue('status','draft');n.setValue('revision_of',r.getUniqueValue());n.setValue('prepared_by',gs.getUserID());n.setValue('estimate_date',new GlideDateTime().getValue().slice(0,10));
        var id=n.insert();if(!id)this.fail('Could not create estimate revision.');
        var lines=new GlideRecord(this.table('est_line'));lines.addQuery('estimate',r.getUniqueValue());lines.query();
        while(lines.next()){var l=new GlideRecord(this.table('est_line'));l.initialize();l.setValue('estimate',id);['description','phase','quantity','unit_rate','line_type'].forEach(function(f){l.setValue(f,lines.getValue(f));});if(!l.insert())this.fail('Revision created, but a line failed to copy.');}
        return id;
    },
    applyBudget:function(r){
        if(!this.isFinance() || !this.canCase(this.value(r,'legal_case')) || this.value(r,'status')!=='approved_by_client')this.fail('An assigned finance user can apply an accepted estimate as the case budget.');
        var c=this.caseFor(r);c.setValue('budget_amount',this.value(r,'total_estimate'));if(!c.update())this.fail('Could not update case budget.');this.rollup(c.getUniqueValue());
    },
    validateInvoice: function (r, previous) {
        var c=this.caseFor(r); this.currency(r,c);
        if(!this.isFinance() || !this.canCase(c.getUniqueValue()))this.fail('An assigned finance user must manage invoices.');
        if(this.value(r,'client')!==this.value(c,'client'))this.fail('Invoice client must match its case.');
        if(this.value(r,'billing_period_start')>this.value(r,'billing_period_end') && this.value(r,'billing_period_end'))this.fail('Billing period is reversed.');
        if(this.value(r,'due_date') && this.value(r,'due_date')<this.value(r,'invoice_date'))this.fail('Due date precedes invoice date.');
        var old=previous?this.value(previous,'status'):'', state=this.value(r,'status')||'draft';
        if(!previous && state!=='draft')this.fail('Invoices must start in draft.');
        if(old && old!=='draft' && this.changed(r,previous,['client','legal_case','billing_currency','invoice_number','invoice_date','billing_period_start','billing_period_end','tax_rate','due_date']))this.fail('Issued invoices are immutable.');
        if(old && old!=='draft' && (state==='draft' || state==='cancelled'))this.fail('Issued invoices cannot be reset or cancelled; record a correction separately.');
        var q='invoice='+r.getUniqueValue();
        var existingLines=new GlideRecord(this.table('invoice_line'));existingLines.addQuery('invoice',r.getUniqueValue());existingLines.setLimit(1);existingLines.query();
        if(previous && !existingLines.hasNext() && (Number(previous.getValue('total_amount')||0)>0 || Number(previous.getValue('time_charges')||0)>0 || Number(previous.getValue('expense_charges')||0)>0))this.fail('Legacy invoice has manual totals but no source lines. Reconcile it before editing; existing amounts have been preserved.');
        var fees=this.sum('invoice_line','line_amount',q+'^line_type=time'), costs=this.sum('invoice_line','line_amount',q+'^line_type=expense');
        var tax=this.number(this.value(r,'tax_rate')||'0','Tax rate',100), sub=Number(this.money(fees+costs));
        var taxAmount=Number(this.money(sub*tax/100)), total=Number(this.money(sub+taxAmount));
        var paid=this.sum('payment','amount',q+'^status=posted');
        if(paid>total)this.fail('Payment exceeds invoice total.');
        if(state==='sent' && (total<=0 || this.value(r,'generation_error')))this.fail('Generate and verify invoice lines before issuing.');
        if(state!=='draft' && state!=='cancelled' && state!=='disputed')state=paid===total && total>0?'paid':paid>0?'partially_paid':this.value(r,'due_date') && this.value(r,'due_date')<new GlideDateTime().getValue().slice(0,10)?'overdue':'sent';
        r.setValue('time_charges',this.money(fees));r.setValue('expense_charges',this.money(costs));r.setValue('subtotal',this.money(sub));r.setValue('tax_amount',this.money(taxAmount));r.setValue('total_amount',this.money(total));r.setValue('payment_received',this.money(paid));r.setValue('balance_due',this.money(total-paid));r.setValue('status',state);
    },
    generateInvoice: function (r) {
        if(!this.isFinance() || !this.canCase(this.value(r,'legal_case')) || this.value(r,'status')!=='draft')this.fail('Generate lines on a draft invoice as an assigned finance user.');
        var tables=['time_entry','expense'];
        r.setValue('generation_error','');
        try {
            for(var i=0;i<tables.length;i++){
                var src=new GlideRecord(this.table(tables[i]));src.addQuery('legal_case',this.value(r,'legal_case'));src.addQuery('status','approved');src.addQuery('billable',true);src.addNullQuery('invoice');
                var dateField=i===0?'work_date':'expense_date';
                if(this.value(r,'billing_period_start'))src.addQuery(dateField,'>=',this.value(r,'billing_period_start'));
                if(this.value(r,'billing_period_end'))src.addQuery(dateField,'<=',this.value(r,'billing_period_end'));
                src.query();
                while(src.next()){
                    var currency=this.value(src,i===0?'billing_currency':'currency');
                    if(currency!==this.value(r,'billing_currency'))this.fail('Source currency does not match invoice.');
                    var l=new GlideRecord(this.table('invoice_line'));l.initialize();l.setValue('invoice',r.getUniqueValue());l.setValue('line_type',i===0?'time':'expense');l.setValue('source_key',tables[i]+':'+src.getUniqueValue());
                    l.setValue('time_entry',i===0?src.getUniqueValue():'');l.setValue('expense',i===1?src.getUniqueValue():'');l.setValue('description',this.value(src,i===0?'work_description':'description'));
                    l.setValue('quantity',i===0?this.value(src,'hours_worked'):'1');l.setValue('unit_rate',this.value(src,i===0?'hourly_rate':'amount'));l.setValue('line_amount',this.value(src,i===0?'total_amount':'amount'));
                    if(!l.insert())this.fail('Source already billed or line could not be saved. Invoice remains draft for reconciliation.');
                }
            }
        } catch(e) {r.setValue('generation_error',String(e.message||e));r.update();throw e;}
        this.validateInvoice(r,this.record('invoice',r.getUniqueValue()));
        if(!r.update())this.fail('Invoice totals could not be saved.');return r.getUniqueValue();
    },
    validateInvoiceLine: function(r,previous){
        var inv=this.record('invoice',this.value(r,'invoice'));
        if(!inv || this.value(inv,'status')!=='draft' || !this.isFinance() || !this.canCase(this.value(inv,'legal_case')))this.fail('Invoice lines require an assigned finance user and a draft invoice.');
        if(previous)this.fail('Generated invoice lines are immutable.');
        var kind=this.value(r,'line_type'), field=kind==='time'?'time_entry':'expense', src=this.record(kind==='time'?'time_entry':'expense',this.value(r,field));
        if(!src || this.value(src,'legal_case')!==this.value(inv,'legal_case') || this.value(src,'status')!=='approved' || this.value(src,'invoice') || ['true','1'].indexOf(this.value(src,'billable'))<0)this.fail('Source must be approved, billable, unbilled and belong to this case.');
        if(this.value(src,kind==='time'?'billing_currency':'currency')!==this.value(inv,'billing_currency'))this.fail('Source currency differs from invoice.');
        r.setValue('source_key',(kind==='time'?'time_entry':'expense')+':'+src.getUniqueValue());
        r.setValue('quantity',kind==='time'?this.value(src,'hours_worked'):'1');r.setValue('unit_rate',this.value(src,kind==='time'?'hourly_rate':'amount'));r.setValue('line_amount',this.value(src,kind==='time'?'total_amount':'amount'));
        r.setValue('description',this.value(src,kind==='time'?'work_description':'description'));
    },
    linkInvoiceSource: function(r){
        var kind=this.value(r,'line_type')==='time'?'time_entry':'expense',src=this.record(kind,this.value(r,kind));
        if(!src)this.fail('Missing invoice source.');
        // Source locking is allowed only for a matching persisted immutable invoice line.
        src.setValue('invoice',this.value(r,'invoice'));src.setValue('status','invoiced');
        if(!src.update())this.fail('Invoice line saved but source locking failed; reconcile this draft before issuing.');
    },
    isBillingLink: function(r,previous){
        if(!previous || this.value(previous,'status')!=='approved' || this.value(previous,'invoice') || this.value(r,'status')!=='invoiced' || !this.isFinance())return false;
        var l=new GlideRecord(this.table('invoice_line'));l.addQuery('source_key',r.getTableName().replace(this.prefix,'')+':'+r.getUniqueValue());l.addQuery('invoice',this.value(r,'invoice'));l.setLimit(1);l.query();
        return l.hasNext() && !this.changed(r,previous,['legal_case','hours_worked','hourly_rate','total_amount','amount','billable','currency','billing_currency','team_member','incurred_by','approved_by','approved_on','work_description','description','work_date','expense_date','legal_task']);
    },
    validatePayment: function(r,previous){
        var inv=this.record('invoice',this.value(r,'invoice'));
        if(!inv || !this.isFinance() || !this.canCase(this.value(inv,'legal_case')))this.fail('Payment requires assigned finance access.');
        if(previous)this.fail('Posted payment records are immutable.');
        if(['draft','cancelled'].indexOf(this.value(inv,'status'))>=0)this.fail('Payments require an issued invoice.');
        var amount=this.number(this.value(r,'amount'),'Payment amount');if(amount<=0)this.fail('Payment must be positive.');
        if(this.value(r,'billing_currency')!==this.value(inv,'billing_currency'))this.fail('Payment currency must match invoice.');
        if(!this.value(r,'payment_reference'))this.fail('Enter a unique payment reference.');
        if(amount>Number(this.value(inv,'balance_due')))this.fail('Payment exceeds outstanding balance.');
        if(!this.value(r,'payment_date') || this.value(r,'payment_date')>new GlideDateTime().getValue().slice(0,10))this.fail('Payment date must be today or earlier.');
        r.setValue('status','posted');r.setValue('recorded_by',gs.getUserID());
    },
    validateAttendance: function(r,previous){
        var h=this.record('hearing',this.value(r,'hearing'));if(!h || !this.canCase(this.value(h,'legal_case')))this.fail('Attendance requires access to the hearing case.');
        var attendee=this.value(r,'attendee');if(!attendee)this.fail('Select an attendee.');
        r.setValue('attendance_key',h.getUniqueValue()+':'+attendee);
        if(r.getTableName()===this.table('attendee')){
            var state=this.value(r,'request_status');
            if(!previous && state!=='pending')this.fail('Attendance invitations start pending.');
            if(previous && this.changed(r,previous,['request_status'])){
                if(attendee!==gs.getUserID())this.fail('Only the invited attendee can accept or reject.');
                if(['approved','rejected'].indexOf(state)<0)this.fail('Accept or reject the invitation.');
                if(state==='rejected' && !this.value(r,'rejection_reason'))this.fail('Enter a rejection reason.');
                r.setValue('response_date',new GlideDateTime().getValue());
            }
            var conflicts=this.conflicts(h,attendee);r.setValue('availability_checked',true);r.setValue('is_available',conflicts.length===0);r.setValue('availability_details',conflicts.join('; '));
            if(state==='approved' && conflicts.length)this.fail('Another recorded hearing overlaps this hearing.');
        }else{
            var invite=new GlideRecord(this.table('attendee'));invite.addQuery('hearing',h.getUniqueValue());invite.addQuery('attendee',attendee);invite.addQuery('request_status','approved');invite.setLimit(1);invite.query();
            if(!invite.next())this.fail('An accepted hearing invitation is required.');
            r.setValue('invitation',invite.getUniqueValue());
            var start=this.value(r,'check_in_time'),end=this.value(r,'check_out_time');
            if(end && (!start || end<start))this.fail('Check-out must follow check-in.');
            if(['true','1'].indexOf(this.value(r,'attended'))>=0 && !start)this.fail('Record check-in for attendance.');
            if(['true','1'].indexOf(this.value(r,'attended'))<0 && !this.value(r,'absence_reason'))this.fail('Record a reason for absence.');
            r.setValue('duration_hours',start && end?((new GlideDateTime(end).getNumericValue()-new GlideDateTime(start).getNumericValue())/3600000).toFixed(2):'0');
        }
    },
    conflicts:function(hearing,user){
        var start=new GlideDateTime(this.value(hearing,'hearing_date')).getNumericValue(),end=start+Number(this.value(hearing,'duration_hours')||1)*3600000, found=[];
        var a=new GlideRecord(this.table('attendee'));a.addQuery('attendee',user);a.addQuery('request_status','!=','rejected');a.addQuery('hearing','!=',hearing.getUniqueValue());a.query();
        while(a.next()){var h=this.record('hearing',this.value(a,'hearing'));if(!h || ['cancelled','completed','postponed'].indexOf(this.value(h,'status'))>=0)continue;var s=new GlideDateTime(this.value(h,'hearing_date')).getNumericValue(),e=s+Number(this.value(h,'duration_hours')||1)*3600000;if(start<e && end>s)found.push('Conflicting hearing');}
        return found;
    },
    validateHearing:function(r,previous){
        this.caseFor(r);if(this.number(this.value(r,'duration_hours')||'1','Hearing duration',24)<=0)this.fail('Duration must be positive.');
        if(!this.value(r,'duration_hours'))r.setValue('duration_hours','1');
        if(previous && this.changed(r,previous,['hearing_date','duration_hours']) && ['cancelled','completed'].indexOf(this.value(r,'status'))<0){var a=new GlideRecord(this.table('attendee'));a.addQuery('hearing',r.getUniqueValue());a.query();while(a.next())if(this.conflicts(r,this.value(a,'attendee')).length)this.fail('Rescheduling conflicts with an attendee hearing.');}
    },
    hearingChanged:function(r,previous){
        var caseId=this.value(r,'legal_case'),c=this.record('case',caseId);if(!c)return;
        var pending=new GlideRecord(this.table('hearing'));pending.addQuery('legal_case',caseId);pending.addQuery('status','IN','scheduled,confirmed,in_progress');pending.setLimit(1);pending.query();
        if(pending.hasNext() && ['open','in_progress'].indexOf(this.value(c,'status'))>=0)c.setValue('status','pending_hearing');
        else if(!pending.hasNext() && this.value(c,'status')==='pending_hearing')c.setValue('status','in_progress');
        c.update();
        if(previous && this.changed(r,previous,['hearing_date','location','status','duration_hours'])){
            var a=new GlideRecord(this.table('attendee'));a.addQuery('hearing',r.getUniqueValue());a.query();
            while(a.next()){gs.eventQueue('x_2326424_legal_0.hearing_changed',a,this.value(a,'attendee'),'');}
        }
    },
    snapshotDocument:function(r){
        if(!this.canCase(this.value(r,'legal_case')))this.fail('Matter access required.');
        if(this.value(r,'status')!=='draft')this.fail('Create a version from a draft document.');
        if(!this.hasAttachment(r))this.fail('Attach a document first.');
        var rev=new GlideRecord(this.table('doc_version'));rev.initialize();
        rev.setValue('document',r.getUniqueValue());rev.setValue('legal_case',this.value(r,'legal_case'));rev.setValue('version',this.value(r,'version'));rev.setValue('version_key',r.getUniqueValue()+':'+this.value(r,'version'));rev.setValue('title',this.value(r,'document_title'));rev.setValue('created_by',gs.getUserID());rev.setValue('created_on',new GlideDateTime().getValue());rev.setValue('attachment_manifest',this.attachmentManifest(r));
        var id=rev.insert();if(!id)this.fail('Version already exists or could not be saved.');
        new GlideSysAttachment().copy(r.getTableName(),r.getUniqueValue(),rev.getTableName(),id);
        return id;
    },
    attachmentManifest:function(r){
        var a=new GlideRecord('sys_attachment');a.addQuery('table_name',r.getTableName());a.addQuery('table_sys_id',r.getUniqueValue());a.orderBy('sys_id');a.query();var list=[];
        while(a.next())list.push(a.getUniqueValue()+':'+a.getValue('sys_updated_on')+':'+a.getValue('size_bytes'));
        return list.join('|');
    },
    validateDocument:function(r,previous){
        this.caseFor(r);var old=previous?this.value(previous,'status'):'',state=this.value(r,'status');
        if(['approved','filed','executed','archived','superseded'].indexOf(old)>=0)this.fail('Final documents are locked. Create a new document linked to the previous version.');
        if(['approved','filed','executed'].indexOf(state)>=0){
            if(this.value(r,'reviewer')!==gs.getUserID() || this.value(r,'author')===gs.getUserID())this.fail('The named reviewer must approve, independently of the author.');
            var rev=new GlideRecord(this.table('doc_version'));rev.addQuery('version_key',r.getUniqueValue()+':'+this.value(r,'version'));rev.setLimit(1);rev.query();if(!rev.next())this.fail('Freeze a document version before approval.');
            if(this.value(rev,'attachment_manifest')!==this.attachmentManifest(r))this.fail('Attachments changed after the snapshot. Increment the version and freeze it again.');
            r.setValue('reviewed_on',new GlideDateTime().getValue());
        }
    },
    startOnboarding:function(client){
        if(!this.canClient(client.getUniqueValue()))this.fail('Client access required.');
        var names=['Verify client details','Complete conflict review','Upload signed engagement document','Confirm billing arrangements'];
        for(var i=0;i<names.length;i++){var r=new GlideRecord(this.table('onboarding'));r.addQuery('checklist_key',client.getUniqueValue()+':'+i);r.query();if(r.hasNext())continue;r.initialize();r.setValue('client',client.getUniqueValue());r.setValue('title',names[i]);r.setValue('checklist_key',client.getUniqueValue()+':'+i);r.setValue('assigned_to',this.value(client,'assigned_attorney')||gs.getUserID());r.setValue('status','open');r.setValue('attachment_required',i===2);if(!r.insert())this.fail('Could not create onboarding checklist.');}
    },
    validateClient:function(r,previous){
        if(!previous && !this.value(r,'assigned_attorney'))r.setValue('assigned_attorney',gs.getUserID());
        if(previous && this.changed(r,previous,['assigned_attorney']) && !this.isAdmin() && this.value(previous,'assigned_attorney')!==gs.getUserID())this.fail('Only the assigned attorney or legal administrator may reassign this client.');
        if(this.value(r,'conflict_status')==='cleared' && (!previous || this.changed(r,previous,['conflict_status']))){if(!this.isAdmin() && !gs.hasRole('x_2326424_legal_0.legal_approver'))this.fail('A legal approver must record conflict review.');if(!this.value(r,'conflict_notes'))this.fail('Record the conflict review rationale.');r.setValue('conflict_reviewed_by',gs.getUserID());r.setValue('conflict_reviewed_on',new GlideDateTime().getValue());}
        if(this.value(r,'status')==='active' && (!previous || this.value(previous,'status')!=='active')){
            if(this.value(r,'conflict_status')!=='cleared')this.fail('Complete conflict review before activating the client.');
            var tasks=new GlideRecord(this.table('onboarding'));tasks.addQuery('client',r.getUniqueValue());tasks.query();var count=0;while(tasks.next()){count++;if(this.value(tasks,'status')!=='completed')this.fail('Complete every onboarding task first.');}if(count<4)this.fail('Start and complete the onboarding checklist first.');
        }
    },
    remind:function(){
        var now=new GlideDateTime(),end=new GlideDateTime();end.addDaysUTC(1);
        var a=new GlideRecord(this.table('attendee'));a.addQuery('request_status','!=','rejected');a.query();
        while(a.next()){var h=this.record('hearing',this.value(a,'hearing'));if(!h || ['scheduled','confirmed'].indexOf(this.value(h,'status'))<0)continue;var date=this.value(h,'hearing_date');if(date>=now.getValue() && date<=end.getValue() && this.value(a,'reminder_for')!==date){gs.eventQueue('x_2326424_legal_0.hearing_reminder',a,this.value(a,'attendee'),'');a.setValue('reminder_for',date);a.update();}}
        var deadline=new GlideRecord(this.table('deadline'));deadline.addQuery('status','open');deadline.addQuery('due_date','<=',end.getValue());deadline.query();
        while(deadline.next())if(this.value(deadline,'reminded_on')!==new GlideDateTime().getValue().slice(0,10)){gs.eventQueue('x_2326424_legal_0.deadline_due',deadline,this.value(deadline,'assigned_to'),'');deadline.setValue('reminded_on',new GlideDateTime().getValue().slice(0,10));deadline.update();}
        var inv=new GlideRecord(this.table('invoice'));inv.addQuery('status','IN','sent,partially_paid');inv.addQuery('due_date','<',new GlideDateTime().getValue().slice(0,10));inv.query();while(inv.next())inv.update();
    },
    type:'LegalPractice'
};
