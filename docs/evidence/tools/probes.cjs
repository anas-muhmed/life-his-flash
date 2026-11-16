const path = require('node:path');
const stagedEvidence = process.env.HIS_AUDIT_OUT || '/tmp/lifehis-mode1-audit';
require('node:fs').mkdirSync(stagedEvidence,{recursive:true});
const { chromium } = require('playwright');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.HIS_CHROME || '/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({ignoreHTTPSErrors:true,timezoneId:'Asia/Kolkata'});
    const error = [];
    page.on('pageerror', e => error.push(e.message));
    await page.goto('http://127.0.0.1:8765/LIFE-HIS-Flash%20(9).html',{waitUntil:'load'});
    const result = await page.evaluate(() => {
      const original=JSON.stringify(DB);
      const tests={};
      const reset=()=>{DB=JSON.parse(original); S.route='dashboard'; S.drawer=null; S.modal=null;};
      const count=(itemId,storeId)=>stockOf(itemId,storeId);
      const day='2026-11-14', doctor='DR01';
      const slot=genSlots(doctor,day).find(s=>slotState(doctor,day,s).status==='Available');
      if(!slot)throw Error('Expected open slot');
      const people=DB.patients.filter(p=>!DB.appointments.some(a=>a.uhid===p.uhid&&a.doctorId===doctor&&a.date===day)).slice(0,2);
      for(const p of people){
        S.op.apptSel={doc:doctor,date:day,time:slot.time}; S.op.apptUhid=p.uhid; S.op.apptVisit='New Visit';
        ACT.apptBookSel();
      }
      tests.staleAppointmentSelectionAllowsTwoAtSameTime=DB.appointments.filter(a=>a.date===day&&a.doctorId===doctor&&a.slot===slot.time&&a.status==='Booked').length===2;
      reset();
      const before=JSON.stringify(DB);
      S.opb.items=[{svcId:'S013',qty:1}];
      ACT.opbHold();
      tests.billHoldDoesNotChangeDb=JSON.stringify(DB)===before;
      reset();
      const firstPatient=DB.patients[0].uhid;
      DB.opBills.unshift({ no:'MODE1-BILL-A',uhid:firstPatient,modes:'Cash',snapshot:{rows:[{svcId:'S013',name:'Mode 1 sample',net:100,cancelled:false}]}});
      DB.labOrders.unshift(...['MODE1-LINKED','MODE1-OTHER'].map(no=>({no,uhid:firstPatient,svcId:'S013',status:'Ordered'})));
      S.opb.rf={sel:'MODE1-BILL-A',mode:'Full bill',lines:{},pay:'Same as payment',reason:'Mode 1 probe',remarks:''};
      ACT.rfProcess();
      tests.refundCancelsBothMatchingQueuedLabOrders=DB.labOrders.slice(0,2).every(l=>l.status==='Cancelled');
      reset();
      const r=DB.prescriptions.find(x=>x.enc==='OP'&&x.status==='Pending'&&x.lines.length>1);
      S.ph.sel=r.no; S.ph.batch={}; S.ph.qty=Object.fromEntries(r.lines.map((l,i)=>[r.no+'_'+i,i===0?1:0]));
      ACT.phDispense({enc:'OP'});
      tests.partialDispenseLeavesPendingFilter= r.status==='Partially dispensed' && !DB.prescriptions.filter(x=>x.enc==='OP'&&x.status==='Pending').some(x=>x.no===r.no);
      reset();
      const issue=DB.stockDocs.find(d=>d.type==='Issue'&&d.status==='In transit'&&d.lines.length);
      const chosen=issue.lines[0], stock0=count(chosen.itemId,issue.to);
      ACT.rcpSave({no:issue.no});
      const stock1=count(chosen.itemId,issue.to);
      ACT.rcpSave({no:issue.no});
      const stock2=count(chosen.itemId,issue.to);
      tests.replayedReceiptAddsStockTwice=stock1>stock0&&stock2-stock1===stock1-stock0;
      reset();
      const ip=DB.inpatients[0];
      S.ip.dis.ipNo=ip.ipNo; ACT.discharge();
      tests.dischargeHandlerRemovesAdmission= !DB.inpatients.some(x=>x.ipNo===ip.ipNo) && DB.beds.find(x=>x.id===ip.bed).status==='Cleaning';
      return tests;
    });
    console.log(JSON.stringify({result,error}));
    fs.writeFileSync(path.join(stagedEvidence,'handler-probes.json'),JSON.stringify({method:'Isolated Chrome context, seeded fixture, direct calls to named ACT functions with staged form state. Not an E2E test.',chrome:browser.version(),result,errors:error},null,2)+'\n');
    if(error.length || !Object.values(result).every(Boolean))process.exitCode=1;
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
