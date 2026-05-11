# TODO - Neural Console UI (T.A.R.S-D)

## UI Functionalization (Step-by-step)
- [ ] Update `frontend/src/app/page.tsx` to:
  - [ ] Handle `/api/command` responses that return `{ reply: "SCREEN_CAPTURE_REQUIRED", mode }` by triggering client screen capture + calling `/api/screen/analyze`.
  - [ ] Parse and render `TASKS_LIST:` / `TASKS_EMPTY:` outputs as a proper task list UI.
  - [ ] Parse and render `DASHBOARD:` outputs (active tasks, reminders, focus mode) into a dashboard panel.
  - [ ] Extract and display sticker tags `[STICKER:...]` visually (overlay or inline badges).
- [ ] Implement screen analysis UI in Next:
  - [ ] Add mode selector + Analyze Screen button.
  - [ ] Add screen capture to dataURL and call `/api/screen/analyze`.
- [ ] Add notifications polling in Next:
  - [ ] Poll `/api/notifications` every ~3s.
  - [ ] Append notification messages to chat and (optionally) speak them.
- [ ] Add optional dashboard refresh on open.
- [ ] Ensure wakeword toggle and mic button behavior remain consistent.
- [ ] Validate flows in dev server.
  - [ ] Quick action: “Screen analysis”
  - [ ] Quick action: “Notifications summary”
  - [ ] “Show tasks” / “Add task ...”
  - [ ] Sticker extraction from assistant messages

