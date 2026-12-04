import { CHURCH_NAME, CHURCH_SHORT_NAME, SCHOOL_NAME } from '@/lib/config/church';
import { brandLogoUrl } from './config';
import type { EmailMessage } from './send';
import { unescapeHtml } from './text';

/**
 * Email has no cascade and no webfonts worth relying on, so every rule is inline and every family
 * is one already present on the reader's machine. Tables rather than divs for structure: Outlook
 * ignores max-width on a div and the letter would run the full width of the window.
 */

const NAVY = '#240C6C';
const RED = '#CC2418';
const INK = '#1a1a1a';
const MUTED = '#767676';
const RULE = '#e2e2e2';
const PAPER = '#ffffff';
const SURROUND = '#f4f4f2';

/** A serif body is what separates a letter from a notification. */
const SERIF = "Georgia, 'Times New Roman', Times, serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

export interface LetterAction {
  label: string;
  href: string;
}

export interface LetterOptions {
  /** Sits above the body in small caps. Omitted for pastoral letters, which open straight in. */
  eyebrow?: string;
  /** Paragraphs of the letter. Plain strings; markup is escaped by the caller if ever needed. */
  paragraphs: readonly string[];
  action?: LetterAction;
  /** Signature block. Pastoral letters set this; transactional mail does not. */
  signature?: { name: string; title: string };
  /** Quiet note beneath the signature, for facts that must appear but must not lead. */
  postscript?: string;
  /** Preview text shown beside the subject in most inboxes. */
  preheader: string;
  logoUrl?: string;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 18px;font-family:${SERIF};font-size:16px;line-height:1.65;color:${INK}">${text}</p>`;
}

function button(action: LetterAction): string {
  // A bordered table cell, not a styled anchor: Outlook drops padding on inline-block anchors.
  return `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0">
        <tr>
          <td style="background:${NAVY};border-radius:4px">
            <a href="${action.href}" style="display:inline-block;padding:13px 28px;font-family:${SANS};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${action.label}</a>
          </td>
        </tr>
      </table>`;
}

function signatureBlock(name: string, title: string): string {
  return `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:30px 0 0">
        <tr><td style="border-top:1px solid ${RULE};padding-top:18px">
          <p style="margin:0;font-family:${SERIF};font-size:16px;color:${INK}">${name}</p>
          <p style="margin:2px 0 0;font-family:${SANS};font-size:13px;color:${MUTED}">${title}</p>
        </td></tr>
      </table>`;
}

export function letter(options: LetterOptions): string {
  const {
    eyebrow,
    paragraphs,
    action,
    signature,
    postscript,
    preheader,
    logoUrl,
  } = options;

  // Resolved here rather than passed by each template: the masthead is design, not content.
  const resolvedLogo = logoUrl ?? brandLogoUrl();
  const masthead =
    resolvedLogo === null
      ? ''
      : `<img src="${resolvedLogo}" width="44" height="44" alt="" style="display:block;margin:0 0 20px;border:0" />`;

  const eyebrowMarkup =
    eyebrow === undefined
      ? ''
      : `<p style="margin:0 0 14px;font-family:${SANS};font-size:11px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:${MUTED}">${eyebrow}</p>`;

  const postscriptMarkup =
    postscript === undefined
      ? ''
      : `<p style="margin:26px 0 0;font-family:${SANS};font-size:13px;line-height:1.6;color:${MUTED}">${postscript}</p>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light only" />
<title>${SCHOOL_NAME}</title>
</head>
<body style="margin:0;padding:0;background:${SURROUND};-webkit-text-size-adjust:100%">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div>

  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${SURROUND}">
    <tr>
      <td align="center" style="padding:40px 16px">

        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="560" style="width:560px;max-width:100%;background:${PAPER};border:1px solid ${RULE}">
          <tr><td style="height:3px;background:${RED};font-size:0;line-height:0">&nbsp;</td></tr>
          <tr>
            <td style="padding:44px 48px 40px">
              ${masthead}
              ${eyebrowMarkup}
              ${paragraphs.map(paragraph).join('\n              ')}
              ${action === undefined ? '' : button(action)}
              ${signature === undefined ? '' : signatureBlock(signature.name, signature.title)}
              ${postscriptMarkup}
            </td>
          </tr>
        </table>

        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="560" style="width:560px;max-width:100%">
          <tr>
            <td style="padding:20px 48px 0;text-align:center">
              <p style="margin:0;font-family:${SANS};font-size:12px;line-height:1.6;color:${MUTED}">
                ${SCHOOL_NAME}<br />${CHURCH_NAME}
              </p>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}

export interface ComposeOptions extends Omit<LetterOptions, 'preheader'> {
  to: string;
  subject: string;
  /** Defaults to the opening line of the body, which is what an inbox would scrape anyway. */
  preheader?: string;
}

/**
 * Builds both halves of a message from one description of its content. Templates below define what
 * a letter says; none of them decide how it looks.
 */
export function compose(options: ComposeOptions): EmailMessage {
  const { to, subject, preheader, ...rest } = options;

  // The salutation makes a poor inbox preview, so fall back to the first line that carries meaning.
  const fallback = stripTags(
    rest.paragraphs.find((line) => !/^dear\b/i.test(line)) ?? rest.paragraphs[0] ?? '',
  );

  return {
    to,
    subject,
    html: letter({ ...rest, preheader: preheader ?? fallback }),
    text: letterText(rest),
  };
}

function stripTags(value: string): string {
  return value.replace(/<[^>]+>/g, '');
}

/** The plain-text half. Every message sends both; some readers only ever see this one. */
export function letterText(options: {
  paragraphs: readonly string[];
  action?: LetterAction;
  signature?: { name: string; title: string };
  postscript?: string;
}): string {
  // Body copy may carry light emphasis for the HTML half; tags must never reach a plain reader, and
  // neither must the escaping that kept a typed name or reason from being read as markup.
  // A link keeps its address, written after its label: stripping the tag alone would leave a plain
  // reader the words "Google Calendar" and nowhere to go.
  const plain = (value: string): string =>
    unescapeHtml(stripTags(value.replace(/<a\s[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g, '$2 ($1)')));
  const lines: string[] = options.paragraphs.map(plain);

  if (options.action !== undefined) {
    lines.push('', options.action.label + ':', options.action.href);
  }
  if (options.signature !== undefined) {
    lines.push('', options.signature.name, options.signature.title);
  }
  if (options.postscript !== undefined) {
    lines.push('', plain(options.postscript));
  }

  lines.push('', '--', `${SCHOOL_NAME}`, CHURCH_SHORT_NAME);

  return lines.join('\n');
}
