import { PASTOR_NAME, PASTOR_TITLE } from '@/lib/config/church';
import type { AbsenceStage } from '@/lib/domain/absence';
import { compose } from './layout';
import type { EmailMessage } from './send';

const SIGNATURE = { name: PASTOR_NAME, title: PASTOR_TITLE };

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
 */
const ABSENCE_COPY: Record<AbsenceStage, AbsenceCopy> = {
  1: {
    subject: 'We missed you today',
    body: [
      'We missed you at Sunday Bible School today.',
      'There is no need to explain yourself — one Sunday away is nothing at all. I only wanted you to know that your absence was noticed, which is another way of saying that your presence is known.',
      'I look forward to seeing you next Sunday.',
      'Grace and peace,',
    ],
  },
  2: {
    subject: 'Thinking of you',
    body: [
      'Two Sundays have passed now without you, and you have been on my mind.',
      'I am not writing to press you for a reason. Life has its seasons, and there are weeks when simply getting through them is enough. But if something is weighing on you, I would rather know than guess.',
      'Your class is not the same without you, and neither are our Sundays.',
      'Grace and peace,',
    ],
  },
  3: {
    subject: 'Is all well with you?',
    body: [
      'It has been three Sundays since we last saw you, and I find I am no longer only noticing — I am concerned.',
      'If you are unwell, if there is trouble at home, or if something has happened here that made it hard to return, I would like to know. Whatever it is, it is not too small to bring to me, and it is not too large either.',
      'Please reply to this message, or call the church, or simply come. Any of the three would set my mind at rest.',
      'You are being prayed for.',
    ],
  },
  4: {
    subject: 'You are missed',
    body: [
      'A month of Sundays has passed without you.',
      'I have written before, so let me now say plainly: you are not forgotten here, and you have not been written off. Whatever has kept you away — whether circumstance, or difficulty, or something you would rather not say — the door of this church has not closed behind you.',
      'If it would be easier for someone to come to you than for you to come to us, tell me and it will be arranged.',
      'Until then you remain in my prayers, and there remains a seat with your name on it.',
    ],
  },
  5: {
    subject: 'The door is still open',
    body: [
      'It has been some time now, and I do not write every week — I would not want these letters to become a burden.',
      'But I did not want a month to pass without you hearing from us. You are still remembered here, still prayed for, and still welcome. Whenever you are ready, whether that is next Sunday or a year from now, you will find us where you left us.',
      'May God keep you until then.',
    ],
  },
};

/** A letter from the Resident Pastor after a run of missed Sundays. */
export function absenceLetter(input: AbsenceLetterInput & { stage: AbsenceStage }): EmailMessage {
  const copy = ABSENCE_COPY[input.stage];

  return compose({
    to: input.to,
    subject: copy.subject,
    paragraphs: [`Dear ${input.firstName},`, ...copy.body],
    signature: SIGNATURE,
  });
}
