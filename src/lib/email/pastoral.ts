import { PASTOR_NAME, PASTOR_TITLE } from '@/lib/config/church';
import type { AbsenceStage, WorkforceAbsenceMoment } from '@/lib/domain/absence';
import { compose } from './layout';
import type { EmailMessage } from './send';
import { escapeHtml } from './text';

const SIGNATURE = { name: PASTOR_NAME, title: PASTOR_TITLE };

/**
 * Who a letter is to. `firstName` is whatever they should be greeted by: for a worker, derive it
 * with `greetingName`, which falls back to the full name rather than guess at a surname.
 */
export interface AbsenceLetterInput {
  to: string;
  firstName: string;
}

/**
 * Re-exported so a caller composing a letter needs only this module. The stage itself is decided by
 * the domain, from a run of missed Sundays.
 */
export type { AbsenceStage };

interface AbsenceCopy {
  subject: string;
  body: readonly string[];
}

/**
 * Only the words change between stages; the letterform does not. Each entry is the whole of what
 * distinguishes one letter from another.
 *
 * Stage 1 is not sent today — a first missed Sunday is meant for an SMS — so stage 2 is the first
 * letter anyone receives and must not read as a follow-up. Stage 5 repeats monthly for as long as
 * someone stays away, so it never counts weeks or says it is writing again.
 *
 * No letter invites a reply. A reply reaches nobody unless EMAIL_REPLY_TO is set to an inbox a
 * person reads, and a letter asking someone to open up must not land their answer nowhere.
 */
const ABSENCE_COPY: Record<AbsenceStage, AbsenceCopy> = {
  1: {
    subject: 'We missed you on Sunday',
    body: [
      'We missed you on Sunday, and I hope you are doing well.',
      'Sometimes life gets busy, plans change, or something simply keeps us away. Whatever the reason, I want you to know that your place in our Sunday Bible School family matters.',
      'When you are able to join us again, we will be glad to have you back.',
      'God bless you, and please know that you are in our prayers.',
    ],
  },
  2: {
    subject: 'We have missed you',
    body: [
      'We have missed you these past two Sundays, and I wanted to check in.',
      'I hope you are well. There may be a perfectly good reason you have not been able to join us, and I do not want this letter to feel like pressure. I simply want you to know that your absence has been felt because you are part of this family.',
      'Whenever you are able to return, your class will be glad to see you.',
      'God bless you, and may the Lord keep you.',
    ],
  },
  3: {
    subject: 'Checking in on you',
    body: [
      'I have been thinking about you and wanted to check in.',
      'We have missed seeing you in Sunday Bible School over the past few Sundays. I hope you are doing well, and I hope the things keeping you away are getting easier.',
      'There is no need to feel embarrassed about being away. Your place with us has not changed.',
      'When you are ready and able to return, we will be happy to welcome you back.',
      'You are in our prayers. God bless you.',
    ],
  },
  4: {
    subject: 'Your place is still here',
    body: [
      'Your place in our Sunday Bible School family is still here.',
      'We have missed you, and I wanted you to hear that from me. Whatever has made it difficult to join us, I hope you know that you are not forgotten.',
      'Church should be a place where we can return, even after being away for a while. You do not need to have everything figured out before you come back.',
      'Whenever you are able, we would be glad to see you again.',
      'May the Lord strengthen and keep you.',
    ],
  },
  5: {
    subject: 'We are still thinking of you',
    body: [
      'I just wanted you to know that you are still in our thoughts and prayers.',
      'Even when someone has been away for a while, they do not stop being part of the family. We hope you are well, and we hope life is treating you kindly.',
      'Whenever the time is right for you to return, there will be a place for you with us.',
      'May God give you strength for whatever you are facing and fill your days with His peace.',
    ],
  },
};

/** A letter from the Resident Pastor after a run of missed Sundays. */
export function absenceLetter(input: AbsenceLetterInput & { stage: AbsenceStage }): EmailMessage {
  return pastoralLetter(input, ABSENCE_COPY[input.stage]);
}

/** Thursday preparatory class or Sunday teaching: the two days a worker is expected. */
export type WorkforceDay = 'thursday' | 'sunday';

/**
 * Two letters per day rather than a ladder. When each is due is decided by the domain, from a run
 * of missed days, as the stage is for students.
 */
export type { WorkforceAbsenceMoment };

/*
 * A missed Thursday may not be a choice. Once a worker's free Thursdays are spent, a Thursday they
 * could not travel for is recorded as an absence automatically — so these letters ask after the
 * person and assume nothing.
 */
const WORKFORCE_ABSENCE_COPY: Record<
  WorkforceDay,
  Record<WorkforceAbsenceMoment, AbsenceCopy>
