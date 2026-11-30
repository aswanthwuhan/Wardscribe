export const preparedSamples = {
  'demo-1.mp4': {
    transcript: 'Summary of the saved mock encounter: The patient describes several weeks of fever and cough, with night sweats and weight loss. The team discusses household TB exposure, investigations, and reviewing pending reports.',
    note: 'The fictional round discussed evaluation for possible pulmonary tuberculosis. The investigation results were pending.',
    actions: [
      {title:'Check isolation room availability and review precautions'},
      {title:'Coordinate the requested chest X-ray'},
      {title:'Track sputum tests and blood results'},
      {title:'Review pending reports',due:'3:00 pm in the mock round'}
    ]
  },
  'demo-2.mp4': {
    transcript: 'Summary of the saved mock encounter: The patient reports worsening headache and blurred vision after a road traffic injury. The team discusses urgent imaging, monitored transfer, and reassessment.',
    note: 'The fictional round discussed imaging and specialist review after a head injury. Imaging findings were pending.',
    actions: [
      {title:'Contact radiology about the requested urgent CT'},
      {title:'Coordinate monitored transfer for imaging'},
      {title:'Repeat hemoglobin and compare with the admission result',due:'3:00 pm in the mock round'},
      {title:'Prepare the pending task list for handover'}
    ]
  }
};
