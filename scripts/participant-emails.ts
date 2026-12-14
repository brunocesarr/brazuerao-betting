import { readFileSync } from 'fs'
import { join } from 'path'
import { z } from 'zod'

/**
 * Real e-mails of the history spreadsheet participants, kept OUT of git
 * (scripts/data/*.local.* is ignored). Format:
 *
 *   { "Nome na planilha": "email@exemplo.com", ... }
 *
 * Override the location with HISTORY_EMAILS_FILE.
 */

export type ParticipantEmails = Record<string, string>

export const PARTICIPANT_EMAILS_FILE =
  process.env.HISTORY_EMAILS_FILE ??
  join(process.cwd(), 'scripts', 'data', 'participant-emails.local.json')

const participantEmailsSchema = z.record(z.string(), z.string())

/** The e-mails, or null when the file does not exist (e.g. in CI). */
export function readParticipantEmails(
  file: string = PARTICIPANT_EMAILS_FILE
): ParticipantEmails | null {
  let raw: string
  try {
    raw = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error(`${file}: JSON inválido`)
  }

  const result = participantEmailsSchema.safeParse(parsed)
  if (!result.success) {
    throw new Error(
      `${file}: formato inesperado, use { "Nome na planilha": "email" }`
    )
  }
  return result.data
}

/** Same as readParticipantEmails, but the file is mandatory. */
export function requireParticipantEmails(
  file: string = PARTICIPANT_EMAILS_FILE
): ParticipantEmails {
  const emails = readParticipantEmails(file)
  if (!emails) {
    throw new Error(
      `Arquivo de e-mails não encontrado: ${file}. Crie-o com ` +
        '{ "Nome na planilha": "email" } (ele é ignorado pelo git).'
    )
  }
  return emails
}
