import { Heading, Text } from 'react-email';
import { formatEuroCents } from '@/lib/format';
import { EmailLayout, emailStyles } from './layout';

export interface AutoRefundEmailProps {
  firstName: string;
  refundedCents: number;
}

export const AUTO_REFUND_SUBJECT = 'Votre paiement a été remboursé';

export function AutoRefundEmail(props: AutoRefundEmailProps) {
  return (
    <EmailLayout preview={AUTO_REFUND_SUBJECT}>
      <Heading as="h1" style={emailStyles.heading}>
        Votre paiement a été remboursé
      </Heading>
      <Text style={emailStyles.paragraph}>Bonjour {props.firstName},</Text>
      <Text style={emailStyles.paragraph}>
        Un ou plusieurs articles de votre panier n&apos;étaient malheureusement plus disponibles au
        moment de la confirmation de votre paiement. Aucune commande n&apos;a été créée et nous
        avons remboursé la totalité de votre paiement, soit{' '}
        <strong>{formatEuroCents(props.refundedCents)}</strong>.
      </Text>
      <Text style={emailStyles.notice}>
        Le remboursement est émis vers votre moyen de paiement d&apos;origine ; selon votre banque,
        il peut apparaître sous quelques jours ouvrés.
      </Text>
      <Text style={emailStyles.paragraph}>
        Nous sommes désolés pour ce désagrément et espérons vous retrouver bientôt.
      </Text>
    </EmailLayout>
  );
}
