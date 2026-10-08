# Brief: rewrite every email the Sunday Bible School Portal sends

## What you're doing and why

You're rewriting the copy of every email this app sends, and writing a few new ones that don't exist yet. You're changing words, not redesigning how the emails look.

The app is the Sunday Bible School (SBS) Portal for The Gospel Faith Mission International (GOFAMINT), Pace Setters Assembly, Akure, a Pentecostal church in Ondo State, Nigeria. SBS is the church's Sunday teaching ministry. It has classes for Adults, Youths, Teenagers and Children, taught by a volunteer workforce who also attend a preparatory class every Thursday. Read `SBS_Product_Description.md` before you start.

The current emails get the facts right and they're careful. But they read like a polite system, or like a British novel. Some lines are clever where they should be warm ("your absence was noticed, which is another way of saying that your presence is known"). Others are bare notifications ("Your request … has been approved"). Nobody reading them would feel that someone in their church sat down and thought about them.

That's the bar. Every email should read as if someone who knows and loves this congregation wrote it by hand to this one person. A student who has been away for three Sundays should finish the letter feeling missed, not watched. A worker whose online pass was declined should feel respected, not processed. A first-time visitor should feel welcomed, not entered into a database.

## Who reads these

- **Students** of every age: Adults, Youths, Teenagers and Children. For Children, the email address on file is almost certainly a parent's or guardian's. So a letter beginning "Dear Tolu" may be opened by Tolu's mother, and every student letter has to read well either way. If you decide the Children category needs its own version addressed to the parent, write it, add the parameter it needs (see Constraints), and say so in your report.
- **Workforce**: volunteer teachers and helpers. They're serving members, not staff. Write to them as fellow labourers in the same work, not as employees being managed. Their attendance feeds a year-end review. Never use that review as a threat or a lever.
- **Visitors**: first-time guests, recorded by a teacher on a form. Many won't have given an email address. Those who did may not be church members at all. They may belong to another church, or be new to Akure.

Most people will read these on a phone, often on a slow connection and in between other things. Keep them short.

## The voice

Write the way a good Nigerian pastor talks to a member at the church door after service: warm, direct, unhurried and personal. He is sure of God's love and not embarrassed to say so.

**Do:**

- Write plain Nigerian English with British spelling (programme, organise, colour). Use short sentences and ordinary words.
- Sound like one person talking to one person. Pastoral letters are written by the pastor, so they say "I". Use "we" for the church family.
- Name the specific thing: "two Sundays", "Thursday's prep class", "your class". Specific words feel warm and generic ones feel cold.
- Let faith come through naturally in the pastoral letters. Familiar church phrases like "God bless you", "you are in our prayers" and "the Lord keep you" are welcome when they're meant. Vary them, and don't end every letter the same way.
- Use at most one Bible verse per email, and only where it truly fits. Quote it exactly from the KJV and give the reference. Check the wording, because a misquoted verse is worse than none. Most emails need no verse at all.
- Make the next step clear and easy, and say it once.
- In functional emails (sign-in, password reset, prep links, pass decisions), start with what the person needs. Keep them brief and kind, and leave out the sermon. The warmth comes from tone and a human closing line, not from extra paragraphs.

**Don't:**

- Guilt, pressure or surveillance. No "our records show", "you have been marked absent", "failure to attend" or "this is your third absence". We notice a missed Sunday because the person matters, not because we checked a register.
- System or corporate language, such as "your request has been processed", "please be advised", "kindly note", "we hope this email finds you well", "do not hesitate to contact us" or "rest assured".
- Literary cleverness, paradoxes, or lines that want to be admired. If a reader has to stop and work out a sentence, rewrite it.
- Common AI tells: "journey"; "season" in every other letter; "delve"; "navigate"; lists of three stacked for rhythm; "not just X, but Y"; heavy em dashes (one per email at most); ending each letter with a summarising moral.
- Americanisms, slang, emojis, gushing exclamation marks or ALL CAPS.
- Yoruba or Pidgin phrases, unless the user supplies them. The congregation is mixed, and a phrase that's slightly off reads worse than none.
- Promises the church hasn't made. Don't offer home visits, phone calls, a phone number or "the pastor will call you" unless the user confirms them. The current stage 4 letter offers to send someone to the reader's home. Keep that only if the user confirms it's real, and raise it in your report.

**Forms of address.** In Nigerian church culture, adults are often addressed as "Brother" or "Sister", and calling an elder by their bare first name can feel off. Students have a gender field, and so do visitors (it may be empty for visitors). Decide for each audience whether "Dear Brother Adebayo" or "Dear Sister Grace" fits, with a fallback when gender is missing. Never use these forms for Children or Teenagers. If you're unsure, keep "Dear {first name}" and raise the question in your report.

