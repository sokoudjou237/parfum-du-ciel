import { Heading, Link, Text } from 'react-email';
import { formatEuroCents } from '@/lib/format';
import { EmailLayout, emailStyles } from './layout';

export interface PaymentFailedEmailProps {
  firstName: string;
  totalTtcCents: number;
  resumeUrl: string;
  reason: 'FAILED' | 'EXPIRED';
}

export const PAYMENT_FAILED_SUBJECT = 'Votre paiement n’a pas abouti';

export function PaymentFailedEmail(props: PaymentFailedEmailProps) {
  return (
    <EmailLayout preview={PAYMENT_FAILED_SUBJECT}>
      <Heading as="h1" style={emailStyles.heading}>
        Votre paiement n&apos;a pas abouti
      </Heading>
      <Text style={emailStyles.paragraph}>Bonjour {props.firstName},</Text>
      <Text style={emailStyles.paragraph}>
        {props.reason === 'EXPIRED'
          ? 'Votre paiement n’a pas été finalisé dans le délai imparti et la réservation de vos articles a pris fin.'
          : 'Votre paiement par carte n’a pas pu être validé.'}{' '}
        Aucun montant ne vous a été débité pour cette tentative (panier de{' '}
        {formatEuroCents(props.totalTtcCents)}).
      </Text>
      <Text style={emailStyles.paragraph}>
        Vous pouvez reprendre votre commande en un clic, selon la disponibilité de vos articles :
      </Text>
      <Text style={emailStyles.paragraph}>
        <Link href={props.resumeUrl} style={emailStyles.link}>
          Reprendre ma commande
        </Link>
      </Text>
    </EmailLayout>
  );
}
