import {preparedSamples} from './prepared-samples.js';
import {renderDraft} from './result-view.js';

const demo = new URLSearchParams(location.search).get('demo');
const status = document.getElementById('status');
if (!['1', '2'].includes(demo)) {
  status.textContent = 'Choose Demo 1 or Demo 2 from the recordings page.';
} else {
  const file = 'demo-'+demo+'.mp4';
  document.getElementById('case-title').textContent = 'Demo '+demo+' · Draft ready';
  document.getElementById('recording-audio').src = './audio/'+file;
  document.getElementById('recording').hidden = false;
  renderDraft(document.getElementById('output'),preparedSamples[file],'Saved encounter summary');
  status.textContent = 'Review the saved note and proposed actions alongside the source recording.';
}
