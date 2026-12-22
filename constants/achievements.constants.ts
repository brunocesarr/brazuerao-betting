/**
 * Medals of the "Conquistas e Hall da Fama" section, in display order.
 * Labels and descriptions are shared by the API docs, the UI and tests.
 */
export const MEDAL_IDS = [
  'champion',
  'nostradamus',
  'kamikaze',
  'bonus',
  'sniper',
  'gravedigger',
  'lantern',
] as const

export type MedalId = (typeof MEDAL_IDS)[number]

export interface MedalInfo {
  label: string
  description: string
  /** Where the name comes from, when it is not obvious. */
  about?: string
}

export const MEDALS: Record<MedalId, MedalInfo> = {
  champion: {
    label: 'Campeão',
    description: 'Terminou o bolão em 1º lugar.',
  },
  nostradamus: {
    label: 'Nostradamus',
    description: 'Acertou o campeão brasileiro.',
    about:
      'O nome vem de Nostradamus, médico e astrólogo francês do século XVI, famoso pelas profecias que escreveu. Aqui, é quem previu o campeão antes de a bola rolar.',
  },
  kamikaze: {
    label: 'Kamikaze certeiro',
    description: 'Acertou a posição exata do time do kamikaze.',
  },
  bonus: {
    label: 'Coração certeiro',
    description: 'Acertou a posição final do time do coração (bônus).',
  },
  sniper: {
    label: 'Mira laser',
    description: 'Teve mais posições exatas que todo mundo no grupo.',
  },
  gravedigger: {
    label: 'Coveiro',
    description: 'Acertou os 4 rebaixados.',
  },
  lantern: {
    label: 'Lanterna',
    description: 'Terminou o bolão em último lugar (e pagou a prenda).',
  },
}
