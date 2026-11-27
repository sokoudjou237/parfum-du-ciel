import React from 'react';
import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from '@react-pdf/renderer';
import type { PdfRenderer, PdfSmokeDocumentInput } from '@/ports';

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 11,
    color: '#18181B',
    backgroundColor: '#FFFFFF',
  },
  header: {
    borderBottomWidth: 1,
    borderBottomColor: '#C5A049',
    paddingBottom: 12,
    marginBottom: 20,
  },
  brand: {
    fontSize: 18,
    fontWeight: 700,
    letterSpacing: 1.2,
    color: '#18181B',
  },
  subtitle: {
    fontSize: 10,
    color: '#52525B',
    marginTop: 4,
  },
  body: {
    gap: 8,
  },
  title: {
    fontSize: 14,
    fontWeight: 700,
    marginBottom: 8,
  },
  meta: {
    fontSize: 11,
    color: '#52525B',
  },
  legal: {
    marginTop: 18,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E4E2DD',
    fontSize: 10,
    color: '#52525B',
  },
});

/**
 * Node.js-only @react-pdf/renderer adapter implementing PdfRenderer port (AD-1 / AD-5).
 */
export function createReactPdfRenderer(): PdfRenderer {
  return {
    async renderSmokeDocument(input: PdfSmokeDocumentInput): Promise<Buffer> {
      const doc = React.createElement(
        Document,
        { title: input.title, author: 'PARFUM DU CIEL' },
        React.createElement(
          Page,
          { size: 'A4', style: styles.page },
          React.createElement(
            View,
            { style: styles.header },
            React.createElement(Text, { style: styles.brand }, 'PARFUM DU CIEL'),
            React.createElement(Text, { style: styles.subtitle }, input.subtitle),
          ),
          React.createElement(
            View,
            { style: styles.body },
            React.createElement(Text, { style: styles.title }, input.title),
            React.createElement(
              Text,
              { style: styles.meta },
              `Référence : ${input.reference}`,
            ),
            React.createElement(
              Text,
              { style: styles.meta },
              `Émise le : ${input.issuedAtLabel}`,
            ),
            React.createElement(Text, { style: styles.legal }, input.vatMention),
          ),
        ),
      );

      const rendered = await renderToBuffer(doc);
      return Buffer.isBuffer(rendered) ? rendered : Buffer.from(rendered);
    },
  };
}
