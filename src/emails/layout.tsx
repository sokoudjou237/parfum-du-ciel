import { Body, Container, Head, Hr, Html, Preview, Section, Text } from 'react-email';
import type { CSSProperties, ReactNode } from 'react';

/** Brand tokens (DESIGN.md palette): white, gold foil #C5A049, blush; text colors keep AA contrast. */
export const EMAIL_COLORS = {
  surface: '#ffffff',
  card: '#faf9f7',
  ink: '#18181b',
  inkSecondary: '#52525b',
  gold: '#C5A049',
  goldInk: '#7e5e16',
  blush: '#fbf0f2',
  blushInk: '#6b3541',
  hairline: '#e4e2dd',
} as const;

export const emailStyles = {
  heading: {
    margin: '0 0 16px',
    fontFamily: 'Georgia, "Times New Roman", serif',
    fontSize: '24px',
    lineHeight: '32px',
    fontWeight: 400,
    color: EMAIL_COLORS.ink,
  } satisfies CSSProperties,
  paragraph: {
    margin: '0 0 16px',
    fontSize: '16px',
    lineHeight: '24px',
    color: EMAIL_COLORS.ink,
  } satisfies CSSProperties,
  muted: {
    margin: '0 0 8px',
    fontSize: '14px',
    lineHeight: '20px',
    color: EMAIL_COLORS.inkSecondary,
  } satisfies CSSProperties,
  link: {
    color: EMAIL_COLORS.goldInk,
    textDecoration: 'underline',
    fontWeight: 600,
  } satisfies CSSProperties,
  notice: {
    margin: '0 0 16px',
    padding: '12px 16px',
    backgroundColor: EMAIL_COLORS.blush,
    border: `1px solid ${EMAIL_COLORS.hairline}`,
    borderRadius: '8px',
    fontSize: '15px',
    lineHeight: '22px',
    color: EMAIL_COLORS.blushInk,
  } satisfies CSSProperties,
} as const;

export interface EmailLayoutProps {
  preview: string;
  children: ReactNode;
}

export function EmailLayout({ preview, children }: EmailLayoutProps) {
  return (
    <Html lang="fr">
      <Head>
        <meta name="color-scheme" content="light" />
      </Head>
      <Preview>{preview}</Preview>
      <Body
        style={{
          margin: 0,
          padding: '24px 0',
          backgroundColor: EMAIL_COLORS.card,
          fontFamily: 'Helvetica, Arial, sans-serif',
          color: EMAIL_COLORS.ink,
        }}
      >
        <Container
          style={{
            maxWidth: '600px',
            margin: '0 auto',
            backgroundColor: EMAIL_COLORS.surface,
            borderTop: `4px solid ${EMAIL_COLORS.gold}`,
          }}
        >
          <Section style={{ padding: '24px 32px 0' }}>
            <Text
              style={{
                margin: 0,
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontSize: '14px',
                letterSpacing: '0.2em',
                textTransform: 'uppercase',
                color: EMAIL_COLORS.goldInk,
              }}
            >
              PARFUM DU CIEL
            </Text>
          </Section>
          <Section style={{ padding: '16px 32px 8px' }}>{children}</Section>
          <Hr style={{ borderColor: EMAIL_COLORS.hairline, margin: '16px 32px' }} />
          <Section style={{ padding: '0 32px 24px' }}>
            <Text style={emailStyles.muted}>
              Une question ? Répondez simplement à cet email ou écrivez-nous depuis la page
              Contact de notre site.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
