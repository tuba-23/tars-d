# T.A.R.S-D — Agentic Voice + Wakeword Fix (Progress)

## Step 0 — Discovery (done)
- Reviewed current `app.py`, `templates/index.html`, `static/script.js`.
- Found wakeword backend exists but is disabled by default.
- Found missing command handlers for: "open project diary", "open tars".
- Found voice UX is inconsistent; wakeword button/UI is optional.

## Step 1 — Wakeword: enable automatically (pending)
- Auto-set `wakeword_enabled = True` at startup.
- Ensure wakeword status reflects enabled/listening.

## Step 2 — File opening commands (pending)
- Add deterministic handlers in `executeCommand()`:
  - open project diary file / project diary
  - open tars word document
- Resolve paths by searching within repo/workspace or a configurable directory.
- Use `os.startfile()` to open .doc/.docx/.pdf.

## Step 3 — Agentic action parsing (pending)
- Add a lightweight JSON-based action router for complex requests.
- For unknown commands: call Groq with a constrained tool/action schema.
- Execute actions via existing deterministic tools (open, reminders, tasks, etc.).

## Step 4 — Conversational improvements (pending)
- When Groq is used: craft human-like conversational responses.
- Keep sticker tags as optional decorations.

## Step 5 — Testing (pending)
- Start Flask.
- Test wakeword trigger end-to-end.
- Test voice commands:
  - "open project diary"
  - "open tars"
  - "plan my day"
  - "add task …" 