**Calibration.** These examples show the shift in tone. Don't copy them.

> Now: "I only wanted you to know that your absence was noticed, which is another way of saying that your presence is known."
>
> Closer: "We have missed you these past two Sundays. Your seat was empty, and I noticed. In a family, that is how it should be."

> Now: "Your request to attend the preparatory class online on 3 September 2026 has been approved."
>
> Closer: "Good news: you can join prep online this Thursday, 3 September."

## The emails

### Already in the app: rewrite these

All the copy lives in two files. Change the words there. The look is handled by `src/lib/email/layout.ts`.

**Pastoral emails** are in `src/lib/email/pastoral.ts`. They're signed by the Resident Pastor, Pastor D.B. Ilori.

1. **Student absence letters, stages 1–5** (`ABSENCE_COPY`, `absenceLetter`). `src/app/api/cron/absence-letters/route.ts` sends these on Tuesday evenings after a run of missed Sundays in a row. `src/lib/domain/absence.ts` decides which stage each student gets.
   - Stage 1 is never emailed today. The first missed Sunday is meant to get an SMS instead, which hasn't been built. That makes **stage 2 the first letter a student ever gets from the pastor**, so it must not read like a follow-up to an earlier letter. Still rewrite stage 1, because it appears in the preview and may be switched on later.
   - Stages 2, 3 and 4 arrive in back-to-back weeks. Each should feel like the next word from the same person, not a harsher template. The care can grow; the pressure never should.
   - Stage 5 repeats roughly once a month for as long as the person stays away, possibly for many months. It has to read well the second, fifth or tenth time. So don't count weeks ("it has been eight weeks") or say "I am writing again".
   - The only variable available is the student's first name.
   - These letters invite the reader to reply. A reply only reaches someone if `EMAIL_REPLY_TO` is set to an inbox a person actually reads, and that setting is optional in `.env.example`. Only invite replies if that's honest, and flag it in your report.

**Functional emails** are in `src/lib/email/transactional.ts`. They currently have no signature block, so the warmth has to come from the wording and a human closing line.

2. **`accountReadyEmail`** is sent when a Super Admin adds someone to the workforce (`src/app/api/invitations/send/route.ts`). It's a new worker's first contact from the app. Make it a welcome into the work first and sign-in instructions second.
   These facts must stay in:
   - They sign in with their phone number, which the email shows.
   - Their password is their surname, spelled as it appears on the roster.
   - Once signed in, they should change it from "Your account".
   - If it doesn't work, the SBS administrator can tell them which surname their record uses.

   **Never print the surname or the password in the email.** That's a deliberate security decision, explained in the comment above the function.
3. **`prepLinkEmail`** is sent at 08:00 on Wednesday with the link for Thursday's prep class (`src/app/api/cron/prep-links/route.ts`). It goes to three groups:
   - always-remote workers
   - workers who used one of their five free Thursdays that week
   - *everyone*, when the whole prep class has moved online (a "combined" session)

   **The copy has a bug.** In a combined session, workers who aren't always-remote are told "You used a free Thursday for this week". That's false, because combined sessions don't touch anyone's balance. To fix it, replace the `isAlwaysRemote` boolean with a reason covering all three groups. Pass the session mode in from the cron, and write a line for each reason. Keep two facts: the join button in the app works just as well as the email link, and the room opens shortly before the class starts.
4. **`passApprovedEmail`**: a worker's request to attend Thursday prep online was approved. They join from the app on the day. They must also stay at least 20 minutes for their attendance to count. That rule is the one thing they really need to remember, so make sure it lands without sounding like a warning.
5. **`passDeclinedEmail`**: the request was declined, sometimes with a reason from the administrator. They're expected in person. If they can't come, they should speak to the SBS administrator before Thursday. This is the hardest functional email to get right. It's a "no", so it needs real kindness and no hint of suspicion, while staying clear about what's expected.
6. **`passwordResetEmail`**: no name is available. The link expires in one hour. If they didn't ask for it, they can ignore it. They sign in with their phone number, not their email. Keep it short.

The pass decision emails are sent from `src/app/api/pass-requests/notify/route.ts`.

### Not in the app yet: write these

Write each one as a new exported function in the same pattern, using `compose`. Pastoral emails go in `pastoral.ts` and functional ones in `transactional.ts`. Don't build the triggers, cron jobs or database changes that would send them. Instead, your report should say what each one needs in order to be sent: when, to whom, and with what data. Use only data that really exists. Check `Visitor`, `PrepAttendance`, `SundayAttendance` and the profile types in `src/lib/data/types.ts`.

