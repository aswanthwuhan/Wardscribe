export function renderDraft(output, draft, transcriptHeading = 'Transcript') {
  if (typeof draft?.transcript !== 'string' || typeof draft.note !== 'string' || !Array.isArray(draft.actions)) {
    throw new Error('Gemini returned an incomplete draft.');
  }
  output.replaceChildren();
  for (const [heading, value] of [
    [transcriptHeading, draft.transcript],
    ['Clinical note', draft.note],
    ['Proposed actions', draft.actions.map(action => [action.title, action.owner, action.due].filter(Boolean).join(' · ')).join('\n') || 'No agreed actions identified.']
  ]) {
    const title = document.createElement('h3');
    title.textContent = heading;
    const text = document.createElement('pre');
    text.textContent = value;
    output.append(title, text);
  }
}
