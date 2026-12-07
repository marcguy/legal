/* Internal counsel coordination. External profiles do not grant login or matter access. */
var LegalCounsel = Class.create();
LegalCounsel.prototype = Object.extendsObject(LegalPractice, {
    today: function () { return new GlideDateTime().getValue().slice(0,10); },
    active: function (r) { return r && ['true','1'].indexOf(this.value(r,'active')) >= 0; },
    canManage: function (caseId) { return this.canCase(caseId) && this.isMember(); },
    requireMatter: function (r) {
        var c=this.caseFor(r);if(!this.canManage(c.getUniqueValue()))this.fail('Matter access required.');return c;
    },
    canCounsel: function (r,op) {
        if(this.isAdmin())return true;
        if(!this.isMember() || op==='delete')return false;
        var t=r.getTableName().replace(this.prefix,'');
        if(t==='bar_rate' || t==='counsel_fee') {
            if(!this.isFinance())return false;
            if(t==='bar_rate')return (!this.value(r,'legal_case') || this.canCase(this.value(r,'legal_case'))) && (!this.value(r,'client') || this.canClient(this.value(r,'client')));
        }
        if(['chambers','barrister','specialism','jurisdiction','bar_skill','bar_juris','bar_absence'].indexOf(t)>=0)
            return op==='read' || gs.hasRole('x_2326424_legal_0.counsel_manager');
        if(op==='create' && !this.value(r,'legal_case') && !this.value(r,'instruction') && !this.value(r,'booking'))return true;
        var caseId=this.value(r,'legal_case');
        if(t==='counsel_fee' || t==='counsel_book') {var i=this.record('instruction',this.value(r,'instruction'));caseId=i?this.value(i,'legal_case'):'';}
        if(t==='bar_attend') {var b=this.record('counsel_book',this.value(r,'booking'));caseId=b?this.value(b,'legal_case'):'';}
        if(!this.canCase(caseId))return false;
        if(t==='instruction' && op==='write' && ['declined','cancelled','completed'].indexOf(this.value(r,'status'))>=0)return false;
        return true;
    },
    window: function (start,end) {
        if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(end) || end<=start)
            this.fail('Enter a valid start and a later end time. Times use the current ServiceNow user time zone.');
        return {start:start,end:end};
    },
    validRange: function(r,start,end) {if(this.value(r,end) && this.value(r,start)>this.value(r,end))this.fail('The validity end precedes its start.');},
    validateRoster: function(r,previous) {
        if(!this.canCounsel(r,'write'))this.fail('Counsel manager permission required.');
        var t=r.getTableName().replace(this.prefix,'');
        if(t==='barrister'){
            var languages=this.value(r,'languages').toLowerCase().replace(/\s/g,'');
            if(languages && !languages.split(',').every(function(x){return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(x);}))this.fail('Use comma-separated language codes, for example en,fr,de,ar.');
            r.setValue('languages',languages);
        }
        if(t==='jurisdiction'){
            if(!/^[A-Z]{2}$/.test(this.value(r,'country_code').toUpperCase()))this.fail('Enter a two-letter country code.');
            r.setValue('country_code',this.value(r,'country_code').toUpperCase());
            if(!/^[a-z]{3}$/.test(this.value(r,'currency')))this.fail('Enter a three-letter currency code.');
            if(!this.value(r,'time_zone'))this.fail('Record the jurisdiction time zone.');
        }
        if(t==='bar_skill' || t==='bar_juris' || t==='bar_absence'){
            if(!this.record('barrister',this.value(r,'barrister')))this.fail('Select a valid barrister.');
        }
        if(t==='bar_skill'){
            if(!this.record('specialism',this.value(r,'specialism')))this.fail('Select a valid specialism.');
            r.setValue('skill_key',this.value(r,'barrister')+':'+this.value(r,'specialism'));
        }
        if(t==='bar_juris'){
            if(!this.record('jurisdiction',this.value(r,'jurisdiction')))this.fail('Select a valid jurisdiction.');
            r.setValue('qualification_key',this.value(r,'barrister')+':'+this.value(r,'jurisdiction'));
            if(this.value(r,'verification_status')==='verified' && (!previous || this.changed(r,previous,['verification_status','registration_reference','valid_until']))){
                if(!this.value(r,'registration_reference'))this.fail('Record the qualification verification reference.');
                if(this.value(r,'valid_until') && this.value(r,'valid_until')<this.today())this.fail('The qualification has expired.');
                r.setValue('verified_by',gs.getUserID());r.setValue('verified_on',new GlideDateTime().getValue());
            }
        }
        if(t==='bar_absence'){
            this.window(this.value(r,'starts_at'),this.value(r,'ends_at'));
            if(this.active(r) && this.unavailable(this.value(r,'barrister'),this.value(r,'starts_at'),this.value(r,'ends_at'),'',r.getUniqueValue()).length)
                this.fail('This absence overlaps an active booking or another recorded absence. Resolve the booking first.');
        }
    },
    qualified: function(barId,jurisdiction,date){
        var b=this.record('barrister',barId);if(!this.active(b) || !this.active(this.record('jurisdiction',jurisdiction)))return false;
        var q=new GlideRecord(this.table('bar_juris'));q.addQuery('barrister',barId);q.addQuery('jurisdiction',jurisdiction);q.addQuery('verification_status','verified');q.query();
        while(q.next())if(!this.value(q,'valid_until') || this.value(q,'valid_until')>=date)return true;
        return false;
    },
    hasSkill: function(barId,skill,level){
        if(!this.active(this.record('specialism',skill)))return false;
        var levels={developing:1,experienced:2,specialist:3};
        var s=new GlideRecord(this.table('bar_skill'));s.addQuery('barrister',barId);s.addQuery('specialism',skill);s.addQuery('active',true);s.query();
        while(s.next())if((levels[this.value(s,'experience_level')]||0)>=(levels[level]||1))return true;
        return false;
    },
    suitability: function(c,barId,date,specialism,language){
        var reasons=[],b=this.record('barrister',barId);
        if(!this.qualified(barId,this.value(c,'jurisdiction_ref'),date))reasons.push('No current verified qualification for this jurisdiction');
        if(specialism && !this.hasSkill(barId,specialism,'developing'))reasons.push('Required specialism missing');
        var n=new GlideRecord(this.table('case_need'));n.addQuery('legal_case',c.getUniqueValue());n.addQuery('required',true);n.query();
        while(n.next())if(!this.hasSkill(barId,this.value(n,'specialism'),this.value(n,'minimum_level')))reasons.push('A required matter skill or experience level is missing');
        if(language && (!b || this.value(b,'languages').split(',').indexOf(language.toLowerCase())<0))reasons.push('Required language missing');
        return reasons;
    },
    unavailable:function(barId,start,end,excludeBooking,excludeAbsence){
        this.window(start,end);var reasons=[];
        var b=new GlideRecord(this.table('counsel_book'));b.addQuery('barrister',barId);b.addQuery('status','IN','provisional,confirmed');b.addQuery('starts_at','<',end);b.addQuery('ends_at','>',start);if(excludeBooking)b.addQuery('sys_id','!=',excludeBooking);b.setLimit(1);b.query();
        if(b.hasNext())reasons.push('Overlapping counsel booking');
        var a=new GlideRecord(this.table('bar_absence'));a.addQuery('barrister',barId);a.addQuery('active',true);a.addQuery('starts_at','<',end);a.addQuery('ends_at','>',start);if(excludeAbsence)a.addQuery('sys_id','!=',excludeAbsence);a.setLimit(1);a.query();
        if(a.hasNext())reasons.push('Recorded unavailability');
        return reasons;
    },
    validateNeed:function(r){
        this.requireMatter(r);if(!this.record('specialism',this.value(r,'specialism')))this.fail('Select a valid specialism.');
        r.setValue('need_key',this.value(r,'legal_case')+':'+this.value(r,'specialism'));
    },
    validateRate:function(r,previous){
        if(!this.isFinance())this.fail('Finance permission required.');
        if(!this.record('barrister',this.value(r,'barrister')))this.fail('Select a valid barrister.');
        this.number(this.value(r,'rate'),'Counsel rate');this.number(this.value(r,'minimum_quantity')||'0','Minimum quantity');
        this.validRange(r,'valid_from','valid_until');if(!this.value(r,'valid_from'))this.fail('Enter a validity start date.');
        var c=this.value(r,'legal_case')?this.record('case',this.value(r,'legal_case')):null;
        if(c && !this.canCase(c.getUniqueValue()))this.fail('Matter access required.');
        if(c && this.value(r,'client') && this.value(r,'client')!==this.value(c,'client'))this.fail('Rate agreement client does not match the matter.');
    },
    findCounselRate:function(i,feeType,date){
        var c=this.caseFor(i),rs=new GlideRecord(this.table('bar_rate'));rs.addQuery('barrister',this.value(i,'barrister'));rs.addQuery('fee_type',feeType);rs.addQuery('billing_currency',this.value(c,'billing_currency')||'gbp');rs.addQuery('active',true);rs.addQuery('valid_from','<=',date);rs.orderByDesc('valid_from');rs.orderByDesc('sys_created_on');rs.query();
        var best=null,score=-1,ambiguous=false;
        while(rs.next()){
            if(this.value(rs,'valid_until') && this.value(rs,'valid_until')<date)continue;
            var matter=this.value(rs,'legal_case'),client=this.value(rs,'client'),jurisdiction=this.value(rs,'jurisdiction'),skill=this.value(rs,'specialism');
            if(matter && matter!==c.getUniqueValue() || client && client!==this.value(c,'client') || jurisdiction && jurisdiction!==this.value(c,'jurisdiction_ref') || skill && skill!==this.value(i,'specialism'))continue;
            var s=(matter?16:client?8:0)+(jurisdiction?4:0)+(skill?2:0);
            if(s>score){best={id:rs.getUniqueValue(),rate:this.value(rs,'rate'),minimum:this.value(rs,'minimum_quantity')||'0',currency:this.value(rs,'billing_currency'),terms:this.value(rs,'terms'),travel:this.value(rs,'travel_terms'),cancellation:this.value(rs,'cancellation_terms'),valid_from:this.value(rs,'valid_from')};score=s;ambiguous=false;}
            else if(s===score && best && best.valid_from===this.value(rs,'valid_from'))ambiguous=true;
        }
        if(ambiguous)this.fail('Equally specific counsel rates overlap. Finance must resolve the agreements.');
        return best;
    },
    instructionWindow:function(i){
        if(this.value(i,'hearing')){
            var h=this.record('hearing',this.value(i,'hearing'));if(!h || this.value(h,'legal_case')!==this.value(i,'legal_case'))this.fail('The hearing belongs to a different matter.');
            if(['cancelled','completed'].indexOf(this.value(h,'status'))>=0)this.fail('Choose an active hearing.');
            var end=new GlideDateTime(this.value(h,'hearing_date'));end.addSeconds(Number(this.value(h,'duration_hours')||1)*3600);
            return {start:this.value(h,'hearing_date'),end:end.getValue()};
        }
        return this.window(this.value(i,'requested_start'),this.value(i,'requested_end'));
    },
    validateInstruction:function(r,previous){
        var c=this.requireMatter(r),status=this.value(r,'status')||'draft',old=previous?this.value(previous,'status'):'';
        if(!this.value(c,'jurisdiction_ref'))this.fail('Set the matter jurisdiction before instructing counsel.');
        if(!previous && status!=='draft')this.fail('New instructions start in draft.');
        var transitions={draft:['draft','requested','cancelled'],requested:['requested','accepted','declined','cancelled'],accepted:['accepted','completed','cancelled'],declined:['declined'],cancelled:['cancelled'],completed:['completed']};
        if(previous && (!transitions[old] || transitions[old].indexOf(status)<0))this.fail('Invalid instruction transition.');
        if(previous && ['accepted','declined','cancelled','completed'].indexOf(old)>=0 && this.changed(r,previous,['legal_case','barrister','hearing','specialism','requested_start','requested_end','details','language_required','brief_document','conflict_status','conflict_reference','response_reference']))this.fail('Final instructions are locked; create a replacement instruction.');
        if(this.value(r,'brief_document')){var doc=this.record('document',this.value(r,'brief_document'));if(!doc || this.value(doc,'legal_case')!==c.getUniqueValue())this.fail('The instruction pack document must belong to this matter.');if(status==='accepted' && ['approved','filed','executed'].indexOf(this.value(doc,'status'))<0)this.fail('The instruction pack document must be reviewed before acceptance.');}
        if(status==='requested' || status==='accepted'){
            var w=this.instructionWindow(r),reasons=this.suitability(c,this.value(r,'barrister'),w.start.slice(0,10),this.value(r,'specialism'),this.value(r,'language_required'));
            if(reasons.length)this.fail(reasons.join('; '));
            r.setValue('requested_start',w.start);r.setValue('requested_end',w.end);
        }
        if(status==='accepted' && old!=='accepted'){
            if(this.value(r,'conflict_status')!=='cleared' || !this.value(r,'conflict_reference'))this.fail('Record counsel conflict clearance and its reference.');
            if(!this.value(r,'response_reference'))this.fail('Record the acceptance email or other response reference.');
            r.setValue('decision_by',gs.getUserID());r.setValue('decision_on',new GlideDateTime().getValue());
        }
        if(status==='declined' && old!=='declined'){
            if(!this.value(r,'response_reference') || !this.value(r,'decision_notes'))this.fail('Record the decline reference and reason.');
            r.setValue('decision_by',gs.getUserID());r.setValue('decision_on',new GlideDateTime().getValue());
        }
        if(status==='cancelled' && old!=='cancelled' && !this.value(r,'decision_notes'))this.fail('Record the cancellation reason.');
        if(status==='completed' && old!=='completed'){
            var open=new GlideRecord(this.table('counsel_book'));open.addQuery('instruction',r.getUniqueValue());open.addQuery('status','IN','provisional,confirmed');open.setLimit(1);open.query();if(open.hasNext())this.fail('Complete or cancel the active counsel bookings before completing the instruction.');
        }
        r.setValue('jurisdiction',this.value(c,'jurisdiction_ref'));r.setValue('time_zone',this.value(c,'time_zone')||'Europe/London');
    },
    shortlist:function(i){
        var c=this.requireMatter(i),w=this.instructionWindow(i),bars=new GlideRecord(this.table('barrister'));bars.addQuery('active',true);bars.orderBy('name');bars.query();var ids=[];
        while(bars.next())if(!this.suitability(c,bars.getUniqueValue(),w.start.slice(0,10),this.value(i,'specialism'),this.value(i,'language_required')).length && !this.unavailable(bars.getUniqueValue(),w.start,w.end).length)ids.push(bars.getUniqueValue());
        return ids;
    },
    validateBooking:function(r,previous){
        var i=this.record('instruction',this.value(r,'instruction'));if(!i)this.fail('Select a valid counsel instruction.');var c=this.requireMatter(i),status=this.value(r,'status')||'provisional';
        if(previous && this.changed(r,previous,['instruction']))this.fail('Create a new booking to change its instruction.');
        r.setValue('legal_case',c.getUniqueValue());r.setValue('barrister',this.value(i,'barrister'));r.setValue('hearing',this.value(i,'hearing'));r.setValue('time_zone',this.value(i,'time_zone')||this.value(c,'time_zone'));
        if(previous && ['cancelled','completed'].indexOf(this.value(previous,'status'))>=0)this.fail('Final bookings are locked.');
        if(status==='cancelled'){if(!this.value(r,'notes'))this.fail('Record a cancellation reason.');return;}
        if(['cancelled','declined','completed'].indexOf(this.value(i,'status'))>=0)this.fail('The counsel instruction is no longer active.');
        if(this.value(i,'hearing')){var hw=this.instructionWindow(i);r.setValue('starts_at',hw.start);r.setValue('ends_at',hw.end);}
        var w=this.window(this.value(r,'starts_at'),this.value(r,'ends_at'));
        if(w.start<this.value(i,'requested_start') || w.end>this.value(i,'requested_end'))this.fail('The booking falls outside the instruction window.');
        var reasons=this.suitability(c,this.value(r,'barrister'),w.start.slice(0,10),this.value(i,'specialism'),this.value(i,'language_required')).concat(this.unavailable(this.value(r,'barrister'),w.start,w.end,r.getUniqueValue()));
        if(reasons.length)this.fail(reasons.join('; '));
        if(status==='confirmed'){
            if(this.value(i,'status')!=='accepted')this.fail('Counsel must accept the instruction before confirmation.');
            var fees=new GlideRecord(this.table('counsel_fee'));fees.addQuery('instruction',i.getUniqueValue());fees.addQuery('status','agreed');fees.setLimit(1);fees.query();if(!fees.hasNext())this.fail('Finance must agree a counsel fee (including a zero fee) before confirmation.');
        }
        if(status==='completed' && (!previous || this.value(previous,'status')!=='confirmed'))this.fail('Only a confirmed booking can be completed.');
        r.setValue('booking_key',i.getUniqueValue()+':'+w.start+':'+w.end);
    },
    validateFee:function(r,previous){
        if(!this.isFinance())this.fail('Finance permission required.');var i=this.record('instruction',this.value(r,'instruction'));if(!i)this.fail('Choose a counsel instruction.');var c=this.requireMatter(i);
        if(previous && this.value(previous,'status')==='agreed')this.fail('Agreed fees are immutable; record a separate correction.');
        if(previous && this.changed(r,previous,['instruction']))this.fail('Cannot move fees between instructions.');
        var qty=this.number(this.value(r,'quantity'),'Quantity');if(qty<=0)this.fail('Quantity must be positive.');
        var rate=this.findCounselRate(i,this.value(r,'fee_type'),this.value(i,'requested_start').slice(0,10)||this.today());
        if(!this.value(r,'cost_rate')){
            if(!rate)this.fail('No matching counsel rate; enter an explicitly agreed cost rate and override reason.');
            r.setValue('cost_rate',rate.rate);r.setValue('rate_agreement',rate.id);r.setValue('terms_snapshot',[rate.terms,rate.travel,rate.cancellation].filter(Boolean).join('\n'));
        }
        if(rate && (!previous || this.changed(r,previous,['fee_type']))){r.setValue('rate_agreement',rate.id);r.setValue('terms_snapshot',[rate.terms,rate.travel,rate.cancellation].filter(Boolean).join('\n'));}
        if(rate && qty<Number(rate.minimum))this.fail('Quantity is below the rate agreement minimum.');
        var cost=this.number(this.value(r,'cost_rate'),'Counsel cost rate'),sell=this.number(this.value(r,'client_rate'),'Client charge rate');
        if((!rate || cost!==Number(rate.rate)) && !this.value(r,'override_reason'))this.fail('Record the reason for the negotiated cost override.');
        this.currency(r,c);r.setValue('cost_total',this.money(qty*cost));r.setValue('client_total',this.money(qty*sell));r.setValue('legal_case',c.getUniqueValue());
        if(this.value(r,'status')==='agreed'){
            if(!this.value(r,'agreement_reference'))this.fail('Record the agreed-fee reference.');
            r.setValue('agreed_by',gs.getUserID());r.setValue('agreed_on',new GlideDateTime().getValue());
        }
    },
    clientCharge:function(fee){
        if(!this.isFinance() || this.value(fee,'status')!=='agreed')this.fail('Finance may create a client charge from an agreed fee.');this.requireMatter(fee);
        var old=new GlideRecord(this.table('expense'));old.addQuery('counsel_fee',fee.getUniqueValue());old.setLimit(1);old.query();if(old.next())return old.getUniqueValue();
        if(Number(this.value(fee,'client_total'))<=0)this.fail('There is no positive client charge to bill.');
        var e=new GlideRecord(this.table('expense'));e.initialize();e.setValue('legal_case',this.value(fee,'legal_case'));e.setValue('counsel_fee',fee.getUniqueValue());e.setValue('amount',this.value(fee,'client_total'));e.setValue('currency',this.value(fee,'billing_currency'));e.setValue('incurred_by',gs.getUserID());e.setValue('expense_date',this.today());e.setValue('expense_type','consultancy');e.setValue('description','Counsel: '+this.value(fee,'description'));e.setValue('billable',true);e.setValue('receipt_required',true);e.setValue('status','draft');var id=e.insert();if(!id)this.fail('The client charge could not be saved.');return String(id);
    },
    refreshFinance:function(caseId){
        var c=this.record('case',caseId);if(!c)return;
        c.setValue('counsel_estimate',this.money(this.sum('counsel_fee','cost_total','legal_case='+caseId+'^status=estimated')));
        c.setValue('counsel_committed',this.money(this.sum('counsel_fee','cost_total','legal_case='+caseId+'^status=agreed')));
        c.setValue('counsel_client_fees',this.money(this.sum('counsel_fee','client_total','legal_case='+caseId+'^status=agreed')));c.update();
    },
    replaceInstruction:function(i){
        this.requireMatter(i);var n=new GlideRecord(this.table('instruction'));n.initialize();
        ['legal_case','hearing','specialism','language_required','requested_start','requested_end','details','instruction_type'].forEach(function(f){n.setValue(f,i.getValue(f));});n.setValue('replaces',i.getUniqueValue());n.setValue('status','draft');n.setValue('conflict_status','not_checked');n.setValue('title','Replacement: '+this.value(i,'title'));var id=n.insert();if(!id)this.fail('Could not create replacement instruction.');return String(id);
    },
    afterInstruction:function(i,previous){
        if(this.value(i,'status')!=='cancelled' || previous && this.value(previous,'status')==='cancelled')return;
        var b=new GlideRecord(this.table('counsel_book'));b.addQuery('instruction',i.getUniqueValue());b.addQuery('status','IN','provisional,confirmed');b.query();while(b.next()){b.setValue('status','cancelled');b.setValue('notes','Instruction cancelled: '+this.value(i,'decision_notes'));if(!b.update())gs.error('Counsel booking cancellation failed: '+b.getUniqueValue());}
    },
    validateAttendance:function(r,previous){
        var b=this.record('counsel_book',this.value(r,'booking'));if(!b || ['confirmed','completed'].indexOf(this.value(b,'status'))<0)this.fail('Attendance requires a confirmed or completed counsel booking.');
        if(!this.canCase(this.value(b,'legal_case')))this.fail('Matter access required.');
        if(previous && this.changed(r,previous,['booking']))this.fail('Cannot move attendance to a different booking.');
        r.setValue('legal_case',this.value(b,'legal_case'));r.setValue('barrister',this.value(b,'barrister'));
        var start=this.value(r,'check_in'),end=this.value(r,'check_out'),attended=['true','1'].indexOf(this.value(r,'attended'))>=0;
        if(attended && !start)this.fail('Record the arrival time.');if(end)this.window(start,end);if(!attended && !this.value(r,'absence_reason'))this.fail('Record the absence reason.');
        r.setValue('actual_hours',start && end?((new GlideDateTime(end).getNumericValue()-new GlideDateTime(start).getNumericValue())/3600000).toFixed(2):'0');
    },
    validateMatterContext:function(r,previous){
        if(previous && this.changed(r,previous,['jurisdiction_ref'])){
            var live=new GlideRecord(this.table('instruction'));live.addQuery('legal_case',r.getUniqueValue());live.addQuery('status','IN','requested,accepted');live.setLimit(1);live.query();if(live.hasNext())this.fail('Cancel or complete active counsel instructions before changing matter jurisdiction.');
        }
        var j=this.value(r,'jurisdiction_ref')?this.record('jurisdiction',this.value(r,'jurisdiction_ref')):null;
        if(j){r.setValue('country_code',this.value(j,'country_code'));if(!this.value(r,'time_zone'))r.setValue('time_zone',this.value(j,'time_zone'));if(!this.value(r,'forum'))r.setValue('forum',this.value(j,'forum'));}
        this.validRange(r,'employment_start','employment_end');this.validRange(r,'conciliation_start','conciliation_end');
    },
    validateHearingCounsel:function(r,previous){
        var c=this.requireMatter(r);if(this.value(c,'jurisdiction_ref')){
            if(this.value(r,'jurisdiction') && this.value(r,'jurisdiction')!==this.value(c,'jurisdiction_ref'))this.fail('Hearing jurisdiction must match the matter.');
            r.setValue('jurisdiction',this.value(c,'jurisdiction_ref'));if(!this.value(r,'time_zone'))r.setValue('time_zone',this.value(c,'time_zone'));
        }
        if(!previous || !this.changed(r,previous,['hearing_date','duration_hours','legal_case']))return;
        var b=new GlideRecord(this.table('counsel_book'));b.addQuery('hearing',r.getUniqueValue());b.addQuery('status','IN','provisional,confirmed');b.setLimit(1);b.query();
        if(b.hasNext())this.fail('Cancel the active counsel bookings before moving this hearing. Create replacement instructions for the new dates so acceptance and fees can be reviewed.');
    },
    afterHearing:function(h,previous){
        if(this.value(h,'status')!=='cancelled' || previous && this.value(previous,'status')==='cancelled')return;
        var b=new GlideRecord(this.table('counsel_book'));b.addQuery('hearing',h.getUniqueValue());b.addQuery('status','IN','provisional,confirmed');b.query();
        while(b.next()){b.setValue('status','cancelled');b.setValue('notes','Hearing cancelled. Review the instruction and any agreed cancellation terms.');if(!b.update())gs.error('Counsel booking cancellation failed: '+b.getUniqueValue());}
    },
    validateDeadline:function(r,previous){
        var c=this.requireMatter(r);r.setValue('jurisdiction',this.value(c,'jurisdiction_ref'));
        if(previous && this.value(previous,'verification_status')==='verified' && this.changed(r,previous,['due_date','deadline_source'])){r.setValue('verification_status','unverified');r.setValue('verified_by','');r.setValue('verified_on','');return;}
        if(this.value(r,'deadline_source') && this.value(r,'verification_status')==='verified' && (!previous || this.changed(r,previous,['verification_status','due_date','deadline_source']))){r.setValue('verified_by',gs.getUserID());r.setValue('verified_on',new GlideDateTime().getValue());}
        else if(this.value(r,'verification_status')==='verified' && !this.value(r,'deadline_source'))this.fail('Record the deadline source before verification.');
    },
    validateClientCharge:function(r){
        if(!this.value(r,'counsel_fee'))return;
        var f=this.record('counsel_fee',this.value(r,'counsel_fee'));
        if(!f || this.value(f,'status')!=='agreed' || this.value(f,'legal_case')!==this.value(r,'legal_case') || this.value(f,'billing_currency')!==this.value(r,'currency') || Number(this.value(f,'client_total'))!==Number(this.value(r,'amount')))this.fail('The client charge must match its agreed counsel fee, matter and currency.');
    },
    type:'LegalCounsel'
});
