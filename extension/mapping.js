export const fields=['history','examination','medicines','allergies','suspectedADR','assessment','prescriptions','plan'];
export function prepareMapping(encounter,patientId){
 if(encounter?.reviewed!==true)throw new Error('Only a reviewed note can be filled.');
 if(!patientId||encounter.patientId!==patientId)throw new Error('Patient ID mismatch. Open the confirmed patient chart.');
 const mapped={};
 for(const field of fields){if(typeof encounter.note?.[field]!=='string')throw new Error('The note is incomplete.');mapped[field]=encounter.note[field];}
 return mapped;
}
