# Trainer Tally coaching preview

Open Programs and find Maya Chen. Record opens with one text field per exercise. Type 215x3 for 215 lb and 3 reps. Separate sets with spaces, then press Enter to advance. Tools opens alternate views, the date picker, coaching features and the recap. The standalone HTML uses sample data in memory. Reloading resets it. A hosted build uses the existing signed-in trainer account, program storage, logs and AI configuration. No new database tables or credentials are required.

## During a session

- Grid shows planned sets with a dashed outline. Tap one to record it. A solid lime set has been recorded. Tap it to edit or remove it. Use Edit for other loads, added sets and unplanned reps.
- Focus uses 5 lb and 1 rep increments. Review sets supports decimal weights. Weight changes carry through the same exercise. Type returns to the shorthand editor. Undo applies to Grid and Focus changes until switching to Lines or refreshing.
- Auto alternates linked exercises. Tap it to use straight sets. Rest starts after each new Grid or Focus set. Tap Rest to change the selected exercise's rest in seconds. Zero turns off automatic starts. The timer is local to this open session.
- Check in records sleep, energy and soreness. RIR + note records the latest effort and a trainer-only cue. A prior note from the same program can appear when that exercise returns. The current program's trainers can see this information. The client projection and recap omit it.
- The time control estimates remaining rounds using the written duration or 45 seconds per set plus rest. Enter minutes remaining for a shorter proposal. Update that number when availability changes. No exercise is deleted.
- Load, rep and volume records compare completed sets against earlier dated history for that lift. Timed sets and missing reps are excluded. Rep records compare like loads. Progression cues use rep targets, completed sets, readiness and RIR. They do not edit the next workout.
- Coach offers a one-off cue or ongoing updates. The standalone demo simulates the AI response. In hosted use, each request can incur a provider charge. The new action sends exercise names, targets, performance, RIR, readiness and remaining time. It omits dedicated client name and trainer note fields. Keep identifying information out of exercise names. Stop live AI or switch to Type to end automatic updates.
- Review & recap creates an editable summary from the recorded sets. Approve by copying it. Nothing is sent automatically.

## Verification

Use npm ci, node --test scripts/coach.test.mjs and npm run build. Run npm run dev:ui and open /programs.html?demo. The existing client, studio and billing routes remain in the project. Before release, verify hosted writes and reloads with a test account, including shared programs, and test a hosted AI request. The private demo cannot verify those integrations.

## Trainer workout shortcuts

- Calendar shows + New workout on each editable date. Tap + on narrow empty days. Type an exercise and press Enter to start. Done editing returns to Record.
- Copy on a workout opens a destination picker. Choose a client, program and date, or keep a copy until you navigate to another day. The clipboard lasts for this page session. Check the workout title and exercise names before sharing. Cross-client copies omit notes and default to blank planned weights. Completed logs stay with the original.
- Draft with AI opens a trainer preview. Review the exercise details, revise if needed, choose a date and select Add. The offline demo uses examples. Hosted drafting uses the existing AI endpoint. Client self-service is unchanged.

In Record, tap Superset between exercises to join adjacent blocks. Tap Unlink at any boundary to split the block there. Link new beside Add exercise applies to future additions until turned off.
