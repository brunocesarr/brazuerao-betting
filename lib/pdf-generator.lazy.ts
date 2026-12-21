/**
 * Lazy entry point for the PDF exports. jsPDF + autotable are only
 * downloaded when the user actually exports, instead of being bundled into
 * every leaderboard visit (most mobile users never export).
 *
 * `typeof import(...)` is type-only: it does not pull the module in.
 */
type PdfModule = typeof import('./pdf-generator')
type GroupPDFData = Parameters<PdfModule['generateGroupPredictionsPDF']>[0]

let pdfModule: Promise<PdfModule> | null = null

const loadPdfModule = (): Promise<PdfModule> => {
  if (!pdfModule) {
    pdfModule = import('./pdf-generator')
    // A failed chunk load (offline) must not be cached forever.
    pdfModule.catch(() => {
      pdfModule = null
    })
  }
  return pdfModule
}

/** Optional: call on hover/focus of the export button to warm it up. */
export const preloadPdfGenerator = (): void => {
  void loadPdfModule().catch(() => {})
}

export const generateGroupPredictionsPDF = async (
  data: GroupPDFData
): Promise<void> => {
  const { generateGroupPredictionsPDF: generate } = await loadPdfModule()
  generate(data)
}

export const generateSimpleLeaderboardPDF = async (
  data: GroupPDFData
): Promise<void> => {
  const { generateSimpleLeaderboardPDF: generate } = await loadPdfModule()
  generate(data)
}

export const generatePredictionsComparisonPDF = async (
  data: GroupPDFData
): Promise<void> => {
  const { generatePredictionsComparisonPDF: generate } = await loadPdfModule()
  generate(data)
}
