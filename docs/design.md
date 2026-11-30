# WardScribe prototype

Approved direction: mobile website with record-then-process and audio upload, Gemini backend, Kannada/English/Malayalam, fictional key-free demo. Two fictional patients share a name to exercise ambiguity. Drafts remain unlinked until explicit ID confirmation. Review source-linked notes and tasks before sharing. A second session polls shared server state. Extension fills only a confirmed reviewed note into a mock EHR after preview; no signing.

Use Node built-ins for HTTP, persistence and tests; vanilla accessible frontend. Audio sent to Gemini only with processing consent; server never stores audio. Optional retention is local browser memory only and clears on reload. Typed transcripts supported. Demo uses prerecorded audio plus clearly labelled prepared output, not an implied live model response. No real patient data, production authentication or multi-recorder merging in this prototype.