7. **Visitor welcome**, from the pastor, sent after a visitor's first Sunday. Available data: full name, the class they sat in (via `classId`), who invited them (may be empty) and the date of the visit.
   - Thank them for coming.
   - Tell them plainly they're welcome back. Don't state a meeting time unless the data has one.
   - Don't push them to join or commit.
   - Don't assume they don't go to church. They may attend another one.
   - If `invitedBy` is filled in, a light mention can be lovely. Don't overdo it.
8. **Visitor follow-up**, for a visitor who hasn't come back two or three weeks after their first visit. Send one letter only, never a series. Keep it gentle, short, and easy to ignore without guilt.
9. **Visitor joins a class**, sent when a visitor becomes an enrolled student (`convertedStudentId` is set). It should be a real welcome into their class.
10. **Workforce: missed Thursday prep.** Write for two moments: (a) the first missed Thursday without a pass, and (b) several weeks missed in a row. Once a worker has used all five free Thursdays, missing an online Thursday is recorded as an absence automatically. So an absence may not mean a lack of commitment. Assume nothing, and check on them as a person first.
11. **Workforce: missed Sunday**, for a worker absent on a Sunday they would normally serve. Use the same two moments. When a teacher is away, a class goes without its teacher. It's fine to say their class missed them, but never make them feel they let people down.
12. **Workforce: last free Thursday used**, sent when a worker uses the fifth and final online pass of the school year. Tell them kindly and clearly that any further Thursdays need to be in person or arranged with the administrator, so it never comes as a surprise.

Emails 10 and 11 are pastoral, so sign them from the Resident Pastor.

## Constraints

- Change the copy, not the look. Leave `layout.ts` alone: no new styling, colours, fonts or HTML structure.
- Each paragraph is a plain string. The only markup allowed is `<strong>`, for the one fact a reader must not miss, such as a date or a phone number. Use it sparingly. Tags are stripped from the plain-text version, so every email must read just as well with no formatting.
- Don't insert new free-text values (names, reasons, "invited by") into the HTML without escaping them. Add a small escape helper if you need one.
- The inbox preview is the first paragraph after "Dear …" (see `compose` in `layout.ts`). Phones show roughly the first 90 characters next to the subject. Make that opening line carry the heart of the email on its own.
- Subject lines should be short (under about 50 characters), personal and specific, in sentence case, with no punctuation tricks. Write them the way a person would.
- Aim for roughly 70–150 words in the body of a pastoral letter and 40–90 in a functional email. Shorter is usually better.
- Sign with `PASTOR_NAME` and `PASTOR_TITLE` from `src/lib/config/church.ts`. Don't invent any other names, titles, phone numbers or addresses. If you think workforce emails should be signed by a named SBS leader, say so in your report rather than making one up.
- Workers are currently addressed by full name ("Dear Grace Adeyemi"), which reads like a form letter. Use their first name instead, derived the same way the absence cron does it.
- If a template needs a new parameter (the prep-link reason, gender, class name, category), add it. Then update every caller, `src/app/dev/email-preview/route.ts`, and any tests that touch it.
- Add a sample to `SAMPLES` in `src/app/dev/email-preview/route.ts` for every new template and every variant: each prep-link reason, a declined pass with and without a reason, and each workforce moment. Everything should then be reviewable at `/dev/email-preview`. Use realistic Nigerian names in the samples.
- Keep the existing code comments that explain decisions, such as why the surname isn't printed. Update any comment your change makes untrue.

## How to work

1. Read `SBS_Product_Description.md`, `docs/DECISIONS.md`, the two copy files, `layout.ts` and every caller listed above. Know the facts before you touch the words.
2. Write all the copy.
3. Read each email in full at `/dev/email-preview`, in both its HTML and text versions, and ask these questions:
   - Would the pastor be comfortable saying this, word for word, to this person's face?
   - If the reader is hurting, ashamed, unwell or a little offended, does this letter make it easier or harder for them to come back?
   - Does it still read right if a parent opens it for a child?
   - Is every fact listed above still true and still present? That covers the 20 minutes, the one-hour expiry, the phone number, the surname not being printed, the five free Thursdays and speaking to the administrator before Thursday.
   - Read stages 2, 3, 4 and 5 one after another, as one person would receive them. Do they sound like the same caring person, without repeating themselves?
   - Does any phrase sound like a template, a system or an AI? Cut it.
4. Revise until every email passes.

## What to hand back

- The files you changed.
- A table of every email, with its audience, subject line and opening line.
- For each new email (7–12), what would need to be built for it to be sent.
- Anything the church needs to confirm. At minimum:
  - whether `EMAIL_REPLY_TO` points to an inbox someone reads
  - whether the home-visit offer is real
  - whether to use "Brother" and "Sister"
  - who should sign the workforce emails
