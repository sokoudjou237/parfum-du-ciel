import { describe, expect, it } from 'vitest';
import { createReactPdfRenderer } from '@/infra/pdf/react-pdf-renderer';

describe('@react-pdf/renderer Node.js smoke test', () => {
  it('renders a valid PDF buffer using @react-pdf/renderer', async () => {
    const renderer = createReactPdfRenderer();
    const pdfBuffer = await renderer.renderSmokeDocument({
      title: 'Facture test PARFUM DU CIEL',
      subtitle: 'Ministère des Femmes',
      reference: 'PDC-2026-000001',
      issuedAtLabel: '27 novembre 2026',
      vatMention: 'TVA non applicable, art. 293 B du CGI',
    });

    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.byteLength).toBeGreaterThan(500);
    expect(pdfBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
