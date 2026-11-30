import { Heading, Text } from 'react-email';
import { formatEuroCents } from '@/lib/format';
import { EmailLayout, emailStyles } from './layout';

export interface NewOrderAlertLine {
  title: string;
  quantity: number;
  lineTotalCents: number;
  isPreorder: boolean;
}

export type NewOrderAlertKind = 'CLASSIC' | 'PREORDER' | 'MIXED';

export interface NewOrderAlertEmailProps {
  orderNumber: string;
  kind: NewOrderAlertKind;
  lines: NewOrderAlertLine[];
  totalTtcCents: number;
  shippingZoneLabel: string;
}

const KIND_LABELS: Record<NewOrderAlertKind, string> = {
  CLASSIC: 'Commande classique',
  PREORDER: 'Précommande',
  MIXED: 'Commande mixte (classique et précommande)',
};

export function newOrderAlertSubject(orderNumber: string): string {
  return `Nouvelle commande ${orderNumber}`;
}

export function NewOrderAlertEmail(props: NewOrderAlertEmailProps) {
  return (
    <EmailLayout preview={newOrderAlertSubject(props.orderNumber)}>
      <Heading as="h1" style={emailStyles.heading}>
        Nouvelle commande {props.orderNumber}
      </Heading>
      <Text style={emailStyles.paragraph}>
        {KIND_LABELS[props.kind]} payée, livraison : {props.shippingZoneLabel}.
      </Text>
      {props.lines.map((line, index) => (
        <Text key={`${line.title}-${index}`} style={emailStyles.muted}>
          {line.quantity} × {line.title}
          {line.isPreorder ? ' (précommande)' : ''} — {formatEuroCents(line.lineTotalCents)}
        </Text>
      ))}
      <Text style={emailStyles.paragraph}>
        Total : <strong>{formatEuroCents(props.totalTtcCents)}</strong>
      </Text>
    </EmailLayout>
  );
}
