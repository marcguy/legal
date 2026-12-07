/* Declarative metadata plan, evaluated LOCALLY by features/plan_metadata.js.
 * It renders native source-control XML; do not execute this file on the instance.
 * No business data is deleted or migrated.
 */
(function installLegalFeatures() {
    var SCOPE = 'x_2326424_legal_0', APP = '852601f30ffc5750a5226dd530d1b2bd';
    var P = SCOPE + '_', serviceSource = '__LEGAL_SERVICE_SOURCE__';
    var created = 0, updated = 0;
    function stop(s) { throw new Error('Legal installation stopped: ' + s); }
    var app = new GlideRecord('sys_scope');
    if (!app.get(APP) || String(app.getValue('scope')) !== SCOPE) stop('Application identity mismatch.');
    if (!gs.hasRole('admin')) stop('An administrator must install metadata.');
    function upsert(table, key, values) {
        var r = new GlideRecord(table);
        Object.keys(key).forEach(function(f) { r.addQuery(f, key[f]); }); r.query();
        var exists = r.next();
        if (exists && r.isValidField('sys_scope') && String(r.getValue('sys_scope')) !== APP) stop('Refusing to overwrite another scope: ' + table);
        if (!exists) { r.initialize(); Object.keys(key).forEach(function(f) { r.setValue(f, key[f]); }); }
        if (r.isValidField('sys_scope')) r.setValue('sys_scope', APP);
        if (r.isValidField('sys_package')) r.setValue('sys_package', APP);
        Object.keys(values).forEach(function(f) {
            if (!r.isValidField(f)) stop('Unsupported metadata field ' + table + '.' + f);
            r.setValue(f, values[f]);
        });
        var id = exists ? r.update() : r.insert();
        if (!id) stop('Save failed: ' + table + ' ' + JSON.stringify(key));
        if (exists) updated++; else created++;
        return String(id);
    }
    function table(name, label) {
        if ((P + name).length > 30) stop('Table name too long: ' + name);
        return upsert('sys_db_object', {name:P+name}, {label:label,access:'package_private',is_extendable:false,create_access_controls:false,ws_access:true});
    }
    function field(t, name, label, type, extra) {
        var v = {column_label:label, internal_type:type, active:true};
        Object.keys(extra || {}).forEach(function(k) { v[k] = extra[k]; });
        if (type === 'string') v.max_length = v.max_length || 255;
        if (type === 'decimal') {v.max_length=20; v.attributes='scale=2';}
        return upsert('sys_dictionary', {name:P+t,element:name}, v);
    }
    function fields(t, specs) {
        specs.forEach(function(s) {
            var extra = {};
            Object.keys(s[4] || {}).forEach(function(k) { extra[k] = s[4][k]; });
            extra.reference = '';
            if (s[3]) extra.reference = s[3].indexOf('sys_') === 0 ? s[3] : P+s[3];
            field(t,s[0],s[1],s[2],extra);
        });
    }
    function choice(t,f,values,defaultValue) {
        field(t,f,f.replace(/_/g,' '),'choice',{default_value:defaultValue || values[0],choice:1});
        values.forEach(function(v,i){upsert('sys_choice',{name:P+t,element:f,value:v,language:'en'},{label:v.replace(/_/g,' ').replace(/\b\w/g,function(c){return c.toUpperCase();}),sequence:(i+1)*10,inactive:false});});
    }
    function role(name) {return upsert('sys_user_role',{name:SCOPE+'.'+name},{description:'Legal practice '+name.replace(/_/g,' ')});}
    var admin=role('legal_admin'),member=role('legal_team_member'),finance=role('legal_finance'),approver=role('legal_approver');
    [admin,finance,approver].forEach(function(r){upsert('sys_user_role_contains',{role:r,contains:member},{});});
    // Narrow ACLs below operate only in this scope and assign no roles to users.
    var tables={case_member:'Matter Member',rate_card:'Billing Rate Card',est_line:'Estimate Line',invoice_line:'Invoice Line',payment:'Invoice Payment',doc_version:'Document Version',deadline:'Case Deadline',onboarding:'Client Onboarding Task',approval_log:'Approval History'};
    Object.keys(tables).forEach(function(t){table(t,tables[t]);});
    fields('case_member', [['legal_case','Legal Case','reference','case',{mandatory:true}],['member','Member','reference','sys_user',{mandatory:true}],['active','Active','boolean',null,{default_value:true}],['membership_key','Membership Key','string',null,{unique:true,read_only:true}]]);
    fields('rate_card', [['client','Client (blank = all clients)','reference','client'],['team_member','Team Member (optional)','reference','sys_user'],['role_type','Role','string'],['hourly_rate','Hourly Rate','decimal',null,{mandatory:true}],['valid_from','Valid From','glide_date',null,{mandatory:true}],['valid_until','Valid Until','glide_date'],['active','Active','boolean',null,{default_value:true}]]);
    fields('est_line', [['estimate','Estimate','reference','estimate',{mandatory:true}],['description','Description','string',null,{mandatory:true}],['phase','Phase','string'],['quantity','Quantity / Hours','decimal',null,{mandatory:true}],['unit_rate','Rate / Unit Cost','decimal',null,{mandatory:true}],['line_amount','Line Amount','decimal',null,{read_only:true}]]);choice('est_line','line_type',['time','expense','fixed_fee']);
    fields('invoice_line', [['invoice','Invoice','reference','invoice',{mandatory:true}],['time_entry','Time Entry','reference','time_entry'],['expense','Expense','reference','expense'],['source_key','Source Billing Key','string',null,{mandatory:true,unique:true,read_only:true}],['description','Description','string',null,{max_length:2000}],['quantity','Quantity / Hours','decimal'],['unit_rate','Rate / Unit Cost','decimal'],['line_amount','Line Amount','decimal',null,{read_only:true}]]);choice('invoice_line','line_type',['time','expense']);
    fields('payment', [['invoice','Invoice','reference','invoice',{mandatory:true}],['amount','Amount','decimal',null,{mandatory:true}],['payment_date','Payment Date','glide_date',null,{mandatory:true}],['payment_reference','Payment Reference','string',null,{mandatory:true,unique:true}],['recorded_by','Recorded By','reference','sys_user',{read_only:true}]]);choice('payment','status',['posted']);choice('payment','payment_method',['bank_transfer','cash','check','credit_card','other']);
    fields('doc_version', [['document','Document','reference','document',{mandatory:true}],['legal_case','Legal Case','reference','case',{mandatory:true}],['version','Version','string',null,{mandatory:true}],['version_key','Version Key','string',null,{unique:true,mandatory:true}],['title','Title','string'],['attachment_manifest','Source Attachment Manifest','string',null,{max_length:4000}],['created_by','Created By','reference','sys_user'],['created_on','Created On','glide_date_time']]);
    fields('deadline', [['legal_case','Legal Case','reference','case',{mandatory:true}],['title','Deadline','string',null,{mandatory:true}],['assigned_to','Assigned To','reference','sys_user',{mandatory:true}],['due_date','Due Date','glide_date_time',null,{mandatory:true}],['notes','Notes','string',null,{max_length:4000}],['completed_on','Completed On','glide_date_time',null,{read_only:true}],['reminded_on','Last Reminder Date','glide_date',null,{read_only:true}]]);choice('deadline','status',['open','completed','cancelled']);choice('deadline','deadline_type',['filing','evidence','hearing_preparation','client_action','other']);
    fields('onboarding', [['client','Client','reference','client',{mandatory:true}],['title','Checklist Item','string',null,{mandatory:true}],['assigned_to','Assigned To','reference','sys_user',{mandatory:true}],['due_date','Due Date','glide_date'],['checklist_key','Checklist Key','string',null,{unique:true}],['attachment_required','Attachment Required','boolean'],['completed_on','Completed On','glide_date_time',null,{read_only:true}],['notes','Notes','string',null,{max_length:4000}]]);choice('onboarding','status',['open','completed']);
    fields('approval_log', [['legal_case','Legal Case','reference','case',{mandatory:true}],['source_table','Source Table','string'],['source_id','Source Record','string'],['previous_status','Previous Status','string'],['decision','Decision','string'],['decided_by','Decided By','reference','sys_user'],['decided_on','Decided On','glide_date_time'],['reason','Reason','string',null,{max_length:2000}]]);
    ['case','time_entry','estimate','invoice','rate_card','payment'].forEach(function(t){choice(t,'billing_currency',['gbp','usd','eur','aud','cad'],'gbp');});
    fields('case',[['budget_amount','Agreed Budget','decimal'],['approved_fees','Approved Fees','decimal',null,{read_only:true}],['approved_expenses','Approved Expenses','decimal',null,{read_only:true}],['invoiced_amount','Issued Invoice Total (inc tax)','decimal',null,{read_only:true}],['payments_received','Payments Received','decimal',null,{read_only:true}],['unbilled_amount','Approved Unbilled Work','decimal',null,{read_only:true}],['budget_remaining','Budget Remaining (ex tax)','decimal',null,{read_only:true}]]);
    ['time_entry','expense'].forEach(function(t){fields(t,[['invoice','Invoice','reference','invoice',{read_only:true}],['approved_on','Decision Date','glide_date_time',null,{read_only:true}],['rejection_reason','Rejection Reason','string',null,{max_length:2000}]]);});
    fields('time_entry',[['role_type','Billing Role','string']]);
    fields('expense',[['billable','Billable','boolean',null,{default_value:true}],['receipt_required','Receipt Required','boolean',null,{default_value:true}]]);
    field('expense','currency','Currency','choice',{default_value:'gbp'});choice('expense','status',['draft','submitted','approved','rejected','paid','invoiced'],'draft');
    fields('estimate',[['revision_of','Previous Estimate','reference','estimate'],['accepted_by','Client Decision Recorded By','reference','sys_user',{read_only:true}],['accepted_on','Client Decision Recorded On','glide_date_time',null,{read_only:true}],['client_decision_reference','Client Decision Reference','string',null,{max_length:2000}]]);
    fields('invoice',[['generation_error','Generation / Reconciliation Error','string',null,{max_length:4000,read_only:true}]]);
    fields('attendee',[['attendance_key','Attendance Key','string',null,{unique:true,read_only:true}],['availability_details','Availability Check','string',null,{read_only:true}],['reminder_for','Reminder Sent for Hearing Date','glide_date_time',null,{read_only:true}]]);
    fields('att_log',[['attendance_key','Attendance Key','string',null,{unique:true,read_only:true}],['invitation','Accepted Invitation','reference','attendee',{read_only:true}],['duration_hours','Actual Attendance Hours','decimal',null,{read_only:true}]]);
    fields('document',[['previous_document','Previous Document','reference','document'],['reviewed_on','Reviewed On','glide_date_time',null,{read_only:true}]]);
    fields('client',[['conflict_notes','Conflict Review Rationale','string',null,{max_length:4000}],['conflict_reviewed_by','Conflict Reviewed By','reference','sys_user',{read_only:true}],['conflict_reviewed_on','Conflict Reviewed On','glide_date_time',null,{read_only:true}],['billing_notes','Agreed Billing Arrangements','string',null,{max_length:4000}]]);choice('client','conflict_status',['not_reviewed','in_review','cleared','conflict_identified']);
    field('rate_card','name','Rate Card Name','string',{mandatory:true,display:true});
    [['case_member','member','Member','reference','sys_user'],['est_line','description','Description','string'],['invoice_line','description','Description','string'],['payment','payment_reference','Payment Reference','string'],['doc_version','title','Title','string'],['deadline','title','Deadline','string'],['onboarding','title','Checklist Item','string'],['approval_log','decision','Decision','string']].forEach(function(s){var extra={display:true};if(s[4])extra.reference=s[4];field(s[0],s[1],s[2],s[3],extra);});
    /* COUNSEL_SCHEMA */
    // Audit every app table; do not rewrite historical records or default currencies.
    var all=['client','case','document','estimate','evidence','expense','hearing','invoice','task','time_entry','attendee','att_log'].concat(Object.keys(tables));
    all.forEach(function(t){field(t,'',tables[t]||t,'collection',{audit:true});});
    upsert('sys_script_include',{name:'LegalPractice'},{api_name:SCOPE+'.LegalPractice',active:true,client_callable:false,access:'package_private',script:serviceSource,description:'Matter security, approvals, billing, scheduling and document lifecycle.'});
    function rule(t,name,script,when,insert,update,del,order){
        return upsert('sys_script',{collection:P+t,name:'Legal: '+name},{active:true,advanced:true,when:when||'before',order:order||50,action_insert:!!insert,action_update:!!update,action_delete:!!del,script:script});
    }
    function guarded(body){return '(function(current, previous){if(current.operation()==="insert")previous=null;try { var legal = new LegalPractice(); '+body+' } catch(e){ gs.addErrorMessage(String(e.message || e)); current.setAbortAction(true); }})(current, previous);';}
    // Replace the three original rules in place, preserving their identities.
    upsert('sys_script',{collection:P+'time_entry',name:'Calculate Time Entry Total'},{script:guarded('if (!legal.isBillingLink(current, previous)) legal.validateWork(current, previous);'),order:100});
    upsert('sys_script',{collection:P+'invoice',name:'Calculate Invoice Totals'},{script:guarded('legal.validateInvoice(current, previous);'),order:100});
    upsert('sys_script',{collection:P+'hearing',name:'Update Case Status on Hearing Scheduled'},{script:'(function(current, previous){new LegalPractice().hearingChanged(current,previous);})(current, previous);',action_update:true});
    rule('expense','Validate expense',guarded('if (!legal.isBillingLink(current, previous)) legal.validateWork(current,previous);'),'before',true,true);
    ['time_entry','expense'].forEach(function(t){
        rule(t,'Approval history and financial totals','(function(current,previous){var legal=new LegalPractice();legal.approvalHistory(current,previous);legal.rollup(current.getValue("legal_case"), current.getValue("legal_task"));})(current,previous);','after',true,true);
        rule(t,'Prevent deleting financial work',guarded('legal.fail("Financial work is retained for audit; use a correcting entry.");'),'before',false,false,true);
    });
    rule('estimate','Calculate and protect estimate',guarded('legal.validateEstimate(current,previous);'),'before',true,true);
    rule('est_line','Calculate estimate line',guarded('var e=legal.record("estimate",legal.value(current,"estimate"));if(!e || legal.value(e,"status")!=="draft" || !legal.canCase(legal.value(e,"legal_case")))legal.fail("Only draft estimates can be edited by their case team.");if(previous && previous.getValue("estimate")!==current.getValue("estimate"))legal.fail("Cannot move estimate lines.");current.setValue("line_amount",legal.money(legal.number(legal.value(current,"quantity"),"Quantity")*legal.number(legal.value(current,"unit_rate"),"Rate")));'),'before',true,true,true);
    rule('est_line','Refresh estimate total','(function(current){var e=new LegalPractice().record("estimate",current.getValue("estimate"));if(e)e.update();})(current);','after',true,true,true);
    rule('invoice_line','Validate invoice source',guarded('legal.validateInvoiceLine(current,previous);'),'before',true,true);
    rule('invoice_line','Lock invoiced source','(function(current){var legal=new LegalPractice();legal.linkInvoiceSource(current);var i=legal.record("invoice",current.getValue("invoice"));if(i)i.update();})(current);','after',true,false);
    rule('invoice_line','Retain invoice lines',guarded('legal.fail("Invoice lines are immutable.");'),'before',false,false,true);
    rule('payment','Validate payment',guarded('legal.validatePayment(current,previous);'),'before',true,true);
    rule('payment','Refresh invoice balance','(function(current){var i=new LegalPractice().record("invoice",current.getValue("invoice"));if(i)i.update();})(current);','after',true,false);
    ['invoice','payment','approval_log','doc_version'].forEach(function(t){rule(t,'Retain audit record',guarded('legal.fail("Audit and financial records cannot be deleted.");'),'before',false,false,true);});
    rule('invoice','Refresh case finance','(function(current){new LegalPractice().rollup(current.getValue("legal_case"));})(current);','after',true,true);
    rule('hearing','Validate hearing',guarded('legal.validateHearing(current,previous);'),'before',true,true);
    ['attendee','att_log'].forEach(function(t){rule(t,'Validate attendance',guarded('legal.validateAttendance(current,previous);'),'before',true,true);});
    rule('document','Protect document review',guarded('legal.validateDocument(current,previous);'),'before',true,true);
    ['doc_version','approval_log'].forEach(function(t){rule(t,'Immutable history',guarded('legal.fail("History records are immutable.");'),'before',false,true);});
    rule('client','Validate onboarding',guarded('legal.validateClient(current,previous);'),'before',true,true);
    rule('onboarding','Complete checklist item',guarded('if(legal.value(current,"status")==="completed"){if(["true","1"].indexOf(legal.value(current,"attachment_required"))>=0 && !legal.hasAttachment(current))legal.fail("Attach the required engagement document.");current.setValue("completed_on",new GlideDateTime().getValue());}'),'before',true,true);
    rule('deadline','Complete deadline',guarded('if(!legal.canCase(legal.value(current,"legal_case")))legal.fail("Matter access required.");if(legal.value(current,"status")==="completed")current.setValue("completed_on",new GlideDateTime().getValue());'),'before',true,true);
    rule('case_member','Validate matter membership',guarded('if(!legal.canRecord(current,"write"))legal.fail("Only the case lead or legal administrator may manage membership.");current.setValue("membership_key",legal.value(current,"legal_case")+":"+legal.value(current,"member"));'),'before',true,true);
    rule('rate_card','Validate rate card',guarded('if(!legal.isFinance())legal.fail("Finance permission required.");legal.number(legal.value(current,"hourly_rate"),"Hourly rate");if(legal.value(current,"valid_until") && legal.value(current,"valid_until")<legal.value(current,"valid_from"))legal.fail("Rate validity is reversed.");'),'before',true,true);
    rule('case','Protect financial summary',guarded('if(!previous && !legal.value(current,"date_opened"))current.setValue("date_opened",new GlideDateTime().getValue().slice(0,10));if(legal.value(current,"status")==="closed"){if(!legal.value(current,"outcome"))legal.fail("Record the case outcome before closure.");if(!legal.value(current,"date_closed"))current.setValue("date_closed",new GlideDateTime().getValue().slice(0,10));}if(previous && legal.value(previous,"billing_currency") && legal.changed(current,previous,["billing_currency"]))legal.fail("Case currency is fixed after creation; create a separate matter for another currency.");if(!previous && !legal.value(current,"lead_attorney"))current.setValue("lead_attorney",gs.getUserID());if(previous && legal.changed(current,previous,["lead_attorney","assigned_team","confidentiality"]) && !legal.isAdmin() && previous.getValue("lead_attorney")!==gs.getUserID())legal.fail("Only the case lead or administrator may change matter access.");if(previous && legal.changed(current,previous,["budget_amount"]) && !legal.isFinance())legal.fail("Finance permission is required to change the case budget.");legal.number(legal.value(current,"budget_amount")||"0","Budget");current.setValue("budget_remaining",legal.money(Number(current.getValue("budget_amount")||0)-Number(current.getValue("approved_fees")||0)-Number(current.getValue("approved_expenses")||0)));'),'before',true,true);
    function acl(t,operation,script){
        var id=upsert('sys_security_acl',{name:P+t,operation:operation,type:'record'},{active:true,advanced:true,admin_overrides:true,script:script,description:'Legal matter and lifecycle access'});
        // Existing ACL role links remain; each existing ACL script is tightened in place.
        upsert('sys_security_acl_role',{sys_security_acl:id,sys_user_role:member},{});
    }
    all.forEach(function(t){['read','create','write','delete'].forEach(function(op){acl(t,op,counselTables.indexOf(t)>=0?'answer = new LegalCounsel().canCounsel(current, "'+op+'");':'answer = new LegalPractice().canRecord(current, "'+op+'");');});});
    // Field-level ACLs prevent UI/API clients from supplying workflow stamps or derived totals.
    var managed={case:['approved_fees','approved_expenses','invoiced_amount','payments_received','unbilled_amount','budget_remaining'],time_entry:['total_amount','approved_by','approved_on','invoice'],expense:['approved_by','approved_on','approval_date','invoice'],estimate:['total_estimate','accepted_by','accepted_on'],invoice:['time_charges','expense_charges','subtotal','tax_amount','total_amount','payment_received','balance_due','generation_error'],task:['actual_hours','total_cost'],attendee:['response_date','availability_checked','is_available','availability_details','attendance_key','reminder_for'],att_log:['invitation','attendance_key','duration_hours'],document:['reviewed_on'],client:['conflict_reviewed_by','conflict_reviewed_on']};
    Object.keys(managed).forEach(function(t){managed[t].forEach(function(f){upsert('sys_security_acl',{name:P+t+'.'+f,operation:'write',type:'record'},{active:true,advanced:true,admin_overrides:false,script:'answer = false;',description:'Managed by Legal server workflows'});});});
    [['case','budget_amount'],['expense','receipt_required']].forEach(function(s){upsert('sys_security_acl',{name:P+s[0]+'.'+s[1],operation:'write',type:'record'},{active:true,advanced:true,admin_overrides:true,script:'answer = new LegalPractice().isFinance();',description:'Finance-controlled policy field'});});
    function action(t,label,method,condition){
        upsert('sys_ui_action',{table:P+t,action_name:'legal_'+method},{name:label,active:true,client:false,form_button:true,show_insert:false,show_update:true,order:200,condition:condition||'current.canWrite()',script:'try { var legal=new LegalPractice(); var id=legal.'+method+'(current); if("'+method+'"==="reviseEstimate" && id && id!==current.getUniqueValue()) action.setRedirectURL("'+P+t+'.do?sys_id="+id); else action.setRedirectURL(current); gs.addInfoMessage("'+label+' completed."); } catch(e){gs.addErrorMessage(String(e.message||e));action.setRedirectURL(current);}'});
    }
    action('estimate','Create Revised Estimate','reviseEstimate');
    action('estimate','Apply Accepted Estimate to Budget','applyBudget','current.canRead() && current.getValue("status")==="approved_by_client" && new LegalPractice().isFinance()');
    action('invoice','Generate Invoice Lines','generateInvoice','current.canWrite() && current.getValue("status")==="draft"');
    action('document','Freeze Document Version','snapshotDocument','current.canWrite() && current.getValue("status")==="draft"');
    action('client','Start Onboarding Checklist','startOnboarding');
    function transition(t,label,state,condition){
        upsert('sys_ui_action',{table:P+t,action_name:'legal_status_'+state},{name:label,active:true,client:false,form_button:true,show_insert:false,show_update:true,order:210,condition:condition,script:'current.setValue("status","'+state+'"); if(current.update())gs.addInfoMessage("'+label+' completed.");action.setRedirectURL(current);'});
    }
    ['time_entry','expense'].forEach(function(t){
        transition(t,'Submit for Approval','submitted','current.canWrite() && ["draft","rejected"].indexOf(current.getValue("status"))>=0');
        transition(t,'Approve','approved','current.canWrite() && current.getValue("status")==="submitted" && new LegalPractice().canApprove(current)');
        transition(t,'Reject','rejected','current.canWrite() && current.getValue("status")==="submitted" && new LegalPractice().canApprove(current)');
    });
    transition('invoice','Issue Invoice','sent','current.canWrite() && current.getValue("status")==="draft"');
    ['approved','rejected'].forEach(function(state){upsert('sys_ui_action',{table:P+'attendee',action_name:'legal_attendance_'+state},{name:state==='approved'?'Accept Invitation':'Decline Invitation',active:true,client:false,form_button:true,show_insert:false,show_update:true,condition:'current.canWrite() && current.getValue("attendee")===gs.getUserID() && current.getValue("request_status")==="pending"',script:'current.setValue("request_status","'+state+'");current.update();action.setRedirectURL(current);'});});
    var menu='edd445ea4a1747efae9951349ee659fe';
    Object.keys(tables).forEach(function(t,i){upsert('sys_app_module',{application:menu,title:tables[t]},{name:P+t,link_type:'LIST',active:true,order:2200+i*10,roles:SCOPE+'.legal_team_member'});});
    // A default form for every new table, and additional fields on existing forms.
    function form(t){
        var columns=new GlideRecord('sys_dictionary');columns.addQuery('name',P+t);columns.addNotNullQuery('element');columns.addQuery('element','NOT LIKE','sys_');columns.orderBy('sys_created_on');columns.query();
        var section=new GlideRecord('sys_ui_section');section.addQuery('name',P+t);section.addQuery('view','');section.orderBy('sys_created_on');section.setLimit(1);section.query();
        var sectionId=section.next()?section.getUniqueValue():upsert('sys_ui_section',{name:P+t,caption:tables[t]||'Practice Management'},{view:''});
        var max=new GlideAggregate('sys_ui_element');max.addQuery('sys_ui_section',sectionId);max.addAggregate('MAX','position');max.query();var position=max.next()?Number(max.getAggregate('MAX','position')||0)+1:0;
        while(columns.next()){var f=String(columns.getValue('element'));var existing=new GlideRecord('sys_ui_element');existing.addQuery('sys_ui_section.name',P+t);existing.addQuery('element',f);existing.setLimit(1);existing.query();if(!existing.hasNext())upsert('sys_ui_element',{sys_ui_section:sectionId,element:f},{position:position++,type:'element'});}
    }
    /* COUNSEL_RULES */
    all.forEach(form);
    function event(name,tableName){upsert('sysevent_register',{event_name:SCOPE+'.'+name},{table:P+tableName,description:'Legal '+name});}
    function notification(name,eventName,tableName,subject,body){upsert('sysevent_email_action',{name:'Legal: '+name},{active:true,collection:P+tableName,generation_type:'event',event_name:SCOPE+'.'+eventName,recipient_fields:'',event_parm_1:true,content_type:'text/html',subject:subject,message_html:body});}
    event('hearing_changed','attendee');event('hearing_reminder','attendee');event('deadline_due','deadline');
    notification('Hearing changed','hearing_changed','attendee','Hearing changed: ${hearing.hearing_title}','<p>The date, location or status of your hearing has changed. Open the hearing to review the latest details.</p><p>${URI_REF}</p>');
    notification('Hearing reminder','hearing_reminder','attendee','Hearing reminder: ${hearing.hearing_title}','<p>Your hearing is due within 24 hours. Review its current time and location.</p><p>${URI_REF}</p>');
    notification('Deadline reminder','deadline_due','deadline','Case deadline: ${title}','<p>A deadline assigned to you is due soon or overdue.</p><p>${URI_REF}</p>');
    upsert('sysauto_script',{name:'Legal: Hearing and deadline reminders'},{active:true,run_type:'daily',run_time:'1970-01-01 08:00:00',script:'new LegalPractice().remind();'});
    gs.info('LEGAL FEATURES INSTALLED: created='+created+', updated='+updated+'. Review import logs; test with non-admin users; commit captured metadata from Studio.');
})();
