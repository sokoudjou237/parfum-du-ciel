import { Column, Heading, Link, Row, Section, Text } from 'react-email';
import { formatEuroCents } from '@/lib/format';
import { EMAIL_COLORS, EmailLayout, emailStyles } from './layout';

export interface OrderConfirmationLine {
  title: string;
  quantity: number;
  lineTotalCents: number;
  isPreorder: boolean;
  shipWindow: string | null;
}

export interface OrderConfirmationEmailProps {
  firstName: string;
  orderNumber: string;
  lines: OrderConfirmationLine[];
  discountCents: number;
  shippingLabel: string;
  shippingTotalCents: number;
  totalTtcCents: number;
  vatEnabled: boolean;
  vatCents: number;
  vatMention: string;
  isPreorder: boolean;
  hasPreorderLines: boolean;
  consolidatedShipWindow: string | null;
  isLocalPickup: boolean;
  trackingUrl: string;
  receiptUrl: string | null;
}

export function orderConfirmationSubject(orderNumber: string, isPreorder: boolean): string {
  return isPreorder
    ? `Votre précommande ${orderNumber} est confirmée`
    : `Votre commande ${orderNumber} est confirmée`;
}

export function OrderConfirmationEmail(props: OrderConfirmationEmailProps) {
  const subject = orderConfirmationSubject(props.orderNumber, props.isPreorder);
  return (
    <EmailLayout preview={subject}>
      <Heading as="h1" style={emailStyles.heading}>
        Merci {props.firstName}, votre paiement est bien reçu
      </Heading>
      <Text style={emailStyles.paragraph}>
        {props.isPreorder ? 'Votre précommande' : 'Votre commande'} numéro{' '}
        <strong>{props.orderNumber}</strong> est confirmée.
      </Text>

      {props.hasPreorderLines ? (
        <Text style={emailStyles.notice}>
          Précommande : l&apos;expédition est prévue
          {props.consolidatedShipWindow
            ? ` sur la fenêtre « ${props.consolidatedShipWindow} »`
            : ' dès l’arrivage de vos articles'}
          . Nous vous préviendrons à l&apos;expédition.
        </Text>
      ) : null}
      {props.isLocalPickup ? (
        <Text style={emailStyles.notice}>
          Retrait à Toulouse : les consignes de retrait sont disponibles depuis votre lien de
          suivi.
        </Text>
      ) : null}

      <Section style={{ margin: '0 0 16px' }}>
        {props.lines.map((line, index) => (
          <Row
            key={`${line.title}-${index}`}
            style={{ borderBottom: `1px solid ${EMAIL_COLORS.hairline}` }}
          >
            <Column style={{ padding: '8px 0', fontSize: '15px', lineHeight: '22px' }}>
              {line.quantity} × {line.title}
              {line.isPreorder ? (
                <span style={{ color: EMAIL_COLORS.inkSecondary }}>
                  {' '}
                  (précommande{line.shipWindow ? ` · ${line.shipWindow}` : ''})
                </span>
              ) : null}
            </Column>
            <Column
              align="right"
              style={{ padding: '8px 0', fontSize: '15px', whiteSpace: 'nowrap' }}
            >
              {formatEuroCents(line.lineTotalCents)}
            </Column>
          </Row>
        ))}
        {props.discountCents > 0 ? (
          <Row>
            <Column style={{ padding: '8px 0 0', fontSize: '15px' }}>Remises</Column>
            <Column align="right" style={{ padding: '8px 0 0', fontSize: '15px' }}>
              −{formatEuroCents(props.discountCents)}
            </Column>
          </Row>
        ) : null}
        <Row>
          <Column style={{ padding: '8px 0 0', fontSize: '15px' }}>
            Livraison ({props.shippingLabel})
          </Column>
          <Column align="right" style={{ padding: '8px 0 0', fontSize: '15px' }}>
            {props.shippingTotalCents > 0 ? formatEuroCents(props.shippingTotalCents) : 'Offerte'}
          </Column>
        </Row>
        <Row>
          <Column style={{ padding: '12px 0 0', fontSize: '17px', fontWeight: 700 }}>
            Total TTC
          </Column>
          <Column
            align="right"
            style={{ padding: '12px 0 0', fontSize: '17px', fontWeight: 700 }}
          >
            {formatEuroCents(props.totalTtcCents)}
          </Column>
        </Row>
      </Section>

      <Text style={emailStyles.muted}>
        {props.vatEnabled
          ? `${props.vatMention} (dont TVA : ${formatEuroCents(props.vatCents)})`
          : props.vatMention}
      </Text>

      <Text style={emailStyles.paragraph}>
        <Link href={props.trackingUrl} style={emailStyles.link}>
          Suivre ma commande
        </Link>
      </Text>
      {props.receiptUrl ? (
        <Text style={emailStyles.paragraph}>
          <Link href={props.receiptUrl} style={emailStyles.link}>
            Voir mon reçu de paiement Stripe
          </Link>
        </Text>
      ) : null}
    </EmailLayout>
  );
}
