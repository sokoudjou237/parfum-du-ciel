import { Heading, Text } from 'react-email';
import { EmailLayout, emailStyles } from './layout';

export interface LowStockAlertItem {
  productId: string;
  title: string;
  pool: 'CLASSIC' | 'PREORDER';
  remaining: number;
  threshold: number;
}

export interface LowStockAlertEmailProps {
  orderNumber: string;
  items: LowStockAlertItem[];
}

export const LOW_STOCK_ALERT_SUBJECT = 'Stock bas sur un produit';

export function lowStockAlertSubject(count: number): string {
  return count > 1 ? 'Stock bas sur plusieurs produits' : LOW_STOCK_ALERT_SUBJECT;
}

export function LowStockAlertEmail(props: LowStockAlertEmailProps) {
  return (
    <EmailLayout preview={lowStockAlertSubject(props.items.length)}>
      <Heading as="h1" style={emailStyles.heading}>
        {lowStockAlertSubject(props.items.length)}
      </Heading>
      <Text style={emailStyles.paragraph}>
        La commande {props.orderNumber} a fait passer sous le seuil d&apos;alerte :
      </Text>
      {props.items.map((item) => (
        <Text key={`${item.productId}-${item.pool}`} style={emailStyles.notice}>
          <strong>{item.title}</strong> —{' '}
          {item.pool === 'PREORDER' ? 'quota précommande restant' : 'stock restant'} :{' '}
          {item.remaining} (seuil : {item.threshold})
        </Text>
      ))}
    </EmailLayout>
  );
}
