export interface PdfSmokeDocumentInput {
  title: string;
  subtitle: string;
  reference: string;
  issuedAtLabel: string;
  vatMention: string;
}

/**
 * Server-side PDF rendering port (@react-pdf/renderer in Node.js runtime).
 */
export interface PdfRenderer {
  renderSmokeDocument(input: PdfSmokeDocumentInput): Promise<Buffer>;
}