> = {
  thursday: {
    first: {
      subject: 'We missed you at Thursday prep',
      body: [
        'We missed you at Thursday’s preparatory class and wanted to check that you are doing well.',
        'I know that things can come up unexpectedly, so I do not want to assume why you were away.',
        'Please take care of yourself, and if there is anything about the Thursday class or your service that you need to discuss, you can speak with the SBS administrator.',
        'Thank you for serving with us.',
        'God bless you.',
      ],
    },
    repeated: {
      subject: 'Checking in on you',
      body: [
        'We have missed you at Thursday prep, and I wanted to check in.',
        'I do not want to assume why you have been away. Work, family, health and many other things can affect our plans.',
        'More than anything, I hope you are doing well.',
        'If there is something affecting your ability to attend or serve, please speak with the SBS administrator when you can. We would rather understand what is happening than make assumptions.',
        'Thank you for the work you have already put into serving the Sunday Bible School.',
      ],
    },
  },
  sunday: {
    first: {
      subject: 'We missed you on Sunday',
      body: [
        'Your class missed you on Sunday, and I wanted to check that you are okay.',
        'I know that sometimes things happen without warning, so I do not want to assume why you could not be there.',
        'I hope you are well. If there is anything you need to let the SBS administrator know about your service, please do so when you can.',
        'Thank you for serving with us. Your willingness to give your time to the work of God is appreciated.',
        'God bless you.',
      ],
    },
    repeated: {
      subject: 'Checking in after Sunday',
      body: [
        'We have missed you in your class, and I wanted to check in.',
        'I do not want to assume what has kept you away. Life can change quickly, and sometimes we cannot be where we planned to be.',
        'I hope you are doing well.',
        'When you can, please let the SBS administrator know if there is anything they should be aware of regarding your service.',
        'Thank you for everything you have already given to the Sunday Bible School.',
      ],
    },
  },
};

/**
 * A letter from the Resident Pastor to a worker missed at prep or on a Sunday. Sent by
 * `workforce-letters`.
 */
export function workforceAbsenceLetter(
  input: AbsenceLetterInput & { day: WorkforceDay; moment: WorkforceAbsenceMoment },
): EmailMessage {
  return pastoralLetter(input, WORKFORCE_ABSENCE_COPY[input.day][input.moment]);
}

/**
 * Thanks a first-time visitor on the evening of their first Sunday. Sent by `visitor-letters`.
 *
 * Asks nothing of them and assumes nothing about them: a visitor may well belong to another church.
 * The line about who invited them appears only when the teacher recorded someone.
 */
export function visitorWelcomeLetter(
  input: AbsenceLetterInput & { className: string; visitDate: string; invitedBy?: string | null },
): EmailMessage {
  const invitedBy = input.invitedBy?.trim() ?? '';

  return pastoralLetter(input, {
    subject: 'It was good to have you with us',
    body: [
      `Thank you for worshipping with us on ${escapeHtml(input.visitDate)}. It was good to have you with us at Sunday Bible School.`,
      `You joined the ${escapeHtml(input.className)} class, and we hope you were able to receive something meaningful from your time with us.`,
      'You are always welcome to join us again. There is no pressure to do anything more than that.',
      ...(invitedBy === ''
        ? []
        : [`It was also lovely that ${escapeHtml(invitedBy)} invited you to join us.`]),
      'May God bless you, and thank you again for coming.',
    ],
  });
}

/**
 * For a visitor who has not been back two or three weeks after their first visit. Sent by
 * `visitor-letters`, once only — a visitor who does not return after this hears nothing more.
 */
export function visitorFollowUpLetter(input: AbsenceLetterInput): EmailMessage {
  return pastoralLetter(input, {
    subject: 'We remember your visit',
    body: [
      'We remember your visit to Sunday Bible School a few weeks ago, and I simply wanted to say that you are welcome to come again.',
      'I hope you have been well.',
      'There is no pressure attached to this message. We were glad to have you with us then, and we would be glad to see you again whenever you choose to visit.',
      'God bless you and keep you.',
    ],
  });
}

/** Welcomes a visitor who has been enrolled into a class. Sent through `sendClassWelcome`. */
export function classWelcomeLetter(
  input: AbsenceLetterInput & { className: string },
): EmailMessage {
  return pastoralLetter(input, {
    subject: 'Welcome to your SBS class',
    body: [
      'We are glad to welcome you into the Sunday Bible School family.',
      `You have now been enrolled in the ${escapeHtml(input.className)} class, and we look forward to having you learn and grow with us.`,
      'Thank you for taking this step. We pray that your time in the class will be meaningful and that God will continue to guide you.',
      'You are welcome here.',
      'God bless you.',
    ],
  });
}

function pastoralLetter(input: AbsenceLetterInput, copy: AbsenceCopy): EmailMessage {
  return compose({
    to: input.to,
    subject: copy.subject,
    paragraphs: [`Dear ${escapeHtml(input.firstName)},`, ...copy.body],
    signature: SIGNATURE,
  });
}
